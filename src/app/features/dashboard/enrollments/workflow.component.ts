import { Component, ElementRef, Input, OnChanges, inject, signal } from '@angular/core';
import { DecimalPipe } from '@angular/common';
import { EnrollmentsService, Registration, Step, stepViews } from '../../../core/services/enrollments.service';
import { MEETING_THEME } from '../shared/meetings-shared';
import { ENR_STYLES } from './enrollments.styles';

const clip = signal<{ from: number; name: string; steps: Step[] } | null>(null);

@Component({
  selector: 'app-workflow',
  standalone: true,
  imports: [DecimalPipe],
  template: `
    <div class="summary">
      <div class="grow"><span class="muted">Total du parcours</span><strong>{{ total() / 1000 | number }} TND</strong></div>
      <button class="chip" [disabled]="!draft.length" (click)="copy()">{{ copied() ? 'Parcours copié' : 'Copier' }}</button>
      @if (clip(); as c) { @if (c.from !== r.id) { <button class="chip" (click)="paste()">Coller de {{ c.name }}</button> } }
      @if (draft.length) {
        <span class="track"><i [style.width.%]="progress()"></i></span>
        <span class="muted">{{ progress() }} % des étapes terminées</span>
      }
    </div>
    <ol>
      @for (v of views(); track v.step; let i = $index) {
        <li [class.done]="v.done" [class.late]="v.late">
          <span class="num">{{ v.done ? '✓' : i + 1 }}</span>
          <div class="step">
            <div class="top">
              <input class="name" [class.invalid]="!v.step.label.trim()" aria-label="Nom de l’étape" placeholder="Ex. Frais niveau A1" [value]="v.step.label" (input)="v.step.label = $any($event.target).value" />
              <button class="icon" aria-label="Monter" [disabled]="i === 0" (click)="move(i, -1)">↑</button>
              <button class="icon" aria-label="Descendre" [disabled]="i === draft.length - 1" (click)="move(i, 1)">↓</button>
              <button class="icon danger" aria-label="Retirer l’étape" (click)="remove(i, v.covered)">✕</button>
            </div>
            <div class="fields">
              <label>Montant (TND)<input type="number" min="0" step="any" [value]="v.step.amount / 1000" (input)="setAmount(v.step, $any($event.target).value)" /></label>
              <label>Échéance<input type="date" [value]="v.step.due ?? ''" (input)="v.step.due = $any($event.target).value || undefined" /></label>
            </div>
            <div class="state">
              @if (v.step.amount) { <span class="muted">{{ v.covered / 1000 | number }} TND payés</span> }
              @else { <label class="check"><input type="checkbox" [checked]="v.step.done" (change)="v.step.done = $any($event.target).checked" /> Étape faite</label> }
              <span class="badge" [class.ok]="v.done" [class.bad]="v.late">{{ v.done ? 'Terminée' : v.late ? 'En retard' : 'À faire' }}</span>
            </div>
          </div>
        </li>
      } @empty { <li class="empty">Aucune étape. Ajoutez-en une, choisissez un modèle ou collez un parcours.</li> }
    </ol>
    <div class="row">
      <button class="chip on" (click)="addStep()">+ Ajouter une étape</button>
      <select #tpl class="grow" aria-label="Modèle" (change)="apply(tpl.value); tpl.value = ''">
        <option value="">Ajouter depuis un modèle…</option>
        @for (t of svc.templates(); track t.id) { <option [value]="t.id">{{ t.name }}</option> }
      </select>
    </div>
    <details>
      <summary class="muted">Enregistrer comme modèle</summary>
      <div class="row">
        <input #name class="grow" placeholder="Nom du modèle" aria-label="Nom du modèle" />
        <button class="chip" [disabled]="!valid() || !draft.length" (click)="name.value.trim() && svc.saveTemplate(name.value.trim(), draft); name.value = ''">Enregistrer le modèle</button>
      </div>
    </details>
    @if (dirty()) {
      <div class="row save" role="status">
        <span class="grow">{{ valid() ? 'Modifications non enregistrées' : 'Donnez un nom à chaque étape et un montant positif ou nul' }}</span>
        <button class="chip" (click)="reset()">Annuler</button>
        <button class="btn btn-primary" [disabled]="!valid()" (click)="svc.setWorkflow(r.id, draft)">Enregistrer le parcours</button>
      </div>
    }
  `,
  styles: [MEETING_THEME, ENR_STYLES, `
    :host { display: flex; min-height: 0; flex-direction: column; gap: 12px; background: transparent; }
    .summary { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; padding: 11px 12px; border: 1px solid var(--border); border-radius: 12px; background: var(--navy-soft); }
    .summary strong { display: block; font-size: 1.1rem; }
    ol { margin: 0; padding: 0; list-style: none; }
    li:not(.empty) { position: relative; display: grid; grid-template-columns: 26px minmax(0, 1fr); gap: 9px; padding-bottom: 10px; }
    li:not(.empty):not(:last-child)::before { content: ''; position: absolute; top: 30px; bottom: 2px; left: 12px; width: 2px; background: var(--border); }
    .num { display: grid; width: 26px; height: 26px; margin-top: 8px; place-items: center; border: 2px solid var(--border); border-radius: 50%; font-size: .66rem; font-weight: 800; }
    .done .num { border-color: #15803d; background: #15803d; color: #fff; }
    .late .num { border-color: #b91c1c; color: #b91c1c; }
    .step { display: flex; flex-direction: column; gap: 8px; padding: 9px 10px; border: 1px solid var(--border); border-radius: 11px; }
    .late .step { border-color: #fca5a5; }
    .top { display: flex; align-items: center; gap: 2px; }
    .top .name { flex: 1; min-width: 0; font-weight: 700; }
    .icon { width: 26px; height: 28px; padding: 0; border: 0; border-radius: 6px; background: none; color: var(--muted); cursor: pointer; }
    .icon:disabled { opacity: .3; }
    .icon.danger { color: #b91c1c; }
    .fields { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; }
    .fields label { display: flex; min-width: 0; flex-direction: column; gap: 3px; color: var(--muted); font-size: .62rem; font-weight: 650; }
    .fields input:not([type=checkbox]) { width: 100%; min-width: 0; }
    .state { display: flex; align-items: center; justify-content: space-between; gap: 8px; }
    .check { display: flex; align-items: center; gap: 6px; }
    .empty { padding: 20px 10px; border: 1px dashed var(--border); border-radius: 11px; color: var(--muted); text-align: center; }
    .top .name.invalid { border-color: #b91c1c; }
    .icon { width: 32px; height: 34px; }
    summary { cursor: pointer; }
    details .row { margin-top: 8px; }
    .save { position: sticky; bottom: -14px; padding: 9px 10px; border: 1px solid var(--navy); border-radius: 10px; background: var(--surface); box-shadow: 0 -4px 16px rgb(17 30 54 / 12%); }

    :host { gap: 6px; }
    .summary { gap: 4px; padding: 4px 0 6px; border-width: 0 0 1px; border-radius: 0; background: none; }
    .summary strong { font-size: .86rem; }
    li:not(.empty) { grid-template-columns: 18px minmax(0, 1fr); gap: 6px; padding-bottom: 4px; }
    li:not(.empty):not(:last-child)::before { top: 24px; left: 8px; width: 1px; }
    .num { width: 18px; height: 18px; margin-top: 6px; border-width: 1px; font-size: .58rem; }
    .step { gap: 4px; padding: 5px 6px; border-radius: 4px; }
    .fields { gap: 4px; }
    .fields label { flex-direction: row; align-items: center; gap: 5px; }
    .icon { width: 24px; height: 26px; }
    .empty { padding: 10px; border-radius: 4px; }
    .save { padding: 5px 8px; border-radius: 4px; box-shadow: none; }
  `],
})
export class WorkflowComponent implements OnChanges {
  @Input({ required: true }) r!: Registration;
  readonly svc = inject(EnrollmentsService);
  draft: Step[] = [];
  private readonly host: ElementRef<HTMLElement> = inject(ElementRef);

  addStep() {
    this.draft.push({ label: '', amount: 0 });
    // le curseur va directement dans le nom de la nouvelle étape
    setTimeout(() => this.host.nativeElement.querySelector<HTMLInputElement>('li:last-child .name')?.focus());
  }
  remove(i: number, covered: number) {
    if (covered > 0 && !confirm('Cette étape a déjà des paiements. La retirer ?')) return;
    this.draft.splice(i, 1);
  }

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
  progress() {
    const views = this.views();
    return views.length ? Math.round(views.filter(v => v.done).length / views.length * 100) : 0;
  }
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