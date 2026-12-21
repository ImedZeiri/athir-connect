import {
  Component,
  ElementRef,
  EventEmitter,
  HostListener,
  Input,
  OnChanges,
  OnDestroy,
  Output,
  SimpleChanges,
  ViewChild,
  computed,
  inject,
  signal,
} from '@angular/core';
import { NgTemplateOutlet } from '@angular/common';
import { DomSanitizer, SafeResourceUrl } from '@angular/platform-browser';
import {
  ArchiveService,
  ArchiveFileDto,
} from '../../../core/services/archive.service';
import {
  KindInfo,
  detectKind,
  renderMarkdown,
  CsvData,
  MAX_EDIT_SIZE,
  parseCsv,
  hexDump,
  sniffIsText,
  kindMeta,
  toCsv,
  textMime,
} from '../../../core/services/archive.kinds';
import {
  ARCHIVE_STYLES,
  formatSize,
  errMsg,
} from '../../../core/services/archive.utils';

/** 0 → A, 25 → Z, 26 → AA… */
function colName(i: number): string {
  let s = '';
  for (let n = i + 1; n > 0; n = Math.floor((n - 1) / 26))
    s = String.fromCharCode(65 + ((n - 1) % 26)) + s;
  return s;
}

const MAX_OFFICE_SIZE = 60 * 1024 * 1024; // aperçu docx / pptx
const IDX_W = 44; // largeur de la colonne des numéros de ligne (px)
const X_W = 56; // largeur de la colonne « supprimer la ligne » (px)
const CLOSE_MS = 200; // durée de l'animation de fermeture (ms)
const MIN_W = 380; // largeur minimale du panneau (px)
const WIDTH_KEY = 'archive-viewer:width';

function readStoredWidth(): number | null {
  try {
    const n = Number(localStorage.getItem(WIDTH_KEY));
    return Number.isFinite(n) && n >= MIN_W ? n : null;
  } catch {
    return null;
  }
}

@Component({
  selector: 'app-archive-viewer',
  standalone: true,
  imports: [NgTemplateOutlet],
  template: `
    <aside
      class="vw-backdrop"
      [class.closing]="closing()"
      [class.resizing]="resizing()"
      [style.--vw-w]="widthCss()"
      (pointerdown)="onBackdropDown($event)"
      (click)="onBackdropClick($event)"
      aria-label="Aperçu du fichier"
    >
      <div
        class="vw-resize"
        role="separator"
        aria-orientation="vertical"
        tabindex="0"
        aria-label="Redimensionner l'aperçu (double-clic pour réinitialiser)"
        (pointerdown)="startResize($event)"
        (pointermove)="onResizeMove($event)"
        (pointerup)="endResize()"
        (pointercancel)="endResize()"
        (dblclick)="resetWidth()"
        (keydown)="onResizeKey($event)"
      ></div>
      <div
        class="vw"
        role="complementary"
        [attr.aria-label]="'Aperçu : ' + file.name"
        [class.busy]="loading() || saving() || officeBusy()"
      >
        <header class="vw-head">
          <span class="kind-ico" [style.--k]="info().color" aria-hidden="true"
            ><svg viewBox="0 0 24 24"><path [attr.d]="info().icon" /></svg
          ></span>
          <div class="vw-title">
            <strong [title]="file.name">{{ file.name }}</strong>
            <small
              >{{ info().label }} · {{ size(file.size) }}
              @if (dirty()) {
                · <em>non enregistré</em>
              }
            </small>
          </div>
          <div class="vw-actions">
            @if (!editing() && siblings.length > 1) {
              <button
                type="button"
                class="vb"
                (click)="go(-1)"
                aria-label="Fichier précédent"
                title="Précédent (←)"
              >
                ‹
              </button>
              <span class="vw-pos"
                >{{ position() }} / {{ siblings.length }}</span
              >
              <button
                type="button"
                class="vb"
                (click)="go(1)"
                aria-label="Fichier suivant"
                title="Suivant (→)"
              >
                ›
              </button>
            }
            @if (canEdit() && !editing()) {
              <button
                type="button"
                class="btn-secondary"
                (click)="editing.set(true)"
              >
                {{
                  info().editor === 'binary'
                    ? 'Remplacer le fichier'
                    : 'Modifier'
                }}
              </button>
            }
            @if (editing()) {
              <button type="button" class="btn-ghost" (click)="cancelEdit()">
                Annuler
              </button>
              <button
                type="button"
                class="btn-primary"
                (click)="save()"
                [disabled]="!dirty() || saving()"
              >
                {{ saving() ? 'Enregistrement…' : 'Enregistrer' }}
              </button>
            }
            <button type="button" class="btn-ghost" (click)="download()">
              Télécharger
            </button>
            <button
              type="button"
              class="vb"
              (click)="close()"
              aria-label="Fermer"
              title="Fermer (Échap)"
            >
              ✕
            </button>
          </div>
        </header>

        @if (!loading() && !loadError() && showTools()) {
          <div class="vw-tools">
            @if (info().kind === 'image') {
              <button
                type="button"
                class="vb"
                (click)="zoomBy(-0.25)"
                aria-label="Zoom arrière"
              >
                −
              </button>
              <span class="vw-pos">{{ zoomPct() }} %</span>
              <button
                type="button"
                class="vb"
                (click)="zoomBy(0.25)"
                aria-label="Zoom avant"
              >
                +
              </button>
              <button type="button" class="vb txt" (click)="zoom.set(1)">
                100 %
              </button>
              @if (editing() && info().editor === 'image') {
                <span class="sep"></span>
                <button
                  type="button"
                  class="vb"
                  (click)="rotate(-90)"
                  aria-label="Rotation gauche"
                  title="Rotation gauche"
                >
                  ⟲
                </button>
                <button
                  type="button"
                  class="vb"
                  (click)="rotate(90)"
                  aria-label="Rotation droite"
                  title="Rotation droite"
                >
                  ⟳
                </button>
                <button
                  type="button"
                  class="vb"
                  [class.on]="flipH()"
                  (click)="flipH.set(!flipH())"
                  aria-label="Miroir horizontal"
                  [attr.aria-pressed]="flipH()"
                  title="Miroir horizontal"
                >
                  ⇋
                </button>
                <button
                  type="button"
                  class="vb"
                  [class.on]="flipV()"
                  (click)="flipV.set(!flipV())"
                  aria-label="Miroir vertical"
                  [attr.aria-pressed]="flipV()"
                  title="Miroir vertical"
                >
                  ⇅
                </button>
                <button
                  type="button"
                  class="vb txt"
                  [class.on]="gray()"
                  (click)="gray.set(!gray())"
                >
                  N&amp;B
                </button>
                <label class="rng"
                  >Luminosité
                  <input
                    type="range"
                    min="50"
                    max="150"
                    [value]="bright()"
                    (input)="bright.set(+$any($event.target).value)"
                  />
                </label>
                <label class="rng"
                  >Contraste
                  <input
                    type="range"
                    min="50"
                    max="150"
                    [value]="contrast()"
                    (input)="contrast.set(+$any($event.target).value)"
                  />
                </label>
                <button type="button" class="vb txt" (click)="resetImg()">
                  Réinitialiser
                </button>
              }
            }
            @if (
              info().kind === 'json' && info().editor === 'text' && editing()
            ) {
              <button type="button" class="vb txt" (click)="formatJson(2)">
                Formater
              </button>
              <button type="button" class="vb txt" (click)="formatJson(0)">
                Compacter
              </button>
            }
            @if (csv() && editing()) {
              <button type="button" class="vb txt" (click)="addRow()">
                + Ligne
              </button>
              <button type="button" class="vb txt" (click)="addCol()">
                + Colonne
              </button>
              @if (info().kind === 'csv') {
                <label class="rng"
                  >Séparateur
                  <select
                    (change)="setDelimiter($any($event.target).value)"
                    [value]="csv()!.delimiter"
                  >
                    <option value=";">; (point-virgule)</option>
                    <option value=",">, (virgule)</option>
                    <option value="&#9;">Tabulation</option>
                  </select>
                </label>
              }
            }
            @if (editing() && info().editor === 'binary') {
              <label class="rng"
                >Nouveau contenu
                <input
                  type="file"
                  (change)="
                    pickReplacement($any($event.target).files?.[0] ?? null)
                  "
                />
              </label>
              @if (replacement(); as r) {
                <span class="vw-pos">{{ r.name }} · {{ size(r.size) }}</span>
              }
            }
            @if (
              info().editor === 'text' &&
              info().kind !== 'csv' &&
              info().kind !== 'image'
            ) {
              <button type="button" class="vb txt" (click)="copy()">
                {{ copied() ? 'Copié ✓' : 'Copier' }}
              </button>
            }
          </div>
        }

        <div class="vw-body">
          @if (loading()) {
            <div class="vw-center"><span class="spin"></span>Chargement…</div>
          } @else if (loadError()) {
            <div class="vw-center">
              <p class="na-err">{{ loadError() }}</p>
              <button type="button" class="btn-primary" (click)="download()">
                Télécharger
              </button>
            </div>
          } @else if (info().kind === 'image') {
            <div class="img-stage" [class.rot-odd]="rot() % 180 !== 0">
              @if (editing() && info().editor === 'text') {
                <ng-container [ngTemplateOutlet]="textEd" />
              } @else {
                <img
                  [src]="url()!"
                  [alt]="file.name"
                  draggable="false"
                  [style.transform]="imgTransform()"
                  [style.filter]="cssFilter()"
                />
              }
            </div>
          } @else if (info().kind === 'pdf' && safeUrl()) {
            <iframe
              class="media"
              [src]="safeUrl()!"
              [title]="file.name"
            ></iframe>
          } @else if (info().kind === 'video') {
            <video class="media" [src]="url()!" controls playsinline></video>
          } @else if (info().kind === 'audio') {
            <div class="vw-center">
              <span class="kind-ico big" [style.--k]="info().color"
                ><svg viewBox="0 0 24 24"><path [attr.d]="info().icon" /></svg
              ></span>
              <audio [src]="url()!" controls></audio>
            </div>
          } @else if (csv()) {
            <div class="sheet">
              @if (sheetNames().length > 1) {
                <div class="tabs" role="tablist">
                  @for (n of sheetNames(); track n; let i = $index) {
                    <button
                      type="button"
                      role="tab"
                      class="vb txt"
                      [class.on]="i === activeSheet()"
                      [attr.aria-selected]="i === activeSheet()"
                      (click)="selectSheet(i)"
                    >
                      {{ n }}
                    </button>
                  }
                </div>
              }
              <div class="grid-wrap">
                <table
                  class="grid"
                  [class.fixed]="colWidthsView().length > 0"
                  [style.width.px]="
                    colWidthsView().length ? tableWidth() : null
                  "
                >
                  @if (colWidthsView().length) {
                    <colgroup>
                      <col [style.width.px]="idxW" />
                      @for (w of colWidthsView(); track $index) {
                        <col [style.width.px]="w" />
                      }
                      @if (editing()) {
                        <col [style.width.px]="xW" />
                      }
                    </colgroup>
                  }
                  @if (isSheet()) {
                    <thead>
                      <tr>
                        <th class="idx corner"></th>
                        @for (l of colLetters(); track $index) {
                          <th class="col">{{ l }}</th>
                        }
                        @if (editing()) {
                          <th class="col"></th>
                        }
                      </tr>
                    </thead>
                  }
                  <tbody>
                    @for (row of visibleRows(); track row.r) {
                      <tr [class.hd]="!isSheet() && row.r === 0">
                        <th class="idx">{{ row.r + 1 }}</th>
                        @for (cell of row.cells; track cell.c) {
                          <td [title]="editing() ? '' : cell.v">
                            @if (editing()) {
                              <input
                                [value]="cell.v"
                                (input)="
                                  setCell(
                                    row.r,
                                    cell.c,
                                    $any($event.target).value
                                  )
                                "
                                [attr.aria-label]="
                                  'Ligne ' +
                                  (row.r + 1) +
                                  ' colonne ' +
                                  (cell.c + 1)
                                "
                              />
                            } @else {
                              {{ cell.v }}
                            }
                          </td>
                        }
                        @if (editing()) {
                          <td class="x">
                            <button
                              type="button"
                              class="vb"
                              (click)="delRow(row.r)"
                              aria-label="Supprimer la ligne"
                            >
                              ✕
                            </button>
                          </td>
                        }
                      </tr>
                    }
                  </tbody>
                  @if (editing()) {
                    <tfoot>
                      <tr>
                        <th class="idx"></th>
                        @for (i of cols(); track i) {
                          <td class="x">
                            <button
                              type="button"
                              class="vb txt"
                              (click)="delCol(i)"
                            >
                              Suppr. col.
                            </button>
                          </td>
                        }
                      </tr>
                    </tfoot>
                  }
                </table>
                @if (csv()!.rows.length > 1000) {
                  <p class="more">
                    Affichage limité aux 1000 premières lignes (le reste est
                    conservé à l'enregistrement).
                  </p>
                }
              </div>
            </div>
          } @else if (
            info().kind === 'markdown' && info().editor === 'text' && !editing()
          ) {
            <article class="md pad" [innerHTML]="mdHtml()"></article>
          } @else if (info().editor === 'text') {
            <ng-container [ngTemplateOutlet]="textEd" />
          } @else {
            <div class="bin">
              @if (officeKind()) {
                <div class="office-wrap">
                  <div class="office" #officeHost></div>
                  @if (officeBusy()) {
                    <div class="office-busy">
                      <span class="spin"></span>Rendu du document…
                    </div>
                  }
                </div>
              } @else {
                <div class="vw-center">
                  <span class="kind-ico big" [style.--k]="info().color"
                    ><svg viewBox="0 0 24 24">
                      <path [attr.d]="info().icon" /></svg
                  ></span>
                  <p class="na">
                    @if (officeError()) {
                      Aperçu impossible : {{ officeError() }}
                    } @else {
                      Pas d'aperçu graphique pour ce type de fichier ({{
                        info().label
                      }}).
                    }
                    Voici les premiers octets. Utilisez « Remplacer » pour
                    envoyer une nouvelle version.
                  </p>
                  <pre class="hex">{{ hex() }}</pre>
                  <button
                    type="button"
                    class="btn-primary"
                    (click)="download()"
                  >
                    Télécharger
                  </button>
                </div>
              }
            </div>
          }
        </div>

        <footer class="vw-status">
          @if (textActive()) {
            <span>Ln {{ pos().ln }}, Col {{ pos().col }}</span>
            <span
              >{{ lineCount() }} lignes · {{ text().length }} caractères</span
            >
            @if (info().kind === 'json') {
              <span
                class="pill"
                [class.bad]="!!jsonError()"
                [title]="jsonError() ?? ''"
                >{{ jsonError() ? 'JSON invalide' : 'JSON valide' }}</span
              >
            }
          } @else if (csv()) {
            <span
              >{{ csv()!.rows.length }} lignes ×
              {{ csv()!.rows[0].length }} colonnes</span
            >
          }
          @if (editing()) {
            <span class="hint"
              >Ctrl+S pour enregistrer
              @if (textActive()) {
                · Tab = 2 espaces
              }
            </span>
          }
        </footer>
      </div>
    </aside>

    <ng-template #textEd>
      <div class="ed" [class.split]="info().kind === 'markdown' && editing()">
        <div class="code">
          <pre class="gutter" aria-hidden="true">{{ gutter() }}</pre>
          <textarea
            class="ta"
            spellcheck="false"
            wrap="off"
            aria-label="Contenu du fichier"
            [readOnly]="!editing()"
            [value]="text()"
            (input)="onInput($event)"
            (scroll)="onScroll($event)"
            (keydown)="onTab($event)"
            (click)="updatePos($event)"
            (keyup)="updatePos($event)"
          ></textarea>
        </div>
        @if (info().kind === 'markdown' && editing()) {
          <article class="md pad" [innerHTML]="mdHtml()"></article>
        }
      </div>
    </ng-template>
  `,
  styles: [
    ARCHIVE_STYLES,
    `
      :host {
        display: contents;
      }

      /* ── Panneau flottant en verre dépoli, page voilée et floutée derrière ── */
      .vw-backdrop {
        display: block;
        position: fixed;
        inset: 0 0 0 auto;
        z-index: 1000;
        box-sizing: border-box;
        width: var(--vw-w, min(58vw, 1000px));
        min-width: 380px;
        max-width: calc(100vw - 40px);
        height: 100dvh;
        padding: 8px;
        background: transparent;
        pointer-events: none;
      }
      .vw-backdrop::before {
        content: '';
        position: fixed;
        inset: 0;
        z-index: -1;
        pointer-events: auto;
        background: color-mix(in srgb, #0f172a 9%, transparent);
        -webkit-backdrop-filter: blur(6px) saturate(1.1);
        backdrop-filter: blur(6px) saturate(1.1);
        animation: vw-fade 0.35s ease backwards;
      }
      .vw {
        --vw-line: color-mix(
          in srgb,
          var(--a-border, var(--color-border, #d1d5db)) 65%,
          transparent
        );
        --vw-muted: var(--a-muted, var(--color-muted, #6b7280));
        --vw-accent: var(--a-accent, var(--color-accent, #2563eb));
        --vw-danger: var(--a-danger, var(--color-danger, #dc2626));
        display: flex;
        flex-direction: column;
        width: 100%;
        height: 100%;
        min-height: 0;
        min-width: 0;
        overflow: hidden;
        pointer-events: auto;
        border: 1px solid var(--vw-line);
        border-radius: 16px;
        background: color-mix(
          in srgb,
          var(--a-surface, var(--color-surface, #fff)) 78%,
          transparent
        );
        -webkit-backdrop-filter: blur(24px) saturate(1.5);
        backdrop-filter: blur(24px) saturate(1.5);
        box-shadow:
          inset 0 1px 0 color-mix(in srgb, #fff 35%, transparent),
          0 28px 64px -18px rgba(15, 23, 42, 0.32),
          0 6px 18px -6px rgba(15, 23, 42, 0.12);
        animation: vw-in 0.42s cubic-bezier(0.16, 1, 0.3, 1) backwards;
      }
      @supports not (
        (-webkit-backdrop-filter: blur(1px)) or (backdrop-filter: blur(1px))
      ) {
        .vw {
          background: var(--a-surface, var(--color-surface, #fff));
        }
      }

      /* Fermeture : le panneau glisse et le voile s'efface avant le retrait du composant */
      .vw-backdrop.closing .vw {
        animation: vw-out 0.2s cubic-bezier(0.4, 0, 1, 1) both;
      }
      .vw-backdrop.closing::before {
        pointer-events: none;
        animation: vw-unfade 0.2s ease both;
      }

      /* Poignée de redimensionnement sur le bord gauche */
      .vw-resize {
        position: absolute;
        top: 0;
        bottom: 0;
        left: -6px;
        width: 14px;
        z-index: 2;
        cursor: col-resize;
        touch-action: none;
        pointer-events: auto;
        outline: 0;
      }
      .vw-resize::after {
        content: '';
        position: absolute;
        top: 50%;
        right: 3px;
        width: 4px;
        height: 44px;
        margin-top: -22px;
        border-radius: 4px;
        background: color-mix(in srgb, #64748b 55%, transparent);
        opacity: 0;
        transform: scaleY(0.6);
        transition:
          opacity 0.15s,
          transform 0.2s cubic-bezier(0.3, 1.3, 0.5, 1),
          background-color 0.15s;
      }
      .vw-resize:hover::after,
      .vw-resize:focus-visible::after {
        opacity: 1;
        transform: none;
      }
      .vw-backdrop.resizing {
        user-select: none;
        cursor: col-resize;
      }
      .vw-backdrop.resizing .vw-resize::after {
        opacity: 1;
        transform: none;
        background: var(--a-accent, var(--color-accent, #2563eb));
      }

      /* ── En-tête : identité du fichier et actions sur une seule ligne ── */
      .vw-head {
        position: relative;
        display: grid;
        grid-template-columns: auto minmax(120px, 1fr) auto;
        align-items: center;
        column-gap: 10px;
        row-gap: 6px;
        padding: 10px 12px;
        border-bottom: 1px solid var(--vw-line);
        background: color-mix(in srgb, var(--a-surface, #fff) 40%, transparent);
      }
      /* Fine barre de progression pendant le chargement, le rendu et l'enregistrement */
      .vw-head::after {
        content: '';
        position: absolute;
        left: 0;
        bottom: -1px;
        width: 40%;
        height: 2px;
        border-radius: 2px;
        background: linear-gradient(
          90deg,
          transparent,
          var(--vw-accent),
          transparent
        );
        opacity: 0;
        transition: opacity 0.2s;
        pointer-events: none;
      }
      .vw.busy .vw-head::after {
        opacity: 1;
        animation: vw-bar 1.1s cubic-bezier(0.45, 0, 0.25, 1) infinite;
      }

      .kind-ico {
        width: 32px;
        height: 32px;
        display: inline-flex;
        align-items: center;
        justify-content: center;
        flex: none;
        border-radius: 10px;
        background: color-mix(in srgb, var(--k, #64748b) 12%, transparent);
        color: var(--k, #64748b);
        box-shadow: inset 0 0 0 1px
          color-mix(in srgb, var(--k, #64748b) 18%, transparent);
      }
      .kind-ico svg {
        width: 17px;
        height: 17px;
      }
      .kind-ico.big {
        width: 56px;
        height: 56px;
        border-radius: 16px;
      }
      .kind-ico.big svg {
        width: 26px;
        height: 26px;
      }

      .vw-title {
        min-width: 0;
        display: flex;
        flex-direction: column;
        gap: 1px;
      }
      .vw-title strong {
        display: block;
        min-width: 0;
        font-size: 0.84rem;
        font-weight: 600;
        letter-spacing: -0.01em;
        line-height: 1.3;
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
      }
      .vw-title small {
        display: block;
        min-width: 0;
        font-size: 0.7rem;
        line-height: 1.3;
        color: var(--vw-muted);
        white-space: normal;
        overflow-wrap: anywhere;
      }
      .vw-title em {
        display: inline-flex;
        align-items: center;
        gap: 0.3rem;
        color: #b7791f;
        font-style: normal;
        font-weight: 600;
      }
      .vw-title em::before {
        content: '';
        width: 5px;
        height: 5px;
        border-radius: 50%;
        background: currentColor;
        animation: vw-pulse 1.8s ease-in-out infinite;
      }

      .vw-actions {
        display: flex;
        align-items: center;
        gap: 4px;
        min-width: 0;
        flex-wrap: nowrap;
        justify-content: flex-end;
      }
      .vw-actions .btn-secondary,
      .vw-actions .btn-primary,
      .vw-actions .btn-ghost {
        height: 30px;
        min-height: 30px;
        padding: 0 0.75rem;
        border-radius: 8px;
        font-size: 0.78rem;
        white-space: nowrap;
        transition:
          background-color 0.15s,
          border-color 0.15s,
          color 0.15s,
          box-shadow 0.15s,
          opacity 0.15s,
          transform 0.12s;
      }
      .vw-actions .btn-secondary:active,
      .vw-actions .btn-primary:active,
      .vw-actions .btn-ghost:active {
        transform: scale(0.96);
      }
      .vw-actions .btn-secondary:focus-visible,
      .vw-actions .btn-primary:focus-visible,
      .vw-actions .btn-ghost:focus-visible {
        outline: 2px solid color-mix(in srgb, var(--vw-accent) 60%, transparent);
        outline-offset: 1px;
      }
      .vw-actions .vb[aria-label='Fermer']:hover {
        background: color-mix(in srgb, var(--vw-danger) 12%, transparent);
        color: var(--vw-danger);
      }
      .vw-pos {
        min-width: 2.6rem;
        text-align: center;
        font-size: 0.72rem;
        color: var(--vw-muted);
        font-variant-numeric: tabular-nums;
      }

      /* ── Boutons d'outils ── */
      .vb {
        display: inline-flex;
        align-items: center;
        justify-content: center;
        min-width: 30px;
        height: 30px;
        padding: 0 0.4rem;
        border: 1px solid transparent;
        border-radius: 8px;
        background: none;
        color: inherit;
        font: inherit;
        font-size: 0.95rem;
        line-height: 1;
        cursor: pointer;
        transition:
          background-color 0.15s,
          color 0.15s,
          border-color 0.15s,
          box-shadow 0.15s,
          transform 0.14s cubic-bezier(0.3, 1.4, 0.5, 1);
      }
      .vb.txt {
        height: 28px;
        padding: 0 0.6rem;
        font-size: 0.74rem;
        font-weight: 500;
        border-color: var(--vw-line);
      }
      .vb:hover {
        background: var(--a-accent-soft, var(--color-accent-light, #eff6ff));
        color: var(--vw-accent);
      }
      .vb:active {
        transform: scale(0.92);
      }
      .vb:focus-visible {
        outline: 2px solid color-mix(in srgb, var(--vw-accent) 60%, transparent);
        outline-offset: 1px;
      }
      .vb.on {
        background: var(--vw-accent);
        color: #fff;
        border-color: transparent;
        box-shadow: 0 2px 8px -2px
          color-mix(in srgb, var(--vw-accent) 60%, transparent);
      }

      /* ── Barre d'outils ── */
      .vw-tools {
        display: flex;
        align-items: center;
        justify-content: flex-start;
        gap: 4px 6px;
        flex-wrap: wrap;
        padding: 6px 12px;
        min-height: 40px;
        border-bottom: 1px solid var(--vw-line);
        background: color-mix(in srgb, var(--a-surface, #fff) 30%, transparent);
        animation: vw-fade 0.2s ease backwards;
      }
      .vw-tools .sep {
        width: 1px;
        height: 16px;
        background: var(--vw-line);
        margin: 0 0.2rem;
      }
      .rng {
        display: inline-flex;
        align-items: center;
        gap: 0.35rem;
        font-size: 0.72rem;
        color: var(--vw-muted);
      }
      .rng input[type='range'] {
        width: 5.5rem;
        accent-color: var(--vw-accent);
      }
      .rng select {
        font-size: 0.74rem;
        padding: 0.1rem 0.3rem;
      }
      .rng input[type='file'] {
        font-size: 0.72rem;
      }

      /* ── Corps ── */
      .vw-body {
        flex: 1;
        min-height: 0;
        min-width: 0;
        position: relative;
        display: flex;
        background: color-mix(
          in srgb,
          var(--a-hover, #eef1f5) 45%,
          transparent
        );
      }
      .vw-body > * {
        animation: vw-fade 0.26s ease backwards;
      }
      .vw-center {
        margin: auto;
        display: flex;
        flex-direction: column;
        align-items: center;
        gap: 0.7rem;
        text-align: center;
        padding: 1.25rem;
        max-width: 100%;
        font-size: 0.8rem;
        color: var(--vw-muted);
      }
      .na {
        margin: 0;
        max-width: 46ch;
        font-size: 0.8rem;
        line-height: 1.5;
        color: var(--vw-muted);
      }
      .na-err {
        margin: 0;
        font-size: 0.85rem;
        color: var(--vw-danger);
      }
      .spin {
        width: 1.25rem;
        height: 1.25rem;
        border-radius: 50%;
        border: 2px solid color-mix(in srgb, var(--vw-accent) 18%, transparent);
        border-top-color: var(--vw-accent);
        animation: spin 0.7s linear infinite;
      }

      .media {
        width: 100%;
        height: 100%;
        border: 0;
        background: #000;
      }
      iframe.media {
        background: #fff;
      }

      .bin {
        flex: 1;
        min-width: 0;
        min-height: 0;
        display: flex;
        overflow: auto;
      }
      .hex {
        margin: 0;
        max-width: 100%;
        max-height: 40vh;
        overflow: auto;
        padding: 0.6rem 0.8rem;
        border-radius: 8px;
        background: color-mix(in srgb, var(--a-surface, #fff) 70%, transparent);
        border: 1px solid var(--vw-line);
        font:
          0.7rem/1.5 ui-monospace,
          SFMono-Regular,
          Menlo,
          Consolas,
          monospace;
        text-align: left;
      }

      /* Aperçu Word (docx-preview) et PowerPoint (pptx-preview) */
      .office-wrap {
        flex: 1;
        min-width: 0;
        position: relative;
      }
      .office {
        position: absolute;
        inset: 0;
        overflow: auto;
        padding: 14px 12px;
        background: color-mix(
          in srgb,
          var(--a-hover, #e5e7eb) 60%,
          transparent
        );
      }
      .office-busy {
        position: absolute;
        inset: 0;
        display: flex;
        flex-direction: column;
        align-items: center;
        justify-content: center;
        gap: 0.6rem;
        background: color-mix(
          in srgb,
          var(--a-hover, #e5e7eb) 70%,
          transparent
        );
        -webkit-backdrop-filter: blur(3px);
        backdrop-filter: blur(3px);
        font-size: 0.8rem;
        color: var(--vw-muted);
      }
      :host ::ng-deep .office .docx-wrapper {
        background: transparent !important;
        padding: 0 !important;
      }
      :host ::ng-deep .office .docx-wrapper > section.docx {
        color: #000;
        background: #fff;
        box-shadow: 0 2px 16px rgba(0, 0, 0, 0.18);
        margin-bottom: 14px;
      }
      :host ::ng-deep .office .docx-wrapper > section.docx * {
        box-sizing: content-box;
      }
      :host ::ng-deep .office .pptx-preview-wrapper {
        box-shadow: 0 2px 16px rgba(0, 0, 0, 0.24);
        border-radius: 4px;
      }

      /* Image : fond damier très discret pour repérer les transparences */
      .img-stage {
        flex: 1;
        min-width: 0;
        min-height: 0;
        display: flex;
        align-items: center;
        justify-content: center;
        overflow: auto;
        padding: clamp(8px, 1.4vw, 16px);
        background-color: color-mix(
          in srgb,
          var(--a-hover, #eef1f5) 55%,
          transparent
        );
        background-image: conic-gradient(
          color-mix(in srgb, var(--vw-muted) 9%, transparent) 25%,
          transparent 0 50%,
          color-mix(in srgb, var(--vw-muted) 9%, transparent) 0 75%,
          transparent 0
        );
        background-size: 16px 16px;
      }
      .img-stage img {
        display: block;
        max-width: 100%;
        max-height: 100%;
        width: auto;
        height: auto;
        object-fit: contain;
        border-radius: 8px;
        box-shadow: 0 10px 30px -8px rgba(15, 23, 42, 0.3);
        transition:
          transform 0.28s cubic-bezier(0.3, 1.15, 0.4, 1),
          filter 0.15s;
      }
      .img-stage.rot-odd img {
        max-width: min(100%, 62vh);
        max-height: min(100%, 62vh);
      }
      .img-stage > .ed {
        align-self: stretch;
        width: 100%;
      }

      /* ── Éditeur de texte ── */
      .ed {
        flex: 1;
        min-width: 0;
        display: flex;
        background: color-mix(
          in srgb,
          var(--a-surface, var(--color-surface, #fff)) 40%,
          transparent
        );
      }
      .ed.split > * {
        flex: 1 1 50%;
        min-width: 0;
      }
      .ed.split .code {
        border-right: 1px solid var(--vw-line);
      }
      .code {
        flex: 1;
        min-width: 0;
        display: flex;
        overflow: hidden;
        font:
          0.78rem/1.55 ui-monospace,
          SFMono-Regular,
          Menlo,
          Consolas,
          monospace;
      }
      .gutter {
        flex: none;
        margin: 0;
        padding: 0.6rem 0.5rem 0.6rem 0.7rem;
        min-width: 2.8rem;
        text-align: right;
        color: var(--vw-muted);
        background: color-mix(
          in srgb,
          var(--a-hover, #f3f4f6) 55%,
          transparent
        );
        border-right: 1px solid var(--vw-line);
        overflow: hidden;
        user-select: none;
        font: inherit;
        opacity: 0.85;
      }
      .ta {
        flex: 1;
        min-width: 0;
        resize: none;
        margin: 0;
        padding: 0.6rem 0.8rem;
        border: 0;
        outline: 0;
        background: transparent;
        color: inherit;
        font: inherit;
        tab-size: 2;
        white-space: pre;
        overflow: auto;
        caret-color: var(--vw-accent);
      }
      .ta::selection {
        background: color-mix(in srgb, var(--vw-accent) 25%, transparent);
      }
      .ta:read-only {
        cursor: text;
      }

      /* ── Markdown ── */
      .md {
        overflow: auto;
        font-size: 0.86rem;
        line-height: 1.65;
      }
      .md.pad {
        padding: 1rem 1.4rem 1.4rem;
        background: transparent;
        flex: 1;
      }
      .md > :first-child {
        margin-top: 0;
      }
      .md :is(h1, h2, h3) {
        letter-spacing: -0.015em;
        margin: 1.1em 0 0.4em;
        line-height: 1.25;
      }
      .md h1 {
        font-size: 1.4rem;
      }
      .md h2 {
        font-size: 1.15rem;
      }
      .md h3 {
        font-size: 1rem;
      }
      .md p {
        margin: 0.5em 0;
      }
      .md a {
        color: var(--vw-accent);
      }
      .md code {
        padding: 0.08em 0.3em;
        border-radius: 4px;
        background: color-mix(
          in srgb,
          var(--a-hover, #f3f4f6) 80%,
          transparent
        );
        font-size: 0.85em;
      }
      .md pre {
        padding: 0.65rem 0.8rem;
        border-radius: 8px;
        background: color-mix(
          in srgb,
          var(--a-hover, #f3f4f6) 80%,
          transparent
        );
        overflow: auto;
        font-size: 0.78rem;
      }
      .md pre code {
        padding: 0;
        background: none;
      }
      .md blockquote {
        margin: 0.7em 0;
        padding: 0.05em 0.9em;
        border-left: 3px solid var(--vw-accent);
        color: var(--vw-muted);
      }
      .md hr {
        border: 0;
        border-top: 1px solid var(--vw-line);
        margin: 1.1em 0;
      }

      /* ── Grille CSV / tableur ── */
      .sheet {
        flex: 1;
        min-width: 0;
        min-height: 0;
        display: flex;
        flex-direction: column;
        background: color-mix(
          in srgb,
          var(--a-surface, var(--color-surface, #fff)) 45%,
          transparent
        );
      }
      .tabs {
        display: flex;
        gap: 0.25rem;
        flex-wrap: wrap;
        padding: 0.3rem 0.5rem;
        border-bottom: 1px solid var(--vw-line);
      }
      .tabs .vb.txt {
        height: 24px;
        padding: 0 0.55rem;
        border-radius: 6px;
        font-size: 0.72rem;
      }
      .grid-wrap {
        flex: 1;
        min-width: 0;
        min-height: 0;
        overflow: auto;
        background: transparent;
      }
      .grid {
        border-collapse: separate;
        border-spacing: 0;
        font-size: 0.78rem;
        min-width: 100%;
      }
      .grid.fixed {
        table-layout: fixed;
        min-width: 0;
      }
      .grid th,
      .grid td {
        border-bottom: 1px solid var(--vw-line);
        border-right: 1px solid var(--vw-line);
        padding: 0;
        min-width: 6rem;
        max-width: 22rem;
      }
      .grid.fixed th,
      .grid.fixed td {
        min-width: 0;
        max-width: none;
      }
      .grid td {
        padding: 0.28rem 0.55rem;
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
      }
      .grid tbody tr:not(.hd):hover td {
        background: color-mix(in srgb, var(--vw-accent) 5%, transparent);
      }
      .grid th.idx {
        position: sticky;
        left: 0;
        min-width: 2.3rem;
        width: 2.3rem;
        text-align: center;
        background: var(--a-hover, #f3f4f6);
        color: var(--vw-muted);
        font-weight: 500;
        font-size: 0.68rem;
        z-index: 1;
      }
      .grid.fixed th.idx {
        min-width: 0;
        width: auto;
      }
      .grid thead th.col {
        position: sticky;
        top: 0;
        z-index: 3;
        padding: 0.22rem 0.45rem;
        text-align: center;
        background: var(--a-hover, #f3f4f6);
        color: var(--vw-muted);
        font-weight: 600;
        font-size: 0.68rem;
      }
      .grid thead th.corner {
        top: 0;
        z-index: 4;
      }
      .grid tr.hd td {
        position: sticky;
        top: 0;
        z-index: 2;
        background: var(--a-hover, #f3f4f6);
        font-weight: 650;
      }
      .grid td input {
        width: 100%;
        border: 0;
        border-radius: 0;
        background: transparent;
        padding: 0.28rem 0.55rem;
        font: inherit;
        color: inherit;
        outline: 0;
        box-shadow: none;
      }
      .grid td:has(input):focus-within {
        box-shadow: inset 0 0 0 1.5px var(--vw-accent);
        background: color-mix(in srgb, var(--vw-accent) 6%, transparent);
      }
      .grid td.x {
        min-width: 0;
        width: 1%;
        text-align: center;
        padding: 0.15rem;
      }
      .grid td.x .vb {
        min-width: 22px;
        height: 22px;
        padding: 0 0.3rem;
        font-size: 0.7rem;
      }
      .grid td.x .vb.txt {
        font-size: 0.66rem;
      }
      .grid td.x .vb:hover {
        background: color-mix(in srgb, var(--vw-danger) 12%, transparent);
        color: var(--vw-danger);
      }
      .grid tr.hd td:has(input) {
        padding: 0;
      }
      .more {
        margin: 0;
        padding: 0.6rem 0.8rem;
        font-size: 0.72rem;
        color: var(--vw-muted);
      }

      /* ── Barre d'état ── */
      .vw-status {
        display: flex;
        align-items: center;
        gap: 0.8rem;
        flex-wrap: wrap;
        padding: 0.25rem 0.75rem;
        min-height: 1.7rem;
        border-top: 1px solid var(--vw-line);
        background: color-mix(in srgb, var(--a-surface, #fff) 40%, transparent);
        font-size: 0.7rem;
        color: var(--vw-muted);
        font-variant-numeric: tabular-nums;
      }
      .vw-status .hint {
        margin-left: auto;
      }
      .pill {
        padding: 0.02rem 0.5rem;
        border-radius: 999px;
        font-size: 0.68rem;
        font-weight: 600;
        color: #10b981;
        background: color-mix(in srgb, #10b981 14%, transparent);
        transition:
          color 0.2s,
          background-color 0.2s;
      }
      .pill.bad {
        color: #ef4444;
        background: color-mix(in srgb, #ef4444 14%, transparent);
        cursor: help;
      }

      /* ── Animations ── */
      @keyframes spin {
        to {
          transform: rotate(360deg);
        }
      }
      @keyframes vw-in {
        from {
          opacity: 0;
          transform: translateX(32px) scale(0.985);
        }
      }
      @keyframes vw-out {
        to {
          opacity: 0;
          transform: translateX(24px) scale(0.985);
        }
      }
      @keyframes vw-up {
        from {
          opacity: 0;
          transform: translateY(24px);
        }
      }
      @keyframes vw-down {
        to {
          opacity: 0;
          transform: translateY(24px);
        }
      }
      @keyframes vw-fade {
        from {
          opacity: 0;
        }
      }
      @keyframes vw-unfade {
        to {
          opacity: 0;
        }
      }
      @keyframes vw-bar {
        from {
          transform: translateX(-100%);
        }
        to {
          transform: translateX(250%);
        }
      }
      @keyframes vw-pulse {
        50% {
          opacity: 0.35;
        }
      }

      /* ── Responsive ── */
      @media (max-width: 1100px) {
        .vw-head {
          grid-template-columns: auto minmax(0, 1fr);
        }
        .vw-actions {
          grid-column: 1 / -1;
        }
      }
      @media (max-width: 720px) {
        .vw-backdrop {
          inset: 0;
          width: 100vw;
          min-width: 0;
          max-width: none;
          padding: 0;
        }
        .vw-resize {
          display: none;
        }
        .vw-backdrop::before {
          display: none;
        }
        .vw {
          border: 0;
          border-radius: 0;
          background: var(--a-surface, var(--color-surface, #fff));
          -webkit-backdrop-filter: none;
          backdrop-filter: none;
          animation-name: vw-up;
        }
        .vw-backdrop.closing .vw {
          animation-name: vw-down;
        }
        .vw-head {
          padding: 10px;
          column-gap: 8px;
        }
        .vw-actions {
          justify-content: flex-start;
          flex-wrap: wrap;
        }
        .vw-tools {
          padding: 8px 12px;
          max-height: 25dvh;
          overflow: auto;
        }
        .vw-status .hint {
          margin-left: 0;
        }
        .md.pad {
          padding: 14px;
        }
        .office {
          padding: 10px 8px;
        }
        .ed.split {
          flex-direction: column;
        }
        .ed.split .code {
          border-right: 0;
          border-bottom: 1px solid var(--vw-line);
        }
      }

      @media (prefers-reduced-motion: reduce) {
        .vw,
        .vw-backdrop::before,
        .vw-backdrop.closing .vw,
        .vw-backdrop.closing::before,
        .vw-body > *,
        .vw-tools,
        .vw-title em::before {
          animation: none;
        }
        .spin {
          animation-duration: 2s;
        }
        .vw.busy .vw-head::after {
          animation: none;
          width: 100%;
          opacity: 0.6;
        }
        .vb,
        .btn-secondary,
        .btn-primary,
        .btn-ghost,
        .img-stage img,
        .pill,
        .vw-resize::after {
          transition: none;
        }
      }
    `,
  ],
})
export class ArchiveViewerComponent implements OnChanges, OnDestroy {
  private readonly api = inject(ArchiveService);
  private readonly sanitizer = inject(DomSanitizer);

  @Input({ required: true }) file!: ArchiveFileDto;
  /** Fichiers navigables (flèches ← →). */
  @Input() siblings: ArchiveFileDto[] = [];
  @Input() startInEdit = false;

  @Output() closed = new EventEmitter<void>();
  @Output() navigate = new EventEmitter<ArchiveFileDto>();
  @Output() saved = new EventEmitter<void>();
  @Output() failed = new EventEmitter<string>();

  readonly size = formatSize;
  readonly idxW = IDX_W;
  readonly xW = X_W;

  info = signal<KindInfo>(detectKind('', ''));
  url = signal<string | null>(null);
  safeUrl = signal<SafeResourceUrl | null>(null);
  loading = signal(false);
  loadError = signal<string | null>(null);
  saving = signal(false);
  editing = signal(false);
  copied = signal(false);
  closing = signal(false);
  width = signal<number | null>(readStoredWidth());
  resizing = signal(false);
  readonly widthCss = computed(() =>
    this.width() === null ? null : `${this.width()}px`,
  );
  private resizeFrom = { x: 0, w: 0 };
  private justResized = false;
  private downOnBackdrop = false;

  // Texte
  text = signal('');
  original = signal('');
  pos = signal({ ln: 1, col: 1 });
  readonly lineCount = computed(() => this.text().split('\n').length);
  readonly gutter = computed(() => {
    let s = '';
    for (let i = 1, n = this.lineCount(); i <= n; i++) s += i + '\n';
    return s;
  });
  readonly mdHtml = computed(() =>
    this.info().kind === 'markdown' ? renderMarkdown(this.text()) : '',
  );
  readonly jsonError = computed(() => {
    const i = this.info();
    if (i.kind !== 'json' || i.editor !== 'text') return null;
    try {
      JSON.parse(this.text());
      return null;
    } catch (e: any) {
      return String(e?.message ?? 'Erreur de syntaxe');
    }
  });
  readonly textActive = computed(
    () =>
      this.info().editor === 'text' &&
      this.info().kind !== 'csv' &&
      (this.info().kind !== 'image' || this.editing()),
  );

  // Binaire / Word / PowerPoint
  hex = signal('');
  replacement = signal<File | null>(null);
  officeKind = signal<'docx' | 'pptx' | null>(null);
  officeBusy = signal(false);
  officeError = signal<string | null>(null);
  private officeBuf: ArrayBuffer | null = null;
  private officeDone: ArrayBuffer | null = null;
  private officeEl: HTMLElement | null = null;
  private pptx: any = null;

  /** L'élément n'existe qu'une fois le chargement terminé : le rendu démarre quand il apparaît. */
  @ViewChild('officeHost') set officeHostRef(
    ref: ElementRef<HTMLElement> | undefined,
  ) {
    this.officeEl = ref?.nativeElement ?? null;
    if (this.officeEl) setTimeout(() => void this.renderOffice());
  }

  // CSV / tableur
  csv = signal<CsvData | null>(null);
  csvDirty = signal(false);
  sheetNames = signal<string[]>([]);
  activeSheet = signal(0);
  colWidths = signal<number[]>([]);
  readonly isSheet = computed(() => this.info().editor === 'sheet');
  readonly visibleRows = computed(() =>
    (this.csv()?.rows.slice(0, 1000) ?? []).map((cells, r) => ({
      r,
      cells: cells.map((v, c) => ({ c, v })),
    })),
  );
  readonly cols = computed(() => (this.csv()?.rows[0] ?? []).map((_, i) => i));
  readonly colLetters = computed(() => this.cols().map(colName));
  /** Largeurs de colonnes (tableur) alignées sur le nombre réel de colonnes. */
  readonly colWidthsView = computed(() => {
    const w = this.colWidths();
    if (!w.length) return [];
    return this.cols().map((i) => w[i] ?? 96);
  });
  readonly tableWidth = computed(
    () =>
      IDX_W +
      this.colWidthsView().reduce((a, b) => a + b, 0) +
      (this.editing() ? X_W : 0),
  );
  private wb: any = null;
  private xlsx: any = null;
  private edited = new Set<string>();
  private structural = new Set<string>();
  private baseRows: string[][] = [];

  // Image
  zoom = signal(1);
  rot = signal(0);
  flipH = signal(false);
  flipV = signal(false);
  bright = signal(100);
  contrast = signal(100);
  gray = signal(false);
  readonly zoomPct = computed(() => Math.round(this.zoom() * 100));
  readonly imgDirty = computed(
    () =>
      this.rot() !== 0 ||
      this.flipH() ||
      this.flipV() ||
      this.bright() !== 100 ||
      this.contrast() !== 100 ||
      this.gray(),
  );
  readonly cssFilter = computed(
    () =>
      `brightness(${this.bright()}%) contrast(${this.contrast()}%) grayscale(${this.gray() ? 100 : 0}%)`,
  );
  readonly imgTransform = computed(
    () =>
      `scale(${this.zoom()}) rotate(${this.rot()}deg) scale(${this.flipH() ? -1 : 1}, ${this.flipV() ? -1 : 1})`,
  );

  readonly dirty = computed(() => {
    if (!this.editing()) return false;
    const i = this.info();
    if (i.editor === 'image') return this.imgDirty();
    if (i.editor === 'binary') return this.replacement() !== null;
    if (i.editor === 'sheet' || i.kind === 'csv') return this.csvDirty();
    return this.text() !== this.original();
  });
  /** Tous les fichiers sont modifiables (texte, image, tableur ou remplacement). */
  readonly canEdit = computed(
    () =>
      !this.loading() && !this.loadError() && this.info().editor !== 'sheet',
  );
  readonly showTools = computed(() => {
    const i = this.info();
    if (i.kind === 'image') return true;
    if (
      this.editing() &&
      (i.editor === 'binary' ||
        i.editor === 'sheet' ||
        i.kind === 'json' ||
        i.kind === 'csv')
    )
      return true;
    return i.editor === 'text' && ['markdown', 'code', 'text'].includes(i.kind);
  });

  private pendingEdit = false;

  ngOnChanges(changes: SimpleChanges) {
    if (changes['file']) {
      this.pendingEdit = this.startInEdit;
      this.closing.set(false);
      void this.load();
    }
  }

  ngOnDestroy() {
    this.disposeOffice();
  }

  position(): number {
    return (
      Math.max(
        0,
        this.siblings.findIndex((s) => s.id === this.file.id),
      ) + 1
    );
  }

  // ─── Chargement ───────────────────────────────────────────────

  private async load() {
    const f = this.file;
    let info = detectKind(f.name, f.mime);
    this.info.set(info);
    this.loading.set(true);
    this.loadError.set(null);
    this.url.set(null);
    this.safeUrl.set(null);
    this.editing.set(false);
    this.csv.set(null);
    this.csvDirty.set(false);
    this.resetImg();
    this.zoom.set(1);
    this.text.set('');
    this.original.set('');
    this.hex.set('');
    this.replacement.set(null);
    this.sheetNames.set([]);
    this.activeSheet.set(0);
    this.colWidths.set([]);
    this.edited.clear();
    this.structural.clear();
    this.baseRows = [];
    this.wb = null;
    this.disposeOffice();
    this.officeKind.set(null);
    this.officeError.set(null);
    this.officeBuf = null;
    this.officeDone = null;
    try {
      const { url } = await this.api.getFileUrl(f.id, 'inline');
      if (f !== this.file) return;
      this.url.set(url);
      if (info.kind === 'pdf')
        this.safeUrl.set(this.sanitizer.bypassSecurityTrustResourceUrl(url));

      if (info.editor === 'text' && f.size > MAX_EDIT_SIZE) {
        // Trop gros pour l'éditeur : aperçu des premiers octets + remplacement du fichier.
        info = { ...info, editor: 'binary' };
        this.info.set(info);
      }

      if (info.editor === 'text') {
        const res = await fetch(url);
        if (!res.ok)
          throw new Error(`Lecture impossible (HTTP ${res.status}).`);
        const content = await res.text();
        if (f !== this.file) return;
        this.text.set(content);
        this.original.set(content);
        if (info.kind === 'csv') this.csv.set(parseCsv(content));
      } else if (info.editor === 'sheet') {
        await this.loadSheet(f, url);
      } else if (info.editor === 'binary') {
        await this.loadBinary(f, url);
      }
      if (f !== this.file) return;
      if (this.pendingEdit && info.editor !== 'sheet') this.editing.set(true);
      this.pendingEdit = false;
    } catch (e) {
      this.loadError.set(
        errMsg(
          e,
          'Impossible de charger le fichier. Vérifiez la configuration CORS du stockage.',
        ),
      );
    } finally {
      if (f === this.file) this.loading.set(false);
    }
  }

  // ─── Binaire / Word / PowerPoint ──────────────────────────────

  private async readHead(url: string, n = 4096): Promise<Uint8Array> {
    const res = await fetch(url);
    if (!res.ok) throw new Error(`Lecture impossible (HTTP ${res.status}).`);
    const reader = res.body?.getReader();
    if (!reader) return new Uint8Array(await res.arrayBuffer()).slice(0, n);
    const chunks: Uint8Array[] = [];
    let got = 0;
    while (got < n) {
      const { done, value } = await reader.read();
      if (done) break;
      chunks.push(value);
      got += value.length;
    }
    void reader.cancel();
    const out = new Uint8Array(Math.min(got, n));
    let o = 0;
    for (const c of chunks) {
      const take = Math.min(c.length, out.length - o);
      out.set(c.subarray(0, take), o);
      o += take;
    }
    return out;
  }

  private officeType(f: ArchiveFileDto, ext: string): 'docx' | 'pptx' | null {
    const m = (f.mime || '').toLowerCase();
    if (ext === 'docx' || m.includes('wordprocessingml.document'))
      return 'docx';
    if (ext === 'pptx' || m.includes('presentationml.presentation'))
      return 'pptx';
    return null;
  }

  private async loadBinary(f: ArchiveFileDto, url: string) {
    const info = this.info();
    // Pas de lecture inutile pour les médias déjà affichés nativement
    if (['pdf', 'video', 'audio', 'image'].includes(info.kind)) return;

    // docx / pptx : rendu fidèle (docx-preview, pptx-preview)
    const office = this.officeType(f, info.ext);
    if (office && f.size <= MAX_OFFICE_SIZE) {
      const res = await fetch(url);
      if (!res.ok) throw new Error(`Lecture impossible (HTTP ${res.status}).`);
      const buf = await res.arrayBuffer();
      if (f !== this.file) return;
      this.hex.set(
        hexDump(new Uint8Array(buf, 0, Math.min(4096, buf.byteLength))),
      );
      this.officeBuf = buf;
      this.officeKind.set(office);
      return;
    }

    const head = await this.readHead(url);
    if (f !== this.file) return;

    // Extension inconnue mais contenu texte : on bascule sur l'éditeur de texte.
    const sniffable = ['other', 'archive', 'doc', 'slides'].includes(info.kind);
    if (sniffable && f.size <= MAX_EDIT_SIZE && sniffIsText(head)) {
      const res = await fetch(url);
      if (!res.ok) throw new Error(`Lecture impossible (HTTP ${res.status}).`);
      const content = await res.text();
      if (f !== this.file) return;
      this.info.set({
        ...info,
        ...kindMeta('text'),
        kind: 'text',
        editor: 'text',
      });
      this.text.set(content);
      this.original.set(content);
      return;
    }

    this.hex.set(hexDump(head));
  }

  private async renderOffice() {
    const host = this.officeEl;
    const buf = this.officeBuf;
    const kind = this.officeKind();
    if (!host || !buf || !kind || this.officeDone === buf) return;
    this.officeDone = buf;
    this.officeBusy.set(true);
    host.innerHTML = '';
    try {
      if (kind === 'docx') {
        const { renderAsync } = await import('docx-preview');
        await renderAsync(buf, host, undefined, {
          className: 'docx',
          inWrapper: true,
          breakPages: true,
          ignoreWidth: false,
          ignoreHeight: false,
          ignoreFonts: false,
          renderHeaders: true,
          renderFooters: true,
          renderFootnotes: true,
          renderEndnotes: true,
          useBase64URL: true,
        });
      } else {
        const { init } = await import('pptx-preview');
        const width = Math.max(320, Math.min(host.clientWidth - 32, 1000));
        this.pptx = init(host, { width, mode: 'list' });
        await this.pptx.preview(buf);
      }
      if (buf !== this.officeBuf) return;
    } catch (e) {
      if (buf !== this.officeBuf) return;
      // Rendu impossible : repli sur l'aperçu hexadécimal
      this.officeError.set(errMsg(e, 'Le fichier est illisible ou corrompu.'));
      this.officeKind.set(null);
    } finally {
      this.officeBusy.set(false);
    }
  }

  private disposeOffice() {
    try {
      this.pptx?.destroy();
    } catch {
      /* ignoré */
    }
    this.pptx = null;
    if (this.officeEl) this.officeEl.innerHTML = '';
  }

  pickReplacement(file: File | null) {
    this.replacement.set(file);
  }

  // ─── Tableurs (xlsx, xlsm, xls, ods) ──────────────────────────

  private async loadSheet(f: ArchiveFileDto, url: string) {
    const res = await fetch(url);
    if (!res.ok) throw new Error(`Lecture impossible (HTTP ${res.status}).`);
    const buf = await res.arrayBuffer();
    this.xlsx = await import('xlsx');
    if (f !== this.file) return;
    if (buf.byteLength === 0) {
      this.wb = this.xlsx.utils.book_new();
      this.xlsx.utils.book_append_sheet(
        this.wb,
        this.xlsx.utils.aoa_to_sheet([['']]),
        'Feuille1',
      );
    } else {
      this.wb = this.xlsx.read(buf, { type: 'array' });
    }
    this.sheetNames.set(this.wb.SheetNames);
    this.showSheet(0);
  }

  /** Dernière ligne / colonne réellement remplie (ignore les plages « formatées » énormes). */
  private usedExtent(ws: any): { r: number; c: number } {
    let r = 0,
      c = 0;
    for (const k of Object.keys(ws)) {
      if (k.charCodeAt(0) === 33) continue; // propriétés "!ref", "!cols"…
      const cell = ws[k];
      if (!cell || cell.v === undefined || cell.v === null || cell.v === '')
        continue;
      const a = this.xlsx.utils.decode_cell(k);
      if (a.r > r) r = a.r;
      if (a.c > c) c = a.c;
    }
    return { r, c };
  }

  private showSheet(i: number) {
    const ws = this.wb.Sheets[this.sheetNames()[i]];
    const ext = this.usedExtent(ws);
    // Toujours à partir de A1 : les repères de lignes / colonnes correspondent à Excel.
    const range = { s: { r: 0, c: 0 }, e: { r: ext.r, c: ext.c } };
    const raw = this.xlsx.utils.sheet_to_json(ws, {
      header: 1,
      raw: false,
      defval: '',
      blankrows: true,
      range,
    }) as unknown[][];
    const width = ext.c + 1;
    const rows = (raw.length ? raw : [[]]).map((r) =>
      Array.from({ length: width }, (_, c) => String(r[c] ?? '')),
    );
    this.baseRows = rows.map((r) => [...r]);
    // Largeurs de colonnes d'origine
    const cols: any[] = ws['!cols'] ?? [];
    this.colWidths.set(
      Array.from({ length: width }, (_, c) => {
        const d = cols[c];
        const px = d?.hidden
          ? 0
          : (d?.wpx ?? (d?.wch ? d.wch * 7 + 5 : d?.width ? d.width * 7 : 96));
        return Math.min(420, Math.max(56, Math.round(px || 96)));
      }),
    );
    this.csv.set({ rows, delimiter: ',' });
  }

  selectSheet(i: number) {
    this.flushSheet();
    this.activeSheet.set(i);
    this.showSheet(i);
  }

  private parseNum(v: string, lenient: boolean): number | null {
    const t = lenient ? v.replace(/\s/g, '').replace(',', '.') : v;
    const ok = lenient
      ? /^-?\d+(\.\d+)?$/.test(t)
      : /^-?(0|[1-9]\d*)(\.\d+)?$/.test(t);
    return ok ? Number(t) : null;
  }

  /** Réinjecte la grille éditée dans le classeur. Les cellules non modifiées gardent leur type, format et formule. */
  private flushSheet() {
    const name = this.sheetNames()[this.activeSheet()];
    const m = this.csv();
    if (!this.wb || !m || !this.edited.has(name)) return;
    const U = this.xlsx.utils;

    if (this.structural.has(name)) {
      // Lignes / colonnes ajoutées ou supprimées : on reconstruit la feuille.
      const aoa = m.rows.map((r) => r.map((v) => this.parseNum(v, false) ?? v));
      this.wb.Sheets[name] = U.aoa_to_sheet(aoa);
      return;
    }

    const ws = this.wb.Sheets[name];
    let maxR = -1,
      maxC = -1,
      minR = Infinity,
      minC = Infinity;
    m.rows.forEach((row, r) =>
      row.forEach((v, c) => {
        if (v === (this.baseRows[r]?.[c] ?? '')) return;
        const addr = U.encode_cell({ r, c });
        const old = ws[addr];
        if (v === '') {
          delete ws[addr];
        } else {
          const n = this.parseNum(v, old?.t === 'n');
          ws[addr] =
            n !== null
              ? { t: 'n', v: n, w: v, ...(old?.z ? { z: old.z } : {}) }
              : { t: 's', v };
        }
        maxR = Math.max(maxR, r);
        maxC = Math.max(maxC, c);
        minR = Math.min(minR, r);
        minC = Math.min(minC, c);
      }),
    );
    if (maxR >= 0) {
      const cur = ws['!ref']
        ? U.decode_range(ws['!ref'])
        : { s: { r: 0, c: 0 }, e: { r: 0, c: 0 } };
      ws['!ref'] = U.encode_range({
        s: { r: Math.min(cur.s.r, minR), c: Math.min(cur.s.c, minC) },
        e: { r: Math.max(cur.e.r, maxR), c: Math.max(cur.e.c, maxC) },
      });
    }
    this.baseRows = m.rows.map((r) => [...r]);
  }

  private touchSheet(structural = false) {
    if (this.info().editor !== 'sheet') return;
    const name = this.sheetNames()[this.activeSheet()];
    this.edited.add(name);
    if (structural) this.structural.add(name);
  }

  private buildWorkbook(): Blob {
    this.flushSheet();
    const types: Record<string, string> = {
      xlsx: 'xlsx',
      xlsm: 'xlsm',
      xls: 'biff8',
      ods: 'ods',
    };
    const out = this.xlsx.write(this.wb, {
      bookType: types[this.info().ext] ?? 'xlsx',
      type: 'array',
    });
    return new Blob([out], {
      type: this.file.mime || 'application/octet-stream',
    });
  }

  // ─── Navigation / fermeture ───────────────────────────────────

  private confirmDiscard(): boolean {
    return (
      !this.dirty() ||
      confirm('Abandonner les modifications non enregistrées ?')
    );
  }

  close() {
    if (this.closing() || !this.confirmDiscard()) return;
    const reduce =
      typeof matchMedia === 'function' &&
      matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (reduce) {
      this.closed.emit();
      return;
    }
    this.closing.set(true); // laisse l'animation de sortie se jouer avant le retrait du composant
    setTimeout(() => this.closed.emit(), CLOSE_MS);
  }

  // ─── Redimensionnement et clic en dehors ──────────────────────

  private clampW(w: number): number {
    return Math.round(
      Math.min(Math.max(w, MIN_W), Math.max(MIN_W, window.innerWidth - 40)),
    );
  }

  private storeWidth() {
    try {
      const w = this.width();
      if (w === null) localStorage.removeItem(WIDTH_KEY);
      else localStorage.setItem(WIDTH_KEY, String(w));
    } catch {
      /* stockage indisponible */
    }
  }

  startResize(e: PointerEvent) {
    if (e.button !== 0) return;
    e.preventDefault();
    const handle = e.currentTarget as HTMLElement;
    this.resizeFrom = {
      x: e.clientX,
      w: handle.parentElement!.getBoundingClientRect().width,
    };
    handle.setPointerCapture(e.pointerId);
    this.resizing.set(true);
  }

  onResizeMove(e: PointerEvent) {
    if (!this.resizing()) return;
    this.width.set(
      this.clampW(this.resizeFrom.w + (this.resizeFrom.x - e.clientX)),
    );
  }

  endResize() {
    if (!this.resizing()) return;
    this.resizing.set(false);
    this.justResized = true; // évite qu'un relâchement sur le voile soit pris pour un clic en dehors
    setTimeout(() => (this.justResized = false));
    this.storeWidth();
  }

  resetWidth() {
    this.width.set(null);
    this.storeWidth();
  }

  onResizeKey(e: KeyboardEvent) {
    const dir = e.key === 'ArrowLeft' ? 1 : e.key === 'ArrowRight' ? -1 : 0;
    if (!dir) return;
    e.preventDefault();
    e.stopPropagation(); // ← → ne doivent pas changer de fichier ici
    const cur = (
      e.currentTarget as HTMLElement
    ).parentElement!.getBoundingClientRect().width;
    this.width.set(this.clampW(cur + dir * (e.shiftKey ? 96 : 24)));
    this.storeWidth();
  }

  onBackdropDown(e: PointerEvent) {
    this.downOnBackdrop = e.target === e.currentTarget;
  }

  /** Ferme uniquement si le clic a commencé ET fini sur le voile (pas lors d'une sélection de texte qui déborde). */
  onBackdropClick(e: MouseEvent) {
    const outside =
      this.downOnBackdrop && e.target === e.currentTarget && !this.justResized;
    this.downOnBackdrop = false;
    if (outside) this.close();
  }

  go(delta: number) {
    const n = this.siblings.length;
    if (n < 2 || this.closing() || !this.confirmDiscard()) return;
    const i = this.siblings.findIndex((s) => s.id === this.file.id);
    this.navigate.emit(this.siblings[(i + delta + n) % n]);
  }

  @HostListener('document:keydown', ['$event'])
  onKey(e: KeyboardEvent) {
    if (
      (e.ctrlKey || e.metaKey) &&
      e.key.toLowerCase() === 's' &&
      this.editing()
    ) {
      e.preventDefault();
      void this.save();
      return;
    }
    if (e.key === 'Escape') {
      this.close();
      return;
    }
    const t = e.target as HTMLElement | null;
    const typing = !!t && /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName);
    if (
      !this.editing() &&
      !typing &&
      (e.key === 'ArrowLeft' || e.key === 'ArrowRight')
    )
      this.go(e.key === 'ArrowLeft' ? -1 : 1);
  }

  async download() {
    try {
      const { url } = await this.api.getFileUrl(this.file.id, 'attachment');
      const a = document.createElement('a');
      a.href = url;
      a.download = this.file.name;
      a.rel = 'noopener';
      a.click();
    } catch (e) {
      this.failed.emit(
        errMsg(e, 'Impossible de récupérer le lien de téléchargement.'),
      );
    }
  }

  // ─── Édition : texte ──────────────────────────────────────────

  onInput(e: Event) {
    this.text.set((e.target as HTMLTextAreaElement).value);
  }

  onScroll(e: Event) {
    const el = e.target as HTMLElement;
    const g = el.previousElementSibling as HTMLElement | null;
    if (g) g.scrollTop = el.scrollTop;
  }

  onTab(e: KeyboardEvent) {
    if (e.key !== 'Tab' || !this.editing() || e.shiftKey) return;
    e.preventDefault();
    const ta = e.target as HTMLTextAreaElement;
    ta.setRangeText('  ', ta.selectionStart, ta.selectionEnd, 'end');
    this.text.set(ta.value);
  }

  updatePos(e: Event) {
    const ta = e.target as HTMLTextAreaElement;
    const before = ta.value.slice(0, ta.selectionStart);
    this.pos.set({
      ln: before.split('\n').length,
      col: before.length - before.lastIndexOf('\n'),
    });
  }

  formatJson(indent: number) {
    try {
      this.text.set(
        JSON.stringify(JSON.parse(this.text()), null, indent || undefined) +
          '\n',
      );
    } catch {
      this.failed.emit('JSON invalide : impossible de formater.');
    }
  }

  async copy() {
    try {
      await navigator.clipboard.writeText(this.text());
      this.copied.set(true);
      setTimeout(() => this.copied.set(false), 1500);
    } catch {
      /* presse-papiers indisponible */
    }
  }

  // ─── Édition : CSV / tableur ──────────────────────────────────

  setCell(r: number, c: number, v: string) {
    const m = this.csv();
    if (!m) return;
    m.rows[r][c] = v;
    this.csvDirty.set(true);
    this.touchSheet();
  }

  private mutateCsv(fn: (rows: string[][]) => string[][]) {
    const m = this.csv();
    if (!m) return;
    this.csv.set({ ...m, rows: fn(m.rows) });
    this.csvDirty.set(true);
    this.touchSheet(true);
  }

  addRow() {
    this.mutateCsv((rows) => [...rows, rows[0].map(() => '')]);
  }
  addCol() {
    this.mutateCsv((rows) => rows.map((r) => [...r, '']));
  }
  delRow(i: number) {
    this.mutateCsv((rows) =>
      rows.length > 1 ? rows.filter((_, k) => k !== i) : rows,
    );
  }
  delCol(i: number) {
    if ((this.csv()?.rows[0].length ?? 0) > 1)
      this.colWidths.update((w) => w.filter((_, k) => k !== i));
    this.mutateCsv((rows) =>
      rows[0].length > 1 ? rows.map((r) => r.filter((_, k) => k !== i)) : rows,
    );
  }

  setDelimiter(d: string) {
    const m = this.csv();
    if (!m) return;
    this.csv.set({ ...m, delimiter: d });
    this.csvDirty.set(true);
  }

  // ─── Édition : image ──────────────────────────────────────────

  zoomBy(d: number) {
    this.zoom.set(Math.min(4, Math.max(0.25, this.zoom() + d)));
  }
  rotate(d: number) {
    this.rot.set((((this.rot() + d) % 360) + 360) % 360);
  }

  resetImg() {
    this.rot.set(0);
    this.flipH.set(false);
    this.flipV.set(false);
    this.bright.set(100);
    this.contrast.set(100);
    this.gray.set(false);
  }

  private async renderImage(): Promise<Blob> {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const i = new Image();
      i.crossOrigin = 'anonymous';
      i.onload = () => resolve(i);
      i.onerror = () =>
        reject(
          new Error(
            'Image inaccessible : vérifiez la configuration CORS du stockage.',
          ),
        );
      i.src = this.url()!;
    });
    const odd = this.rot() % 180 !== 0;
    const canvas = document.createElement('canvas');
    canvas.width = odd ? img.naturalHeight : img.naturalWidth;
    canvas.height = odd ? img.naturalWidth : img.naturalHeight;
    const ctx = canvas.getContext('2d')!;
    ctx.filter = this.cssFilter();
    ctx.translate(canvas.width / 2, canvas.height / 2);
    ctx.rotate((this.rot() * Math.PI) / 180);
    ctx.scale(this.flipH() ? -1 : 1, this.flipV() ? -1 : 1);
    ctx.drawImage(img, -img.naturalWidth / 2, -img.naturalHeight / 2);
    const ext = this.info().ext;
    const type = ['image/jpeg', 'image/webp'].includes(this.file.mime)
      ? this.file.mime
      : ext === 'webp'
        ? 'image/webp'
        : ext === 'jpg' || ext === 'jpeg'
          ? 'image/jpeg'
          : 'image/png';
    return new Promise((resolve, reject) =>
      canvas.toBlob(
        (b) =>
          b ? resolve(b) : reject(new Error("Export de l'image impossible.")),
        type,
        0.92,
      ),
    );
  }

  // ─── Enregistrement ───────────────────────────────────────────

  cancelEdit() {
    if (!this.confirmDiscard()) return;
    this.text.set(this.original());
    if (this.info().kind === 'csv') this.csv.set(parseCsv(this.original()));
    this.csvDirty.set(false);
    this.replacement.set(null);
    this.resetImg();
    this.editing.set(false);
    if (this.info().editor === 'sheet') void this.load(); // recharge le classeur d'origine
  }

  async save() {
    if (!this.dirty() || this.saving()) return;
    const info = this.info();
    if (info.kind === 'json' && this.jsonError()) {
      this.failed.emit(`JSON invalide : ${this.jsonError()}`);
      return;
    }
    this.saving.set(true);
    try {
      let blob: Blob;
      if (info.editor === 'binary') {
        blob = this.replacement()!;
      } else if (info.editor === 'sheet') {
        blob = this.buildWorkbook();
      } else if (info.editor === 'image') {
        blob = await this.renderImage();
      } else {
        const content =
          info.kind === 'csv'
            ? toCsv(this.csv()!.rows, this.csv()!.delimiter)
            : this.text();
        blob = new Blob([content], {
          type: textMime(info.kind, this.file.mime),
        });
      }
      await this.api.saveContent(this.file.id, blob);
      this.saved.emit();
      await this.load();
    } catch (e) {
      this.failed.emit(
        errMsg(e, "Impossible d'enregistrer les modifications."),
      );
    } finally {
      this.saving.set(false);
    }
  }
}
