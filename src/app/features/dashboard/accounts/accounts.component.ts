import { Component, computed, inject, signal } from '@angular/core';
import { AccountsService, AccountFilter, Account } from '../../../core/services/accounts.service';
import { AuthService } from '../../../core/services/auth.service';

@Component({
  selector: 'app-accounts',
  standalone: true,
  imports: [],
  template: `
    <div class="page-wrap">
      <header class="page-header">
        <div>
          <h2>Comptes</h2>
          <p>{{ filtered().length }} utilisateur{{ filtered().length > 1 ? 's' : '' }}</p>
        </div>
        @if (isManager()) {
          <button class="btn-primary" (click)="openAddForm()">
            <svg viewBox="0 0 20 20" aria-hidden="true"><path d="M10 4v12M4 10h12"/></svg>
            Ajouter un compte
          </button>
        }
      </header>

      <!-- Recherche -->
      <label class="search-box">
        <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="m21 21-4.3-4.3"/></svg>
        <input
          type="search"
          placeholder="Rechercher par nom ou email…"
          aria-label="Rechercher un compte"
          [value]="query()"
          (input)="query.set($any($event.target).value)"
        />
      </label>

      <!-- Filtres rôle -->
      <div class="filters">
        <button class="filter-btn" [class.active]="roleFilter() === 'all'"     (click)="roleFilter.set('all')">
          Tous ({{ svc.countRole('all') }})
        </button>
        <button class="filter-btn" [class.active]="roleFilter() === 'student'" (click)="roleFilter.set('student')">
          Étudiants ({{ svc.countRole('student') }})
        </button>
        <button class="filter-btn" [class.active]="roleFilter() === 'teacher'" (click)="roleFilter.set('teacher')">
          Enseignants ({{ svc.countRole('teacher') }})
        </button>
      </div>

      <div class="accounts-grid">
        @for (a of filtered(); track a.id) {
          <div class="account-card" [class.inactive]="a.status === 'inactive'">
            <div class="card-head">
              <span class="avatar">{{ a.avatar }}</span>
              <span class="status-dot" [class.active]="a.status === 'active'" [title]="a.status === 'active' ? 'Actif' : 'Inactif'"></span>
            </div>
            <strong>{{ a.name }}</strong>
            <span class="email">{{ a.email }}</span>
            <div class="card-meta">
              <span class="role-badge" [class]="a.role">
                {{ a.role === 'student' ? 'Étudiant' : 'Enseignant' }}
              </span>
              @if (a.status === 'inactive') {
                <span class="inactive-badge">Inactif</span>
              }
              <span class="courses-count">{{ a.courses }} cours</span>
            </div>
            <span class="join-date">Inscrit le {{ a.joinDate }}</span>
            <div class="card-actions">
              <button class="btn-ghost" (click)="viewProfile(a)">Voir profil</button>
              @if (isManager()) {
                <button
                  class="btn-toggle"
                  [class.deactivate]="a.status === 'active'"
                  [title]="a.status === 'active' ? 'Désactiver' : 'Réactiver'"
                  (click)="toggleStatus(a)"
                >
                  {{ a.status === 'active' ? '⏸' : '▶' }}
                </button>
              }
            </div>
          </div>
        } @empty {
          <div class="empty-state">Aucun compte ne correspond à votre recherche.</div>
        }
      </div>
    </div>

    <!-- Dialog confirmation toggle -->
    @if (pendingToggle()) {
      <div class="backdrop" (click)="pendingToggle.set(null)">
        <div class="dialog" (click)="$event.stopPropagation()">
          <h3>{{ pendingToggle()!.status === 'active' ? 'Désactiver' : 'Réactiver' }} ce compte ?</h3>
          <p>{{ pendingToggle()!.name }} — {{ pendingToggle()!.email }}</p>
          <div class="dialog-actions">
            <button class="btn-ghost" (click)="pendingToggle.set(null)">Annuler</button>
            <button class="btn-confirm" (click)="toggleConfirmed()">Confirmer</button>
          </div>
        </div>
      </div>
    }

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
    .btn-primary {
      display: inline-flex; align-items: center; gap: 6px;
      padding: 9px 16px; border: none; border-radius: 10px;
      background: var(--teal); color: #fff; font-size: .82rem; font-weight: 700; cursor: pointer;
      svg { width: 14px; height: 14px; fill: none; stroke: currentColor; stroke-width: 2; stroke-linecap: round; }
      &:hover { background: #0f2e2a; }
    }
    .search-box {
      display: flex; align-items: center; gap: 8px; height: 36px; padding: 0 12px;
      border: 1px solid #d4d9e8; border-radius: 10px; background: #fff;
      transition: border-color .15s, box-shadow .15s;
      svg { width: 15px; height: 15px; fill: none; stroke: #8696a0; stroke-width: 2; stroke-linecap: round; flex-shrink: 0; }
      input { flex: 1; border: 0; outline: 0; background: transparent; font: inherit; font-size: .82rem; color: #3a5250; }
      &:focus-within { border-color: #4a9e8a; box-shadow: 0 0 0 3px #19403c22; }
    }
    .filters { display: flex; gap: 6px; flex-wrap: wrap; }
    .filter-btn {
      padding: 6px 14px; border: 1px solid #d4d9e8; border-radius: 999px;
      background: transparent; color: #4a5878; font-size: .78rem; font-weight: 600; cursor: pointer;
      transition: all .15s;
      &.active { background: var(--teal); color: #fff; border-color: var(--teal); }
    }
    .accounts-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(220px, 1fr)); gap: 16px; }
    .account-card {
      background: #fff; border-radius: 16px; padding: 20px;
      box-shadow: 0 2px 8px rgb(0 0 0 / 5%);
      display: flex; flex-direction: column; gap: 6px;
      transition: box-shadow .2s;
      &:hover { box-shadow: 0 4px 16px rgb(0 0 0 / 10%); }
      &.inactive { opacity: .7; }
    }
    .card-head { position: relative; width: fit-content; margin-bottom: 4px; }
    .avatar {
      width: 48px; height: 48px; border-radius: 50%;
      background: linear-gradient(135deg, var(--teal), #2d6a63);
      color: #fff; font-size: .82rem; font-weight: 700;
      display: grid; place-items: center;
    }
    .status-dot {
      position: absolute; bottom: 1px; right: 1px;
      width: 10px; height: 10px; border-radius: 50%;
      border: 2px solid #fff; background: #d4d9e8;
      &.active { background: #22b36b; }
    }
    .account-card strong { font-size: .9rem; font-weight: 700; color: #1a2e2b; }
    .email { font-size: .72rem; color: #667781; }
    .card-meta { display: flex; align-items: center; gap: 6px; flex-wrap: wrap; margin-top: 4px; }
    .role-badge {
      padding: 2px 8px; border-radius: 999px; font-size: .68rem; font-weight: 700;
      &.student { background: #dbeafe; color: #1d4ed8; }
      &.teacher { background: #d4f5e2; color: #0b6b3a; }
    }
    .inactive-badge { padding: 2px 8px; border-radius: 999px; font-size: .68rem; font-weight: 700; background: #fee2e2; color: #b91c1c; }
    .courses-count { font-size: .72rem; color: #8696a0; }
    .join-date { font-size: .7rem; color: #8696a0; }
    .card-actions { display: flex; align-items: center; gap: 8px; margin-top: 8px; }
    .btn-ghost {
      flex: 1; padding: 7px 0; border: 1px solid #d4d9e8; border-radius: 8px;
      background: transparent; color: #4a5878; font-size: .76rem; font-weight: 600; cursor: pointer;
      &:hover { background: #f0f4f3; }
    }
    .btn-toggle {
      width: 32px; height: 32px; border: 1px solid #eef2f1; border-radius: 8px;
      background: transparent; cursor: pointer; font-size: .85rem;
      display: grid; place-items: center; transition: background .15s;
      &.deactivate:hover { background: #fee2e2; border-color: #f6d9cd; }
      &:not(.deactivate):hover { background: #d4f5e2; border-color: #a7e8c4; }
    }
    .empty-state { grid-column: 1 / -1; padding: 32px; text-align: center; color: #8696a0; font-size: .82rem; }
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
    .btn-confirm {
      padding: 8px 16px; border: none; border-radius: 8px;
      background: var(--teal); color: #fff; font-size: .82rem; font-weight: 700; cursor: pointer;
      &:hover { background: #0f2e2a; }
    }
    .toast {
      position: fixed; z-index: 200; right: 18px; bottom: 18px;
      padding: 10px 16px; border-radius: 8px; background: #1d304b; color: #fff;
      font-size: .78rem; box-shadow: 0 12px 30px #14203844;
    }
    @media (max-width: 680px) {
      .page-wrap { padding: 20px 16px; }
      .accounts-grid { grid-template-columns: 1fr 1fr; }
    }
  `]
})
export class AccountsComponent {
  readonly svc  = inject(AccountsService);
  private readonly auth = inject(AuthService);

  readonly isManager = computed(() => this.auth.role() === 'manager');
  readonly roleFilter = signal<AccountFilter>('all');
  readonly query = signal('');
  readonly pendingToggle = signal<Account | null>(null);
  readonly toast = signal('');
  private toastTimer?: ReturnType<typeof setTimeout>;

  readonly filtered = computed(() => {
    const role = this.roleFilter();
    const q = this.query().trim().toLowerCase();
    return this.svc.accounts().filter(a =>
      (role === 'all' || a.role === role) &&
      (!q || (a.name + ' ' + a.email).toLowerCase().includes(q))
    );
  });

  openAddForm(): void {
    this.notify('Formulaire ajout compte - a connecter.');
  }

  viewProfile(a: Account): void {
    this.notify('Profil de ' + a.name + ' - a connecter a une route.');
  }

  toggleStatus(a: Account): void {
    this.pendingToggle.set(a);
  }

  toggleConfirmed(): void {
    const a = this.pendingToggle();
    if (!a) return;
    this.svc.toggleStatus(a.id);
    const next = a.status === 'active' ? 'désactivé' : 'réactivé';
    this.pendingToggle.set(null);
    this.notify(`${a.name} — compte ${next}.`);
  }

  private notify(msg: string): void {
    clearTimeout(this.toastTimer);
    this.toast.set(msg);
    this.toastTimer = setTimeout(() => this.toast.set(''), 2400);
  }
}
