import { Injectable, signal, inject } from '@angular/core';
import { io, Socket } from 'socket.io-client';
import { AuthService } from './auth.service';

export interface RemoteParticipant {
  socketId: string;
  userId: number;
  name: string;
  role: string;
  initials: string;
  cameraOn: boolean;
  micOn: boolean;
  handUp: boolean;
}

export interface RoomMessage {
  id: number;
  senderId: string;
  senderName: string;
  text: string;
  time: string;
}

export type ModerationEvent = { action: 'disable-mic' | 'disable-camera' | 'lower-hand' | 'remove' };

const ICE_SERVERS: RTCIceServer[] = [
  { urls: 'stun:stun.l.google.com:19302' },
  { urls: 'stun:stun1.l.google.com:19302' },
];

interface PeerEntry {
  pc: RTCPeerConnection;
  polite: boolean;       // true = accepte d'être rollback si collision
  makingOffer: boolean;
  ignoreOffer: boolean;
}

@Injectable({ providedIn: 'root' })
export class RoomSyncService {
  private readonly auth = inject(AuthService);
  private socket: Socket | null = null;
  private mySocketId = '';

  private readonly peers = new Map<string, PeerEntry>();

  readonly participants = signal<RemoteParticipant[]>([]);
  readonly messages = signal<RoomMessage[]>([]);
  readonly moderationEvent = signal<ModerationEvent | null>(null);
  readonly remoteStreams = signal<Map<string, MediaStream>>(new Map());
  readonly remoteScreenStream = signal<MediaStream | null>(null);

  private localStreams: MediaStream[] = [];

  connect(meetingId: string, cameraOn: boolean, micOn: boolean): void {
    this.disconnect();
    const token = this.auth.getToken();

    this.socket = io('http://localhost:3000/room', {
      auth: { token },
      transports: ['websocket'],
    });

    this.socket.on('connect', () => {
      this.mySocketId = this.socket!.id!;
      this.socket!.emit('room:join', { meetingId, cameraOn, micOn });
    });

    // room:state : nous sommes le nouvel arrivant, les autres sont déjà là.
    // Chaque participant déjà présent va recevoir participant:joined et nous envoyer une offer.
    // Nous sommes donc "polite" (on attend leurs offers).
    this.socket.on('room:state', ({ participants }: { participants: RemoteParticipant[] }) => {
      const others = participants.filter(p => p.socketId !== this.mySocketId);
      this.participants.set(others);
      // Créer les peers en mode polite — ils vont nous envoyer des offers
      others.forEach(p => this.getOrCreatePeer(p.socketId, true));
    });

    // participant:joined : un nouveau venu arrive après nous.
    // Nous sommes déjà là → nous sommes "impolite", on envoie l'offer.
    this.socket.on('participant:joined', (p: RemoteParticipant) => {
      if (p.socketId === this.mySocketId) return;
      this.participants.update(list => [...list.filter(x => x.socketId !== p.socketId), p]);
      const entry = this.getOrCreatePeer(p.socketId, false); // impolite
      void this.createAndSendOffer(entry, p.socketId);
    });

    this.socket.on('participant:left', ({ socketId }: { socketId: string }) => {
      this.participants.update(list => list.filter(p => p.socketId !== socketId));
      this.closePeer(socketId);
    });

    this.socket.on('participant:updated', (patch: { socketId: string } & Partial<RemoteParticipant>) => {
      this.participants.update(list =>
        list.map(p => p.socketId === patch.socketId ? { ...p, ...patch } : p)
      );
    });

    this.socket.on('chat:message', (msg: RoomMessage) => {
      this.messages.update(list => [...list, msg]);
    });

    this.socket.on('moderation:received', (event: ModerationEvent) => {
      this.moderationEvent.set(event);
    });

    // ── Perfect Negotiation ──────────────────────────────────────────────────

    this.socket.on('webrtc:offer', async ({ fromSocketId, offer }: { fromSocketId: string; offer: RTCSessionDescriptionInit }) => {
      // Peut arriver avant participant:joined si les deux se connectent en même temps
      const entry = this.peers.get(fromSocketId) ?? this.getOrCreatePeer(fromSocketId, true);
      const { pc } = entry;

      const offerCollision = entry.makingOffer || pc.signalingState !== 'stable';
      entry.ignoreOffer = !entry.polite && offerCollision;
      if (entry.ignoreOffer) return;

      try {
        if (offerCollision) {
          // Rollback (polite peer)
          await pc.setLocalDescription({ type: 'rollback' });
        }
        await pc.setRemoteDescription(new RTCSessionDescription(offer));
        // Ajouter nos pistes avant de créer l'answer pour qu'elles soient dans la SDP
        this.addLocalTracksToPeer(pc);
        const answer = await pc.createAnswer();
        await pc.setLocalDescription(answer);
        this.socket?.emit('webrtc:answer', { targetSocketId: fromSocketId, answer: pc.localDescription });
      } catch (e) {
        console.error('[WebRTC] offer handling error', e);
      }
    });

    this.socket.on('webrtc:answer', async ({ fromSocketId, answer }: { fromSocketId: string; answer: RTCSessionDescriptionInit }) => {
      const entry = this.peers.get(fromSocketId);
      if (!entry) return;
      if (entry.pc.signalingState === 'have-local-offer') {
        try {
          await entry.pc.setRemoteDescription(new RTCSessionDescription(answer));
        } catch (e) {
          console.error('[WebRTC] answer error', e);
        }
      }
    });

    this.socket.on('webrtc:ice', async ({ fromSocketId, candidate }: { fromSocketId: string; candidate: RTCIceCandidateInit | null }) => {
      const entry = this.peers.get(fromSocketId);
      if (!entry) return;
      try {
        await entry.pc.addIceCandidate(candidate ? new RTCIceCandidate(candidate) : undefined);
      } catch (e) {
        if (!entry.ignoreOffer) console.error('[WebRTC] ICE error', e);
      }
    });
  }

  /** Appelé par le composant à chaque changement de flux local (caméra, micro, écran) */
  setLocalStreams(streams: MediaStream[]): void {
    this.localStreams = streams;
    // Pour chaque peer connecté, mettre à jour les pistes et renegocier
    this.peers.forEach((entry, socketId) => {
      const changed = this.addLocalTracksToPeer(entry.pc);
      if (changed && entry.pc.signalingState === 'stable') {
        void this.createAndSendOffer(entry, socketId);
      }
    });
  }

  updateState(patch: Partial<Pick<RemoteParticipant, 'cameraOn' | 'micOn' | 'handUp'>>): void {
    this.socket?.emit('participant:update', patch);
  }

  sendMessage(text: string): void {
    this.socket?.emit('chat:message', { text });
  }

  sendModeration(action: string, targetSocketId: string): void {
    this.socket?.emit('moderation:action', { action, targetSocketId });
  }

  emitAttachmentAdded(meetingId: string, attachment: object): void {
    this.socket?.emit('attachment:added', { meetingId, attachment });
  }

  emitAttachmentRemoved(meetingId: string, id: string): void {
    this.socket?.emit('attachment:removed', { meetingId, id });
  }

  onAttachmentAdded(cb: (att: any) => void): void {
    this.socket?.on('attachment:added', cb);
  }

  onAttachmentRemoved(cb: (data: { id: string }) => void): void {
    this.socket?.on('attachment:removed', cb);
  }

  get myId(): string { return this.mySocketId; }

  disconnect(): void {
    this.peers.forEach((_, id) => this.closePeer(id));
    this.socket?.disconnect();
    this.socket = null;
    this.mySocketId = '';
    this.participants.set([]);
    this.messages.set([]);
    this.moderationEvent.set(null);
    this.remoteStreams.set(new Map());
    this.remoteScreenStream.set(null);
    this.localStreams = [];
  }

  // ── Privé ────────────────────────────────────────────────────────────────

  private getOrCreatePeer(socketId: string, polite: boolean): PeerEntry {
    const existing = this.peers.get(socketId);
    if (existing) return existing;

    const pc = new RTCPeerConnection({ iceServers: ICE_SERVERS });
    const entry: PeerEntry = { pc, polite, makingOffer: false, ignoreOffer: false };

    pc.onicecandidate = ({ candidate }) => {
      this.socket?.emit('webrtc:ice', {
        targetSocketId: socketId,
        candidate: candidate ? candidate.toJSON() : null,
      });
    };

    pc.ontrack = ({ track, streams }) => {
      const stream = streams[0] ?? new MediaStream([track]);
      const isScreen = this.isScreenTrack(track);

      if (isScreen) {
        this.remoteScreenStream.set(stream);
        track.onended = () => this.remoteScreenStream.set(null);
      } else {
        this.remoteStreams.update(map => {
          const next = new Map(map);
          const existing = next.get(socketId);
          if (existing) {
            if (!existing.getTrackById(track.id)) existing.addTrack(track);
            // Créer une nouvelle instance pour forcer la détection de changement Angular
            const refreshed = new MediaStream(existing.getTracks());
            next.set(socketId, refreshed);
          } else {
            next.set(socketId, new MediaStream([track]));
          }
          return next;
        });
      }
    };

    pc.onconnectionstatechange = () => {
      if (pc.connectionState === 'failed') pc.restartIce();
    };

    this.peers.set(socketId, entry);
    return entry;
  }

  /** Ajoute les pistes locales manquantes au peer. Retourne true si des pistes ont été ajoutées/retirées. */
  private addLocalTracksToPeer(pc: RTCPeerConnection): boolean {
    const allTracks = this.localStreams.flatMap(s => s.getTracks());
    const senders = pc.getSenders();
    let changed = false;

    // Retirer les pistes obsolètes
    senders.forEach(sender => {
      if (sender.track && !allTracks.find(t => t.id === sender.track!.id)) {
        pc.removeTrack(sender);
        changed = true;
      }
    });

    // Ajouter les nouvelles pistes
    allTracks.forEach(track => {
      if (!senders.find(s => s.track?.id === track.id)) {
        const stream = this.localStreams.find(s => s.getTracks().includes(track))!;
        pc.addTrack(track, stream);
        changed = true;
      }
    });

    return changed;
  }

  private async createAndSendOffer(entry: PeerEntry, socketId: string): Promise<void> {
    const { pc } = entry;
    try {
      entry.makingOffer = true;
      const offer = await pc.createOffer();
      if (pc.signalingState !== 'stable') return; // état changé entre-temps
      await pc.setLocalDescription(offer);
      this.socket?.emit('webrtc:offer', { targetSocketId: socketId, offer: pc.localDescription });
    } catch (e) {
      console.error('[WebRTC] createOffer error', e);
    } finally {
      entry.makingOffer = false;
    }
  }

  private isScreenTrack(track: MediaStreamTrack): boolean {
    if (track.kind !== 'video') return false;
    const label = track.label.toLowerCase();
    return label.includes('screen') || label.includes('display') ||
           label.includes('monitor') || label.includes('window') ||
           label.includes('entire');
  }

  private closePeer(socketId: string): void {
    const entry = this.peers.get(socketId);
    if (entry) { entry.pc.close(); this.peers.delete(socketId); }
    this.remoteStreams.update(map => { const next = new Map(map); next.delete(socketId); return next; });
  }
}
