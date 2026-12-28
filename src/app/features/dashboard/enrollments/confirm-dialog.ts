import { AfterViewInit, Component, ElementRef, Injectable, OnDestroy, ViewChild, inject, signal } from '@angular/core';

export interface ConfirmOptions {
  title: string;
  message: string;
  confirmLabel?: string;
  /** Quand fourni : affichage en cartes de choix. ask() retourne null si fermé sans choix. */
  cancelLabel?: string;
  /** Descriptions sous les libellés des cartes. */
  confirmDesc?: string;
  cancelDesc?: string;
  tone?: 'danger' | 'primary';
  info?: boolean;
}

@Injectable({ providedIn: 'root' })
export class ConfirmService {
  private readonly _pending = signal<(ConfirmOptions & { resolve: (ok: boolean | null) => void }) | null>(null);
  readonly pending = this._pending.asReadonly();
  private readonly queue: (ConfirmOptions & { resolve: (ok: boolean | null) => void })[] = [];

  ask(options: ConfirmOptions): Promise<boolean | null> {
    return new Promise(resolve => {
      this.queue.push({ ...options, resolve });
      if (!this._pending()) this._pending.set(this.queue.shift()!);
    });
  }

  answer(ok: boolean | null): void {
    const current = this._pending();
    this._pending.set(this.queue.shift() ?? null);
    current?.resolve(ok);
  }

  clear(): void {
    this.queue.splice(0).forEach(q => q.resolve(null));
    this.answer(null);
  }
}

@Component({
  selector: 'app-confirm-dialog',
  standalone: true,
  template: `
    <div class="backdrop" role="presentation" (click)="dialog.answer(null)" (keydown)="onKey($event)">
      <div #box class="dialog" role="alertdialog" aria-modal="true" aria-labelledby="cd-title" aria-describedby="cd-msg"
        tabindex="-1" (click)="$event.stopPropagation()">
        @if (dialog.pending(); as c) {
          <div class="dialog-header" [class.danger]="c.tone === 'danger'">
            <span class="dialog-icon" aria-hidden="true">{{ c.tone === 'danger' ? '⚠' : 'ℹ' }}</span>
            <h3 id="cd-title">{{ c.title }}</h3>
          </div>
          <p id="cd-msg">{{ c.message }}</p>

          @if (c.info) {
            <div class="actions">
              <button type="button" class="btn-ok" (click)="dialog.answer(true)">Fermer</button>
            </div>
          } @else if (c.cancelLabel) {
            <div class="choice-cards">
              <button type="button" class="choice-card choice-safe" (click)="dialog.answer(false)">
                <span class="choice-icon" aria-hidden="true">✕</span>
                <span class="choice-body">
                  <strong>{{ c.cancelLabel }}</strong>
                  @if (c.cancelDesc) { <small>{{ c.cancelDesc }}</small> }
                </span>
              </button>
              <button type="button" class="choice-card choice-refund" (click)="dialog.answer(true)">
                <span class="choice-icon" aria-hidden="true">↩</span>
                <span class="choice-body">
                  <strong>{{ c.confirmLabel ?? 'Confirmer' }}</strong>
                  @if (c.confirmDesc) { <small>{{ c.confirmDesc }}</small> }
                </span>
              </button>
            </div>
            <div class="actions actions-close">
              <button type="button" class="btn-cancel" (click)="dialog.answer(null)">Fermer sans annuler</button>
            </div>
          } @else {
            <div class="actions">
              <button type="button" class="btn-cancel" (click)="dialog.answer(false)">Annuler</button>
              <button type="button" [class]="c.tone === 'danger' ? 'btn-danger' : 'btn-ok'" (click)="dialog.answer(true)">
                {{ c.confirmLabel ?? 'Confirmer' }}
              </button>
            </div>
          }
        }
      </div>
    </div>
  `,
  styles: [`
    .backdrop {
      position: fixed; inset: 0; z-index: 1400;
      display: flex; align-items: center; justify-content: center; padding: 16px;
      background: rgb(11 20 38 / 50%);
      animation: fade .18s ease-out;
    }
    .dialog {
      width: min(400px, 100%); padding: 0; border-radius: 14px; outline: 0;
      background: var(--a-surface, #fff); color: var(--ink, inherit);
      box-shadow: 0 30px 70px rgb(11 20 38 / 35%);
      animation: pop .24s cubic-bezier(.2,.8,.2,1);
      overflow: hidden;
    }

    /* ── Header ── */
    .dialog-header {
      display: flex; align-items: center; gap: 10px;
      padding: 14px 16px 10px;
      border-bottom: 1px solid var(--a-border, #e5e7eb);
    }
    .dialog-header.danger { background: color-mix(in srgb, #dc2626 6%, var(--a-surface, #fff)); }
    .dialog-icon {
      display: grid; place-items: center;
      flex: none; width: 30px; height: 30px;
      border-radius: 50%;
      background: color-mix(in srgb, #dc2626 12%, transparent);
      color: #dc2626; font-size: .9rem;
    }
    .dialog-header:not(.danger) .dialog-icon {
      background: color-mix(in srgb, var(--a-accent, #111e36) 10%, transparent);
      color: var(--a-accent, #111e36);
    }
    h3 { margin: 0; font-size: .84rem; font-weight: 700; }

    /* ── Message ── */
    p {
      margin: 0; padding: 12px 16px;
      font-size: .71rem; line-height: 1.55;
      color: var(--a-muted, #6b7280);
      white-space: pre-line; overflow-wrap: anywhere; user-select: text;
    }

    /* ── Cartes de choix ── */
    .choice-cards {
      display: flex; flex-direction: column; gap: 8px;
      padding: 4px 16px 12px;
    }
    .choice-card {
      display: flex; align-items: center; gap: 12px;
      width: 100%; padding: 11px 13px;
      border-radius: 10px; border: 1.5px solid var(--a-border, #e5e7eb);
      background: var(--a-surface, #fff); color: inherit;
      font: inherit; text-align: left; cursor: pointer;
      transition: border-color .16s, background .16s, box-shadow .16s, transform .12s;
    }
    .choice-card:hover { transform: translateY(-1px); box-shadow: 0 4px 14px rgb(17 30 54 / 10%); }
    .choice-card:active { transform: scale(.98); }
    .choice-icon {
      display: grid; place-items: center;
      flex: none; width: 32px; height: 32px;
      border-radius: 50%; font-size: .85rem;
    }
    .choice-body { display: flex; flex-direction: column; gap: 2px; }
    .choice-body strong { font-size: .72rem; font-weight: 700; }
    .choice-body small { font-size: .62rem; color: var(--a-muted, #6b7280); line-height: 1.4; }

    .choice-safe {
      border-color: color-mix(in srgb, #dc2626 35%, var(--a-border, #e5e7eb));
    }
    .choice-safe:hover { border-color: #dc2626; background: color-mix(in srgb, #dc2626 5%, var(--a-surface, #fff)); }
    .choice-safe .choice-icon { background: color-mix(in srgb, #dc2626 10%, transparent); color: #dc2626; }

    .choice-refund {
      border-color: color-mix(in srgb, #2563eb 35%, var(--a-border, #e5e7eb));
    }
    .choice-refund:hover { border-color: #2563eb; background: color-mix(in srgb, #2563eb 5%, var(--a-surface, #fff)); }
    .choice-refund .choice-icon { background: color-mix(in srgb, #2563eb 10%, transparent); color: #2563eb; }

    /* ── Actions ── */
    .actions {
      display: flex; flex-wrap: wrap; justify-content: flex-end; gap: 6px;
      padding: 10px 16px 14px;
      border-top: 1px solid var(--a-border, #e5e7eb);
    }
    .actions-close { padding-top: 8px; border-top: 1px solid var(--a-border, #e5e7eb); }
    button {
      min-height: 28px; padding: 0 13px; border-radius: 7px;
      font: inherit; font-size: .66rem; font-weight: 650;
      cursor: pointer; transition: filter .16s, transform .12s;
    }
    button:hover { filter: brightness(.94); }
    button:active { transform: scale(.97); }
    .btn-cancel { border: 1px solid var(--a-border, #d1d5db); background: transparent; color: inherit; }
    .btn-ok { border: 1px solid var(--a-accent, #111e36); background: var(--a-accent, #111e36); color: #fff; }
    .btn-danger { border: 1px solid #dc2626; background: #dc2626; color: #fff; }
    button:focus-visible { outline: 2px solid var(--a-accent, #111e36); outline-offset: 2px; }

    @keyframes fade { from { opacity: 0; } }
    @keyframes pop { from { opacity: 0; transform: translateY(12px) scale(.96); } }
    @media (prefers-reduced-motion: reduce) { .backdrop, .dialog, button, .choice-card { animation: none; transition: none; } }
  `],
})
export class ConfirmDialogComponent implements AfterViewInit, OnDestroy {
  readonly dialog = inject(ConfirmService);
  @ViewChild('box') private box!: ElementRef<HTMLElement>;
  private readonly previous = document.activeElement as HTMLElement | null;

  ngAfterViewInit(): void {
    this.box.nativeElement.querySelector('button')?.focus();
  }

  ngOnDestroy(): void {
    this.previous?.focus?.();
  }

  onKey(e: KeyboardEvent): void {
    e.stopPropagation();
    if (e.key === 'Escape') {
      e.preventDefault();
      this.dialog.answer(null);
    } else if (e.key === 'Tab') {
      const buttons = Array.from(this.box.nativeElement.querySelectorAll('button'));
      const i = buttons.indexOf(document.activeElement as HTMLButtonElement);
      e.preventDefault();
      buttons[(i + (e.shiftKey ? -1 : 1) + buttons.length) % buttons.length]?.focus();
    }
  }
}
