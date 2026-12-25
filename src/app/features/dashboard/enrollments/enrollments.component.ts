import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { DatePipe, DecimalPipe } from '@angular/common';
import { EnrollmentsService, PaymentMethod, Registration, RegistrationStatus, stepViews } from '../../../core/services/enrollments.service';
import { MEETING_THEME } from '../shared/meetings-shared';
import { WorkflowComponent } from './workflow.component';

const LABEL: Record<RegistrationStatus, string> = {
  pre_registered: 'Pré-inscrit', contacted: 'En discussion', awaiting_payment: 'Attente de paiement',
  enrolled: 'Inscrit', completed: 'Terminé', cancelled: 'Annulé',
};
const PAY_LABEL = { pending: 'En attente', paid: 'Payé', failed: 'Échoué', refunded: 'Remboursé' };

@Component({
  selector: 'app-enrollments',
  standalone: true,
  imports: [DatePipe, DecimalPipe, WorkflowComponent],
  template: `
    <main>
      <h1>Inscriptions et paiements</h1>
      <section class="stats">
        <div><span class="muted">Encaissé</span><strong>{{ totals().paid / 1000 | number }} TND</strong></div>
        <div><span class="muted">Paiements en attente</span><strong>{{ totals().pending / 1000 | number }} TND</strong></div>
        <button [class.on]="lateOnly()" [attr.aria-pressed]="lateOnly()" (click)="lateOnly.set(!lateOnly())"><span class="muted">En retard</span><strong>{{ lateCount() }}</strong></button>
      </section>
      <div class="row"><input class="grow" type="search" aria-label="Rechercher" placeholder="Rechercher un nom ou une formation" (input)="query.set($any($event.target).value)" /></div>
      <nav class="row">
        <button [class.primary]="filter() === 'all'" (click)="filter.set('all')">Toutes ({{ svc.registrations().length }})</button>
        @for (s of statuses; track s) {
          <button [class.primary]="filter() === s" (click)="filter.set(s)">{{ label[s] }} ({{ count(s) }})</button>
        }
      </nav>
      @if (svc.error()) { <p class="alert" role="alert">{{ svc.error() }}</p> }

      <div class="board">
        @for (col of columns(); track col.id; let i = $index) {
          <section class="col" [style.border-top-color]="col.color" (dragover)="$event.preventDefault()" (drop)="drop($event, col.id)">
            <div class="head">
              @if (col.id === null) {
                <strong class="grow">{{ col.title }}</strong>
              } @else {
                <input type="color" aria-label="Couleur" [value]="col.color" (change)="rename(col.id, col.title, $any($event.target).value)" />
                <input class="title" aria-label="Nom de la liste" [value]="col.title" (change)="rename(col.id, $any($event.target).value, col.color)" />
                <button aria-label="Déplacer à gauche" [disabled]="i === 1" (click)="shift(i - 1, -1)">←</button>
                <button aria-label="Déplacer à droite" [disabled]="i === columns().length - 1" (click)="shift(i - 1, 1)">→</button>
                <button class="danger" aria-label="Supprimer la liste" (click)="removeList(col.id, col.title)">✕</button>
              }
              <span class="muted">{{ cards(col.id).length }}</span>
            </div>
            @for (r of cards(col.id); track r.id) {
              <button class="card" draggable="true" (dragstart)="$event.dataTransfer?.setData('text/plain', '' + r.id)" (click)="openId.set(r.id)">
                <strong>{{ r.name }}</strong>
                <span class="muted">{{ r.service }}</span>
                <span class="badge" [attr.data-s]="r.status">{{ label[r.status] }}</span>
                @if (r.price) { <progress [value]="paid(r)" [max]="r.price" aria-label="Part payée"></progress> }
                @if (next(r); as n) { <span class="muted" [class.danger]="n.late">{{ n.step.label }}{{ n.late ? ' (en retard)' : '' }}</span> }
              </button>
            }
          </section>
        }
        <section class="col">
          <input #title placeholder="Nom de la nouvelle liste" aria-label="Nom de la nouvelle liste" />
          <div class="row">
            <input #color type="color" value="#2563eb" aria-label="Couleur" />
            <button class="grow" (click)="title.value.trim() && svc.addList(title.value.trim(), color.value); title.value = ''">Ajouter une liste</button>
          </div>
        </section>
      </div>

      @for (r of opened(); track r.id) {
        <aside class="drawer" aria-label="Dossier">
          <div class="row">
            <label class="grow">Liste
              <select (change)="move(r.id, $any($event.target).value)">
                @for (c of columns(); track c.id) { <option [value]="c.id ?? ''" [selected]="c.id === r.listId">{{ c.title }}</option> }
              </select>
            </label>
            <button (click)="openId.set(null)">Fermer</button>
          </div>
        <article>
          <header class="row">
            <span class="avatar">{{ r.name.charAt(0).toUpperCase() }}</span>
            <div class="grow"><h2>{{ r.name }}</h2><span class="muted">{{ r.service }}, {{ r.createdAt | date:'d MMM yyyy' }}</span></div>
            <span class="badge" [attr.data-s]="r.status">{{ label[r.status] }}</span>
          </header>
          @if (r.price) {
            <progress [value]="paid(r)" [max]="r.price" aria-label="Part payée"></progress>
            <div class="muted">{{ paid(r) / 1000 | number }} sur {{ r.price / 1000 | number }} TND payés</div>
          }
          @if (next(r); as n) { <p [class.danger]="n.late">Prochaine étape : {{ n.step.label }}{{ n.late ? ' (en retard)' : '' }}</p> }
          <div class="row">
            <a class="btn" [href]="'mailto:' + r.email">{{ r.email }}</a>
            @if (r.phone) { <a class="btn" [href]="'tel:' + r.phone">{{ r.phone }}</a> }
          </div>
          <details open>
            <summary>Ouvrir le dossier</summary>
            <p>{{ r.message }}</p>
            @if (r.status !== 'cancelled') { <app-workflow [r]="r" /> }

            <h3>Paiements</h3>
            @for (p of r.payments; track p.id) {
              <div class="row line">
                <span class="grow">{{ p.amount / 1000 | number }} TND, {{ p.method }} <span class="muted">{{ payLabel[p.status] }}</span></span>
                @if (r.status !== 'cancelled') {
                  @if (p.status === 'pending') {
                    <button class="primary" (click)="svc.setPaymentStatus(r.id, p.id, 'paid')">Marquer payé</button>
                    <button (click)="svc.setPaymentStatus(r.id, p.id, 'failed')">Marquer échoué</button>
                  }
                  @if (p.status === 'failed') { <button (click)="svc.setPaymentStatus(r.id, p.id, 'pending')">Relancer</button> }
                  @if (p.status === 'paid') { <button class="danger" (click)="refund(r, p.id)">Rembourser</button> }
                }
              </div>
            } @empty { <p class="muted">Aucun paiement saisi.</p> }
            @if ((r.status === 'awaiting_payment' || r.status === 'enrolled') && suggested(r)) {
              <div class="row">
                <input #amount type="number" min="1" [value]="suggested(r) / 1000" aria-label="Montant en TND" />
                <select #method aria-label="Méthode"><option>Virement</option><option>Carte</option><option>Espèces</option></select>
                <button (click)="addPayment(r, amount.value, method.value)">Ajouter le paiement</button>
              </div>
            }

            <h3>Suivi</h3>
            @for (n of r.notes; track $index) { <p class="muted">{{ n.at | date:'d MMM, HH:mm' }} : {{ n.text }}</p> }
            <div class="row">
              <input #note class="grow" placeholder="Compte rendu de l’échange" aria-label="Note" (keydown.enter)="addNote(r.id, note)" />
              <button (click)="addNote(r.id, note)">Ajouter la note</button>
            </div>
            <div class="row">
              @if (r.status === 'pre_registered') { <button class="primary" (click)="svc.setStatus(r.id, 'contacted')">Marquer contacté</button> }
              @if (r.status === 'enrolled') { <button class="primary" (click)="svc.setStatus(r.id, 'completed')">Terminer la formation</button> }
              @if (r.status === 'cancelled') { <button (click)="svc.setStatus(r.id, 'pre_registered')">Rouvrir</button> }
              @if (r.status === 'pre_registered' || r.status === 'contacted' || r.status === 'awaiting_payment') {
                <button class="danger" (click)="cancel(r)">Annuler l’inscription</button>
              }
            </div>
          </details>
        </article>
        </aside>
      }
    </main>
  `,
  styles: [MEETING_THEME, `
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

    main { max-width: 100%; margin: auto; padding: 16px; }
    .stats { display: grid; grid-template-columns: repeat(auto-fit, minmax(150px, 1fr)); gap: 8px; }
    .stats > * { display: flex; flex-direction: column; text-align: left; padding: 12px; border: 1px solid var(--border); border-radius: 11px; background: var(--surface); }
    .stats strong { font-size: 1.4rem; }
    .stats .on { border: 2px solid #b91c1c; }
    article { background: var(--surface); border: 1px solid var(--border); border-radius: 11px; padding: 14px; margin-top: 10px; }
    h2 { font-size: 1rem; margin: 0; }
    h3 { font-size: .95rem; margin: 16px 0 4px; }
    .avatar { width: 40px; height: 40px; border-radius: 50%; display: grid; place-items: center; background: var(--navy-soft); font-weight: 700; }
    .badge { border-radius: 99px; padding: 3px 10px; font-size: .75rem; background: var(--navy-soft); }
    .badge[data-s=awaiting_payment] { background: #fef3c7; color: #92400e; }
    .badge[data-s=enrolled], .badge[data-s=completed] { background: #dcfce7; color: #166534; }
    .badge[data-s=cancelled] { background: #fee2e2; color: #991b1b; }
    progress { width: 100%; height: 6px; accent-color: #15803d; }
    .line { border-bottom: 1px solid var(--border); padding-bottom: 8px; }
    .board { display: flex; gap: 12px; overflow-x: auto; align-items: flex-start; padding-bottom: 12px; }
    .col { flex: 0 0 280px; box-sizing: border-box; background: var(--navy-soft); border-radius: 12px; border-top: 4px solid transparent; padding: 8px; min-height: 120px; }
    .head { display: flex; gap: 4px; align-items: center; margin-bottom: 8px; }
    .head button { padding: 4px 6px; min-height: 28px; }
    .head input[type=color] { width: 30px; padding: 2px; }
    .title { flex: 1; min-width: 0; font-weight: 700; }
    .card { display: flex; flex-direction: column; align-items: flex-start; gap: 4px; width: 100%; text-align: left; margin-top: 8px; padding: 10px; }
    .drawer { position: fixed; inset: 0 0 0 auto; width: min(560px, 100%); overflow-y: auto; box-sizing: border-box; padding: 12px; padding-bottom: 40px; background: var(--surface); border-left: 1px solid var(--border); box-shadow: -8px 0 24px #0003; z-index: 100; }
    .alert { background: #fee2e2; color: #991b1b; padding: 10px; border-radius: 8px; }
  `],
})
export class EnrollmentsComponent implements OnInit {
  readonly svc = inject(EnrollmentsService);
  readonly label = LABEL;
  readonly payLabel = PAY_LABEL;
  readonly statuses = Object.keys(LABEL) as RegistrationStatus[];
  readonly filter = signal<'all' | RegistrationStatus>('all');
  readonly query = signal('');
  readonly lateOnly = signal(false);
  readonly lateCount = computed(() => this.svc.registrations().filter(r => this.isLate(r)).length);

  readonly displayed = computed(() => {
    const f = this.filter();
    const q = this.query().trim().toLocaleLowerCase();
    return this.svc.registrations().filter(r =>
      (f === 'all' || r.status === f) && (!this.lateOnly() || this.isLate(r)) && `${r.name} ${r.service}`.toLocaleLowerCase().includes(q));
  });
  readonly totals = computed(() => {
    const t = { paid: 0, pending: 0 };
    for (const p of this.svc.registrations().flatMap(r => r.payments ?? [])) {
      if (p?.status === 'paid' || p?.status === 'pending') t[p.status] += p.amount;
    }
    return t;
  });

  isLate(r: Registration) { return stepViews(r).some(v => v.late); }
  next(r: Registration) { return r.status === 'cancelled' ? undefined : stepViews(r).find(v => !v.done); }
  suggested(r: Registration) {
    const free = (r.price ?? 0) - r.payments.filter(p => p.status === 'pending' || p.status === 'paid').reduce((s, p) => s + p.amount, 0);
    const n = stepViews(r).find(v => !v.done && v.step.amount);
    return Math.max(0, n ? Math.min(free, n.step.amount - n.covered) : free);
  }
  addNote(id: number, input: HTMLInputElement) {
    if (input.value.trim()) this.svc.addNote(id, input.value.trim());
    input.value = '';
  }
  cancel(r: Registration) { if (confirm(`Annuler l’inscription de ${r.name} ?`)) this.svc.setStatus(r.id, 'cancelled'); }
  refund(r: Registration, paymentId: number) { if (confirm('Confirmer le remboursement ?')) this.svc.setPaymentStatus(r.id, paymentId, 'refunded'); }
  readonly openId = signal<number | null>(null);
  readonly opened = computed(() => this.svc.registrations().filter(r => r.id === this.openId()));
  readonly columns = computed(() => [{ id: null as number | null, title: 'Nouveaux', color: '#64748b' }, ...this.svc.lists()]);
  cards(listId: number | null) { return this.displayed().filter(r => (r.listId ?? null) === listId); }
  move(id: number, value: string) { this.svc.moveCard(id, value ? Number(value) : null); }
  drop(e: DragEvent, listId: number | null) {
    e.preventDefault();
    const id = Number(e.dataTransfer?.getData('text/plain'));
    const r = this.svc.registrations().find(x => x.id === id);
    if (r && (r.listId ?? null) !== listId) this.svc.moveCard(id, listId);
  }
  rename(id: number, title: string, color: string) { if (title.trim()) this.svc.updateList({ id, title: title.trim(), color }); }
  shift(i: number, d: number) {
    const ids = this.svc.lists().map(l => l.id);
    [ids[i], ids[i + d]] = [ids[i + d], ids[i]];
    this.svc.orderLists(ids);
  }
  removeList(id: number, title: string) { if (confirm(`Supprimer la liste « ${title} » ?`)) this.svc.removeList(id); }
  ngOnInit(): void { this.svc.load(); }
  count(s: RegistrationStatus) { return this.svc.registrations().filter(r => r.status === s).length; }
  paid(r: Registration) { return (r.payments ?? []).filter(p => p.status === 'paid').reduce((s, p) => s + p.amount, 0); }
  millimes(value: string) { return Math.round(Number(value) * 1000); }
  addPayment(r: Registration, amount: string, method: string) {
    this.svc.addPayment(r.id, this.millimes(amount), method as PaymentMethod);
  }
}