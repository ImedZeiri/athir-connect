import { Injectable, inject, signal, OnDestroy } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { AuthService } from './auth.service';
import { io, Socket } from 'socket.io-client';
import { API_BASE, API_ORIGIN } from './api.config';

const API = `${API_BASE}/chat`;
const WS  = API_ORIGIN;

export interface ChatParticipant { id: number; name: string; avatar: string; }
export interface ChatConversation {
  id: string;
  kind: 'channel' | 'direct' | 'group';
  title: string | null;
  isGeneral: boolean;
  participants: ChatParticipant[];
  pinnedMessageId: string | null;
  updatedAt: string;
}
export interface ChatMsg {
  id: string;
  conversationId: string;
  authorId: number;
  authorName: string;
  authorAvatar: string;
  text: string;
  hasFile: boolean;
  fileName: string | null;
  fileMime: string | null;
  fileSize: number;
  createdAt: string;
}
export interface OnlineUser { id: number; name: string; avatar: string; role: string; online: boolean; }

@Injectable({ providedIn: 'root' })
export class ChatApiService implements OnDestroy {
  private readonly http = inject(HttpClient);
  private readonly auth = inject(AuthService);

  private socket?: Socket;

  readonly conversations = signal<ChatConversation[]>([]);
  readonly onlineUsers   = signal<OnlineUser[]>([]);
  readonly onlineIds     = signal<Set<number>>(new Set());

  // ── REST ──────────────────────────────────────────────────────

  loadUsers() {
    return this.http.get<OnlineUser[]>(`${API}/users`).subscribe(users => this.onlineUsers.set(users));
  }

  loadConversations() {
    return this.http.get<ChatConversation[]>(`${API}/conversations`).subscribe(list => {
      this.conversations.set(list);
    });
  }

  getMessages(conversationId: string, limit = 50, before?: string) {
    const params: Record<string, string> = { limit: String(limit) };
    if (before) params['before'] = before;
    return this.http.get<ChatMsg[]>(`${API}/conversations/${conversationId}/messages`, { params });
  }

  sendMessage(conversationId: string, text: string, file?: File) {
    const form = new FormData();
    if (text.trim()) form.append('text', text.trim());
    if (file) form.append('file', file, file.name);
    return this.http.post<ChatMsg>(`${API}/conversations/${conversationId}/messages`, form);
  }

  deleteMessage(messageId: string) {
    return this.http.delete<{ ok: boolean }>(`${API}/messages/${messageId}`);
  }

  pinMessage(conversationId: string, messageId: string | null) {
    return this.http.post(`${API}/conversations/${conversationId}/pin`, { messageId });
  }

  getFileUrl(messageId: string) {
    return this.http.get<{ url: string }>(`${API}/messages/${messageId}/file`);
  }

  createConversation(kind: 'direct' | 'group', memberIds: number[], title?: string) {
    return this.http.post<ChatConversation>(`${API}/conversations`, { kind, memberIds, title });
  }

  // ── WebSocket ─────────────────────────────────────────────────

  connect() {
    if (this.socket) return;
    const token = this.auth.getToken();
    if (!token) return;

    this.socket = io(`${WS}/chat`, {
      auth: { token },
      transports: ['websocket'],
    });

    this.socket.on('presence', ({ userId, online }: { userId: number; online: boolean }) => {
      this.onlineIds.update(set => {
        const next = new Set(set);
        online ? next.add(userId) : next.delete(userId);
        return next;
      });
      this.onlineUsers.update(list => list.map(u => u.id === userId ? { ...u, online } : u));
    });

    this.socket.on('message', (msg: ChatMsg) => {
      // le message est déjà ajouté localement pour l'expéditeur via sendMessage()
    });

    this.socket.on('message:delete', ({ messageId }: { messageId: string }) => {
      // géré dans le composant via l'observable onMessageDelete$
    });

    this.socket.on('conversation:new', (conv: ChatConversation) => {
      this.conversations.update(list =>
        list.some(c => c.id === conv.id) ? list : [conv, ...list]
      );
    });
  }

  onConnect(cb: () => void) { this.socket?.on('connect', cb); }
  joinRoom(conversationId: string) { this.socket?.emit('join', conversationId); }
  leaveRoom(conversationId: string) { this.socket?.emit('leave', conversationId); }
  sendTyping(conversationId: string, typing: boolean) { this.socket?.emit('typing', { conversationId, typing }); }

  onMessage(cb: (msg: ChatMsg) => void)       { this.socket?.on('message', cb); return () => this.socket?.off('message', cb); }
  onDelete(cb: (id: string) => void)          { this.socket?.on('message:delete', ({ messageId }: any) => cb(messageId)); }
  onTyping(cb: (d: { userId: number; typing: boolean }) => void) { this.socket?.on('typing', cb); }

  disconnect() { this.socket?.disconnect(); this.socket = undefined; }

  ngOnDestroy() { this.disconnect(); }
}
