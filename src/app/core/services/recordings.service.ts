import { Injectable, signal, inject } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { firstValueFrom } from 'rxjs';

export interface Recording {
  id: string;
  title: string;
  host: string;
  hostId: number;
  date: string;
  durationSec: number;
  sizeMb: number;
  views: number;
  meetingId?: string;
}

const API = 'https://athir-api.vercel.app/api';

@Injectable({ providedIn: 'root' })
export class RecordingsService {
  private readonly http = inject(HttpClient);
  readonly recordings = signal<Recording[]>([]);

  async loadAll(): Promise<void> {
    const list = await firstValueFrom(this.http.get<Recording[]>(`${API}/recordings`));
    this.recordings.set(list);
  }

  find(id: string): Recording | null {
    return this.recordings().find(r => r.id === id) ?? null;
  }

  async upload(file: File, title: string, meetingId?: string, durationSec?: number): Promise<Recording> {
    const form = new FormData();
    form.append('file', file);
    const params: Record<string, string> = { title };
    if (meetingId) params['meetingId'] = meetingId;
    if (durationSec != null) params['durationSec'] = String(durationSec);
    const qs = new URLSearchParams(params).toString();
    const rec = await firstValueFrom(
      this.http.post<Recording>(`${API}/recordings?${qs}`, form)
    );
    this.recordings.update(list => [rec, ...list]);
    return rec;
  }

  async getUrl(id: string): Promise<string> {
    const { url } = await firstValueFrom(
      this.http.get<{ url: string }>(`${API}/recordings/${id}/url`)
    );
    this.recordings.update(list => list.map(r => r.id === id ? { ...r, views: r.views + 1 } : r));
    return url;
  }

  async remove(id: string): Promise<void> {
    await firstValueFrom(this.http.delete(`${API}/recordings/${id}`));
    this.recordings.update(list => list.filter(r => r.id !== id));
  }
}

export function formatDuration(seconds: number): string {
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  const s = seconds % 60;
  const pad = (v: number) => String(v).padStart(2, '0');
  return h ? `${h}:${pad(m)}:${pad(s)}` : `${m}:${pad(s)}`;
}

export function formatMegabytes(mb: number): string {
  return mb >= 1024 ? (mb / 1024).toFixed(1).replace('.', ',') + ' Go' : Math.round(mb) + ' Mo';
}

export function formatDay(iso: string): string {
  return new Date(iso + 'T12:00:00').toLocaleDateString('fr-FR', { day: 'numeric', month: 'short', year: 'numeric' });
}
