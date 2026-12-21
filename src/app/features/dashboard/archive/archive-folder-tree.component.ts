import {
  Component,
  ElementRef,
  EventEmitter,
  Input,
  OnDestroy,
  Output,
  computed,
  effect,
  inject,
  signal,
  untracked,
} from '@angular/core';
import { NgTemplateOutlet } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ArchiveService, ArchiveFolderDto } from '../../../core/services/archive.service';
import { ARCHIVE_DRAG_MIME } from '../../../core/services/archive.kinds';
import { errMsg } from '../../../core/services/archive.utils';

/** Type MIME interne utilisé pour glisser un dossier. */
export const FOLDER_DRAG_MIME = 'application/x-archive-folder';
const ROOT = '__root';
/** Délai de survol (pendant un glisser) avant de déplier un dossier. */
const HOVER_EXPAND_MS = 700;

interface TreeRow {
  folder: ArchiveFolderDto;
  depth: number;
  hasChildren: boolean;
  expanded: boolean;
}

/**
 * Arborescence des dossiers : sous-dossiers, création inline,
 * déplacement d'un dossier par glisser-déposer (vers un dossier ou vers la racine),
 * dépôt de fichiers (glissés depuis la liste) et navigation au clavier.
 */
@Component({
  selector: 'app-archive-folder-tree',
  standalone: true,
  imports: [FormsModule, NgTemplateOutlet],
  template: `
    <nav class="tree" aria-label="Dossiers" (keydown)="onKeydown($event)">
      <div
        class="node root"
        [class.active]="selectedId === null"
        [class.drop]="dropId() === ROOT"
        (dragover)="onDragOver($event, null)"
        (dragleave)="onDragLeave($event, ROOT)"
        (drop)="onDrop($event, null)"
      >
        <button
          type="button"
          class="label"
          data-id=""
          [attr.aria-current]="selectedId === null ? 'page' : null"
          (click)="selectFolder.emit(null)"
        >
          <svg class="ico ico-root" viewBox="0 0 20 20" aria-hidden="true">
            <path d="M3 4.5h5v5H3zM12 4.5h5v5h-5zM3 12.5h5v3H3zM12 12.5h5v3h-5z" />
          </svg>
          <span class="name">Tous les dossiers</span>
          @if (total()) {
            <span class="count" [attr.aria-label]="total() + ' dossier(s)'">{{ total() }}</span>
          }
        </button>
        <button
          type="button"
          class="icon-btn"
          title="Nouveau dossier"
          aria-label="Nouveau dossier à la racine"
          (click)="startCreate(null)"
        >
          <svg viewBox="0 0 20 20" aria-hidden="true"><path d="M10 4.5v11M4.5 10h11" /></svg>
        </button>
      </div>

      @if (creatingIn() === ROOT) {
        <div class="create" style="--d: 1">
          <ng-container *ngTemplateOutlet="createForm" />
        </div>
      }

      @for (row of rows(); track row.folder.id) {
        <div
          class="node"
          [style.--d]="row.depth"
          [class.active]="selectedId === row.folder.id"
          [class.drop]="dropId() === row.folder.id"
          [class.dragging]="dragId() === row.folder.id"
          draggable="true"
          (dragstart)="onDragStart($event, row.folder)"
          (dragend)="onDragEnd()"
          (dragover)="onDragOver($event, row.folder.id)"
          (dragleave)="onDragLeave($event, row.folder.id)"
          (drop)="onDrop($event, row.folder.id)"
        >
          <button
            type="button"
            class="chev"
            [class.invisible]="!row.hasChildren"
            [attr.tabindex]="row.hasChildren ? 0 : -1"
            [attr.aria-label]="(row.expanded ? 'Réduire ' : 'Développer ') + row.folder.name"
            [attr.aria-expanded]="row.hasChildren ? row.expanded : null"
            (click)="toggle(row.folder.id)"
          >
            <svg viewBox="0 0 20 20" aria-hidden="true" [class.open]="row.expanded"><path d="m7.5 5 5 5-5 5" /></svg>
          </button>
          <button
            type="button"
            class="label"
            [attr.data-id]="row.folder.id"
            [attr.aria-current]="selectedId === row.folder.id ? 'page' : null"
            [title]="row.folder.name"
            (click)="selectFolder.emit(row.folder.id)"
          >
            <svg class="ico" [class.open]="row.expanded && row.hasChildren" viewBox="0 0 20 20" aria-hidden="true">
              <path d="M2.5 5.5A1.5 1.5 0 0 1 4 4h3.4l1.6 2H16a1.5 1.5 0 0 1 1.5 1.5v6A1.5 1.5 0 0 1 16 15H4a1.5 1.5 0 0 1-1.5-1.5v-8Z" />
            </svg>
            <span class="name">{{ row.folder.name }}</span>
            @if (row.folder.fileCount) {
              <span class="count" [attr.aria-label]="row.folder.fileCount + ' fichier(s)'">{{ row.folder.fileCount }}</span>
            }
          </button>
          <button
            type="button"
            class="icon-btn"
            title="Nouveau sous-dossier"
            [attr.aria-label]="'Nouveau sous-dossier dans ' + row.folder.name"
            (click)="startCreate(row.folder.id)"
          >
            <svg viewBox="0 0 20 20" aria-hidden="true"><path d="M10 4.5v11M4.5 10h11" /></svg>
          </button>
        </div>

        @if (creatingIn() === row.folder.id) {
          <div class="create" [style.--d]="row.depth + 1">
            <ng-container *ngTemplateOutlet="createForm" />
          </div>
        }
      } @empty {
        @if (creatingIn() === null) {
          <p class="empty">Aucun dossier pour l’instant. Créez-en un avec le bouton +.</p>
        }
      }
    </nav>

    <ng-template #createForm>
      <div class="create-row">
        <input
          type="text"
          class="create-input"
          maxlength="100"
          placeholder="Nom du dossier"
          aria-label="Nom du nouveau dossier"
          autocomplete="off"
          [(ngModel)]="newName"
          (keydown.enter)="commitCreate()"
          (keydown.escape)="cancelCreate()"
          (blur)="commitCreate()"
        />
        <button
          type="button"
          class="mini ok"
          title="Créer"
          aria-label="Créer le dossier"
          (mousedown)="$event.preventDefault()"
          (click)="commitCreate()"
        >
          <svg viewBox="0 0 20 20" aria-hidden="true"><path d="m5 10.5 3.2 3.2L15 6.8" /></svg>
        </button>
        <button
          type="button"
          class="mini"
          title="Annuler"
          aria-label="Annuler"
          (mousedown)="$event.preventDefault()"
          (click)="cancelCreate()"
        >
          <svg viewBox="0 0 20 20" aria-hidden="true"><path d="m5.5 5.5 9 9m0-9-9 9" /></svg>
        </button>
      </div>
    </ng-template>
  `,
  styles: [
    `
      :host {
        display: block;
        container-type: inline-size;
        container-name: tree;
        --indent: 14px;
        --row-h: 34px;
        --tree-accent: var(--a-accent, #2563eb);
        --tree-soft: var(--a-accent-soft, rgba(37, 99, 235, 0.1));
        --tree-hover: var(--a-hover, rgba(0, 0, 0, 0.05));
        --tree-border: var(--a-border, rgba(0, 0, 0, 0.12));
        --tree-muted: var(--a-muted, #6b7280);
      }

      .tree {
        display: flex;
        flex-direction: column;
        gap: 1px;
        font-size: 0.875rem;
      }

      /* ── Ligne ─────────────────────────────────────────── */
      .node {
        position: relative;
        display: flex;
        align-items: center;
        min-height: var(--row-h);
        padding-left: calc(var(--d, 0) * var(--indent));
        border-radius: 8px;
        border: 1px solid transparent;
        transition: background 0.12s, border-color 0.12s, box-shadow 0.12s, opacity 0.12s;
      }
      /* Guides d'indentation */
      .node::before {
        content: '';
        position: absolute;
        top: 0;
        bottom: 0;
        left: calc(var(--indent) + 11px);
        width: calc((var(--d, 0) - 1) * var(--indent));
        background: repeating-linear-gradient(
          to right,
          var(--tree-border) 0 1px,
          transparent 1px var(--indent)
        );
        pointer-events: none;
        opacity: 0.7;
      }
      .node:hover { background: var(--tree-hover); }
      .node.active {
        background: var(--tree-soft);
        color: var(--tree-accent);
        font-weight: 600;
      }
      /* Barre d'état actif */
      .node.active::after {
        content: '';
        position: absolute;
        left: 0;
        top: 7px;
        bottom: 7px;
        width: 3px;
        border-radius: 3px;
        background: var(--tree-accent);
      }
      .node.dragging { opacity: 0.4; }
      .node.drop {
        background: var(--tree-soft);
        border-color: var(--tree-accent);
        box-shadow: 0 0 0 3px color-mix(in srgb, var(--tree-accent) 18%, transparent);
      }

      /* ── Libellé ───────────────────────────────────────── */
      .label {
        flex: 1;
        min-width: 0;
        display: flex;
        align-items: center;
        gap: 8px;
        padding: 0 8px;
        min-height: calc(var(--row-h) - 2px);
        background: none;
        border: none;
        font: inherit;
        color: inherit;
        text-align: left;
        cursor: pointer;
        border-radius: 8px;
        -webkit-tap-highlight-color: transparent;
      }
      .ico {
        width: 18px;
        height: 18px;
        flex: none;
        fill: color-mix(in srgb, var(--tree-accent) 14%, transparent);
        stroke: var(--tree-accent);
        stroke-width: 1.5;
        stroke-linecap: round;
        stroke-linejoin: round;
        transition: fill 0.12s;
      }
      .ico.open { fill: color-mix(in srgb, var(--tree-accent) 30%, transparent); }
      .ico-root { fill: none; stroke: currentColor; opacity: 0.75; }
      .name {
        flex: 1;
        min-width: 0;
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
      }
      .count {
        flex: none;
        min-width: 1.5em;
        padding: 1px 6px;
        border-radius: 999px;
        background: var(--tree-hover);
        color: var(--tree-muted);
        font-size: 0.7rem;
        font-weight: 600;
        line-height: 1.5;
        text-align: center;
        font-variant-numeric: tabular-nums;
      }
      .node.active .count {
        background: color-mix(in srgb, var(--tree-accent) 16%, transparent);
        color: var(--tree-accent);
      }

      /* ── Chevron & boutons ─────────────────────────────── */
      .chev,
      .icon-btn,
      .mini {
        display: inline-flex;
        align-items: center;
        justify-content: center;
        flex: none;
        padding: 0;
        border: none;
        background: none;
        color: var(--tree-muted);
        cursor: pointer;
        border-radius: 6px;
        -webkit-tap-highlight-color: transparent;
      }
      .chev { width: 22px; height: 28px; }
      .chev.invisible { visibility: hidden; }
      .chev svg,
      .icon-btn svg,
      .mini svg {
        width: 16px;
        height: 16px;
        fill: none;
        stroke: currentColor;
        stroke-width: 1.7;
        stroke-linecap: round;
        stroke-linejoin: round;
      }
      .chev svg { transition: transform 0.12s; }
      .chev svg.open { transform: rotate(90deg); }
      .icon-btn {
        width: 28px;
        height: 28px;
        margin-right: 2px;
        opacity: 0;
        transition: opacity 0.12s, background 0.12s, color 0.12s;
      }
      .node:hover .icon-btn,
      .node:focus-within .icon-btn,
      .icon-btn:focus-visible { opacity: 1; }
      .icon-btn:hover,
      .chev:hover,
      .mini:hover {
        background: color-mix(in srgb, var(--tree-muted) 18%, transparent);
        color: var(--tree-accent);
      }

      .label:focus-visible,
      .chev:focus-visible,
      .icon-btn:focus-visible,
      .mini:focus-visible,
      .create-input:focus-visible {
        outline: 2px solid var(--tree-accent);
        outline-offset: -2px;
      }

      /* ── Création ──────────────────────────────────────── */
      .create {
        padding: 3px 4px 3px calc(var(--d, 1) * var(--indent) + 22px);
      }
      .create-row { display: flex; align-items: center; gap: 4px; }
      .create-input {
        flex: 1;
        min-width: 0;
        box-sizing: border-box;
        height: 32px;
        padding: 0 10px;
        font: inherit;
        color: inherit;
        background: var(--a-surface, transparent);
        border: 1px solid var(--tree-accent);
        border-radius: 8px;
        box-shadow: 0 0 0 3px color-mix(in srgb, var(--tree-accent) 15%, transparent);
      }
      .mini { width: 28px; height: 28px; }
      .mini.ok { color: var(--tree-accent); }

      .empty {
        margin: 6px 8px;
        font-size: 0.8125rem;
        line-height: 1.4;
        color: var(--tree-muted);
      }

      /* ── Responsive (selon la largeur du composant) ────── */
      @container tree (max-width: 260px) {
        :host { --indent: 10px; }
        .label { gap: 6px; padding: 0 6px; }
        .ico { width: 16px; height: 16px; }
      }
      @container tree (max-width: 180px) {
        .count { display: none; }
      }

      /* ── Écrans tactiles : cibles plus grandes, actions visibles ── */
      @media (pointer: coarse) {
        :host { --row-h: 44px; }
        .icon-btn { opacity: 1; width: 36px; height: 36px; }
        .chev { width: 30px; height: 36px; }
        .mini { width: 36px; height: 36px; }
        .create-input { height: 40px; }
        .node::before { left: calc(var(--indent) + 15px); }
      }
      @media (hover: none) {
        .icon-btn { opacity: 1; }
      }

      @media (prefers-reduced-motion: reduce) {
        .node, .chev svg, .icon-btn, .ico { transition: none; }
      }
      @media (forced-colors: active) {
        .node.active { outline: 2px solid Highlight; }
        .node.drop { outline: 2px dashed Highlight; }
      }
    `,
  ],
})
export class ArchiveFolderTreeComponent implements OnDestroy {
  private readonly api = inject(ArchiveService);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  readonly ROOT = ROOT;

  private readonly _folders = signal<ArchiveFolderDto[]>([]);
  @Input() set folders(v: ArchiveFolderDto[] | null) {
    this._folders.set(v ?? []);
  }
  private readonly _selectedId = signal<string | null>(null);
  @Input() set selectedId(v: string | null) {
    this._selectedId.set(v ?? null);
  }
  get selectedId(): string | null {
    return this._selectedId();
  }

  constructor() {
    // Déplie le chemin menant au dossier courant (et le dossier lui-même, pour voir ses sous-dossiers).
    effect(() => {
      const id = this._selectedId();
      const byId = new Map(this._folders().map((f) => [f.id, f]));
      if (!id || !byId.has(id)) return;
      const toOpen: string[] = [id];
      const seen = new Set<string>([id]);
      let cur = byId.get(id)?.parentId ?? null;
      while (cur && !seen.has(cur)) {
        seen.add(cur);
        toOpen.push(cur);
        cur = byId.get(cur)?.parentId ?? null;
      }
      untracked(() => this.expanded.update((s) => new Set([...s, ...toOpen])));
    });
  }

  @Output() selectFolder = new EventEmitter<string | null>();
  /** Émis après toute modification (création, déplacement) : le parent recharge les dossiers. */
  @Output() changed = new EventEmitter<void>();
  @Output() failed = new EventEmitter<string>();

  readonly expanded = signal<Set<string>>(new Set());
  readonly dragId = signal<string | null>(null);
  readonly dropId = signal<string | null>(null);
  readonly creatingIn = signal<string | null>(null);
  newName = '';
  private committing = false;

  readonly total = computed(() => this._folders().length);

  private readonly children = computed(() => {
    const map = new Map<string | null, ArchiveFolderDto[]>();
    for (const f of this._folders()) {
      const k = f.parentId ?? null;
      (map.get(k) ?? map.set(k, []).get(k)!).push(f);
    }
    for (const list of map.values()) {
      list.sort((a, b) => a.name.localeCompare(b.name, 'fr', { sensitivity: 'base' }));
    }
    return map;
  });

  readonly rows = computed<TreeRow[]>(() => {
    const kids = this.children();
    const open = this.expanded();
    const out: TreeRow[] = [];
    const walk = (parent: string | null, depth: number) => {
      for (const folder of kids.get(parent) ?? []) {
        const hasChildren = (kids.get(folder.id)?.length ?? 0) > 0;
        const expanded = open.has(folder.id);
        out.push({ folder, depth: depth + 1, hasChildren, expanded });
        if (hasChildren && expanded) walk(folder.id, depth + 1);
      }
    };
    walk(null, 0);
    return out;
  });

  ngOnDestroy() {
    this.clearHoverExpand();
  }

  toggle(id: string) {
    this.expanded.update((s) => {
      const n = new Set(s);
      n.has(id) ? n.delete(id) : n.add(id);
      return n;
    });
  }

  private expand(id: string | null) {
    if (!id) return;
    this.expanded.update((s) => new Set(s).add(id));
  }

  private collapse(id: string) {
    this.expanded.update((s) => {
      const n = new Set(s);
      n.delete(id);
      return n;
    });
  }

  // ─── Clavier ──────────────────────────────────────────────────

  /** ↑ ↓ naviguent, → déplie, ← replie (ou remonte au parent), Début / Fin. */
  onKeydown(e: KeyboardEvent) {
    const target = e.target as HTMLElement;
    if (!target.classList.contains('label')) return;
    const keys = ['ArrowDown', 'ArrowUp', 'ArrowRight', 'ArrowLeft', 'Home', 'End'];
    if (!keys.includes(e.key)) return;

    const labels = Array.from(this.host.nativeElement.querySelectorAll<HTMLElement>('.label'));
    const i = labels.indexOf(target);
    const id = target.dataset['id'] || null;
    const row = id ? this.rows().find((r) => r.folder.id === id) : undefined;
    const focus = (el?: HTMLElement) => el?.focus();

    switch (e.key) {
      case 'ArrowDown':
        focus(labels[Math.min(labels.length - 1, i + 1)]);
        break;
      case 'ArrowUp':
        focus(labels[Math.max(0, i - 1)]);
        break;
      case 'Home':
        focus(labels[0]);
        break;
      case 'End':
        focus(labels[labels.length - 1]);
        break;
      case 'ArrowRight':
        if (row?.hasChildren && !row.expanded) this.expand(row.folder.id);
        else if (row?.hasChildren) focus(labels[i + 1]);
        break;
      case 'ArrowLeft':
        if (row?.hasChildren && row.expanded) this.collapse(row.folder.id);
        else if (row?.folder.parentId) {
          focus(labels.find((l) => l.dataset['id'] === row.folder.parentId));
        }
        break;
    }
    e.preventDefault();
  }

  // ─── Création de sous-dossier ─────────────────────────────────

  startCreate(parentId: string | null) {
    this.newName = '';
    this.expand(parentId);
    this.creatingIn.set(parentId ?? ROOT);
    setTimeout(() => this.host.nativeElement.querySelector<HTMLInputElement>('.create-input')?.focus());
  }

  cancelCreate() {
    this.committing = true; // le blur déclenché par la suppression de l'input ne doit pas créer
    this.creatingIn.set(null);
    setTimeout(() => (this.committing = false));
  }

  async commitCreate() {
    const where = this.creatingIn();
    if (where === null || this.committing) return;
    const name = this.newName.trim();
    this.committing = true;
    this.creatingIn.set(null);
    try {
      if (name) {
        await this.api.createFolder(name, where === ROOT ? null : where);
        this.changed.emit();
      }
    } catch (e) {
      this.failed.emit(errMsg(e, 'Impossible de créer le dossier.'));
    } finally {
      this.committing = false;
    }
  }

  // ─── Glisser-déposer ──────────────────────────────────────────

  onDragStart(e: DragEvent, folder: ArchiveFolderDto) {
    if (!e.dataTransfer) return;
    e.dataTransfer.setData(FOLDER_DRAG_MIME, folder.id);
    e.dataTransfer.effectAllowed = 'move';
    this.dragId.set(folder.id);
  }

  onDragEnd() {
    this.dragId.set(null);
    this.dropId.set(null);
    this.clearHoverExpand();
  }

  /** Le dossier `id` est-il `ancestor` lui-même ou l'un de ses descendants ? */
  private isSelfOrDescendant(id: string | null, ancestor: string): boolean {
    const byId = new Map(this._folders().map((f) => [f.id, f]));
    const seen = new Set<string>();
    let cur = id;
    while (cur && !seen.has(cur)) {
      if (cur === ancestor) return true;
      seen.add(cur);
      cur = byId.get(cur)?.parentId ?? null;
    }
    return false;
  }

  private hasType(e: DragEvent, type: string) {
    return !!e.dataTransfer && Array.from(e.dataTransfer.types).includes(type);
  }

  onDragOver(e: DragEvent, targetId: string | null) {
    const folderDrag = this.hasType(e, FOLDER_DRAG_MIME);
    const fileDrag = this.hasType(e, ARCHIVE_DRAG_MIME);
    const desktopDrag = this.hasType(e, 'Files');
    if (!folderDrag && !fileDrag && !desktopDrag) return;

    if (folderDrag) {
      // `dragId` n'est connu que pour un glissement venant de l'arborescence ;
      // un dossier venant d'une carte de la page est validé au dépôt (et par le serveur).
      const dragged = this.dragId();
      if (dragged) {
        const dragFolder = this._folders().find((f) => f.id === dragged);
        const invalid =
          // dossier déposé sur lui-même ou sur l'un de ses sous-dossiers
          (targetId !== null && this.isSelfOrDescendant(targetId, dragged)) ||
          // déjà à cet emplacement
          (!!dragFolder && (dragFolder.parentId ?? null) === targetId);
        if (invalid) {
          this.dropId.set(null);
          this.clearHoverExpand();
          return; // pas de preventDefault : le dépôt est refusé
        }
      }
    }
    e.preventDefault();
    if (e.dataTransfer) e.dataTransfer.dropEffect = desktopDrag ? 'copy' : 'move';
    this.dropId.set(targetId ?? ROOT);
    if (targetId) this.scheduleHoverExpand(targetId);
  }

  onDragLeave(e: DragEvent, key: string) {
    // Ignore les « leave » provoqués par le passage sur un enfant de la même ligne.
    const related = e.relatedTarget as Node | null;
    if (related && (e.currentTarget as HTMLElement).contains(related)) return;
    if (this.dropId() === key) this.dropId.set(null);
    this.clearHoverExpand();
  }

  async onDrop(e: DragEvent, targetId: string | null) {
    this.dropId.set(null);
    this.clearHoverExpand();
    const dt = e.dataTransfer;
    if (!dt) return;

    // Fichiers du bureau : la zone d'upload (écoute globale) les envoie vers ce dossier.
    if (dt.types.includes('Files')) {
      (e as any).__archiveFolder = targetId; // null = racine
      return;
    }
    e.preventDefault();
    e.stopPropagation();

    try {
      const folderId = dt.getData(FOLDER_DRAG_MIME);
      if (folderId) {
        this.dragId.set(null);
        if (targetId !== null && this.isSelfOrDescendant(targetId, folderId)) return;
        await this.api.moveFolder(folderId, targetId);
        this.expand(targetId);
        this.changed.emit();
        return;
      }
      const raw = dt.getData(ARCHIVE_DRAG_MIME);
      if (raw) {
        const ids = JSON.parse(raw) as string[];
        if (ids.length) {
          await this.api.bulk('move', ids, targetId);
          this.changed.emit();
        }
      }
    } catch (err) {
      this.failed.emit(errMsg(err, 'Impossible de déplacer l’élément.'));
    }
  }

  // ─── Dépliage automatique au survol pendant un glisser ────────

  private hoverTimer: ReturnType<typeof setTimeout> | null = null;
  private hoverId: string | null = null;

  private scheduleHoverExpand(id: string) {
    if (this.hoverId === id) return;
    this.clearHoverExpand();
    const hasKids = (this.children().get(id)?.length ?? 0) > 0;
    if (!hasKids || this.expanded().has(id)) return;
    this.hoverId = id;
    this.hoverTimer = setTimeout(() => {
      this.expand(id);
      this.hoverId = null;
    }, HOVER_EXPAND_MS);
  }

  private clearHoverExpand() {
    if (this.hoverTimer) clearTimeout(this.hoverTimer);
    this.hoverTimer = null;
    this.hoverId = null;
  }
}