import { Component } from '@angular/core';

interface Registration {
  id: string;
  student: string;
  avatar: string;
  email: string;
  course: string;
  date: string;
  status: 'active' | 'pending' | 'cancelled';
}

@Component({
  selector: 'app-registrations',
  standalone: true,
  imports: [],
  template: `
    <div class="page-wrap">
      <header class="page-header">
        <div>
          <h2>Inscriptions</h2>
          <p>{{ registrations.length }} inscriptions au total</p>
        </div>
        <button class="btn-primary">
          <svg viewBox="0 0 20 20" aria-hidden="true"><path d="M10 4v12M4 10h12"/></svg>
          Nouvelle inscription
        </button>
      </header>

      <div class="table-wrap">
        <div class="table-head">
          <span>Étudiant</span>
          <span>Email</span>
          <span>Formation</span>
          <span>Date</span>
          <span>Statut</span>
          <span>Actions</span>
        </div>
        @for (r of registrations; track r.id) {
          <div class="table-row">
            <span class="student-cell">
              <span class="mini-avatar">{{ r.avatar }}</span>
              {{ r.student }}
            </span>
            <span class="email">{{ r.email }}</span>
            <span>{{ r.course }}</span>
            <span>{{ r.date }}</span>
            <span class="badge" [class]="r.status">
              {{ r.status === 'active' ? 'Actif' : r.status === 'pending' ? 'En attente' : 'Annulé' }}
            </span>
            <span class="actions">
              <button class="btn-icon" title="Voir">👁</button>
              <button class="btn-icon" title="Modifier">✏️</button>
            </span>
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
    .actions { display: flex; gap: 4px; }
    .btn-icon {
      width: 28px; height: 28px; border: 1px solid #eef2f1; border-radius: 6px;
      background: transparent; cursor: pointer; font-size: .8rem;
      display: grid; place-items: center;
      &:hover { background: #f0f4f3; }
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
  readonly registrations: Registration[] = [
    { id: 'I1', student: 'Amira Bensalem',  avatar: 'AB', email: 'amira@athir.tn',  course: 'Allemand B1',      date: '14 jan. 2025', status: 'active'    },
    { id: 'I2', student: 'Karim Trabelsi',  avatar: 'KT', email: 'karim@athir.tn',  course: 'Prépa. IELTS',     date: '13 jan. 2025', status: 'active'    },
    { id: 'I3', student: 'Lina Gharbi',     avatar: 'LG', email: 'lina@gmail.com',  course: 'Allemand B1',      date: '12 jan. 2025', status: 'pending'   },
    { id: 'I4', student: 'Omar Jebali',     avatar: 'OJ', email: 'omar@gmail.com',  course: 'Français A2',      date: '11 jan. 2025', status: 'active'    },
    { id: 'I5', student: 'Sara Bouaziz',    avatar: 'SB', email: 'sara@gmail.com',  course: 'Visa Étudiant',    date: '10 jan. 2025', status: 'pending'   },
    { id: 'I6', student: 'Mehdi Ferchichi', avatar: 'MF', email: 'mehdi@gmail.com', course: 'Admission Master', date: '9 jan. 2025',  status: 'cancelled' },
    { id: 'I7', student: 'Ines Khelifi',    avatar: 'IK', email: 'ines@gmail.com',  course: 'Prépa. IELTS',     date: '8 jan. 2025',  status: 'active'    },
    { id: 'I8', student: 'Rami Slama',      avatar: 'RS', email: 'rami@gmail.com',  course: 'Allemand A1',      date: '7 jan. 2025',  status: 'active'    },
  ];
}
