import { Injectable, signal } from '@angular/core';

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

const DB_NAME = 'athir-meetings';
const META = 'attachments';
const BLOBS = 'blobs';

/**
 * Pièces jointes des réunions (images du tableau blanc + fichiers ajoutés).
 *
 * Les métadonnées sont exposées en signal et les fichiers sont conservés dans IndexedDB
 * (localStorage est trop petit). Quand l’API sera prête, seules les méthodes `hydrate`,
 * `add`, `blob` et `remove` sont à brancher sur le backend : les composants n’y touchent pas.
 */
@Injectable({ providedIn: 'root' })
export class MeetingAttachmentsService {
  /** Toutes les pièces jointes connues, toutes réunions confondues. */
  readonly items = signal<MeetingAttachment[]>([]);
  readonly ready = signal(false);

  private dbPromise?: Promise<IDBDatabase | null>;
  /** Repli si IndexedDB est indisponible (navigation privée, etc.) : valable pour la session. */
  private readonly memory = new Map<string, Blob>();

  constructor() {
    void this.hydrate();
  }

  forMeeting(meetingId: string): MeetingAttachment[] {
    return this.items().filter((item) => item.meetingId === meetingId);
  }

  count(meetingId: string): number {
    return this.items().reduce((total, item) => total + (item.meetingId === meetingId ? 1 : 0), 0);
  }

  /**
   * Ajoute (ou remplace, si `id` existe déjà) une pièce jointe.
   * Lève une Error au message lisible en cas d’échec.
   */
  async add(
    meetingId: string,
    blob: Blob,
    options: { name: string; kind: AttachmentKind; author: string; id?: string },
  ): Promise<MeetingAttachment> {
    if (blob.size > MAX_ATTACHMENT_BYTES) {
      throw new Error('« ' + options.name + ' » dépasse 25 Mo.');
    }
    const attachment: MeetingAttachment = {
      id: options.id ?? 'att-' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7),
      meetingId,
      name: options.name,
      size: blob.size,
      mime: blob.type || 'application/octet-stream',
      kind: options.kind,
      author: options.author,
      addedAt: new Date().toISOString(),
    };
    const db = await this.open();
    if (db) {
      try {
        await new Promise<void>((resolve, reject) => {
          const tx = db.transaction([META, BLOBS], 'readwrite');
          tx.objectStore(META).put(attachment);
          tx.objectStore(BLOBS).put(blob, attachment.id);
          tx.oncomplete = () => resolve();
          tx.onerror = () => reject(tx.error);
          tx.onabort = () => reject(tx.error);
        });
      } catch {
        throw new Error('Enregistrement impossible : espace de stockage insuffisant.');
      }
    } else {
      this.memory.set(attachment.id, blob);
    }
    this.items.update((list) => [attachment, ...list.filter((item) => item.id !== attachment.id)]);
    return attachment;
  }

  async blob(id: string): Promise<Blob | null> {
    const db = await this.open();
    if (!db) return this.memory.get(id) ?? null;
    return new Promise((resolve) => {
      const request = db.transaction(BLOBS, 'readonly').objectStore(BLOBS).get(id);
      request.onsuccess = () => resolve((request.result as Blob | undefined) ?? null);
      request.onerror = () => resolve(null);
    });
  }

  async remove(id: string): Promise<void> {
    const db = await this.open();
    if (db) {
      await new Promise<void>((resolve) => {
        const tx = db.transaction([META, BLOBS], 'readwrite');
        tx.objectStore(META).delete(id);
        tx.objectStore(BLOBS).delete(id);
        tx.oncomplete = () => resolve();
        tx.onerror = () => resolve();
        tx.onabort = () => resolve();
      });
    }
    this.memory.delete(id);
    this.items.update((list) => list.filter((item) => item.id !== id));
  }

  private async hydrate(): Promise<void> {
    const db = await this.open();
    if (db) {
      const stored = await new Promise<MeetingAttachment[]>((resolve) => {
        const request = db.transaction(META, 'readonly').objectStore(META).getAll();
        request.onsuccess = () => resolve(request.result as MeetingAttachment[]);
        request.onerror = () => resolve([]);
      });
      this.items.update((current) => {
        const known = new Set(current.map((item) => item.id));
        return [...current, ...stored.filter((item) => !known.has(item.id))].sort((a, b) =>
          b.addedAt.localeCompare(a.addedAt),
        );
      });
    }
    this.ready.set(true);
  }

  private open(): Promise<IDBDatabase | null> {
    this.dbPromise ??= new Promise((resolve) => {
      if (typeof indexedDB === 'undefined') return resolve(null);
      try {
        const request = indexedDB.open(DB_NAME, 1);
        request.onupgradeneeded = () => {
          const db = request.result;
          if (!db.objectStoreNames.contains(META)) db.createObjectStore(META, { keyPath: 'id' });
          if (!db.objectStoreNames.contains(BLOBS)) db.createObjectStore(BLOBS);
        };
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => resolve(null);
        request.onblocked = () => resolve(null);
      } catch {
        resolve(null);
      }
    });
    return this.dbPromise;
  }
}
