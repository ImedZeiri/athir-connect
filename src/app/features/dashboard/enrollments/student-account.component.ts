import { Component, Input, OnInit, inject, signal } from '@angular/core';
import { AccountsService } from '../../../core/services/accounts.service';
import { Registration } from '../../../core/services/enrollments.service';
import { ENR_STYLES } from './enrollments.styles';
import { ConfirmService } from './confirm-dialog';

@Component({
  selector: 'app-student-account',
  standalone: true,
  template: `
    <h4>Compte élève</h4>
    <div class="row">
      <select #cls class="grow" aria-label="Classe" (change)="classId.set(+cls.value)">
        <option value="">Choisir la classe…</option>
        @for (c of accounts.classes(); track c.id) {
          @if (c.active) { <option [value]="c.id">{{ c.name }} ({{ c.level }})</option> }
        }
      </select>
      <button class="chip on" [disabled]="busy() || !classId()" (click)="assign()">Affecter</button>
    </div>
    @if (message()) { <p role="status">{{ message() }}</p> }
  `,
  styles: [ENR_STYLES, `
    :host { display: flex; flex-direction: column; gap: 6px; padding: 8px 10px; border: 1px solid var(--border); border-radius: 8px; background: var(--hover); }
    p { margin: 0; padding: 8px 11px; border-radius: 9px; background: var(--surface); overflow-wrap: anywhere; user-select: text; animation: rise .2s ease-out; }
  `],
})
export class StudentAccountComponent implements OnInit {
  @Input({ required: true }) r!: Registration;
  readonly accounts = inject(AccountsService);
  readonly classId = signal(0);
  readonly busy = signal(false);
  readonly message = signal('');
  private readonly dialog = inject(ConfirmService);

  ngOnInit() { this.accounts.loadClasses().subscribe({ error: () => this.message.set('Chargement des classes impossible.') }); }

  async assign() {
    const name = this.accounts.classes().find(c => c.id === this.classId())?.name ?? '';
    if (this.busy() || !(await this.dialog.ask({ title: 'Affecter à la classe', message: `Affecter ${this.r.name} à la classe « ${name} » ? Un compte élève sera créé s’il n’existe pas.`, confirmLabel: 'Affecter' }))) return;
    this.busy.set(true);
    this.message.set('');
    this.accounts.ensureStudent({ name: this.r.name, email: this.r.email, phone: this.r.phone || undefined, classId: this.classId() }).subscribe({
      next: (res) => {
        this.busy.set(false);
        this.message.set(res.created
          ? `Compte créé. Mot de passe : ${res.password}`
          : 'Compte existant : élève affecté à la classe.');
      },
      error: (e) => { this.busy.set(false); this.message.set(e.error?.message ?? 'Affectation impossible.'); },
    });
  }
}