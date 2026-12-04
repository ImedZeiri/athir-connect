import { Component, computed, inject, signal } from '@angular/core';
import { PaymentsService, PaymentFilter, SortField, SortDir } from '../../../core/services/payments.service';
import { AuthService } from '../../../core/services/auth.service';

@Component({
  selector: 'app-payments',
  standalone: true,
  imports: [],
  template: `
    <div class="page-wrap">
      <header class="page-header">
        <div>
          <h2>Paiements</h2>
          <p>Suivi des transactions</p>
        </div>
        <div class="header-stats">
          <div class="stat-pill green">✓ {{ svc.countPaid() }} payés · {{ svc.totalPaid() }} TND</div>
          <div class="stat-pill orange">⏳ {{ svc.countPending() }} en attente · {{ svc.totalPending() }} TND</div>
        </div>
      </header>

      <!-- Filtres -->
      <div class="filters">
        @for (f of filters; track f.id) {
          <button class="filter-btn" [class.active]="statusFilter() === f.id" (click)="statusFilter.set(f.id)">
            {{ f.label }}
          </button>
        }
        <div class="sort-group">
          <button class="sort-btn" [class.active]="sortField() === 'date'" (click)="toggleSort('date')">
            Date {{ sortField() === 'date' ? (sortDir() === 'asc' ? '↑' : '↓') : '' }}
          </button>
          <button class="sort-btn" [class.active]="sortField() === 'amount'" (click)="toggleSort('amount')">
            Montant {{ sortField() === 'amount' ? (sortDir() === 'asc' ? '↑' : '↓') : '' }}
          </button>
        </div>
      </div>

      <div class="table-wrap">
        <div class="table-head">
          <span>Étudiant</span>
          <span>Formation</span>
          <span>Montant</span>
          <span>Date</span>
          <span>Méthode</span>
          <span>Statut</span>
          @if (isManager()) { <span>Actions</span> }
        </div>

        @for (p of displayed(); track p.id) {
          <div class="table-row">
            <span class="student-cell">
              <span class="mini-avatar">{{ p.avatar }}</span>
              {{ p.student }}
            </span>
            <span>{{ p.course }}</span>
            <span class="amount">{{ p.amount }} TND</span>
            <span>{{ p.date }}</span>
            <span>{{ p.method }}</span>
            <span class="badge" [class]="p.status">
              {{ p.status === 'paid' ? 'Payé' : p.status === 'pending' ? 'En attente' : 'Échoué' }}
            </span>
            @if (isManager()) {
              <span class="row-actions">
                @if (p.status === 'pending') {
                  <button class="action-btn confirm" (click)="markPaid(p.id)" title="Marquer payé">✓</button>
                }
                @if (p.status === 'failed') {
                  <button class="action-btn retry" (click)="retry(p.id)" title="Relancer">↺</button>
                }
                @if (p.status === 'paid') {
                  <button class="action-btn receipt" (click)="viewReceipt(p)" title="Voir reçu">🧾</button>
                }
              </span>
            }
          </div>
        } @empty {
          <div class="empty-row">Aucun paiement pour ce filtre.</div>
        }
      </div>
    </div>

    @if (toast()) {
      <div class="toast">{{ toast() }}</div>
    }
  `,
  styles: [`
    :host { --teal: #19403c; }
    .page-wrap { padding: 28px 32px; display: flex; flex-direction: column; gap: 20px; }
    .page-header {
      display: flex; align-items: center; justify-content: space-between; flex-wrap: wrap; gap: 12px;
      h2 { margin: 0 0 2px; font-size: 1.2rem; font-weight: 800; color: var(--teal); }
      p  { margin: 0; font-size: .8rem; color: #667781; }
    }
    .header-stats { display: flex; gap: 8px; flex-wrap: wrap; }
    .stat-pill {
      padding: 5px 12px; border-radius: 999px; font-size: .75rem; font-weight: 700;
      &.green  { background: #d4f5e2; color: #0b6b3a; }
      &.orange { background: #fef3cd; color: #856404; }
    }
    .filters { display: flex; align-items: center; gap: 6px; flex-wrap: wrap; }
    .filter-btn {
      padding: 6px 14px; border: 1px solid #d4d9e8; border-radius: 999px;
      background: transparent; color: #4a5878; font-size: .78rem; font-weight: 600; cursor: pointer;
      transition: all .15s;
      &.active { background: var(--teal); color: #fff; border-color: var(--teal); }
    }
    .sort-group { display: flex; gap: 4px; margin-left: auto; }
    .sort-btn {
      padding: 5px 11px; border: 1px solid #d4d9e8; border-radius: 8px;
      background: transparent; color: #4a5878; font-size: .75rem; font-weight: 600; cursor: pointer;
      &.active { background: #eef2f8; color: var(--teal); border-color: #b0bdd4; }
    }
    .table-wrap { background: #fff; border-radius: 16px; box-shadow: 0 2px 8px rgb(0 0 0 / 5%); overflow: hidden; }
    .table-head, .table-row {
      display: grid;
      grid-template-columns: 1.8fr 1.6fr .8fr .9fr .9fr .8fr .7fr;
      align-items: center; gap: 12px; padding: 12px 20px;
    }
    .table-head {
      font-size: .7rem; font-weight: 700; color: #8696a0;
      text-transform: uppercase; letter-spacing: .05em;
      border-bottom: 1px solid #eef2f1; background: #fafbfe;
    }
    .table-row {
      font-size: .8rem; color: #3a5250;
      border-bottom: 1px solid #f4f7f6;
      &:last-child { border-bottom: none; }
      &:hover { background: #f8faf9; }
    }
    .student-cell { display: flex; align-items: center; gap: 8px; font-weight: 600; }
    .mini-avatar {
      width: 28px; height: 28px; border-radius: 50%;
      background: var(--teal); color: #fff;
      font-size: .62rem; font-weight: 700;
      display: grid; place-items: center; flex-shrink: 0;
    }
    .amount { font-weight: 700; color: var(--teal); }
    .badge {
      display: inline-block; padding: 3px 9px; border-radius: 999px; font-size: .68rem; font-weight: 700;
      &.paid    { background: #d4f5e2; color: #0b6b3a; }
      &.pending { background: #fef3cd; color: #856404; }
      &.failed  { background: #fee2e2; color: #b91c1c; }
    }
    .row-actions { display: flex; gap: 4px; }
    .action-btn {
      width: 28px; height: 28px; border-radius: 6px; border: 1px solid #e0e6ef;
      background: transparent; cursor: pointer; font-size: .8rem;
      display: grid; place-items: center; transition: background .15s;
      &.confirm { color: #0b6b3a; &:hover { background: #d4f5e2; } }
      &.retry   { color: #856404; &:hover { background: #fef3cd; } }
      &.receipt { &:hover { background: #f0f4f3; } }
    }
    .empty-row { padding: 24px; text-align: center; color: #8696a0; font-size: .82rem; }
    .toast {
      position: fixed; z-index: 50; right: 18px; bottom: 18px;
      padding: 10px 16px; border-radius: 8px; background: #1d304b; color: #fff;
      font-size: .78rem; box-shadow: 0 12px 30px #14203844;
    }
    @media (max-width: 900px) {
      .page-wrap { padding: 20px 16px; }
      .table-head, .table-row { grid-template-columns: 1.4fr 1.2fr .8fr .8fr; }
      .table-head span:nth-child(4), .table-head span:nth-child(5), .table-head span:nth-child(7),
      .table-row  span:nth-child(4), .table-row  span:nth-child(5), .table-row  span:nth-child(7) { display: none; }
    }
  `]
})
export class PaymentsComponent {
  readonly svc  = inject(PaymentsService);
  private readonly auth = inject(AuthService);

  readonly isManager = this.auth.role;
  readonly statusFilter = signal<PaymentFilter>('all');
  readonly sortField = signal<SortField>('date');
  readonly sortDir   = signal<SortDir>('desc');
  readonly toast     = signal('');
  private toastTimer?: ReturnType<typeof setTimeout>;

  readonly filters: { id: PaymentFilter; label: string }[] = [
    { id: 'all',     label: 'Tous'        },
    { id: 'paid',    label: 'Payés'       },
    { id: 'pending', label: 'En attente'  },
    { id: 'failed',  label: 'Échoués'     },
  ];

  readonly displayed = computed(() => {
    const f = this.statusFilter();
    const field = this.sortField();
    const dir = this.sortDir();
    return this.svc.payments()
      .filter(p => f === 'all' || p.status === f)
      .slice()
      .sort((a, b) => {
        const va = field === 'amount' ? a.amount : a.dateIso;
        const vb = field === 'amount' ? b.amount : b.dateIso;
        return dir === 'asc' ? (va > vb ? 1 : -1) : (va < vb ? 1 : -1);
      });
  });

  toggleSort(field: SortField): void {
    if (this.sortField() === field) {
      this.sortDir.update(d => d === 'asc' ? 'desc' : 'asc');
    } else {
      this.sortField.set(field);
      this.sortDir.set('desc');
    }
  }

  markPaid(id: string): void {
    this.svc.markPaid(id);
    this.notify('Paiement marqué comme payé.');
  }

  retry(id: string): void {
    this.svc.retry(id);
    this.notify('Paiement remis en attente.');
  }

  viewReceipt(p: { student: string; course: string; amount: number; date: string }): void {
    this.notify(`Reçu : ${p.student} — ${p.course} — ${p.amount} TND (${p.date})`);
  }

  private notify(msg: string): void {
    clearTimeout(this.toastTimer);
    this.toast.set(msg);
    this.toastTimer = setTimeout(() => this.toast.set(''), 2400);
  }
}
