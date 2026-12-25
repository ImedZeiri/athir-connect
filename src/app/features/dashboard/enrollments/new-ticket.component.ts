import { HttpClient } from '@angular/common/http';
import { Component, Input, inject, signal } from '@angular/core';
import { AccountsService } from '../../../core/services/accounts.service';
import { EnrollmentsService } from '../../../core/services/enrollments.service';
import { ENR_STYLES } from './enrollments.styles';
import { ConfirmService } from './confirm-dialog';

/** À VÉRIFIER : route de création des inscriptions côté NestJS. */
const TICKETS_API = 'https://athir-api.vercel.app/api/registrations';

@Component({
  selector: 'app-new-ticket',
  standalone: true,
  template: `
    @if (!open()) {
      <button class="chip add" (click)="show()">+ Créer ticket</button>
    } @else {
      <select #student aria-label="Élève" (change)="studentId.set(+student.value)">
        <option value="">Choisir un élève sans ticket…</option>
        @for (s of freeStudents(); track s.id) { <option [value]="s.id">{{ s.name }} ({{ s.email }})</option> }
      </select>
      <select #service aria-label="Formation" (change)="formation.set(service.value)">
        <option value="">Choisir la formation…</option>
        @for (s of services; track s) { <option [value]="s">{{ s }}</option> }
      </select>
      <div class="row">
        <button class="chip on" [disabled]="busy() || !studentId() || !formation()" (click)="create()">Créer</button>
        <button class="chip" (click)="open.set(false)">Annuler</button>
      </div>
      @if (error()) { <p role="alert">{{ error() }}</p> }
    }
  `,
  styles: [ENR_STYLES, `
    :host { display: flex; flex: none; flex-direction: column; gap: 4px; padding-bottom: 5px; }
    .add { border-style: dashed; background: transparent; }
    select { width: 100%; min-width: 0; animation: rise .2s ease-out; }
    .row { animation: rise .24s ease-out; }
    .row .chip { flex: 1; }
    p { margin: 0; color: var(--danger); font-size: .66rem; }
  `],
})
export class NewTicketComponent {
  @Input({ required: true }) listId!: number;
  @Input() services: string[] = [];
  private readonly http = inject(HttpClient);
  private readonly accounts = inject(AccountsService);
  private readonly svc = inject(EnrollmentsService);
  private readonly dialog = inject(ConfirmService);
  readonly open = signal(false);
  readonly busy = signal(false);
  readonly error = signal('');
  readonly studentId = signal(0);
  readonly formation = signal('');

  /** Un élève = un ticket : on écarte ceux dont l’email a déjà un dossier. */
  freeStudents() {
    const taken = new Set(this.svc.registrations().map(r => r.email.trim().toLowerCase()));
    return this.accounts.accounts().filter(a => a.role === 'student' && !taken.has(a.email.trim().toLowerCase()));
  }
  show() {
    this.studentId.set(0);
    this.formation.set('');
    this.error.set('');
    this.open.set(true);
    this.accounts.load().subscribe({ error: () => this.error.set('Chargement des élèves impossible.') });
  }
  async create() {
    const s = this.freeStudents().find(a => a.id === this.studentId());
    if (!s || this.busy()) return;
    if (!(await this.dialog.ask({ title: 'Créer le ticket', message: `Créer un dossier pour ${s.name} en « ${this.formation()} » ?`, confirmLabel: 'Créer' }))) return;
    this.busy.set(true);
    this.error.set('');
    this.http.post(TICKETS_API, { studentId: s.id, name: s.name, email: s.email, phone: s.phone, service: this.formation(), listId: this.listId }).subscribe({
      next: () => { this.busy.set(false); this.open.set(false); this.svc.load(); },
      error: e => { this.busy.set(false); this.error.set(e.error?.message ?? 'Création impossible.'); },
    });
  }
}