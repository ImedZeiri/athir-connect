import {
  ApplicationRef,
  ComponentRef,
  EnvironmentInjector,
  Injectable,
  createComponent,
  inject
} from '@angular/core';
import { DOCUMENT } from '@angular/common';
import { LoginModalComponent } from '../../features/login/login-modal.component';

/**
 * Ouvre / ferme la fenêtre de connexion depuis n'importe où (ex. le header).
 * Le composant est monté directement dans <body> : il n'est donc pas affecté
 * par le `position: sticky` / `backdrop-filter` du header et couvre toute la page.
 */
@Injectable({ providedIn: 'root' })
export class LoginModalService {
  private readonly appRef = inject(ApplicationRef);
  private readonly injector = inject(EnvironmentInjector);
  private readonly doc = inject(DOCUMENT);

  private ref: ComponentRef<LoginModalComponent> | null = null;
  private opener: HTMLElement | null = null;

  get isOpen(): boolean {
    return this.ref !== null;
  }

  open(): void {
    if (this.ref) return;

    this.opener = this.doc.activeElement as HTMLElement | null;

    const ref = createComponent(LoginModalComponent, { environmentInjector: this.injector });
    ref.instance.closed.subscribe(() => this.close());

    this.appRef.attachView(ref.hostView);
    this.doc.body.appendChild(ref.location.nativeElement);
    ref.changeDetectorRef.detectChanges();

    this.ref = ref;
  }

  close(): void {
    if (!this.ref) return;

    this.appRef.detachView(this.ref.hostView);
    this.ref.destroy();
    this.ref = null;

    // Rend le focus au bouton qui a ouvert la fenêtre
    this.opener?.focus?.();
    this.opener = null;
  }
}
