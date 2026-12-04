import { Injectable, signal, computed } from '@angular/core';

export type PaymentStatus = 'paid' | 'pending' | 'failed';
export type PaymentFilter = 'all' | PaymentStatus;
export type SortField = 'date' | 'amount';
export type SortDir = 'asc' | 'desc';

export interface Payment {
  id: string;
  student: string;
  avatar: string;
  course: string;
  amount: number;
  date: string;
  dateIso: string;
  method: string;
  status: PaymentStatus;
}

const SEED: Payment[] = [
  { id: 'P1', student: 'Amira Bensalem',  avatar: 'AB', course: 'Allemand B1',      amount: 350, date: '14 jan. 2025', dateIso: '2025-01-14', method: 'Virement', status: 'paid'    },
  { id: 'P2', student: 'Karim Trabelsi',  avatar: 'KT', course: 'Prépa. IELTS',     amount: 420, date: '13 jan. 2025', dateIso: '2025-01-13', method: 'Carte',    status: 'paid'    },
  { id: 'P3', student: 'Lina Gharbi',     avatar: 'LG', course: 'Allemand B1',      amount: 350, date: '12 jan. 2025', dateIso: '2025-01-12', method: 'Espèces',  status: 'pending' },
  { id: 'P4', student: 'Omar Jebali',     avatar: 'OJ', course: 'Français A2',      amount: 280, date: '11 jan. 2025', dateIso: '2025-01-11', method: 'Carte',    status: 'paid'    },
  { id: 'P5', student: 'Sara Bouaziz',    avatar: 'SB', course: 'Visa Étudiant',    amount: 500, date: '10 jan. 2025', dateIso: '2025-01-10', method: 'Virement', status: 'pending' },
  { id: 'P6', student: 'Mehdi Ferchichi', avatar: 'MF', course: 'Admission Master', amount: 390, date: '9 jan. 2025',  dateIso: '2025-01-09', method: 'Carte',    status: 'failed'  },
  { id: 'P7', student: 'Ines Khelifi',    avatar: 'IK', course: 'Prépa. IELTS',     amount: 420, date: '8 jan. 2025',  dateIso: '2025-01-08', method: 'Virement', status: 'paid'    },
];

@Injectable({ providedIn: 'root' })
export class PaymentsService {
  private readonly _payments = signal<Payment[]>(SEED);
  readonly payments = this._payments.asReadonly();

  readonly totalPaid    = computed(() => this._payments().filter(p => p.status === 'paid').reduce((s, p) => s + p.amount, 0));
  readonly totalPending = computed(() => this._payments().filter(p => p.status === 'pending').reduce((s, p) => s + p.amount, 0));
  readonly countPaid    = computed(() => this._payments().filter(p => p.status === 'paid').length);
  readonly countPending = computed(() => this._payments().filter(p => p.status === 'pending').length);

  markPaid(id: string): void {
    this._payments.update(list => list.map(p => p.id === id ? { ...p, status: 'paid' as const } : p));
  }

  retry(id: string): void {
    this._payments.update(list => list.map(p => p.id === id ? { ...p, status: 'pending' as const } : p));
  }
}
