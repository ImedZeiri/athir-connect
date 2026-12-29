import {
  Component,
  computed,
  inject,
  Input,
  OnChanges,
  OnDestroy,
  signal,
  HostListener,
} from '@angular/core';
import { DomSanitizer, SafeResourceUrl } from '@angular/platform-browser';
import { AuthService } from '../../../core/services/auth.service';
import {
  MeetingAttachment,
  MeetingAttachmentsService,
} from '../../../core/services/meeting-attachments.service';
import {
  downloadFile,
  formatBytes,
  IconName,
  initialsOf,
  MEETING_THEME,
  MeetIconComponent,
} from './meetings-shared';

type Filter = 'all' | 'whiteboard' | 'file';
type Preview = 'image' | 'pdf' | 'video' | 'audio' | null;

function previewKind(mime: string): Preview {
  if (mime.startsWith('image/')) return 'image';
  if (mime === 'application/pdf') return 'pdf';
  if (mime.startsWith('video/')) return 'video';
  if (mime.startsWith('audio/')) return 'audio';
  return null;
}

/** Vignette : charge le fichier depuis le service et libère l’URL à la destruction. */
@Component({
  selector: 'app-attachment-thumb',
  standalone: true,
  imports: [MeetIconComponent],
  template: `
    @if (url(); as src) {
      <img [src]="src" alt="" loading="lazy" />
    } @else {
      <app-meet-icon [name]="icon" />
    }
  `,
  styles: [
    `
      :host { display: grid; width: 100%; height: 100%; place-items: center; overflow: hidden; }
      img { width: 100%; height: 100%; object-fit: cover; }
      app-meet-icon { width: 18px; height: 18px; }
    `,
  ],
})
export class AttachmentThumbComponent implements OnChanges {
  @Input({ required: true }) attachment!: MeetingAttachment;
  private readonly service = inject(MeetingAttachmentsService);
  readonly url = signal('');
  private current = '';

  get icon(): IconName {
    const kind = previewKind(this.attachment.mime);
    return kind === 'image' ? 'image' : kind === 'video' ? 'camera' : 'file';
  }

  async ngOnChanges(): Promise<void> {
    if (previewKind(this.attachment.mime) !== 'image' || this.current === this.attachment.id) return;
    this.current = this.attachment.id;
    const url = await this.service.blob(this.attachment.id);
    if (!url || this.current !== this.attachment.id) return;
    this.url.set(url);
  }
}

@Component({
  selector: 'app-meeting-attachments',
  standalone: true,
  imports: [MeetIconComponent, AttachmentThumbComponent],
  template: `
    <section class="attachments" [class.dragging]="dragging()" aria-label="Pièces jointes"
      (dragover)="dragOver($event)" (dragleave)="dragging.set(false)" (drop)="drop($event)">
      <div class="head">
        <div class="title">
          <span class="kicker">Pièces jointes</span>
          <strong>{{ files().length }} fichier(s)</strong>
        </div>
        <button type="button" class="btn btn-primary" (click)="picker.click()" [disabled]="busy()">
          <app-meet-icon name="upload" /> Joindre
        </button>
        <input #picker type="file" multiple hidden (change)="pick($event)" />
      </div>

      @if (files().length) {
        <div class="filters" role="group" aria-label="Filtrer les pièces jointes">
          @for (f of filters; track f.id) {
            <button type="button" [class.active]="filter() === f.id" [attr.aria-pressed]="filter() === f.id" (click)="filter.set(f.id)">
              {{ f.label }} <span>{{ countOf(f.id) }}</span>
            </button>
          }
        </div>
      }

      <ul class="list">
        @for (file of visible(); track file.id) {
          <li class="item">
            <button type="button" class="thumb" (click)="open(file)" [attr.aria-label]="'Ouvrir ' + file.name">
              <app-attachment-thumb [attachment]="file" />
            </button>
            <div class="info">
              <strong [title]="file.name">{{ file.name }}</strong>
              <small>
                {{ size(file.size) }} · {{ file.kind === 'whiteboard' ? 'Tableau blanc' : 'Fichier' }}
              </small>
              <small class="by"><span class="avatar" aria-hidden="true">{{ initials(file.author) }}</span>{{ file.author }} · {{ when(file.addedAt) }}</small>
            </div>
            <div class="row-actions">
              <button type="button" class="icon" (click)="open(file)" [attr.aria-label]="'Voir ' + file.name" title="Voir"><app-meet-icon name="eye" /></button>
              <button type="button" class="icon" (click)="download(file)" [attr.aria-label]="'Télécharger ' + file.name" title="Télécharger"><app-meet-icon name="download" /></button>
              @if (canDelete(file)) {
                <button type="button" class="icon danger" (click)="pendingDelete.set(file)" [attr.aria-label]="'Supprimer ' + file.name" title="Supprimer"><app-meet-icon name="trash" /></button>
              }
            </div>
          </li>
        } @empty {
          <li class="empty">
            <span class="empty-icon"><app-meet-icon name="paperclip" /></span>
            <strong>Aucune pièce jointe</strong>
            <p>Glissez des fichiers ici, cliquez sur « Joindre », ou enregistrez le tableau blanc depuis la salle.</p>
          </li>
        }
      </ul>
      <p class="hint">Visible par tous les participants · 25 Mo max par fichier</p>
    </section>

    @if (viewer(); as v) {
      <div class="backdrop viewer-backdrop" (click)="closeViewer()">
        <section class="viewer" role="dialog" aria-modal="true" [attr.aria-label]="v.file.name" (click)="$event.stopPropagation()">
          <header>
            <div>
              <strong>{{ v.file.name }}</strong>
              <small>{{ size(v.file.size) }} · {{ v.file.author }}</small>
            </div>
            <div class="row-actions">
              @if (previewables().length > 1 && v.kind) {
                <button type="button" class="icon" (click)="step(-1)" aria-label="Précédent" title="Précédent (←)"><app-meet-icon name="back" /></button>
                <button type="button" class="icon next" (click)="step(1)" aria-label="Suivant" title="Suivant (→)"><app-meet-icon name="back" /></button>
              }
              <button type="button" class="icon" (click)="download(v.file)" aria-label="Télécharger" title="Télécharger"><app-meet-icon name="download" /></button>
              <button type="button" class="icon" (click)="closeViewer()" aria-label="Fermer" title="Fermer"><app-meet-icon name="close" /></button>
            </div>
          </header>
          <div class="stage">
            @switch (v.kind) {
              @case ('image') { <img [src]="v.url" [alt]="v.file.name" /> }
              @case ('pdf') { <iframe [src]="v.safeUrl" [title]="v.file.name"></iframe> }
              @case ('video') { <video [src]="v.url" controls playsinline></video> }
              @case ('audio') { <audio [src]="v.url" controls></audio> }
              @default {
                <div class="no-preview">
                  <app-meet-icon name="file" />
                  <p>Aperçu indisponible pour ce type de fichier.</p>
                  <button type="button" class="btn btn-primary" (click)="download(v.file)"><app-meet-icon name="download" /> Télécharger</button>
                </div>
              }
            }
          </div>
        </section>
      </div>
    }

    @if (pendingDelete(); as target) {
      <div class="backdrop" (click)="pendingDelete.set(null)">
        <section class="dialog" role="dialog" aria-modal="true" aria-labelledby="del-title" (click)="$event.stopPropagation()">
          <span class="kicker">Confirmation</span>
          <h2 id="del-title">Supprimer cette pièce jointe ?</h2>
          <p>« {{ target.name }} » ne sera plus accessible aux participants.</p>
          <div class="dialog-actions">
            <button type="button" class="btn btn-outline" (click)="pendingDelete.set(null)">Annuler</button>
            <button type="button" class="btn btn-danger" (click)="confirmDelete(target)">Supprimer</button>
          </div>
        </section>
      </div>
    }
    @if (toast()) {
      <div class="toast" role="status">{{ toast() }}</div>
    }
  `,
  styles: [
    MEETING_THEME,
    `
      :host { display: flex; min-height: 0; flex: 1; flex-direction: column; }
      .attachments { display: flex; min-height: 0; flex: 1; flex-direction: column; gap: 8px; padding: 8px; border: 2px dashed transparent; border-radius: 10px; transition: border-color 140ms ease, background 140ms ease; }
      .attachments.dragging { border-color: var(--accent); background: rgb(59 130 246 / 6%); }
      .head { display: flex; align-items: center; justify-content: space-between; gap: 8px; }
      .title { display: flex; flex-direction: column; gap: 1px; }
      .title strong { font-size: .8rem; }
      .head .btn app-meet-icon { width: 13px; height: 13px; }
      .filters { display: flex; flex-wrap: wrap; gap: 4px; }
      .filters button { display: inline-flex; align-items: center; gap: 5px; padding: 3px 9px; border: 1px solid var(--border); border-radius: 99px; background: var(--surface); color: var(--ink-secondary); font: inherit; font-size: .64rem; font-weight: 700; cursor: pointer; }
      .filters button.active { border-color: var(--navy); background: var(--navy); color: #fff; }
      .filters span { opacity: .7; }
      .list { display: flex; min-height: 0; flex: 1; flex-direction: column; gap: 6px; margin: 0; padding: 0; overflow-y: auto; list-style: none; }
      .item { display: grid; grid-template-columns: 44px minmax(0, 1fr) auto; align-items: center; gap: 9px; padding: 7px; border: 1px solid var(--border); border-radius: 10px; background: var(--surface); animation: item-in 200ms ease-out backwards; }
      .item:hover { border-color: #c7d2e5; box-shadow: 0 6px 16px rgb(17 30 54 / 7%); }
      .thumb { display: block; width: 44px; height: 44px; padding: 0; overflow: hidden; border: 1px solid var(--border-subtle); border-radius: 8px; background: var(--navy-soft); color: var(--navy); cursor: pointer; }
      .info { display: flex; min-width: 0; flex-direction: column; gap: 1px; }
      .info strong { overflow: hidden; font-size: .72rem; text-overflow: ellipsis; white-space: nowrap; }
      .info small { color: var(--muted); font-size: .62rem; }
      .by { display: inline-flex; align-items: center; gap: 5px; }
      .avatar { display: grid; width: 14px; height: 14px; flex: 0 0 14px; place-items: center; border-radius: 50%; background: var(--navy); color: #fff; font-size: .4rem; font-weight: 800; }
      .row-actions { display: flex; align-items: center; gap: 2px; }
      .icon { display: grid; width: 26px; height: 26px; place-items: center; padding: 0; border: 0; border-radius: 7px; background: transparent; color: var(--muted); cursor: pointer; }
      .icon:hover { background: var(--navy-soft); color: var(--navy); }
      .icon.danger:hover { background: var(--danger-soft); color: var(--danger); }
      .icon app-meet-icon { width: 14px; height: 14px; }
      .empty { display: grid; justify-items: center; gap: 5px; padding: 24px 12px; border: 1px dashed #cbd5e1; border-radius: 10px; background: var(--surface); text-align: center; }
      .empty-icon { display: grid; width: 34px; height: 34px; place-items: center; border-radius: 10px; background: var(--navy-soft); }
      .empty strong { font-size: .78rem; }
      .empty p { max-width: 240px; font-size: .66rem; }
      .hint { margin: 0; color: var(--muted); font-size: .6rem; text-align: center; }
      .viewer-backdrop { z-index: 1450; }
      .viewer { display: flex; width: min(100%, 980px); height: min(100%, 720px); flex-direction: column; overflow: hidden; border-radius: 14px; background: var(--surface); box-shadow: 0 20px 56px rgb(11 20 38 / 40%); animation: pop-in 200ms ease-out; }
      .viewer header { display: flex; align-items: center; justify-content: space-between; gap: 10px; padding: 8px 12px; border-bottom: 1px solid var(--border); }
      .viewer header div:first-child { display: flex; min-width: 0; flex-direction: column; }
      .viewer header strong { overflow: hidden; font-size: .8rem; text-overflow: ellipsis; white-space: nowrap; }
      .viewer header small { color: var(--muted); font-size: .64rem; }
      .next app-meet-icon { transform: scaleX(-1); }
      .stage { display: grid; min-height: 0; flex: 1; place-items: center; background: var(--canvas); }
      .stage img, .stage video { max-width: 100%; max-height: 100%; object-fit: contain; }
      .stage iframe { width: 100%; height: 100%; border: 0; background: #fff; }
      .no-preview { display: grid; justify-items: center; gap: 8px; color: var(--muted); font-size: .74rem; }
      .no-preview app-meet-icon { width: 34px; height: 34px; }
      @keyframes item-in { from { opacity: 0; transform: translateY(5px); } }
      /* Thème clair compact */
      :host { --accent: #2f5bea; --surface: #fff; --canvas: #f3f5f9; --border: #e2e7ef; --muted: #5b667a; --navy: #2f5bea; --navy-soft: #eef2fd; color: #172033; }
      .kicker { display: none; }
      .head .btn { min-height: 30px; padding: 4px 10px; }
      .title strong { font-size: 13px; }
      .filters button { font-size: 11px; }
      .item { grid-template-columns: 36px minmax(0, 1fr) auto; padding: 6px; }
      .item:hover { box-shadow: none; background: #f8faff; }
      .thumb { width: 36px; height: 36px; }
      .info strong { font-size: 12px; }
      .info small, .hint { font-size: 11px; }
      .icon { width: 28px; height: 28px; }
      .dialog .kicker { display: block; }
      .head .btn, .title strong, .info strong { font-size: 11px; }
      .filters button, .info small, .hint, .empty p { font-size: 10px; }
    `,
  ],
})
export class MeetingAttachmentsComponent implements OnDestroy {
  private readonly service = inject(MeetingAttachmentsService);
  private readonly auth = inject(AuthService);
  private readonly sanitizer = inject(DomSanitizer);

  private readonly id = signal('');
  @Input({ required: true }) set meetingId(value: string) {
    this.id.set(value);
  }
  /** Les enseignants / responsables peuvent supprimer n’importe quelle pièce jointe. */
  @Input() canModerate = false;

  readonly filters: { id: Filter; label: string }[] = [
    { id: 'all', label: 'Tout' },
    { id: 'whiteboard', label: 'Tableau blanc' },
    { id: 'file', label: 'Fichiers' },
  ];
  readonly filter = signal<Filter>('all');
  readonly dragging = signal(false);
  readonly busy = signal(false);
  readonly toast = signal('');
  readonly pendingDelete = signal<MeetingAttachment | null>(null);
  readonly viewer = signal<{ file: MeetingAttachment; url: string; safeUrl: SafeResourceUrl; kind: Preview } | null>(null);

  readonly files = computed(() => this.service.items().filter((item) => item.meetingId === this.id()));
  readonly visible = computed(() => this.files().filter((item) => this.filter() === 'all' || item.kind === this.filter()));
  readonly previewables = computed(() => this.visible().filter((item) => previewKind(item.mime)));

  private toastTimer?: ReturnType<typeof setTimeout>;

  private get me(): string {
    return this.auth.currentUser()?.name || 'Participant';
  }

  @HostListener('document:keydown', ['$event'])
  onKey(event: KeyboardEvent): void {
    if (!this.viewer()) return;
    if (event.key === 'Escape') this.closeViewer();
    else if (event.key === 'ArrowRight') this.step(1);
    else if (event.key === 'ArrowLeft') this.step(-1);
  }

  ngOnDestroy(): void {
    clearTimeout(this.toastTimer);
    this.closeViewer();
  }

  countOf(filter: Filter): number {
    return filter === 'all' ? this.files().length : this.files().filter((item) => item.kind === filter).length;
  }

  size(bytes: number): string {
    return formatBytes(bytes);
  }

  initials(name: string): string {
    return initialsOf(name);
  }

  when(iso: string): string {
    const date = new Date(iso);
    return isNaN(date.getTime())
      ? ''
      : date.toLocaleString('fr-FR', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
  }

  canDelete(file: MeetingAttachment): boolean {
    return this.canModerate || file.author === this.me;
  }

  pick(event: Event): void {
    const input = event.target as HTMLInputElement;
    void this.upload(Array.from(input.files ?? []));
    input.value = '';
  }

  dragOver(event: DragEvent): void {
    if (!event.dataTransfer?.types.includes('Files')) return;
    event.preventDefault();
    this.dragging.set(true);
  }

  drop(event: DragEvent): void {
    event.preventDefault();
    this.dragging.set(false);
    void this.upload(Array.from(event.dataTransfer?.files ?? []));
  }

  private async upload(list: File[]): Promise<void> {
    if (!list.length) return;
    this.busy.set(true);
    let done = 0;
    for (const file of list) {
      try {
        await this.service.add(this.id(), file, { name: file.name, kind: 'file', author: this.me });
        done++;
      } catch (error) {
        this.notify(error instanceof Error ? error.message : 'Ajout impossible.');
      }
    }
    this.busy.set(false);
    if (done) this.notify(done === 1 ? 'Fichier joint à la réunion.' : done + ' fichiers joints à la réunion.');
    if (done && this.filter() === 'whiteboard') this.filter.set('all');
  }

  async open(file: MeetingAttachment): Promise<void> {
    const url = await this.service.blob(file.id);
    if (!url) {
      this.notify('Fichier introuvable.');
      return;
    }
    this.closeViewer();
    this.viewer.set({ file, url, safeUrl: this.sanitizer.bypassSecurityTrustResourceUrl(url), kind: previewKind(file.mime) });
  }

  step(direction: 1 | -1): void {
    const current = this.viewer();
    const list = this.previewables();
    if (!current || list.length < 2) return;
    const index = list.findIndex((item) => item.id === current.file.id);
    void this.open(list[(index + direction + list.length) % list.length]);
  }

  closeViewer(): void {
    this.viewer.set(null);
  }

  async download(file: MeetingAttachment): Promise<void> {
    const url = await this.service.blob(file.id).catch(() => null);
    if (!url) {
      this.notify('Fichier introuvable.');
      return;
    }
    downloadFile(url, file.name);
  }

  async confirmDelete(file: MeetingAttachment): Promise<void> {
    this.pendingDelete.set(null);
    if (this.viewer()?.file.id === file.id) this.closeViewer();
    try {
      await this.service.remove(file.id);
      this.notify('Pièce jointe supprimée.');
    } catch {
      this.notify('Suppression impossible. Réessayez.');
    }
  }

  private notify(message: string): void {
    clearTimeout(this.toastTimer);
    this.toast.set(message);
    this.toastTimer = setTimeout(() => this.toast.set(''), 2400);
  }
}