import { Component, ElementRef, HostListener, OnDestroy, OnInit, ViewChild, computed, inject, signal } from '@angular/core';
import { DatePipe, DecimalPipe, NgTemplateOutlet } from '@angular/common';
import { EnrollmentsService, Registration, RegistrationStatus, stepViews } from '../../../core/services/enrollments.service';
import { MeetIconComponent, isTypingTarget } from '../shared/meetings-shared';
import { ENR_STYLES } from './enrollments.styles';
import { ConfirmDialogComponent, ConfirmService } from './confirm-dialog';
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
  imports: [DatePipe, DecimalPipe, NgTemplateOutlet, MeetIconComponent, WorkflowComponent, PaymentsComponent, StudentAccountComponent, NewTicketComponent, ConfirmDialogComponent],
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
              @if (r.status === 'cancelled') { <button class="btn" (click)="reopen(r)">Rouvrir l’inscription</button> }
              @else if (r.status !== 'completed') { <button class="btn btn-danger" (click)="cancel(r)">Annuler l’inscription</button> }
              @if (isArchived(r) || canArchive(r)) {
                <button class="btn" (click)="toggleArchive(r)">{{ isArchived(r) ? 'Désarchiver' : 'Archiver' }}</button>
              }
              <button class="btn close" (click)="close()">Fermer</button>
            </footer>
          </div>
        </section>
        </div>
      }
      @if (dialog.pending()) { <app-confirm-dialog /> }
      @if (toast()) { <div class="toast" role="status">{{ toast() }}</div> }
    </main>
  `,
  styles: [ENR_STYLES, `
    :host { display: block; min-height: 100%; }
    .page-wrap { display: flex; flex-direction: column; gap: 12px; width: min(1200px, 100%); margin: 0 auto; padding: 16px clamp(12px, 2.5vw, 24px) 32px; }
    .page-wrap > * { min-width: 0; margin-block: 0; }
    .page-header { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 12px; }
    .page-header p { margin: 2px 0 0; color: var(--muted); font-size: .74rem; }
    app-meet-icon { width: 14px; height: 14px; }

    .search-box { display: flex; width: 270px; height: 32px; align-items: center; gap: 7px; padding: 0 9px; border: 1px solid var(--border); border-radius: 8px; background: var(--surface); color: var(--muted); }
    .search-box:focus-within { border-color: var(--accent); box-shadow: 0 0 0 3px var(--accent-soft); }
    .search-box input:not([type=checkbox]):not([type=color]):not([type=file]) { width: 100%; min-width: 0; min-height: 0; padding: 0; border: 0; outline: 0; background: transparent; }
    kbd { padding: 1px 6px; border: 1px solid var(--border); border-radius: 5px; background: var(--hover); font: inherit; font-size: .68rem; }

    .stats { display: flex; flex-wrap: wrap; margin: 0; overflow: hidden; border: 1px solid var(--border); border-radius: 12px; background: var(--surface); }
    .stats > div { display: flex; flex: 1 1 170px; flex-wrap: wrap; align-items: baseline; justify-content: space-between; column-gap: 8px; padding: 10px 12px; box-shadow: 1px 0 0 var(--border), 0 1px 0 var(--border); }
    .stats dt { color: var(--muted); font-size: .66rem; }
    .stats dd { margin: 0; font-size: 1.1rem; font-weight: 800; font-variant-numeric: tabular-nums; }
    .stats small { color: var(--muted); font-size: .65rem; font-weight: 500; }
    .stats .track { flex-basis: 100%; height: 3px; }
    .stats button { padding: 0; border: 0; background: none; color: var(--accent); font: inherit; cursor: pointer; }
    .stats button.warn, .late { color: var(--danger) !important; font-weight: 700; }
    .alert { margin: 0; padding: 6px 10px; border: 1px solid color-mix(in srgb, var(--danger) 30%, var(--border)); border-radius: 6px; background: color-mix(in srgb, var(--danger) 8%, var(--surface)); color: var(--danger); font-size: .74rem; }

    .segment { display: inline-flex; gap: 2px; padding: 2px; border: 0; border-radius: 8px; background: var(--navy-tint); }
    .segment button { display: inline-flex; align-items: center; gap: 4px; height: 24px; padding: 0 9px; border: 0; border-radius: 6px; background: none; color: var(--muted); font: inherit; font-size: .7rem; font-weight: 700; cursor: pointer; }
    .segment button.active { background: var(--surface); color: var(--navy); box-shadow: 0 1px 4px rgb(17 30 54 / 14%); }

    /* ── Kanban ── */
    .board { display: flex; align-items: flex-start; gap: 6px; overflow-x: auto; padding-bottom: 6px; }
    .col { --c: #94a3b8; display: flex; flex: 1 0 184px; max-width: 280px; flex-direction: column; max-height: max(320px, calc(100dvh - 190px)); padding: 0 5px; border: 1px solid var(--border); border-radius: 12px; background: var(--hover); }
    .col.cancelled { --c: var(--danger); }
    .col.over { border: 1px dashed var(--accent); background: var(--accent-soft); }
    .head { display: flex; align-items: center; gap: 6px; min-height: 28px; margin-bottom: 5px; padding: 0 2px; border-bottom: 2px solid var(--c); }
    .head.movable { cursor: grab; }
    .head h3, .head .title { flex: 1; min-width: 0; overflow: hidden; font-size: .74rem; font-weight: 650; text-overflow: ellipsis; white-space: nowrap; }
    .head input.title:not([type=color]):not([type=checkbox]):not([type=file]) { min-height: 22px; padding: 0 2px; border-color: transparent; background: transparent; font-size: .74rem; }
    .head input[type=color] { width: 9px; height: 9px; padding: 0; border: 0; cursor: pointer; }
    .head input[type=color]::-webkit-color-swatch-wrapper { padding: 0; }
    .head input[type=color]::-webkit-color-swatch { border: 0; border-radius: 50%; }
    .head .badge { background: var(--surface); }
    .dot { width: 9px; height: 9px; border-radius: 50%; background: var(--c); }
    .icon { display: inline-flex; align-items: center; justify-content: center; flex: none; width: 22px; height: 22px; padding: 0; border: 0; border-radius: 5px; background: none; color: var(--muted); cursor: pointer; }
    .icon:hover { background: var(--accent-soft); color: var(--accent); }
    .stack { display: flex; min-height: 30px; flex-direction: column; gap: 4px; overflow-y: auto; padding-bottom: 5px; }

    .card { flex-shrink: 0; overflow: hidden; border: 1px solid var(--border); border-left: 3px solid var(--c); border-radius: 10px; background: var(--surface); transition: border-color .15s, box-shadow .15s; }
    .card:hover { border-color: var(--accent); border-left-color: var(--c); box-shadow: var(--a-elev); }
    .card.open { border-color: var(--accent); border-left-color: var(--c); }
    .card.off { --c: var(--danger); }
    .summary { display: flex; width: 100%; flex-direction: column; gap: 0; padding: 5px 8px; border: 0; background: none; color: inherit; font: inherit; text-align: left; cursor: pointer; }
    .card-top { display: flex; align-items: center; justify-content: space-between; gap: 6px; }
    .service { min-width: 0; overflow: hidden; color: var(--muted); font-size: .62rem; font-weight: 600; letter-spacing: .03em; text-overflow: ellipsis; text-transform: uppercase; white-space: nowrap; }
    .service::before { content: ''; flex: none; width: 8px; height: 8px; border-radius: 50%; background: var(--c); }
    .card-name { font-size: .76rem; font-weight: 600; line-height: 1.3; overflow-wrap: anywhere; }
    .card-phone { color: var(--muted); font-size: .68rem; font-variant-numeric: tabular-nums; }
    .card-phone.missing { font-style: italic; }
    .chevron { flex: none; width: 5px; height: 5px; margin-right: 2px; border: solid var(--muted); border-width: 0 1.5px 1.5px 0; transform: rotate(45deg); transition: transform .2s; }
    .card.open .chevron { transform: rotate(225deg); }
    .details { display: flex; flex-direction: column; gap: 5px; padding: 6px 8px; border-top: 1px solid var(--border); animation: reveal .18s ease-out; }
    .money { display: grid; grid-template-columns: 1fr 1fr; gap: 6px; }
    .money span:not(.track) { display: flex; flex-direction: column; }
    .money .track { grid-column: 1 / -1; }
    .money b { font-size: .72rem; }
    .money small, .meta small { color: var(--muted); font-size: .65rem; }
    .step { padding: 3px 6px; border-left: 2px solid var(--accent); border-radius: 4px; background: var(--hover); font-size: .68rem; }
    .step.late { border-color: var(--danger); background: color-mix(in srgb, var(--danger) 10%, var(--surface)); }
    .meta { display: flex; flex-direction: column; gap: 2px; overflow-wrap: anywhere; }
    .actions { display: flex; flex-wrap: wrap; gap: 3px; }
    .actions select { flex-basis: 100%; }
    .actions .chip { flex: 1; }
    .actions .main-action { flex-basis: 100%; }

    /* ── Liste ── */
    .list { display: flex; flex-direction: column; overflow: hidden; border: 1px solid var(--border); border-radius: var(--radius); background: var(--surface); }
    .line { display: grid; width: 100%; min-height: 48px; grid-template-columns: minmax(0, 1.4fr) minmax(0, .8fr) minmax(0, 1fr) minmax(0, 1.2fr); align-items: center; gap: 10px; padding: 9px 12px; border: 0; border-top: 1px solid var(--border); background: none; color: inherit; font: inherit; text-align: left; cursor: pointer; column-gap: 12px; }
    .line:first-child { border-top: 0; }
    button.line:hover { background: var(--hover); }
    .line.off { opacity: .65; }
    .line small { color: var(--muted); font-size: .7rem; }
    .list-head { min-height: 26px; background: var(--navy-soft); color: var(--muted); font-size: .62rem; font-weight: 750; cursor: default; letter-spacing: .03em; text-transform: uppercase; }
    .list > .empty { border: 0; }
    .badge.tone { background: color-mix(in srgb, var(--c) 14%, var(--surface)); color: var(--c); }
    .person { display: flex; min-width: 0; align-items: center; gap: 7px; }
    .initial { display: grid; flex: 0 0 28px; height: 28px; place-items: center; border-radius: 50%; background: color-mix(in srgb, var(--c, var(--accent)) 12%, transparent); color: var(--c, var(--accent)); font-size: .56rem; font-weight: 700; }
    .who { display: flex; min-width: 0; flex-direction: column; gap: 0; }
    .who b { font-size: .76rem; font-weight: 600; line-height: 1.3; }
    .who b, .who small { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }

    /* ── Dossier (modale) ── */
    .shade { position: fixed; z-index: 1300; inset: 0; display: grid; place-items: center; padding: 16px; background: rgb(11 20 38 / 45%); animation: fade .22s ease-out; transition: opacity .24s; backdrop-filter: blur(2px); }
    .shade.closing { opacity: 0; }
    .modal-box { position: relative; display: flex; flex-direction: column; width: min(100%, 620px); min-height: min(360px, calc(100dvh - 24px)); max-height: min(560px, calc(100dvh - 24px)); overflow: hidden; border-radius: 16px; background: var(--surface); box-shadow: 0 30px 70px rgb(11 20 38 / 35%); }
    .side { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 4px 10px; padding: 8px 40px 0 12px; border-bottom: 1px solid var(--border); }
    .identity { display: flex; min-width: 0; flex: 1; align-items: center; gap: 8px; }
    .identity h2 { overflow-wrap: anywhere; }
    .identity small { color: var(--muted); font-size: .68rem; }
    .avatar { display: grid; flex: none; width: 46px; height: 46px; place-items: center; border-radius: 50%; background: color-mix(in srgb, var(--c) 14%, var(--surface)); color: var(--c); font-size: .8rem; font-weight: 700; }
    .status { color: var(--accent); font-size: .66rem; font-weight: 650; }
    .balance { display: flex; align-items: baseline; gap: 6px; font-size: .74rem; }
    .balance small { color: var(--muted); }
    .balance strong { font-size: .95rem; }
    .balance .track, .balance small:last-child { display: none; }
    .side nav { display: flex; order: 3; flex-basis: 100%; gap: 2px; overflow-x: auto; }
    .side nav button { min-height: 28px; padding: 0 9px; border: 0; border-bottom: 2px solid transparent; background: none; color: var(--muted); font: inherit; font-size: .74rem; font-weight: 600; white-space: nowrap; cursor: pointer; }
    .side nav button.active { border-bottom-color: var(--accent); color: var(--accent); }
    .main { display: flex; flex: 1; min-width: 0; min-height: 0; flex-direction: column; }
    .main-head { position: absolute; top: 8px; right: 8px; }
    .main-head h3 { display: none; }
    .body { flex: 1; min-height: 0; overflow-y: auto; padding: 8px 12px; font-size: .74rem; }
    .pane:not([hidden]) { display: flex; flex-direction: column; gap: 8px; }
    footer { display: flex; flex-wrap: wrap; gap: 6px; padding: 6px 12px; border-top: 1px solid var(--border); }
    footer .close { margin-left: auto; }
    .contacts { display: grid; grid-template-columns: repeat(auto-fit, minmax(120px, 1fr)); gap: 8px; }
    .contacts a { display: flex; min-width: 0; min-height: 26px; align-items: center; justify-content: center; border: 1px solid var(--border); border-radius: 6px; color: inherit; text-decoration: none; }
    .contacts a:hover { border-color: var(--accent); background: var(--accent-soft); color: var(--accent); }
    .contacts a.wa { color: var(--ok); }
    .contacts small { display: none; }
    .infos { margin: 0; overflow: hidden; border: 1px solid var(--border); border-radius: var(--radius); }
    .infos > div { display: flex; min-height: 28px; align-items: center; justify-content: space-between; gap: 8px; padding: 1px 8px; }
    .infos > div + div { border-top: 1px solid var(--border); }
    .infos dt { color: var(--muted); }
    .infos dd { display: flex; min-width: 0; align-items: center; gap: 4px; margin: 0; font-weight: 600; overflow-wrap: anywhere; }
    .next { margin: 0; padding: 5px 8px; border-radius: 6px; background: var(--hover); }
    .next.late { background: color-mix(in srgb, var(--danger) 10%, var(--surface)); }
    .message, .note { margin: 4px 0 0; padding: 5px 8px; border: 1px solid var(--border); border-radius: 6px; white-space: pre-line; }
    .toast { position: fixed; left: 50%; bottom: 1rem; z-index: 1350; max-width: calc(100vw - 2rem); padding: 9px 14px; transform: translateX(-50%); border-radius: 10px; background: #1f2937; color: #fff; font-size: .8rem; box-shadow: 0 10px 28px rgba(0, 0, 0, .28); }

    @keyframes reveal { from { opacity: 0; transform: translateY(-6px); } }
    @keyframes fade { from { opacity: 0; } }
    @media (max-width: 640px) {
      .search-box { width: 100%; }
      .line { grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); row-gap: 8px; padding-block: 10px; }
      .list-head { display: none; }
      .modal-box { max-height: calc(100dvh - 16px); }
      .shade { padding: 8px; }
      .balance { display: none; }
    }
    @media (prefers-reduced-motion: reduce) { .card, .details, .shade { animation: none; transition: none; } }
  `],
})
export class EnrollmentsComponent implements OnInit, OnDestroy {
  readonly svc = inject(EnrollmentsService);
  readonly label = LABEL;
  private readonly accounts = inject(AccountsService);
  readonly dialog = inject(ConfirmService);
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
  ngOnDestroy(): void { clearTimeout(this.toastTimer); this.dialog.clear(); }

  @HostListener('document:dragend')
  onDragEnd(): void { this.over.set(null); }

  @HostListener('document:keydown', ['$event'])
  onKey(e: KeyboardEvent): void {
    if (this.dialog.pending()) return;
    if (e.key === 'Escape' && this.openId() !== null) void this.close();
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
  async close() {
    if (this.closing()) return;
    if (this.workflow?.dirty() && !(await this.dialog.ask({
      title: 'Fermer sans enregistrer',
      message: 'Les modifications du parcours seront perdues.',
      confirmLabel: 'Fermer sans enregistrer',
      tone: 'danger',
    }))) return;
    this.closing.set(true);
    this.zoom(true, () => { this.openId.set(null); this.closing.set(false); });
  }
  tabTitle() { return this.tabs.find(t => t.id === this.tab())!.label; }
  isArchived(r: Registration) { return !!r.archived; }
  canArchive(r: Registration) { return r.status === 'cancelled' || (r.listId ?? this.newId()) === this.newId(); }
  async toggleArchive(r: Registration) {
    const archived = !r.archived;
    if (!(await this.dialog.ask({
      title: archived ? 'Archiver le dossier' : 'Désarchiver le dossier',
      message: archived
        ? `Le dossier de ${r.name} sera retiré du tableau. Vous le retrouverez dans « Archives ».`
        : `Le dossier de ${r.name} reviendra dans le tableau.`,
      confirmLabel: archived ? 'Archiver' : 'Désarchiver',
    }))) return;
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
  async move(r: Registration, select: HTMLSelectElement) {
    const previous = r.status === 'cancelled' ? 'cancelled' : String(r.listId ?? this.newId());
    const done = select.value === 'cancelled' ? await this.cancel(r) : await this.place(r, Number(select.value));
    if (!done) select.value = previous;
  }
  /** Sortir un dossier de « Annulés » le rouvre avant de le déplacer. */
  private async place(r: Registration, listId: number): Promise<boolean> {
    const reopening = r.status === 'cancelled';
    const moving = (r.listId ?? this.newId()) !== listId;
    const enrolling = moving && this.isEnrolledList(listId);
    if (reopening || enrolling) {
      const title = this.columns().find(l => l.id === listId)?.title;
      const ok = await this.dialog.ask({
        title: enrolling ? 'Inscrire l’élève' : 'Rouvrir l’inscription',
        message: (reopening ? `L’inscription annulée de ${r.name} sera rouverte. ` : '')
          + `Le dossier sera placé dans « ${title} ».`
          + (enrolling ? ' Un compte élève sera créé s’il n’existe pas.' : ''),
        confirmLabel: enrolling ? 'Inscrire' : 'Rouvrir',
      });
      if (!ok) return false;
    }
    if (reopening) this.svc.setStatus(r.id, 'pre_registered');
    if (moving) this.svc.moveCard(r.id, listId);
    if (enrolling) this.createStudent(r);
    return true;
  }
  async reopen(r: Registration) {
    const ok = await this.dialog.ask({ title: 'Rouvrir l’inscription', message: `L’inscription de ${r.name} repassera en « Pré-inscrit ».`, confirmLabel: 'Rouvrir' });
    if (ok) this.svc.setStatus(r.id, 'pre_registered');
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
        // le mot de passe reste affiché jusqu'à la fermeture : un message temporaire le ferait perdre
        if (res.created) void this.dialog.ask({ title: 'Compte élève créé', message: `Élève : ${r.name}\nEmail : ${r.email}\nMot de passe : ${res.password}`, info: true });
        else this.notify('Compte élève déjà existant.');
        if (this.openId() === null) this.open(r.id);
      },
      error: e => void this.dialog.ask({ title: 'Compte élève non créé', message: e.error?.message ?? 'Erreur inconnue.', info: true }),
    });
  }
  dropCancelled(e: DragEvent) {
    e.preventDefault();
    this.over.set(null);
    const id = Number(e.dataTransfer?.getData('text/plain'));
    const r = this.svc.registrations().find(x => x.id === id);
    if (r && r.status !== 'cancelled') void this.cancel(r);
  }

  addNote(id: number, input: HTMLInputElement) {
    if (!input.value.trim()) return;
    this.svc.addNote(id, input.value.trim());
    input.value = '';
    this.notify('Note ajoutée.');
  }
  async cancel(r: Registration): Promise<boolean> {
    const ok = await this.dialog.ask({
      title: 'Annuler l’inscription',
      message: `L’inscription de ${r.name} à « ${r.service} » sera annulée.`,
      confirmLabel: 'Annuler l’inscription',
      tone: 'danger',
    });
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
    if (r) void this.place(r, listId);
  }
  rename(id: number, title: string, color: string) { if (title.trim()) this.svc.updateList({ id, title: title.trim(), color }); }
  async removeList(id: number, title: string) {
    const ok = await this.dialog.ask({ title: 'Supprimer la liste', message: `La liste « ${title} » sera supprimée.`, confirmLabel: 'Supprimer', tone: 'danger' });
    if (ok) this.svc.removeList(id);
  }
}