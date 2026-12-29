import { Component, EventEmitter, Input, OnInit, Output } from '@angular/core';
import { DecimalPipe } from '@angular/common';
import { PaymentMethod, Registration, SettleLine, needsProof } from '../../../core/services/enrollments.service';
import { ENR_STYLES } from './enrollments.styles';

interface Row { label: string; max: number; amount: number; method: PaymentMethod; checked: boolean; paymentId?: number; stepIndex?: number; proofKey?: string | null; file?: File; }

/** Demande au manager de préciser les paiements qui manquent avant de classer la carte. */
@Component({
  selector: 'app-settle-dialog',
  standalone: true,
  imports: [DecimalPipe],
  template: `
    <div class="backdrop" (click)="done.emit(null)">
      <div class="box" role="dialog" aria-modal="true" aria-label="Préciser les paiements" (click)="$event.stopPropagation()">
        <h2>Préciser les paiements</h2>
        @if (r.status === 'cancelled') { <p class="bad">Cette inscription annulée sera rouverte.</p> }
        <p class="muted">{{ r.name }} — déplacement vers « {{ target }} ». Déjà encaissé : {{ paid / 1000 | number }} sur {{ price / 1000 | number }} TND.</p>
        @for (row of rows; track $index) {
          <div class="line">
            <label class="name"><input type="checkbox" [checked]="row.checked" (change)="row.checked = $any($event.target).checked" /> {{ row.label }}</label>
            <input type="number" aria-label="Montant (TND)" min="0.001" step="any" [max]="row.max / 1000" [value]="row.amount / 1000"
              [disabled]="!row.checked || row.paymentId !== undefined" (input)="row.amount = millimes($any($event.target).value)" />
            <select aria-label="Mode" [disabled]="!row.checked" (change)="row.method = $any($event.target).value">
              @for (m of methods; track m) { <option [selected]="m === row.method">{{ m }}</option> }
            </select>
            @if (row.checked && needsProof(row.method)) {
              <label class="proof">{{ row.proofKey ? 'Pièce jointe déjà enregistrée (remplacer)' : 'Pièce jointe (obligatoire)' }}
                <input type="file" accept="image/jpeg,image/png,image/webp" (change)="row.file = $any($event.target).files[0]" />
              </label>
            }
          </div>
        } @empty { <p class="empty">Aucun montant à saisir : vérifiez le parcours.</p> }
        <p role="status" [class.bad]="!valid()">
          @if (!valid()) { Cochez au moins un paiement, avec un montant qui ne dépasse pas le reste. Joignez une image pour chaque chèque ou virement. }
          @else if (rest() > 0) { Il restera {{ rest() / 1000 | number }} TND : le dossier ira dans « Payé partiel ». }
          @else { Tout sera payé : le dossier ira dans « Payé ». }
        </p>
        <div class="row end">
          <button class="chip" (click)="done.emit(null)">Annuler</button>
          <button class="btn btn-primary" [disabled]="!valid()" (click)="submit()">Confirmer l’encaissement</button>
        </div>
      </div>
    </div>
  `,
  styles: [ENR_STYLES, `
    .backdrop { position: fixed; inset: 0; z-index: 1360; display: grid; place-items: center; padding: 16px; background: rgb(11 20 38 / 50%); }
    .box { display: flex; width: min(520px, 100%); max-height: calc(100dvh - 32px); flex-direction: column; gap: 8px; overflow-y: auto; padding: 16px; border-radius: 13px; background: var(--surface); font-size: .72rem; }
    p { margin: 0; }
    .line { display: grid; grid-template-columns: minmax(0, 1fr) 90px 100px; align-items: center; gap: 6px; }
    .name { display: flex; align-items: center; gap: 6px; overflow-wrap: anywhere; }
    .line input[type=number], .line select { width: 100%; min-width: 0; }
    .proof { display: flex; grid-column: 1 / -1; flex-direction: column; gap: 2px; color: var(--muted); }
    .bad { color: var(--danger); }
    .end { justify-content: flex-end; }
  `],
})
export class SettleDialogComponent implements OnInit {
  @Input({ required: true }) r!: Registration;
  @Input({ required: true }) target!: string;
  @Output() done = new EventEmitter<SettleLine[] | null>();
  readonly methods: PaymentMethod[] = ['Espèces', 'Virement', 'Carte', 'Chèque'];
  readonly needsProof = needsProof;
  rows: Row[] = [];
  paid = 0;
  price = 0;

  ngOnInit() {
    const active = this.r.payments.filter(p => p.status === 'paid' || p.status === 'pending');
    const sum = (list: typeof active) => list.reduce((s, p) => s + p.amount, 0);
    const steps = this.r.steps ?? [];
    this.price = this.r.price ?? 0;
    this.paid = sum(active.filter(p => p.status === 'paid'));
    // les tranches déjà saisies, à confirmer
    this.rows = active.filter(p => p.status === 'pending').map(p => ({
      label: `Tranche en attente : ${steps.find(s => s.id === p.stepId)?.label ?? 'sans service'}`,
      max: p.amount, amount: p.amount, method: p.method, checked: true, paymentId: p.id, proofKey: p.proofKey,
    }));
    // puis ce qui n’a pas encore été saisi, service par service
    let loose = sum(active.filter(p => !p.stepId));
    steps.forEach((step, stepIndex) => {
      let free = step.amount - sum(active.filter(p => !!step.id && p.stepId === step.id));
      const used = Math.max(0, Math.min(loose, free));
      loose -= used;
      free -= used;
      if (free > 0) this.rows.push({ label: step.label, max: free, amount: free, method: 'Espèces', checked: true, stepIndex });
    });
  }
  millimes(value: string) { return Math.round(Number(value) * 1000); }
  private selected() { return this.rows.filter(x => x.checked); }
  valid() { return this.selected().length > 0 && this.selected().every(x => x.amount > 0 && x.amount <= x.max && this.proofOk(x)); }
  private proofOk(x: Row) { return !needsProof(x.method) || !!x.file || !!x.proofKey; }
  rest() { return Math.max(0, this.price - this.paid - this.selected().reduce((s, x) => s + x.amount, 0)); }
  submit() {
    // le fichier n’est envoyé que si le mode choisi l’exige
    this.done.emit(this.selected().map(({ paymentId, stepIndex, amount, method, file }) => ({
      ...(paymentId !== undefined ? { paymentId } : { stepIndex, amount }),
      method, file: needsProof(method) ? file : undefined,
    })));
  }
}
