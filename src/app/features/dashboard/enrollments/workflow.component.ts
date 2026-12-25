import { Component, ElementRef, Input, OnChanges, inject, signal } from '@angular/core';
import { DecimalPipe } from '@angular/common';
import { EnrollmentsService, Registration, Step, stepViews } from '../../../core/services/enrollments.service';
import { ENR_STYLES } from './enrollments.styles';
import { ConfirmService } from './confirm-dialog';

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
        <button class="chip" [disabled]="!valid() || !draft.length" (click)="saveAsTemplate(name)">Enregistrer le modèle</button>
      </div>
    </details>
    @if (dirty()) {
      <div class="row save" role="status">
        <span class="grow">{{ valid() ? 'Modifications non enregistrées' : 'Donnez un nom à chaque étape et un montant positif ou nul' }}</span>
        <button class="chip" (click)="discard()">Annuler</button>
        <button class="btn btn-primary" [disabled]="!valid()" (click)="svc.setWorkflow(r.id, draft)">Enregistrer le parcours</button>
      </div>
    }
  `,
  styles: [ENR_STYLES, `
    :host { display: flex; min-height: 0; flex-direction: column; gap: 6px; }
    .summary .grow { display: flex; align-items: baseline; }
    .summary { display: flex; flex-wrap: wrap; align-items: center; gap: 4px 6px; padding-bottom: 6px; border-bottom: 1px solid var(--border); }
    .summary strong { margin-left: 6px; font-size: 1.05rem; font-weight: 800; }
    ol { margin: 0; padding: 0; list-style: none; }
    li:not(.empty) { position: relative; display: grid; grid-template-columns: 20px minmax(0, 1fr); gap: 8px; padding-bottom: 6px; }
    li:not(.empty):not(:last-child)::before { content: ''; position: absolute; top: 28px; bottom: 0; left: 8px; width: 1px; background: var(--border); }
    .num { display: grid; width: 20px; height: 20px; margin-top: 8px; place-items: center; border: 1px solid var(--border); border-radius: 50%; font-size: .6rem; font-weight: 700; }
    .done .num { border-color: var(--ok); background: var(--ok); color: #fff; }
    .late .num { border-color: var(--danger); color: var(--danger); }
    .step { display: flex; flex-wrap: wrap; align-items: center; gap: 4px 8px; padding: 8px 10px; border: 1px solid var(--border); border-radius: 10px; background: var(--surface); }
    .late .step { border-color: color-mix(in srgb, var(--danger) 45%, var(--border)); }
    .top { display: flex; flex-basis: 100%; align-items: center; gap: 1px; }
    .top .name { flex: 1; min-width: 0; font-weight: 600; }
    .top .name.invalid { border-color: var(--danger) !important; }
    .icon { width: 28px; height: 28px; padding: 0; border: 0; border-radius: 7px; background: none; color: var(--muted); cursor: pointer; }
    .icon:hover:not(:disabled) { background: var(--accent-soft); color: var(--accent); }
    .icon:disabled { opacity: .3; cursor: default; }
    .icon.danger:hover { background: color-mix(in srgb, var(--danger) 12%, transparent); color: var(--danger); }
    .fields { display: flex; flex: 1 1 300px; flex-wrap: wrap; gap: 4px 8px; }
    .fields label { display: flex; flex: 1 1 140px; min-width: 0; align-items: center; gap: 4px; color: var(--muted); font-size: .68rem; font-weight: 600; }
    .fields input { flex: 1; width: 100%; min-width: 0; }
    .state { display: flex; align-items: center; gap: 6px; margin-left: auto; }
    .check { display: flex; align-items: center; gap: 6px; }
    summary { cursor: pointer; }
    details .row { margin-top: 4px; }
    .save { position: sticky; bottom: -8px; padding: 9px 12px; border: 1px solid var(--accent); border-radius: 10px; background: var(--canvas); }
  `],
})
export class WorkflowComponent implements OnChanges {
  @Input({ required: true }) r!: Registration;
  readonly svc = inject(EnrollmentsService);
  private readonly dialog = inject(ConfirmService);
  draft: Step[] = [];
  private readonly host: ElementRef<HTMLElement> = inject(ElementRef);

  addStep() {
    this.draft.push({ label: '', amount: 0 });
    // le curseur va directement dans le nom de la nouvelle étape
    setTimeout(() => this.host.nativeElement.querySelector<HTMLInputElement>('li:last-child .name')?.focus());
  }
  /** Paiements saisis (quel que soit leur état) sur l'une de ces étapes. */
  private linked(steps: Step[]) {
    const ids = new Set(steps.map(s => (s as { id?: string }).id).filter(Boolean));
    return this.r.payments.filter(p => !!p.stepId && ids.has(p.stepId)).length;
  }
  /** Un modèle ou une copie ne reprend ni identifiant, ni échéance, ni avancement. */
  private blank(steps: Step[]): Step[] {
    return steps.map(({ label, amount }) => ({ label, amount }));
  }
  saveAsTemplate(input: HTMLInputElement) {
    const name = input.value.trim();
    if (!name || !this.draft.length || !this.valid()) return;
    this.svc.saveTemplate(name, this.blank(this.draft));
    input.value = '';
  }
  async remove(i: number, covered: number) {
    const step = this.draft[i];
    const linked = this.linked([step]);
    const ok = await this.dialog.ask({
      title: 'Retirer l’étape',
      message: (covered > 0 ? `Attention : ${covered / 1000} TND sont déjà payés sur cette étape. ` : '')
        + (linked ? `${linked} paiement(s) lui sont rattachés. ` : '')
        + `L’étape « ${step.label.trim() || 'sans nom'} » sera retirée du parcours.`,
      confirmLabel: 'Retirer',
      tone: 'danger',
    });
    const at = this.draft.indexOf(step);
    if (ok && at >= 0) this.draft.splice(at, 1);
  }
  async discard() {
    if (await this.dialog.ask({ title: 'Annuler les modifications', message: 'Le parcours reviendra à sa dernière version enregistrée.', confirmLabel: 'Abandonner les modifications', tone: 'danger' })) this.reset();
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
  copy() { clip.set({ from: this.r.id, name: this.r.name, steps: this.blank(this.draft) }); }
  async paste() {
    const c = clip();
    if (!c) return;
    if (this.draft.length && !(await this.dialog.ask({ title: 'Remplacer le parcours', message: `Les étapes actuelles seront remplacées par celles de ${c.name}.`
      + (this.linked(this.draft) ? ` Attention : ${this.linked(this.draft)} paiement(s) ne seront plus rattachés à une étape.` : ''), confirmLabel: 'Remplacer', tone: 'danger' }))) return;
    this.draft = this.blank(c.steps);
  }
  views() { return stepViews(this.r, this.draft); }
  valid() { return this.draft.every(s => s.label.trim() && s.amount >= 0); }
  setAmount(s: Step, value: string) { s.amount = Math.round(Number(value) * 1000); }
  move(i: number, d: number) { [this.draft[i], this.draft[i + d]] = [this.draft[i + d], this.draft[i]]; }
  apply(id: string) {
    const t = this.svc.templates().find(x => x.id === Number(id));
    if (t) this.draft.push(...this.blank(t.steps));
  }
}