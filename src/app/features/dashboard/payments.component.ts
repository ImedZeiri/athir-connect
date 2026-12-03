import { Component } from '@angular/core';

interface Payment {
  id: string;
  student: string;
  avatar: string;
  course: string;
  amount: number;
  date: string;
  method: string;
  status: 'paid' | 'pending' | 'failed';
}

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
          <div class="stat-pill green">✓ {{ paid }} payés</div>
          <div class="stat-pill orange">⏳ {{ pending }} en attente</div>
          <div class="stat-pill teal">Total : {{ total }} TND</div>
        </div>
      </header>

      <div class="table-wrap">
        <div class="table-head">
          <span>Étudiant</span>
          <span>Formation</span>
          <span>Montant</span>
          <span>Date</span>
          <span>Méthode</span>
          <span>Statut</span>
        </div>
        @for (p of payments; track p.id) {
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
          </div>
        }
      </div>
    </div>
  `,
  styles: [`
    :host { --teal: #19403c; --coral: #be644d; }
    .page-wrap { padding: 28px 32px; display: flex; flex-direction: column; gap: 24px; }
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
      &.teal   { background: #e8f0ef; color: var(--teal); }
    }
    .table-wrap { background: #fff; border-radius: 16px; box-shadow: 0 2px 8px rgb(0 0 0 / 5%); overflow: hidden; }
    .table-head, .table-row {
      display: grid;
      grid-template-columns: 1.8fr 1.6fr .8fr .9fr .9fr .8fr;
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
    .amount { font-weight: 700; color: var(--teal); }
    .badge {
      display: inline-block; padding: 3px 9px; border-radius: 999px; font-size: .68rem; font-weight: 700;
      &.paid    { background: #d4f5e2; color: #0b6b3a; }
      &.pending { background: #fef3cd; color: #856404; }
      &.failed  { background: #fee2e2; color: #b91c1c; }
    }
    @media (max-width: 900px) {
      .page-wrap { padding: 20px 16px; }
      .table-head, .table-row { grid-template-columns: 1.4fr 1.2fr .8fr .8fr; }
      .table-head span:nth-child(4), .table-head span:nth-child(5),
      .table-row  span:nth-child(4), .table-row  span:nth-child(5) { display: none; }
    }
  `]
})
export class PaymentsComponent {
  readonly payments: Payment[] = [
    { id: 'P1', student: 'Amira Bensalem',  avatar: 'AB', course: 'Allemand B1',       amount: 350, date: '14 jan. 2025', method: 'Virement',  status: 'paid'    },
    { id: 'P2', student: 'Karim Trabelsi',  avatar: 'KT', course: 'Prépa. IELTS',      amount: 420, date: '13 jan. 2025', method: 'Carte',      status: 'paid'    },
    { id: 'P3', student: 'Lina Gharbi',     avatar: 'LG', course: 'Allemand B1',       amount: 350, date: '12 jan. 2025', method: 'Espèces',    status: 'pending' },
    { id: 'P4', student: 'Omar Jebali',     avatar: 'OJ', course: 'Français A2',       amount: 280, date: '11 jan. 2025', method: 'Carte',      status: 'paid'    },
    { id: 'P5', student: 'Sara Bouaziz',    avatar: 'SB', course: 'Visa Étudiant',     amount: 500, date: '10 jan. 2025', method: 'Virement',   status: 'pending' },
    { id: 'P6', student: 'Mehdi Ferchichi', avatar: 'MF', course: 'Admission Master',  amount: 390, date: '9 jan. 2025',  method: 'Carte',      status: 'failed'  },
    { id: 'P7', student: 'Ines Khelifi',    avatar: 'IK', course: 'Prépa. IELTS',      amount: 420, date: '8 jan. 2025',  method: 'Virement',   status: 'paid'    },
  ];

  get paid():    number { return this.payments.filter(p => p.status === 'paid').length; }
  get pending(): number { return this.payments.filter(p => p.status === 'pending').length; }
  get total():   number { return this.payments.filter(p => p.status === 'paid').reduce((s, p) => s + p.amount, 0); }
}
