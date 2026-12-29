import { Component, EventEmitter, Input, OnInit, Output } from '@angular/core';
import { DecimalPipe } from '@angular/common';
import { RefundLine, Registration } from '../../../core/services/enrollments.service';
import { ENR_STYLES } from './enrollments.styles';

interface Row { paymentId: number; label: string; paid: number; amount: number; }

/** Demande au manager combien rembourser sur chaque paiement reçu. */
@Component({
  selector: 'app-refund-dialog',
  standalone: true,
  imports: [DecimalPipe],
  template: `
    <div class="backdrop" (click)="done.emit(null)">
      <div class="box" role="dialog" aria-modal="true" aria-label="Montants à rembourser" (click)="$event.stopPropagation()">
        <h2>Montants à rembourser</h2>
        <p class="muted">{{ r.name }} — annulation avec remboursement. Mettez 0 pour un paiement que vous gardez.</p>
        @for (row of rows; track row.paymentId) {
          <label class="line">
            <span>{{ row.label }} <small class="muted">payé {{ row.paid / 1000 | number }} TND</small></span>
            <input type="number" min="0" step="any" [max]="row.paid / 1000" [value]="row.amount / 1000"
              [class.invalid]="!rowOk(row)" (input)="row.amount = millimes($any($event.target).value)" />
          </label>
        }
        <p role="status" [class.bad]="!valid()">
          @if (!valid()) { Saisissez au moins un montant, sans dépasser ce qui a été payé. }
          @else { À rembourser : <b>{{ total() / 1000 | number }} TND</b>. Reste dans l’encaissé : <b>{{ kept() / 1000 | number }} TND</b>. }
        </p>
        <div class="row end">
          <button class="chip" (click)="done.emit(null)">Fermer sans annuler</button>
          <button class="btn btn-primary" [disabled]="!valid()" (click)="submit()">Confirmer l’annulation</button>
        </div>
      </div>
    </div>
  `,
  styles: [ENR_STYLES, `
    .backdrop { position: fixed; inset: 0; z-index: 1360; display: grid; place-items: center; padding: 16px; background: rgb(11 20 38 / 50%); }
    .box { display: flex; width: min(460px, 100%); max-height: calc(100dvh - 32px); flex-direction: column; gap: 8px; overflow-y: auto; padding: 16px; border-radius: 13px; background: var(--surface); font-size: .72rem; }
    p { margin: 0; }
    .line { display: grid; grid-template-columns: minmax(0, 1fr) 110px; align-items: center; gap: 8px; }
    .line input { width: 100%; min-width: 0; }
    .line input.invalid { border-color: var(--danger) !important; }
    .bad { color: var(--danger); }
    .end { justify-content: flex-end; }
  `],
})
export class RefundDialogComponent implements OnInit {
  @Input({ required: true }) r!: Registration;
  @Output() done = new EventEmitter<RefundLine[] | null>();
  rows: Row[] = [];

  ngOnInit() {
    const order = (id: string | null) => this.r.steps?.findIndex(s => s.id === id) ?? -1;
    this.rows = this.r.payments.filter(p => p.status === 'paid')
      .sort((a, b) => order(a.stepId) - order(b.stepId) || a.id - b.id).map(p => ({
      paymentId: p.id,
      label: `${this.r.steps?.find(s => s.id === p.stepId)?.label ?? 'Sans service'} (${p.method})`,
      paid: p.amount,
      amount: p.amount,
    }));
  }
  millimes(value: string) { return Math.round(Number(value) * 1000); }
  rowOk(row: Row) { return row.amount >= 0 && row.amount <= row.paid; }
  total() { return this.rows.reduce((s, x) => s + x.amount, 0); }
  kept() { return this.rows.reduce((s, x) => s + x.paid, 0) - this.total(); }
  valid() { return this.rows.every(x => this.rowOk(x)) && this.total() > 0; }
  submit() { this.done.emit(this.rows.filter(x => x.amount > 0).map(({ paymentId, amount }) => ({ paymentId, amount }))); }
}
