import { Component, Input, OnChanges, inject, signal } from '@angular/core';
import { DecimalPipe } from '@angular/common';
import { EnrollmentsService, Registration, Step, stepViews } from '../../../core/services/enrollments.service';

const clip = signal<{ from: number; name: string; steps: Step[] } | null>(null);

@Component({
  selector: 'app-workflow',
  standalone: true,
  imports: [DecimalPipe],
  template: `
    <div class="row">
      <h3 class="grow">Services et tarifs <span class="muted">{{ total() / 1000 | number }} TND</span></h3>
      <button [disabled]="!draft.length" (click)="copy()">{{ copied() ? 'Parcours copié' : 'Copier le parcours' }}</button>
      @if (clip(); as c) {
        @if (c.from !== r.id) { <button (click)="paste()">Coller le parcours de {{ c.name }}</button> }
      }
    </div>
    <ol>
      @for (v of views(); track v.step; let i = $index) {
        <li [class.done]="v.done" [class.late]="v.late">
          <span class="num">{{ v.done ? '✓' : i + 1 }}</span>
          <input class="grow" aria-label="Étape" placeholder="Ex. Frais niveau A1" [value]="v.step.label" (input)="v.step.label = $any($event.target).value" />
          <label>TND <input type="number" min="0" [value]="v.step.amount / 1000" (input)="setAmount(v.step, $any($event.target).value)" /></label>
          <input type="date" aria-label="Échéance" [value]="v.step.due ?? ''" (input)="v.step.due = $any($event.target).value || undefined" />
          @if (v.step.amount) {
            <span class="muted">{{ v.covered / 1000 | number }} payés</span>
          } @else {
            <label><input type="checkbox" [checked]="v.step.done" (change)="v.step.done = $any($event.target).checked" /> Fait</label>
          }
          <button aria-label="Monter" [disabled]="i === 0" (click)="move(i, -1)">↑</button>
          <button aria-label="Descendre" [disabled]="i === draft.length - 1" (click)="move(i, 1)">↓</button>
          <button class="danger" aria-label="Retirer" (click)="draft.splice(i, 1)">✕</button>
        </li>
      } @empty { <li class="muted">Aucune étape. Ajoutez-en une, choisissez un modèle ou collez un parcours.</li> }
    </ol>
    <div class="row">
      <button (click)="draft.push({ label: '', amount: 0 })">Ajouter une étape</button>
      <select #tpl aria-label="Modèle" (change)="apply(tpl.value); tpl.value = ''">
        <option value="">Ajouter depuis un modèle…</option>
        @for (t of svc.templates(); track t.id) { <option [value]="t.id">{{ t.name }}</option> }
      </select>
    </div>
    @if (dirty()) {
      <div class="row save" role="status">
        <span class="grow">Modifications non enregistrées</span>
        <button (click)="reset()">Annuler</button>
        <button class="primary" [disabled]="!valid()" (click)="svc.setWorkflow(r.id, draft)">Enregistrer le parcours</button>
      </div>
    }
    <details>
      <summary class="muted">Enregistrer comme modèle</summary>
      <div class="row">
        <input #name class="grow" placeholder="Nom du modèle" aria-label="Nom du modèle" />
        <button [disabled]="!valid() || !draft.length" (click)="name.value.trim() && svc.saveTemplate(name.value.trim(), draft); name.value = ''">Enregistrer le modèle</button>
      </div>
    </details>
  `,
  styles: [`
    button, input, select, .btn { font: inherit; font-size: .85rem; min-height: 36px; padding: 6px 12px; border: 1px solid var(--border); border-radius: 8px; background: var(--surface); color: var(--ink); text-decoration: none; box-sizing: border-box; }
    button, .btn, summary { cursor: pointer; }
    button:hover:enabled, .btn:hover { border-color: var(--navy); }
    button:disabled { opacity: .4; cursor: default; }
    :focus-visible { outline: 2px solid var(--navy); outline-offset: 2px; }
    .primary { background: var(--navy); border-color: var(--navy); color: #fff; }
    .danger { color: #b91c1c; }
    .row { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; margin: 8px 0; }
    .grow { flex: 1; min-width: 160px; }
    .muted { color: var(--muted); font-size: .85rem; }

    h3 { font-size: .95rem; margin: 0; }
    ol { list-style: none; padding: 0; margin: 0; }
    li { display: flex; flex-wrap: wrap; gap: 6px; align-items: center; padding: 8px 0; border-bottom: 1px solid var(--border); }
    .num { width: 26px; height: 26px; border-radius: 50%; display: grid; place-items: center; background: var(--navy-soft); font-size: .8rem; }
    .done .num { background: #15803d; color: #fff; }
    .late .num { background: #b91c1c; color: #fff; }
    input[type=number] { width: 90px; }
    .save { position: sticky; bottom: 8px; background: var(--navy-soft); padding: 8px; border-radius: 8px; }
  `],
})
export class WorkflowComponent implements OnChanges {
  @Input({ required: true }) r!: Registration;
  readonly svc = inject(EnrollmentsService);
  draft: Step[] = [];

  readonly clip = clip;
  private base = '';

  /** Une note ou un paiement ne doit pas effacer les modifications en cours. */
  ngOnChanges() {
    if (JSON.stringify(this.r.steps ?? []) !== this.base) this.reset();
  }
  reset() {
    this.draft = structuredClone(this.r.steps ?? []);
    this.base = JSON.stringify(this.r.steps ?? []);
  }
  dirty() { return JSON.stringify(this.draft) !== this.base; }
  total() { return this.draft.reduce((s, x) => s + x.amount, 0); }
  copied() { return clip()?.from === this.r.id; }
  /** On copie les étapes et les montants, pas les dates ni l’avancement. */
  copy() { clip.set({ from: this.r.id, name: this.r.name, steps: this.draft.map(({ label, amount }) => ({ label, amount })) }); }
  paste() {
    const c = clip();
    if (c && (!this.draft.length || confirm('Remplacer les étapes actuelles ?'))) this.draft = structuredClone(c.steps);
  }
  views() { return stepViews(this.r, this.draft); }
  valid() { return this.draft.every(s => s.label.trim() && s.amount >= 0); }
  setAmount(s: Step, value: string) { s.amount = Math.round(Number(value) * 1000); }
  move(i: number, d: number) { [this.draft[i], this.draft[i + d]] = [this.draft[i + d], this.draft[i]]; }
  apply(id: string) {
    const t = this.svc.templates().find(x => x.id === Number(id));
    if (t) this.draft.push(...structuredClone(t.steps));
  }
}
