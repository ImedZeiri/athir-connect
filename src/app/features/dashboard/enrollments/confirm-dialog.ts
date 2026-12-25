import { AfterViewInit, Component, ElementRef, Injectable, OnDestroy, ViewChild, inject, signal } from '@angular/core';

export interface ConfirmOptions {
  title: string;
  message: string;
  /** Libellé du bouton principal. */
  confirmLabel?: string;
  /** 'danger' pour une action destructive (rouge), 'primary' sinon. */
  tone?: 'danger' | 'primary';
  /** Simple message : un seul bouton « Fermer ». */
  info?: boolean;
}

/** Remplace window.confirm / window.alert : `if (await this.dialog.ask({...})) …` */
@Injectable({ providedIn: 'root' })
export class ConfirmService {
  private readonly _pending = signal<(ConfirmOptions & { resolve: (ok: boolean) => void }) | null>(null);
  readonly pending = this._pending.asReadonly();
  private readonly queue: (ConfirmOptions & { resolve: (ok: boolean) => void })[] = [];

  ask(options: ConfirmOptions): Promise<boolean> {
    return new Promise(resolve => {
      this.queue.push({ ...options, resolve });
      if (!this._pending()) this._pending.set(this.queue.shift()!);
    });
  }

  answer(ok: boolean): void {
    const current = this._pending();
    this._pending.set(this.queue.shift() ?? null);
    current?.resolve(ok);
  }

  /** Ferme tout sans confirmer (changement de page). */
  clear(): void {
    this.queue.splice(0).forEach(q => q.resolve(false));
    this.answer(false);
  }
}

/** Même apparence que la modale d'Archive, placée au-dessus du dossier ouvert. */
@Component({
  selector: 'app-confirm-dialog',
  standalone: true,
  template: `
    <div class="backdrop" role="presentation" (click)="dialog.answer(false)" (keydown)="onKey($event)">
      <div #box class="dialog" role="alertdialog" aria-modal="true" aria-labelledby="cd-title" aria-describedby="cd-msg"
        tabindex="-1" (click)="$event.stopPropagation()">
        @if (dialog.pending(); as c) {
          <h3 id="cd-title">{{ c.title }}</h3>
          <p id="cd-msg">{{ c.message }}</p>
          <div class="actions">
            @if (c.info) {
              <button type="button" class="btn-ok" (click)="dialog.answer(true)">Fermer</button>
            } @else {
              <button type="button" class="btn-cancel" (click)="dialog.answer(false)">Annuler</button>
              <button type="button" [class]="c.tone === 'danger' ? 'btn-danger' : 'btn-ok'" (click)="dialog.answer(true)">
                {{ c.confirmLabel ?? 'Confirmer' }}
              </button>
            }
          </div>
        }
      </div>
    </div>
  `,
  styles: [`
    .backdrop { position: fixed; inset: 0; z-index: 1400; display: flex; align-items: center; justify-content: center; padding: 16px; background: rgb(11 20 38 / 45%); animation: fade .18s ease-out; }
    .dialog { width: min(360px, 100%); padding: 15px; border-radius: 12px; outline: 0; background: var(--a-surface, #fff); color: var(--ink, inherit); box-shadow: 0 30px 70px rgb(11 20 38 / 35%); animation: pop .24s cubic-bezier(.2,.8,.2,1); }
    h3 { margin: 0 0 5px; font-size: .84rem; }
    p { margin: 0 0 13px; font-size: .71rem; line-height: 1.5; color: var(--a-muted, #6b7280); white-space: pre-line; overflow-wrap: anywhere; user-select: text; }
    .actions { display: flex; flex-wrap: wrap; justify-content: flex-end; gap: 6px; }
    button { min-height: 28px; padding: 0 11px; border-radius: 7px; font: inherit; font-size: .66rem; font-weight: 650; cursor: pointer; transition: filter .16s, transform .12s; }
    button:hover { filter: brightness(.94); }
    button:active { transform: scale(.97); }
    .btn-cancel { border: 1px solid var(--a-border, #d1d5db); background: transparent; color: inherit; }
    .btn-ok { border: 1px solid var(--a-accent, #111e36); background: var(--a-accent, #111e36); color: #fff; }
    .btn-danger { border: 1px solid var(--a-danger, #dc2626); background: var(--a-danger, #dc2626); color: #fff; }
    button:focus-visible { outline: 2px solid var(--a-accent, #111e36); outline-offset: 2px; }
    @keyframes fade { from { opacity: 0; } }
    @keyframes pop { from { opacity: 0; transform: translateY(10px) scale(.96); } }
    @media (prefers-reduced-motion: reduce) { .backdrop, .dialog, button { animation: none; transition: none; } }
  `],
})
export class ConfirmDialogComponent implements AfterViewInit, OnDestroy {
  readonly dialog = inject(ConfirmService);
  @ViewChild('box') private box!: ElementRef<HTMLElement>;
  private readonly previous = document.activeElement as HTMLElement | null;

  ngAfterViewInit(): void {
    // le premier bouton est « Annuler » : Entrée ne confirme jamais par accident
    this.box.nativeElement.querySelector('button')?.focus();
  }

  ngOnDestroy(): void {
    this.previous?.focus?.();
  }

  /** Les touches ne remontent pas à la page : Échap ne ferme que cette fenêtre, Tab reste dedans. */
  onKey(e: KeyboardEvent): void {
    e.stopPropagation();
    if (e.key === 'Escape') {
      e.preventDefault();
      this.dialog.answer(false);
    } else if (e.key === 'Tab') {
      const buttons = Array.from(this.box.nativeElement.querySelectorAll('button'));
      const i = buttons.indexOf(document.activeElement as HTMLButtonElement);
      e.preventDefault();
      buttons[(i + (e.shiftKey ? -1 : 1) + buttons.length) % buttons.length]?.focus();
    }
  }
}