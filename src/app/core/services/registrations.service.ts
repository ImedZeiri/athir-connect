import { Injectable, signal, computed, inject } from '@angular/core';
import { AuthService } from './auth.service';

export type RegistrationStatus = 'active' | 'pending' | 'cancelled';
export type RegistrationFilter = 'all' | RegistrationStatus;

export interface Registration {
  id: string;
  studentId: number;
  student: string;
  avatar: string;
  email: string;
  course: string;
  date: string;
  status: RegistrationStatus;
}

const SEED: Registration[] = [
  { id: 'I1', studentId: 1, student: 'Amira Bensalem',  avatar: 'AB', email: 'amira@athir.tn',  course: 'Allemand B1',      date: '14 jan. 2025', status: 'active'    },
  { id: 'I2', studentId: 2, student: 'Karim Trabelsi',  avatar: 'KT', email: 'karim@athir.tn',  course: 'Prépa. IELTS',     date: '13 jan. 2025', status: 'active'    },
  { id: 'I3', studentId: 3, student: 'Lina Gharbi',     avatar: 'LG', email: 'lina@gmail.com',  course: 'Allemand B1',      date: '12 jan. 2025', status: 'pending'   },
  { id: 'I4', studentId: 4, student: 'Omar Jebali',     avatar: 'OJ', email: 'omar@gmail.com',  course: 'Français A2',      date: '11 jan. 2025', status: 'active'    },
  { id: 'I5', studentId: 5, student: 'Sara Bouaziz',    avatar: 'SB', email: 'sara@gmail.com',  course: 'Visa Étudiant',    date: '10 jan. 2025', status: 'pending'   },
  { id: 'I6', studentId: 6, student: 'Mehdi Ferchichi', avatar: 'MF', email: 'mehdi@gmail.com', course: 'Admission Master', date: '9 jan. 2025',  status: 'cancelled' },
  { id: 'I7', studentId: 1, student: 'Ines Khelifi',    avatar: 'IK', email: 'ines@gmail.com',  course: 'Prépa. IELTS',     date: '8 jan. 2025',  status: 'active'    },
  { id: 'I8', studentId: 2, student: 'Rami Slama',      avatar: 'RS', email: 'rami@gmail.com',  course: 'Allemand A1',      date: '7 jan. 2025',  status: 'active'    },
];

@Injectable({ providedIn: 'root' })
export class RegistrationsService {
  private readonly auth = inject(AuthService);
  private readonly _registrations = signal<Registration[]>(SEED);

  readonly registrations = computed(() => {
    const user = this.auth.currentUser();
    if (!user || user.role !== 'student') return this._registrations();
    return this._registrations().filter(r => r.studentId === user.id);
  });

  add(reg: Omit<Registration, 'id'>): void {
    const id = 'I' + (Date.now());
    this._registrations.update(list => [{ id, ...reg }, ...list]);
  }

  updateStatus(id: string, status: RegistrationStatus): void {
    this._registrations.update(list => list.map(r => r.id === id ? { ...r, status } : r));
  }

  countByStatus(status: RegistrationFilter): number {
    const list = this._registrations();
    return status === 'all' ? list.length : list.filter(r => r.status === status).length;
  }
}
