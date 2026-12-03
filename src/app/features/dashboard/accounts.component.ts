import { Component } from '@angular/core';

interface Account {
  id: string;
  name: string;
  avatar: string;
  email: string;
  role: 'student' | 'teacher';
  joinDate: string;
  status: 'active' | 'inactive';
  courses: number;
}

@Component({
  selector: 'app-accounts',
  standalone: true,
  imports: [],
  template: `
    <div class="page-wrap">
      <header class="page-header">
        <div>
          <h2>Comptes</h2>
          <p>{{ accounts.length }} utilisateurs enregistrés</p>
        </div>
        <button class="btn-primary">
          <svg viewBox="0 0 20 20" aria-hidden="true"><path d="M10 4v12M4 10h12"/></svg>
          Ajouter un compte
        </button>
      </header>

      <div class="filters">
        <button class="filter-btn" [class.active]="filter === 'all'"     (click)="filter = 'all'">Tous ({{ accounts.length }})</button>
        <button class="filter-btn" [class.active]="filter === 'student'" (click)="filter = 'student'">Étudiants ({{ countRole('student') }})</button>
        <button class="filter-btn" [class.active]="filter === 'teacher'" (click)="filter = 'teacher'">Enseignants ({{ countRole('teacher') }})</button>
      </div>

      <div class="accounts-grid">
        @for (a of filtered(); track a.id) {
          <div class="account-card">
            <div class="card-head">
              <span class="avatar">{{ a.avatar }}</span>
              <span class="status-dot" [class.active]="a.status === 'active'"></span>
            </div>
            <strong>{{ a.name }}</strong>
            <span class="email">{{ a.email }}</span>
            <div class="card-meta">
              <span class="role-badge" [class]="a.role">
                {{ a.role === 'student' ? 'Étudiant' : 'Enseignant' }}
              </span>
              <span class="courses-count">{{ a.courses }} cours</span>
            </div>
            <span class="join-date">Inscrit le {{ a.joinDate }}</span>
            <div class="card-actions">
              <button class="btn-ghost">Voir profil</button>
              <button class="btn-icon" title="Désactiver">⚙️</button>
            </div>
          </div>
        }
      </div>
    </div>
  `,
  styles: [`
    :host { --teal: #19403c; --coral: #be644d; }
    .page-wrap { padding: 28px 32px; display: flex; flex-direction: column; gap: 24px; }
    .page-header {
      display: flex; align-items: center; justify-content: space-between;
      h2 { margin: 0 0 2px; font-size: 1.2rem; font-weight: 800; color: var(--teal); }
      p  { margin: 0; font-size: .8rem; color: #667781; }
    }
    .btn-primary {
      display: inline-flex; align-items: center; gap: 6px;
      padding: 9px 16px; border: none; border-radius: 10px;
      background: var(--teal); color: #fff; font-size: .82rem; font-weight: 700; cursor: pointer;
      svg { width: 14px; height: 14px; fill: none; stroke: currentColor; stroke-width: 2; stroke-linecap: round; }
    }
    .filters { display: flex; gap: 6px; }
    .filter-btn {
      padding: 6px 14px; border: 1px solid #d4d9e8; border-radius: 999px;
      background: transparent; color: #4a5878; font-size: .78rem; font-weight: 600; cursor: pointer;
      transition: all .15s;
      &.active { background: var(--teal); color: #fff; border-color: var(--teal); }
    }
    .accounts-grid {
      display: grid; grid-template-columns: repeat(auto-fill, minmax(220px, 1fr)); gap: 16px;
    }
    .account-card {
      background: #fff; border-radius: 16px; padding: 20px;
      box-shadow: 0 2px 8px rgb(0 0 0 / 5%);
      display: flex; flex-direction: column; gap: 6px;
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
    .card-meta { display: flex; align-items: center; gap: 8px; margin-top: 4px; }
    .role-badge {
      padding: 2px 8px; border-radius: 999px; font-size: .68rem; font-weight: 700;
      &.student { background: #dbeafe; color: #1d4ed8; }
      &.teacher { background: #d4f5e2; color: #0b6b3a; }
    }
    .courses-count { font-size: .72rem; color: #8696a0; }
    .join-date { font-size: .7rem; color: #8696a0; }
    .card-actions { display: flex; align-items: center; gap: 8px; margin-top: 8px; }
    .btn-ghost {
      flex: 1; padding: 7px 0; border: 1px solid #d4d9e8; border-radius: 8px;
      background: transparent; color: #4a5878; font-size: .76rem; font-weight: 600; cursor: pointer;
      &:hover { background: #f0f4f3; }
    }
    .btn-icon {
      width: 32px; height: 32px; border: 1px solid #eef2f1; border-radius: 8px;
      background: transparent; cursor: pointer; font-size: .8rem;
      display: grid; place-items: center;
      &:hover { background: #f0f4f3; }
    }
    @media (max-width: 680px) {
      .page-wrap { padding: 20px 16px; }
      .accounts-grid { grid-template-columns: 1fr 1fr; }
    }
  `]
})
export class AccountsComponent {
  filter: 'all' | 'student' | 'teacher' = 'all';

  readonly accounts: Account[] = [
    { id: 'U1', name: 'Amira Bensalem',  avatar: 'AB', email: 'amira@athir.tn',   role: 'student', joinDate: '5 jan. 2025',  status: 'active',   courses: 3 },
    { id: 'U2', name: 'Karim Trabelsi',  avatar: 'KT', email: 'karim@athir.tn',   role: 'student', joinDate: '6 jan. 2025',  status: 'active',   courses: 2 },
    { id: 'U3', name: 'Lina Gharbi',     avatar: 'LG', email: 'lina@gmail.com',   role: 'student', joinDate: '7 jan. 2025',  status: 'active',   courses: 1 },
    { id: 'U4', name: 'Omar Jebali',     avatar: 'OJ', email: 'omar@gmail.com',   role: 'student', joinDate: '8 jan. 2025',  status: 'inactive', courses: 1 },
    { id: 'U5', name: 'Sara Bouaziz',    avatar: 'SB', email: 'sara@gmail.com',   role: 'student', joinDate: '9 jan. 2025',  status: 'active',   courses: 2 },
    { id: 'U6', name: 'Mehdi Ferchichi', avatar: 'MF', email: 'mehdi@gmail.com',  role: 'student', joinDate: '10 jan. 2025', status: 'inactive', courses: 1 },
    { id: 'U7', name: 'Sonia Mansouri',  avatar: 'SM', email: 'sonia@athir.tn',   role: 'teacher', joinDate: '1 jan. 2025',  status: 'active',   courses: 3 },
    { id: 'U8', name: 'Yassine Hamdi',   avatar: 'YH', email: 'yassine@athir.tn', role: 'teacher', joinDate: '1 jan. 2025',  status: 'active',   courses: 2 },
  ];

  filtered(): Account[] {
    if (this.filter === 'all') return this.accounts;
    return this.accounts.filter(a => a.role === this.filter);
  }

  countRole(role: string): number {
    return this.accounts.filter(a => a.role === role).length;
  }
}
