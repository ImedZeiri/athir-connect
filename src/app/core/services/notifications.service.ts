import { Injectable, computed, inject, signal } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { AuthService } from './auth.service';
import { API_BASE } from './api.config';

const API = `${API_BASE}/notifications`;

export interface AppNotification {
  id: number;
  kind: 'payment_paid' | 'payment_failed' | 'meeting_started' | 'new_request';
  title: string;
  message: string;
  whatsappUrl: string | null;
  whatsappSent: boolean;
  readAt: string | null;
  createdAt: string;
}

@Injectable({ providedIn: 'root' })
export class NotificationsService {
  private readonly http = inject(HttpClient);
  private readonly auth = inject(AuthService);
  readonly items = signal<AppNotification[]>([]);
  readonly unreadCount = computed(() => this.items().filter(item => !item.readAt).length);

  load(): void {
    if (!this.auth.isLoggedIn()) {
      this.items.set([]);
      return;
    }
    this.http.get<AppNotification[]>(API).subscribe({
      next: items => this.items.set(items),
      error: () => undefined,
    });
  }

  markRead(id: number): void {
    this.items.update(items => items.map(item => item.id === id ? { ...item, readAt: new Date().toISOString() } : item));
    this.http.patch(`${API}/${id}/read`, {}).subscribe({
      next: () => this.load(),
      error: () => this.load(),
    });
  }

  markAllRead(): void {
    this.items.update(items => items.map(item => ({ ...item, readAt: item.readAt ?? new Date().toISOString() })));
    this.http.patch(`${API}/read-all`, {}).subscribe({
      next: () => this.load(),
      error: () => this.load(),
    });
  }
}
