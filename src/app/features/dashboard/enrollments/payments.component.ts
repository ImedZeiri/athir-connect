import { Component, Input, inject } from '@angular/core';
import { DecimalPipe, NgTemplateOutlet } from '@angular/common';
import { EnrollmentsService, PaymentMethod, PaymentStatus, Registration, needsProof, stepViews } from '../../../core/services/enrollments.service';
import { ENR_STYLES } from './enrollments.styles';
import { ConfirmService } from './confirm-dialog';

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
            @if (r.status !== 'cancelled' && r.status !== 'completed' && free(i) > 0) {
              <div class="new">
                <label>Montant (TND)<input #amount type="number" min="0.001" step="any" [value]="free(i) / 1000" /></label>
                <label>Mode<select #method (change)="error = ''">@for (m of methods; track m) { <option>{{ m }}</option> }</select></label>
                <label class="wide">{{ needsProof(method.value) ? 'Pièce jointe (obligatoire)' : 'Justificatif (facultatif)' }}<input #file type="file" accept="image/jpeg,image/png,image/webp" /></label>
                <button class="btn btn-primary wide" (click)="add(i, amount.value, method.value, file)">Ajouter la tranche</button>
                @if (error && errorAt === i) { <p class="error wide" role="alert">{{ error }}</p> }
              </div>
            }
          </div>
        </details>
      }
    } @empty { <p class="empty">Ajoutez des services et leurs tarifs, puis enregistrez le parcours.</p> }
    @if (orphans().length) {
      <h4>Paiements non rattachés à un service</h4>
      @for (p of orphans(); track p.id) { <ng-container *ngTemplateOutlet="line; context: { p: p }" /> }
    }

    <ng-template #line let-p="p">
      <div class="tranche">
        <div class="info">
          <b>{{ p.amount / 1000 | number }} TND</b>
          <span class="muted">{{ p.method }}</span>
          <span class="badge" [class.ok]="p.status === 'paid'" [class.part]="p.status === 'pending'" [class.bad]="p.status === 'failed'">{{ statusLabel(p.status) }}</span>
        </div>
        <div class="row">
          @if (p.status === 'pending' && r.status !== 'cancelled') {
            <button class="chip on" (click)="markPaid(p)">Marquer payé</button>
            <button class="chip" (click)="markFailed(p)">Marquer échoué</button>
          }
          @if (p.status === 'failed' && r.status !== 'cancelled') { <button class="chip" (click)="set(p.id, 'pending')">Relancer</button> }
          @if (p.status === 'paid') { <button class="chip danger" (click)="refund(p)">Rembourser</button> }
          @if (p.proofKey) { <button class="chip" (click)="svc.openProof(r.id, p.id)">Voir la pièce jointe</button> }
          <label class="chip">{{ p.proofKey ? 'Remplacer l’image' : 'Joindre une image' }}
            <input type="file" accept="image/jpeg,image/png,image/webp" (change)="attach(p, $event)" />
          </label>
        </div>
      </div>
    </ng-template>
  `,
  styles: [ENR_STYLES, `
    :host { display: flex; min-height: 0; flex-direction: column; gap: 7px; margin-top: 7px; }
    .totals { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); margin: 0; border: 1px solid var(--border); border-radius: 8px; }
    .totals > div { display: flex; min-width: 0; flex-direction: column; padding: 5px 9px; }
    .totals > div + div { border-left: 1px solid var(--border); }
    .totals dt { color: var(--muted); font-size: .6rem; font-weight: 600; }
    .totals dd { margin: 0; font-size: .86rem; font-weight: 800; font-variant-numeric: tabular-nums; }
    .totals .good dd { color: var(--ok); }
    h3 { margin-top: 2px; }
    .service { flex-shrink: 0; overflow: hidden; border: 1px solid var(--border); border-radius: 8px; background: var(--surface); transition: border-color .18s, box-shadow .18s; }
    .service[open] { border-color: color-mix(in srgb, var(--accent) 35%, var(--border)); box-shadow: 0 6px 18px rgb(17 30 54 / 8%); }
    summary { display: flex; flex-direction: column; gap: 3px; padding: 6px 10px; cursor: pointer; list-style: none; transition: background .16s; }
    summary:hover { background: var(--hover); }
    summary::-webkit-details-marker { display: none; }
    .title, .info { display: flex; align-items: center; gap: 8px; }
    .title b { flex: 1; min-width: 0; font-size: .71rem; font-weight: 650; overflow-wrap: anywhere; }
    .title::after { content: ''; width: 6px; height: 6px; margin: 0 3px; border: solid var(--muted); border-width: 0 1.5px 1.5px 0; transform: rotate(45deg); transition: transform .22s; }
    .service[open] .title::after { transform: rotate(225deg); }
    .content { display: flex; flex-direction: column; gap: 6px; padding: 7px 10px; border-top: 1px solid var(--border); animation: rise .2s ease-out; }
    .content p { margin: 0; }
    .tranche { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 6px; padding: 5px 8px; border-radius: 7px; background: var(--hover); }
    .info b { font-size: .74rem; font-variant-numeric: tabular-nums; }
    .new { display: grid; grid-template-columns: 1fr 1fr; gap: 6px; }
    .new label { display: flex; min-width: 0; flex-direction: column; gap: 2px; color: var(--muted); font-size: .61rem; font-weight: 600; }
    .new input, .new select { width: 100%; min-width: 0; }
    .wide { grid-column: 1 / -1; }
    .chip input { position: absolute; width: 1px; height: 1px; opacity: 0; }
    .chip:focus-within { outline: 2px solid var(--accent); }
    .error { margin: 0; color: var(--danger); animation: rise .18s ease-out; }
  `],
})
export class PaymentsComponent {
  @Input({ required: true }) r!: Registration;
  readonly svc = inject(EnrollmentsService);
  private readonly dialog = inject(ConfirmService);
  readonly methods: PaymentMethod[] = ['Espèces', 'Virement', 'Carte', 'Chèque'];
  readonly labels = { pending: 'En attente', paid: 'Payé', failed: 'Échoué', refunded: 'Remboursé' };

  readonly needsProof = needsProof;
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
  /** Sans service, ou service retiré / devenu gratuit : la tranche reste dans l’historique. */
  orphans() {
    const shown = new Set(this.views().filter(v => v.step.amount).map(v => v.step.id));
    return this.r.payments.filter(p => !p.stepId || !shown.has(p.stepId));
  }
  free(i: number) {
    const v = this.views()[i];
    const pending = this.tranches(v.step.id).filter(p => p.status === 'pending').reduce((s, p) => s + p.amount, 0);
    return Math.max(0, v.step.amount - v.covered - pending);
  }
  async add(i: number, amount: string, method: string, input: HTMLInputElement) {
    const millimes = Math.round(Number(amount) * 1000);
    const file = input.files?.[0];
    // la saisie et le justificatif sont conservés si la tranche est refusée
    this.errorAt = i;
    if (!(millimes > 0) || millimes > this.free(i)) {
      this.error = `Saisissez un montant entre 0,001 et ${this.free(i) / 1000} TND.`;
      return;
    }
    if (needsProof(method) && !file) {
      this.error = `Sélectionnez une pièce jointe : elle est obligatoire pour un paiement par ${method.toLowerCase()}.`;
      return;
    }
    this.error = '';
    if (await this.svc.addPayment(this.r.id, millimes, method as PaymentMethod, i, file)) input.value = '';
  }
  async attach(p: { id: number; proofKey?: unknown }, e: Event) {
    const input = e.target as HTMLInputElement;
    const file = input.files?.[0];
    input.value = '';
    if (!file) return;
    if (p.proofKey && !(await this.dialog.ask({ title: 'Remplacer l’image', message: `L’image actuelle sera remplacée par « ${file.name} ».`, confirmLabel: 'Remplacer', tone: 'danger' }))) return;
    this.svc.addProof(this.r.id, p.id, file);
  }
  async markPaid(p: { id: number; amount: number; method: PaymentMethod; proofKey: string | null }) {
    if (needsProof(p.method) && !p.proofKey) {
      await this.dialog.ask({ title: 'Pièce jointe obligatoire', message: `Joignez l’image du paiement par ${p.method.toLowerCase()} avant de le marquer payé.`, info: true });
      return;
    }
    if (await this.dialog.ask({ title: 'Marquer payé', message: `Confirmer la réception de ${p.amount / 1000} TND de ${this.r.name} ?`, confirmLabel: 'Marquer payé' })) this.set(p.id, 'paid');
  }
  async markFailed(p: { id: number; amount: number }) {
    if (await this.dialog.ask({ title: 'Marquer échoué', message: `Le paiement de ${p.amount / 1000} TND sera marqué comme échoué.`, confirmLabel: 'Marquer échoué', tone: 'danger' })) this.set(p.id, 'failed');
  }
  async refund(p: { id: number; amount: number }) {
    if (await this.dialog.ask({ title: 'Rembourser le paiement', message: `${p.amount / 1000} TND seront marqués comme remboursés à ${this.r.name}.`, confirmLabel: 'Rembourser', tone: 'danger' })) this.svc.setPaymentStatus(this.r.id, p.id, 'refunded');
  }
  set(id: number, status: 'pending' | 'paid' | 'failed') { this.svc.setPaymentStatus(this.r.id, id, status); }
}