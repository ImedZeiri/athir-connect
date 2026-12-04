import { Component, computed, inject, signal } from '@angular/core';
import { RegistrationsService, RegistrationFilter, Registration } from '../../../core/services/registrations.service';
import { AuthService } from '../../../core/services/auth.service';

@Component({
  selector: 'app-registrations',
  standalone: true,
  imports: [],
  template: `
    <div class="page-wrap">
      <header class="page-header">
        <div>
          <h2>Inscriptions</h2>
          <p>{{ displayed().length }} inscription{{ displayed().length > 1 ? 's' : '' }}</p>
        </div>
        @if (isManager()) {
          <button class="btn-primary" (click)="openForm()">
            <svg viewBox="0 0 20 20" aria-hidden="true"><path d="M10 4v12M4 10h12"/></svg>
            Nouvelle inscription
          </button>
        }
      </header>

      <!-- Filtres statut -->
      <div class="filters">
        @for (f of filters; track f.id) {
          <button class="filter-btn" [class.active]="statusFilter() === f.id" (click)="statusFilter.set(f.id)">
            {{ f.label }} ({{ svc.countByStatus(f.id) }})
          </button>
        }
      </div>

      <div class="table-wrap">
        <div class="table-head">
          <span>Étudiant</span>
          @if (isManager()) { <span>Email</span> }
          <span>Formation</span>
          <span>Date</span>
          <span>Statut</span>
          @if (isManager()) { <span>Actions</span> }
        </div>

        @for (r of displayed(); track r.id) {
          <div class="table-row">
            <span class="student-cell">
              <span class="mini-avatar">{{ r.avatar }}</span>
              {{ r.student }}
            </span>
            @if (isManager()) { <span class="email">{{ r.email }}</span> }
            <span>{{ r.course }}</span>
            <span>{{ r.date }}</span>
            <span class="badge" [class]="r.status">
              {{ statusLabel(r.status) }}
            </span>
            @if (isManager()) {
              <span class="row-actions">
                @if (r.status === 'pending') {
                  <button class="action-btn confirm" (click)="activate(r)" title="Valider">✓</button>
                }
                @if (r.status !== 'cancelled') {
                  <button class="action-btn cancel" (click)="confirmCancel(r)" title="Annuler">✕</button>
                }
              </span>
            }
          </div>
        } @empty {
          <div class="empty-row">Aucune inscription pour ce filtre.</div>
        }
      </div>
    </div>

    <!-- Dialog confirmation annulation -->
    @if (pendingCancel()) {
      <div class="backdrop" (click)="pendingCancel.set(null)">
        <div class="dialog" (click)="$event.stopPropagation()">
          <h3>Annuler l'inscription ?</h3>
          <p>{{ pendingCancel()!.student }} — {{ pendingCancel()!.course }}</p>
          <div class="dialog-actions">
            <button class="btn-ghost" (click)="pendingCancel.set(null)">Retour</button>
            <button class="btn-danger" (click)="cancelConfirmed()">Confirmer l'annulation</button>
          </div>
        </div>
      </div>
    }

    @if (toast()) {
      <div class="toast">{{ toast() }}</div>
    }
  `,
  styles: [`
    :host { --teal: #19403c; --danger: #b91c1c; }
    .page-wrap { padding: 28px 32px; display: flex; flex-direction: column; gap: 20px; }
    .page-header {
      display: flex; align-items: center; justify-content: space-between; flex-wrap: wrap; gap: 12px;
      h2 { margin: 0 0 2px; font-size: 1.2rem; font-weight: 800; color: var(--teal); }
      p  { margin: 0; font-size: .8rem; color: #667781; }
    }
    .btn-primary {
      display: inline-flex; align-items: center; gap: 6px;
      padding: 9px 16px; border: none; border-radius: 10px;
      background: var(--teal); color: #fff; font-size: .82rem; font-weight: 700; cursor: pointer;
      svg { width: 14px; height: 14px; fill: none; stroke: currentColor; stroke-width: 2; stroke-linecap: round; }
      &:hover { background: #0f2e2a; }
    }
    .filters { display: flex; gap: 6px; flex-wrap: wrap; }
    .filter-btn {
      padding: 6px 14px; border: 1px solid #d4d9e8; border-radius: 999px;
      background: transparent; color: #4a5878; font-size: .78rem; font-weight: 600; cursor: pointer;
      transition: all .15s;
      &.active { background: var(--teal); color: #fff; border-color: var(--teal); }
    }
    .table-wrap { background: #fff; border-radius: 16px; box-shadow: 0 2px 8px rgb(0 0 0 / 5%); overflow: hidden; }
    .table-head, .table-row {
      display: grid;
      grid-template-columns: 1.6fr 1.6fr 1.4fr .9fr .8fr .6fr;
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
    .email { font-size: .75rem; color: #667781; }
    .badge {
      display: inline-block; padding: 3px 9px; border-radius: 999px; font-size: .68rem; font-weight: 700;
      &.active    { background: #d4f5e2; color: #0b6b3a; }
      &.pending   { background: #fef3cd; color: #856404; }
      &.cancelled { background: #fee2e2; color: #b91c1c; }
    }
    .row-actions { display: flex; gap: 4px; }
    .action-btn {
      width: 28px; height: 28px; border-radius: 6px; border: 1px solid #e0e6ef;
      background: transparent; cursor: pointer; font-size: .8rem;
      display: grid; place-items: center; transition: background .15s;
      &.confirm { color: #0b6b3a; &:hover { background: #d4f5e2; } }
      &.cancel  { color: #b91c1c; &:hover { background: #fee2e2; } }
    }
    .empty-row { padding: 24px; text-align: center; color: #8696a0; font-size: .82rem; }
    .backdrop {
      position: fixed; inset: 0; z-index: 100; background: rgb(0 0 0 / 40%);
      display: grid; place-items: center; padding: 16px;
    }
    .dialog {
      background: #fff; border-radius: 14px; padding: 24px; width: min(100%, 380px);
      box-shadow: 0 20px 50px rgb(0 0 0 / 20%);
      h3 { margin: 0 0 8px; font-size: 1rem; color: #1a2e2b; }
      p  { margin: 0; font-size: .82rem; color: #667781; }
    }
    .dialog-actions { display: flex; justify-content: flex-end; gap: 8px; margin-top: 20px; }
    .btn-ghost {
      padding: 8px 16px; border: 1px solid #d4d9e8; border-radius: 8px;
      background: transparent; color: #4a5878; font-size: .82rem; font-weight: 600; cursor: pointer;
      &:hover { background: #f0f4f3; }
    }
    .btn-danger {
      padding: 8px 16px; border: none; border-radius: 8px;
      background: var(--danger); color: #fff; font-size: .82rem; font-weight: 700; cursor: pointer;
      &:hover { background: #991b1b; }
    }
    .toast {
      position: fixed; z-index: 200; right: 18px; bottom: 18px;
      padding: 10px 16px; border-radius: 8px; background: #1d304b; color: #fff;
      font-size: .78rem; box-shadow: 0 12px 30px #14203844;
    }
    @media (max-width: 900px) {
      .page-wrap { padding: 20px 16px; }
      .table-head, .table-row { grid-template-columns: 1.4fr 1.2fr .8fr .7fr; }
      .table-head span:nth-child(2), .table-head span:nth-child(4),
      .table-row  span:nth-child(2), .table-row  span:nth-child(4) { display: none; }
    }
  `]
})
export class RegistrationsComponent {
  readonly svc  = inject(RegistrationsService);
  private readonly auth = inject(AuthService);

  readonly isManager = computed(() => this.auth.role() === 'manager');
  readonly statusFilter = signal<RegistrationFilter>('all');
  readonly pendingCancel = signal<Registration | null>(null);
  readonly toast = signal('');
  private toastTimer?: ReturnType<typeof setTimeout>;

  readonly filters: { id: RegistrationFilter; label: string }[] = [
    { id: 'all',       label: 'Toutes'     },
    { id: 'active',    label: 'Actives'    },
    { id: 'pending',   label: 'En attente' },
    { id: 'cancelled', label: 'Annulées'   },
  ];

  readonly displayed = computed(() => {
    const f = this.statusFilter();
    return this.svc.registrations().filter(r => f === 'all' || r.status === f);
  });

  statusLabel(status: Registration['status']): string {
    return { active: 'Actif', pending: 'En attente', cancelled: 'Annulé' }[status];
  }

  activate(r: Registration): void {
    this.svc.updateStatus(r.id, 'active');
    this.notify(`${r.student} — inscription validée.`);
  }

  confirmCancel(r: Registration): void {
    this.pendingCancel.set(r);
  }

  cancelConfirmed(): void {
    const r = this.pendingCancel();
    if (!r) return;
    this.svc.updateStatus(r.id, 'cancelled');
    this.pendingCancel.set(null);
    this.notify(`${r.student} — inscription annulée.`);
  }

  openForm(): void {
    this.notify('Formulaire de nouvelle inscription — à connecter à une route ou un modal.');
  }

  private notify(msg: string): void {
    clearTimeout(this.toastTimer);
    this.toast.set(msg);
    this.toastTimer = setTimeout(() => this.toast.set(''), 2400);
  }
}
