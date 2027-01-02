import { Injectable, signal, inject } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { firstValueFrom } from 'rxjs';
import { API_BASE } from './api.config';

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

const API = API_BASE;
const PART_SIZE = 8 * 1024 * 1024; // S3 exige au moins 5 Mio, sauf pour la dernière partie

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

  /** Envoie l'enregistrement vers S3 par parties, pendant qu'il se fait. */
  createUpload(mimeType: string, meetingId?: string, onProgress?: (percent: number) => void) {
    type Target = { key: string; uploadId: string };
    const post = <T>(path: string, body: object) =>
      firstValueFrom(this.http.post<T>(`${API}/recordings/uploads${path}`, body));
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener('beforeunload', warn);

    const target = retry(() => post<Target>('', { mimeType, meetingId }));
    let queue: Promise<unknown> = target;
    queue.catch(() => undefined); // l'erreur est remontée par finish()
    let buffer: Blob[] = [];
    let size = 0, total = 0, sent = 0, partCount = 0;

    const flush = () => {
      const part = new Blob(buffer);
      const partNumber = ++partCount;
      buffer = [];
      size = 0;
      queue = queue.then(async () => {
        await retry(async () => {
          const { url } = await post<{ url: string }>('/part', { ...(await target), partNumber });
          const res = await fetch(url, { method: 'PUT', body: part });
          if (!res.ok) throw new Error(`S3 ${res.status}`);
        });
        sent += part.size;
        onProgress?.(Math.floor((sent / total) * 100));
      });
      queue.catch(() => undefined);
    };

    return {
      push: (chunk: Blob) => {
        buffer.push(chunk);
        size += chunk.size;
        total += chunk.size;
        if (size >= PART_SIZE) flush();
      },
      finish: async (title: string, durationSec: number): Promise<Recording> => {
        let done: Target | undefined;
        try {
          if (size) flush();
          await queue;
          done = await target;
          if (partCount < 1) throw new Error('Enregistrement vide');
          const rec = await retry(() =>
            post<Recording>('/complete', { ...done, partCount, title, meetingId, durationSec }));
          this.recordings.update(list => [rec, ...list]);
          return rec;
        } catch (error) {
          if (done) await post('/abort', done).catch(() => undefined);
          throw error;
        } finally {
          window.removeEventListener('beforeunload', warn);
        }
      },
    };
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

/** Réessaie les pannes passagères ; les refus de l'API (4xx) sont remontés tout de suite. */
async function retry<T>(task: () => Promise<T>): Promise<T> {
  for (let delay = 1000; ; delay = Math.min(delay * 2, 30_000)) {
    try {
      return await task();
    } catch (error) {
      const status = (error as { status?: number }).status ?? 0;
      if (status >= 400 && status < 500 && status !== 408 && status !== 429) throw error;
      console.warn('Envoi : nouvel essai', error);
      await new Promise(resolve => setTimeout(resolve, delay));
    }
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
