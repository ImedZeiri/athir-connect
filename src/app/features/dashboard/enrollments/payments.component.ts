import { Component, Input, inject } from '@angular/core';
import { DecimalPipe, NgTemplateOutlet } from '@angular/common';
import { EnrollmentsService, PaymentMethod, PaymentStatus, Registration, stepViews } from '../../../core/services/enrollments.service';

@Component({
  selector: 'app-payments',
  standalone: true,
  imports: [DecimalPipe, NgTemplateOutlet],
  template: `
    <h3>Paiements par service</h3>
    @for (v of views(); track v.step.id; let i = $index) {
      @if (v.step.amount) {
        <details class="service">
          <summary>
            <strong>{{ v.step.label }}</strong> {{ v.covered / 1000 | number }} / {{ v.step.amount / 1000 | number }} TND
            <span class="tag" [class.ok]="v.done" [class.part]="!v.done && v.covered">{{ v.done ? 'Payé' : v.covered ? 'Partiel' : 'Non payé' }}</span>
          </summary>
          @for (p of tranches(v.step.id); track p.id) {
            <ng-container *ngTemplateOutlet="line; context: { p: p }" />
          } @empty { <p>Aucune tranche saisie pour ce service.</p> }
          @if (r.status !== 'cancelled' && free(i) > 0) {
            <div class="row">
              <input #amount type="number" min="1" [value]="free(i) / 1000" aria-label="Montant en TND" />
              <select #method aria-label="Type de paiement">@for (m of methods; track m) { <option>{{ m }}</option> }</select>
              <input #file type="file" accept="image/jpeg,image/png,image/webp" aria-label="Justificatif" />
              <button (click)="add(i, amount.value, method.value, file)">Ajouter la tranche</button>
            </div>
          }
        </details>
      }
    } @empty { <p>Ajoutez des services et leurs tarifs, puis enregistrez le parcours.</p> }
    @if (tranches(null).length) {
      <h4>Paiements non rattachés à un service</h4>
      @for (p of tranches(null); track p.id) { <ng-container *ngTemplateOutlet="line; context: { p: p }" /> }
    }

    <ng-template #line let-p="p">
      <div class="row tranche">
        <span>{{ p.amount / 1000 | number }} TND, {{ p.method }}, {{ statusLabel(p.status) }}</span>
        @if (p.status === 'pending') {
          <button (click)="set(p.id, 'paid')">Marquer payé</button>
          <button (click)="set(p.id, 'failed')">Marquer échoué</button>
        }
        @if (p.status === 'failed') { <button (click)="set(p.id, 'pending')">Relancer</button> }
        @if (p.status === 'paid') { <button (click)="refund(p.id)">Rembourser</button> }
        @if (p.proofKey) { <button (click)="svc.openProof(r.id, p.id)">Voir la pièce jointe</button> }
        <label class="attach">{{ p.proofKey ? 'Remplacer' : 'Joindre une image' }}
          <input type="file" accept="image/jpeg,image/png,image/webp" (change)="attach(p.id, $event)" />
        </label>
      </div>
    </ng-template>
  `,
  styles: [`
    .service { border: 1px solid var(--border); border-radius: 10px; padding: 10px; margin-bottom: 8px; }
    summary { cursor: pointer; }
    .row { display: flex; flex-wrap: wrap; gap: 6px; align-items: center; margin-top: 8px; }
    .tranche { border-top: 1px solid var(--border); padding-top: 8px; }
    button, input, select, .attach { font: inherit; font-size: .85rem; padding: 6px 10px; border: 1px solid var(--border); border-radius: 8px; background: var(--surface); color: var(--ink); cursor: pointer; }
    .attach input { display: block; border: 0; padding: 0; }
    .tag { float: right; border-radius: 99px; padding: 2px 10px; background: #fee2e2; color: #991b1b; font-size: .75rem; }
    .ok { background: #dcfce7; color: #166534; }
    .part { background: #fef3c7; color: #92400e; }
  `],
})
export class PaymentsComponent {
  @Input({ required: true }) r!: Registration;
  readonly svc = inject(EnrollmentsService);
  readonly methods: PaymentMethod[] = ['Espèces', 'Virement', 'Carte', 'Chèque'];
  readonly labels = { pending: 'En attente', paid: 'Payé', failed: 'Échoué', refunded: 'Remboursé' };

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
    if (millimes > 0) this.svc.addPayment(this.r.id, millimes, method as PaymentMethod, i, input.files?.[0]);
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
