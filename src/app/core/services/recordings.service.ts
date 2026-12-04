import { Injectable, signal } from '@angular/core';

export interface Recording {
  id: string;
  title: string;
  host: string;
  /** Date ISO (AAAA-MM-JJ) : permet un vrai tri chronologique. */
  date: string;
  durationSec: number;
  sizeMb: number;
  views: number;
  /** Identifiant de la réunion d’origine (celui de MeetingsService). */
  meetingId?: string;
  /** URL de la vidéo, à renseigner quand le stockage sera relié à l’application. */
  url?: string;
}

/** Source unique des enregistrements, partagée par la liste et la page de détail. */
@Injectable({ providedIn: 'root' })
export class RecordingsService {
  readonly recordings = signal<Recording[]>([
    { id: 'R1', title: 'Allemand B1 — Leçon 7 : Les verbes modaux', host: 'Sonia Mansouri', date: '2025-01-13', durationSec: 5284, sizeMb: 420, views: 14 },
    { id: 'R2', title: 'IELTS — Writing Task 2 Stratégies', host: 'Yassine Hamdi', date: '2025-01-10', durationSec: 6930, sizeMb: 560, views: 22 },
    { id: 'R3', title: 'Visa Étudiant France — Documents requis', host: 'Nadia Chaabane', date: '2025-01-08', durationSec: 3492, sizeMb: 280, views: 31 },
    { id: 'R4', title: 'Français A2 — Conjugaison passé composé', host: 'Sonia Mansouri', date: '2025-01-06', durationSec: 4245, sizeMb: 340, views: 18 },
    { id: 'R5', title: 'Admission Master — Choix des universités', host: 'Yassine Hamdi', date: '2025-01-03', durationSec: 2720, sizeMb: 210, views: 9 },
    { id: 'R6', title: 'Allemand B1 — Leçon 6 : La grammaire des cas', host: 'Sonia Mansouri', date: '2024-12-30', durationSec: 5538, sizeMb: 450, views: 16 },
  ]);

  find(id: string): Recording | null {
    return this.recordings().find((r) => r.id === id) ?? null;
  }

  addView(id: string): void {
    this.recordings.update((list) => list.map((r) => (r.id === id ? { ...r, views: r.views + 1 } : r)));
  }

  remove(id: string): void {
    this.recordings.update((list) => list.filter((r) => r.id !== id));
  }
}

export function formatDuration(seconds: number): string {
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  const s = seconds % 60;
  const pad = (value: number): string => String(value).padStart(2, '0');
  return h ? `${h}:${pad(m)}:${pad(s)}` : `${m}:${pad(s)}`;
}

export function formatMegabytes(mb: number): string {
  return mb >= 1024 ? (mb / 1024).toFixed(1).replace('.', ',') + ' Go' : Math.round(mb) + ' Mo';
}

export function formatDay(iso: string): string {
  return new Date(iso + 'T12:00:00').toLocaleDateString('fr-FR', { day: 'numeric', month: 'short', year: 'numeric' });
}
