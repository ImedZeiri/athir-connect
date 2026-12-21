import { AfterViewInit, Component, ElementRef, EventEmitter, HostListener, Input, Output, ViewChild } from '@angular/core';

/** Modale de confirmation (remplace window.confirm). */
@Component({
  selector: 'app-archive-confirm',
  standalone: true,
  template: `
    <div class="backdrop" role="presentation" (click)="cancelled.emit()">
      <div
        class="dialog"
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="cf-title"
        aria-describedby="cf-msg"
        (click)="$event.stopPropagation()"
      >
        <h3 id="cf-title">{{ title }}</h3>
        <p id="cf-msg">{{ message }}</p>
        <div class="actions">
          <button #cancelBtn type="button" class="btn-cancel" (click)="cancelled.emit()">Annuler</button>
          <button type="button" class="btn-danger" (click)="confirmed.emit()">{{ confirmLabel }}</button>
        </div>
      </div>
    </div>
  `,
  styles: [
    `
      .backdrop {
        position: fixed;
        inset: 0;
        z-index: 100;
        display: flex;
        align-items: center;
        justify-content: center;
        padding: 16px;
        background: rgba(15, 23, 42, 0.45);
      }
      .dialog {
        width: min(420px, 100%);
        padding: 20px;
        border-radius: 14px;
        background: var(--a-surface, #fff);
        color: inherit;
        box-shadow: 0 20px 50px rgba(0, 0, 0, 0.3);
      }
      h3 { margin: 0 0 8px; font-size: 1.05rem; }
      p { margin: 0 0 18px; font-size: 0.88rem; line-height: 1.45; color: var(--a-muted, #6b7280); }
      .actions { display: flex; justify-content: flex-end; gap: 8px; }
      button {
        height: 34px;
        padding: 0 14px;
        border-radius: 8px;
        font: inherit;
        font-size: 0.85rem;
        font-weight: 600;
        cursor: pointer;
      }
      .btn-cancel { border: 1px solid var(--a-border, #d1d5db); background: transparent; color: inherit; }
      .btn-danger { border: 1px solid var(--a-danger, #dc2626); background: var(--a-danger, #dc2626); color: #fff; }
      button:focus-visible { outline: 2px solid var(--a-accent, #2563eb); outline-offset: 2px; }
    `,
  ],
})
export class ArchiveConfirmComponent implements AfterViewInit {
  @Input() title = 'Confirmer';
  @Input() message = '';
  @Input() confirmLabel = 'Supprimer';
  @Output() confirmed = new EventEmitter<void>();
  @Output() cancelled = new EventEmitter<void>();
  @ViewChild('cancelBtn') private cancelBtn?: ElementRef<HTMLButtonElement>;

  ngAfterViewInit() {
    this.cancelBtn?.nativeElement.focus();
  }

  @HostListener('document:keydown.escape')
  onEsc() {
    this.cancelled.emit();
  }
}
