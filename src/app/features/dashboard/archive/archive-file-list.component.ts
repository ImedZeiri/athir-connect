import {
  Component,
  ElementRef,
  EventEmitter,
  HostListener,
  Input,
  Output,
  computed,
  effect,
  inject,
  signal,
  untracked,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import {
  ArchiveService,
  ArchiveFileDto,
  ArchiveFolderDto,
  FileSort,
} from '../../../core/services/archive.service';
import {
  allVisibleSelected,
  toggleVisibleSelection,
} from '../../../core/services/archive.formats';
import { ArchiveViewerComponent } from './archive-viewer.component';
import { ArchiveConfirmComponent } from './archive-confirm.component';
import {
  detectKind,
  KIND_GROUPS,
  KindGroupId,
  loadFavs,
  saveFavs,
  ARCHIVE_DRAG_MIME,
} from '../../../core/services/archive.kinds';
import {
  ARCHIVE_STYLES,
  FileListState,
  formatSize,
  errMsg,
} from '../../../core/services/archive.utils';

const DATE_FMT = new Intl.DateTimeFormat('fr-FR', {
  day: '2-digit',
  month: '2-digit',
  year: 'numeric',
});

/** Date courte (jj/mm/aaaa) ; chaîne vide si la valeur est absente ou invalide. */
function formatDay(v: string | number | Date | null | undefined): string {
  if (!v) return '';
  const d = new Date(v);
  return isNaN(d.getTime()) ? '' : DATE_FMT.format(d);
}

@Component({
  selector: 'app-archive-file-list',
  standalone: true,
  imports: [FormsModule, ArchiveViewerComponent, ArchiveConfirmComponent],
  template: `
    <div class="archive-layout" [class.with-viewer]="!!viewer()">
      <div class="archive-list-pane">
        <div class="toolbar">
          @if (mode === 'normal') {
            <div class="search">
              <svg viewBox="0 0 20 20" aria-hidden="true">
                <circle cx="9" cy="9" r="5.5" />
                <path d="m13.5 13.5 4 4" />
              </svg>
              <input
                type="search"
                placeholder="Rechercher un fichier"
                aria-label="Rechercher un fichier"
                [value]="state.q"
                (input)="onSearch($any($event.target).value)"
              />
            </div>
            <select
              class="m-sort"
              aria-label="Trier par"
              [value]="state.sort"
              (change)="setSort($any($event.target).value)"
            >
              <option value="date">Plus récents</option>
              <option value="name">Nom</option>
              <option value="size">Taille</option>
            </select>
            <div
              class="chips list-filters"
              role="group"
              aria-label="Filtrer par type"
            >
              @for (g of groups; track g.id) {
                <button
                  type="button"
                  class="chip"
                  [class.on]="group() === g.id"
                  [attr.aria-pressed]="group() === g.id"
                  (click)="group.set(g.id)"
                >
                  {{ g.label }}
                </button>
              }
            </div>
          }
          <div class="view-switch" role="group" aria-label="Mode d’affichage">
            <button
              type="button"
              [class.active]="viewMode() === 'list'"
              [attr.aria-pressed]="viewMode() === 'list'"
              (click)="viewMode.set('list')"
              aria-label="Vue liste"
              title="Vue liste"
            >
              <svg viewBox="0 0 20 20" aria-hidden="true">
                <path d="M7 5h10M7 10h10M7 15h10M3 5h.01M3 10h.01M3 15h.01" />
              </svg>
            </button>
            <button
              type="button"
              [class.active]="viewMode() === 'grid'"
              [attr.aria-pressed]="viewMode() === 'grid'"
              (click)="viewMode.set('grid')"
              aria-label="Vue grille"
              title="Vue grille"
            >
              <svg viewBox="0 0 20 20" aria-hidden="true">
                <path d="M3 3h5v5H3zM12 3h5v5h-5zM3 12h5v5H3zM12 12h5v5h-5z" />
              </svg>
            </button>
          </div>
          <span class="count"
            >{{ visibleFiles().length }} affiché(s) · {{ state.total() }} au
            total</span
          >
        </div>

        @if (selected().size) {
          <div
            class="bulk-bar"
            role="toolbar"
            aria-label="Actions sur la sélection"
          >
            <span class="bulk-count">{{ selected().size }} sélectionné(s)</span>
            @if (mode === 'normal') {
              <select
                #mv
                (change)="bulkMove(mv.value); mv.value = ''"
                aria-label="Déplacer la sélection"
              >
                <option value="" disabled selected>Déplacer vers</option>
                <option value="__root">Non classé</option>
                @for (f of folders; track f.id) {
                  <option [value]="f.id">{{ f.name }}</option>
                }
              </select>
              <button
                type="button"
                class="btn-ghost danger"
                (click)="bulkTrash()"
              >
                Mettre à la corbeille
              </button>
            } @else {
              <button type="button" class="btn-ghost" (click)="bulkRestore()">
                Restaurer
              </button>
              <button
                type="button"
                class="btn-ghost danger"
                (click)="bulkPurge()"
              >
                Supprimer définitivement
              </button>
            }
            <button
              type="button"
              class="btn-ghost bulk-clear"
              (click)="clearSel()"
            >
              Désélectionner
            </button>
          </div>
        }

        @if (state.loading()) {
          <div
            class="table"
            aria-busy="true"
            aria-label="Chargement des fichiers"
          >
            @for (i of skeleton; track i) {
              <div class="skeleton-row">
                <span class="sk sk-badge"></span
                ><span class="sk sk-line" [style.width.%]="70 - i * 8"></span>
              </div>
            }
          </div>
        } @else if (state.files().length === 0) {
          <div class="empty">
            <svg viewBox="0 0 48 48" aria-hidden="true">
              <path
                d="M6 14a3 3 0 0 1 3-3h9l4 4h17a3 3 0 0 1 3 3v17a3 3 0 0 1-3 3H9a3 3 0 0 1-3-3V14Z"
              />
            </svg>
            @if (state.q) {
              <p class="empty-title">Aucun résultat</p>
              <p class="empty-hint">
                Aucun fichier ne correspond à « {{ state.q }} ». Essayez un
                autre mot.
              </p>
            } @else if (mode === 'trash') {
              <p class="empty-title">La corbeille est vide</p>
              <p class="empty-hint">
                Les fichiers que vous supprimez apparaissent ici.
              </p>
            } @else {
              <p class="empty-title">Aucun fichier ici</p>
              <p class="empty-hint">
                Glissez-déposez des fichiers dans la page ou utilisez « Importer
                des fichiers ».
              </p>
            }
          </div>
        } @else {
          @if (viewMode() === 'grid') {
            <div class="grid-controls">
              <label
                ><input
                  type="checkbox"
                  [checked]="allSelected()"
                  (change)="toggleAll()"
                />
                Sélectionner les fichiers affichés</label
              >
              @if (mode === 'normal') {
                <select
                  aria-label="Trier la grille"
                  [value]="state.sort"
                  (change)="setSort($any($event.target).value)"
                >
                  <option value="date">Plus récents</option>
                  <option value="name">Nom</option>
                  <option value="size">Taille</option>
                </select>
              }
            </div>
          }
          <div
            class="table"
            [class.is-trash]="mode === 'trash'"
            [class.file-grid]="viewMode() === 'grid'"
            [attr.role]="viewMode() === 'grid' ? 'list' : 'table'"
            aria-label="Fichiers"
            (keydown)="onNavKey($event)"
          >
            <div class="thead" role="row" [hidden]="viewMode() === 'grid'">
              <span class="c-check"
                ><input
                  type="checkbox"
                  [checked]="allSelected()"
                  (change)="toggleAll()"
                  aria-label="Tout sélectionner"
              /></span>
              <span class="c-name">
                @if (mode === 'normal') {
                  <button
                    type="button"
                    class="th-btn"
                    (click)="sortBy('name')"
                    [attr.aria-sort]="ariaSort('name')"
                  >
                    Nom {{ arrow('name') }}
                  </button>
                } @else {
                  Nom
                }
              </span>
              <span class="c-size">
                @if (mode === 'normal') {
                  <button
                    type="button"
                    class="th-btn"
                    (click)="sortBy('size')"
                    [attr.aria-sort]="ariaSort('size')"
                  >
                    Taille {{ arrow('size') }}
                  </button>
                } @else {
                  Taille
                }
              </span>
              <span class="c-date">
                @if (mode === 'normal') {
                  <button
                    type="button"
                    class="th-btn"
                    (click)="sortBy('date')"
                    [attr.aria-sort]="ariaSort('date')"
                  >
                    Date {{ arrow('date') }}
                  </button>
                } @else {
                  Supprimé le
                }
              </span>
              <span class="c-actions"></span>
            </div>

            @for (file of visibleFiles(); track file.id) {
              <div
                class="row"
                [attr.role]="viewMode() === 'grid' ? 'listitem' : 'row'"
                [class.is-selected]="selected().has(file.id)"
                [class.has-thumb]="!!thumbs()[file.id]"
                [class.is-open]="viewer()?.file?.id === file.id"
                [class.menu-open]="menuId() === file.id"
                [attr.draggable]="mode === 'normal'"
                (dragstart)="onDragStart($event, file)"
              >
                <span
                  class="thumb"
                  aria-hidden="true"
                  [style.--k]="kindOf(file).color"
                  [style.background-image]="bg(file)"
                >
                  @if (!thumbs()[file.id]) {
                    <svg viewBox="0 0 24 24">
                      <path [attr.d]="kindOf(file).icon" />
                    </svg>
                  }
                </span>
                <span class="c-check">
                  <input
                    type="checkbox"
                    [checked]="selected().has(file.id)"
                    (click)="pick($event, file.id)"
                    [attr.aria-label]="'Sélectionner ' + file.name"
                  />
                </span>

                <div class="c-name">
                  <span
                    class="kind-ico"
                    [style.--k]="kindOf(file).color"
                    aria-hidden="true"
                  >
                    <svg viewBox="0 0 24 24">
                      <path [attr.d]="kindOf(file).icon" />
                    </svg>
                  </span>
                  <div class="name-block">
                    @if (renamingId() === file.id) {
                      <input
                        type="text"
                        class="rename-input"
                        maxlength="100"
                        [(ngModel)]="renameValue"
                        (keydown.enter)="commitRename(file)"
                        (keydown.escape)="cancelRename()"
                        (blur)="commitRename(file)"
                        aria-label="Nouveau nom du fichier"
                      />
                    } @else if (mode === 'normal') {
                      <button
                        type="button"
                        class="file-name linklike"
                        (click)="open(file)"
                        [title]="file.name"
                      >
                        {{ file.name }}
                      </button>
                    } @else {
                      <span class="file-name" [title]="file.name">{{
                        file.name
                      }}</span>
                    }
                    <span class="grid-kind">{{ kindOf(file).label }}</span>
                    @if (state.q && mode === 'normal' && folderName(file); as fn) {
                      <span class="in-folder">dans « {{ fn }} »</span>
                    }
                    <span class="info-sm"
                      >{{ size(file.size) }} ·
                      {{
                        date(
                          mode === 'trash' ? file.trashedAt : file.uploadedAt
                        )
                      }}</span
                    >

                    @if (movingId() === file.id) {
                      <select
                        #m
                        class="move-select"
                        (change)="moveOne(file, m.value)"
                        (blur)="movingId.set(null)"
                        aria-label="Déplacer le fichier"
                      >
                        <option value="" disabled selected>
                          Déplacer vers
                        </option>
                        @if (file.folderId) {
                          <option value="__root">Non classé</option>
                        }
                        @for (f of folders; track f.id) {
                          @if (f.id !== file.folderId) {
                            <option [value]="f.id">{{ f.name }}</option>
                          }
                        }
                      </select>
                    }
                  </div>
                </div>

                <span class="c-size">{{ size(file.size) }}</span>
                <span class="c-date">{{
                  date(mode === 'trash' ? file.trashedAt : file.uploadedAt)
                }}</span>

                <div class="c-actions actions">
                  @if (mode === 'normal') {
                    <button
                      type="button"
                      class="icon-btn star"
                      [class.on]="isFav(file.id)"
                      (click)="toggleFav(file.id)"
                      [attr.aria-pressed]="isFav(file.id)"
                      title="Favori"
                      aria-label="Favori"
                    >
                      <svg viewBox="0 0 20 20" aria-hidden="true">
                        <path
                          d="m10 2.5 2.3 4.9 5.2.7-3.8 3.7.9 5.2L10 14.4l-4.6 2.6.9-5.2L2.5 8.1l5.2-.7L10 2.5Z"
                        />
                      </svg>
                    </button>
                    <button
                      type="button"
                      class="icon-btn"
                      (click)="openPreview(file)"
                      title="Aperçu"
                      [attr.aria-label]="'Aperçu de ' + file.name"
                    >
                      <svg viewBox="0 0 20 20" aria-hidden="true">
                        <path
                          d="M1.5 10S4.5 4.5 10 4.5 18.5 10 18.5 10 15.5 15.5 10 15.5 1.5 10 1.5 10Z"
                        />
                        <circle cx="10" cy="10" r="2.4" />
                      </svg>
                    </button>
                    <button
                      type="button"
                      class="icon-btn"
                      (click)="download(file)"
                      title="Télécharger"
                      [attr.aria-label]="'Télécharger ' + file.name"
                    >
                      <svg viewBox="0 0 20 20" aria-hidden="true">
                        <path d="M10 3v9M6 8.5l4 4 4-4M4 16h12" />
                      </svg>
                    </button>
                    <div class="menu-wrap">
                      <button
                        type="button"
                        class="icon-btn"
                        aria-haspopup="menu"
                        title="Plus d'actions"
                        [attr.aria-expanded]="menuId() === file.id"
                        aria-label="Plus d'actions"
                        (click)="toggleMenu(file.id, $event)"
                      >
                        <svg viewBox="0 0 20 20" aria-hidden="true">
                          <circle cx="4.5" cy="10" r="1.3" />
                          <circle cx="10" cy="10" r="1.3" />
                          <circle cx="15.5" cy="10" r="1.3" />
                        </svg>
                      </button>
                      @if (menuId() === file.id) {
                        <div class="menu" role="menu" (keydown)="onMenuKey($event)">
                          <button
                            type="button"
                            role="menuitem"
                            (click)="openPreview(file, true)"
                          >
                            {{
                              kindOf(file).editor === 'sheet'
                                ? 'Visualiser'
                                : kindOf(file).editor === 'binary'
                                  ? 'Remplacer le fichier'
                                  : 'Modifier le contenu'
                            }}
                          </button>
                          <button
                            type="button"
                            role="menuitem"
                            (click)="share(file)"
                          >
                            Copier le lien de partage
                          </button>
                          <button
                            type="button"
                            role="menuitem"
                            (click)="startRename(file)"
                          >
                            Renommer
                          </button>
                          <button
                            type="button"
                            role="menuitem"
                            (click)="startMove(file)"
                          >
                            Déplacer vers
                          </button>
                          <button
                            type="button"
                            role="menuitem"
                            class="danger"
                            (click)="trash(file)"
                          >
                            Mettre à la corbeille
                          </button>
                        </div>
                      }
                    </div>
                  } @else {
                    <button
                      type="button"
                      class="btn-ghost btn-sm"
                      [disabled]="busyIds().has(file.id)"
                      (click)="restore(file)"
                    >
                      Restaurer
                    </button>
                    <button
                      type="button"
                      class="btn-ghost btn-sm danger"
                      [disabled]="busyIds().has(file.id)"
                      (click)="purge(file)"
                    >
                      {{ busyIds().has(file.id) ? 'Suppression…' : 'Supprimer' }}
                    </button>
                  }
                </div>
              </div>
            }
            @if (state.files().length && !visibleFiles().length) {
              <p class="filter-empty">
                Aucun fichier de ce type parmi les résultats chargés.
              </p>
            }
          </div>

          @if (state.hasMore) {
            <div class="more-wrap">
              <button type="button" class="btn-secondary" (click)="loadMore()">
                Afficher plus · {{ state.files().length }} sur
                {{ state.total() }}
              </button>
            </div>
          }
        }
      </div>
      @if (viewer(); as v) {
        <app-archive-viewer
          [file]="v.file"
          [siblings]="viewables()"
          [startInEdit]="v.edit"
          (closed)="viewer.set(null)"
          (navigate)="viewer.set({ file: $event, edit: false })"
          (saved)="changed.emit()"
          (failed)="failed.emit($event)"
        />
      }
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
    @if (toast(); as t) {
      <div class="toast" role="status" aria-live="polite">
        <span>{{ t.text }}</span>
        @if (t.undo) {
          <button type="button" (click)="runUndo()">Annuler</button>
        }
      </div>
    }
  `,
  styles: [
    ARCHIVE_STYLES,
    `
      :host {
        display: block;
        --cols: 1.75rem minmax(0, 1fr) 4.5rem 6.5rem 9rem;
      }
      .archive-layout {
        display: grid;
        grid-template-columns: minmax(0, 1fr);
        gap: 20px;
        align-items: start;
      }
      .archive-layout.with-viewer {
        grid-template-columns: minmax(0, 1fr);
      }
      .archive-list-pane {
        min-width: 0;
      }
      @media (max-width: 900px) {
        .archive-layout.with-viewer {
          grid-template-columns: minmax(0, 1fr);
        }
      }

      .view-switch {
        display: inline-flex;
        align-items: center;
        gap: 3px;
        padding: 3px;
        border: 1px solid var(--a-border);
        background: var(--a-surface);
        border-radius: 9px;
      }
      .view-switch button {
        display: inline-flex;
        align-items: center;
        justify-content: center;
        width: 30px;
        height: 28px;
        padding: 0;
        border: 0;
        border-radius: 6px;
        cursor: pointer;
        background: transparent;
        color: var(--a-muted);
      }
      .view-switch button.active {
        background: var(--a-accent-soft);
        color: var(--a-accent);
      }
      .view-switch svg {
        width: 16px;
        height: 16px;
        fill: none;
        stroke: currentColor;
        stroke-width: 1.6;
        stroke-linecap: round;
        stroke-linejoin: round;
      }
      .grid-controls {
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        justify-content: space-between;
        gap: 8px;
        margin-bottom: 8px;
      }
      .grid-controls label {
        display: inline-flex;
        align-items: center;
        gap: 8px;
        min-height: 30px;
        font-size: 0.78rem;
        color: var(--a-muted);
      }
      .grid-kind,
      .thumb {
        display: none;
      }
      .row .kind-ico {
        width: 32px;
        height: 32px;
      }
      .row .kind-ico svg {
        width: 17px;
        height: 17px;
      }

      /* ── Vue grille : le contenu du fichier sert d'arrière-plan ── */
      .table.file-grid {
        display: grid;
        grid-template-columns: repeat(auto-fill, minmax(190px, 1fr));
        gap: 10px;
        border: 0;
        background: transparent;
      }
      .file-grid .thead {
        display: none;
      }
      .file-grid .row {
        position: relative;
        isolation: isolate;
        display: flex;
        flex-direction: column;
        justify-content: flex-end;
        align-items: stretch;
        min-height: 168px;
        padding: 8px 10px 6px;
        border: 1px solid var(--a-border);
        border-radius: var(--a-radius);
        background: var(--a-surface);
        transition:
          border-color 0.15s,
          box-shadow 0.15s;
      }
      .file-grid .row:hover {
        border-color: var(--a-accent);
        box-shadow: var(--a-elev);
      }
      .file-grid .row.is-selected,
      .file-grid .row.is-open {
        border-color: var(--a-accent);
        outline: 2px solid var(--a-accent);
        outline-offset: -2px;
        box-shadow: none;
      }
      .file-grid .thumb {
        position: absolute;
        inset: 0;
        z-index: -1;
        display: flex;
        align-items: center;
        justify-content: center;
        border-radius: inherit;
        overflow: hidden;
        background-color: color-mix(
          in srgb,
          var(--k, var(--a-accent)) 9%,
          var(--a-surface)
        );
        background-size: cover;
        background-position: center;
        background-repeat: no-repeat;
      }
      .file-grid .thumb svg {
        width: 54px;
        height: 54px;
        margin-bottom: 38px;
        fill: none;
        stroke: var(--k, var(--a-accent));
        stroke-width: 1.2;
        stroke-linecap: round;
        stroke-linejoin: round;
        opacity: 0.35;
      }
      .file-grid .row.has-thumb::after {
        content: '';
        position: absolute;
        inset: auto 0 0 0;
        height: 78%;
        z-index: -1;
        border-radius: 0 0 calc(var(--a-radius) - 1px)
          calc(var(--a-radius) - 1px);
        background: linear-gradient(
          to top,
          rgba(8, 10, 16, 0.86),
          rgba(8, 10, 16, 0.4) 55%,
          transparent
        );
        pointer-events: none;
      }
      .file-grid .c-check {
        position: absolute;
        top: 6px;
        right: 6px;
        z-index: 2;
        min-height: 0;
        padding: 3px;
        border-radius: 6px;
        background: color-mix(in srgb, var(--a-surface) 85%, transparent);
        backdrop-filter: blur(4px);
      }
      .file-grid .kind-ico {
        position: absolute;
        top: 6px;
        left: 6px;
        z-index: 2;
        width: 28px;
        height: 28px;
        box-shadow: 0 0 0 1px rgba(0, 0, 0, 0.06);
      }
      .file-grid .kind-ico svg {
        width: 16px;
        height: 16px;
      }
      .file-grid .c-name {
        display: block;
        flex: none;
      }
      .file-grid .name-block {
        gap: 2px;
      }
      .file-grid .file-name {
        display: -webkit-box;
        -webkit-box-orient: vertical;
        -webkit-line-clamp: 2;
        overflow: hidden;
        white-space: normal;
        overflow-wrap: anywhere;
        font-size: 0.82rem;
        line-height: 1.25;
      }
      .file-grid .grid-kind {
        display: block;
        font-size: 0.625rem;
        font-weight: 600;
        color: var(--a-muted);
        text-transform: uppercase;
        letter-spacing: 0.04em;
      }
      .file-grid .info-sm {
        display: block;
        font-size: 0.7rem;
      }
      .file-grid .c-size,
      .file-grid .c-date {
        display: none;
      }
      .file-grid .c-actions.actions {
        flex-wrap: nowrap;
        max-width: none;
        justify-content: flex-start;
        margin-top: 6px;
        padding-top: 4px;
        border-top: 1px solid var(--a-border);
      }
      .file-grid .icon-btn {
        width: 28px;
        height: 28px;
      }
      .file-grid .has-thumb .file-name,
      .file-grid .has-thumb .actions > .icon-btn,
      .file-grid .has-thumb .menu-wrap > .icon-btn,
      .file-grid .has-thumb .actions .btn-ghost {
        color: #fff;
      }
      .file-grid .has-thumb .in-folder {
        color: rgba(255, 255, 255, 0.82);
      }
      .file-grid .has-thumb .grid-kind,
      .file-grid .has-thumb .info-sm {
        color: rgba(255, 255, 255, 0.82);
      }
      .file-grid .has-thumb .actions {
        border-top-color: rgba(255, 255, 255, 0.25);
      }
      .file-grid .has-thumb .icon-btn:hover {
        background: rgba(255, 255, 255, 0.2);
        color: #fff;
      }
      .file-grid .filter-empty {
        grid-column: 1 / -1;
        background: var(--a-surface);
        border: 1px dashed var(--a-border);
        border-radius: var(--a-radius);
      }
      .in-folder {
        font-size: 0.7rem;
        color: var(--a-muted);
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
      }
      .file-name:focus-visible,
      .icon-btn:focus-visible,
      .menu button:focus-visible {
        outline: 2px solid var(--a-accent);
        outline-offset: 2px;
        border-radius: 4px;
      }
      .toast {
        position: fixed;
        left: 50%;
        bottom: 1rem;
        z-index: 85;
        display: flex;
        align-items: center;
        gap: 14px;
        max-width: calc(100vw - 2rem);
        padding: 9px 14px;
        transform: translateX(-50%);
        border-radius: 10px;
        background: #1f2937;
        color: #fff;
        font-size: 0.8rem;
        box-shadow: 0 10px 28px rgba(0, 0, 0, 0.28);
      }
      .toast button {
        padding: 0;
        border: 0;
        background: none;
        color: #93c5fd;
        font: inherit;
        font-weight: 700;
        cursor: pointer;
      }
      .toast button:hover {
        text-decoration: underline;
      }
      @media (max-width: 560px) {
        .table.file-grid {
          grid-template-columns: 1fr;
        }
      }
      .toolbar {
        display: flex;
        gap: 0.5rem;
        align-items: center;
        margin-bottom: 10px;
        flex-wrap: wrap;
      }
      .search {
        position: relative;
        flex: 1;
        min-width: 180px;
        max-width: none;
      }
      .search svg {
        position: absolute;
        left: 0.7rem;
        top: 50%;
        width: 1rem;
        height: 1rem;
        transform: translateY(-50%);
        fill: none;
        stroke: var(--a-muted);
        stroke-width: 1.8;
        stroke-linecap: round;
        pointer-events: none;
      }
      .search input {
        width: 100%;
        height: 34px;
        font-size: 0.85rem;
        padding-left: 2.1rem;
      }
      .count {
        margin-left: auto;
        font-size: 0.8rem;
        color: var(--a-muted);
        font-variant-numeric: tabular-nums;
      }
      .m-sort {
        display: none;
      }

      .bulk-bar {
        position: sticky;
        top: 0.75rem;
        z-index: 30;
        display: flex;
        align-items: center;
        gap: 0.6rem;
        flex-wrap: wrap;
        padding: 0.35rem 0.6rem;
        margin-bottom: 0.5rem;
        background: var(--a-surface);
        border: 1px solid var(--a-accent);
        border-radius: var(--a-radius);
        box-shadow: 0 6px 20px rgba(0, 0, 0, 0.12);
        font-size: 0.875rem;
      }
      .bulk-count {
        font-weight: 600;
      }
      .bulk-clear {
        margin-left: auto;
      }

      .table {
        border: 1px solid var(--a-border);
        border-radius: var(--a-radius);
        background: var(--a-surface);
      }
      .thead,
      .row {
        display: grid;
        grid-template-columns: var(--cols);
        align-items: center;
        column-gap: 0.6rem;
        padding: 0 0.7rem;
      }
      .table.is-trash {
        --cols: 1.75rem minmax(0, 1fr) 5rem 6.5rem 10rem;
      }
      .thead {
        min-height: 36px;
        font-size: 0.75rem;
        font-weight: 600;
        color: var(--a-muted);
        background: var(--a-hover);
        border-radius: calc(var(--a-radius) - 1px) calc(var(--a-radius) - 1px) 0
          0;
      }
      .th-btn {
        background: none;
        border: none;
        padding: 0.2rem 0;
        font: inherit;
        color: inherit;
        cursor: pointer;
        text-align: left;
      }
      .th-btn:hover {
        color: var(--a-accent);
      }
      .c-size,
      .c-date {
        font-size: 0.8rem;
        color: var(--a-muted);
        font-variant-numeric: tabular-nums;
        white-space: nowrap;
      }
      .thead .c-size,
      .thead .c-date {
        font-size: 0.78rem;
      }

      .row {
        position: relative;
        min-height: 52px;
        border-top: 1px solid var(--a-border);
        transition: background-color 0.12s;
      }
      .row:last-child {
        border-radius: 0 0 calc(var(--a-radius) - 1px)
          calc(var(--a-radius) - 1px);
      }
      .row:hover {
        background: var(--a-hover);
      }
      .row.is-selected {
        background: var(--a-accent-soft);
        box-shadow: inset 3px 0 0 var(--a-accent);
      }
      .row.menu-open {
        z-index: 5;
      }

      .c-name {
        display: flex;
        align-items: center;
        gap: 0.6rem;
        min-width: 0;
      }
      .name-block {
        display: flex;
        flex-direction: column;
        min-width: 0;
        flex: 1;
        gap: 0.1rem;
      }
      .file-name {
        font-size: 0.85rem;
        font-weight: 600;
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
        text-align: left;
      }
      .linklike {
        background: none;
        border: none;
        padding: 0;
        color: inherit;
        cursor: pointer;
        font-family: inherit;
      }
      .linklike:hover {
        color: var(--a-accent);
      }
      .info-sm {
        display: none;
        font-size: 0.75rem;
        color: var(--a-muted);
      }
      .rename-input,
      .move-select {
        max-width: 320px;
        margin-top: 0.15rem;
      }

      .actions {
        display: flex;
        justify-content: flex-end;
        align-items: center;
        gap: 0.1rem;
        opacity: 1;
        transition: opacity 0.12s;
      }
      .row:hover .actions,
      .row:focus-within .actions,
      .row.menu-open .actions {
        opacity: 1;
      }
      .icon-btn {
        display: inline-flex;
        align-items: center;
        justify-content: center;
        width: 30px;
        height: 30px;
        padding: 0;
        background: none;
        border: none;
        border-radius: 6px;
        color: inherit;
        cursor: pointer;
      }
      .icon-btn:hover {
        background: var(--a-accent-soft);
        color: var(--a-accent);
      }
      .icon-btn svg {
        width: 1.05rem;
        height: 1.05rem;
        fill: none;
        stroke: currentColor;
        stroke-width: 1.6;
        stroke-linecap: round;
        stroke-linejoin: round;
      }
      .icon-btn svg circle:only-child,
      .icon-btn[aria-haspopup] svg circle {
        fill: currentColor;
        stroke: none;
      }

      .menu-wrap {
        position: relative;
      }
      .menu {
        position: absolute;
        right: 0;
        top: calc(100% + 4px);
        z-index: 20;
        min-width: 180px;
        display: flex;
        flex-direction: column;
        padding: 0.3rem;
        background: var(--a-surface);
        border: 1px solid var(--a-border);
        border-radius: var(--a-radius);
        box-shadow: 0 8px 28px rgba(23, 38, 60, 0.12);
      }
      .menu button {
        text-align: left;
        background: none;
        border: none;
        padding: 0.5rem 0.65rem;
        border-radius: 6px;
        font-size: 0.85rem;
        cursor: pointer;
        color: inherit;
      }
      .menu button:hover {
        background: var(--a-hover);
      }
      .menu button.danger {
        color: var(--a-danger);
      }

      .more-wrap {
        display: flex;
        justify-content: center;
        margin-top: 1rem;
      }

      .skeleton-row {
        display: flex;
        align-items: center;
        gap: 0.75rem;
        padding: 0.9rem 0.85rem;
      }
      .skeleton-row + .skeleton-row {
        border-top: 1px solid var(--a-border);
      }
      .sk {
        display: block;
        border-radius: 6px;
        background: linear-gradient(
          90deg,
          rgba(127, 127, 127, 0.12),
          rgba(127, 127, 127, 0.22),
          rgba(127, 127, 127, 0.12)
        );
        background-size: 200% 100%;
        animation: shimmer 1.4s linear infinite;
      }
      .sk-badge {
        width: 2.5rem;
        height: 1.7rem;
      }
      .sk-line {
        height: 0.8rem;
      }
      @keyframes shimmer {
        from {
          background-position: 200% 0;
        }
        to {
          background-position: -200% 0;
        }
      }

      .empty {
        display: flex;
        flex-direction: column;
        align-items: center;
        text-align: center;
        padding: 32px 16px;
        background: var(--a-surface);
        border: 1px dashed var(--a-border);
        border-radius: var(--a-radius);
      }
      .empty svg {
        width: 2.4rem;
        height: 2.4rem;
        fill: none;
        stroke: var(--a-muted);
        stroke-width: 1.5;
        stroke-linejoin: round;
        opacity: 0.7;
      }
      .empty-title {
        margin: 0.9rem 0 0.25rem;
        font-weight: 600;
      }
      .empty-hint {
        margin: 0;
        max-width: 36ch;
        font-size: 0.85rem;
        color: var(--a-muted);
      }

      .list-filters {
        flex-basis: 100%;
        order: 3;
        border-bottom: 1px solid var(--a-border);
        padding-bottom: 8px;
      }
      .list-filters .chip {
        min-height: 28px;
        padding: 0.15rem 0.65rem;
        font-size: 0.75rem;
      }
      .count {
        font-size: 0.75rem;
      }
      .c-check {
        display: flex;
        align-items: center;
        min-height: 28px;
      }
      .menu button {
        min-height: 34px;
      }
      @media (max-width: 960px) {
        :host {
          --cols: 2rem minmax(0, 1fr) 5rem 10rem;
        }
        .table.is-trash {
          --cols: 2rem minmax(0, 1fr) 5rem 11rem;
        }
        .c-date {
          display: none;
        }
        .info-sm {
          display: block;
        }
        .m-sort {
          display: block;
        }
      }
      @media (max-width: 720px) {
        :host,
        .table.is-trash {
          --cols: 2.25rem minmax(0, 1fr) auto;
        }
        .c-size,
        .c-date,
        .thead .c-size,
        .thead .c-date {
          display: none;
        }
        .info-sm {
          display: block;
        }
        .m-sort {
          display: block;
        }
        .count {
          width: 100%;
          margin-left: 0;
        }
        .actions {
          opacity: 1;
        }
        .c-actions.actions {
          flex-wrap: wrap;
          max-width: 76px;
        }
        .is-trash .c-actions.actions {
          max-width: 108px;
        }
      }
      @media (hover: none) {
        .actions {
          opacity: 1;
        }
      }
      @media (prefers-reduced-motion: reduce) {
        .sk {
          animation: none;
        }
        .row,
        .actions {
          transition: none;
        }
      }
    `,
  ],
})
export class ArchiveFileListComponent {
  private readonly api = inject(ArchiveService);

  /** État partagé (liste, recherche, tri, pagination) fourni par la page parente. */
  @Input({ required: true }) state!: FileListState;
  @Input() folders: ArchiveFolderDto[] = [];
  @Input() mode: 'normal' | 'trash' = 'normal';

  /** Émis après toute modification : le parent recharge compteurs et liste. */
  @Output() changed = new EventEmitter<void>();
  @Output() failed = new EventEmitter<string>();

  readonly kindOf = (f: ArchiveFileDto) => detectKind(f.name, f.mime);
  readonly size = formatSize;
  readonly date = formatDay;
  readonly groups = KIND_GROUPS;
  readonly skeleton = [0, 1, 2, 3, 4];

  readonly viewMode = signal<'list' | 'grid'>('list');
  selected = signal<Set<string>>(new Set());
  allSelected = computed(() => {
    return allVisibleSelected(
      this.visibleFiles().map((f) => f.id),
      this.selected(),
    );
  });

  confirmDlg = signal<{ title: string; message: string; label: string; action: () => Promise<unknown> } | null>(null);
  async runConfirm() {
    const c = this.confirmDlg();
    this.confirmDlg.set(null);
    if (c) await c.action();
  }

  menuId = signal<string | null>(null);
  /** Fichiers dont une action est en cours (évite les doubles clics / doubles suppressions). */
  busyIds = signal<Set<string>>(new Set());
  movingId = signal<string | null>(null);
  renamingId = signal<string | null>(null);
  renameValue = '';
  viewer = signal<{ file: ArchiveFileDto; edit: boolean } | null>(null);
  group = signal<KindGroupId>('all');
  private favs = signal<Set<string>>(loadFavs());
  /** Tous les fichiers sont visualisables : navigation ← → sur toute la liste. */
  viewables = computed(() => this.state.files());
  visibleFiles = computed(() => {
    const g = this.group();
    const files = this.state.files();
    if (g === 'all') return files;
    if (g === 'fav') return files.filter((f) => this.favs().has(f.id));
    const kinds = KIND_GROUPS.find((x) => x.id === g)!.kinds;
    return files.filter((f) => kinds.includes(this.kindOf(f).kind));
  });

  /** Miniatures (URL signées) des images, chargées à la demande en vue grille. */
  thumbs = signal<Record<string, string>>({});
  private thumbPending = new Set<string>();

  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private menuTrigger: HTMLElement | null = null;
  private lastPicked: string | null = null;

  /** Message temporaire (avec « Annuler » optionnel). */
  toast = signal<{ text: string; undo?: () => Promise<void> } | null>(null);
  private toastTimer: ReturnType<typeof setTimeout> | null = null;

  private searchTimer: ReturnType<typeof setTimeout> | null = null;

  folderName(file: ArchiveFileDto): string | null {
    return this.folders.find((f) => f.id === file.folderId)?.name ?? null;
  }

  private notify(text: string, undo?: () => Promise<void>) {
    if (this.toastTimer) clearTimeout(this.toastTimer);
    this.toast.set({ text, undo });
    this.toastTimer = setTimeout(() => this.toast.set(null), undo ? 7000 : 3500);
  }

  async runUndo() {
    const undo = this.toast()?.undo;
    this.toast.set(null);
    if (undo) await undo();
  }

  constructor() {
    effect(() => {
      if (this.viewMode() !== 'grid') return;
      const todo = this.visibleFiles().filter(
        (f) =>
          f.mime?.startsWith('image/') &&
          !untracked(() => this.thumbs()[f.id]) &&
          !this.thumbPending.has(f.id),
      );
      if (todo.length) void this.loadThumbs(todo);
    });
  }

  bg(file: ArchiveFileDto): string | null {
    const u = this.thumbs()[file.id];
    return u ? `url("${u}")` : null;
  }

  private async loadThumbs(files: ArchiveFileDto[]) {
    files.forEach((f) => this.thumbPending.add(f.id));
    const queue = [...files];
    const worker = async () => {
      while (queue.length) {
        const f = queue.shift()!;
        try {
          const { url } = await this.api.getFileUrl(f.id, 'inline');
          this.thumbs.update((m) => ({ ...m, [f.id]: url }));
        } catch {
          /* repli : l'icône du type reste affichée */
        }
      }
    };
    await Promise.all([worker(), worker(), worker()]);
  }

  @HostListener('document:click')
  closeMenu() {
    this.menuId.set(null);
  }

  /** Raccourcis : / recherche · Ctrl/Cmd+A tout sélectionner · Suppr corbeille · Échap désélectionner. */
  @HostListener('document:keydown', ['$event'])
  onKey(e: KeyboardEvent) {
    const t = e.target as HTMLElement | null;
    const typing =
      !!t &&
      (t.isContentEditable ||
        /^(TEXTAREA|SELECT)$/.test(t.tagName) ||
        (t.tagName === 'INPUT' &&
          !['checkbox', 'radio', 'button'].includes((t as HTMLInputElement).type)));

    if (e.key === 'Escape') {
      if (this.menuId()) {
        this.menuId.set(null);
        this.menuTrigger?.focus();
      } else if (!typing && !this.viewer() && this.selected().size) {
        this.clearSel();
      }
      return;
    }
    if (typing || this.viewer() || e.altKey) return;

    const mod = e.ctrlKey || e.metaKey;
    if (e.key === '/' && !mod) {
      const input = this.host.nativeElement.querySelector<HTMLInputElement>('.search input');
      if (input) {
        e.preventDefault();
        input.focus();
      }
    } else if (mod && e.key.toLowerCase() === 'a') {
      if (!this.visibleFiles().length) return;
      e.preventDefault();
      this.selected.set(new Set(this.visibleFiles().map((f) => f.id)));
    } else if (e.key === 'Delete' && this.mode === 'normal' && this.selected().size) {
      e.preventDefault();
      void this.bulkTrash();
    }
  }

  /** Flèches : se déplacer entre les fichiers (liste : ↑↓ ; grille : ←→↑↓). */
  onNavKey(e: KeyboardEvent) {
    const t = e.target as HTMLElement;
    if (!t.classList?.contains('file-name')) return;
    if (!['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(e.key)) return;
    const items = Array.from(
      this.host.nativeElement.querySelectorAll<HTMLElement>('button.file-name'),
    );
    const i = items.indexOf(t);
    if (i < 0) return;
    const grid = this.viewMode() === 'grid';
    const top = (el: HTMLElement) => Math.round(el.closest('.row')!.getBoundingClientRect().top);
    const cols = grid ? items.filter((el) => top(el) === top(items[0])).length || 1 : 1;
    let next = i;
    switch (e.key) {
      case 'ArrowDown': next = i + cols; break;
      case 'ArrowUp': next = i - cols; break;
      case 'ArrowRight': if (grid) next = i + 1; break;
      case 'ArrowLeft': if (grid) next = i - 1; break;
      case 'Home': next = 0; break;
      case 'End': next = items.length - 1; break;
    }
    if (next === i || next < 0 || next >= items.length) return;
    e.preventDefault();
    items[next].focus();
  }

  /** Menu ⋮ : ↑↓ pour naviguer, Tab ferme. */
  onMenuKey(e: KeyboardEvent) {
    const items = Array.from(
      this.host.nativeElement.querySelectorAll<HTMLElement>('.menu [role=menuitem]'),
    );
    const i = items.indexOf(document.activeElement as HTMLElement);
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      items[(i + 1) % items.length]?.focus();
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      items[(i - 1 + items.length) % items.length]?.focus();
    } else if (e.key === 'Tab') {
      this.menuId.set(null);
    }
  }

  // ─── Recherche / tri / pagination ─────────────────────────────

  onSearch(value: string) {
    if (this.searchTimer) clearTimeout(this.searchTimer);
    this.searchTimer = setTimeout(() => {
      this.state.q = value;
      void this.reload();
    }, 300);
  }

  /** Tri par clic sur un en-tête : un second clic inverse l'ordre. */
  sortBy(col: FileSort) {
    if (this.state.sort === col) {
      this.state.dir = this.state.dir === 'asc' ? 'desc' : 'asc';
    } else {
      this.state.sort = col;
      this.state.dir = col === 'name' ? 'asc' : 'desc';
    }
    void this.reload();
  }

  /** Tri depuis le sélecteur (mobile). */
  setSort(value: string) {
    this.state.sort = value as FileSort;
    this.state.dir = value === 'name' ? 'asc' : 'desc';
    void this.reload();
  }

  arrow(col: FileSort): string {
    if (this.state.sort !== col) return '';
    return this.state.dir === 'asc' ? '↑' : '↓';
  }

  ariaSort(col: FileSort): 'ascending' | 'descending' | 'none' {
    if (this.state.sort !== col) return 'none';
    return this.state.dir === 'asc' ? 'ascending' : 'descending';
  }

  async loadMore() {
    try {
      await this.state.load({ append: true, silent: true });
    } catch (e) {
      this.failed.emit(errMsg(e, 'Impossible de charger plus de fichiers.'));
    }
  }

  private async reload() {
    this.clearSel();
    try {
      await this.state.load();
    } catch (e) {
      this.failed.emit(errMsg(e, 'Impossible de charger les fichiers.'));
    }
  }

  // ─── Sélection ────────────────────────────────────────────────

  toggle(id: string) {
    this.selected.update((set) => {
      const next = new Set(set);
      next.has(id) ? next.delete(id) : next.add(id);
      return next;
    });
  }

  toggleAll() {
    this.selected.update((current) =>
      toggleVisibleSelection(
        this.visibleFiles().map((f) => f.id),
        current,
      ),
    );
  }

  clearSel() {
    this.selected.set(new Set());
  }

  private get ids(): string[] {
    return [...this.selected()];
  }

  // ─── Actions sur un fichier ───────────────────────────────────

  /** Un clic sur le nom ouvre toujours le visualiseur (le téléchargement est dans son en-tête). */
  open(file: ArchiveFileDto) {
    this.openPreview(file);
  }

  openPreview(file: ArchiveFileDto, edit = false) {
    this.menuId.set(null);
    this.viewer.set({ file, edit });
  }

  isFav(id: string) {
    return this.favs().has(id);
  }

  toggleFav(id: string) {
    this.favs.update((s) => {
      const n = new Set(s);
      n.has(id) ? n.delete(id) : n.add(id);
      saveFavs(n);
      return n;
    });
  }

  onDragStart(e: DragEvent, file: ArchiveFileDto) {
    if (this.mode !== 'normal' || !e.dataTransfer) return;
    const ids = this.selected().has(file.id) ? this.ids : [file.id];
    e.dataTransfer.setData(ARCHIVE_DRAG_MIME, JSON.stringify(ids));
    e.dataTransfer.effectAllowed = 'move';
  }

  async download(file: ArchiveFileDto) {
    try {
      const { url } = await this.api.getFileUrl(file.id, 'attachment');
      const a = document.createElement('a');
      a.href = url;
      a.download = file.name;
      a.rel = 'noopener';
      a.click();
    } catch (e) {
      this.failed.emit(
        errMsg(e, 'Impossible de récupérer le lien de téléchargement.'),
      );
    }
  }

  toggleMenu(id: string, event: Event) {
    event.stopPropagation();
    const opening = this.menuId() !== id;
    this.menuTrigger = event.currentTarget as HTMLElement;
    this.menuId.set(opening ? id : null);
    if (opening) {
      setTimeout(() =>
        this.host.nativeElement.querySelector<HTMLElement>('.menu [role=menuitem]')?.focus(),
      );
    }
  }

  /** Clic sur une case : Maj+clic sélectionne (ou désélectionne) toute la plage. */
  pick(e: MouseEvent, id: string) {
    const checked = (e.target as HTMLInputElement).checked;
    const ids = this.visibleFiles().map((f) => f.id);
    this.selected.update((set) => {
      const next = new Set(set);
      if (e.shiftKey && this.lastPicked && ids.includes(this.lastPicked)) {
        const [a, b] = [ids.indexOf(this.lastPicked), ids.indexOf(id)].sort((x, y) => x - y);
        for (const k of ids.slice(a, b + 1)) checked ? next.add(k) : next.delete(k);
      } else {
        checked ? next.add(id) : next.delete(id);
      }
      return next;
    });
    this.lastPicked = id;
  }

  /** Crée un lien public (7 jours) et le copie dans le presse-papiers. */
  async share(file: ArchiveFileDto) {
    this.menuId.set(null);
    try {
      const { url } = await this.api.createShare(file.id, 7);
      const full = /^https?:/.test(url) ? url : location.origin + url;
      await navigator.clipboard.writeText(full);
      this.notify('Lien de partage copié (valable 7 jours).');
    } catch (e) {
      this.failed.emit(errMsg(e, 'Impossible de créer le lien de partage.'));
    }
  }

  startRename(file: ArchiveFileDto) {
    this.renameValue = file.name;
    this.renamingId.set(file.id);
    setTimeout(() =>
      document.querySelector<HTMLInputElement>('.rename-input')?.select(),
    );
  }

  cancelRename() {
    this.renamingId.set(null);
  }

  async commitRename(file: ArchiveFileDto) {
    if (this.renamingId() !== file.id) return; // évite le double déclenchement Entrée + blur
    this.renamingId.set(null);
    const name = this.renameValue.trim();
    if (!name || name === file.name) return;
    await this.run(
      () => this.api.updateFile(file.id, { name }),
      'Impossible de renommer le fichier.',
    );
  }

  startMove(file: ArchiveFileDto) {
    this.movingId.set(file.id);
    setTimeout(() =>
      document.querySelector<HTMLSelectElement>('.move-select')?.focus(),
    );
  }

  async moveOne(file: ArchiveFileDto, value: string) {
    this.movingId.set(null);
    if (!value) return;
    const folderId = value === '__root' ? null : value;
    await this.run(
      () => this.api.updateFile(file.id, { folderId }),
      'Impossible de déplacer le fichier.',
    );
  }

  async trash(file: ArchiveFileDto) {
    const ok = await this.run(
      () => this.api.deleteFile(file.id),
      'Impossible de supprimer le fichier.',
      [file.id],
      true,
    );
    if (ok) {
      this.notify(`« ${file.name} » mis à la corbeille.`, async () => {
        await this.run(
          () => this.api.restoreFile(file.id),
          'Impossible d’annuler la suppression.',
          [file.id],
        );
      });
    }
  }

  async restore(file: ArchiveFileDto) {
    await this.run(
      () => this.api.restoreFile(file.id),
      'Impossible de restaurer le fichier.',
      [file.id],
      true,
    );
  }

  async purge(file: ArchiveFileDto) {
    this.confirmDlg.set({
      title: 'Supprimer définitivement',
      message: `« ${file.name} » sera supprimé définitivement. Cette action est irréversible.`,
      label: 'Supprimer',
      action: () =>
        this.run(
          () => this.api.purgeFile(file.id),
          'Impossible de supprimer définitivement le fichier.',
          [file.id],
          true,
        ),
    });
  }

  // ─── Actions en lot ───────────────────────────────────────────

  async bulkMove(value: string) {
    if (!value) return;
    const folderId = value === '__root' ? null : value;
    await this.run(
      () => this.api.bulk('move', this.ids, folderId),
      'Impossible de déplacer la sélection.',
    );
  }

  async bulkTrash() {
    const ids = this.ids;
    const ok = await this.run(
      () => this.api.bulk('trash', ids),
      'Impossible de supprimer la sélection.',
      ids,
      true,
    );
    if (ok) {
      this.notify(`${ids.length} fichier(s) mis à la corbeille.`, async () => {
        await this.run(
          () => this.api.bulk('restore', ids),
          'Impossible d’annuler la suppression.',
        );
      });
    }
  }

  async bulkRestore() {
    const ids = this.ids;
    if (!ids.length) return;
    await this.run(
      () => this.api.bulk('restore', ids),
      'Impossible de restaurer la sélection.',
      ids,
      true,
    );
  }

  async bulkPurge() {
    const ids = this.ids;
    const n = ids.length;
    if (!n) return;
    this.confirmDlg.set({
      title: 'Supprimer définitivement',
      message: `${n} fichier(s) seront supprimés définitivement. Cette action est irréversible.`,
      label: 'Supprimer',
      action: () =>
        this.run(
          () => this.api.bulk('purge', ids),
          'Impossible de supprimer la sélection.',
          ids,
          true,
        ),
    });
  }

  /**
   * Exécute une action. `ids` = fichiers concernés : ils sont verrouillés pendant l'action,
   * et le visualiseur est fermé s'il affiche l'un d'eux (le fichier disparaît de la liste).
   */
  private async run(
    fn: () => Promise<unknown>,
    fallback: string,
    ids: string[] = [],
    closeViewer = false,
  ): Promise<boolean> {
    if (ids.some((id) => this.busyIds().has(id))) return false;
    this.busyIds.update((s) => new Set([...s, ...ids]));
    try {
      await fn();
      this.clearSel();
      const v = this.viewer();
      if (closeViewer && v && ids.includes(v.file.id)) this.viewer.set(null);
      this.changed.emit();
      return true;
    } catch (e) {
      this.failed.emit(errMsg(e, fallback));
      return false;
    } finally {
      this.busyIds.update((s) => {
        const n = new Set(s);
        ids.forEach((id) => n.delete(id));
        return n;
      });
    }
  }
}