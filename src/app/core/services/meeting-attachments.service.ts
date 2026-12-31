import { Injectable, signal, inject } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { firstValueFrom } from 'rxjs';
import { RoomSyncService } from './room-sync.service';
import { API_BASE } from './api.config';

export type AttachmentKind = 'whiteboard' | 'file';

export interface MeetingAttachment {
  id: string;
  meetingId: string;
  name: string;
  size: number;
  mime: string;
  kind: AttachmentKind;
  author: string;
  addedAt: string;
}

export const MAX_ATTACHMENT_BYTES = 25 * 1024 * 1024;

const API = API_BASE;

@Injectable({ providedIn: 'root' })
export class MeetingAttachmentsService {
  private readonly http = inject(HttpClient);
  private readonly roomSync = inject(RoomSyncService);

  readonly items = signal<MeetingAttachment[]>([]);
  readonly ready = signal(false);

  forMeeting(meetingId: string): MeetingAttachment[] {
    return this.items().filter(a => a.meetingId === meetingId);
  }

  count(meetingId: string): number {
    return this.items().filter(a => a.meetingId === meetingId).length;
  }

  async loadForMeeting(meetingId: string): Promise<void> {
    const list = await firstValueFrom(
      this.http.get<MeetingAttachment[]>(`${API}/meetings/${meetingId}/attachments`)
    );
    this.items.update(current => {
      const others = current.filter(a => a.meetingId !== meetingId);
      return [...list, ...others];
    });
    this.ready.set(true);
    // Écouter les événements temps réel pour cette réunion
    this.roomSync.onAttachmentAdded(att => {
      if (att.meetingId !== meetingId) return;
      this.items.update(list => [att, ...list.filter(a => a.id !== att.id)]);
    });
    this.roomSync.onAttachmentRemoved(({ id }) => {
      this.items.update(list => list.filter(a => a.id !== id));
    });
  }

  async add(
    meetingId: string,
    blob: Blob,
    options: { name: string; kind: AttachmentKind; author: string },
  ): Promise<MeetingAttachment> {
    if (blob.size > MAX_ATTACHMENT_BYTES) {
      throw new Error('« ' + options.name + ' » dépasse 25 Mo.');
    }
    const form = new FormData();
    form.append('file', blob, options.name);
    const att = await firstValueFrom(
      this.http.post<MeetingAttachment>(
        `${API}/meetings/${meetingId}/attachments?kind=${options.kind}`,
        form,
      )
    );
    // Mettre à jour localement
    this.items.update(list => [att, ...list.filter(a => a.id !== att.id)]);
    // Notifier les autres participants
    this.roomSync.emitAttachmentAdded(meetingId, att);
    // Nouvelle version : retirer les anciennes du même nom et du même auteur
    const previous = this.forMeeting(meetingId).filter(a =>
      a.id !== att.id && a.name === att.name && a.kind === att.kind && a.author === att.author);
    for (const old of previous) {
      await this.remove(old.id).catch(e => console.warn('[attachments] ancienne version conservée', e));
    }
    return att;
  }

  /** Retourne une URL signée S3 pour télécharger le fichier. */
  async blob(id: string): Promise<string> {
    const { url } = await firstValueFrom(
      this.http.get<{ url: string }>(`${API}/attachments/${id}/url`)
    );
    return url;
  }

  async remove(id: string): Promise<void> {
    const att = this.items().find(a => a.id === id);
    await firstValueFrom(this.http.delete(`${API}/attachments/${id}`));
    this.items.update(list => list.filter(a => a.id !== id));
    // Notifier les autres participants
    if (att) this.roomSync.emitAttachmentRemoved(att.meetingId, id);
  }
}
