import { Component, Input, OnInit, inject, signal } from '@angular/core';
import { AccountsService } from '../../../core/services/accounts.service';
import { Registration } from '../../../core/services/enrollments.service';
import { MEETING_THEME } from '../shared/meetings-shared';
import { ENR_STYLES } from './enrollments.styles';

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
  styles: [MEETING_THEME, ENR_STYLES, `:host { display: flex; flex-direction: column; gap: 6px; background: transparent; } p { margin: 0; }`],
})
export class StudentAccountComponent implements OnInit {
  @Input({ required: true }) r!: Registration;
  readonly accounts = inject(AccountsService);
  readonly classId = signal(0);
  readonly busy = signal(false);
  readonly message = signal('');

  ngOnInit() { this.accounts.loadClasses().subscribe(); }

  assign() {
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