import { Component, effect, inject, OnDestroy } from '@angular/core';
import { NavigationEnd, Router, RouterOutlet } from '@angular/router';
import { filter, Subscription } from 'rxjs';
import { I18nService } from './core/services/i18n.service';
import { AuthService } from './core/services/auth.service';
import { SiteHeaderComponent } from './layout/header/site-header.component';
import { SiteFooterComponent } from './layout/footer/site-footer.component';
import { WhatsappFabComponent } from './shared/components/whatsapp-fab.component';
import { ChatComponent } from './features/dashboard/chat/chat.component';
import { ChatStateService } from './core/services/chat-state.service';

@Component({
  selector: 'app-root',
  standalone: true,
  imports: [RouterOutlet, SiteHeaderComponent, SiteFooterComponent, WhatsappFabComponent, ChatComponent],
  templateUrl: './app.component.html',
styles: [`
  .app-layout {
    display: flex;
    align-items: stretch;
    min-height: 0;
  }

  /* Le chat est flottant : il n'occupe plus de place dans le flux,
     la page garde toute sa largeur, ouvert ou non. */
  .app-layout > main {
    flex: 1;
    min-width: 0;
  }

  /* Voile flouté derrière le chat ouvert : un clic dessus replie la messagerie.
     Sous l'aside (1100) mais au-dessus du header et du FAB. */
  .chat-scrim {
    position: fixed;
    inset: 0;
    z-index: 1090;
    background: color-mix(in srgb, #0f172a 9%, transparent);
    -webkit-backdrop-filter: blur(6px) saturate(1.1);
    backdrop-filter: blur(6px) saturate(1.1);
    animation: chat-scrim-in 300ms ease backwards;
  }

  @keyframes chat-scrim-in { from { opacity: 0; } }

  .chat-aside {
    position: fixed;
    top: 0px;
    right: 0;
    bottom: 0;
    /* Au-dessus du header et du FAB, pour que la modale d'image
       (fixed, à l'intérieur de l'aside) ne passe jamais dessous */
    z-index: 1100;
    display: flex;
    flex-direction: column;
    /* 380 px de contenu + 2 × 8 px de marge interne du chat */
    width: 396px;
    max-width: 100vw;
    overflow: visible;
    background: transparent;
    /* Zone transparente : seuls le panneau et le launcher captent les clics */
    pointer-events: none;
    transition: width 320ms cubic-bezier(.16, 1, .3, 1);
  }

  .chat-aside.is-wide {
    width: min(736px, 58vw);
  }

  @media (max-width: 900px) {
    .chat-aside {
      top: auto;
      right: 6px;
      bottom: 6px;
      width: min(456px, calc(100vw - 12px));
      height: min(776px, calc(100dvh - 12px));
    }

    .chat-aside.is-wide {
      width: calc(100vw - 12px);
      height: min(876px, calc(100dvh - 12px));
    }
  }

  /* Replié : plus aucune surface, seul le launcher flottant du composant reste. */
  .chat-aside.is-collapsed {
    top: auto;
    right: 0;
    bottom: 0;
    width: 0;
    height: 0;
    transition: none;
  }

  @media (prefers-reduced-motion: reduce) {
    .chat-scrim { animation: none; }
    .chat-aside { transition: none; }
  }
`]
})
export class AppComponent implements OnDestroy {
  readonly i18n = inject(I18nService);
  readonly auth = inject(AuthService);
  readonly chatState = inject(ChatStateService);
  chatWide = false;
  currentUrl = '/';
  get chatExpanded() { return this.chatState.expanded(); }
  readonly toggleChat = () => { this.chatState.toggle(); };
  readonly closeChat = () => { this.chatState.close(); };
  readonly toggleChatWide = () => { this.chatWide = !this.chatWide; };
  private readonly sub: Subscription;

  constructor(router: Router) {
    effect(() => {
      if (this.auth.isLoggedIn()) this.i18n.setLanguage('fr');
    });

    this.sub = router.events
      .pipe(filter((e): e is NavigationEnd => e instanceof NavigationEnd))
      .subscribe((e) => (this.currentUrl = e.urlAfterRedirects));
  }

  get headerCopy(): Record<string, string> {
    return this.i18n.copy([
      'nav.home', 'nav.about', 'nav.services', 'nav.contact',
      'nav.apply', 'notFound.home', 'header.eyebrow',
      'header.openMenu', 'header.closeMenu', 'header.navigation', 'header.language',
      'brand.tagline'
    ]);
  }

  get footerCopy(): Record<string, string> {
    return this.i18n.copy([
      'nav.home', 'nav.about', 'nav.services', 'nav.contact',
      'footer.description', 'footer.explore', 'footer.services',
      'footer.contact', 'footer.rights', 'footer.cta',
      'footer.service.languageTraining', 'footer.service.examPreparation',
      'footer.service.studentVisa', 'footer.service.diplomaEquivalence',
      'footer.service.immigration',
      'social.follow', 'social.facebook', 'social.instagram',
      'social.linkedin', 'social.youtube', 'social.tiktok'
    ]);
  }

  onLanguageChange(lang: string): void {
    this.i18n.setLanguage(lang);
  }

  ngOnDestroy(): void {
    this.sub.unsubscribe();
  }
}
