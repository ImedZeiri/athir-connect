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
import { Router } from '@angular/router';
import { AuthService } from '../../../core/services/auth.service';
import {
  formatDay,
  formatDuration,
  formatMegabytes,
  Recording,
  RecordingsService,
} from '../../../core/services/recordings.service';
import {
  downloadFile,
  initialsOf,
  isTypingTarget,
  MEETING_THEME,
  MeetIconComponent,
  readStorage,
  writeStorage,
} from '../shared/meetings-shared';

type ViewMode = 'grid' | 'list';
type SortMode = 'recent' | 'title' | 'views';

const FAVORITES_KEY = 'athir.recordings.favorites';
const VIEW_KEY = 'athir.recordings.view';
const ALL_HOSTS = 'all';

function loadFavorites(): string[] {
  try {
    const value: unknown = JSON.parse(readStorage(FAVORITES_KEY) ?? '[]');
    return Array.isArray(value) ? value.filter((id) => typeof id === 'string') : [];
  } catch {
    return [];
  }
}

@Component({
  selector: 'app-recordings',
  standalone: true,
  imports: [MeetIconComponent],
  template: `
    <main class="page-wrap">
      <header class="page-header">
        <div class="heading-copy">
          <h1>Enregistrements</h1>
          <p>
            @switch ($any(role())) {
              @case ('manager') {
                Gérez les replays de vos sessions passées.
              }
              @case ('super_admin') {
                Gérez les replays de toutes les sessions.
              }
              @case ('teacher') {
                Retrouvez les replays de vos sessions.
              }
              @default {
                Revoyez vos sessions passées quand vous voulez.
              }
            }
          </p>
        </div>
        <div class="header-tools">
          <label class="search-box">
            <app-meet-icon name="search" />
            <input #search type="search" [value]="searchTerm()" (input)="setSearch($event)"
              placeholder="Rechercher un enregistrement" aria-label="Rechercher un enregistrement" />
            @if (searchTerm()) {
              <button type="button" (click)="searchTerm.set('')" aria-label="Effacer la recherche"><app-meet-icon name="close" /></button>
            } @else {
              <kbd>/</kbd>
            }
          </label>
        </div>
      </header>

      <div class="tools-row">
        <div class="tabs" role="group" aria-label="Filtrer par animateur">
          @for (h of hostTabs(); track h.id) {
            <button type="button" [class.active]="hostFilter() === h.id" [attr.aria-pressed]="hostFilter() === h.id" (click)="hostFilter.set(h.id)">
              {{ h.label }} <span>{{ h.count }}</span>
            </button>
          }
        </div>
        <div class="view-tools">
          <button type="button" class="chip" [class.active]="favoritesOnly()" [attr.aria-pressed]="favoritesOnly()" (click)="favoritesOnly.set(!favoritesOnly())">
            <app-meet-icon name="star" /> Favoris
          </button>
          <select (change)="setSort($event)" aria-label="Trier les enregistrements">
            <option value="recent" [selected]="sort() === 'recent'">Trier : récents</option>
            <option value="title" [selected]="sort() === 'title'">Trier : titre</option>
            <option value="views" [selected]="sort() === 'views'">Trier : vues</option>
          </select>
          <div class="view-switch" role="group" aria-label="Affichage">
            <button type="button" [class.active]="view() === 'list'" [attr.aria-pressed]="view() === 'list'" (click)="setView('list')" aria-label="Affichage en liste"><app-meet-icon name="list" /></button>
            <button type="button" [class.active]="view() === 'grid'" [attr.aria-pressed]="view() === 'grid'" (click)="setView('grid')" aria-label="Affichage en grille"><app-meet-icon name="grid" /></button>
          </div>
        </div>
      </div>

      <div class="content">
        <section class="rec-section" aria-label="Liste des enregistrements">
          @if (isFiltered()) {
            <p class="results" role="status">
              {{ displayed().length }} résultat(s)
              <button type="button" (click)="resetFilters()">Tout afficher</button>
            </p>
          }

          <div class="rec-list" [class.grid]="view() === 'grid'">
            @for (r of displayed(); track r.id) {
              <article class="rec-card">
                <button type="button" class="thumb" (click)="open(r)" [attr.aria-label]="'Ouvrir : ' + r.title">
                  <span class="play"><app-meet-icon name="play" /></span>
                  <span class="duration">{{ duration(r.durationSec) }}</span>
                </button>

                <div class="info">
                  <div class="title-line">
                    <h3 [title]="r.title"><a [href]="linkFor(r)" (click)="go($event, r)">{{ r.title }}</a></h3>
                  </div>
                  <div class="meta">
                    <span><span class="avatar" aria-hidden="true">{{ initials(r.host) }}</span>{{ r.host }}</span>
                    <span><app-meet-icon name="calendar" />{{ day(r.date) }}</span>
                    <span><app-meet-icon name="clock" />{{ duration(r.durationSec) }}</span>
                    <span><app-meet-icon name="file" />{{ size(r.sizeMb) }}</span>
                    <span><app-meet-icon name="eye" />{{ r.views }} vue(s)</span>
                  </div>
                </div>

                <div class="actions">
                  <button type="button" class="icon favorite" [class.active]="favorites().includes(r.id)"
                    [attr.aria-pressed]="favorites().includes(r.id)" [attr.aria-label]="'Favori : ' + r.title" title="Favori" (click)="toggleFavorite(r.id)">
                    <app-meet-icon name="star" />
                  </button>
                  @if (isStaff()) {
                    <button type="button" class="icon danger" (click)="pendingDelete.set(r)" [attr.aria-label]="'Supprimer : ' + r.title" title="Supprimer">
                      <app-meet-icon name="trash" />
                    </button>
                  }
                  <button type="button" class="btn btn-outline" (click)="download(r)"><app-meet-icon name="download" /> Télécharger</button>
                  <button type="button" class="btn btn-primary join" (click)="open(r)"><app-meet-icon name="play" /> Regarder</button>
                </div>
              </article>
            } @empty {
              <div class="empty-state">
                <span class="empty-icon"><app-meet-icon name="search" /></span>
                <h3>Aucun enregistrement trouvé</h3>
                <p>Essayez un autre mot-clé ou réinitialisez les filtres.</p>
                <button type="button" class="btn btn-soft" (click)="resetFilters()">Réinitialiser les filtres</button>
              </div>
            }
          </div>
        </section>

        <aside class="rail" aria-label="Résumé">
          @if (latest(); as last) {
            <section class="spotlight">
              <span class="spot-tag">Dernier enregistrement</span>
              <h2>{{ last.title }}</h2>
              <p>{{ last.host }}</p>
              <p>{{ day(last.date) }} · {{ duration(last.durationSec) }}</p>
              <button type="button" class="btn" (click)="open(last)"><app-meet-icon name="play" /> Regarder</button>
            </section>
          }
          <section class="panel stats">
            <h2>Bibliothèque</h2>
            <div><span>Enregistrements</span><strong>{{ recordings().length }}</strong></div>
            <div><span>Durée totale</span><strong>{{ totalDuration() }}</strong></div>
            <div><span>Espace utilisé</span><strong>{{ totalSize() }}</strong></div>
          </section>
          <section class="panel">
            <h2>Favoris</h2>
            @for (r of favoriteRecordings(); track r.id) {
              <button type="button" class="favorite-link" (click)="open(r)">
                <i></i>
                <span><strong>{{ r.title }}</strong><small>{{ day(r.date) }} · {{ duration(r.durationSec) }}</small></span>
              </button>
            } @empty {
              <p>Touchez l’étoile d’un enregistrement pour le retrouver ici.</p>
            }
          </section>
          <section class="panel shortcuts">
            <h2>Raccourcis</h2>
            <div><span>Rechercher</span><kbd>/</kbd></div>
            <div><span>Fermer le lecteur</span><kbd>Échap</kbd></div>
          </section>
        </aside>
      </div>
    </main>

    @if (pendingDelete(); as target) {
      <div class="backdrop" (click)="pendingDelete.set(null)">
        <section class="dialog" role="dialog" aria-modal="true" aria-labelledby="del-title" (click)="$event.stopPropagation()">
          <span class="kicker">Confirmation</span>
          <h2 id="del-title">Supprimer l’enregistrement ?</h2>
          <p>« {{ target.title }} » sera supprimé pour tous les participants.</p>
          <div class="dialog-actions">
            <button type="button" class="btn btn-outline" (click)="pendingDelete.set(null)">Annuler</button>
            <button type="button" class="btn btn-danger" (click)="remove(target)">Supprimer</button>
          </div>
        </section>
      </div>
    }
    @if (toast()) {
      <div class="toast" role="status">{{ toast() }}</div>
    }
  `,
  styles: [
    MEETING_THEME,
    `
      :host { min-height: 100%; background: var(--canvas); }
      .page-wrap { display: flex; width: min(1200px, 100%); flex-direction: column; gap: 12px; margin: 0 auto; padding: 16px clamp(12px, 2.5vw, 24px) 32px; }
      .page-header { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 12px; }
      h1 { margin: 0; font-size: 1.3rem; letter-spacing: -.025em; }
      .heading-copy p { margin: 2px 0 0; color: var(--muted); font-size: .74rem; }
      .header-tools { display: flex; align-items: center; gap: 8px; }
      .search-box { display: flex; width: 270px; height: 32px; align-items: center; gap: 7px; padding: 0 9px; border: 1px solid var(--border); border-radius: 8px; background: var(--surface); color: var(--muted); }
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
      .view-tools { display: flex; align-items: center; gap: 6px; padding-bottom: 6px; }
      .chip, select { display: inline-flex; height: 28px; align-items: center; gap: 5px; padding: 0 9px; border: 1px solid var(--border); border-radius: 8px; background: var(--surface); color: var(--ink-secondary); font: inherit; font-size: .68rem; font-weight: 650; cursor: pointer; }
      .chip app-meet-icon { width: 13px; height: 13px; }
      .chip.active { border-color: #fcd34d; background: #fef3c7; color: #92400e; }
      .view-switch { display: flex; gap: 2px; padding: 2px; border-radius: 8px; background: var(--navy-tint); }
      .view-switch button { display: grid; width: 28px; height: 24px; place-items: center; border: 0; border-radius: 6px; background: transparent; color: var(--muted); cursor: pointer; }
      .view-switch button.active { background: var(--surface); color: var(--navy); box-shadow: 0 1px 4px rgb(17 30 54 / 14%); }
      .view-switch app-meet-icon { width: 14px; height: 14px; }
      .content { display: grid; grid-template-columns: minmax(0, 1fr) 250px; align-items: start; gap: 14px; }
      .rec-section { display: flex; min-width: 0; flex-direction: column; gap: 14px; }
      .results { display: flex; align-items: center; gap: 8px; margin: 0; color: var(--muted); font-size: .7rem; }
      .results button { padding: 0; border: 0; background: none; color: var(--accent); font: inherit; font-weight: 700; cursor: pointer; }
      .rec-list { display: flex; flex-direction: column; gap: 6px; }
      .rec-card { display: grid; min-width: 0; grid-template-columns: 116px minmax(0, 1fr) auto; align-items: center; column-gap: 12px; padding: 10px 12px 10px 10px; border: 1px solid var(--border); border-radius: 11px; background: var(--surface); transition: border-color 140ms ease, box-shadow 140ms ease; animation: card-in 240ms ease-out backwards; }
      .rec-card:hover { border-color: #c7d2e5; box-shadow: 0 8px 20px rgb(17 30 54 / 8%); }
      .thumb { position: relative; display: grid; height: 66px; place-items: center; padding: 0; overflow: hidden; border: 0; border-radius: 8px; background: linear-gradient(145deg, var(--navy-hover), var(--navy-deep)); color: #fff; cursor: pointer; }
      .play { display: grid; width: 30px; height: 30px; place-items: center; border-radius: 50%; background: rgb(255 255 255 / 16%); transition: transform 140ms ease, background 140ms ease; }
      .play app-meet-icon { width: 14px; height: 14px; fill: currentColor; }
      .thumb:hover .play { background: rgb(255 255 255 / 28%); transform: scale(1.08); }
      .duration { position: absolute; right: 5px; bottom: 5px; padding: 1px 6px; border-radius: 4px; background: rgb(11 20 38 / 70%); font-size: .58rem; font-weight: 750; font-variant-numeric: tabular-nums; }
      .info { display: flex; min-width: 0; flex-direction: column; gap: 5px; }
      .title-line { display: flex; min-width: 0; align-items: center; gap: 6px; }
      h3 a { color: inherit; text-decoration: none; }
      h3 a:hover { text-decoration: underline; }
      h3 { max-width: 100%; margin: 0; overflow: hidden; font-size: .84rem; text-overflow: ellipsis; white-space: nowrap; }
      .meta { display: flex; flex-wrap: wrap; align-items: center; gap: 4px 12px; color: var(--muted); font-size: .66rem; }
      .meta > span { display: inline-flex; align-items: center; gap: 5px; }
      .meta app-meet-icon { width: 12px; height: 12px; }
      .avatar { display: grid; width: 18px; height: 18px; place-items: center; border-radius: 50%; background: var(--navy); color: #fff; font-size: .48rem; font-weight: 800; }
      .actions { display: flex; align-items: center; justify-content: flex-end; gap: 5px; }
      .actions .btn { min-height: 28px; padding: 0 9px; font-size: .66rem; }
      .actions .btn app-meet-icon { width: 13px; height: 13px; }
      .icon { display: grid; width: 28px; height: 28px; place-items: center; padding: 0; border: 0; border-radius: 7px; background: transparent; color: var(--muted); cursor: pointer; }
      .icon:hover { background: var(--navy-soft); color: var(--navy); }
      .icon.danger:hover { background: var(--danger-soft); color: var(--danger); }
      .icon app-meet-icon { width: 14px; height: 14px; }
      .favorite.active { background: #fef3c7; color: #b45309; }
      .rec-list.grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(min(100%, 270px), 1fr)); }
      .grid .rec-card { display: flex; flex-direction: column; align-items: stretch; gap: 9px; padding: 11px; }
      .grid .thumb { height: 132px; }
      .grid h3 { white-space: normal; }
      .grid .actions { flex-wrap: wrap; margin-top: auto; padding-top: 8px; border-top: 1px solid var(--border-subtle); }
      .grid .favorite { margin-right: auto; }
      .grid .join { flex: 1 1 auto; }
      .rail { position: sticky; top: 12px; display: flex; min-width: 0; flex-direction: column; gap: 10px; }
      .spotlight { display: flex; flex-direction: column; align-items: flex-start; gap: 4px; padding: 14px; border-radius: 12px; background: linear-gradient(145deg, var(--navy-hover), var(--navy-deep)); color: #fff; box-shadow: 0 10px 24px rgb(11 20 38 / 20%); }
      .spotlight h2 { margin: 5px 0 0; font-size: .9rem; line-height: 1.35; }
      .spotlight p { margin: 0; color: rgb(255 255 255 / 70%); font-size: .66rem; }
      .spotlight .btn { align-self: stretch; margin-top: 8px; background: #fff; color: var(--navy); }
      .spot-tag { padding: 2px 8px; border-radius: 99px; background: rgb(255 255 255 / 14%); font-size: .58rem; font-weight: 800; }
      .panel { display: flex; flex-direction: column; gap: 4px; padding: 11px; border: 1px solid var(--border); border-radius: 12px; background: var(--surface); }
      .panel h2 { margin: 0 0 3px; font-size: .74rem; }
      .panel p { margin: 0; color: var(--muted); font-size: .66rem; line-height: 1.5; }
      .stats div, .shortcuts div { display: flex; justify-content: space-between; color: var(--muted); font-size: .66rem; }
      .stats strong { color: var(--ink); font-variant-numeric: tabular-nums; }
      .favorite-link { display: flex; min-width: 0; align-items: center; gap: 8px; padding: 5px 6px; border: 0; border-radius: 7px; background: none; color: var(--ink); font: inherit; text-align: left; cursor: pointer; }
      .favorite-link:hover { background: var(--navy-soft); }
      .favorite-link i { width: 7px; height: 7px; flex: 0 0 7px; border-radius: 50%; background: #94a3b8; }
      .favorite-link span { display: flex; min-width: 0; flex-direction: column; }
      .favorite-link strong { overflow: hidden; font-size: .68rem; text-overflow: ellipsis; white-space: nowrap; }
      .favorite-link small { color: var(--muted); font-size: .6rem; }
      .empty-state { display: grid; grid-column: 1 / -1; justify-items: center; gap: 7px; padding: 28px 16px; border: 1px dashed #cbd5e1; border-radius: 11px; background: var(--surface); text-align: center; }
      .empty-icon { display: grid; width: 36px; height: 36px; place-items: center; border-radius: 10px; background: var(--navy-soft); }
      .empty-state h3 { font-size: .85rem; }
      .empty-state p { margin: 0; color: var(--muted); font-size: .7rem; }
      @keyframes card-in { from { opacity: 0; transform: translateY(6px); } }
      @media (max-width: 960px) {
        .content { grid-template-columns: minmax(0, 1fr); }
        .rail { position: static; order: -1; }
        .rail .panel { display: none; }
        .rec-card { grid-template-columns: 104px minmax(0, 1fr); row-gap: 8px; }
        .actions { grid-column: 1 / -1; padding-top: 7px; border-top: 1px solid var(--border-subtle); }
        .actions .favorite { margin-right: auto; }
      }
      @media (max-width: 560px) {
        .header-tools { width: 100%; }
        .search-box { width: auto; flex: 1 1 100%; }
        .search-box kbd { display: none; }
        .tabs, .view-tools { width: 100%; }
        .view-switch { margin-left: auto; }
        .rec-card { grid-template-columns: minmax(0, 1fr); }
        .thumb { height: 120px; }
        .actions { flex-wrap: wrap; }
        h3 { white-space: normal; }
      }
    `,
  ],
})
export class RecordingsComponent implements OnInit, OnDestroy {
  private readonly auth = inject(AuthService);
  readonly role = this.auth.role;
  readonly isStaff = computed(() => ['manager', 'super_admin'].includes(this.role() as string));

  private readonly service = inject(RecordingsService);
  private readonly router = inject(Router);
  readonly recordings = this.service.recordings;

  readonly searchTerm = signal('');
  readonly hostFilter = signal<string>(ALL_HOSTS);
  readonly sort = signal<SortMode>('recent');
  readonly favorites = signal<string[]>(loadFavorites());
  readonly favoritesOnly = signal(false);
  readonly view = signal<ViewMode>(readStorage(VIEW_KEY) === 'list' ? 'list' : 'grid');
  readonly pendingDelete = signal<Recording | null>(null);
  readonly toast = signal('');

  readonly hostTabs = computed(() => {
    const hosts = [...new Set(this.recordings().map((r) => r.host))].sort((a, b) => a.localeCompare(b, 'fr'));
    return [
      { id: ALL_HOSTS, label: 'Tous', count: this.recordings().length },
      ...hosts.map((host) => ({ id: host, label: host, count: this.recordings().filter((r) => r.host === host).length })),
    ];
  });

  readonly isFiltered = computed(
    () => !!this.searchTerm().trim() || this.hostFilter() !== ALL_HOSTS || this.favoritesOnly(),
  );

  readonly displayed = computed(() => {
    const query = this.searchTerm().trim().toLocaleLowerCase();
    const host = this.hostFilter();
    const favorites = this.favorites();
    const favoritesOnly = this.favoritesOnly();
    const sort = this.sort();
    return this.recordings()
      .filter(
        (r) =>
          (host === ALL_HOSTS || r.host === host) &&
          (!favoritesOnly || favorites.includes(r.id)) &&
          (!query || (r.title + ' ' + r.host).toLocaleLowerCase().includes(query)),
      )
      .sort(
        (a, b) =>
          Number(favorites.includes(b.id)) - Number(favorites.includes(a.id)) ||
          (sort === 'title'
            ? a.title.localeCompare(b.title, 'fr')
            : sort === 'views'
              ? b.views - a.views
              : b.date.localeCompare(a.date)),
      );
  });

  readonly latest = computed(() => [...this.recordings()].sort((a, b) => b.date.localeCompare(a.date))[0] ?? null);
  readonly favoriteRecordings = computed(() => this.recordings().filter((r) => this.favorites().includes(r.id)));
  readonly totalDuration = computed(() => {
    const total = this.recordings().reduce((sum, r) => sum + r.durationSec, 0);
    return Math.floor(total / 3600) + ' h ' + String(Math.floor((total % 3600) / 60)).padStart(2, '0');
  });
  readonly totalSize = computed(() => this.size(this.recordings().reduce((sum, r) => sum + r.sizeMb, 0)));

  private toastTimer?: ReturnType<typeof setTimeout>;
  readonly loading = signal(false);

  @ViewChild('search') private searchInput?: ElementRef<HTMLInputElement>;

  ngOnInit(): void {
    this.loading.set(true);
    void this.service.loadAll().finally(() => this.loading.set(false));
  }

  @HostListener('document:keydown', ['$event'])
  onKey(event: KeyboardEvent): void {
    if (event.key === 'Escape') {
      this.pendingDelete.set(null);
      return;
    }
    if (event.repeat || event.ctrlKey || event.metaKey || event.altKey || isTypingTarget(event.target) || this.pendingDelete()) return;
    if (event.key === '/') {
      event.preventDefault();
      this.searchInput?.nativeElement.focus();
    }
  }

  ngOnDestroy(): void {
    clearTimeout(this.toastTimer);
  }

  setSearch(event: Event): void {
    this.searchTerm.set((event.target as HTMLInputElement).value);
  }

  setSort(event: Event): void {
    this.sort.set((event.target as HTMLSelectElement).value as SortMode);
  }

  setView(view: ViewMode): void {
    this.view.set(view);
    writeStorage(VIEW_KEY, view);
  }

  resetFilters(): void {
    this.searchTerm.set('');
    this.hostFilter.set(ALL_HOSTS);
    this.favoritesOnly.set(false);
  }

  toggleFavorite(id: string): void {
    this.favorites.update((list) => (list.includes(id) ? list.filter((item) => item !== id) : [...list, id]));
    writeStorage(FAVORITES_KEY, JSON.stringify(this.favorites()));
  }

  initials(name: string): string {
    return initialsOf(name);
  }

  day(iso: string): string {
    return formatDay(iso);
  }

  duration(seconds: number): string {
    return formatDuration(seconds);
  }

  size(mb: number): string {
    return formatMegabytes(mb);
  }

  /** Adresse de la page de détail : on ajoute l’identifiant à l’URL courante (indépendant du préfixe de route). */
  linkFor(recording: Recording): string {
    return this.router.url.split(/[?#]/)[0].replace(/\/+$/, '') + '/' + encodeURIComponent(recording.id);
  }

  go(event: MouseEvent, recording: Recording): void {
    if (event.ctrlKey || event.metaKey || event.shiftKey || event.button !== 0) return; // ouvrir dans un nouvel onglet reste possible
    event.preventDefault();
    this.open(recording);
  }

  open(recording: Recording): void {
    void this.router.navigateByUrl(this.linkFor(recording));
  }

  download(recording: Recording): void {
    this.service.getUrl(recording.id)
      .then(url => downloadFile(url, recording.title + '.mp4'))
      .catch(() => this.notify('Téléchargement indisponible.'));
  }

  remove(recording: Recording): void {
    this.pendingDelete.set(null);
    this.service
      .remove(recording.id)
      .then(() => {
        this.favorites.update((list) => list.filter((id) => id !== recording.id));
        writeStorage(FAVORITES_KEY, JSON.stringify(this.favorites()));
        this.notify('Enregistrement supprimé.');
      })
      .catch(() => this.notify('Suppression impossible.'));
  }

  private notify(message: string): void {
    clearTimeout(this.toastTimer);
    this.toast.set(message);
    this.toastTimer = setTimeout(() => this.toast.set(''), 2400);
  }
}