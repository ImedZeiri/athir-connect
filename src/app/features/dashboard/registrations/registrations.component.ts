import {
  Component,
  computed,
  ElementRef,
  HostListener,
  inject,
  OnDestroy,
  OnInit,
  signal,
  ViewChild,
} from '@angular/core';
import {
  RegistrationsService,
  RegistrationFilter,
  Registration,
} from '../../../core/services/registrations.service';
import { AuthService } from '../../../core/services/auth.service';
import { MeetIconComponent, isTypingTarget, MEETING_THEME } from '../shared/meetings-shared';
import { SlicePipe, UpperCasePipe, DatePipe } from '@angular/common';

type SortMode = 'status' | 'student' | 'course';
type Status = Registration['status'];

const STATUS_ORDER: Record<Status, number> = { pending: 0, active: 1, cancelled: 2 };
const STATUS_LABEL: Record<Status, string> = {
  active: 'Actif',
  pending: 'En attente',
  cancelled: 'Annulé',
};

/** Télécharge un CSV (BOM UTF-8 pour Excel) en neutralisant les formules. */
function downloadCsv(filename: string, rows: string[][]): void {
  const cell = (value: string) => {
    const safe = /^[=+\-@]/.test(value) ? `'${value}` : value;
    return `"${safe.replace(/"/g, '""')}"`;
  };
  const csv = '\ufeff' + rows.map((row) => row.map(cell).join(';')).join('\r\n');
  const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.click();
  URL.revokeObjectURL(url);
}

@Component({
  selector: 'app-registrations',
  standalone: true,
  imports: [MeetIconComponent, SlicePipe, UpperCasePipe, DatePipe],
  template: `
    <main class="page-wrap">
      <header class="page-header">
        <div class="heading-copy">
          <h1>Inscriptions</h1>
          <p>
            @if (isManager()) {
              Validez, suivez et exportez les inscriptions à vos formations.
            } @else {
              Retrouvez l’état des inscriptions aux formations.
            }
          </p>
        </div>
        <div class="header-tools">
          <label class="search-box">
            <app-meet-icon name="search" />
            <input #search type="search" [value]="query()" (input)="setQuery($event)"
              placeholder="Rechercher un étudiant ou une formation" aria-label="Rechercher une inscription" />
            @if (query()) {
              <button type="button" (click)="query.set('')" aria-label="Effacer la recherche"><app-meet-icon name="close" /></button>
            } @else {
              <kbd>/</kbd>
            }
          </label>
          @if (isManager()) {
            <button type="button" class="btn btn-primary" (click)="openForm()">
              <app-meet-icon name="plus" /> Nouvelle inscription
            </button>
          }
        </div>
      </header>

      <div class="tools-row">
        <div class="tabs" role="group" aria-label="Filtrer par statut">
          @for (f of filters; track f.id) {
            <button type="button" [class.active]="statusFilter() === f.id" [attr.aria-pressed]="statusFilter() === f.id" (click)="statusFilter.set(f.id)">
              {{ f.label }} <span>{{ counts()[f.id] }}</span>
            </button>
          }
        </div>
        <div class="view-tools">
          <select (change)="setCourse($event)" aria-label="Filtrer par formation">
            <option value="all" [selected]="courseFilter() === 'all'">Toutes les formations</option>
            @for (c of courses(); track c) {
              <option [value]="c" [selected]="courseFilter() === c">{{ c }}</option>
            }
          </select>
          <select (change)="setSort($event)" aria-label="Trier les inscriptions">
            <option value="status" [selected]="sort() === 'status'">Trier : à traiter d’abord</option>
            <option value="student" [selected]="sort() === 'student'">Trier : étudiant</option>
            <option value="course" [selected]="sort() === 'course'">Trier : formation</option>
          </select>
          @if (isManager()) {
            <button type="button" class="chip" (click)="exportCsv()" [disabled]="!displayed().length" title="Exporter la liste affichée">
              Exporter CSV
            </button>
          }
        </div>
      </div>

      <div class="content">
        <section class="list-section" aria-label="Liste des inscriptions">
          @if (isFiltered()) {
            <p class="results" role="status">
              {{ displayed().length }} résultat(s)
              <button type="button" (click)="resetFilters()">Tout afficher</button>
            </p>
          }

          @if (isManager() && selectedPending().length) {
            <div class="bulk-bar" role="region" aria-label="Actions groupées">
              <strong>{{ selectedPending().length }} sélectionnée(s)</strong>
              <span class="spacer"></span>
              <button type="button" class="btn btn-outline" (click)="selected.set([])">Désélectionner</button>
              <button type="button" class="btn btn-primary" (click)="bulkActivate()">Valider la sélection</button>
            </div>
          }

          @if (isManager() && pendingInView().length > 1) {
            <label class="select-all">
              <input type="checkbox" [checked]="allPendingSelected()" (change)="toggleAll()" />
              Sélectionner toutes les inscriptions en attente affichées ({{ pendingInView().length }})
            </label>
          }

          <div class="list">
            @for (r of displayed(); track r.id) {
              <article [class]="'row-card ' + r.status" [class.is-selected]="isSelected(r.id)">
                <div class="lead">
                  @if (isManager()) {
                    <input type="checkbox" class="check" [disabled]="r.status !== 'pending'"
                      [checked]="isSelected(r.id)" (change)="toggleSelect(r.id)"
                      [attr.aria-label]="'Sélectionner ' + r.name" />
                  }
                  <span class="avatar" aria-hidden="true">{{ r.name | slice:0:2 | uppercase }}</span>
                </div>

                <div class="info">
                  <div class="title-line">
                    <h3 [title]="r.name">{{ r.name }}</h3>
                    <span [class]="'badge ' + r.status"><i></i>{{ statusLabel(r.status) }}</span>
                  </div>
                  <div class="meta">
                    <span><app-meet-icon name="list" />{{ r.service }}</span>
                    <span><app-meet-icon name="calendar" />{{ r.createdAt | date:'d MMM yyyy' }}</span>
                    @if (isManager()) {
                      <button type="button" class="mail" (click)="copyEmail(r.email)" title="Copier l’email">
                        {{ r.email }} <app-meet-icon name="copy" />
                      </button>
                    }
                  </div>
                </div>

                @if (isManager()) {
                  <div class="actions">
                    @if (r.status === 'pending') {
                      <button type="button" class="btn btn-primary" (click)="activate(r)">Valider</button>
                    }
                    @if (r.status === 'cancelled') {
                      <button type="button" class="btn btn-outline" (click)="reopen(r)">Remettre en attente</button>
                    }
                    @if (r.status !== 'cancelled') {
                      <button type="button" class="btn btn-danger-soft" (click)="pendingCancel.set(r)">Annuler</button>
                    }
                  </div>
                }
              </article>
            } @empty {
              <div class="empty-state">
                <span class="empty-icon"><app-meet-icon name="search" /></span>
                <h3>Aucune inscription trouvée</h3>
                <p>Essayez un autre mot-clé ou réinitialisez les filtres.</p>
                <button type="button" class="btn btn-soft" (click)="resetFilters()">Réinitialiser les filtres</button>
              </div>
            }
          </div>
        </section>

        <aside class="rail" aria-label="Résumé">
          <section class="spotlight">
            <span class="spot-tag" [class.live]="counts().pending > 0">À traiter</span>
            <h2>{{ counts().pending }} inscription{{ counts().pending > 1 ? 's' : '' }} en attente</h2>
            <p>{{ counts().active }} active(s) · {{ counts().cancelled }} annulée(s)</p>
            <button type="button" class="btn" (click)="statusFilter.set('pending')">Voir les en attente</button>
          </section>
          <section class="panel">
            <h2>Formations les plus suivies</h2>
            @for (c of topCourses(); track c.course) {
              <div class="bar-row">
                <span class="bar-label"><strong>{{ c.course }}</strong><small>{{ c.count }}</small></span>
                <span class="bar"><i [style.width.%]="c.pct"></i></span>
              </div>
            } @empty {
              <p>Aucune donnée pour le moment.</p>
            }
          </section>
          <section class="panel shortcuts">
            <h2>Raccourcis</h2>
            <div><span>Rechercher</span><kbd>/</kbd></div>
            @if (isManager()) {
              <div><span>Nouvelle inscription</span><kbd>N</kbd></div>
            }
            <div><span>Fermer / désélectionner</span><kbd>Échap</kbd></div>
          </section>
        </aside>
      </div>
    </main>

    @if (pendingCancel(); as target) {
      <div class="backdrop" (click)="pendingCancel.set(null)">
        <section class="dialog" role="dialog" aria-modal="true" aria-labelledby="cancel-title" (click)="$event.stopPropagation()">
          <span class="kicker">Confirmation</span>
          <h2 id="cancel-title">Annuler l’inscription ?</h2>
          <p>{{ target.name }} — {{ target.service }}</p>
          <div class="dialog-actions">
            <button type="button" class="btn btn-outline" (click)="pendingCancel.set(null)">Retour</button>
            <button type="button" class="btn btn-danger" (click)="cancelConfirmed()">Confirmer l’annulation</button>
          </div>
        </section>
      </div>
    }

    @if (toast(); as message) {
      <div class="toast" role="status">
        {{ message }}
        @if (undoable()) {
          <button type="button" class="toast-undo" (click)="undoLast()">Annuler</button>
        }
      </div>
    }
  `,
  styles: [
    MEETING_THEME,
    `
      :host { display: block; min-height: 100%; background: var(--canvas); }
      .page-wrap { display: flex; width: min(1200px, 100%); flex-direction: column; gap: 12px; margin: 0 auto; padding: 16px clamp(12px, 2.5vw, 24px) 32px; }
      .page-header { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 12px; }
      h1 { margin: 0; font-size: 1.3rem; letter-spacing: -.025em; }
      .heading-copy p { margin: 2px 0 0; color: var(--muted); font-size: .74rem; }
      .header-tools { display: flex; align-items: center; gap: 8px; }
      .search-box { display: flex; width: 290px; height: 32px; align-items: center; gap: 7px; padding: 0 9px; border: 1px solid var(--border); border-radius: 8px; background: var(--surface); color: var(--muted); }
      .search-box:focus-within { border-color: var(--navy); box-shadow: 0 0 0 3px rgb(17 30 54 / 10%); }
      .search-box app-meet-icon { width: 14px; height: 14px; }
      .search-box input { width: 100%; min-width: 0; border: 0; outline: 0; background: transparent; color: var(--ink); font: inherit; font-size: .74rem; }
      .search-box button { display: grid; padding: 2px; border: 0; background: none; color: var(--muted); cursor: pointer; }
      kbd { padding: 1px 6px; border: 1px solid var(--border); border-radius: 5px; background: var(--canvas); color: var(--muted); font: inherit; font-size: .62rem; }
      .tools-row { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 8px; border-bottom: 1px solid var(--border); }
      .tabs { display: flex; max-width: 100%; gap: 2px; overflow-x: auto; }
      .tabs button { display: inline-flex; align-items: center; gap: 6px; padding: 8px 10px 9px; border: 0; border-bottom: 2px solid transparent; background: none; color: var(--muted); font: inherit; font-size: .73rem; font-weight: 650; white-space: nowrap; cursor: pointer; }
      .tabs button:hover { color: var(--navy); }
      .tabs button.active { border-bottom-color: var(--navy); color: var(--navy); }
      .tabs span { min-width: 18px; padding: 0 5px; border-radius: 99px; background: var(--navy-tint); font-size: .6rem; line-height: 16px; }
      .tabs button.active span { background: var(--navy); color: #fff; }
      .view-tools { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; padding-bottom: 6px; }
      .chip, select { display: inline-flex; height: 28px; align-items: center; gap: 5px; padding: 0 9px; border: 1px solid var(--border); border-radius: 8px; background: var(--surface); color: var(--ink-secondary); font: inherit; font-size: .68rem; font-weight: 650; cursor: pointer; }
      .chip:disabled { opacity: .5; cursor: not-allowed; }
      .content { display: grid; grid-template-columns: minmax(0, 1fr) 250px; align-items: start; gap: 14px; }
      .list-section { display: flex; min-width: 0; flex-direction: column; gap: 10px; }
      .results { display: flex; align-items: center; gap: 8px; margin: 0; color: var(--muted); font-size: .7rem; }
      .results button { padding: 0; border: 0; background: none; color: var(--accent); font: inherit; font-weight: 700; cursor: pointer; }
      .bulk-bar { position: sticky; top: 8px; z-index: 5; display: flex; align-items: center; gap: 8px; padding: 8px 10px; border: 1px solid var(--navy); border-radius: 10px; background: var(--surface); box-shadow: 0 8px 20px rgb(17 30 54 / 12%); font-size: .72rem; }
      .spacer { flex: 1; }
      .select-all { display: inline-flex; align-items: center; gap: 7px; color: var(--muted); font-size: .68rem; cursor: pointer; }
      .list { display: flex; flex-direction: column; gap: 6px; }
      .row-card { display: grid; min-width: 0; grid-template-columns: auto minmax(0, 1fr) auto; align-items: center; column-gap: 12px; padding: 10px 12px; border: 1px solid var(--border); border-radius: 11px; background: var(--surface); transition: border-color 140ms ease, box-shadow 140ms ease; animation: card-in 240ms ease-out backwards; }
      .row-card:hover { border-color: #c7d2e5; box-shadow: 0 8px 20px rgb(17 30 54 / 8%); }
      .row-card.pending { border-left: 3px solid #f59e0b; }
      .row-card.cancelled { opacity: .72; }
      .row-card.is-selected { border-color: var(--navy); box-shadow: 0 0 0 2px rgb(17 30 54 / 10%); }
      .lead { display: flex; align-items: center; gap: 10px; }
      .check { width: 15px; height: 15px; margin: 0; cursor: pointer; accent-color: var(--navy); }
      .check:disabled { cursor: default; opacity: .35; }
      .avatar { display: grid; width: 34px; height: 34px; place-items: center; border-radius: 50%; background: var(--navy); color: #fff; font-size: .62rem; font-weight: 800; }
      .info { display: flex; min-width: 0; flex-direction: column; gap: 4px; }
      .title-line { display: flex; min-width: 0; flex-wrap: wrap; align-items: center; gap: 6px; }
      h3 { max-width: 100%; margin: 0; overflow: hidden; font-size: .84rem; text-overflow: ellipsis; white-space: nowrap; }
      .badge { display: inline-flex; align-items: center; gap: 4px; padding: 1px 7px; border-radius: 99px; background: var(--navy-soft); color: var(--ink-secondary); font-size: .58rem; font-weight: 750; white-space: nowrap; }
      .badge i { width: 5px; height: 5px; border-radius: 50%; background: currentColor; }
      .badge.active { background: #dcfce7; color: #15803d; }
      .badge.pending { background: #fef3c7; color: #92400e; }
      .badge.cancelled { background: #fee2e2; color: #b91c1c; }
      .meta { display: flex; flex-wrap: wrap; align-items: center; gap: 4px 12px; color: var(--muted); font-size: .66rem; }
      .meta > span { display: inline-flex; align-items: center; gap: 5px; }
      .meta app-meet-icon { width: 12px; height: 12px; }
      .mail { display: inline-flex; align-items: center; gap: 5px; padding: 0; border: 0; background: none; color: var(--muted); font: inherit; cursor: pointer; }
      .mail:hover { color: var(--navy); }
      .actions { display: flex; align-items: center; justify-content: flex-end; gap: 5px; }
      .actions .btn { min-height: 28px; padding: 0 10px; font-size: .66rem; }
      .rail { position: sticky; top: 12px; display: flex; min-width: 0; flex-direction: column; gap: 10px; }
      .spotlight { display: flex; flex-direction: column; align-items: flex-start; gap: 4px; padding: 14px; border-radius: 12px; background: linear-gradient(145deg, var(--navy-hover), var(--navy-deep)); color: #fff; box-shadow: 0 10px 24px rgb(11 20 38 / 20%); }
      .spotlight h2 { margin: 5px 0 0; font-size: .9rem; line-height: 1.35; }
      .spotlight p { margin: 0; color: rgb(255 255 255 / 70%); font-size: .66rem; }
      .spotlight .btn { align-self: stretch; margin-top: 8px; background: #fff; color: var(--navy); }
      .spot-tag { padding: 2px 8px; border-radius: 99px; background: rgb(255 255 255 / 14%); font-size: .58rem; font-weight: 800; }
      .spot-tag.live { background: #fbbf24; color: #451a03; }
      .panel { display: flex; flex-direction: column; gap: 6px; padding: 11px; border: 1px solid var(--border); border-radius: 12px; background: var(--surface); }
      .panel h2 { margin: 0 0 3px; font-size: .74rem; }
      .panel p { margin: 0; color: var(--muted); font-size: .66rem; line-height: 1.5; }
      .bar-row { display: flex; flex-direction: column; gap: 3px; }
      .bar-label { display: flex; justify-content: space-between; gap: 8px; font-size: .66rem; }
      .bar-label strong { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
      .bar-label small { color: var(--muted); }
      .bar { height: 5px; overflow: hidden; border-radius: 99px; background: var(--navy-tint); }
      .bar i { display: block; height: 100%; border-radius: 99px; background: var(--navy); }
      .shortcuts div { display: flex; justify-content: space-between; color: var(--muted); font-size: .66rem; }
      .empty-state { display: grid; justify-items: center; gap: 7px; padding: 28px 16px; border: 1px dashed #cbd5e1; border-radius: 11px; background: var(--surface); text-align: center; }
      .empty-icon { display: grid; width: 36px; height: 36px; place-items: center; border-radius: 10px; background: var(--navy-soft); }
      .empty-state h3 { font-size: .85rem; }
      .empty-state p { margin: 0; color: var(--muted); font-size: .7rem; }
      .toast { display: flex; align-items: center; gap: 12px; }
      .toast-undo { padding: 0; border: 0; background: none; color: #93c5fd; font: inherit; font-weight: 800; text-decoration: underline; cursor: pointer; }
      @keyframes card-in { from { opacity: 0; transform: translateY(6px); } }
      @media (max-width: 960px) {
        .content { grid-template-columns: minmax(0, 1fr); }
        .rail { position: static; order: -1; }
        .rail .panel { display: none; }
      }
      @media (max-width: 640px) {
        .header-tools { width: 100%; flex-wrap: wrap; }
        .search-box { width: auto; flex: 1 1 100%; }
        .search-box kbd { display: none; }
        .header-tools .btn { flex: 1; }
        .view-tools { width: 100%; }
        .row-card { grid-template-columns: auto minmax(0, 1fr); row-gap: 8px; }
        .actions { grid-column: 1 / -1; justify-content: flex-start; padding-top: 7px; border-top: 1px solid var(--border-subtle); }
        h3 { white-space: normal; }
      }
    `,
  ],
})
export class RegistrationsComponent implements OnInit, OnDestroy {
  readonly svc = inject(RegistrationsService);
  private readonly auth = inject(AuthService);

  readonly isManager = computed(() => this.auth.role() === 'manager');
  readonly query = signal('');
  readonly statusFilter = signal<RegistrationFilter>('all');
  readonly courseFilter = signal('all');
  readonly sort = signal<SortMode>('status');
  readonly selected = signal<number[]>([]);
  readonly pendingCancel = signal<Registration | null>(null);
  readonly toast = signal('');
  readonly undoable = signal(false);

  private undoSnapshot: [number, Status][] = [];
  private toastTimer?: ReturnType<typeof setTimeout>;

  @ViewChild('search') private searchInput?: ElementRef<HTMLInputElement>;

  readonly filters: { id: RegistrationFilter; label: string }[] = [
    { id: 'all', label: 'Toutes' },
    { id: 'pending', label: 'En attente' },
    { id: 'active', label: 'Actives' },
    { id: 'cancelled', label: 'Annulées' },
  ];

  readonly counts = computed(() => {
    const result: Record<RegistrationFilter, number> = { all: 0, active: 0, pending: 0, cancelled: 0 };
    for (const r of this.svc.registrations()) {
      result.all++;
      result[r.status]++;
    }
    return result;
  });

  readonly courses = computed(() =>
    [...new Set(this.svc.registrations().map((r) => r.service))].sort((a, b) => a.localeCompare(b, 'fr')),
  );

  readonly topCourses = computed(() => {
    const map = new Map<string, number>();
    for (const r of this.svc.registrations()) {
      if (r.status !== 'cancelled') map.set(r.service, (map.get(r.service) ?? 0) + 1);
    }
    const top = [...map.entries()].sort((a, b) => b[1] - a[1]).slice(0, 4);
    const max = top[0]?.[1] ?? 1;
    return top.map(([course, count]) => ({ course, count, pct: Math.round((count / max) * 100) }));
  });

  readonly displayed = computed(() => {
    const status = this.statusFilter();
    const course = this.courseFilter();
    const q = this.query().trim().toLocaleLowerCase();
    const manager = this.isManager();
    const sort = this.sort();
    return this.svc
      .registrations()
      .filter(
        (r) =>
          (status === 'all' || r.status === status) &&
          (course === 'all' || r.service === course) &&
          (!q || [r.name, r.service, manager ? r.email : ''].join(' ').toLocaleLowerCase().includes(q)),
      )
      .sort((a, b) => {
        if (sort === 'student') return a.name.localeCompare(b.name, 'fr');
        if (sort === 'course') return a.service.localeCompare(b.service, 'fr') || a.name.localeCompare(b.name, 'fr');
        return STATUS_ORDER[a.status] - STATUS_ORDER[b.status];
      });
  });

  readonly isFiltered = computed(
    () => !!this.query().trim() || this.statusFilter() !== 'all' || this.courseFilter() !== 'all',
  );
  readonly pendingInView = computed(() => this.displayed().filter((r) => r.status === 'pending'));
  /** Sélection nettoyée : uniquement des inscriptions encore en attente. */
  readonly selectedPending = computed(() => {
    const ids = new Set(this.selected());
    return this.svc.registrations().filter((r) => r.status === 'pending' && ids.has(r.id));
  });
  readonly allPendingSelected = computed(() => {
    const view = this.pendingInView();
    const ids = new Set(this.selected());
    return view.length > 0 && view.every((r) => ids.has(r.id));
  });

  @HostListener('document:keydown', ['$event'])
  onKey(event: KeyboardEvent): void {
    if (event.key === 'Escape') {
      if (this.pendingCancel()) this.pendingCancel.set(null);
      else if (this.selected().length) this.selected.set([]);
      return;
    }
    if (event.repeat || event.ctrlKey || event.metaKey || event.altKey || isTypingTarget(event.target) || this.pendingCancel()) return;
    if (event.key === '/') {
      event.preventDefault();
      this.searchInput?.nativeElement.focus();
    } else if (event.key.toLowerCase() === 'n' && this.isManager()) {
      event.preventDefault();
      this.openForm();
    }
  }

  ngOnInit(): void {
    this.svc.load();
  }

  ngOnDestroy(): void {
    clearTimeout(this.toastTimer);
  }

  setQuery(event: Event): void {
    this.query.set((event.target as HTMLInputElement).value);
  }
  setSort(event: Event): void {
    this.sort.set((event.target as HTMLSelectElement).value as SortMode);
  }
  setCourse(event: Event): void {
    this.courseFilter.set((event.target as HTMLSelectElement).value);
  }
  resetFilters(): void {
    this.query.set('');
    this.statusFilter.set('all');
    this.courseFilter.set('all');
  }

  statusLabel(status: Status): string {
    return STATUS_LABEL[status];
  }

  isSelected(id: number): boolean {
    return this.selected().includes(id);
  }
  toggleSelect(id: number): void {
    this.selected.update((list) => (list.includes(id) ? list.filter((x) => x !== id) : [...list, id]));
  }
  toggleAll(): void {
    const ids = this.pendingInView().map((r) => r.id);
    this.selected.set(this.allPendingSelected() ? [] : ids);
  }

  activate(r: Registration): void {
    this.apply([r], 'active', `${r.name} — inscription validée.`);
  }

  reopen(r: Registration): void {
    this.apply([r], 'pending', `${r.name} — remise en attente.`);
  }

  bulkActivate(): void {
    const items = this.selectedPending();
    if (!items.length) return;
    this.apply(items, 'active', `${items.length} inscription(s) validée(s).`);
    this.selected.set([]);
  }

  cancelConfirmed(): void {
    const r = this.pendingCancel();
    if (!r) return;
    this.pendingCancel.set(null);
    this.apply([r], 'cancelled', `${r.name} — inscription annulée.`);
  }

  undoLast(): void {
    for (const [id, status] of this.undoSnapshot) this.svc.updateStatus(id, status);
    this.undoSnapshot = [];
    this.notify('Action annulée.');
  }

  openForm(): void {
    this.notify('Formulaire de nouvelle inscription — à connecter à une route ou un modal.');
  }

  async copyEmail(email: string): Promise<void> {
    try {
      await navigator.clipboard.writeText(email);
      this.notify('Email copié.');
    } catch {
      this.notify('Copie impossible dans ce navigateur.');
    }
  }

  exportCsv(): void {
    const rows = [
      ['Étudiant', 'Email', 'Formation', 'Date', 'Statut'],
      ...this.displayed().map((r) => [r.name, r.email, r.service, r.createdAt, STATUS_LABEL[r.status]]),
    ];
    downloadCsv('inscriptions.csv', rows);
    this.notify(`${rows.length - 1} inscription(s) exportée(s).`);
  }

  /** Applique un statut, garde l’état précédent pour pouvoir annuler. */
  private apply(items: Registration[], status: Status, message: string): void {
    this.undoSnapshot = items.map((r) => [r.id, r.status]);
    for (const r of items) this.svc.updateStatus(r.id, status);
    this.notify(message, true);
  }

  private notify(message: string, undoable = false): void {
    clearTimeout(this.toastTimer);
    this.toast.set(message);
    this.undoable.set(undoable);
    this.toastTimer = setTimeout(() => {
      this.toast.set('');
      this.undoable.set(false);
    }, undoable ? 5000 : 2400);
  }
}