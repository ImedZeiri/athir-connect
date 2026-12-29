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
    :host { display: flex; min-height: 0; flex-direction: column; gap: 8px; }
    .summary { display: flex; flex-wrap: wrap; align-items: center; gap: 5px; padding: 7px 10px; border: 1px solid var(--border); border-radius: 8px; background: var(--hover); }
    .summary .grow { display: flex; flex-direction: column; gap: 0; }
    .summary strong { font-size: .95rem; font-weight: 800; font-variant-numeric: tabular-nums; }
    .summary .track { background: var(--surface); }
    ol { margin: 0; padding: 0; list-style: none; }
    li:not(.empty) { position: relative; display: grid; grid-template-columns: 18px minmax(0, 1fr); gap: 7px; padding-bottom: 6px; animation: rise .22s ease-out; }
    li:not(.empty):not(:last-child)::before { content: ''; position: absolute; top: 28px; bottom: 0; left: 8px; width: 2px; background: var(--border); }
    li.done:not(:last-child)::before { background: var(--ok) !important; }
    .num { display: grid; width: 18px; height: 18px; margin-top: 9px; place-items: center; border: 1.5px solid var(--border); border-radius: 50%; font-size: .56rem; font-weight: 750; transition: background .2s, border-color .2s, color .2s; }
    .done .num { border-color: var(--ok); background: var(--ok); color: #fff; }
    .late .num { border-color: var(--danger); color: var(--danger); }
    .step { display: flex; min-width: 0; flex-wrap: wrap; align-items: center; gap: 5px; padding: 6px 8px; border: 1px solid var(--border); border-radius: 8px; background: var(--surface); transition: border-color .18s, box-shadow .18s; }
    .step:focus-within { border-color: var(--accent); box-shadow: 0 6px 18px rgb(17 30 54 / 9%); }
    .late .step { border-color: color-mix(in srgb, var(--danger) 45%, var(--border)); }
    .top { display: flex; min-width: 0; flex-basis: 100%; align-items: center; gap: 2px; }
    .top .name { flex: 1; width: 0; min-width: 0; margin-right: 4px; font-weight: 650; }
    .top .name.invalid { border-color: var(--danger) !important; }
    .icon { flex: none; width: 23px; height: 23px; padding: 0; border: 0; border-radius: 6px; background: none; color: var(--muted); font-size: .7rem; cursor: pointer; transition: background .16s, color .16s; }
    .icon:hover:not(:disabled) { background: var(--accent-soft); color: var(--accent); }
    .icon:disabled { opacity: .3; cursor: default; }
    .icon.danger:hover { background: color-mix(in srgb, var(--danger) 12%, transparent); color: var(--danger); }
    .fields { display: flex; flex: 1 1 100%; flex-wrap: wrap; gap: 6px; }
    .fields label { display: flex; flex: 1 1 130px; min-width: 0; align-items: center; gap: 5px; color: var(--muted); font-size: .61rem; font-weight: 600; }
    .fields input { flex: 1; width: 0; min-width: 0; }
    .state { display: flex; flex: 1; align-items: center; justify-content: space-between; gap: 8px; }
    .check { display: flex; align-items: center; gap: 6px; cursor: pointer; }
    .check input { width: 13px; height: 13px; accent-color: var(--ok); }
    summary { cursor: pointer; }
    details .row { margin-top: 8px; }
    .save { position: sticky; z-index: 1; bottom: -10px; padding: 7px 9px; border: 1px solid var(--accent); border-radius: 8px; background: var(--surface); box-shadow: 0 -6px 22px rgb(17 30 54 / 12%); animation: rise .2s ease-out; }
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
  /** Paiements actifs (payés ou en attente) sur l'une de ces étapes. */
  private linked(steps: Step[]) {
    const ids = new Set(steps.map(s => (s as { id?: string }).id).filter(Boolean));
    return this.r.payments.filter(p => (p.status === 'paid' || p.status === 'pending') && !!p.stepId && ids.has(p.stepId)).length;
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
    if (this.linked([step])) {
      await this.dialog.ask({ title: 'Étape non supprimable', message: 'Des paiements sont rattachés à cette étape. Remboursez-les ou marquez-les comme échoués d’abord.', info: true });
      return;
    }
    const ok = await this.dialog.ask({
      title: 'Retirer l’étape',
      message: (covered > 0 ? `Attention : ${covered / 1000} TND couvrent cette étape. ` : '')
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
    if (this.linked(this.draft)) {
      await this.dialog.ask({ title: 'Remplacement impossible', message: 'Des paiements sont rattachés aux étapes actuelles.', info: true });
      return;
    }
    if (this.draft.length && !(await this.dialog.ask({ title: 'Remplacer le parcours', message: `Les étapes actuelles seront remplacées par celles de ${c.name}.`, confirmLabel: 'Remplacer', tone: 'danger' }))) return;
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
