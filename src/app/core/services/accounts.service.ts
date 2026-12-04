import { Injectable, signal, computed } from '@angular/core';

export type AccountRole = 'student' | 'teacher';
export type AccountFilter = 'all' | AccountRole;

export interface Account {
  id: string;
  name: string;
  avatar: string;
  email: string;
  role: AccountRole;
  joinDate: string;
  status: 'active' | 'inactive';
  courses: number;
}

const SEED: Account[] = [
  { id: 'U1', name: 'Amira Bensalem',  avatar: 'AB', email: 'amira@athir.tn',   role: 'student', joinDate: '5 jan. 2025',  status: 'active',   courses: 3 },
  { id: 'U2', name: 'Karim Trabelsi',  avatar: 'KT', email: 'karim@athir.tn',   role: 'student', joinDate: '6 jan. 2025',  status: 'active',   courses: 2 },
  { id: 'U3', name: 'Lina Gharbi',     avatar: 'LG', email: 'lina@gmail.com',   role: 'student', joinDate: '7 jan. 2025',  status: 'active',   courses: 1 },
  { id: 'U4', name: 'Omar Jebali',     avatar: 'OJ', email: 'omar@gmail.com',   role: 'student', joinDate: '8 jan. 2025',  status: 'inactive', courses: 1 },
  { id: 'U5', name: 'Sara Bouaziz',    avatar: 'SB', email: 'sara@gmail.com',   role: 'student', joinDate: '9 jan. 2025',  status: 'active',   courses: 2 },
  { id: 'U6', name: 'Mehdi Ferchichi', avatar: 'MF', email: 'mehdi@gmail.com',  role: 'student', joinDate: '10 jan. 2025', status: 'inactive', courses: 1 },
  { id: 'U7', name: 'Sonia Mansouri',  avatar: 'SM', email: 'sonia@athir.tn',   role: 'teacher', joinDate: '1 jan. 2025',  status: 'active',   courses: 3 },
  { id: 'U8', name: 'Yassine Hamdi',   avatar: 'YH', email: 'yassine@athir.tn', role: 'teacher', joinDate: '1 jan. 2025',  status: 'active',   courses: 2 },
];

@Injectable({ providedIn: 'root' })
export class AccountsService {
  private readonly _accounts = signal<Account[]>(SEED);
  readonly accounts = this._accounts.asReadonly();

  countRole(role: AccountFilter): number {
    const list = this._accounts();
    return role === 'all' ? list.length : list.filter(a => a.role === role).length;
  }

  toggleStatus(id: string): void {
    this._accounts.update(list =>
      list.map(a => a.id === id ? { ...a, status: a.status === 'active' ? 'inactive' as const : 'active' as const } : a)
    );
  }

  add(account: Omit<Account, 'id'>): void {
    const id = 'U' + Date.now();
    this._accounts.update(list => [{ id, ...account }, ...list]);
  }
}
