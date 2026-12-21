import { Component, Input, computed, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { StorageInfo, storageLevel, FileKind, detectKind, kindMeta } from '../../../core/services/archive.kinds';
import { ARCHIVE_STYLES, formatSize } from '../../../core/services/archive.utils';

const LEVEL_LABEL = {
  ok: 'Confortable',
  warn: 'À surveiller',
  critical: 'Presque plein',
  full: 'Plein',
} as const;
const CIRC = 2 * Math.PI * 26;

@Component({
  selector: 'app-archive-storage',
  standalone: true,
  imports: [RouterLink],
  template: `
    @if (data(); as s) {
      <section
        class="storage"
        [attr.data-level]="level()"
        aria-label="Espace de stockage"
      >
        <div class="ring" role="img" [attr.aria-label]="pct() + ' % utilisé'">
          <svg viewBox="0 0 64 64" aria-hidden="true">
            <circle class="track" cx="32" cy="32" r="26" />
            <circle
              class="value"
              cx="32"
              cy="32"
              r="26"
              [attr.stroke-dasharray]="circ"
              [attr.stroke-dashoffset]="offset()"
            />
          </svg>
          <span class="pct">{{ pct() }}<small>%</small></span>
        </div>

        <div class="meta">
          <h2 class="storage-title">Espace de stockage</h2>
          <div class="top">
            <strong>{{ size(s.used) }}</strong>
            <span class="of">utilisés sur {{ size(s.quota) }}</span>
            <span class="badge">{{ label() }}</span>
          </div>

          <div
            class="stack"
            role="img"
            aria-label="Répartition par type de fichier"
          >
            @for (seg of segments(); track seg.kind) {
              <span
                [style.width.%]="seg.pct"
                [style.background]="seg.color"
                [title]="seg.label + ' · ' + size(seg.bytes)"
              ></span>
            }
          </div>

          <ul class="legend">
            @for (seg of segments(); track seg.kind) {
              <li>
                <i [style.background]="seg.color"></i>{{ seg.label }}
                <b>{{ size(seg.bytes) }}</b>
              </li>
            }
            <li class="free">
              <i></i>Libre <b>{{ size(free()) }}</b>
            </li>
          </ul>

          @if (level() === 'full') {
            <p class="tip">
              Le quota est atteint : les nouveaux envois sont bloqués. Libérez
              de l'espace pour continuer.
            </p>
          } @else if (level() !== 'ok' && s.trashed > 0) {
            <p class="tip">
              La corbeille occupe {{ size(s.trashed) }}.
              <a routerLink="/archive/trash">Videz-la</a> pour libérer de
              l'espace.
            </p>
          } @else if (level() !== 'ok') {
            <p class="tip">
              Pensez à supprimer les fichiers volumineux ou obsolètes.
            </p>
          }
        </div>
      </section>
    } @else {
      <div class="storage sk" aria-hidden="true"></div>
    }
  `,
  styles: [
    ARCHIVE_STYLES,
    `
      :host {
        display: block;
        margin-bottom: var(--storage-gap, 1rem);
      }
      .storage {
        --lv: var(--a-accent);
        display: flex;
        gap: 16px;
        align-items: center;
        padding: 14px 18px;
        border: 1px solid var(--a-border, var(--color-border, #d1d5db));
        border-radius: calc(var(--a-radius, 10px) + 4px);
        background: var(--a-surface, var(--color-surface, #fff));
        box-shadow: var(--a-elev);
      }
      .storage[data-level='warn'] {
        --lv: #f59e0b;
      }
      .storage[data-level='critical'] {
        --lv: #f97316;
      }
      .storage[data-level='full'] {
        --lv: #ef4444;
        border-color: color-mix(
          in srgb,
          #ef4444 45%,
          var(--a-border, var(--color-border, #d1d5db))
        );
      }
      .storage.sk {
        height: 7.5rem;
        background: linear-gradient(
          90deg,
          rgba(127, 127, 127, 0.08),
          rgba(127, 127, 127, 0.16),
          rgba(127, 127, 127, 0.08)
        );
        background-size: 200% 100%;
        animation: sh 1.4s linear infinite;
      }
      @keyframes sh {
        from {
          background-position: 200% 0;
        }
        to {
          background-position: -200% 0;
        }
      }

      .ring {
        position: relative;
        flex: none;
        width: 3.9rem;
        height: 3.9rem;
      }
      .ring svg {
        width: 100%;
        height: 100%;
        transform: rotate(-90deg);
      }
      .ring circle {
        fill: none;
        stroke-width: 6;
      }
      .ring .track {
        stroke: var(--a-border, var(--color-border, #d1d5db));
      }
      .ring .value {
        stroke: var(--lv);
        stroke-linecap: round;
        transition:
          stroke-dashoffset 0.8s cubic-bezier(0.2, 0.7, 0.2, 1),
          stroke 0.3s;
      }
      .pct {
        position: absolute;
        inset: 0;
        display: flex;
        align-items: center;
        justify-content: center;
        font-size: 0.95rem;
        font-weight: 700;
        font-variant-numeric: tabular-nums;
      }
      .pct small {
        font-size: 0.6rem;
        font-weight: 600;
        margin-left: 1px;
        color: var(--a-muted, var(--color-muted, #6b7280));
      }

      .meta {
        flex: 1;
        min-width: 0;
        display: flex;
        flex-direction: column;
        gap: 0.4rem;
      }
      .storage-title {
        font-size: 0.8125rem;
        font-weight: 600;
        color: var(--a-muted);
        margin: 0;
      }
      .top {
        display: flex;
        align-items: baseline;
        gap: 0.5rem;
        flex-wrap: wrap;
      }
      .top strong {
        font-size: 1.05rem;
        font-variant-numeric: tabular-nums;
      }
      .of {
        font-size: 0.85rem;
        color: var(--a-muted, var(--color-muted, #6b7280));
      }
      .badge {
        margin-left: auto;
        font-size: 0.75rem;
        font-weight: 650;
        padding: 0.15rem 0.6rem;
        border-radius: 999px;
        color: var(--lv);
        background: color-mix(in srgb, var(--lv) 14%, transparent);
        box-shadow: inset 0 0 0 1px
          color-mix(in srgb, var(--lv) 30%, transparent);
      }

      .stack {
        display: flex;
        height: 8px;
        border-radius: 999px;
        overflow: hidden;
        background: var(--a-hover, #f3f4f6);
        box-shadow: inset 0 0 0 1px
          var(--a-border, var(--color-border, #d1d5db));
      }
      .stack span {
        display: block;
        height: 100%;
        min-width: 3px;
        transition: width 0.6s cubic-bezier(0.2, 0.7, 0.2, 1);
      }
      .stack span + span {
        box-shadow: -1px 0 0 var(--a-surface, var(--color-surface, #fff));
      }

      .legend {
        list-style: none;
        margin: 0;
        padding: 0;
        display: flex;
        flex-wrap: wrap;
        gap: 0.15rem 0.85rem;
        font-size: 0.78rem;
        color: var(--a-muted, var(--color-muted, #6b7280));
      }
      .legend li {
        display: inline-flex;
        align-items: center;
        gap: 0.35rem;
      }
      .legend i {
        width: 0.55rem;
        height: 0.55rem;
        border-radius: 3px;
      }
      .legend .free i {
        background: var(--a-hover, #f3f4f6);
        box-shadow: inset 0 0 0 1px
          var(--a-border, var(--color-border, #d1d5db));
      }
      .legend b {
        color: inherit;
        font-weight: 600;
        font-variant-numeric: tabular-nums;
      }

      .tip {
        margin: 0;
        font-size: 0.8rem;
        color: var(--a-muted, var(--color-muted, #6b7280));
      }
      .tip a {
        color: var(--a-accent, var(--color-accent, #2563eb));
        font-weight: 600;
      }

      @media (max-width: 560px) {
        .storage {
          flex-direction: column;
          align-items: stretch;
        }
        .ring {
          align-self: flex-start;
        }
        .badge {
          margin-left: 0;
        }
      }
      @media (prefers-reduced-motion: reduce) {
        .ring .value,
        .stack span,
        .storage.sk {
          transition: none;
          animation: none;
        }
      }
    `,
  ],
})
export class ArchiveStorageComponent {
  private readonly _info = signal<StorageInfo | null>(null);

  @Input() set info(v: StorageInfo | null) {
    this._info.set(v);
  }

  readonly data = this._info.asReadonly();
  readonly size = formatSize;
  readonly circ = CIRC;

  readonly level = computed(() =>
    this._info() ? storageLevel(this._info()!) : 'ok',
  );
  readonly label = computed(() => LEVEL_LABEL[this.level()]);
  readonly free = computed(() => {
    const s = this._info();
    return s ? Math.max(0, s.quota - s.used) : 0;
  });
  readonly pct = computed(() => {
    const s = this._info();
    return s && s.quota
      ? Math.min(100, Math.round((s.used / s.quota) * 100))
      : 0;
  });
  readonly offset = computed(() => CIRC * (1 - this.pct() / 100));

  /** Segments par type (part du quota total), les plus gros d'abord, regroupés au-delà de 5. */
  readonly segments = computed(() => {
    const s = this._info();
    if (!s || !s.quota) return [];
    const byKind = new Map<FileKind, number>();
    for (const [mime, bytes] of Object.entries(s.byMime ?? {})) {
      const k = detectKind('', mime).kind;
      byKind.set(k, (byKind.get(k) ?? 0) + bytes);
    }
    const all = [...byKind.entries()].sort((a, b) => b[1] - a[1]);
    const top = all.slice(0, 5);
    const rest = all.slice(5).reduce((n, [, b]) => n + b, 0);
    if (rest)
      top.push(['other', (top.find(([k]) => k === 'other')?.[1] ?? 0) + rest]);
    const merged = new Map(top);
    return [...merged.entries()].map(([kind, bytes]) => ({
      kind,
      bytes,
      label: kindMeta(kind).label,
      color: kindMeta(kind).color,
      pct: Math.min(100, (bytes / s.quota) * 100),
    }));
  });
}
