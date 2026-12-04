import {
  Component,
  computed,
  ElementRef,
  HostListener,
  inject,
  OnDestroy,
  signal,
  ViewChild,
} from '@angular/core';
import {
  PaymentsService,
  PaymentFilter,
  SortField,
  SortDir,
} from '../../../core/services/payments.service';
import { AuthService } from '../../../core/services/auth.service';
import { isTypingTarget, MEETING_THEME, MeetIconComponent } from '../shared/meetings-shared';

type Payment = ReturnType<PaymentsService['payments']>[number];

const STATUS_LABEL: Record<Payment['status'], string> = {
  paid: 'Payé',
  pending: 'En attente',
  failed: 'Échoué',
};

const money = new Intl.NumberFormat('fr-FR');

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
  selector: 'app-payments',
  standalone: true,
  imports: [MeetIconComponent],
  template: `
    <main class="page-wrap">
      <header class="page-header">
        <div class="heading-copy">
          <h1>Paiements</h1>
          <p>Suivez les transactions, relancez les échecs et exportez vos données.</p>
        </div>
        <div class="header-tools">
          <label class="search-box">
            <app-meet-icon name="search" />
            <input #search type="search" [value]="query()" (input)="setQuery($event)"
              placeholder="Rechercher un étudiant, une formation…" aria-label="Rechercher un paiement" />
            @if (query()) {
              <button type="button" (click)="query.set('')" aria-label="Effacer la recherche"><app-meet-icon name="close" /></button>
            } @else {
              <kbd>/</kbd>
            }
          </label>
          @if (isManager()) {
            <button type="button" class="btn btn-outline" (click)="exportCsv()" [disabled]="!displayed().length">Exporter CSV</button>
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
          <select (change)="setMethod($event)" aria-label="Filtrer par méthode">
            <option value="all" [selected]="methodFilter() === 'all'">Toutes les méthodes</option>
            @for (m of methods(); track m.method) {
              <option [value]="m.method" [selected]="methodFilter() === m.method">{{ m.method }}</option>
            }
          </select>
          <select (change)="setSortField($event)" aria-label="Trier les paiements">
            <option value="date" [selected]="sortField() === 'date'">Trier : date</option>
            <option value="amount" [selected]="sortField() === 'amount'">Trier : montant</option>
          </select>
          <button type="button" class="chip" (click)="toggleDir()" [attr.aria-label]="sortDir() === 'asc' ? 'Ordre croissant' : 'Ordre décroissant'">
            {{ sortDir() === 'asc' ? '↑ Croissant' : '↓ Décroissant' }}
          </button>
        </div>
      </div>

      <div class="content">
        <section class="list-section" aria-label="Liste des paiements">
          @if (isFiltered()) {
            <p class="results" role="status">
              {{ displayed().length }} résultat(s) · {{ fmt(displayedTotal()) }} TND
              <button type="button" (click)="resetFilters()">Tout afficher</button>
            </p>
          }

          <div class="list">
            @for (p of displayed(); track p.id) {
              <article [class]="'row-card ' + p.status">
                <span class="avatar" aria-hidden="true">{{ p.avatar }}</span>

                <div class="info">
                  <div class="title-line">
                    <h3 [title]="p.student">{{ p.student }}</h3>
                    <span [class]="'badge ' + p.status"><i></i>{{ statusLabel(p.status) }}</span>
                  </div>
                  <div class="meta">
                    <span><app-meet-icon name="list" />{{ p.course }}</span>
                    <span><app-meet-icon name="calendar" />{{ p.date }}</span>
                    <span class="method">{{ p.method }}</span>
                  </div>
                </div>

                <div class="amount-col">
                  <strong class="amount">{{ fmt(p.amount) }} <small>TND</small></strong>
                  @if (isManager()) {
                    <div class="actions">
                      @if (p.status === 'pending') {
                        <button type="button" class="btn btn-primary" (click)="pendingPay.set(p)">Marquer payé</button>
                      }
                      @if (p.status === 'failed') {
                        <button type="button" class="btn btn-soft" (click)="retry(p)">Relancer</button>
                      }
                      @if (p.status === 'paid') {
                        <button type="button" class="btn btn-outline" (click)="receipt.set(p)">Voir le reçu</button>
                      }
                    </div>
                  }
                </div>
              </article>
            } @empty {
              <div class="empty-state">
                <span class="empty-icon"><app-meet-icon name="search" /></span>
                <h3>Aucun paiement trouvé</h3>
                <p>Essayez un autre mot-clé ou réinitialisez les filtres.</p>
                <button type="button" class="btn btn-soft" (click)="resetFilters()">Réinitialiser les filtres</button>
              </div>
            }
          </div>
        </section>

        <aside class="rail" aria-label="Résumé">
          <section class="spotlight">
            <span class="spot-tag live">Encaissé</span>
            <h2>{{ fmt(stats().paid.total) }} TND</h2>
            <p>{{ stats().paid.count }} paiement(s) · {{ stats().paidShare }} % du total suivi</p>
            <span class="meter"><i [style.width.%]="stats().paidShare"></i></span>
            <button type="button" class="btn" (click)="statusFilter.set('paid')">Voir les paiements reçus</button>
          </section>

          <section class="panel kpis">
            <h2>À surveiller</h2>
            <button type="button" class="kpi pending" (click)="statusFilter.set('pending')">
              <span>En attente</span><strong>{{ fmt(stats().pending.total) }} TND</strong>
              <small>{{ stats().pending.count }} paiement(s)</small>
            </button>
            <button type="button" class="kpi failed" (click)="statusFilter.set('failed')">
              <span>Échoués</span><strong>{{ fmt(stats().failed.total) }} TND</strong>
              <small>{{ stats().failed.count }} paiement(s)</small>
            </button>
          </section>

          <section class="panel">
            <h2>Encaissé par méthode</h2>
            @for (m of methods(); track m.method) {
              <div class="bar-row">
                <span class="bar-label"><strong>{{ m.method }}</strong><small>{{ fmt(m.paid) }} TND</small></span>
                <span class="bar"><i [style.width.%]="m.pct"></i></span>
              </div>
            } @empty {
              <p>Aucune donnée pour le moment.</p>
            }
          </section>

          <section class="panel shortcuts">
            <h2>Raccourcis</h2>
            <div><span>Rechercher</span><kbd>/</kbd></div>
            <div><span>Fermer</span><kbd>Échap</kbd></div>
          </section>
        </aside>
      </div>
    </main>

    @if (receipt(); as r) {
      <div class="drawer-backdrop" (click)="receipt.set(null)"></div>
      <aside class="drawer" role="complementary" [attr.aria-label]="'Reçu : ' + r.student">
        <header class="drawer-head">
          <div>
            <span class="badge paid"><i></i>Payé</span>
            <h2>Reçu de paiement</h2>
          </div>
          <button type="button" class="icon" (click)="receipt.set(null)" aria-label="Fermer le reçu" title="Fermer (Échap)"><app-meet-icon name="close" /></button>
        </header>
        <div class="drawer-body">
          <div class="receipt-total">
            <span class="kicker">Montant réglé</span>
            <strong>{{ fmt(r.amount) }} TND</strong>
          </div>
          <dl>
            <div><dt>Étudiant</dt><dd>{{ r.student }}</dd></div>
            <div><dt>Formation</dt><dd>{{ r.course }}</dd></div>
            <div><dt>Date</dt><dd>{{ r.date }}</dd></div>
            <div><dt>Méthode</dt><dd>{{ r.method }}</dd></div>
            <div><dt>Référence</dt><dd class="mono">{{ r.id }}</dd></div>
          </dl>
          <div class="drawer-actions">
            <button type="button" class="btn btn-primary" (click)="copyReceipt(r)"><app-meet-icon name="copy" /> Copier le reçu</button>
            <button type="button" class="btn btn-outline" (click)="receipt.set(null)">Fermer</button>
          </div>
        </div>
      </aside>
    }

    @if (pendingPay(); as target) {
      <div class="backdrop" (click)="pendingPay.set(null)">
        <section class="dialog" role="dialog" aria-modal="true" aria-labelledby="pay-title" (click)="$event.stopPropagation()">
          <span class="kicker">Confirmation</span>
          <h2 id="pay-title">Marquer ce paiement comme payé ?</h2>
          <p>{{ target.student }} — {{ target.course }} — {{ fmt(target.amount) }} TND</p>
          <div class="dialog-actions">
            <button type="button" class="btn btn-outline" (click)="pendingPay.set(null)">Retour</button>
            <button type="button" class="btn btn-primary" (click)="markPaidConfirmed()">Confirmer</button>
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
      .btn:disabled { opacity: .5; cursor: not-allowed; }
      .content { display: grid; grid-template-columns: minmax(0, 1fr) 250px; align-items: start; gap: 14px; }
      .list-section { display: flex; min-width: 0; flex-direction: column; gap: 10px; }
      .results { display: flex; align-items: center; gap: 8px; margin: 0; color: var(--muted); font-size: .7rem; }
      .results button { padding: 0; border: 0; background: none; color: var(--accent); font: inherit; font-weight: 700; cursor: pointer; }
      .list { display: flex; flex-direction: column; gap: 6px; }
      .row-card { display: grid; min-width: 0; grid-template-columns: auto minmax(0, 1fr) auto; align-items: center; column-gap: 12px; padding: 10px 12px; border: 1px solid var(--border); border-radius: 11px; background: var(--surface); transition: border-color 140ms ease, box-shadow 140ms ease; animation: card-in 240ms ease-out backwards; }
      .row-card:hover { border-color: #c7d2e5; box-shadow: 0 8px 20px rgb(17 30 54 / 8%); }
      .row-card.pending { border-left: 3px solid #f59e0b; }
      .row-card.failed { border-left: 3px solid #ef4444; }
      .avatar { display: grid; width: 34px; height: 34px; place-items: center; border-radius: 50%; background: var(--navy); color: #fff; font-size: .62rem; font-weight: 800; }
      .info { display: flex; min-width: 0; flex-direction: column; gap: 4px; }
      .title-line { display: flex; min-width: 0; flex-wrap: wrap; align-items: center; gap: 6px; }
      h3 { max-width: 100%; margin: 0; overflow: hidden; font-size: .84rem; text-overflow: ellipsis; white-space: nowrap; }
      .badge { display: inline-flex; align-items: center; gap: 4px; padding: 1px 7px; border-radius: 99px; background: var(--navy-soft); color: var(--ink-secondary); font-size: .58rem; font-weight: 750; white-space: nowrap; }
      .badge i { width: 5px; height: 5px; border-radius: 50%; background: currentColor; }
      .badge.paid { background: #dcfce7; color: #15803d; }
      .badge.pending { background: #fef3c7; color: #92400e; }
      .badge.failed { background: #fee2e2; color: #b91c1c; }
      .meta { display: flex; flex-wrap: wrap; align-items: center; gap: 4px 12px; color: var(--muted); font-size: .66rem; }
      .meta > span { display: inline-flex; align-items: center; gap: 5px; }
      .meta app-meet-icon { width: 12px; height: 12px; }
      .method { padding: 0 6px; border: 1px solid var(--border); border-radius: 6px; font-weight: 650; }
      .amount-col { display: flex; flex-direction: column; align-items: flex-end; gap: 5px; }
      .amount { color: var(--navy); font-size: .92rem; font-variant-numeric: tabular-nums; }
      .amount small { color: var(--muted); font-size: .6rem; font-weight: 700; }
      .actions { display: flex; align-items: center; justify-content: flex-end; gap: 5px; }
      .actions .btn { min-height: 26px; padding: 0 10px; font-size: .66rem; }
      .rail { position: sticky; top: 12px; display: flex; min-width: 0; flex-direction: column; gap: 10px; }
      .spotlight { display: flex; flex-direction: column; align-items: flex-start; gap: 4px; padding: 14px; border-radius: 12px; background: linear-gradient(145deg, var(--navy-hover), var(--navy-deep)); color: #fff; box-shadow: 0 10px 24px rgb(11 20 38 / 20%); }
      .spotlight h2 { margin: 5px 0 0; font-size: 1.1rem; line-height: 1.35; }
      .spotlight p { margin: 0; color: rgb(255 255 255 / 70%); font-size: .66rem; }
      .spotlight .btn { align-self: stretch; margin-top: 8px; background: #fff; color: var(--navy); }
      .spot-tag { padding: 2px 8px; border-radius: 99px; background: rgb(255 255 255 / 14%); font-size: .58rem; font-weight: 800; }
      .spot-tag.live { background: var(--online); color: #062814; }
      .meter { display: block; width: 100%; height: 5px; margin-top: 6px; overflow: hidden; border-radius: 99px; background: rgb(255 255 255 / 18%); }
      .meter i { display: block; height: 100%; border-radius: 99px; background: var(--online); }
      .panel { display: flex; flex-direction: column; gap: 6px; padding: 11px; border: 1px solid var(--border); border-radius: 12px; background: var(--surface); }
      .panel h2 { margin: 0 0 3px; font-size: .74rem; }
      .panel p { margin: 0; color: var(--muted); font-size: .66rem; line-height: 1.5; }
      .kpi { display: grid; grid-template-columns: 1fr auto; gap: 1px 8px; padding: 7px 9px; border: 1px solid var(--border); border-radius: 9px; background: none; color: var(--ink); font: inherit; text-align: left; cursor: pointer; }
      .kpi:hover { background: var(--navy-soft); }
      .kpi span { color: var(--muted); font-size: .64rem; }
      .kpi strong { grid-row: 1; grid-column: 2; font-size: .72rem; }
      .kpi small { grid-column: 1 / -1; color: var(--muted); font-size: .6rem; }
      .kpi.pending { border-left: 3px solid #f59e0b; }
      .kpi.failed { border-left: 3px solid #ef4444; }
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
      .icon { display: grid; width: 28px; height: 28px; place-items: center; padding: 0; border: 0; border-radius: 7px; background: transparent; color: var(--muted); cursor: pointer; }
      .icon:hover { background: var(--navy-soft); color: var(--navy); }
      .icon app-meet-icon { width: 14px; height: 14px; }
      .drawer-backdrop { position: fixed; z-index: 1300; inset: 0; background: rgb(11 20 38 / 22%); animation: fade-in 160ms ease-out; }
      .drawer { position: fixed; z-index: 1310; top: 0; right: 0; bottom: 0; display: flex; width: min(100%, 380px); flex-direction: column; border-left: 1px solid var(--border); background: var(--surface); box-shadow: -16px 0 40px rgb(11 20 38 / 16%); animation: drawer-in 220ms ease-out; }
      .drawer-head { display: flex; align-items: flex-start; justify-content: space-between; gap: 10px; padding: 14px 14px 10px; border-bottom: 1px solid var(--border); }
      .drawer-head h2 { margin: 6px 0 0; font-size: .95rem; line-height: 1.35; }
      .drawer-body { display: flex; min-height: 0; flex: 1; flex-direction: column; gap: 10px; padding: 14px; overflow-y: auto; }
      .receipt-total { display: flex; flex-direction: column; gap: 2px; padding: 12px; border-radius: 10px; background: var(--navy-soft); }
      .receipt-total strong { font-size: 1.3rem; color: var(--navy); }
      .drawer dl { display: flex; flex-direction: column; gap: 6px; margin: 0; }
      .drawer dl div { display: flex; justify-content: space-between; gap: 10px; padding-bottom: 6px; border-bottom: 1px solid var(--border-subtle); font-size: .7rem; }
      .drawer dt { color: var(--muted); }
      .drawer dd { margin: 0; font-weight: 650; text-align: right; }
      .mono { font-family: ui-monospace, Menlo, monospace; font-size: .64rem; }
      .drawer-actions { display: flex; flex-wrap: wrap; gap: 6px; }
      @keyframes drawer-in { from { transform: translateX(24px); opacity: 0; } }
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
        .view-tools { width: 100%; }
        .row-card { grid-template-columns: auto minmax(0, 1fr); row-gap: 8px; }
        .amount-col { grid-column: 1 / -1; flex-direction: row-reverse; align-items: center; justify-content: space-between; padding-top: 7px; border-top: 1px solid var(--border-subtle); }
        h3 { white-space: normal; }
      }
    `,
  ],
})
export class PaymentsComponent implements OnDestroy {
  readonly svc = inject(PaymentsService);
  private readonly auth = inject(AuthService);

  // Correction : auth.role est un signal de chaîne, il était auparavant utilisé tel quel
  // comme booléen, donc tout rôle connecté voyait les actions de gestion.
  readonly isManager = computed(() => this.auth.role() === 'manager');
  readonly query = signal('');
  readonly statusFilter = signal<PaymentFilter>('all');
  readonly methodFilter = signal('all');
  readonly sortField = signal<SortField>('date');
  readonly sortDir = signal<SortDir>('desc');
  readonly receipt = signal<Payment | null>(null);
  readonly pendingPay = signal<Payment | null>(null);
  readonly toast = signal('');

  private toastTimer?: ReturnType<typeof setTimeout>;

  @ViewChild('search') private searchInput?: ElementRef<HTMLInputElement>;

  readonly filters: { id: PaymentFilter; label: string }[] = [
    { id: 'all', label: 'Tous' },
    { id: 'paid', label: 'Payés' },
    { id: 'pending', label: 'En attente' },
    { id: 'failed', label: 'Échoués' },
  ];

  readonly counts = computed(() => {
    const result: Record<PaymentFilter, number> = { all: 0, paid: 0, pending: 0, failed: 0 };
    for (const p of this.svc.payments()) {
      result.all++;
      result[p.status]++;
    }
    return result;
  });

  readonly stats = computed(() => {
    const s = {
      paid: { count: 0, total: 0 },
      pending: { count: 0, total: 0 },
      failed: { count: 0, total: 0 },
    };
    for (const p of this.svc.payments()) {
      s[p.status].count++;
      s[p.status].total += p.amount;
    }
    const all = s.paid.total + s.pending.total + s.failed.total;
    return { ...s, paidShare: all ? Math.round((s.paid.total / all) * 100) : 0 };
  });

  readonly methods = computed(() => {
    const map = new Map<string, number>();
    for (const p of this.svc.payments()) {
      map.set(p.method, (map.get(p.method) ?? 0) + (p.status === 'paid' ? p.amount : 0));
    }
    const list = [...map.entries()].sort((a, b) => b[1] - a[1]);
    const max = list[0]?.[1] || 1;
    return list.map(([method, paid]) => ({ method, paid, pct: Math.round((paid / max) * 100) }));
  });

  readonly displayed = computed(() => {
    const status = this.statusFilter();
    const method = this.methodFilter();
    const q = this.query().trim().toLocaleLowerCase();
    const field = this.sortField();
    const factor = this.sortDir() === 'asc' ? 1 : -1;
    return this.svc
      .payments()
      .filter(
        (p) =>
          (status === 'all' || p.status === status) &&
          (method === 'all' || p.method === method) &&
          (!q || [p.student, p.course, p.method].join(' ').toLocaleLowerCase().includes(q)),
      )
      .sort((a, b) => {
        const va = field === 'amount' ? a.amount : a.dateIso;
        const vb = field === 'amount' ? b.amount : b.dateIso;
        return (va === vb ? 0 : va > vb ? 1 : -1) * factor;
      });
  });

  readonly displayedTotal = computed(() => this.displayed().reduce((sum, p) => sum + p.amount, 0));
  readonly isFiltered = computed(
    () => !!this.query().trim() || this.statusFilter() !== 'all' || this.methodFilter() !== 'all',
  );

  @HostListener('document:keydown', ['$event'])
  onKey(event: KeyboardEvent): void {
    if (event.key === 'Escape') {
      if (this.pendingPay()) this.pendingPay.set(null);
      else this.receipt.set(null);
      return;
    }
    if (event.repeat || event.ctrlKey || event.metaKey || event.altKey || isTypingTarget(event.target) || this.pendingPay()) return;
    if (event.key === '/') {
      event.preventDefault();
      this.searchInput?.nativeElement.focus();
    }
  }

  ngOnDestroy(): void {
    clearTimeout(this.toastTimer);
  }

  fmt(value: number): string {
    return money.format(value);
  }

  statusLabel(status: Payment['status']): string {
    return STATUS_LABEL[status];
  }

  setQuery(event: Event): void {
    this.query.set((event.target as HTMLInputElement).value);
  }
  setMethod(event: Event): void {
    this.methodFilter.set((event.target as HTMLSelectElement).value);
  }
  setSortField(event: Event): void {
    this.sortField.set((event.target as HTMLSelectElement).value as SortField);
    this.sortDir.set('desc');
  }
  toggleDir(): void {
    this.sortDir.update((d) => (d === 'asc' ? 'desc' : 'asc'));
  }
  resetFilters(): void {
    this.query.set('');
    this.statusFilter.set('all');
    this.methodFilter.set('all');
  }

  markPaidConfirmed(): void {
    const p = this.pendingPay();
    if (!p) return;
    this.svc.markPaid(p.id);
    this.pendingPay.set(null);
    this.notify(`${p.student} — paiement de ${this.fmt(p.amount)} TND enregistré.`);
  }

  retry(p: Payment): void {
    this.svc.retry(p.id);
    this.notify(`${p.student} — paiement remis en attente.`);
  }

  async copyReceipt(p: Payment): Promise<void> {
    const text = [
      'Reçu de paiement',
      `Étudiant : ${p.student}`,
      `Formation : ${p.course}`,
      `Montant : ${this.fmt(p.amount)} TND`,
      `Date : ${p.date}`,
      `Méthode : ${p.method}`,
      `Référence : ${p.id}`,
    ].join('\n');
    try {
      await navigator.clipboard.writeText(text);
      this.notify('Reçu copié.');
    } catch {
      this.notify('Copie impossible dans ce navigateur.');
    }
  }

  exportCsv(): void {
    const rows = [
      ['Étudiant', 'Formation', 'Montant (TND)', 'Date', 'Méthode', 'Statut'],
      ...this.displayed().map((p) => [p.student, p.course, String(p.amount), p.date, p.method, STATUS_LABEL[p.status]]),
    ];
    downloadCsv('paiements.csv', rows);
    this.notify(`${rows.length - 1} paiement(s) exporté(s).`);
  }

  private notify(message: string): void {
    clearTimeout(this.toastTimer);
    this.toast.set(message);
    this.toastTimer = setTimeout(() => this.toast.set(''), 2400);
  }
}