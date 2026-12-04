import { Component, inject, OnDestroy } from '@angular/core';
import { NavigationEnd, Router, RouterOutlet } from '@angular/router';
import { filter, Subscription } from 'rxjs';
import { I18nService } from './core/services/i18n.service';
import { AuthService } from './core/services/auth.service';
import { SiteHeaderComponent } from './layout/header/site-header.component';
import { SiteFooterComponent } from './layout/footer/site-footer.component';
import { WhatsappFabComponent } from './shared/components/whatsapp-fab.component';
import { ChatComponent } from './features/dashboard/chat/chat.component';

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

  .app-layout > main {
    flex: 1;
    min-width: 0;
  }

  .chat-aside {
    position: sticky;
    top: 72px;
    /* Au-dessus du header et du FAB, pour que la modale d'image
       (fixed, à l'intérieur de l'aside) ne passe jamais dessous */
    z-index: 1100;
    display: flex;
    flex: 0 0 380px;
    flex-direction: column;
    width: 380px;
    height: calc(100dvh - 72px);
    overflow: hidden;
    border-left: 1px solid #e2eae8;
    background: #fff;
    box-shadow: -8px 0 28px rgb(25 64 60 / 5%);
    transition:
      width 240ms cubic-bezier(.2,.8,.2,1),
      flex-basis 240ms cubic-bezier(.2,.8,.2,1),
      height 240ms cubic-bezier(.2,.8,.2,1);
  }

  .chat-aside.is-wide {
    flex-basis: min(720px, 58vw);
    width: min(720px, 58vw);
  }

  @media (max-width: 900px) {
    .chat-aside {
      position: fixed;
      top: auto;
      right: 14px;
      bottom: 14px;
      width: min(440px, calc(100vw - 28px));
      height: min(760px, calc(100dvh - 28px));
      border: 1px solid #dce8e5;
      border-radius: 18px;
      box-shadow: 0 18px 56px rgb(19 47 43 / 24%);
    }

    .chat-aside.is-wide {
      right: 12px;
      bottom: 12px;
      width: calc(100vw - 24px);
      height: min(860px, calc(100dvh - 24px));
    }
  }

  /* Replié : l'aside disparaît complètement (desktop et mobile).
     Seul le launcher flottant du composant reste visible. */
  .chat-aside.is-collapsed {
    position: static;
    z-index: auto;
    flex: 0 0 0;
    width: 0;
    height: 0;
    overflow: visible;
    border: 0;
    border-radius: 0;
    background: transparent;
    box-shadow: none;
    pointer-events: none;
    transition: none;
  }

  @media (prefers-reduced-motion: reduce) {
    .chat-aside { transition: none; }
  }
`]
})
export class AppComponent implements OnDestroy {
  readonly i18n = inject(I18nService);
  readonly auth = inject(AuthService);
  chatExpanded = false;
  chatWide = false;
  currentUrl = '/';
  readonly toggleChat = () => { this.chatExpanded = !this.chatExpanded; };
  readonly toggleChatWide = () => { this.chatWide = !this.chatWide; };
  private readonly sub: Subscription;

  constructor(router: Router) {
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
