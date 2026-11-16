import { Component, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { AuthService } from '../../core/services/auth.service';

@Component({
  selector: 'app-dashboard-page',
  standalone: true,
  imports: [RouterLink],
  template: `
    <div class="dash-wrap">

      <!-- Sidebar -->
      <aside class="sidebar">
        <div class="sidebar-brand">
          <img src="assets/logo.jpg" alt="ATHIR CONNECT" width="40" height="40">
          <span>ATHIR</span>
        </div>

        <nav class="sidebar-nav">
          @if (role() === 'student') {
            <a class="nav-item active" href="#">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="3" width="7" height="7"/><rect x="14" y="3" width="7" height="7"/><rect x="14" y="14" width="7" height="7"/><rect x="3" y="14" width="7" height="7"/></svg>
              Tableau de bord
            </a>
            <a class="nav-item" href="#">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2 3h6a4 4 0 0 1 4 4v14a3 3 0 0 0-3-3H2z"/><path d="M22 3h-6a4 4 0 0 0-4 4v14a3 3 0 0 1 3-3h7z"/></svg>
              Mes cours
            </a>
            <a class="nav-item" href="#">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/></svg>
              Mes documents
            </a>
            <a class="nav-item" href="#">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07A19.5 19.5 0 0 1 4.69 12 19.79 19.79 0 0 1 1.61 3.4 2 2 0 0 1 3.6 1.22h3a2 2 0 0 1 2 1.72c.127.96.361 1.903.7 2.81a2 2 0 0 1-.45 2.11L7.91 8.96a16 16 0 0 0 6 6l.92-.92a2 2 0 0 1 2.11-.45c.907.339 1.85.573 2.81.7A2 2 0 0 1 21.73 16.92z"/></svg>
              Mon conseiller
            </a>
          }

          @if (role() === 'teacher') {
            <a class="nav-item active" href="#">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="3" width="7" height="7"/><rect x="14" y="3" width="7" height="7"/><rect x="14" y="14" width="7" height="7"/><rect x="3" y="14" width="7" height="7"/></svg>
              Tableau de bord
            </a>
            <a class="nav-item" href="#">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M23 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/></svg>
              Mes étudiants
            </a>
            <a class="nav-item" href="#">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2 3h6a4 4 0 0 1 4 4v14a3 3 0 0 0-3-3H2z"/><path d="M22 3h-6a4 4 0 0 0-4 4v14a3 3 0 0 1 3-3h7z"/></svg>
              Mes cours
            </a>
            <a class="nav-item" href="#">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="4" width="18" height="18" rx="2" ry="2"/><line x1="16" y1="2" x2="16" y2="6"/><line x1="8" y1="2" x2="8" y2="6"/><line x1="3" y1="10" x2="21" y2="10"/></svg>
              Planning
            </a>
          }

          @if (role() === 'manager') {
            <a class="nav-item active" href="#">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="3" width="7" height="7"/><rect x="14" y="3" width="7" height="7"/><rect x="14" y="14" width="7" height="7"/><rect x="3" y="14" width="7" height="7"/></svg>
              Tableau de bord
            </a>
            <a class="nav-item" href="#">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M23 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/></svg>
              Utilisateurs
            </a>
            <a class="nav-item" href="#">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><line x1="18" y1="20" x2="18" y2="10"/><line x1="12" y1="20" x2="12" y2="4"/><line x1="6" y1="20" x2="6" y2="14"/></svg>
              Statistiques
            </a>
            <a class="nav-item" href="#">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="3"/><path d="M19.07 4.93a10 10 0 0 1 0 14.14M4.93 4.93a10 10 0 0 0 0 14.14"/></svg>
              Paramètres
            </a>
          }
        </nav>

        <button class="sidebar-logout" (click)="auth.logout()">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><polyline points="16 17 21 12 16 7"/><line x1="21" y1="12" x2="9" y2="12"/></svg>
          Déconnexion
        </button>
      </aside>

      <!-- Main -->
      <main class="dash-main">

        <!-- Top bar -->
        <header class="dash-topbar">
          <div>
            <h2>Bonjour, {{ user()?.name }} 👋</h2>
            <p>{{ roleLabel() }}</p>
          </div>
          <div class="dash-avatar">{{ user()?.avatar }}</div>
        </header>

        <!-- Stats cards -->
        <section class="stats-grid">
          @for (card of statsCards(); track card.label) {
            <div class="stat-card">
              <span class="stat-icon" [style.background]="card.color + '22'" [style.color]="card.color">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" [innerHTML]="card.icon"></svg>
              </span>
              <div>
                <strong>{{ card.value }}</strong>
                <span>{{ card.label }}</span>
              </div>
            </div>
          }
        </section>

        <!-- Role-specific content -->
        @if (role() === 'student') {
          <section class="dash-section">
            <h3>Mes cours en cours</h3>
            <div class="course-list">
              @for (c of studentCourses; track c.name) {
                <div class="course-item">
                  <div class="course-info">
                    <strong>{{ c.name }}</strong>
                    <span>{{ c.teacher }}</span>
                  </div>
                  <div class="progress-wrap">
                    <div class="progress-bar" [style.width]="c.progress + '%'"></div>
                  </div>
                  <span class="progress-pct">{{ c.progress }}%</span>
                </div>
              }
            </div>
          </section>
        }

        @if (role() === 'teacher') {
          <section class="dash-section">
            <h3>Mes étudiants récents</h3>
            <div class="student-table">
              <div class="table-head">
                <span>Nom</span><span>Cours</span><span>Progression</span><span>Statut</span>
              </div>
              @for (s of teacherStudents; track s.name) {
                <div class="table-row">
                  <span class="student-name">
                    <span class="mini-avatar">{{ s.initials }}</span>{{ s.name }}
                  </span>
                  <span>{{ s.course }}</span>
                  <span>
                    <div class="progress-wrap sm">
                      <div class="progress-bar" [style.width]="s.progress + '%'"></div>
                    </div>
                  </span>
                  <span class="badge" [class]="s.status">{{ s.statusLabel }}</span>
                </div>
              }
            </div>
          </section>
        }

        @if (role() === 'manager') {
          <section class="dash-section">
            <h3>Activité récente</h3>
            <div class="activity-list">
              @for (a of managerActivity; track a.text) {
                <div class="activity-item">
                  <span class="activity-dot" [style.background]="a.color"></span>
                  <div>
                    <p>{{ a.text }}</p>
                    <small>{{ a.time }}</small>
                  </div>
                </div>
              }
            </div>
          </section>
        }

      </main>
    </div>
  `,
  styles: [`
    :host {
      --teal: #19403c;
      --coral: #be644d;
      --sidebar-w: 220px;
    }

    .dash-wrap {
      display: flex;
      min-height: 100dvh;
      background: #f0f4f3;
    }

    /* ── Sidebar ── */
    .sidebar {
      width: var(--sidebar-w);
      flex-shrink: 0;
      background: var(--teal);
      display: flex;
      flex-direction: column;
      padding: 20px 0;
      position: sticky;
      top: 0;
      height: 100dvh;
    }
    .sidebar-brand {
      display: flex;
      align-items: center;
      gap: 10px;
      padding: 0 18px 20px;
      border-bottom: 1px solid rgb(255 255 255 / 12%);
      img {
        width: 40px;
        height: 40px;
        border-radius: 50%;
        object-fit: cover;
        border: 2px solid rgb(255 255 255 / 40%);
      }
      span {
        color: #fff;
        font-weight: 800;
        font-size: .9rem;
        letter-spacing: .08em;
      }
    }
    .sidebar-nav {
      flex: 1;
      display: flex;
      flex-direction: column;
      gap: 2px;
      padding: 16px 10px;
    }
    .nav-item {
      display: flex;
      align-items: center;
      gap: 10px;
      padding: 9px 12px;
      border-radius: 10px;
      color: rgb(255 255 255 / 70%);
      font-size: .82rem;
      font-weight: 500;
      text-decoration: none;
      transition: background .18s, color .18s;
      svg { width: 16px; height: 16px; flex-shrink: 0; }
      &:hover { background: rgb(255 255 255 / 10%); color: #fff; }
      &.active { background: var(--coral); color: #fff; }
    }
    .sidebar-logout {
      display: flex;
      align-items: center;
      gap: 10px;
      margin: 0 10px;
      padding: 9px 12px;
      border: none;
      border-radius: 10px;
      background: rgb(255 255 255 / 8%);
      color: rgb(255 255 255 / 70%);
      font-size: .82rem;
      font-weight: 500;
      cursor: pointer;
      transition: background .18s, color .18s;
      svg { width: 16px; height: 16px; }
      &:hover { background: rgb(190 100 77 / 30%); color: #fff; }
    }

    /* ── Main ── */
    .dash-main {
      flex: 1;
      min-width: 0;
      display: flex;
      flex-direction: column;
      gap: 24px;
      padding: 28px 32px;
    }

    .dash-topbar {
      display: flex;
      align-items: center;
      justify-content: space-between;
      h2 { margin: 0 0 2px; font-size: 1.2rem; color: var(--teal); font-weight: 800; }
      p  { margin: 0; font-size: .8rem; color: #667781; }
    }
    .dash-avatar {
      width: 44px;
      height: 44px;
      border-radius: 50%;
      background: var(--coral);
      color: #fff;
      font-weight: 800;
      font-size: .88rem;
      display: grid;
      place-items: center;
    }

    /* ── Stats ── */
    .stats-grid {
      display: grid;
      grid-template-columns: repeat(auto-fill, minmax(160px, 1fr));
      gap: 16px;
    }
    .stat-card {
      background: #fff;
      border-radius: 14px;
      padding: 16px;
      display: flex;
      align-items: center;
      gap: 14px;
      box-shadow: 0 2px 8px rgb(0 0 0 / 5%);
      strong { display: block; font-size: 1.4rem; font-weight: 800; color: var(--teal); }
      span   { font-size: .72rem; color: #667781; }
    }
    .stat-icon {
      width: 42px;
      height: 42px;
      border-radius: 10px;
      display: grid;
      place-items: center;
      flex-shrink: 0;
      svg { width: 20px; height: 20px; }
    }

    /* ── Section ── */
    .dash-section {
      background: #fff;
      border-radius: 16px;
      padding: 20px 24px;
      box-shadow: 0 2px 8px rgb(0 0 0 / 5%);
      h3 { margin: 0 0 16px; font-size: .92rem; font-weight: 700; color: var(--teal); }
    }

    /* Courses */
    .course-list { display: flex; flex-direction: column; gap: 14px; }
    .course-item {
      display: grid;
      grid-template-columns: 1fr 120px 40px;
      align-items: center;
      gap: 12px;
    }
    .course-info {
      strong { display: block; font-size: .84rem; color: #1a2e2b; }
      span   { font-size: .72rem; color: #667781; }
    }
    .progress-wrap {
      height: 6px;
      background: #e8f0ef;
      border-radius: 999px;
      overflow: hidden;
      &.sm { height: 5px; }
    }
    .progress-bar {
      height: 100%;
      background: linear-gradient(90deg, var(--teal), var(--coral));
      border-radius: 999px;
      transition: width .6s ease;
    }
    .progress-pct { font-size: .72rem; font-weight: 700; color: var(--teal); text-align: right; }

    /* Teacher table */
    .student-table { display: flex; flex-direction: column; gap: 0; }
    .table-head, .table-row {
      display: grid;
      grid-template-columns: 1.6fr 1.2fr 1fr .7fr;
      align-items: center;
      gap: 12px;
      padding: 8px 4px;
    }
    .table-head {
      font-size: .7rem;
      font-weight: 700;
      color: #8696a0;
      text-transform: uppercase;
      letter-spacing: .05em;
      border-bottom: 1px solid #eef2f1;
    }
    .table-row {
      font-size: .8rem;
      color: #3a5250;
      border-bottom: 1px solid #f4f7f6;
      &:last-child { border-bottom: none; }
    }
    .student-name { display: flex; align-items: center; gap: 8px; font-weight: 600; }
    .mini-avatar {
      width: 28px;
      height: 28px;
      border-radius: 50%;
      background: var(--teal);
      color: #fff;
      font-size: .62rem;
      font-weight: 700;
      display: grid;
      place-items: center;
      flex-shrink: 0;
    }
    .badge {
      display: inline-block;
      padding: 3px 9px;
      border-radius: 999px;
      font-size: .68rem;
      font-weight: 700;
      &.active  { background: #d4f5e2; color: #0b6b3a; }
      &.pending { background: #fef3cd; color: #856404; }
      &.done    { background: #e8f0ef; color: var(--teal); }
    }

    /* Activity */
    .activity-list { display: flex; flex-direction: column; gap: 14px; }
    .activity-item {
      display: flex;
      align-items: flex-start;
      gap: 12px;
      p     { margin: 0 0 2px; font-size: .82rem; color: #1a2e2b; }
      small { font-size: .7rem; color: #8696a0; }
    }
    .activity-dot {
      width: 10px;
      height: 10px;
      border-radius: 50%;
      flex-shrink: 0;
      margin-top: 4px;
    }

    @media (max-width: 680px) {
      .sidebar { display: none; }
      .dash-main { padding: 20px 16px; }
      .stats-grid { grid-template-columns: 1fr 1fr; }
      .course-item { grid-template-columns: 1fr 80px 36px; }
      .table-head, .table-row { grid-template-columns: 1fr 1fr; }
      .table-head span:nth-child(3), .table-head span:nth-child(4),
      .table-row  span:nth-child(3), .table-row  span:nth-child(4) { display: none; }
    }
  `]
})
export class DashboardPageComponent {
  readonly auth = inject(AuthService);
  readonly user = this.auth.currentUser;
  readonly role = this.auth.role;

  roleLabel(): string {
    const map: Record<string, string> = {
      student: '🎓 Espace Étudiant',
      teacher: '📚 Espace Enseignant',
      manager: '🏢 Espace Manager',
    };
    return map[this.role() ?? ''] ?? '';
  }

  statsCards() {
    if (this.role() === 'student') return [
      { label: 'Cours inscrits',   value: '4',   color: '#19403c', icon: '<path d="M2 3h6a4 4 0 0 1 4 4v14a3 3 0 0 0-3-3H2z"/><path d="M22 3h-6a4 4 0 0 0-4 4v14a3 3 0 0 1 3-3h7z"/>' },
      { label: 'Documents',        value: '7',   color: '#be644d', icon: '<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/>' },
      { label: 'Messages',         value: '3',   color: '#2563eb', icon: '<path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/>' },
      { label: 'Progression moy.', value: '68%', color: '#16a34a', icon: '<line x1="18" y1="20" x2="18" y2="10"/><line x1="12" y1="20" x2="12" y2="4"/><line x1="6" y1="20" x2="6" y2="14"/>' },
    ];
    if (this.role() === 'teacher') return [
      { label: 'Étudiants',  value: '24',  color: '#19403c', icon: '<path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/>' },
      { label: 'Cours',      value: '3',   color: '#be644d', icon: '<path d="M2 3h6a4 4 0 0 1 4 4v14a3 3 0 0 0-3-3H2z"/><path d="M22 3h-6a4 4 0 0 0-4 4v14a3 3 0 0 1 3-3h7z"/>' },
      { label: 'Séances',    value: '12',  color: '#2563eb', icon: '<rect x="3" y="4" width="18" height="18" rx="2" ry="2"/><line x1="16" y1="2" x2="16" y2="6"/><line x1="8" y1="2" x2="8" y2="6"/><line x1="3" y1="10" x2="21" y2="10"/>' },
      { label: 'Taux réuss.', value: '91%', color: '#16a34a', icon: '<polyline points="20 6 9 17 4 12"/>' },
    ];
    return [
      { label: 'Étudiants',    value: '142', color: '#19403c', icon: '<path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/>' },
      { label: 'Enseignants',  value: '11',  color: '#be644d', icon: '<path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M23 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/>' },
      { label: 'Inscriptions', value: '28',  color: '#2563eb', icon: '<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/>' },
      { label: 'Revenus',      value: '18k', color: '#16a34a', icon: '<line x1="12" y1="1" x2="12" y2="23"/><path d="M17 5H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6"/>' },
    ];
  }

  readonly studentCourses = [
    { name: 'Allemand B1',          teacher: 'Sonia Mansouri',  progress: 72 },
    { name: 'Préparation IELTS',    teacher: 'Yassine Hamdi',   progress: 45 },
    { name: 'Dossier Visa France',  teacher: 'Nadia Chaabane',  progress: 90 },
    { name: 'Admission Master',     teacher: 'Sonia Mansouri',  progress: 30 },
  ];

  readonly teacherStudents = [
    { name: 'Amira Bensalem', initials: 'AB', course: 'Allemand B1',       progress: 72, status: 'active',  statusLabel: 'Actif'    },
    { name: 'Karim Trabelsi', initials: 'KT', course: 'Préparation IELTS', progress: 45, status: 'pending', statusLabel: 'En attente' },
    { name: 'Lina Gharbi',    initials: 'LG', course: 'Allemand B1',       progress: 88, status: 'done',    statusLabel: 'Terminé'  },
    { name: 'Omar Jebali',    initials: 'OJ', course: 'Français A2',       progress: 60, status: 'active',  statusLabel: 'Actif'    },
  ];

  readonly managerActivity = [
    { text: 'Nouvelle inscription : Amira Bensalem (Allemand B1)',   time: 'Il y a 10 min',  color: '#19403c' },
    { text: 'Paiement reçu : Karim Trabelsi — 350 TND',              time: 'Il y a 35 min',  color: '#16a34a' },
    { text: 'Document soumis : Dossier visa — Lina Gharbi',          time: 'Il y a 1h',      color: '#2563eb' },
    { text: 'Nouveau message conseiller : Omar Jebali',              time: 'Il y a 2h',      color: '#be644d' },
    { text: 'Cours ajouté : Espagnol A1 — Sonia Mansouri',           time: 'Hier, 16h30',    color: '#7c3aed' },
  ];
}
