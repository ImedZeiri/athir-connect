import {
  Component,
  ElementRef,
  EventEmitter,
  HostBinding,
  HostListener,
  inject,
  Input,
  OnDestroy,
  Output,
  ViewChild
} from '@angular/core';
import { NavigationEnd, Router, RouterLink } from '@angular/router';
import { filter, Subscription } from 'rxjs';
import { UserRole, AuthService } from '../core/services/auth.service';
import { LoginModalService } from '../core/services/login-modal.service';

interface HeaderLink {
  key: string;
  path: string;
  /** Si true, l'élément n'est actif que sur l'URL exacte. */
  exact?: boolean;
  /** Tracé SVG (viewBox 20×20) de l'icône affichée dans l'espace connecté. */
  icon?: string;
}

const ICONS = {
  dashboard: 'M3 3h5.5v5.5H3zM11.5 3H17v5.5h-5.5zM3 11.5h5.5V17H3zM11.5 11.5H17V17h-5.5z',
  meetings: 'M3 6.5A1.5 1.5 0 0 1 4.5 5h6A1.5 1.5 0 0 1 12 6.5v7a1.5 1.5 0 0 1-1.5 1.5h-6A1.5 1.5 0 0 1 3 13.5v-7ZM12 8.5l5-2.5v8l-5-2.5',
  recordings: 'M10 17a7 7 0 1 0 0-14 7 7 0 0 0 0 14ZM8.5 7.2v5.6L13 10Z',
  chat: 'M4 4.5h12a1 1 0 0 1 1 1v7a1 1 0 0 1-1 1H9l-3.5 3v-3H4a1 1 0 0 1-1-1v-7a1 1 0 0 1 1-1Z',
  payments: 'M3 6a1 1 0 0 1 1-1h12a1 1 0 0 1 1 1v8a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V6ZM3 8.5h14M6 12.5h2.5',
  registrations: 'M6 3.5h8a1 1 0 0 1 1 1v12a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1v-12a1 1 0 0 1 1-1ZM8 3v2h4V3M7.5 9h5M7.5 12h5',
  accounts: 'M7.5 9a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5ZM2.5 16c0-2.5 2.2-4.2 5-4.2s5 1.7 5 4.2M14 8.5a2 2 0 1 0 0-4M14.5 11.8c1.7.3 3 1.6 3 4'
} as const;

interface LanguageOption {
  code: string;
  nativeName: string;
}

type Dict = Record<string, string>;

/**
 * Libellés de secours (utilisés si `copy` ne contient pas la clé).
 * Permet au header connecté de fonctionner dès maintenant dans les 4 langues.
 */
const FALLBACK_LABELS: Record<string, Dict> = {
  fr: {
    'app.dashboard': 'Tableau de bord',
    'app.meetings': 'Réunions',
    'app.recordings': 'Enregistrements',
    'app.chat': 'Canal général',
    'app.payments': 'Paiements',
    'app.registrations': 'Inscriptions',
    'app.accounts': 'Comptes',
    'app.cta.join': 'Rejoindre la réunion',
    'app.cta.create': 'Créer un compte',
    'app.login': 'Se connecter',
    'app.logout': 'Se déconnecter',
    'app.role.student': 'Étudiant',
    'app.role.teacher': 'Enseignant',
    'app.role.manager': 'Manager',
    'app.space.student': 'Espace étudiant',
    'app.space.teacher': 'Espace enseignant',
    'app.space.manager': 'Espace gestion',
    'app.userMenu': 'Menu du compte',
    'app.backSite': 'Retour au site'
  },
  en: {
    'app.dashboard': 'Dashboard',
    'app.meetings': 'Meetings',
    'app.recordings': 'Recordings',
    'app.chat': 'General channel',
    'app.payments': 'Payments',
    'app.registrations': 'Registrations',
    'app.accounts': 'Accounts',
    'app.cta.join': 'Join meeting',
    'app.cta.create': 'Create account',
    'app.login': 'Log in',
    'app.logout': 'Log out',
    'app.role.student': 'Student',
    'app.role.teacher': 'Teacher',
    'app.role.manager': 'Manager',
    'app.space.student': 'Student space',
    'app.space.teacher': 'Teacher space',
    'app.space.manager': 'Management space',
    'app.userMenu': 'Account menu',
    'app.backSite': 'Back to website'
  },
  de: {
    'app.dashboard': 'Übersicht',
    'app.meetings': 'Meetings',
    'app.recordings': 'Aufzeichnungen',
    'app.chat': 'Allgemeiner Kanal',
    'app.payments': 'Zahlungen',
    'app.registrations': 'Anmeldungen',
    'app.accounts': 'Konten',
    'app.cta.join': 'Meeting beitreten',
    'app.cta.create': 'Konto erstellen',
    'app.login': 'Anmelden',
    'app.logout': 'Abmelden',
    'app.role.student': 'Student',
    'app.role.teacher': 'Lehrkraft',
    'app.role.manager': 'Manager',
    'app.space.student': 'Studentenbereich',
    'app.space.teacher': 'Lehrerbereich',
    'app.space.manager': 'Verwaltungsbereich',
    'app.userMenu': 'Kontomenü',
    'app.backSite': 'Zurück zur Website'
  },
  ar: {
    'app.dashboard': 'لوحة التحكم',
    'app.meetings': 'الاجتماعات',
    'app.recordings': 'التسجيلات',
    'app.chat': 'القناة العامة',
    'app.payments': 'المدفوعات',
    'app.registrations': 'التسجيلات',
    'app.accounts': 'الحسابات',
    'app.cta.join': 'انضم إلى الاجتماع',
    'app.cta.create': 'إنشاء حساب',
    'app.login': 'تسجيل الدخول',
    'app.logout': 'تسجيل الخروج',
    'app.role.student': 'طالب',
    'app.role.teacher': 'أستاذ',
    'app.role.manager': 'مدير',
    'app.space.student': 'فضاء الطالب',
    'app.space.teacher': 'فضاء الأستاذ',
    'app.space.manager': 'فضاء الإدارة',
    'app.userMenu': 'قائمة الحساب',
    'app.backSite': 'العودة إلى الموقع'
  }
};

/** Navigation du site public (visiteur non connecté). */
const PUBLIC_LINKS: HeaderLink[] = [
  { key: 'nav.home', path: '/', exact: true },
  { key: 'nav.about', path: '/about' },
  { key: 'nav.services', path: '/services' },
  { key: 'nav.contact', path: '/contact' }
];

/** Navigation de l'espace connecté, par rôle. */
const LEARNING_LINKS: HeaderLink[] = [
  { key: 'app.dashboard', path: '/dashboard', exact: true, icon: ICONS.dashboard },
  { key: 'app.meetings', path: '/dashboard/meetings', icon: ICONS.meetings },
  { key: 'app.recordings', path: '/dashboard/recordings', icon: ICONS.recordings },
  { key: 'app.chat', path: '/dashboard/chat', icon: ICONS.chat }
];

const ROLE_LINKS: Record<UserRole, HeaderLink[]> = {
  student: LEARNING_LINKS,
  teacher: LEARNING_LINKS,
  manager: [
    { key: 'app.dashboard', path: '/dashboard', exact: true, icon: ICONS.dashboard },
    { key: 'app.payments', path: '/dashboard/payments', icon: ICONS.payments },
    { key: 'app.registrations', path: '/dashboard/registrations', icon: ICONS.registrations },
    { key: 'app.accounts', path: '/dashboard/accounts', icon: ICONS.accounts }
  ]
};

/** Action principale (bouton mis en avant) par rôle. */
const ROLE_CTA: Record<UserRole, HeaderLink> = {
  student: { key: 'app.cta.join', path: '/dashboard/meetings' },
  teacher: { key: 'app.cta.join', path: '/dashboard/meetings' },
  manager: { key: 'app.cta.create', path: '/dashboard/accounts' }
};

@Component({
  selector: 'app-site-header',
  standalone: true,
  imports: [RouterLink],
  templateUrl: './site-header.component.html',
  styleUrls: ['./site-header.component.scss']
})
export class SiteHeaderComponent implements OnDestroy {
  private readonly auth = inject(AuthService);
  private readonly host = inject(ElementRef<HTMLElement>);
  private readonly router = inject(Router);
  private readonly loginModal = inject(LoginModalService);

  @Input() copy: Record<string, string> = {};
  @Input() language = 'fr';
  @Input() currentUrl = '/';
  @Output() languageChange = new EventEmitter<string>();
  @ViewChild('menuToggle') private menuToggle?: ElementRef<HTMLButtonElement>;
  @ViewChild('userToggle') private userToggle?: ElementRef<HTMLButtonElement>;

  readonly languages: LanguageOption[] = [
    { code: 'fr', nativeName: 'Français' },
    { code: 'en', nativeName: 'English' },
    { code: 'de', nativeName: 'Deutsch' },
    { code: 'ar', nativeName: 'العربية' }
  ];

  /** Permet au header connecté d'être collant (sticky) via :host(.is-auth). */
  @HostBinding('class.is-auth') get hostAuth(): boolean {
    return this.isLoggedIn;
  }

  menuOpen = false;
  userMenuOpen = false;
  private readonly navigationSubscription: Subscription;

  constructor() {
    this.currentUrl = this.router.url || this.currentUrl;
    this.navigationSubscription = this.router.events
      .pipe(filter((event): event is NavigationEnd => event instanceof NavigationEnd))
      .subscribe((event) => {
        this.currentUrl = event.urlAfterRedirects;
        this.menuOpen = false;
        this.userMenuOpen = false;
      });
  }

  // ---------- État dérivé de la session ----------

  get user() {
    return this.auth.currentUser();
  }

  get isLoggedIn(): boolean {
    return this.auth.isLoggedIn();
  }

  get role(): UserRole | null {
    return this.auth.role();
  }

  /** Liens affichés selon le profil connecté (ou le site public). */
  get links(): HeaderLink[] {
    const role = this.role;
    return role ? ROLE_LINKS[role] : PUBLIC_LINKS;
  }

  /** Bouton d'action principal selon le rôle (null pour un visiteur). */
  get cta(): HeaderLink | null {
    const role = this.role;
    return role ? ROLE_CTA[role] : null;
  }

  get direction(): 'rtl' | 'ltr' {
    return this.language === 'ar' ? 'rtl' : 'ltr';
  }

  /** Texte d'en-tête secondaire : « Espace étudiant » etc. */
  get spaceLabel(): string {
    const role = this.role;
    return role ? this.t(`app.space.${role}`) : '';
  }

  /** Lien du logo : tableau de bord si connecté, accueil sinon. */
  get homePath(): string {
    return this.isLoggedIn ? '/dashboard' : '/';
  }

  // ---------- Traduction ----------

  /** `copy` (projet) en priorité, puis libellés de secours, puis français. */
  t(key: string): string {
    return (
      this.copy[key] ??
      FALLBACK_LABELS[this.language]?.[key] ??
      FALLBACK_LABELS['fr'][key] ??
      key
    );
  }

  // ---------- Navigation ----------

  isActive(item: HeaderLink): boolean {
    const url = this.currentUrl.split(/[?#]/)[0];
    if (item.exact) return url === item.path;
    return url === item.path || url.startsWith(`${item.path}/`);
  }

  toggleMenu(): void {
    this.menuOpen = !this.menuOpen;
    if (this.menuOpen) this.userMenuOpen = false;
  }

  closeMenu(restoreFocus = false): void {
    this.menuOpen = false;
    this.userMenuOpen = false;
    if (restoreFocus) this.menuToggle?.nativeElement.focus();
  }

  toggleUserMenu(): void {
    this.userMenuOpen = !this.userMenuOpen;
  }

  closeUserMenu(restoreFocus = false): void {
    this.userMenuOpen = false;
    if (restoreFocus) this.userToggle?.nativeElement.focus();
  }

  handleMenuKeydown(event: KeyboardEvent): void {
    if (event.key !== 'Escape') return;
    if (this.userMenuOpen) {
      event.preventDefault();
      this.closeUserMenu(true);
    } else if (this.menuOpen) {
      event.preventDefault();
      this.closeMenu(true);
    }
  }

  /** Ferme le menu utilisateur au clic extérieur. */
  @HostListener('document:click', ['$event'])
  onDocumentClick(event: MouseEvent): void {
    if (!this.userMenuOpen) return;
    const target = event.target as Node | null;
    const menu = (this.host.nativeElement as HTMLElement).querySelector('.user-menu');
    if (menu && target && !menu.contains(target)) this.userMenuOpen = false;
  }

  selectLanguage(event: Event): void {
    const select = event.target as HTMLSelectElement;
    this.languageChange.emit(select.value);
  }

  /** Ouvre la fenêtre de connexion (modal) au lieu de naviguer vers /login. */
  openLogin(): void {
    this.closeMenu();
    this.loginModal.open();
  }

  logout(): void {
    this.closeMenu();
    this.auth.logout();
  }

  ngOnDestroy(): void {
    this.navigationSubscription.unsubscribe();
  }
}