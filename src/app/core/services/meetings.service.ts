import { Injectable, signal } from '@angular/core';

export type MeetingStatus = 'upcoming' | 'live' | 'ended';
export type RecurrenceCycle = 'daily' | 'weekly' | 'biweekly' | 'monthly';

export interface Meeting {
  id: string;
  title: string;
  host: string;
  date: string;
  time: string;
  duration: string;
  status: MeetingStatus;
  participants: number;
  meetingId?: string;
  password?: string;
  passwordHash?: string;
  isRecurring?: boolean;
  recurrenceCycle?: RecurrenceCycle;
  scheduledTime?: string; // HH:MM
  startsAt?: string;
  durationMinutes?: number;
  description?: string;
  participantGroups?: string[];
  recordingEnabled?: boolean;
  waitingRoomEnabled?: boolean;
}

export interface CreateMeetingOptions {
  startNow: boolean;
  scheduledDate?: string;
  scheduledTime?: string;
  durationMinutes?: number;
  isRecurring?: boolean;
  recurrenceCycle?: RecurrenceCycle;
  description?: string;
  participantGroups?: string[];
  recordingEnabled?: boolean;
  waitingRoomEnabled?: boolean;
}

export interface CreatedMeeting {
  meeting: Meeting;
  password: string;
}

export type CreateValidationError = 'schedule_required' | 'schedule_in_past' | 'id_generation_failed';

export class MeetingCreateError extends Error {
  constructor(readonly code: CreateValidationError) {
    super(code);
  }
}

export type JoinResult =
  | { ok: true; meeting: Meeting }
  | { ok: false; error: 'not_found' | 'wrong_password' | 'ended' };

const STORAGE_KEY = 'athir.meetings.v1';
const WHITEBOARD_STORAGE_PREFIX = 'athir.whiteboard.v1.';

const SEED: Meeting[] = [
  { id: 'M1', title: 'Cours Allemand B1 — Groupe A', host: 'Sonia Mansouri', date: '15 jan. 2025', time: '10h00', duration: '1h30', status: 'live', participants: 8, meetingId: 'DEU-101-B1A', password: 'demo01' },
  { id: 'M2', title: 'Préparation IELTS — Session 4', host: 'Yassine Hamdi', date: '16 jan. 2025', time: '14h00', duration: '2h00', status: 'upcoming', participants: 12, meetingId: 'IEL-204-SES', password: 'demo02' },
  { id: 'M3', title: 'Dossier Visa — Questions/Réponses', host: 'Nadia Chaabane', date: '13 jan. 2025', time: '09h00', duration: '1h00', status: 'ended', participants: 5 },
  { id: 'M4', title: 'Français A2 — Grammaire', host: 'Sonia Mansouri', date: '17 jan. 2025', time: '11h00', duration: '1h30', status: 'upcoming', participants: 10, meetingId: 'FRA-317-GRA', password: 'demo03' },
  { id: 'M5', title: 'Admission Master — Lettre de motivation', host: 'Yassine Hamdi', date: '12 jan. 2025', time: '15h00', duration: '1h00', status: 'ended', participants: 6 }
];

@Injectable({ providedIn: 'root' })
export class MeetingsService {
  private readonly _meetings = signal<Meeting[]>(this.load());
  readonly meetings = this._meetings.asReadonly();

  /** Réunion rejoignée via le header (pour l'afficher comme "connecté") */
  readonly joinedId = signal<string | null>(null);

  /** Dernière réunion créée : permet à la liste de la mettre en évidence. */
  readonly lastCreatedId = signal<string | null>(null);

  /**
   * Crée une réunion.
   * - `startNow` : statut « live » immédiat.
   * - sinon : planifiée (« upcoming ») à `scheduledDate` + `scheduledTime`, qui doivent être dans le futur.
   * Asynchrone pour pouvoir être branchée telle quelle sur une API.
   * Lève `MeetingCreateError` si la planification est invalide.
   */
  async create(title: string, host: string, options: CreateMeetingOptions): Promise<CreatedMeeting> {
    const now = new Date();
    let start = now;

    if (!options.startNow) {
      if (!options.scheduledDate || !options.scheduledTime) {
        throw new MeetingCreateError('schedule_required');
      }
      start = new Date(`${options.scheduledDate}T${options.scheduledTime}`);
      if (Number.isNaN(start.getTime())) throw new MeetingCreateError('schedule_required');
      if (start.getTime() <= now.getTime()) throw new MeetingCreateError('schedule_in_past');
    }

    let meetingId = '';
    for (let attempt = 0; attempt < 10; attempt += 1) {
      const candidate = this.randomMeetingId();
      if (!this._meetings().some((m) => m.meetingId === candidate)) {
        meetingId = candidate;
        break;
      }
    }
    if (!meetingId) throw new MeetingCreateError('id_generation_failed');

    const password = this.randomChars('ABCDEFGHJKLMNPQRSTUVWXYZ23456789', 6);
    const passwordHash = await this.hash(password);
    const minutes = options.durationMinutes;
    const recurring = !options.startNow && !!options.isRecurring;
    const participantGroups = [
      ...new Map(
        (options.participantGroups ?? [])
          .map((group) => group.trim())
          .filter(Boolean)
          .map((group) => [group.toLocaleLowerCase(), group] as const)
      ).values()
    ];

    const meeting: Meeting = {
      id: `M${crypto.randomUUID()}`,
      title,
      host,
      date: start.toLocaleDateString('fr-FR', { day: 'numeric', month: 'short', year: 'numeric' }),
      time: start.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' }).replace(':', 'h'),
      duration: options.startNow ? 'En cours' : minutes ? this.formatDuration(minutes) : '—',
      status: options.startNow ? 'live' : 'upcoming',
      participants: options.startNow ? 1 : 0,
      meetingId,
      passwordHash,
      startsAt: start.toISOString(),
      durationMinutes: minutes,
      description: options.description?.trim() || undefined,
      participantGroups: participantGroups.length ? participantGroups : undefined,
      recordingEnabled: !!options.recordingEnabled,
      waitingRoomEnabled: !!options.waitingRoomEnabled,
      ...(recurring && {
        isRecurring: true,
        recurrenceCycle: options.recurrenceCycle ?? 'weekly',
        scheduledTime: options.scheduledTime
      })
    };

    this.update((list) => [meeting, ...list]);
    this.lastCreatedId.set(meeting.id);
    return { meeting, password };
  }

  /** Passe une réunion planifiée en « live ». */
  start(id: string): void {
    this.update((list) =>
      list.map((m) =>
        m.id === id && m.status === 'upcoming'
          ? { ...m, status: 'live' as const, duration: 'En cours', startsAt: new Date().toISOString() }
          : m
      )
    );
  }

  /** Vérifie les accès et enregistre la présence du participant. */
  async join(meetingId: string, password: string): Promise<JoinResult> {
    const code = meetingId.trim().toUpperCase();
    const meeting = this._meetings().find((m) => m.meetingId === code);

    if (!meeting) return { ok: false, error: 'not_found' };

    const valid = meeting.passwordHash
      ? meeting.passwordHash === (await this.hash(password))
      : meeting.password === password;
    if (!valid) return { ok: false, error: 'wrong_password' };
    if (meeting.status === 'ended') return { ok: false, error: 'ended' };

    if (this.joinedId() !== meeting.id) {
      this.update((list) =>
        list.map((m) => (m.id === meeting.id ? { ...m, participants: m.participants + 1 } : m))
      );
    }
    this.joinedId.set(meeting.id);
    return { ok: true, meeting };
  }

  end(id: string): void {
    this.update((list) =>
      list.map((m) => (m.id === id ? { ...m, status: 'ended' as const, duration: 'Terminée' } : m))
    );
    if (this.joinedId() === id) this.joinedId.set(null);
  }

  /** Sauvegarde locale du tableau blanc, isolée par réunion. */
  saveWhiteboard(meetingId: string, imageData: string): boolean {
    try {
      localStorage.setItem(`${WHITEBOARD_STORAGE_PREFIX}${meetingId}`, imageData);
      return true;
    } catch {
      return false;
    }
  }

  /** Récupère le dernier état local du tableau blanc d'une réunion. */
  loadWhiteboard(meetingId: string): string | null {
    try {
      return localStorage.getItem(`${WHITEBOARD_STORAGE_PREFIX}${meetingId}`);
    } catch {
      return null;
    }
  }

  /** Efface aussi la sauvegarde locale associée à la réunion. */
  clearWhiteboard(meetingId: string): boolean {
    try {
      localStorage.removeItem(`${WHITEBOARD_STORAGE_PREFIX}${meetingId}`);
      return true;
    } catch {
      return false;
    }
  }

  private update(fn: (list: Meeting[]) => Meeting[]): void {
    this._meetings.update(fn);
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(this._meetings()));
    } catch {
      /* stockage indisponible : l'état reste en mémoire */
    }
  }

  private load(): Meeting[] {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) return JSON.parse(raw) as Meeting[];
    } catch {
      /* données illisibles : on repart des exemples */
    }
    return SEED;
  }

  private formatDuration(minutes: number): string {
    const h = Math.floor(minutes / 60);
    const m = minutes % 60;
    if (!h) return `${m} min`;
    return m ? `${h}h${String(m).padStart(2, '0')}` : `${h}h00`;
  }

  /** SHA-256 hexadécimal. Démo uniquement : en production, le hachage (avec sel) se fait côté serveur. */
  private async hash(value: string): Promise<string> {
    const bytes = new TextEncoder().encode(value);
    const digest = await crypto.subtle.digest('SHA-256', bytes);
    return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('');
  }

  private randomChars(alphabet: string, length: number): string {
    const values = new Uint32Array(length);
    crypto.getRandomValues(values);
    return Array.from(values, (v) => alphabet[v % alphabet.length]).join('');
  }

  private randomMeetingId(): string {
    const letters = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
    const digits = '23456789';
    return `${this.randomChars(letters, 3)}-${this.randomChars(digits, 3)}-${this.randomChars(letters, 3)}`;
  }
}