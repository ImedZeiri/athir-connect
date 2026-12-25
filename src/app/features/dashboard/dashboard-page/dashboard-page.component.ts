import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
import { AuthService } from '../../../core/services/auth.service';
import { MeetingsService } from '../../../core/services/meetings.service';
import { ChatStateService } from '../../../core/services/chat-state.service';
import {
  MeetIconComponent,
  MEETING_THEME,
  IconName,
} from '../shared/meetings-shared';
import {
  Account,
  Comment,
  Conversation,
  DashboardApi,
  NextClass,
  Recording,
  Registration,
  SchoolClass,
  SiteStatus,
  Storage,
} from '../../../core/services/dashboard-api.service';
import { Chart, DashboardChartComponent } from './dashboard-chart.component';
import { DashboardCalendarComponent } from './dashboard-calendar.component';
import { DashboardClassesComponent } from './dashboard-classes.component';

/** À adapter à vos routes Angular. */
const ROUTES = {
  meetings: '/meetings',
  chat: '/chat',
  recordings: '/recordings',
  enrollments: '/registrations',
  users: '/accounts',
  classes: '/classes',
  archive: '/archive',
  site: '/settings/home',
};
const DAYS = [
  'Chaque jour prévu',
  'Lun',
  'Mar',
  'Mer',
  'Jeu',
  'Ven',
  'Sam',
  'Dim',
];

interface Row {
  key: string | number;
  title: string;
  sub?: string;
  tag?: string;
  action?: { label: string; run: () => void };
}
/** rows : undefined = chargement, null = erreur. */
interface Panel {
  title: string;
  rows: Row[] | null | undefined;
  empty: string;
  link: string;
}
interface Metric {
  label: string;
  value: string;
  note: string;
  icon: IconName;
  color: string;
}

@Component({
  selector: 'app-dashboard-page',
  standalone: true,
  imports: [MeetIconComponent, DashboardChartComponent, DashboardCalendarComponent, DashboardClassesComponent],
  template: `
    <main class="page-wrap">
      <header class="page-header">
        <div>
          <h1>Tableau de bord</h1>
          <p>{{ greeting }}, {{ user()?.name }}. {{ roleLabel() }}, {{ dateLabel }}.</p>
        </div>
        <div class="header-tools">
          <button type="button" class="btn btn-outline" (click)="refresh()">Actualiser</button>
          <button type="button" class="btn btn-primary" (click)="open(isAdmin() ? routes.enrollments : routes.meetings)">
            {{ isAdmin() ? 'Voir les inscriptions' : 'Voir les réunions' }}
          </button>
        </div>
      </header>

      <dl class="stats">
        @for (m of metrics(); track m.label) {
          <div class="stat" [style.--c]="m.color">
            <dt><span class="stat-icon" aria-hidden="true"><app-meet-icon [name]="m.icon" /></span>{{ m.label }}</dt>
            <dd class="stat-value">{{ m.value }}</dd>
            <dd class="stat-note">{{ m.note }}</dd>
          </div>
        }
      </dl>

      <app-dashboard-calendar [classes]="calendarClasses()" [meetings]="calendarMeetings()" />

      @if (role() === 'student') {
        <app-dashboard-classes [classes]="memberClasses()" />
      }

      <div class="content">
        <div class="main">
          <div class="charts">
            @for (c of charts(); track c.title) { <app-dashboard-chart [chart]="c" /> }
          </div>
          <div class="panels">
            @for (p of mainPanels(); track p.title) {
              <section class="panel">
                <header><h2>{{ p.title }}</h2><button type="button" class="chip" (click)="open(p.link)">Tout voir</button></header>
                <ul>
                  @for (r of p.rows; track r.key) {
                    <li class="row">
                      <div><strong>{{ r.title }}</strong><small>{{ r.sub }}</small></div>
                      @if (r.tag) { <span class="tag">{{ r.tag }}</span> }
                      @if (r.action) { <button type="button" class="chip" (click)="r.action.run()">{{ r.action.label }}</button> }
                    </li>
                  } @empty {
                    <li class="empty">{{ p.rows === undefined ? 'Chargement…' : p.rows === null ? 'Impossible de charger ces données.' : p.empty }}</li>
                  }
                </ul>
              </section>
            }
          </div>
        </div>

        <aside class="rail" aria-label="Résumé">
          @if (spotlight(); as s) {
            <section class="spotlight">
              <span class="spot-tag" [class.live]="s.live">{{ s.live ? 'En direct' : 'Prochaine séance' }}</span>
              <h2>{{ s.title }}</h2>
              <p>{{ s.sub }}</p>
              <button type="button" class="btn" (click)="open(routes.meetings)">{{ s.live ? 'Rejoindre' : 'Voir les réunions' }}</button>
            </section>
          }
          <section class="panel">
            <h2>Raccourcis</h2>
            @for (q of quickActions(); track q.title) {
              <button type="button" class="mini-link" (click)="q.action ? q.action() : open(q.link)"><app-meet-icon [name]="q.icon" />{{ q.title }}</button>
            }
          </section>
        </aside>
      </div>
    </main>
    @if (toast(); as msg) { <div class="toast" role="status">{{ msg }}</div> }
  `,
  styles: [MEETING_THEME, `
    :host { display: block; min-height: 100%; background: var(--canvas); }
    .page-wrap { display: flex; box-sizing: border-box; width: min(1200px, 100%); flex-direction: column; gap: 12px; margin: 0 auto; padding: 16px clamp(12px, 2.5vw, 24px) 32px; }
    h1, h2, p, dl, dd, ul { margin: 0; } ul { padding: 0; list-style: none; }
    .page-header { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 12px; }
    h1 { font-size: 1.3rem; letter-spacing: -.025em; } .page-header p { margin-top: 2px; color: var(--muted); font-size: .74rem; }
    .header-tools { display: flex; flex-wrap: wrap; gap: 8px; }
    .stats { display: grid; grid-template-columns: repeat(auto-fit, minmax(155px, 1fr)); gap: 10px; }
    .stat { position: relative; display: flex; min-width: 0; flex-direction: column; gap: 3px; overflow: hidden; padding: 9px 12px; border: 1px solid var(--border); border-radius: 10px; background: linear-gradient(160deg, color-mix(in srgb, var(--c) 7%, var(--surface)), var(--surface) 60%); color: var(--ink); transition: border-color .15s, box-shadow .15s; }
    .stat::before { content: ''; position: absolute; inset: 0 0 auto; height: 3px; background: var(--c); }
    .stat:hover { border-color: color-mix(in srgb, var(--c) 35%, var(--border)); box-shadow: 0 6px 16px rgb(11 20 38 / 8%); }
    .stat dt { display: flex; min-width: 0; align-items: center; gap: 8px; color: var(--ink-secondary); font-size: .7rem; font-weight: 650; line-height: 1.25; }
    .stat-icon { display: grid; flex: none; width: 20px; height: 20px; place-items: center; border-radius: 6px; background: color-mix(in srgb, var(--c) 14%, var(--surface)); color: var(--c); }
    .stat-icon app-meet-icon { width: 12px; height: 12px; }
    .stat-value { font-size: 1.2rem; font-weight: 800; letter-spacing: -.02em; line-height: 1.1; font-variant-numeric: tabular-nums; }
    .stat-note { color: var(--muted); font-size: .64rem; line-height: 1.3; }
    .content { display: grid; grid-template-columns: minmax(0, 1fr) 250px; align-items: start; gap: 14px; }
    .main, .rail { display: flex; min-width: 0; flex-direction: column; gap: 10px; }
    .rail { position: sticky; top: 12px; }
    .charts, .panels { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 300px), 1fr)); gap: 10px; }
    .panel { display: flex; min-width: 0; flex-direction: column; gap: 4px; padding: 11px; border: 1px solid var(--border); border-radius: 12px; background: var(--surface); color: var(--ink); }
    .panel header { display: flex; align-items: center; justify-content: space-between; gap: 8px; }
    .panel h2 { font-size: .78rem; }
    .chip { height: 26px; padding: 0 9px; border: 1px solid var(--border); border-radius: 8px; background: var(--surface); color: var(--ink-secondary); font: inherit; font-size: .66rem; font-weight: 650; white-space: nowrap; cursor: pointer; }
    .row { display: flex; align-items: center; gap: 8px; padding: 7px 4px; }
    .row + .row { border-top: 1px solid var(--border-subtle); }
    .row > div { display: flex; min-width: 0; flex: 1; flex-direction: column; }
    .row strong { overflow: hidden; font-size: .74rem; text-overflow: ellipsis; white-space: nowrap; }
    .row small, .empty { color: var(--muted); font-size: .64rem; }
    .empty { padding: 14px 4px; text-align: center; }
    .tag { padding: 3px 8px; border-radius: 6px; background: var(--navy-soft); color: var(--ink-secondary); font-size: .64rem; font-weight: 700; white-space: nowrap; }
    .spotlight { display: flex; flex-direction: column; align-items: flex-start; gap: 4px; padding: 14px; border-radius: 12px; background: linear-gradient(145deg, var(--navy-hover), var(--navy-deep)); color: #fff; box-shadow: 0 10px 24px rgb(11 20 38 / 20%); }
    .spotlight h2 { margin-top: 5px; color: #fff; font-size: 1rem; }
    .spotlight p { color: rgb(255 255 255 / 70%); font-size: .66rem; }
    .spotlight .btn { align-self: stretch; margin-top: 8px; background: #fff; color: var(--navy); }
    .spot-tag { padding: 2px 8px; border-radius: 99px; background: rgb(255 255 255 / 14%); font-size: .58rem; font-weight: 800; }
    .spot-tag.live { background: var(--online); color: #062814; }
    .mini-link { display: flex; align-items: center; gap: 8px; padding: 6px; border: 0; border-radius: 7px; background: none; color: var(--ink); font: inherit; font-size: .7rem; font-weight: 650; text-align: left; cursor: pointer; }
    .mini-link:hover, .chip:hover { background: var(--navy-soft); }
    .mini-link app-meet-icon { width: 14px; height: 14px; }
    button:focus-visible { outline: 2px solid var(--navy); outline-offset: 2px; }
    .page-wrap { gap: 16px; padding-block: 20px 40px; }
    h1 { font-size: 1.5rem; }
    .main, .rail, .charts, .panels { gap: 14px; }
    .panel { padding: 14px 16px; border-radius: 14px; } .panel h2 { font-size: .86rem; }
    .row { padding: 9px 4px; } .row strong { font-size: .78rem; } .row small { font-size: .68rem; }
    .spotlight { border-radius: 14px; box-shadow: none; }
    .page-wrap { gap: 12px; padding-block: 14px 28px; }
    h1 { font-size: 1.2rem; }
    .main, .rail, .charts, .panels { gap: 10px; }
    .panel { padding: 10px 12px; border-radius: 10px; } .panel h2 { font-size: .78rem; }
    .row { padding: 6px 4px; } .row strong { font-size: .72rem; } .row small { font-size: .63rem; }
    /* finitions : couleurs, ombres et survol uniquement */
    .panel { box-shadow: 0 1px 2px rgb(11 20 38 / 5%); transition: border-color .15s, box-shadow .15s; }
    .panel:hover { border-color: color-mix(in srgb, var(--navy) 22%, var(--border)); box-shadow: 0 6px 16px rgb(11 20 38 / 7%); }
    .panel h2::before { content: ''; display: inline-block; width: 3px; height: .85em; margin-right: 7px; border-radius: 3px; background: var(--navy); vertical-align: -.08em; }
    .row { border-radius: 8px; transition: background-color .15s; }
    .row:hover { background: var(--navy-soft); }
    .tag { box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--navy) 12%, transparent); }
    .chip { transition: background-color .15s, border-color .15s; }
    .chip:hover { border-color: color-mix(in srgb, var(--navy) 35%, var(--border)); }
    .mini-link { transition: background-color .15s; }
    .mini-link app-meet-icon { color: #3b82f6; }
    .spotlight { background: radial-gradient(circle at 100% 0, rgb(59 130 246 / 35%), transparent 60%), linear-gradient(145deg, var(--navy-hover), var(--navy-deep)); box-shadow: 0 8px 20px rgb(11 20 38 / 18%); }
    @media (max-width: 960px) { .content { grid-template-columns: minmax(0, 1fr); } .rail { position: static; order: -1; } .rail .panel { display: none; } }
  `],
})
export class DashboardPageComponent implements OnInit {
  private readonly auth = inject(AuthService);
  private readonly router = inject(Router);
  private readonly api = inject(DashboardApi);
  private readonly meetingsService = inject(MeetingsService);
  private readonly chatState = inject(ChatStateService);

  readonly routes = ROUTES;
  readonly user = this.auth.currentUser;
  readonly role = computed<string>(() => this.auth.role() ?? '');
  readonly isAdmin = computed(
    () => this.role() === 'manager' || this.role() === 'super_admin',
  );
  /** Le super admin voit les blocs de tous les rôles. */
  readonly isSuperAdmin = computed(() => this.role() === 'super_admin');

  private readonly now = new Date();
  readonly greeting = this.now.getHours() < 18 ? 'Bonjour' : 'Bonsoir';
  readonly dateLabel = this.now.toLocaleDateString('fr-FR', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
  });
  readonly roleLabel = computed(
    () =>
      (
        ({
          student: 'Espace Étudiant',
          teacher: 'Espace Enseignant',
          manager: 'Espace Manager',
          super_admin: 'Espace Super admin',
        }) as Record<string, string>
      )[this.role()] ?? '',
  );

  private readonly next = signal<NextClass | null | undefined>(undefined);
  private readonly classes = signal<SchoolClass[] | null | undefined>(
    undefined,
  );
  private readonly users = signal<Account[] | null | undefined>(undefined);
  private readonly regs = signal<Registration[] | null | undefined>(undefined);
  private readonly recordings = signal<Recording[] | null | undefined>(
    undefined,
  );
  private readonly conversations = signal<Conversation[] | null | undefined>(
    undefined,
  );
  private readonly storage = signal<Storage | null | undefined>(undefined);
  private readonly site = signal<SiteStatus | null | undefined>(undefined);
  private readonly comments = signal<Comment[] | null | undefined>(undefined);
  readonly toast = signal<string | null>(null);

  /** Chaque rôle n'appelle que les API dont il a besoin. */
  ngOnInit(): void {
    this.api.conversations().subscribe((v) => this.conversations.set(v));
    if (this.isAdmin()) {
      this.api.classes().subscribe((v) => this.classes.set(v));
      this.loadRegistrations();
      this.api.users().subscribe((v) => this.users.set(v));
      this.api.siteStatus().subscribe((v) => this.site.set(v));
      this.api.comments().subscribe((v) => this.comments.set(v));
    }
    if (this.isSuperAdmin()) {
      this.api.storage().subscribe((v) => this.storage.set(v));
    }
    if (!this.isAdmin() || this.isSuperAdmin()) {
      this.api.nextClass().subscribe((v) => this.next.set(v));
      this.api.recordings().subscribe((v) => this.recordings.set(v));
    }
    if (!this.isAdmin()) {
      this.api.myClasses().subscribe((v) => this.classes.set(v));
    }
  }

  refresh(): void {
    this.ngOnInit();
    this.notify('Actualisation des données…');
  }

  readonly charts = computed<Chart[]>(() => {
    if (this.isSuperAdmin()) return [...this.adminCharts(), ...this.memberCharts()];
    return this.isAdmin() ? this.adminCharts() : this.memberCharts();
  });

  /** Les 6 derniers mois, au format AAAA-MM. */
  private months() {
    return Array.from({ length: 6 }, (_, i) => {
      const d = new Date(
        this.now.getFullYear(),
        this.now.getMonth() - 5 + i,
        1,
      );
      return {
        key: `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`,
        label: d.toLocaleDateString('fr-FR', { month: 'short' }),
      };
    });
  }

  private adminCharts(): Chart[] {
    const regs = this.regs(),
      users = this.users(),
      classes = this.classes();
    const months = this.months();
    const sum = (list: { amount: number }[]) =>
      list.reduce((s, p) => s + p.amount, 0);
    const count = <T>(list: T[], label: (x: T) => string) => {
      const map = new Map<string, number>();
      for (const x of list) map.set(label(x), (map.get(label(x)) ?? 0) + 1);
      return [...map]
        .map(([label, value]) => ({ label, value }))
        .sort((a, b) => b.value - a.value);
    };
    const STATUS: Record<string, string> = {
      pre_registered: 'Pré-inscrits',
      contacted: 'Contactés',
      awaiting_payment: 'En attente de paiement',
      enrolled: 'Inscrits',
      completed: 'Terminés',
      cancelled: 'Annulés',
    };
    // sans date de paiement, mieux vaut « pas de données » que des zéros trompeurs
    const dated = this.paid().filter((p) => p.createdAt);
    const list: Chart[] = [
      {
        title: 'Encaissements sur 6 mois',
        type: 'columns',
        unit: 'TND, selon la date de saisie du paiement',
        data:
          regs &&
          months.map((m) => ({
            label: m.label,
            value: sum(dated.filter((p) => p.createdAt!.startsWith(m.key))),
          })),
      },
      {
        title: 'Demandes reçues sur 6 mois',
        type: 'columns',
        unit: 'Dossiers créés',
        data:
          regs &&
          months.map((m) => ({
            label: m.label,
            value: regs.filter((r) => r.createdAt.startsWith(m.key)).length,
          })),
      },
      {
        title: 'Dossiers par statut',
        type: 'donut',
        unit: 'Hors dossiers archivés',
        data:
          regs &&
          count(
            regs.filter((r) => !r.archived),
            (r) => STATUS[r.status] ?? r.status,
          ),
      },
      {
        title: 'Services les plus demandés',
        type: 'bars',
        unit: 'dossiers',
        data: regs && count(regs, (r) => r.service).slice(0, 5),
      },
      {
        title: 'Remplissage des classes',
        type: 'bars',
        unit: 'élèves',
        data:
          users === null || classes === null
            ? null
            : users &&
              classes &&
              classes
                .filter((c) => c.active)
                .map((c) => ({
                  label: c.name,
                  max: c.capacity,
                  value: users.filter(
                    (u) => u.role === 'student' && u.classIds.includes(c.id),
                  ).length,
                })),
      },
    ];
    if (this.role() === 'super_admin') {
      const s = this.storage();
      const KINDS: Record<string, string> = {
        image: 'Images',
        video: 'Vidéos',
        audio: 'Audio',
        application: 'Documents',
        text: 'Texte',
      };
      const sizes = new Map<string, number>();
      for (const [mime, bytes] of Object.entries(s?.byMime ?? {})) {
        const kind = KINDS[mime.split('/')[0]] ?? 'Autres';
        sizes.set(kind, (sizes.get(kind) ?? 0) + bytes);
      }
      list.push({
        title: 'Stockage de l’archive par type',
        type: 'donut',
        unit: 'Mo, corbeille comprise',
        data:
          s &&
          [...sizes].map(([label, bytes]) => ({
            label,
            value: Math.round((bytes / 1024 ** 2) * 10) / 10,
          })),
      });
    }
    return list;
  }

  private memberCharts(): Chart[] {
    const classes = this.myClasses();
    const hours = (start: string, end: string) => {
      const minutes = (t: string) =>
        Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5));
      return (minutes(end) - minutes(start)) / 60;
    };
    const slots = (classes ?? [])
      .filter((c) => c.active)
      .flatMap((c) => c.schedule.slots.map((s) => ({ ...s, name: c.name })));
    const weekly = slots.filter((s) => s.day > 0);
    const round = (n: number) => Math.round(n * 10) / 10;
    const total = (list: typeof slots) =>
      round(list.reduce((n, s) => n + hours(s.start, s.end), 0));
    return [
      {
        title: this.isSuperAdmin() ? 'Charge par jour' : 'Ma charge par jour',
        type: 'columns',
        unit: 'Heures des créneaux à jour fixe',
        data:
          classes &&
          DAYS.slice(1).map((label, i) => ({
            label,
            value: total(weekly.filter((s) => s.day === i + 1)),
          })),
      },
      {
        title: 'Répartition par classe',
        type: 'donut',
        unit: 'Heures par semaine',
        data:
          classes &&
          [...new Set(weekly.map((s) => s.name))].map((name) => ({
            label: name,
            value: total(weekly.filter((s) => s.name === name)),
          })),
      },
    ];
  }

  private loadRegistrations(): void {
    this.api.registrations().subscribe((v) => this.regs.set(v));
  }

  /** Pour un élève ou un enseignant, l'API ne renvoie que ses classes. */
  private readonly myClasses = computed(() => this.classes());

  readonly memberClasses = computed(() => this.classes());
  readonly calendarClasses = computed(() => this.classes() ?? []);
  readonly calendarMeetings = computed(() => this.meetingsService.meetings());

  private readonly meetings = computed(() =>
    this.meetingsService.meetings().filter((m) => m.status !== 'ended'),
  );

  readonly spotlight = computed(() => {
    const live = this.meetings().find((m) => m.status === 'live');
    if (live) return { live: true, title: live.title, sub: live.host };
    const n = this.next()?.next;
    if (n)
      return {
        live: false,
        title: n.title,
        sub: `${n.date} à ${n.time}, ${n.duration}, avec ${n.host}`,
      };
    const m = this.meetings()[0];
    return m
      ? { live: false, title: m.title, sub: `${m.date} à ${m.time}` }
      : null;
  });

  private readonly newRegs = computed(() =>
    this.regs()?.filter((r) => !r.archived && r.status === 'pre_registered'),
  );
  private readonly paid = computed(() =>
    (this.regs() ?? [])
      .flatMap((r) => r.payments)
      .filter((p) => p.status === 'paid'),
  );

  readonly metrics = computed<Metric[]>(() => {
    const BLUE = '#111e36',
      SKY = '#3b82f6',
      AMBER = '#f59e0b',
      GREEN = '#22c55e';
    const card = (
      label: string,
      value: number | string | undefined,
      note: string,
      icon: IconName,
      color: string,
    ): Metric => ({
      label,
      value: value === undefined ? '…' : String(value),
      note,
      icon,
      color,
    });
    const loaded = <T>(
      data: T[] | null | undefined,
      n: (d: T[]) => number | string,
    ) => (data === null ? '—' : data ? n(data) : undefined);

    const activity = () => [
      card(
        'Réunions à venir',
        this.meetings().length,
        'En direct ou planifiées',
        'calendar',
        SKY,
      ),
      card(
        'Enregistrements',
        loaded(this.recordings(), (d) => d.length),
        'Séances à revoir',
        'camera',
        AMBER,
      ),
      card(
        'Conversations',
        loaded(this.conversations(), (d) => d.length),
        'Messagerie',
        'chat',
        GREEN,
      ),
    ];

    if (!this.isAdmin()) {
      return [
        card(
          'Mes classes',
          loaded(this.myClasses(), (d) => d.length),
          'Classes où vous êtes inscrit',
          'book',
          BLUE,
        ),
        ...activity(),
      ];
    }
    const now = new Date();
    const month = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
    const list = [
      card(
        'Nouvelles demandes',
        loaded(
          this.newRegs() ?? (this.regs() as null | undefined),
          (d) => d.length,
        ),
        'Pré-inscrits à contacter',
        'file',
        AMBER,
      ),
      card(
        'Encaissé ce mois',
        loaded(
          this.regs(),
          () =>
            this.paid()
              .filter((p) => p.createdAt?.startsWith(month))
              .reduce((s, p) => s + p.amount, 0) + ' TND',
        ),
        'Paiements saisis ce mois et encaissés',
        'money',
        GREEN,
      ),
      card(
        'Élèves actifs',
        loaded(
          this.users(),
          (d) => d.filter((u) => u.role === 'student' && u.isActive).length,
        ),
        'Comptes élèves',
        'users',
        BLUE,
      ),
      card(
        'Classes actives',
        loaded(this.classes(), (d) => d.filter((c) => c.active).length),
        'Ouvertes actuellement',
        'book',
        SKY,
      ),
    ];
    return this.isSuperAdmin() ? [...list, ...activity()] : list;
  });

  readonly mainPanels = computed<Panel[]>(() => {
    const map = <T>(data: T[] | null | undefined, fn: (d: T) => Row) =>
      data && data.map(fn);
    const recordings = (): Panel => ({
      title: 'Derniers enregistrements',
      empty: 'Aucun enregistrement disponible.',
      link: ROUTES.recordings,
      rows: map(
        this.recordings()?.slice(0, 4) ?? this.recordings(),
        (r) => ({ key: r.id, title: r.title, sub: `${r.host}, ${r.date}` }),
      ),
    });
    if (!this.isAdmin()) return [recordings()];

    const panels: Panel[] = [
      {
        title: 'Nouvelles demandes',
        empty: 'Toutes les demandes ont été contactées.',
        link: ROUTES.enrollments,
        rows: map(
          this.newRegs()?.slice(0, 5) ?? (this.regs() as null | undefined),
          (r: Registration) => ({
            key: r.id,
            title: r.name,
            sub: r.service,
            action: { label: 'Marquer contacté', run: () => this.contact(r) },
          }),
        ),
      },
      {
        title: 'Soldes à encaisser',
        empty: 'Aucun solde en attente.',
        link: ROUTES.enrollments,
        rows: map(
          this.regs() &&
            this.regs()!
              .filter((r) => !r.archived && r.status !== 'cancelled')
              .map((r) => ({
                ...r,
                due:
                  (r.price ?? 0) -
                  r.payments
                    .filter((p) => p.status === 'paid')
                    .reduce((s, p) => s + p.amount, 0),
              }))
              .filter((r) => r.due > 0)
              .sort((a, b) => b.due - a.due)
              .slice(0, 5),
          (r) => ({
            key: r.id,
            title: r.name,
            sub: r.service,
            tag: `${r.due} TND`,
          }),
        ),
      },
      {
        title: 'Site public',
        empty: 'Aucune information.',
        link: ROUTES.site,
        rows: this.sitePanelRows(),
      },
    ];

    if (this.role() === 'super_admin') {
      panels.push(recordings());
      const s = this.storage();
      const gb = (n: number) => (n / 1024 ** 3).toFixed(1) + ' Go';
      panels.push({
        title: 'Comptes et stockage',
        empty: 'Aucune information.',
        link: ROUTES.users,
        rows:
          this.users() === null
            ? null
            : this.users() && [
                {
                  key: 'staff',
                  title: 'Membres du staff',
                  tag: String(
                    this.users()!.filter(
                      (u) => u.role === 'manager' || u.role === 'super_admin',
                    ).length,
                  ),
                },
                {
                  key: 'off',
                  title: 'Comptes désactivés',
                  tag: String(this.users()!.filter((u) => !u.isActive).length),
                },
                {
                  key: 'disk',
                  title: 'Archive utilisée',
                  tag: s
                    ? `${gb(s.used)} / ${gb(s.quota)}`
                    : s === null
                      ? 'Indisponible'
                      : '…',
                },
              ],
      });
    }
    return panels;
  });

  private sitePanelRows(): Row[] | null | undefined {
    const site = this.site(),
      comments = this.comments();
    if (site === null || comments === null) return null;
    if (!site || !comments) return undefined;
    return [
      {
        key: 'pub',
        title: site.dirty ? 'Modifications non publiées' : 'Le site est à jour',
        tag: site.dirty ? 'À publier' : 'Publié',
      },
      {
        key: 'com',
        title: 'Avis non approuvés',
        tag: String(comments.filter((c) => !c.approved).length),
      },
    ];
  }

  readonly quickActions = computed(() => {
    const link = (title: string, icon: IconName, to: string) => ({
      title,
      icon,
      link: to,
      action: null as (() => void) | null,
    });
    const chat = { title: 'Messages', icon: 'chat' as IconName, link: '', action: () => this.chatState.open() };
    const common = [link('Réunions', 'calendar', ROUTES.meetings), chat];
    if (!this.isAdmin())
      return [...common, link('Enregistrements', 'camera', ROUTES.recordings)];
    const admin = [
      ...common,
      link('Inscriptions', 'notes', ROUTES.enrollments),
      link('Utilisateurs', 'users', ROUTES.users),
    ];
    return this.role() === 'super_admin'
      ? [
          ...admin,
          link('Classes', 'book', ROUTES.classes),
          link('Enregistrements', 'camera', ROUTES.recordings),
          link('Archive', 'file', ROUTES.archive),
          link('Site public', 'pen', ROUTES.site),
        ]
      : admin;
  });

  open(route: string): void {
    void this.router.navigate([route]);
  }

  private contact(r: Registration): void {
    this.api.markContacted(r.id).subscribe({
      next: () => {
        this.notify(`${r.name} : marqué contacté`);
        this.loadRegistrations();
      },
      error: () => this.notify('Changement de statut impossible. Réessayez.'),
    });
  }

  private notify(message: string): void {
    this.toast.set(message);
    setTimeout(() => this.toast.set(null), 2400);
  }
}