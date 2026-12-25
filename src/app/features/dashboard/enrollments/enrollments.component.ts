import { Component, ElementRef, HostListener, OnDestroy, OnInit, ViewChild, computed, inject, signal } from '@angular/core';
import { DatePipe, DecimalPipe, NgTemplateOutlet } from '@angular/common';
import { EnrollmentsService, Registration, RegistrationStatus, stepViews } from '../../../core/services/enrollments.service';
import { MEETING_THEME, MeetIconComponent, isTypingTarget } from '../shared/meetings-shared';
import { ENR_STYLES } from './enrollments.styles';
import { PaymentsComponent } from './payments.component';
import { WorkflowComponent } from './workflow.component';
import { StudentAccountComponent } from './student-account.component';
import { NewTicketComponent } from './new-ticket.component';
import { AccountsService } from '../../../core/services/accounts.service';

const LABEL: Record<RegistrationStatus, string> = {
  pre_registered: 'Pré-inscrit', contacted: 'En discussion', awaiting_payment: 'Attente de paiement',
  enrolled: 'Inscrit', completed: 'Terminé', cancelled: 'Annulé',
};
type Sort = 'recent' | 'name' | 'due';
type Tab = 'info' | 'path' | 'payments' | 'follow';

@Component({
  selector: 'app-enrollments',
  standalone: true,
  imports: [DatePipe, DecimalPipe, NgTemplateOutlet, MeetIconComponent, WorkflowComponent, PaymentsComponent, StudentAccountComponent, NewTicketComponent],
  template: `
    <main class="page-wrap">
      <header class="page-header">
        <div>
          <h1>Inscriptions et paiements</h1>
          <p>Suivez chaque dossier, de la pré-inscription au dernier paiement.</p>
        </div>
        <label class="search-box">
          <app-meet-icon name="search" />
          <input #search type="search" [value]="query()" (input)="query.set($any($event.target).value)" placeholder="Nom, email ou téléphone" aria-label="Rechercher" />
          <kbd>/</kbd>
        </label>
      </header>

      <dl class="stats">
        <div><dt>Encaissé</dt><dd>{{ totals().paid / 1000 | number }} <small>TND</small></dd><span class="track"><i [style.width.%]="totals().rate"></i></span></div>
        <div><dt>Paiements en attente</dt><dd>{{ totals().pending / 1000 | number }} <small>TND</small></dd></div>
        <div><dt>Reste à encaisser</dt><dd>{{ totals().rest / 1000 | number }} <small>TND</small></dd></div>
        <div><dt>Dossiers en retard</dt><dd><button [class.warn]="lateCount()" [attr.aria-pressed]="lateOnly()" (click)="lateOnly.set(!lateOnly())">{{ lateCount() }} <small>{{ lateOnly() ? 'Retirer le filtre' : 'Voir' }}</small></button></dd></div>
      </dl>

      <div class="row">
        <div class="segment" role="group" aria-label="Affichage">
          <button [class.active]="!table()" (click)="table.set(false)">Kanban</button>
          <button [class.active]="table()" (click)="table.set(true)"><app-meet-icon name="list" /> Liste</button>
        </div>
        <button class="chip" [class.on]="showArchived()" [attr.aria-pressed]="showArchived()" (click)="showArchived.set(!showArchived()); expandedId.set(null)">Archives ({{ archivedCount() }})</button>
        <span class="grow muted" role="status">{{ displayed().length }} dossier(s)</span>
        <select aria-label="Formation" (change)="service.set($any($event.target).value)">
          <option value="">Toutes les formations</option>
          @for (s of services(); track s) { <option [value]="s" [selected]="service() === s">{{ s }}</option> }
        </select>
        <select aria-label="Trier" (change)="sort.set($any($event.target).value)">
          <option value="recent">Plus récents</option><option value="name">Nom</option><option value="due">Reste à payer</option>
        </select>
        @if (query() || service() || lateOnly()) { <button class="chip" (click)="resetFilters()">Effacer les filtres</button> }
        <button class="chip" [disabled]="!displayed().length" (click)="exportCsv()">Exporter CSV</button>
        @if (!table()) { <button class="chip" [class.on]="adding()" (click)="adding.set(!adding())"><app-meet-icon name="plus" /> Nouvelle liste</button> }
      </div>

      @if (adding() && !table()) {
        <div class="row">
          <input #title placeholder="Nom de la nouvelle liste" aria-label="Nom de la nouvelle liste" (keydown.enter)="title.value.trim() && svc.addList(title.value.trim(), color.value); adding.set(!title.value.trim())" />
          <input #color type="color" value="#2f5fd0" aria-label="Couleur" />
          <button class="chip" (click)="title.value.trim() && svc.addList(title.value.trim(), color.value); adding.set(!title.value.trim())">Ajouter</button>
        </div>
      }
      @if (svc.error()) { <p class="alert" role="alert">{{ svc.error() }}</p> }

      @if (table() || showArchived()) {
        <div class="list">
          @if (displayed().length) {
            <div class="line list-head" aria-hidden="true"><span>Nom</span><span>Liste</span><span>Paiement</span><span>Prochaine étape</span></div>
          }
          @for (r of displayed(); track r.id) {
            <button class="line" [attr.data-id]="r.id" [class.off]="r.status === 'cancelled'" [style.--c]="color(r)" (click)="open(r.id)">
              <span class="person"><span class="initial">{{ r.name.charAt(0).toUpperCase() }}</span><span class="who"><b>{{ r.name }}</b><small>{{ r.service }}</small></span></span>
              <span><span class="badge tone">{{ listName(r) }}</span></span>
              <span class="who"><small>{{ paid(r) / 1000 | number }} / {{ (r.price || 0) / 1000 | number }} TND</small><span class="track"><i [style.width.%]="pct(r)"></i></span></span>
              @if (next(r); as n) { <small [class.late]="n.late">{{ n.step.label }}{{ n.late ? ' (en retard)' : '' }}</small> } @else { <small></small> }
            </button>
          } @empty { <p class="empty">Aucun dossier trouvé. Modifiez la recherche ou les filtres.</p> }
        </div>
      } @else {
        <div class="board">
          @for (col of columns(); track col.id; let i = $index) {
            <section class="col" [style.--c]="col.color" [class.over]="over() === col.id" (dragover)="$event.preventDefault(); over.set(col.id)" (drop)="drop($event, col.id)">
              <div class="head" [class.movable]="col.id !== newId()" [attr.draggable]="col.id !== newId()" (dragstart)="dragList($event, col.id)">
                <input type="color" aria-label="Couleur de la liste" [value]="col.color" (change)="rename(col.id, col.title, $any($event.target).value)" />
                @if (col.code) { <h3>{{ col.title }}</h3> }
                @else { <input class="title" aria-label="Nom de la liste" [value]="col.title" (change)="rename(col.id, $any($event.target).value, col.color)" /> }
                <span class="badge">{{ cards(col.id).length }}</span>
                @if (!col.code) { <button class="icon" aria-label="Supprimer la liste" (click)="removeList(col.id, col.title)"><app-meet-icon name="close" /></button> }
              </div>
              <div class="stack">
                @for (r of cards(col.id); track r.id) {
                  <ng-container *ngTemplateOutlet="card; context: { $implicit: r }" />
                } @empty { <p class="empty">Glissez un dossier ici</p> }
              </div>
              <app-new-ticket [listId]="col.id" [services]="services()" />
            </section>
          }
          <section class="col cancelled" [class.over]="over() === -1" (dragover)="$event.preventDefault(); over.set(-1)" (drop)="dropCancelled($event)">
            <div class="head"><span class="dot"></span><h3>Annulés</h3><span class="badge bad">{{ cancelled().length }}</span></div>
            <div class="stack">
              @for (r of cancelled(); track r.id) {
                <ng-container *ngTemplateOutlet="card; context: { $implicit: r }" />
              } @empty { <p class="empty">Aucun dossier annulé</p> }
            </div>
          </section>
        </div>
      }

      <ng-template #card let-r>
        <div class="card" [style.--c]="color(r)" [attr.data-id]="r.id" [class.open]="expandedId() === r.id" [class.off]="r.status === 'cancelled'"
          [attr.draggable]="expandedId() !== r.id" (dragstart)="dragCard($event, r.id)">
          <button class="summary" [attr.aria-expanded]="expandedId() === r.id" (click)="toggle($event, r.id)">
            <span class="card-top"><span class="service">{{ r.service }}</span><i class="chevron" aria-hidden="true"></i></span>
            <b class="card-name">{{ r.name }}</b>
            <span class="card-phone" [class.missing]="!r.phone">{{ r.phone || 'Sans téléphone' }}</span>
          </button>
          @if (expandedId() === r.id) {
              <div class="details">
                @if (r.price) {
                  <div class="money">
                    <span><small>Payé</small><b>{{ paid(r) / 1000 | number }} TND</b></span>
                    <span><small>Reste</small><b>{{ rest(r) / 1000 | number }} TND</b></span>
                    <span class="track"><i [style.width.%]="pct(r)"></i></span>
                  </div>
                }
                @if (next(r); as n) { <span class="step" [class.late]="n.late">{{ n.step.label }}{{ n.late ? ' (en retard)' : '' }}</span> }
                <div class="meta">
                  <small>{{ r.email }}</small>
                  <small>Inscrit le {{ r.createdAt | date:'d MMM yyyy' }}</small>
                </div>
                <div class="actions">
                  <select aria-label="Déplacer vers" (change)="move(r, $any($event.target))">
                    @for (c of columns(); track c.id) { <option [value]="c.id" [selected]="r.status !== 'cancelled' && c.id === (r.listId ?? newId())">{{ c.title }}</option> }
                    <option value="cancelled" [selected]="r.status === 'cancelled'">Annulés</option>
                  </select>
                  @if (r.phone) {
                    <a class="chip" [href]="'tel:' + r.phone">Appeler</a>
                    <a class="chip" [href]="whatsapp(r)" target="_blank" rel="noopener">WhatsApp</a>
                  }
                  @if (canArchive(r)) { <button class="chip" (click)="toggleArchive(r)">Archiver</button> }
                  @if (rest(r) > 0) { <button class="chip" (click)="open(r.id, 'payments')">Encaisser</button> }
                  <button class="chip on main-action" (click)="open(r.id)">Ouvrir le dossier</button>
                </div>
              </div>
          }
        </div>
      </ng-template>

      @for (r of opened(); track r.id) {
        <div class="shade" [class.closing]="closing()" (click)="close()">
        <section #box class="modal-box" role="dialog" aria-modal="true" [attr.aria-label]="'Dossier de ' + r.name" [style.--c]="color(r)" (click)="$event.stopPropagation()">
          <aside class="side">
            <div class="identity">
              <span class="avatar">{{ r.name.charAt(0).toUpperCase() }}</span>
              <div class="who"><h2>{{ r.name }}</h2><small>{{ r.service }}</small><span class="status">{{ statusLabel(r) }}</span></div>
            </div>
            <nav aria-label="Sections du dossier">
              @for (t of tabs; track t.id) { <button [class.active]="tab() === t.id" [attr.aria-current]="tab() === t.id ? 'page' : null" (click)="tab.set(t.id)">{{ t.label }}</button> }
            </nav>
            @if (r.price) {
              <div class="balance">
                <small>Reste à payer</small>
                <strong>{{ rest(r) / 1000 | number }} TND</strong>
                <span class="track"><i [style.width.%]="pct(r)"></i></span>
                <small>{{ paid(r) / 1000 | number }} sur {{ r.price / 1000 | number }} TND</small>
              </div>
            }
          </aside>

          <div class="main">
            <header class="main-head">
              <h3>{{ tabTitle() }}</h3>
              <button class="icon" aria-label="Fermer" (click)="close()"><app-meet-icon name="close" /></button>
            </header>
            <div class="body">
              <!-- sections masquées et non détruites : la saisie en cours est conservée -->
              <div class="pane" [hidden]="tab() !== 'info'">
                <div class="contacts">
                  @if (r.phone) {
                    <a [href]="'tel:' + r.phone"><b>Appeler</b><small>{{ r.phone }}</small></a>
                    <a class="wa" [href]="whatsapp(r)" target="_blank" rel="noopener"><b>WhatsApp</b><small>Ouvrir la discussion</small></a>
                  }
                  <a [href]="'mailto:' + r.email"><b>Email</b><small>Écrire un message</small></a>
                </div>
                <dl class="infos">
                  <div><dt>Email</dt><dd>{{ r.email }} <button class="icon" aria-label="Copier l’email" (click)="copy(r.email)"><app-meet-icon name="copy" /></button></dd></div>
                  <div><dt>Téléphone</dt><dd>{{ r.phone || 'Non renseigné' }}</dd></div>
                  <div><dt>Inscrit le</dt><dd>{{ r.createdAt | date:'d MMM yyyy' }}</dd></div>
                  <div><dt>Liste</dt><dd>
                    <select aria-label="Liste" (change)="move(r, $any($event.target))">
                      @for (c of columns(); track c.id) { <option [value]="c.id" [selected]="r.status !== 'cancelled' && c.id === (r.listId ?? newId())">{{ c.title }}</option> }
                      <option value="cancelled" [selected]="r.status === 'cancelled'">Annulés</option>
                    </select>
                  </dd></div>
                </dl>
                @if (next(r); as n) { <p class="next" [class.late]="n.late">Prochaine étape : {{ n.step.label }}{{ n.late ? ' (en retard)' : '' }}</p> }
                @if (isEnrolled(r)) { <app-student-account [r]="r" /> }
                @if (r.message) { <div><h4>Message</h4><p class="message">{{ r.message }}</p></div> }
              </div>
              <div [hidden]="tab() !== 'path'">
                @if (r.status !== 'cancelled') { <app-workflow [r]="r" /> } @else { <p class="muted">Rouvrez l’inscription pour modifier son parcours.</p> }
              </div>
              <div [hidden]="tab() !== 'payments'">
                @if (r.phone && rest(r) > 0) { <a class="chip" [href]="whatsapp(r, true)" target="_blank" rel="noopener">Envoyer un rappel de paiement</a> }
                <app-payments [r]="r" />
              </div>
              <div class="pane" [hidden]="tab() !== 'follow'">
                <div class="row">
                  @for (q of quickNotes; track q) { <button class="chip" (click)="svc.addNote(r.id, q); notify('Note ajoutée.')">{{ q }}</button> }
                </div>
                <div class="row">
                  <input #note class="grow" placeholder="Compte rendu de l’échange" aria-label="Note" (keydown.enter)="addNote(r.id, note)" />
                  <button class="btn btn-primary" (click)="addNote(r.id, note)">Ajouter la note</button>
                </div>
                <div>
                  @for (n of r.notes; track $index) { <p class="note"><span class="muted">{{ n.at | date:'d MMM, HH:mm' }}</span><br />{{ n.text }}</p> }
                  @empty { <p class="empty">Aucune note pour ce dossier.</p> }
                </div>
              </div>
            </div>
            <footer>
              @if (r.status === 'cancelled') { <button class="btn btn-soft" (click)="svc.setStatus(r.id, 'pre_registered')">Rouvrir l’inscription</button> }
              @else if (r.status !== 'completed') { <button class="btn btn-danger-soft" (click)="cancel(r)">Annuler l’inscription</button> }
              @if (isArchived(r) || canArchive(r)) {
                <button class="btn btn-soft" (click)="toggleArchive(r)">{{ isArchived(r) ? 'Désarchiver' : 'Archiver' }}</button>
              }
              <button class="btn btn-outline close" (click)="close()">Fermer</button>
            </footer>
          </div>
        </section>
        </div>
      }
      @if (toast()) { <div class="toast" role="status">{{ toast() }}</div> }
    </main>
  `,
  styles: [MEETING_THEME, ENR_STYLES, `
    :host { display: block; min-height: 100%; background: var(--canvas); }
    .page-wrap { display: flex; width: min(1200px, 100%); flex-direction: column; gap: 12px; margin: 0 auto; padding: 16px clamp(12px, 2.5vw, 24px) 32px; }
    .page-header { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 12px; }
    .page-header p { margin: 2px 0 0; color: var(--muted); font-size: .74rem; }
    .search-box { display: flex; width: 270px; height: 32px; align-items: center; gap: 7px; padding: 0 9px; border: 1px solid var(--border); border-radius: 8px; background: var(--surface); color: var(--muted); }
    .search-box:focus-within { border-color: var(--navy); box-shadow: 0 0 0 3px rgb(17 30 54 / 10%); }
    .search-box input:not([type=checkbox]) { width: 100%; min-width: 0; min-height: 0; padding: 0; border: 0; outline: 0; background: transparent; font-size: .74rem; }
    kbd { padding: 1px 6px; border: 1px solid var(--border); border-radius: 5px; background: var(--canvas); font: inherit; font-size: .62rem; }
    app-meet-icon { width: 14px; height: 14px; }
    .stats { display: grid; grid-template-columns: repeat(auto-fit, minmax(140px, 1fr)); gap: 1px; margin: 0; overflow: hidden; border: 1px solid var(--border); border-radius: 12px; background: var(--border); }
    .stats > div { padding: 10px 12px; background: var(--surface); }
    .stats dt { color: var(--muted); font-size: .66rem; }
    .stats dd { margin: 3px 0 0; font-size: 1.1rem; font-weight: 800; }
    .stats small { color: var(--muted); font-size: .62rem; font-weight: 500; }
    .stats button { padding: 0; border: 0; background: none; color: var(--accent); font: inherit; cursor: pointer; }
    .stats button.warn, .late { color: #b91c1c !important; font-weight: 700; }
    .alert { margin: 0; padding: 8px 12px; border-radius: 8px; background: #fee2e2; color: #b91c1c; font-size: .72rem; }

    .board { display: flex; align-items: flex-start; gap: 8px; overflow-x: auto; padding-bottom: 8px; }
    .col { --c: #94a3b8; display: flex; flex: 0 0 188px; flex-direction: column; max-height: max(320px, calc(100dvh - 270px)); border: 1px solid var(--border); border-radius: 14px; background: color-mix(in srgb, var(--c) 4%, var(--canvas)); }
    .col.cancelled { --c: #b91c1c; }
    .col.over { border-color: var(--c); background: color-mix(in srgb, var(--c) 16%, var(--surface)); }
    .head { display: flex; align-items: center; gap: 8px; min-height: 42px; margin-bottom: 8px; padding: 0 11px; border-bottom: 1px solid var(--border); border-radius: 13px 13px 0 0; background: var(--surface); box-shadow: inset 0 3px 0 var(--c); }
    .head.movable { cursor: grab; }
    .head h3, .head .title { flex: 1; min-width: 0; overflow: hidden; font-size: .74rem; font-weight: 750; text-overflow: ellipsis; white-space: nowrap; }
    .head input.title:not([type=color]) { min-height: 24px; padding: 0 2px; border-color: transparent; background: transparent; }
    .head input[type=color] { width: 10px; height: 10px; padding: 0; border: 0; cursor: pointer; }
    .head input[type=color]::-webkit-color-swatch-wrapper { padding: 0; }
    .head input[type=color]::-webkit-color-swatch { border: 0; border-radius: 50%; }
    .head .badge { background: var(--surface); color: var(--ink); }
    .dot { width: 10px; height: 10px; border-radius: 50%; background: var(--c); }
    .icon { display: grid; place-items: center; width: 22px; height: 24px; padding: 0; border: 0; border-radius: 6px; background: none; color: var(--muted); cursor: pointer; }
    .stack { display: flex; min-height: 60px; flex-direction: column; gap: 7px; overflow-y: auto; padding: 0 7px 8px; }
    .card small, .line small { color: var(--muted); font-size: .6rem; }
    .card { flex-shrink: 0; overflow: hidden; border: 1px solid var(--border); border-radius: 14px; background: var(--surface); box-shadow: 0 2px 6px rgb(17 30 54 / 6%); transition: box-shadow 220ms ease, border-color 220ms ease; }
    .card.off { --c: #b91c1c; }
    .summary { display: flex; width: 100%; flex-direction: column; gap: 4px; padding: 8px 0 0; border: 0; background: none; color: var(--ink); font: inherit; text-align: left; cursor: pointer; }
    .card-top { display: flex; align-items: center; justify-content: space-between; gap: 8px; padding: 0 9px; }
    .service { min-width: 0; padding: 2px 8px; border-radius: 99px; background: color-mix(in srgb, var(--c) 13%, var(--surface)); font-size: .6rem; font-weight: 750; overflow-wrap: anywhere; }
    .card-name { padding: 0 9px; font-size: .76rem; line-height: 1.3; letter-spacing: -.01em; overflow-wrap: anywhere; }
    .card-phone { margin-top: 2px; padding: 5px 9px; border-top: 1px solid var(--border-subtle); background: color-mix(in srgb, var(--c) 5%, var(--surface)); font-size: .7rem; font-weight: 650; font-variant-numeric: tabular-nums; }
    .card-phone.missing { color: var(--muted); font-weight: 400; }
    .card.open { border-color: var(--c); box-shadow: 0 8px 20px rgb(11 20 38 / 14%); }
    .card.open .details { animation: reveal 180ms ease-out; }
    @keyframes reveal { from { opacity: 0; transform: translateY(-6px); } }
    .details { display: flex; flex-direction: column; gap: 9px; padding: 10px 11px 11px; border-top: 1px solid var(--border); }
    .money { display: grid; grid-template-columns: 1fr 1fr; gap: 6px; }
    .money span:not(.track) { display: flex; flex-direction: column; }
    .money b { font-size: .76rem; }
    .money .track { grid-column: 1 / -1; }
    .details .step { padding: 6px 8px; border-left: 3px solid var(--c); border-radius: 6px; background: var(--navy-soft); font-size: .64rem; }
    .details .step.late { border-color: #b91c1c; background: #fee2e2; }
    .meta { display: flex; flex-direction: column; gap: 2px; overflow-wrap: anywhere; }
    .actions { display: flex; flex-wrap: wrap; gap: 5px; }
    .actions .chip { flex: 1; justify-content: center; }
    .actions .main-action { flex-basis: 100%; }
    .chevron { width: 6px; height: 6px; margin-right: 3px; border: solid var(--muted); border-width: 0 1.5px 1.5px 0; transform: rotate(45deg); transition: transform 220ms ease; }
    .card.open .chevron { transform: rotate(225deg); }
    .segment { display: flex; gap: 2px; padding: 2px; border-radius: 9px; background: var(--navy-tint); }
    .segment button { display: inline-flex; align-items: center; gap: 5px; height: 28px; padding: 0 12px; border: 0; border-radius: 7px; background: none; color: var(--muted); font: inherit; font-size: .7rem; font-weight: 700; cursor: pointer; }
    .segment button.active { background: var(--surface); color: var(--navy); box-shadow: 0 1px 4px rgb(17 30 54 / 14%); }
    .person { display: flex; min-width: 0; align-items: center; gap: 8px; }
    .initial { display: grid; flex: 0 0 32px; height: 32px; place-items: center; border-radius: 10px; background: color-mix(in srgb, var(--c, #2f5fd0) 14%, var(--surface)); color: var(--c, #2f5fd0); font-size: .72rem; font-weight: 800; }
    .who { display: flex; min-width: 0; flex-direction: column; gap: 2px; }
    .who b { font-size: .74rem; }
    .who b, .who small { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .empty { margin: 0; padding: 18px 8px; border: 1px dashed var(--border); border-radius: 10px; color: var(--muted); font-size: .66rem; text-align: center; }

    .list { display: flex; flex-direction: column; gap: 6px; }
    .line { display: grid; width: 100%; grid-template-columns: minmax(0, 1.4fr) minmax(0, .8fr) minmax(0, 1fr) minmax(0, 1.2fr); align-items: center; column-gap: 12px; padding: 9px 12px; border: 1px solid var(--border); border-left: 4px solid var(--c); border-radius: 10px; background: var(--surface); color: var(--ink); font: inherit; text-align: left; cursor: pointer; }
    .line.off { opacity: .65; }
    .list-head { border-color: transparent; background: none; color: var(--muted); font-size: .64rem; font-weight: 750; padding-block: 0; cursor: default; }
    .badge.tone { background: color-mix(in srgb, var(--c) 14%, var(--surface)); color: var(--c); }

    .shade { position: fixed; z-index: 1300; inset: 0; display: grid; place-items: center; padding: 14px; background: rgb(11 20 38 / 45%); backdrop-filter: blur(2px); animation: fade 220ms ease-out; transition: opacity 240ms ease; }
    .shade.closing { opacity: 0; }
    .modal-box { display: grid; width: min(100%, 780px); height: min(580px, calc(100dvh - 28px)); grid-template-columns: 210px minmax(0, 1fr); grid-template-rows: minmax(0, 1fr); overflow: hidden; border-radius: 16px; background: var(--surface); color: var(--ink); box-shadow: 0 30px 70px rgb(11 20 38 / 35%); }
    .side { display: flex; min-height: 0; flex-direction: column; gap: 18px; overflow-y: auto; padding: 16px 12px; background: linear-gradient(165deg, var(--navy-hover), var(--navy-deep)); color: #fff; }
    .identity { display: flex; flex-direction: column; align-items: flex-start; gap: 10px; padding: 0 6px; }
    .identity .who { max-width: 100%; align-items: flex-start; gap: 3px; }
    .identity h2 { color: #fff; font-size: .95rem; overflow-wrap: anywhere; }
    .identity small { color: rgb(255 255 255 / 65%); font-size: .66rem; }
    .status { margin-top: 3px; padding: 2px 9px; border-radius: 99px; background: rgb(255 255 255 / 14%); font-size: .6rem; font-weight: 750; }
    .avatar { display: grid; width: 48px; height: 48px; place-items: center; border-radius: 14px; background: var(--c); font-size: .95rem; font-weight: 800; }
    .side nav { display: flex; flex-direction: column; gap: 3px; }
    .side nav button { padding: 8px 10px; border: 0; border-radius: 8px; background: none; color: rgb(255 255 255 / 62%); font: inherit; font-size: .72rem; font-weight: 650; text-align: left; white-space: nowrap; cursor: pointer; }
    .side nav button.active { background: rgb(255 255 255 / 14%); color: #fff; }
    .balance { display: flex; flex-direction: column; gap: 5px; margin-top: auto; padding: 10px; border-radius: 10px; background: rgb(255 255 255 / 8%); font-size: .62rem; }
    .balance strong { font-size: 1.05rem; }
    .balance small { opacity: .7; }
    .main { display: flex; min-width: 0; min-height: 0; flex-direction: column; }
    .main-head { display: flex; align-items: center; justify-content: space-between; padding: 10px 14px; border-bottom: 1px solid var(--border); }
    .main-head h3 { font-size: .9rem; }
    .body { min-height: 0; flex: 1; overflow-y: auto; padding: 14px; font-size: .72rem; }
    .pane:not([hidden]) { display: flex; flex-direction: column; gap: 12px; }
    footer { display: flex; flex-wrap: wrap; gap: 6px; padding: 9px 14px; border-top: 1px solid var(--border); background: var(--canvas); }
    footer .close { margin-left: auto; }
    .contacts { display: grid; grid-template-columns: repeat(auto-fit, minmax(120px, 1fr)); gap: 6px; }
    .contacts a { display: flex; min-width: 0; flex-direction: column; align-items: center; gap: 2px; padding: 9px 6px; border: 1px solid var(--border); border-radius: 10px; color: var(--ink); text-decoration: none; }
    .contacts a.wa { border-color: #86efac; background: #f0fdf4; color: #15803d; }
    .contacts small { color: var(--muted); font-size: .58rem; }
    .infos { margin: 0; overflow: hidden; border: 1px solid var(--border); border-radius: 10px; }
    .infos > div { display: flex; min-height: 36px; align-items: center; justify-content: space-between; gap: 10px; padding: 3px 10px; }
    .infos > div + div { border-top: 1px solid var(--border-subtle); }
    .infos dt { color: var(--muted); }
    .infos dd { display: flex; min-width: 0; align-items: center; gap: 4px; margin: 0; font-weight: 650; overflow-wrap: anywhere; }
    .next { margin: 0; padding: 8px 10px; border-radius: 8px; background: var(--navy-soft); }
    .next.late { background: #fee2e2; }
    .message, .note { margin: 6px 0 0; padding: 8px 10px; border: 1px solid var(--border); border-radius: 9px; white-space: pre-line; }
    @media (max-width: 640px) { .modal-box { grid-template-columns: minmax(0, 1fr); grid-template-rows: auto minmax(0, 1fr); height: calc(100dvh - 28px); } .side { gap: 10px; padding: 10px; } .side nav { flex-direction: row; overflow-x: auto; } .identity { flex-direction: row; } .balance { display: none; } }
    @keyframes fade { from { opacity: 0; } }
    @media (prefers-reduced-motion: reduce) { .card, .card.open .details, .shade { animation: none; transition: none; } }
    @media (max-width: 640px) { .search-box { width: 100%; } .line { grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); row-gap: 8px; } .list-head { display: none; } }
    .col { flex-basis: 232px; }
    .card small, .line small { font-size: .7rem; }
    .service, .status { font-size: .66rem; }
    .card-name, .who b, .head h3, .head .title { font-size: .82rem; }
    .card-phone, .body { font-size: .78rem; }
    .segment button { height: 34px; font-size: .76rem; }
    .search-box { height: 36px; }
    .icon { width: 30px; height: 30px; }
    .modal-box { width: min(100%, 880px); height: min(640px, calc(100dvh - 28px)); }
    .actions select { flex-basis: 100%; }
    @media (max-width: 640px) { .search-box { width: 100%; } .modal-box { height: calc(100dvh - 28px); } }

    .page-wrap { gap: 8px; padding: 10px 12px 20px; }
    .page-header p { font-size: .68rem; }
    .search-box { height: 28px; width: 240px; border-radius: 4px; }
    .stats { display: flex; flex-wrap: wrap; gap: 0; border-width: 1px 0; border-radius: 0; background: none; }
    .stats > div { display: flex; flex: 1 1 150px; flex-wrap: wrap; align-items: baseline; justify-content: space-between; column-gap: 8px; padding: 5px 10px; background: none; }
    .stats > div + div { border-left: 1px solid var(--border); }
    .stats dd { margin: 0; font-size: .86rem; }
    .stats .track { flex-basis: 100%; }
    .segment { padding: 0; gap: 0; overflow: hidden; border: 1px solid var(--border); border-radius: 4px; background: var(--surface); }
    .segment button { height: 26px; padding: 0 9px; border-radius: 0; font-size: .7rem; }
    .segment button.active { background: var(--navy); color: #fff; box-shadow: none; }

    .board { gap: 6px; }
    .col { flex-basis: 204px; border: 0; border-radius: 0; background: none; }
    .col.over { outline: 1px dashed var(--c); background: color-mix(in srgb, var(--c) 8%, transparent); }
    .head { min-height: 28px; gap: 6px; margin-bottom: 4px; padding: 0 4px; border-bottom: 2px solid var(--c); border-radius: 0; background: none; box-shadow: none; }
    .head h3, .head .title { font-size: .72rem; }
    .stack { gap: 4px; padding: 0 0 6px; }
    .card { border-left: 3px solid var(--c); border-radius: 4px; box-shadow: none; }
    .card.open { border-color: var(--c); box-shadow: none; }
    .summary { gap: 1px; padding: 5px 0; }
    .card-top, .card-name { padding: 0 7px; }
    .card-name { font-size: .74rem; }
    .service { padding: 0; border-radius: 0; background: none; color: var(--muted); font-size: .62rem; font-weight: 600; }
    .card-phone { margin: 0; padding: 0 7px; border: 0; background: none; color: var(--muted); font-size: .66rem; font-weight: 500; }
    .details { gap: 6px; padding: 6px 7px 7px; }
    .money b { font-size: .72rem; }
    .actions { gap: 3px; }
    .empty { padding: 10px 6px; border-radius: 4px; }

    .list { gap: 0; }
    .line { padding: 5px 9px; border-width: 0 0 1px 3px; border-radius: 0; }
    .line:first-child { border-top-width: 1px; }
    .list-head { padding-block: 2px; border-left-color: transparent; }
    .initial { flex-basis: 24px; height: 24px; border-radius: 4px; }

    .shade { padding: 8px; backdrop-filter: none; }
    .modal-box { width: min(100%, 640px); height: min(520px, calc(100dvh - 16px)); grid-template-columns: minmax(0, 1fr); grid-template-rows: auto minmax(0, 1fr); border-radius: 6px; }
    .side { flex-direction: row; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 6px 10px; overflow: visible; padding: 8px 12px 0; border-top: 3px solid var(--c); border-bottom: 1px solid var(--border); background: var(--surface); color: var(--ink); }
    .identity { min-width: 0; flex: 1; flex-direction: row; align-items: center; gap: 8px; padding: 0; }
    .identity h2 { color: var(--ink); font-size: .86rem; }
    .identity small { color: var(--muted); }
    .avatar { flex-shrink: 0; width: 30px; height: 30px; border-radius: 4px; color: #fff; font-size: .74rem; }
    .status { margin: 0; padding: 0; background: none; color: var(--navy); }
    .balance { flex-direction: row; align-items: baseline; gap: 5px; margin: 0; padding: 0; background: none; }
    .balance .track, .balance small:last-child { display: none; }
    .balance strong { font-size: .86rem; }
    .side nav { order: 3; flex-basis: 100%; flex-direction: row; gap: 2px; overflow-x: auto; }
    .side nav button { padding: 5px 10px; border-bottom: 2px solid transparent; border-radius: 0; color: var(--muted); font-size: .72rem; }
    .side nav button.active { border-bottom-color: var(--navy); background: none; color: var(--navy); }
    .main-head { display: flex; justify-content: flex-end; position: absolute; top: 6px; right: 8px; padding: 0; border: 0; }
    .main-head h3 { display: none; }
    .modal-box { position: relative; }
    .side { padding-right: 44px; }
    .icon { width: 24px; height: 24px; }
    .body { padding: 10px 12px; font-size: .72rem; }
    .pane:not([hidden]) { gap: 8px; }
    footer { gap: 4px; padding: 6px 12px; }
    .contacts a { flex-direction: row; justify-content: center; padding: 5px; border-radius: 4px; }
    .contacts small { display: none; }
    .infos { border-radius: 4px; }
    .infos > div { min-height: 28px; padding: 1px 8px; }
    .next, .message, .note { padding: 5px 8px; border-radius: 4px; }
    @media (max-width: 640px) { .search-box { width: 100%; } .modal-box { height: calc(100dvh - 16px); } .balance { display: none; } }
  `],
})
export class EnrollmentsComponent implements OnInit, OnDestroy {
  readonly svc = inject(EnrollmentsService);
  readonly label = LABEL;
  private readonly accounts = inject(AccountsService);
  readonly tabs: { id: Tab; label: string }[] = [{ id: 'info', label: 'Aperçu' }, { id: 'path', label: 'Parcours' }, { id: 'payments', label: 'Paiements' }, { id: 'follow', label: 'Suivi' }];
  readonly quickNotes = ['Appelé, sans réponse', 'À rappeler', 'Informations envoyées'];
  readonly query = signal('');
  readonly service = signal('');
  readonly sort = signal<Sort>('recent');
  readonly lateOnly = signal(false);
  readonly table = signal(false);
  readonly tab = signal<Tab>('info');
  readonly toast = signal('');
  readonly adding = signal(false);
  readonly expandedId = signal<number | null>(null);
  readonly closing = signal(false);
  readonly over = signal<number | null>(null);
  readonly showArchived = signal(false);
  readonly archivedCount = computed(() => this.svc.registrations().filter(r => r.archived).length);
  readonly openId = signal<number | null>(null);
  private toastTimer?: ReturnType<typeof setTimeout>;

  @ViewChild('search') private searchInput?: ElementRef<HTMLInputElement>;
  @ViewChild(WorkflowComponent) private workflow?: WorkflowComponent;

  readonly opened = computed(() => this.svc.registrations().filter(r => r.id === this.openId()));
  /** La liste des nouvelles demandes reste première, quel que soit l’ordre reçu du serveur. */
  readonly columns = computed(() => [...this.svc.lists()].sort((a, b) => Number(b.code === 'new') - Number(a.code === 'new')));
  readonly newId = computed(() => this.columns().find(l => l.code === 'new')?.id ?? null);
  readonly services = computed(() => [...new Set(this.svc.registrations().map(r => r.service))].sort());
  readonly lateCount = computed(() => this.svc.registrations().filter(r => !this.isArchived(r) && this.isLate(r)).length);
  readonly displayed = computed(() => {
    const q = this.query().trim().toLocaleLowerCase();
    const service = this.service(), sort = this.sort();
    return this.svc.registrations()
      .filter(r => this.isArchived(r) === this.showArchived() && (!service || r.service === service) && (!this.lateOnly() || this.isLate(r))
        && `${r.name} ${r.service} ${r.email} ${r.phone ?? ''}`.toLocaleLowerCase().includes(q))
      // les annulés restent toujours à la fin
      .sort((a, b) => Number(a.status === 'cancelled') - Number(b.status === 'cancelled') || (sort === 'name' ? a.name.localeCompare(b.name, 'fr')
        : sort === 'due' ? this.rest(b) - this.rest(a)
        : String(b.createdAt).localeCompare(String(a.createdAt))));
  });
  readonly cancelled = computed(() => this.displayed().filter(r => r.status === 'cancelled'));
  readonly totals = computed(() => {
    const all = this.svc.registrations();
    let paid = 0, pending = 0, rest = 0;
    for (const r of all) {
      for (const p of r.payments ?? []) {
        if (p.status === 'paid') paid += p.amount;
        if (p.status === 'pending') pending += p.amount;
      }
      if (!this.isArchived(r)) rest += this.rest(r);
    }
    return { paid, pending, rest, rate: paid + rest ? paid / (paid + rest) * 100 : 0 };
  });

  ngOnInit(): void { this.svc.load(); }
  ngOnDestroy(): void { clearTimeout(this.toastTimer); }

  @HostListener('document:dragend')
  onDragEnd(): void { this.over.set(null); }

  @HostListener('document:keydown', ['$event'])
  onKey(e: KeyboardEvent): void {
    if (e.key === 'Escape' && this.openId() !== null) this.close();
    else if (e.key === 'Escape') this.expandedId.set(null);
    else if (e.key === '/' && this.openId() === null && !isTypingTarget(e.target)) {
      e.preventDefault();
      this.searchInput?.nativeElement.focus();
    }
  }

  /** La carte s’ouvre sur place ; une seule à la fois. */
  toggle(e: Event, id: number) {
    if (this.expandedId() === id) { this.expandedId.set(null); return; }
    const card = (e.currentTarget as HTMLElement).parentElement!;
    this.expandedId.set(id);
    // après le rendu : on fait défiler juste assez pour voir toute la carte
    const behavior = matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth';
    setTimeout(() => card.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior }));
  }

  dragList(e: DragEvent, id: number) {
    e.dataTransfer?.setData('text/list', String(id));
    const column = (e.currentTarget as HTMLElement).parentElement;
    if (column) e.dataTransfer?.setDragImage(column, 20, 20);
  }
  dragCard(e: DragEvent, id: number) {
    e.dataTransfer?.setData('text/plain', String(id));
  }
  open(id: number, tab: Tab = 'info') { this.closing.set(false); this.tab.set(tab); this.openId.set(id); }

  private box?: HTMLElement;
  @ViewChild('box') set modalBox(ref: ElementRef<HTMLElement> | undefined) {
    this.box = ref?.nativeElement;
    // après le rendu du contenu, avant l'affichage à l'écran
    if (this.box) queueMicrotask(() => this.zoom(false));
  }
  /** La fenêtre part de la carte (ou de la ligne) d'origine, et y retourne à la fermeture. */
  private zoom(back: boolean, done?: () => void): void {
    const box = this.box;
    if (!box || matchMedia('(prefers-reduced-motion: reduce)').matches) { done?.(); return; }
    const from = document.querySelector(`[data-id="${this.openId()}"]`)?.getBoundingClientRect();
    const to = box.getBoundingClientRect();
    const start = from
      ? `translate(${from.left + from.width / 2 - to.left - to.width / 2}px, ${from.top + from.height / 2 - to.top - to.height / 2}px) scale(${from.width / to.width}, ${from.height / to.height})`
      : 'scale(.9)';
    const frames: Keyframe[] = back
      ? [{ transform: 'none', opacity: 1 }, { transform: start, opacity: 0 }]
      : [{ transform: start, opacity: .5 }, { transform: 'translateY(-10px) scale(1.025)', opacity: 1, offset: .75 }, { transform: 'none', opacity: 1 }];
    const animation = box.animate(frames, { duration: back ? 240 : 420, easing: 'cubic-bezier(.2,.8,.2,1)', fill: back ? 'forwards' : 'none' });
    if (done) animation.onfinish = done;
  }
  close() {
    if (this.closing()) return;
    if (this.workflow?.dirty() && !confirm('Fermer sans enregistrer le parcours ?')) return;
    this.closing.set(true);
    this.zoom(true, () => { this.openId.set(null); this.closing.set(false); });
  }
  tabTitle() { return this.tabs.find(t => t.id === this.tab())!.label; }
  isArchived(r: Registration) { return !!r.archived; }
  canArchive(r: Registration) { return r.status === 'cancelled' || (r.listId ?? this.newId()) === this.newId(); }
  toggleArchive(r: Registration) {
    const archived = !r.archived;
    this.svc.setArchived(r.id, archived).subscribe({
      next: () => {
        this.expandedId.set(null);
        this.svc.load();
        this.notify(archived ? 'Dossier archivé.' : 'Dossier restauré.');
      },
      error: e => this.notify(e.error?.message ?? 'Archivage impossible.'),
    });
  }
  statusLabel(r: Registration) { return LABEL[r.status]; }
  resetFilters() { this.query.set(''); this.service.set(''); this.lateOnly.set(false); }
  isLate(r: Registration) { return r.status !== 'cancelled' && stepViews(r).some(v => v.late); }
  next(r: Registration) { return r.status === 'cancelled' ? undefined : stepViews(r).find(v => !v.done); }
  paid(r: Registration) { return (r.payments ?? []).filter(p => p.status === 'paid').reduce((s, p) => s + p.amount, 0); }
  rest(r: Registration) { return r.status === 'cancelled' ? 0 : Math.max(0, (r.price || 0) - this.paid(r)); }
  pct(r: Registration) { return r.price ? Math.min(100, this.paid(r) / r.price * 100) : 0; }
  listName(r: Registration) { return r.status === 'cancelled' ? 'Annulés' : this.columns().find(c => c.id === (r.listId ?? this.newId()))?.title ?? LABEL[r.status]; }
  cards(listId: number) { return this.displayed().filter(r => r.status !== 'cancelled' && (r.listId ?? this.newId()) === listId); }
  color(r: Registration) { return r.status === 'cancelled' ? '#b91c1c' : this.columns().find(c => c.id === (r.listId ?? this.newId()))?.color ?? '#2f5fd0'; }
  move(r: Registration, select: HTMLSelectElement) {
    if (select.value !== 'cancelled') { this.place(r, Number(select.value)); return; }
    if (!this.cancel(r)) select.value = String(r.listId ?? this.newId());
  }
  /** Sortir un dossier de « Annulés » le rouvre avant de le déplacer. */
  private place(r: Registration, listId: number) {
    if (r.status === 'cancelled') this.svc.setStatus(r.id, 'pre_registered');
    if ((r.listId ?? this.newId()) === listId) return;
    this.svc.moveCard(r.id, listId);
    if (this.isEnrolledList(listId)) this.createStudent(r);
  }
  /** La liste « Inscrit » (pas « Pré-inscrit »). */
  private isEnrolledList(listId: number | null | undefined) {
    const list = this.columns().find(l => l.id === listId);
    return !!list && (list.code === 'enrolled' || /^inscrits?$/i.test(list.title.trim()));
  }
  isEnrolled(r: Registration) {
    return r.status !== 'cancelled' && (r.status === 'enrolled' || r.status === 'completed' || this.isEnrolledList(r.listId));
  }
  /** Crée le compte s’il n’existe pas, puis ouvre le dossier pour choisir la classe. */
  private createStudent(r: Registration) {
    this.accounts.ensureStudent({ name: r.name, email: r.email, phone: r.phone || undefined }).subscribe({
      next: res => {
        this.notify(res.created ? `Compte élève créé (mot de passe : ${res.password}).` : 'Compte élève déjà existant.');
        if (this.openId() === null) this.open(r.id);
      },
      error: e => alert(`Compte élève non créé : ${e.error?.message ?? 'erreur inconnue'}`),
    });
  }
  dropCancelled(e: DragEvent) {
    e.preventDefault();
    this.over.set(null);
    const id = Number(e.dataTransfer?.getData('text/plain'));
    const r = this.svc.registrations().find(x => x.id === id);
    if (r && r.status !== 'cancelled') this.cancel(r);
  }

  addNote(id: number, input: HTMLInputElement) {
    if (!input.value.trim()) return;
    this.svc.addNote(id, input.value.trim());
    input.value = '';
    this.notify('Note ajoutée.');
  }
  cancel(r: Registration): boolean {
    const ok = confirm(`Annuler l’inscription de ${r.name} ?`);
    if (ok) this.svc.setStatus(r.id, 'cancelled');
    return ok;
  }

  whatsapp(r: Registration, reminder = false): string {
    const raw = (r.phone ?? '').replace(/[\s.-]/g, '').replace(/^00/, '+');
    const phone = raw.startsWith('+') ? raw.slice(1) : '216' + raw;
    const text = reminder ? `Bonjour ${r.name}, il reste ${this.rest(r) / 1000} TND à régler pour ${r.service}. Merci.` : `Bonjour ${r.name},`;
    return `https://wa.me/${phone}?text=${encodeURIComponent(text)}`;
  }
  async copy(text: string) {
    try { await navigator.clipboard.writeText(text); this.notify('Email copié.'); }
    catch { this.notify('Copie impossible dans ce navigateur.'); }
  }
  notify(message: string) {
    clearTimeout(this.toastTimer);
    this.toast.set(message);
    this.toastTimer = setTimeout(() => this.toast.set(''), 2400);
  }
  exportCsv() {
    const rows = [['Nom', 'Email', 'Téléphone', 'Formation', 'Liste', 'Prix (TND)', 'Payé (TND)', 'Reste (TND)'],
      ...this.displayed().map(r => [r.name, r.email, r.phone ?? '', r.service, this.listName(r),
        String((r.price || 0) / 1000), String(this.paid(r) / 1000), String(this.rest(r) / 1000)])];
    const cell = (v: string) => `"${(/^[=+\-@]/.test(v) ? `'${v}` : v).replace(/"/g, '""')}"`;
    const url = URL.createObjectURL(new Blob(['\ufeff' + rows.map(x => x.map(cell).join(';')).join('\r\n')], { type: 'text/csv;charset=utf-8' }));
    const a = document.createElement('a');
    a.href = url; a.download = 'inscriptions.csv'; a.click();
    URL.revokeObjectURL(url);
    this.notify(`${rows.length - 1} dossier(s) exporté(s).`);
  }

  /** Reçoit soit une liste (réorganisation), soit une carte. */
  drop(e: DragEvent, listId: number) {
    e.preventDefault();
    this.over.set(null);
    const list = Number(e.dataTransfer?.getData('text/list'));
    if (list) {
      if (list === this.newId() || listId === this.newId()) return;
      const ids = this.columns().map(l => l.id);
      const from = ids.indexOf(list), to = ids.indexOf(listId);
      if (from < 0 || from === to) return;
      ids.splice(to, 0, ...ids.splice(from, 1));
      this.svc.orderLists(ids);
      return;
    }
    const id = Number(e.dataTransfer?.getData('text/plain'));
    const r = this.svc.registrations().find(x => x.id === id);
    if (r) this.place(r, listId);
  }
  rename(id: number, title: string, color: string) { if (title.trim()) this.svc.updateList({ id, title: title.trim(), color }); }
  removeList(id: number, title: string) { if (confirm(`Supprimer la liste « ${title} » ?`)) this.svc.removeList(id); }
}