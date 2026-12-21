import { Component, EventEmitter, HostListener, Input, Output, inject, signal } from '@angular/core';
import { ArchiveService, ArchiveFileDto } from '../../../core/services/archive.service';
import { ARCHIVE_STYLES, MAX_UPLOAD_SIZE, formatSize, errMsg } from '../../../core/services/archive.utils';
import { ARCHIVE_ACCEPT, ARCHIVE_FORMAT_HINT, importFormatError } from '../../../core/services/archive.formats';

interface UploadItem {
  id: number;
  file: File;
  folderId: string | null;
  note?: string;
  progress: number;
  status: 'pending' | 'uploading' | 'done' | 'error';
  error?: string;
}

const CONCURRENCY = 2;

function hasFiles(e: DragEvent): boolean {
  return !!e.dataTransfer?.types?.includes('Files');
}

@Component({
  selector: 'app-archive-upload-zone',
  standalone: true,
  host: { '[class.is-card]': "variant === 'card'" },
  template: `
    <label class="upload-label" [class.btn-primary]="variant === 'button'" [class.dz]="variant === 'card'">
      <svg class="cloud" viewBox="0 0 24 24" aria-hidden="true"><path d="M7 18a4 4 0 0 1-.6-7.96 6 6 0 0 1 11.5-1.3A4.5 4.5 0 0 1 17.5 18"/><path d="M12 20v-8m-3 3 3-3 3 3"/></svg>
      @if (variant === 'card') {
        <span class="dz-title">Importer des fichiers</span>
        <span class="dz-sub">Glissez-déposez n'importe où ou cliquez pour parcourir</span>
        <span class="upload-hint">{{ formatHint }}</span>
      } @else {
        Importer des fichiers
      }
      <input class="upload-input" aria-label="Importer des fichiers" type="file" [accept]="accept" multiple (change)="onPick($event)" />
    </label>
    @if (variant !== 'card') {
      <span class="upload-hint">{{ formatHint }}</span>
    }

    @if (dragging()) {
      <div class="drop-overlay" aria-hidden="true">
        <div class="drop-box">Déposez vos fichiers pour les ajouter</div>
      </div>
    }

    @if (items().length) {
      <aside class="upload-panel" aria-live="polite" aria-label="Envois en cours">
        <header>
          <strong>Envois</strong>
          <button type="button" class="btn-ghost btn-sm" (click)="dismissFinished()">Masquer les envois terminés</button>
        </header>
        <ul>
          @for (item of items(); track item.id) {
            <li [class.is-error]="item.status === 'error'">
              <div class="row">
                <span class="name">{{ item.file.name }}</span>
                <span class="state">
                  @switch (item.status) {
                    @case ('pending') { En attente }
                    @case ('uploading') { {{ item.progress }} % }
                    @case ('done') { Terminé }
                    @case ('error') { Échec }
                  }
                </span>
              </div>
              @if (item.status === 'error') {
                <p class="err">{{ item.error }} <button type="button" class="link-btn" (click)="retry(item)">Réessayer</button></p>
              } @else {
                <div class="bar"><span [style.width.%]="item.status === 'done' ? 100 : item.progress"></span></div>
              }
              @if (item.note) {
                <p class="note">{{ item.note }}</p>
              }
            </li>
          }
        </ul>
      </aside>
    }
  `,
  styles: [ARCHIVE_STYLES, `
    :host { display: inline-flex; flex-direction: column; align-items: flex-start; gap: 6px; max-width: 100%; }
    :host(.is-card) { display: flex; align-items: stretch; width: 100%; height: 100%; }
    .cloud { width: 18px; height: 18px; fill: none; stroke: currentColor; stroke-width: 1.7; stroke-linecap: round; stroke-linejoin: round; }
    .dz { flex: 1; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 3px; min-height: 120px; padding: 14px 16px; text-align: center; color: var(--a-accent); background: var(--a-accent-soft); border: 1.5px dashed var(--a-accent); border-radius: calc(var(--a-radius, 10px) + 4px); transition: background .15s, box-shadow .15s; }
    .dz:hover { background: color-mix(in srgb, var(--a-accent) 12%, var(--a-surface)); box-shadow: var(--a-elev); }
    .dz .cloud { width: 38px; height: 38px; margin-bottom: 4px; }
    .dz-title { font-size: .95rem; font-weight: 650; }
    .dz-sub { font-size: .78rem; color: var(--a-muted); }
    .dz .upload-hint { max-width: 100%; text-align: center; margin-top: 2px; }
    .upload-hint { font-size: .6875rem; color: var(--a-muted); max-width: 290px; line-height: 1.4; }
    .link-btn { background: none; border: 0; padding: 0; color: var(--a-accent); font: inherit; text-decoration: underline; cursor: pointer; }
    .upload-label { cursor: pointer; position: relative; overflow: hidden; }
    .upload-input { position: absolute; inset: 0; width: 100%; height: 100%; opacity: 0; cursor: pointer; }
    .upload-label:focus-within { outline: 3px solid var(--a-accent); outline-offset: 3px; }
    .drop-overlay { position: fixed; inset: 0; z-index: 90; background: rgba(10, 10, 15, .45); backdrop-filter: blur(2px); display: flex; align-items: center; justify-content: center; pointer-events: none; padding: 1rem; }
    .drop-box { width: 100%; height: 100%; display: flex; align-items: center; justify-content: center; border: 2px dashed var(--a-accent); border-radius: 16px; background: color-mix(in srgb, var(--a-surface) 88%, transparent); color: var(--a-accent); font-size: 1.15rem; font-weight: 650; }
    .upload-panel { position: fixed; right: 1rem; bottom: 1rem; z-index: 80; width: min(360px, calc(100vw - 2rem)); max-height: 50vh; overflow: auto; background: var(--a-surface); border: 1px solid var(--a-border); border-radius: 12px; box-shadow: 0 12px 32px rgba(0, 0, 0, .18); padding: .7rem .9rem .8rem; }
    .upload-panel header { display: flex; justify-content: space-between; align-items: center; margin-bottom: .5rem; font-size: .875rem; }
    .upload-panel ul { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: .7rem; }
    .row { display: flex; justify-content: space-between; gap: .75rem; font-size: .8rem; }
    .name { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-weight: 500; }
    .state { color: var(--a-muted); white-space: nowrap; font-variant-numeric: tabular-nums; }
    .bar { height: 6px; background: var(--a-border); border-radius: 2px; margin-top: .3rem; overflow: hidden; }
    .bar span { display: block; height: 100%; background: var(--a-accent); border-radius: 2px; transition: width .15s; }
    .err { margin: .25rem 0 0; font-size: .75rem; color: var(--a-danger); }
    .note { margin: .25rem 0 0; font-size: .72rem; color: #b45309; }

    @media (prefers-reduced-motion: reduce) { .bar span { transition: none; } }
  `],
})
export class ArchiveUploadZoneComponent {
  private readonly api = inject(ArchiveService);

  /** Dossier cible (null = racine). */
  @Input() folderId: string | null = null;
  /** 'button' (compact) ou 'card' (grande zone de dépôt). */
  @Input() variant: 'button' | 'card' = 'button';
  /** Espace restant en octets (null = inconnu, pas de contrôle côté interface). */
  @Input() remaining: number | null = null;
  @Output() uploaded = new EventEmitter<ArchiveFileDto[]>();

  items = signal<UploadItem[]>([]);
  dragging = signal(false);

  readonly accept = ARCHIVE_ACCEPT;
  readonly formatHint = ARCHIVE_FORMAT_HINT;

  private dragDepth = 0;
  private nextId = 1;

  // ─── Glisser-déposer (toute la fenêtre) ───────────────────────

  @HostListener('window:dragenter', ['$event'])
  onDragEnter(e: DragEvent) {
    if (!hasFiles(e)) return;
    e.preventDefault();
    this.dragDepth++;
    this.dragging.set(true);
  }

  @HostListener('window:dragleave', ['$event'])
  onDragLeave(e: DragEvent) {
    if (!hasFiles(e)) return;
    this.dragDepth = Math.max(0, this.dragDepth - 1);
    if (!this.dragDepth) this.dragging.set(false);
  }

  @HostListener('window:dragover', ['$event'])
  onDragOver(e: DragEvent) {
    if (hasFiles(e)) e.preventDefault();
  }

  @HostListener('window:drop', ['$event'])
  onDrop(e: DragEvent) {
    if (!hasFiles(e)) return;
    e.preventDefault();
    this.dragDepth = 0;
    this.dragging.set(false);
    // Un dossier ou le fil d'Ariane peut cibler le dépôt en posant `__archiveFolder` sur l'événement.
    const target = '__archiveFolder' in e ? ((e as any).__archiveFolder as string | null) : this.folderId;
    void this.enqueue(Array.from(e.dataTransfer?.files ?? []), target);
  }

  // ─── Sélection via le bouton ──────────────────────────────────

  onPick(event: Event) {
    const input = event.target as HTMLInputElement;
    const files = Array.from(input.files ?? []);
    input.value = '';
    void this.enqueue(files);
  }

  dismissFinished() {
    this.items.update(list => list.filter(i => i.status === 'pending' || i.status === 'uploading'));
  }

  // ─── File d'attente ───────────────────────────────────────────

  private async enqueue(files: File[], folderId: string | null = this.folderId) {
    if (!files.length) return;

    let budget = this.remaining;
    const created: UploadItem[] = files.map(file => {
      const formatError = importFormatError(file);
      const tooBig = file.size > MAX_UPLOAD_SIZE;
      const noRoom = !tooBig && budget !== null && file.size > budget;
      if (!formatError && !tooBig && !noRoom && budget !== null) budget -= file.size;
      const error = formatError ?? (tooBig
        ? `Trop volumineux (${formatSize(file.size)}, maximum 100 Mo).`
        : noRoom ? `Espace de stockage insuffisant (${formatSize(budget ?? 0)} restants).` : undefined);
      return { id: this.nextId++, file, folderId, progress: 0, status: error ? 'error' : 'pending', error } as UploadItem;
    });
    this.items.update(list => [...list, ...created]);

    const pending = created.filter(i => i.status === 'pending');
    const results: ArchiveFileDto[] = [];
    let cursor = 0;

    const worker = async () => {
      while (cursor < pending.length) {
        const item = pending[cursor++];
        this.patch(item.id, { status: 'uploading' });
        try {
          const dto = await this.api.uploadFile(item.file, item.folderId, p => this.patch(item.id, { progress: p }));
          results.push(dto);
          const note = (dto as { duplicate?: boolean }).duplicate
            ? 'Doublon possible : un fichier identique existe déjà dans ce dossier.'
            : undefined;
          this.patch(item.id, { status: 'done', progress: 100, note });
        } catch (e) {
          this.patch(item.id, { status: 'error', error: errMsg(e, "Erreur lors de l'envoi.") });
        }
      }
    };

    await Promise.all(Array.from({ length: Math.min(CONCURRENCY, pending.length) }, worker));

    if (results.length) this.uploaded.emit(results);

    // Les envois réussis disparaissent ; les échecs restent visibles.
    setTimeout(() => this.items.update(list => list.filter(i => i.status !== 'done' || !!i.note)), 2500);
    setTimeout(() => this.items.update(list => list.filter(i => i.status !== 'done')), 9000);
  }

  // ─── Collage et nouvel essai ───────────────────

  @HostListener('window:paste', ['$event'])
  onPaste(e: ClipboardEvent) {
    const files = Array.from(e.clipboardData?.files ?? []);
    const t = e.target as HTMLElement | null;
    if (!files.length || (t && /^(INPUT|TEXTAREA)$/.test(t.tagName))) return;
    e.preventDefault();
    void this.enqueue(files.map(f => (f.name === 'image.png' ? new File([f], `capture-${Date.now()}.png`, { type: f.type }) : f)));
  }

  retry(item: UploadItem) {
    this.items.update(list => list.filter(i => i.id !== item.id));
    void this.enqueue([item.file], item.folderId);
  }


  private patch(id: number, changes: Partial<UploadItem>) {
    this.items.update(list => list.map(i => (i.id === id ? { ...i, ...changes } : i)));
  }
}