import { Injectable, signal, inject } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { firstValueFrom } from 'rxjs';
import { io, Socket } from 'socket.io-client';
import { AuthService } from './auth.service';
import { API_BASE, API_ORIGIN } from './api.config';

export interface RemoteParticipant {
  socketId: string;
  userId: number;
  name: string;
  role: string;
  initials: string;
  cameraOn: boolean;
  micOn: boolean;
  handUp: boolean;
  screenStreamId?: string | null;
  recording?: boolean;
  recordingSince?: number | null;
}

export interface RoomMessage {
  id: number;
  senderId: string;
  senderName: string;
  text: string;
  time: string;
}

export interface RecordingOffer { from: string; name: string; size: number; type: string; }

export type ModerationEvent = { action: 'disable-mic' | 'disable-camera' | 'lower-hand' | 'remove' };
export type RoomConnectionStatus = 'idle' | 'connecting' | 'connected' | 'disconnected' | 'error';

const DEFAULT_ICE_SERVERS: RTCIceServer[] = [
  { urls: 'stun:stun.l.google.com:19302' },
  { urls: 'stun:stun1.l.google.com:19302' },
];

interface PeerEntry {
  pc: RTCPeerConnection;
  polite: boolean;       // true = accepte d'être rollback si collision
  makingOffer: boolean;
  ignoreOffer: boolean;
  tracks: Map<string, { track: MediaStreamTrack; streamId: string }>;
}

@Injectable({ providedIn: 'root' })
export class RoomSyncService {
  private readonly auth = inject(AuthService);
  private readonly http = inject(HttpClient);
  private socket: Socket | null = null;
  private mySocketId = '';
  private intentionalDisconnect = false;
  private readonly pendingIce = new Map<string, RTCIceCandidateInit[]>();

  private readonly peers = new Map<string, PeerEntry>();
  private iceServers: RTCIceServer[] = DEFAULT_ICE_SERVERS;
  private connectionGeneration = 0;

  readonly participants = signal<RemoteParticipant[]>([]);
  readonly messages = signal<RoomMessage[]>([]);
  readonly moderationEvent = signal<ModerationEvent | null>(null);
  readonly remoteStreams = signal<Map<string, MediaStream>>(new Map());
  readonly remoteScreenStream = signal<MediaStream | null>(null);
  /** Image (data URL) du tableau blanc partagé par un autre participant. */
  readonly sharedBoard = signal<string | null>(null);
  readonly connectionStatus = signal<RoomConnectionStatus>('idle');
  readonly connectionError = signal<string | null>(null);
  readonly meetingEnded = signal(false);

  private localStreams: MediaStream[] = [];
  private localState: Record<string, unknown> = {};

  /** Enregistrement proposé par la personne qui enregistrait. */
  readonly recordingOffer = signal<RecordingOffer | null>(null);
  /** Progression du téléchargement en % (null = aucun transfert). */
  readonly recordingProgress = signal<number | null>(null);
  private sharedFile: Blob | null = null;

  async connect(meetingId: string, cameraOn: boolean, micOn: boolean): Promise<void> {
    this.disconnect();
    const generation = ++this.connectionGeneration;
    this.intentionalDisconnect = false;
    this.meetingEnded.set(false);
    const token = this.auth.getToken();
    this.localState = { cameraOn, micOn };
    this.connectionStatus.set('connecting');
    this.connectionError.set(null);

    try {
      const response = await firstValueFrom(
        this.http.get<{ iceServers?: RTCIceServer[] }>(`${API_BASE}/meetings/ice-servers`),
      );
      if (response.iceServers?.length) this.iceServers = response.iceServers;
    } catch {
      // STUN public reste un fallback si Coturn ou l’API sont momentanément indisponibles.
      this.iceServers = DEFAULT_ICE_SERVERS;
    }
    if (this.intentionalDisconnect || generation !== this.connectionGeneration) return;

    this.socket = io(`${API_ORIGIN}/room`, {
      auth: { token },
      // Autorise le fallback HTTP si WebSocket est bloqué par le réseau/proxy.
      transports: ['polling', 'websocket'],
      reconnection: true,
      reconnectionAttempts: Infinity,
      reconnectionDelay: 1000,
      timeout: 10000,
    });

    this.socket.on('connect', () => {
      this.mySocketId = this.socket!.id!;
      // Après une reconnexion Socket.IO, les identifiants de sockets peuvent
      // changer. Les anciens RTCPeerConnection ne doivent pas être réutilisés.
      this.peers.forEach((_, id) => this.closePeer(id));
      this.pendingIce.clear();
      this.participants.set([]);
      this.remoteStreams.set(new Map());
      this.remoteScreenStream.set(null);
      this.connectionStatus.set('connecting');
      this.socket!.emit('room:join', { meetingId, ...this.localState });
    });

    this.socket.on('connect_error', (error) => {
      console.error('[Room] connection error', error);
      this.connectionStatus.set('error');
      this.connectionError.set('Impossible de se connecter à la réunion.');
    });

    this.socket.on('disconnect', (reason) => {
      if (this.intentionalDisconnect) return;
      this.connectionStatus.set('disconnected');
      this.connectionError.set('Connexion interrompue, reconnexion en cours…');
      this.peers.forEach((_, id) => this.closePeer(id));
      this.participants.set([]);
      this.mySocketId = '';
      console.warn('[Room] disconnected', reason);
    });

    this.socket.on('meeting:ended', () => {
      this.meetingEnded.set(true);
      this.connectionStatus.set('error');
      this.connectionError.set('La réunion est terminée.');
      this.intentionalDisconnect = true;
      this.socket?.disconnect();
    });

    // Les offres partent de onnegotiationneeded, dès qu'un côté a une piste à envoyer.
    this.socket.on('room:state', ({ participants }: { participants: RemoteParticipant[] }) => {
      const others = participants.filter(p => p.socketId !== this.mySocketId);
      this.participants.set(others);
      this.connectionStatus.set('connected');
      this.connectionError.set(null);
      others.forEach(p => this.getOrCreatePeer(p.socketId, true));
      this.refreshStreams();
    });

    this.socket.on('room:denied', () => {
      this.connectionStatus.set('error');
      this.connectionError.set('Accès refusé à cette réunion.');
      this.intentionalDisconnect = true;
      this.socket?.disconnect();
    });

    this.socket.on('participant:joined', (p: RemoteParticipant) => {
      if (p.socketId === this.mySocketId) return;
      this.participants.update(list => [...list.filter(x => x.socketId !== p.socketId), p]);
      this.getOrCreatePeer(p.socketId, false);
      this.refreshStreams();
    });

    this.socket.on('participant:left', ({ socketId }: { socketId: string }) => {
      this.participants.update(list => list.filter(p => p.socketId !== socketId));
      if (this.recordingOffer()?.from === socketId) {
        this.recordingOffer.set(null);
        this.recordingProgress.set(null);
      }
      this.closePeer(socketId);
    });

    this.socket.on('participant:updated', (patch: { socketId: string } & Partial<RemoteParticipant>) => {
      this.participants.update(list =>
        list.map(p => p.socketId === patch.socketId ? { ...p, ...patch } : p)
      );
      this.refreshStreams();
    });

    this.socket.on('recording:available', (offer: RecordingOffer) => {
      this.recordingProgress.set(null);
      this.recordingOffer.set(offer);
    });

    this.socket.on('recording:request', ({ fromSocketId }: { fromSocketId: string }) => {
      void this.sendRecording(fromSocketId);
    });

    this.socket.on('chat:message', (msg: RoomMessage) => {
      this.messages.update(list => [...list, msg]);
    });

    this.socket.on('board:shared', ({ image }: { image: string | null }) => {
      this.sharedBoard.set(image);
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
        // Le rollback du pair « polite » est implicite
        await pc.setRemoteDescription(new RTCSessionDescription(offer));
        await this.flushIceCandidates(fromSocketId, pc);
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
          await this.flushIceCandidates(fromSocketId, entry.pc);
        } catch (e) {
          console.error('[WebRTC] answer error', e);
        }
      }
    });

    this.socket.on('webrtc:ice', async ({ fromSocketId, candidate }: { fromSocketId: string; candidate: RTCIceCandidateInit | null }) => {
      const entry = this.peers.get(fromSocketId);
      if (!entry) return;
      try {
        if (!entry.pc.remoteDescription) {
          if (candidate) {
            const pending = this.pendingIce.get(fromSocketId) ?? [];
            pending.push(candidate);
            this.pendingIce.set(fromSocketId, pending);
          }
          return;
        }
        await entry.pc.addIceCandidate(candidate ? new RTCIceCandidate(candidate) : undefined);
      } catch (e) {
        if (!entry.ignoreOffer) console.error('[WebRTC] ICE error', e);
      }
    });
  }

  /** Appelé à chaque changement de flux local. La renégociation est automatique. */
  setLocalStreams(streams: MediaStream[], screen: MediaStream | null = null): void {
    this.localStreams = streams;
    const screenStreamId = screen?.id ?? null;
    if (screenStreamId !== (this.localState['screenStreamId'] ?? null)) this.updateState({ screenStreamId });
    this.peers.forEach(entry => this.addLocalTracksToPeer(entry.pc));
  }

  updateState(patch: Partial<Pick<RemoteParticipant, 'cameraOn' | 'micOn' | 'handUp' | 'screenStreamId' | 'recording'>>): void {
    Object.assign(this.localState, patch);
    if (this.socket?.connected) this.socket.emit('participant:update', patch);
  }

  /** Propose le fichier enregistré aux autres participants. */
  offerRecording(file: File): void {
    this.sharedFile = file;
    this.socket?.emit('recording:available', { name: file.name, size: file.size, type: file.type });
  }

  acceptRecording(): void {
    const offer = this.recordingOffer();
    if (!offer) return;
    this.recordingProgress.set(0);
    this.socket?.emit('recording:request', { targetSocketId: offer.from });
  }

  declineRecording(): void {
    this.recordingOffer.set(null);
    this.recordingProgress.set(null);
  }

  sendMessage(text: string): void {
    this.socket?.emit('chat:message', { text });
  }

  /** Diffuse le tableau blanc aux autres participants (null = arrêter le partage). */
  shareBoard(image: string | null): void {
    this.socket?.emit('board:share', { image });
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
    this.connectionGeneration++;
    this.intentionalDisconnect = true;
    this.peers.forEach((_, id) => this.closePeer(id));
    this.socket?.disconnect();
    this.socket = null;
    this.mySocketId = '';
    this.participants.set([]);
    this.messages.set([]);
    this.moderationEvent.set(null);
    this.remoteStreams.set(new Map());
    this.remoteScreenStream.set(null);
    this.sharedBoard.set(null);
    this.localStreams = [];
    this.localState = {};
    this.sharedFile = null;
    this.declineRecording();
    this.pendingIce.clear();
    this.connectionStatus.set('idle');
    this.connectionError.set(null);
  }

  // ── Privé ────────────────────────────────────────────────────────────────

  private getOrCreatePeer(socketId: string, polite: boolean): PeerEntry {
    const existing = this.peers.get(socketId);
    if (existing) return existing;

    const pc = new RTCPeerConnection({ iceServers: this.iceServers });
    const entry: PeerEntry = { pc, polite, makingOffer: false, ignoreOffer: false, tracks: new Map() };

    pc.onicecandidate = ({ candidate }) => {
      this.socket?.emit('webrtc:ice', {
        targetSocketId: socketId,
        candidate: candidate ? candidate.toJSON() : null,
      });
    };

    pc.onnegotiationneeded = async () => {
      try {
        entry.makingOffer = true;
        await pc.setLocalDescription();
        this.socket?.emit('webrtc:offer', { targetSocketId: socketId, offer: pc.localDescription });
      } catch (e) {
        console.error('[WebRTC] negotiation error', e);
      } finally {
        entry.makingOffer = false;
      }
    };

    pc.ontrack = ({ track, streams }) => {
      const stream = streams[0] ?? new MediaStream([track]);
      entry.tracks.set(track.id, { track, streamId: stream.id });
      stream.onremovetrack = (e) => {
        entry.tracks.delete(e.track.id);
        this.refreshStreams();
      };
      this.refreshStreams();
    };

    pc.ondatachannel = ({ channel }) => this.receiveRecording(socketId, channel);

    pc.onconnectionstatechange = () => {
      if (pc.connectionState === 'failed') pc.restartIce();
    };

    this.peers.set(socketId, entry);
    this.addLocalTracksToPeer(pc);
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

  /** Sépare l'écran partagé (identifié par screenStreamId) de la caméra et du micro. */
  private refreshStreams(): void {
    const current = this.remoteStreams();
    const next = new Map<string, MediaStream>();
    let screen: MediaStreamTrack | undefined;
    let changed = false;
    this.peers.forEach((entry, socketId) => {
      const screenId = this.participants().find(p => p.socketId === socketId)?.screenStreamId;
      const tracks: MediaStreamTrack[] = [];
      entry.tracks.forEach(({ track, streamId }) => {
        if (screenId && streamId === screenId) screen ??= track;
        else tracks.push(track);
      });
      if (!tracks.length) return;
      const old = current.get(socketId);
      const same = !!old && old.getTracks().length === tracks.length && tracks.every(t => old.getTracks().includes(t));
      next.set(socketId, same ? old : new MediaStream(tracks));
      if (!same) changed = true;
    });
    if (changed || next.size !== current.size) this.remoteStreams.set(next);
    if (this.remoteScreenStream()?.getVideoTracks()[0] !== screen) {
      this.remoteScreenStream.set(screen ? new MediaStream([screen]) : null);
    }
  }

  private async sendRecording(socketId: string): Promise<void> {
    const file = this.sharedFile;
    const pc = this.peers.get(socketId)?.pc;
    if (!file || !pc) return;
    const channel = pc.createDataChannel('recording');
    const wait = (event: 'open' | 'bufferedamountlow') => new Promise<void>(resolve => {
      channel.addEventListener(event, () => resolve(), { once: true });
      channel.addEventListener('close', () => resolve(), { once: true });
    });
    channel.bufferedAmountLowThreshold = 1_000_000;
    await wait('open');
    const CHUNK = 64 * 1024;
    for (let offset = 0; offset < file.size && channel.readyState === 'open'; offset += CHUNK) {
      if (channel.bufferedAmount > 8_000_000) await wait('bufferedamountlow');
      const chunk = await file.slice(offset, offset + CHUNK).arrayBuffer();
      if (channel.readyState !== 'open') return;
      channel.send(chunk);
    }
  }

  private receiveRecording(socketId: string, channel: RTCDataChannel): void {
    const offer = this.recordingOffer();
    if (channel.label !== 'recording' || !offer || offer.from !== socketId) { channel.close(); return; }
    const chunks: ArrayBuffer[] = [];
    let received = 0;
    channel.binaryType = 'arraybuffer';
    channel.onmessage = ({ data }: MessageEvent<ArrayBuffer>) => {
      chunks.push(data);
      received += data.byteLength;
      this.recordingProgress.set(Math.floor(received / offer.size * 100));
      if (received < offer.size) return;
      const url = URL.createObjectURL(new Blob(chunks, { type: offer.type }));
      const link = document.createElement('a');
      link.href = url;
      link.download = offer.name;
      link.click();
      setTimeout(() => URL.revokeObjectURL(url), 60_000);
      channel.close();
      this.declineRecording();
    };
  }

  private closePeer(socketId: string): void {
    const entry = this.peers.get(socketId);
    if (entry) { entry.pc.close(); this.peers.delete(socketId); }
    this.pendingIce.delete(socketId);
    this.refreshStreams();
  }

  private async flushIceCandidates(socketId: string, pc: RTCPeerConnection): Promise<void> {
    const pending = this.pendingIce.get(socketId) ?? [];
    this.pendingIce.delete(socketId);
    for (const candidate of pending) {
      await pc.addIceCandidate(new RTCIceCandidate(candidate));
    }
  }
}
