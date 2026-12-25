import { Component, Input, inject } from '@angular/core';
import { DecimalPipe, NgTemplateOutlet } from '@angular/common';
import { EnrollmentsService, PaymentMethod, PaymentStatus, Registration, stepViews } from '../../../core/services/enrollments.service';
import { MEETING_THEME } from '../shared/meetings-shared';
import { ENR_STYLES } from './enrollments.styles';

@Component({
  selector: 'app-payments',
  standalone: true,
  imports: [DecimalPipe, NgTemplateOutlet],
  template: `
    <dl class="totals">
      <div><dt>Total</dt><dd>{{ total() / 1000 | number }}</dd></div>
      <div class="good"><dt>Payé</dt><dd>{{ sum('paid') / 1000 | number }}</dd></div>
      <div><dt>Reste</dt><dd>{{ rest() / 1000 | number }}</dd></div>
      <div><dt>En attente</dt><dd>{{ sum('pending') / 1000 | number }}</dd></div>
    </dl>
    <h3>Paiements par service (TND)</h3>
    @for (v of views(); track v.step.id; let i = $index) {
      @if (v.step.amount) {
        <details class="service" [open]="i === firstDue()">
          <summary>
            <span class="title"><b>{{ v.step.label }}</b><span class="badge" [class.ok]="v.done" [class.part]="!v.done && v.covered" [class.bad]="!v.done && !v.covered">{{ v.done ? 'Payé' : v.covered ? 'Partiel' : 'Non payé' }}</span></span>
            <span class="track"><i [style.width.%]="(v.covered / v.step.amount) * 100"></i></span>
            <span class="muted">{{ v.covered / 1000 | number }} sur {{ v.step.amount / 1000 | number }} TND</span>
          </summary>
          <div class="content">
            @for (p of tranches(v.step.id); track p.id) { <ng-container *ngTemplateOutlet="line; context: { p: p }" /> }
            @empty { <p class="muted">Aucune tranche saisie pour ce service.</p> }
            @if (r.status !== 'cancelled' && free(i) > 0) {
              <div class="new">
                <label>Montant (TND)<input #amount type="number" min="0.001" step="any" [value]="free(i) / 1000" /></label>
                <label>Mode<select #method>@for (m of methods; track m) { <option>{{ m }}</option> }</select></label>
                <label class="wide">Justificatif (facultatif)<input #file type="file" accept="image/jpeg,image/png,image/webp" /></label>
                <button class="btn btn-primary wide" (click)="add(i, amount.value, method.value, file)">Ajouter la tranche</button>
                @if (error && errorAt === i) { <p class="error wide" role="alert">{{ error }}</p> }
              </div>
            }
          </div>
        </details>
      }
    } @empty { <p class="empty">Ajoutez des services et leurs tarifs, puis enregistrez le parcours.</p> }
    @if (tranches(null).length) {
      <h4>Paiements non rattachés à un service</h4>
      @for (p of tranches(null); track p.id) { <ng-container *ngTemplateOutlet="line; context: { p: p }" /> }
    }

    <ng-template #line let-p="p">
      <div class="tranche">
        <div class="info">
          <b>{{ p.amount / 1000 | number }} TND</b>
          <span class="muted">{{ p.method }}</span>
          <span class="badge" [class.ok]="p.status === 'paid'" [class.part]="p.status === 'pending'" [class.bad]="p.status === 'failed'">{{ statusLabel(p.status) }}</span>
        </div>
        <div class="row">
          @if (p.status === 'pending') {
            <button class="chip on" (click)="set(p.id, 'paid')">Marquer payé</button>
            <button class="chip" (click)="set(p.id, 'failed')">Marquer échoué</button>
          }
          @if (p.status === 'failed') { <button class="chip" (click)="set(p.id, 'pending')">Relancer</button> }
          @if (p.status === 'paid') { <button class="chip danger" (click)="refund(p.id)">Rembourser</button> }
          @if (p.proofKey) { <button class="chip" (click)="svc.openProof(r.id, p.id)">Voir la pièce jointe</button> }
          <label class="chip">{{ p.proofKey ? 'Remplacer l’image' : 'Joindre une image' }}
            <input type="file" accept="image/jpeg,image/png,image/webp" (change)="attach(p.id, $event)" />
          </label>
        </div>
      </div>
    </ng-template>
  `,
  styles: [MEETING_THEME, ENR_STYLES, `
    :host { display: flex; min-height: 0; flex-direction: column; gap: 10px; margin-top: 8px; background: transparent; }
    .totals { display: grid; grid-template-columns: repeat(auto-fit, minmax(90px, 1fr)); gap: 6px; margin: 0; }
    .totals > div { padding: 8px 10px; border: 1px solid var(--border); border-radius: 10px; }
    .totals dt { color: var(--muted); font-size: .6rem; }
    .totals dd { margin: 1px 0 0; font-size: 1.05rem; font-weight: 800; }
    .totals .good { border-color: #86efac; background: #f0fdf4; color: #15803d; }
    .service { border: 1px solid var(--border); border-radius: 12px; }
    summary { display: flex; flex-direction: column; gap: 6px; padding: 10px 12px; cursor: pointer; list-style: none; }
    summary::-webkit-details-marker { display: none; }
    .title, .info { display: flex; align-items: center; gap: 8px; }
    .title b { flex: 1; min-width: 0; font-size: .76rem; overflow-wrap: anywhere; }
    .title::after { content: '▾'; color: var(--muted); }
    .service[open] .title::after { content: '▴'; }
    .content { display: flex; flex-direction: column; gap: 8px; padding: 10px 12px; border-top: 1px solid var(--border); }
    .content p { margin: 0; }
    .tranche { display: flex; flex-direction: column; gap: 7px; padding: 8px 10px; border-radius: 10px; background: var(--navy-soft); }
    .info .badge { margin-left: auto; }
    .new { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; padding-top: 4px; }
    .new label { display: flex; min-width: 0; flex-direction: column; gap: 3px; color: var(--muted); font-size: .62rem; font-weight: 650; }
    .new input:not([type=checkbox]), .new select { width: 100%; min-width: 0; }
    .wide { grid-column: 1 / -1; }
    .chip input { position: absolute; width: 1px; height: 1px; opacity: 0; }
    .chip:focus-within { outline: 2px solid var(--navy); }
    .empty { padding: 20px 10px; border: 1px dashed var(--border); border-radius: 11px; color: var(--muted); text-align: center; }
    .error { margin: 0; color: #b91c1c; }

    :host { gap: 6px; margin-top: 4px; }
    .totals { display: flex; flex-wrap: wrap; gap: 0; border-block: 1px solid var(--border); }
    .totals > div { display: flex; flex: 1; align-items: baseline; gap: 6px; padding: 4px 8px; border: 0; border-radius: 0; }
    .totals dd { margin: 0; font-size: .8rem; }
    .totals .good { background: none; }
    .service { border-width: 0 0 1px; border-radius: 0; }
    summary { gap: 3px; padding: 6px 2px; }
    .content { gap: 4px; padding: 6px 2px; border: 0; }
    .tranche { flex-direction: row; flex-wrap: wrap; justify-content: space-between; gap: 4px; padding: 4px 8px; border-radius: 4px; }
    .info .badge { margin-left: 0; }
    .new { gap: 4px; padding-top: 0; }
    .empty { padding: 10px; border-radius: 4px; }
  `],
})
export class PaymentsComponent {
  @Input({ required: true }) r!: Registration;
  readonly svc = inject(EnrollmentsService);
  readonly methods: PaymentMethod[] = ['Espèces', 'Virement', 'Carte', 'Chèque'];
  readonly labels = { pending: 'En attente', paid: 'Payé', failed: 'Échoué', refunded: 'Remboursé' };

  error = '';
  errorAt = -1;
  rest() { return this.r.status === 'cancelled' ? 0 : Math.max(0, this.total() - this.sum('paid')); }
  firstDue() { return this.views().findIndex(v => v.step.amount && !v.done); }

  total() { return this.views().reduce((s, v) => s + v.step.amount, 0); }
  sum(status: PaymentStatus) { return this.r.payments.filter(p => p.status === status).reduce((s, p) => s + p.amount, 0); }
  statusLabel(status: PaymentStatus) { return this.labels[status]; }
  views() { return stepViews(this.r); }
  tranches(stepId: string | null | undefined) {
    return stepId === undefined ? [] : this.r.payments.filter(p => (p.stepId ?? null) === stepId);
  }
  free(i: number) {
    const v = this.views()[i];
    const pending = this.tranches(v.step.id).filter(p => p.status === 'pending').reduce((s, p) => s + p.amount, 0);
    return Math.max(0, v.step.amount - v.covered - pending);
  }
  add(i: number, amount: string, method: string, input: HTMLInputElement) {
    const millimes = Math.round(Number(amount) * 1000);
    // la saisie et le justificatif sont conservés si le montant est refusé
    if (!(millimes > 0) || millimes > this.free(i)) {
      this.errorAt = i;
      this.error = `Saisissez un montant entre 0,001 et ${this.free(i) / 1000} TND.`;
      return;
    }
    this.error = '';
    this.svc.addPayment(this.r.id, millimes, method as PaymentMethod, i, input.files?.[0]);
    input.value = '';
  }
  attach(paymentId: number, e: Event) {
    const input = e.target as HTMLInputElement;
    if (input.files?.[0]) this.svc.addProof(this.r.id, paymentId, input.files[0]);
    input.value = '';
  }
  set(id: number, status: 'pending' | 'paid' | 'failed') { this.svc.setPaymentStatus(this.r.id, id, status); }
  refund(id: number) { if (confirm('Confirmer le remboursement ?')) this.svc.setPaymentStatus(this.r.id, id, 'refunded'); }
}