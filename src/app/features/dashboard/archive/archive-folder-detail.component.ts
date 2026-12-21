import { Component, signal, computed, inject, OnInit, DestroyRef } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { FormsModule } from '@angular/forms';
import {
  ArchiveService,
  ArchiveFolderDto,
} from '../../../core/services/archive.service';
import { ArchiveFileListComponent } from './archive-file-list.component';
import { ArchiveUploadZoneComponent } from './archive-upload-zone.component';
import { ArchiveStorageComponent } from './archive-storage.component';
import { ArchiveFolderTreeComponent } from './archive-folder-tree.component';
import { ArchiveConfirmComponent } from './archive-confirm.component';
import { FOLDER_DRAG_MIME } from './archive-folder-tree.component';
import { ARCHIVE_DRAG_MIME, StorageInfo } from '../../../core/services/archive.kinds';
import {
  ARCHIVE_STYLES,
  formatSize,
  FileListState,
  errMsg,
} from '../../../core/services/archive.utils';

@Component({
  selector: 'app-archive-folder-detail',
  standalone: true,
  imports: [
    FormsModule,
    RouterLink,
    ArchiveFileListComponent,
    ArchiveUploadZoneComponent,
    ArchiveStorageComponent,
    ArchiveFolderTreeComponent,
    ArchiveConfirmComponent,
  ],
  template: `
    <div class="archive-page">
      <nav class="breadcrumb" aria-label="Fil d'Ariane">
        <a
          routerLink="/archive"
          [class.is-drop]="crumbDrop() === ROOT"
          (dragover)="crumbOver($event, null)"
          (dragleave)="crumbDrop.set(null)"
          (drop)="crumbDropped($event, null)"
        >
          <svg viewBox="0 0 20 20" aria-hidden="true">
            <path
              d="M2 5.5A1.5 1.5 0 0 1 3.5 4h4l2 2h6A1.5 1.5 0 0 1 17 7.5v7a1.5 1.5 0 0 1-1.5 1.5h-12A1.5 1.5 0 0 1 2 13V5.5Z"
            />
          </svg>
          Archive
        </a>
        @for (a of ancestors(); track a.id) {
          <span aria-hidden="true">/</span>
          <a
            [routerLink]="['/archive', a.id]"
            [class.is-drop]="crumbDrop() === a.id"
            (dragover)="crumbOver($event, a.id)"
            (dragleave)="crumbDrop.set(null)"
            (drop)="crumbDropped($event, a.id)"
          >{{ a.name }}</a>
        }
        <span aria-hidden="true">/</span>
        <span aria-current="page">{{ folder()?.name ?? '…' }}</span>
      </nav>

      <header class="page-header">
        <div class="heading-copy">
          @if (renaming()) {
            <input
              type="text"
              class="title-input"
              maxlength="100"
              [(ngModel)]="renameValue"
              (keydown.enter)="commitRename()"
              (keydown.escape)="renaming.set(false)"
              (blur)="commitRename()"
              aria-label="Nouveau nom du dossier"
            />
          } @else {
            <h1>{{ folder()?.name ?? '…' }}</h1>
          }
          @if (folder(); as f) {
            <p>
              {{ f.fileCount }} fichier(s) · {{ size(f.totalSize) }}
              @if (children().length) { · {{ children().length }} sous-dossier(s) }
            </p>
          }
        </div>
        <div class="header-tools">
          <button type="button" class="tool-btn" (click)="startRename()" [disabled]="!folder()">
            Renommer
          </button>
          <button type="button" class="tool-btn danger" (click)="deleteFolder()" [disabled]="!folder()">
            Supprimer le dossier
          </button>
        </div>
      </header>

      <div class="top-row">
        <app-archive-upload-zone
          variant="card"
          [folderId]="folderId"
          [remaining]="remaining()"
          (uploaded)="refresh()"
        />
        <div class="side">
          <app-archive-storage [info]="storage()" />
          <a class="trash-link" routerLink="/archive/trash">
            <svg viewBox="0 0 20 20" aria-hidden="true">
              <path d="M4 6h12M8 6V4h4v2M6 6l.7 10h6.6L14 6M8.5 9v4M11.5 9v4" />
            </svg>
            Corbeille
            @if (storage()?.trashed) {
              <span class="trash-size">· {{ size(storage()!.trashed) }}</span>
            }
          </a>
        </div>
      </div>

      @if (error()) {
        <p class="error-banner" role="alert">
          <span>{{ error() }}</span>
          <button type="button" class="btn-ghost btn-sm" (click)="error.set(null)">Fermer</button>
        </p>
      }

      <div class="split">
        <aside class="tree-pane archive-section">
          <h2>Sous-dossiers</h2>
          <p class="section-hint">
            Vous êtes ici : <strong>{{ folder()?.name ?? '…' }}</strong>. Créez un sous-dossier avec « + », ou glissez-y des fichiers ou un autre dossier.
          </p>
          <div class="tree-box">
            <app-archive-folder-tree
              [folders]="folders()"
              [selectedId]="folderId"
              (selectFolder)="openFolder($event)"
              (changed)="refresh()"
              (failed)="error.set($event)"
            />
          </div>
        </aside>

        <section class="archive-section files-pane">
          <h2>Fichiers</h2>
          <app-archive-file-list
            [state]="state"
            [folders]="folders()"
            (changed)="refresh()"
            (failed)="error.set($event)"
          />
        </section>
      </div>
      @if (confirmDlg(); as c) {
        <app-archive-confirm
          [title]="c.title"
          [message]="c.message"
          [confirmLabel]="c.label"
          (confirmed)="runConfirm()"
          (cancelled)="confirmDlg.set(null)"
        />
      }
    </div>
  `,
  styles: [
    ARCHIVE_STYLES,
    `
      :host {
        display: block;
        min-height: 100%;
      }
      .archive-page {
        display: flex;
        flex-direction: column;
        gap: 12px;
        width: min(1200px, 100%);
        margin: 0 auto;
        padding: 16px clamp(12px, 2.5vw, 24px) 32px;
      }
      .archive-page > * {
        min-width: 0;
        margin-top: 0;
        margin-bottom: 0;
      }
      .breadcrumb svg {
        width: 0.9rem;
        height: 0.9rem;
        fill: currentColor;
        stroke: none;
        vertical-align: -0.12em;
        margin-right: 0.25rem;
      }
      .breadcrumb a.is-drop {
        border-radius: 6px;
        outline: 2px dashed var(--a-accent);
        outline-offset: 2px;
        background: var(--a-accent-soft);
      }
      .page-header {
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        justify-content: space-between;
        gap: 12px;
      }
      .heading-copy {
        min-width: 0;
      }
      .heading-copy h1 {
        margin: 0;
        font-size: 1.3rem;
        line-height: 1.25;
        letter-spacing: -0.025em;
      }
      .heading-copy p {
        margin: 2px 0 0;
        color: var(--a-muted);
        font-size: 0.74rem;
      }
      .title-input {
        height: 2.1rem;
        font-size: 1.3rem;
        font-weight: 700;
        letter-spacing: -0.025em;
      }
      .header-tools {
        display: flex;
        align-items: center;
        gap: 8px;
      }
      .tool-btn {
        display: inline-flex;
        height: 28px;
        align-items: center;
        padding: 0 10px;
        border: 1px solid var(--a-border);
        border-radius: 8px;
        background: var(--a-surface);
        color: var(--a-muted);
        font: inherit;
        font-size: 0.68rem;
        font-weight: 650;
        cursor: pointer;
        transition:
          color 0.15s,
          border-color 0.15s,
          background 0.15s;
      }
      .tool-btn:hover:not(:disabled) {
        color: var(--a-accent);
        border-color: var(--a-accent);
        background: var(--a-accent-soft);
      }
      .tool-btn.danger:hover:not(:disabled) {
        color: var(--a-danger);
        border-color: var(--a-danger);
        background: #fff1f2;
      }
      .tool-btn:disabled {
        opacity: 0.5;
        cursor: default;
      }

      .top-row {
        display: grid;
        grid-template-columns: minmax(0, 5fr) minmax(0, 7fr);
        gap: 12px;
        align-items: stretch;
      }
      .side {
        --storage-gap: 0;
        display: flex;
        flex-direction: column;
        gap: 8px;
        min-width: 0;
      }
      .trash-link {
        display: flex;
        align-items: center;
        justify-content: center;
        gap: 6px;
        padding: 8px 12px;
        font-size: 0.8125rem;
        font-weight: 600;
        text-decoration: none;
        color: var(--a-muted);
        background: var(--a-surface);
        border: 1px solid var(--a-border);
        border-radius: var(--a-radius);
        transition:
          color 0.15s,
          border-color 0.15s,
          background 0.15s;
      }
      .trash-link:hover,
      .trash-link:focus-visible {
        color: var(--a-accent);
        border-color: var(--a-accent);
        background: var(--a-accent-soft);
      }
      .trash-link svg {
        width: 16px;
        height: 16px;
        fill: none;
        stroke: currentColor;
        stroke-width: 1.6;
        stroke-linecap: round;
        stroke-linejoin: round;
      }
      .trash-size {
        font-weight: 500;
        font-variant-numeric: tabular-nums;
      }


      .breadcrumb {
        flex-wrap: wrap;
      }
      .heading-copy .sub-info {
        color: var(--a-muted);
      }
      .archive-section h2 { margin-bottom: 2px; }
      .section-hint { margin: 0 0 10px; }

      .folder-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(210px, 1fr)); gap: 10px; }
      .folder-card { position: relative; background: var(--a-surface); border: 1px solid var(--a-border); border-radius: var(--a-radius); transition: border-color .15s, box-shadow .15s, background .15s; }
      .folder-card:hover, .folder-card:focus-within { border-color: var(--a-accent); box-shadow: var(--a-elev); }
      .folder-link { display: grid; grid-template-columns: auto 1fr; grid-template-rows: auto auto; column-gap: 10px; row-gap: 1px; align-content: center; align-items: center; min-height: 64px; padding: 10px 40px 10px 14px; text-decoration: none; color: inherit; }
      .folder-icon { grid-row: 1 / span 2; display: block; width: 30px; height: 26px; color: var(--a-accent); }
      .folder-icon svg { width: 100%; height: 100%; fill: var(--a-accent-soft); stroke: currentColor; stroke-width: 1.5; stroke-linecap: round; stroke-linejoin: round; }
      .folder-name { font-size: .875rem; font-weight: 650; line-height: 1.25; overflow-wrap: anywhere; align-self: end; }
      .folder-count { font-size: .72rem; color: var(--a-muted); font-variant-numeric: tabular-nums; align-self: start; }
      .folder-actions { position: absolute; display: flex; top: 50%; right: 6px; transform: translateY(-50%); opacity: .55; transition: opacity .15s; }
      .folder-card:hover .folder-actions, .folder-card:focus-within .folder-actions { opacity: 1; }
      .folder-actions button { display: inline-flex; align-items: center; justify-content: center; width: 28px; height: 28px; border: 0; border-radius: 7px; color: var(--a-muted); background: transparent; cursor: pointer; }
      .folder-actions button:hover { background: var(--a-hover); color: var(--a-accent); }
      .folder-actions button.danger:hover { background: #fff1f2; color: var(--a-danger); }
      .folder-actions svg { width: 14px; height: 14px; fill: none; stroke: currentColor; stroke-width: 1.7; stroke-linecap: round; stroke-linejoin: round; }
      .folder-card.is-drop { border: 2px dashed var(--a-accent); background: var(--a-accent-soft); }
      .folder-card.is-dragging { opacity: .45; }

      .folder-add { display: flex; align-items: center; justify-content: center; gap: 8px; min-height: 64px; padding: 10px 14px; font: inherit; font-size: .84rem; font-weight: 600; color: var(--a-muted); background: transparent; border: 1.5px dashed var(--a-border); cursor: pointer; }
      .folder-add:hover, .folder-add:focus-visible { color: var(--a-accent); border-color: var(--a-accent); background: var(--a-accent-soft); box-shadow: none; }
      .folder-add .plus { display: inline-flex; align-items: center; justify-content: center; width: 24px; height: 24px; border-radius: 50%; font-size: 1.2rem; line-height: 1; color: var(--a-accent); background: var(--a-accent-soft); box-shadow: inset 0 0 0 1px var(--a-border); }
      .new-card { display: flex; flex-direction: column; justify-content: center; gap: 6px; min-height: 64px; padding: 8px 10px; border-color: var(--a-accent); background: var(--a-accent-soft); }
      .new-card input { width: 100%; min-width: 0; }
      .new-actions { display: flex; gap: 6px; }

      .tree-box { background: var(--a-surface); border: 1px solid var(--a-border); border-radius: var(--a-radius); padding: 8px; max-height: min(70vh, 640px); overflow: auto; }
      .split { display: grid; grid-template-columns: minmax(220px, 300px) minmax(0, 1fr); gap: 16px; align-items: start; }
      .tree-pane { position: sticky; top: 12px; min-width: 0; }
      .files-pane { min-width: 0; }
      @media (max-width: 900px) {
        .split { grid-template-columns: 1fr; }
        .tree-pane { position: static; }
      }

      @media (max-width: 760px) {
        .top-row {
          grid-template-columns: 1fr;
        }
      }
      @media (max-width: 560px) {
        .header-tools {
          width: 100%;
        }
        .folder-grid { grid-template-columns: 1fr; }
      }
    `,
  ],
})
export class ArchiveFolderDetailComponent implements OnInit {
  private readonly api = inject(ArchiveService);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly destroyRef = inject(DestroyRef);

  readonly size = formatSize;
  readonly ROOT = '__root';

  /** Id du dossier affiché (suit la route : on reste dans le même composant en changeant de sous-dossier). */
  private readonly currentId = signal(this.route.snapshot.paramMap.get('id')!);
  get folderId(): string {
    return this.currentId();
  }

  folder = signal<ArchiveFolderDto | null>(null);
  folders = signal<ArchiveFolderDto[]>([]); // tous les dossiers : « Déplacer vers », fil d'Ariane, sous-dossiers
  error = signal<string | null>(null);

  storage = signal<StorageInfo | null>(null);
  remaining = computed(() => {
    const s = this.storage();
    return s ? Math.max(0, s.quota - s.used) : null;
  });

  /** Sous-dossiers directs du dossier ouvert. */
  children = computed(() =>
    this.folders()
      .filter((f) => f.parentId === this.currentId())
      .sort((a, b) => a.name.localeCompare(b.name, 'fr', { sensitivity: 'base' })),
  );
  private childCounts = computed(() => {
    const m = new Map<string, number>();
    for (const f of this.folders()) if (f.parentId) m.set(f.parentId, (m.get(f.parentId) ?? 0) + 1);
    return m;
  });
  childCount(id: string): number {
    return this.childCounts().get(id) ?? 0;
  }

  /** Dossiers parents, de la racine jusqu'au parent direct. */
  ancestors = computed<ArchiveFolderDto[]>(() => {
    const byId = new Map(this.folders().map((f) => [f.id, f]));
    const out: ArchiveFolderDto[] = [];
    const seen = new Set<string>([this.currentId()]);
    let cur = this.folder()?.parentId ?? null;
    while (cur && !seen.has(cur)) {
      seen.add(cur);
      const f = byId.get(cur);
      if (!f) break;
      out.unshift(f);
      cur = f.parentId ?? null;
    }
    return out;
  });

  confirmDlg = signal<{ title: string; message: string; label: string; action: () => Promise<unknown> } | null>(null);
  async runConfirm() {
    const c = this.confirmDlg();
    this.confirmDlg.set(null);
    if (c) await c.action();
  }

  renaming = signal(false);
  renameValue = '';
  crumbDrop = signal<string | null>(null);
  dropId = signal<string | null>(null);
  dragFolderId = signal<string | null>(null);

  showNew = signal(false);
  newName = '';
  saving = signal(false);

  readonly state = new FileListState(this.api, () => ({
    folderId: this.folderId,
  }));

  private async loadStorage() {
    try {
      this.storage.set(await this.api.getStorage());
    } catch {
      /* non bloquant */
    }
  }

  ngOnInit() {
    this.route.paramMap.pipe(takeUntilDestroyed(this.destroyRef)).subscribe((p) => {
      const id = p.get('id');
      if (!id) return;
      this.currentId.set(id);
      void this.load();
    });
  }

  /** Chargement complet (ouverture ou changement de dossier). */
  private async load() {
    void this.loadStorage();
    this.error.set(null);
    this.renaming.set(false);
    this.cancelNew();
    this.folder.set(null);
    this.state.loading.set(true);
    try {
      const [folder, folders] = await Promise.all([
        this.api.getFolder(this.folderId),
        this.api.getFolders(),
        this.state.load(),
      ]);
      this.folder.set(folder);
      this.folders.set(folders);
    } catch (e: any) {
      if (e?.status === 404 || e?.status === 400) {
        void this.router.navigateByUrl('/archive');
        return;
      }
      this.error.set(errMsg(e, 'Impossible de charger le dossier.'));
    } finally {
      this.state.loading.set(false);
    }
  }

  /** Rechargement silencieux (compteurs + sous-dossiers + liste). */
  async refresh() {
    void this.loadStorage();
    try {
      const [folder, folders] = await Promise.all([
        this.api.getFolder(this.folderId),
        this.api.getFolders(),
        this.state.load({ silent: true }),
      ]);
      this.folder.set(folder);
      this.folders.set(folders);
    } catch (e) {
      this.error.set(errMsg(e, 'Impossible de rafraîchir le dossier.'));
    }
  }

  /** Navigation depuis l'arborescence (null = racine). */
  openFolder(id: string | null) {
    void this.router.navigate(id ? ['/archive', id] : ['/archive']);
  }

  // ─── Fil d'Ariane : déposer fichiers ou dossier sur un parent ──

  crumbOver(e: DragEvent, targetId: string | null) {
    const types = e.dataTransfer?.types;
    const isFolder = !!types?.includes(FOLDER_DRAG_MIME);
    const isMove = !!types?.includes(ARCHIVE_DRAG_MIME);
    if (!isFolder && !isMove && !types?.includes('Files')) return;
    e.preventDefault();
    e.dataTransfer!.dropEffect = isFolder || isMove ? 'move' : 'copy';
    this.crumbDrop.set(targetId ?? this.ROOT);
  }

  async crumbDropped(e: DragEvent, targetId: string | null) {
    this.crumbDrop.set(null);
    if (e.dataTransfer?.types.includes('Files')) {
      (e as any).__archiveFolder = targetId; // null = racine
      return;
    }
    const movedFolder = e.dataTransfer?.getData(FOLDER_DRAG_MIME);
    if (movedFolder) {
      e.preventDefault();
      this.dragFolderId.set(null);
      await this.moveFolderTo(movedFolder, targetId);
      return;
    }
    const raw = e.dataTransfer?.getData(ARCHIVE_DRAG_MIME);
    if (!raw) return;
    e.preventDefault();
    try {
      await this.api.bulk('move', JSON.parse(raw) as string[], targetId);
      await this.refresh();
    } catch (err) {
      this.error.set(errMsg(err, 'Impossible de déplacer les fichiers.'));
    }
  }

  // ─── Sous-dossiers : glisser-déposer ──────────────────────────

  onFolderDragStart(e: DragEvent, sub: ArchiveFolderDto) {
    if (!e.dataTransfer) return;
    e.dataTransfer.setData(FOLDER_DRAG_MIME, sub.id);
    e.dataTransfer.effectAllowed = 'move';
    this.dragFolderId.set(sub.id);
  }

  onFolderDragEnd() {
    this.dragFolderId.set(null);
    this.dropId.set(null);
    this.crumbDrop.set(null);
  }

  onFolderDragOver(e: DragEvent, sub: ArchiveFolderDto) {
    const types = e.dataTransfer?.types;
    if (types?.includes(FOLDER_DRAG_MIME)) {
      if (this.dragFolderId() === sub.id) return;
      e.preventDefault();
      e.dataTransfer!.dropEffect = 'move';
      this.dropId.set(sub.id);
      return;
    }
    const isMove = !!types?.includes(ARCHIVE_DRAG_MIME);
    if (!isMove && !types?.includes('Files')) return;
    e.preventDefault();
    e.dataTransfer!.dropEffect = isMove ? 'move' : 'copy';
    this.dropId.set(sub.id);
  }

  async onFolderDrop(e: DragEvent, sub: ArchiveFolderDto) {
    this.dropId.set(null);
    if (e.dataTransfer?.types.includes('Files')) {
      (e as any).__archiveFolder = sub.id;
      return;
    }
    const movedFolder = e.dataTransfer?.getData(FOLDER_DRAG_MIME);
    if (movedFolder) {
      e.preventDefault();
      e.stopPropagation();
      this.dragFolderId.set(null);
      if (movedFolder !== sub.id) await this.moveFolderTo(movedFolder, sub.id);
      return;
    }
    const raw = e.dataTransfer?.getData(ARCHIVE_DRAG_MIME);
    if (!raw) return;
    e.preventDefault();
    try {
      await this.api.bulk('move', JSON.parse(raw) as string[], sub.id);
      await this.refresh();
    } catch (err) {
      this.error.set(errMsg(err, 'Impossible de déplacer les fichiers.'));
    }
  }

  private async moveFolderTo(folderId: string, targetId: string | null) {
    this.error.set(null);
    try {
      await this.api.moveFolder(folderId, targetId);
      await this.refresh();
    } catch (err) {
      this.error.set(errMsg(err, 'Impossible de déplacer le dossier.'));
    }
  }

  // ─── Création de sous-dossier ─────────────────────────────────

  openNew() {
    this.showNew.set(true);
    setTimeout(() => document.querySelector<HTMLInputElement>('.new-card input')?.focus());
  }

  cancelNew() {
    this.showNew.set(false);
    this.newName = '';
  }

  async createSubfolder() {
    const name = this.newName.trim();
    if (!name || this.saving()) return;
    this.saving.set(true);
    this.error.set(null);
    try {
      await this.api.createFolder(name, this.folderId);
      this.cancelNew();
      await this.refresh();
    } catch (e) {
      this.error.set(errMsg(e, 'Impossible de créer le sous-dossier.'));
    } finally {
      this.saving.set(false);
    }
  }

  // ─── Renommer / supprimer ─────────────────────────────────────

  startRename() {
    const f = this.folder();
    if (!f) return;
    this.renameValue = f.name;
    this.renaming.set(true);
    setTimeout(() => document.querySelector<HTMLInputElement>('.title-input')?.select());
  }

  async commitRename() {
    if (!this.renaming()) return; // évite le double déclenchement Entrée + blur
    this.renaming.set(false);
    const f = this.folder();
    const name = this.renameValue.trim();
    if (!f || !name || name === f.name) return;
    this.error.set(null);
    try {
      await this.api.renameFolder(f.id, name);
      await this.refresh();
    } catch (e) {
      this.error.set(errMsg(e, 'Impossible de renommer le dossier.'));
    }
  }

  private descendantCount(id: string): number {
    const kids = this.folders().filter((f) => f.parentId === id);
    return kids.reduce((n, k) => n + 1 + this.descendantCount(k.id), 0);
  }

  private deleteMessage(f: ArchiveFolderDto) {
    const subs = this.descendantCount(f.id);
    return (
      `Supprimer le dossier « ${f.name} » ? ` +
      (subs ? `Ses ${subs} sous-dossier(s) seront supprimés aussi. ` : '') +
      (f.fileCount ? 'Ses fichiers seront placés dans la corbeille.' : 'Le dossier est vide.')
    );
  }

  deleteFolder() {
    const f = this.folder();
    if (!f) return;
    this.confirmDlg.set({
      title: 'Supprimer le dossier',
      message: this.deleteMessage(f),
      label: 'Supprimer',
      action: () => this.doDeleteFolder(f),
    });
  }

  private async doDeleteFolder(f: ArchiveFolderDto) {
    try {
      await this.api.deleteFolder(f.id);
      // Retour au dossier parent s'il y en a un
      void this.router.navigateByUrl(f.parentId ? `/archive/${f.parentId}` : '/archive');
    } catch (e) {
      this.error.set(errMsg(e, 'Impossible de supprimer le dossier.'));
    }
  }

  async deleteSub(sub: ArchiveFolderDto) {
    if (!confirm(this.deleteMessage(sub))) return;
    this.error.set(null);
    try {
      await this.api.deleteFolder(sub.id);
      await this.refresh();
    } catch (e) {
      this.error.set(errMsg(e, 'Impossible de supprimer le dossier.'));
    }
  }
}