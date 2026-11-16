import {
  AfterViewInit,
  Component,
  ElementRef,
  EventEmitter,
  HostListener,
  OnDestroy,
  OnInit,
  Output,
  ViewChild,
  inject
} from '@angular/core';
import { DOCUMENT } from '@angular/common';
import { LoginPageComponent } from './login-page.component';

@Component({
  selector: 'app-login-modal',
  standalone: true,
  imports: [LoginPageComponent],
  template: `
    <div class="backdrop" (mousedown)="onBackdropDown($event)">
      <div
        #dialog
        class="dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="login-title"
      >
        <app-login-page [modal]="true" (dismissed)="closed.emit()" />
      </div>
    </div>
  `,
  styles: [`
    :host {
      position: fixed;
      inset: 0;
      z-index: 2000;
      display: block;
    }

    .backdrop {
      position: absolute;
      inset: 0;
      display: grid;
      place-items: center;
      padding: 16px;
      overflow-y: auto;
      background: rgb(15 30 61 / 62%);
      backdrop-filter: blur(4px);
      animation: fade-in .18s ease-out;
    }

    .dialog {
      animation: pop-in .14s cubic-bezier(.2, .8, .2, 1);
    }

    @keyframes fade-in { from { opacity: 0; } }
    @keyframes pop-in  { from { opacity: 0; transform: translateY(14px) scale(.98); } }

    @media (prefers-reduced-motion: reduce) {
      .backdrop, .dialog { animation: none; }
    }
  `]
})
export class LoginModalComponent implements OnInit, AfterViewInit, OnDestroy {
  private readonly doc = inject(DOCUMENT);

  @Output() closed = new EventEmitter<void>();
  @ViewChild('dialog', { static: true }) private dialog!: ElementRef<HTMLElement>;

  private previousOverflow = '';

  ngOnInit(): void {
    // Bloque le défilement de la page derrière la fenêtre
    this.previousOverflow = this.doc.body.style.overflow;
    this.doc.body.style.overflow = 'hidden';
  }

  ngAfterViewInit(): void {
    // Focus sur le champ e-mail à l'ouverture
    setTimeout(() => this.dialog.nativeElement.querySelector<HTMLInputElement>('#email')?.focus());
  }

  ngOnDestroy(): void {
    this.doc.body.style.overflow = this.previousOverflow;
  }

  /** Clic sur le fond sombre uniquement (pas lors d'une sélection de texte qui déborde). */
  onBackdropDown(event: MouseEvent): void {
    if (event.target === event.currentTarget) this.closed.emit();
  }

  @HostListener('document:keydown', ['$event'])
  onKeydown(event: KeyboardEvent): void {
    if (event.key === 'Escape') {
      event.preventDefault();
      this.closed.emit();
      return;
    }
    if (event.key !== 'Tab') return;

    // Piège du focus : Tab reste à l'intérieur de la fenêtre
    const items = Array.from(
      this.dialog.nativeElement.querySelectorAll<HTMLElement>(
        'a[href], button:not([disabled]), input:not([disabled]), [tabindex]:not([tabindex="-1"])'
      )
    );
    if (!items.length) return;

    const first = items[0];
    const last = items[items.length - 1];
    const active = this.doc.activeElement;
    const inside = active ? this.dialog.nativeElement.contains(active) : false;

    if (event.shiftKey && (!inside || active === first)) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && (!inside || active === last)) {
      event.preventDefault();
      first.focus();
    }
  }
}
