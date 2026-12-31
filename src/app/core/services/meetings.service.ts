import { Injectable, signal, inject } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { firstValueFrom } from 'rxjs';
import { API_BASE } from './api.config';

export type MeetingStatus = 'upcoming' | 'live' | 'ended';
export type RecurrenceCycle = 'daily' | 'weekly' | 'biweekly' | 'monthly';

export interface Meeting {
  id: string;
  title: string;
  host: string;
  hostId: number;
  isHost?: boolean;
  date: string;
  time: string;
  duration: string;
  status: MeetingStatus;
  participants: number;
  meetingId?: string;
  password?: string;
  startsAt?: string;
  durationMinutes?: number;
  description?: string;
  isRecurring?: boolean;
  recurrenceCycle?: RecurrenceCycle;
  recordingEnabled?: boolean;
  waitingRoomEnabled?: boolean;
  classId?: number | null;
}

export interface NextClass {
  title: string;
  host: string;
  startsAt: string;
  date: string;
  time: string;
  duration: string;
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
  participantIds?: number[];
  classIds?: number[];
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

const API = API_BASE;

@Injectable({ providedIn: 'root' })
export class MeetingsService {
  private readonly http = inject(HttpClient);

  private readonly _meetings = signal<Meeting[]>([]);
  readonly meetings = this._meetings.asReadonly();

  private readonly _nextClass = signal<NextClass | null>(null);
  readonly nextClass = this._nextClass.asReadonly();

  readonly joinedId = signal<string | null>(null);
  readonly joinedMeeting = signal<Meeting | null>(null);
  readonly lastCreatedId = signal<string | null>(null);

  private readonly WHITEBOARD_PREFIX = 'athir.whiteboard.v1.';

  async loadAll(): Promise<void> {
    const list = await firstValueFrom(
      this.http.get<Meeting[]>(`${API}/meetings`)
    );
    this._meetings.set(list);
  }

  async loadNextClass(): Promise<void> {
    const { next } = await firstValueFrom(
      this.http.get<{ next: NextClass | null }>(`${API}/meetings/next`)
    );
    this._nextClass.set(next);
  }

  async create(title: string, _host: string, options: CreateMeetingOptions): Promise<CreatedMeeting> {
    const result = await firstValueFrom(
      this.http.post<CreatedMeeting>(`${API}/meetings`, {
        title,
        startNow: options.startNow,
        scheduledDate: options.scheduledDate,
        scheduledTime: options.scheduledTime,
        durationMinutes: options.durationMinutes,
        isRecurring: options.isRecurring,
        recurrenceCycle: options.recurrenceCycle,
        description: options.description,
        recordingEnabled: options.recordingEnabled,
        waitingRoomEnabled: options.waitingRoomEnabled,
        participantIds: options.participantIds,
        classIds: options.classIds,
      })
    );
    this._meetings.update(list => [result.meeting, ...list]);
    this.lastCreatedId.set(result.meeting.id);
    return result;
  }

  async start(id: string): Promise<void> {
    const updated = await firstValueFrom(
      this.http.patch<Meeting>(`${API}/meetings/${id}/start`, {})
    );
    this._meetings.update(list => list.map(m => m.id === id ? updated : m));
  }

  async join(meetingId: string, password: string): Promise<JoinResult> {
    const result = await firstValueFrom(
      this.http.post<JoinResult>(`${API}/meetings/join`, { meetingId, password })
    );
    if (result.ok && this.joinedId() !== result.meeting.id) {
      this._meetings.update(list => list.map(m => m.id === result.meeting.id ? result.meeting : m));
      this.joinedId.set(result.meeting.id);
      this.joinedMeeting.set(result.meeting);
    }
    return result;
  }

  async end(id: string): Promise<void> {
    const updated = await firstValueFrom(
      this.http.patch<Meeting>(`${API}/meetings/${id}/end`, {})
    );
    this._meetings.update(list => list.map(m => m.id === id ? updated : m));
    if (this.joinedId() === id) {
      this.joinedId.set(null);
      this.joinedMeeting.set(null);
    }
  }

  saveWhiteboard(meetingId: string, imageData: string): boolean {
    try { localStorage.setItem(`${this.WHITEBOARD_PREFIX}${meetingId}`, imageData); return true; }
    catch { return false; }
  }

  loadWhiteboard(meetingId: string): string | null {
    try { return localStorage.getItem(`${this.WHITEBOARD_PREFIX}${meetingId}`); }
    catch { return null; }
  }

  clearWhiteboard(meetingId: string): boolean {
    try { localStorage.removeItem(`${this.WHITEBOARD_PREFIX}${meetingId}`); return true; }
    catch { return false; }
  }
}
