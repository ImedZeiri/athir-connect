import {
  Component, computed, ElementRef, HostListener,
  inject, OnDestroy, OnInit, signal, ViewChild,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import { DatePipe } from '@angular/common';
import { AccountsService, AccountFilter, Account, AccountRole } from '../../../core/services/accounts.service';
import { AuthService } from '../../../core/services/auth.service';
import { isTypingTarget, MEETING_THEME, MeetIconComponent, readStorage, writeStorage } from '../shared/meetings-shared';

type ViewMode = 'grid' | 'list';
type SortMode = 'name' | 'role';
const VIEW_KEY = 'athir.accounts.view';

function downloadCsv(filename: string, rows: string[][]): void {
  const cell = (v: string) => `"${(/^[=+\-@]/.test(v) ? `'${v}` : v).replace(/"/g, '""')}"`;
  const csv = '\ufeff' + rows.map(r => r.map(cell).join(';')).join('\r\n');
  const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
  const a = document.createElement('a'); a.href = url; a.download = filename; a.click();
  URL.revokeObjectURL(url);
}

@Component({
  selector: 'app-accounts',
  standalone: true,
  imports: [MeetIconComponent, FormsModule, DatePipe],
  template: `
    <main class="page-wrap">
      <header class="page-header">
        <div class="heading-copy">
          <h1>Comptes</h1>
          <p>Gérez les étudiants et les enseignants de la plateforme.</p>
        </div>
        <div class="header-tools">
          <label class="search-box">
            <app-meet-icon name="search" />
            <input #search type="search" [value]="query()" (input)="setQuery($event)"
              placeholder="Rechercher par nom ou email" aria-label="Rechercher un compte" />
            @if (query()) {
              <button type="button" (click)="query.set('')" aria-label="Effacer"><app-meet-icon name="close" /></button>
            } @else { <kbd>/</kbd> }
          </label>
          @if (isManager()) {
            <button type="button" class="btn btn-primary" (click)="openCreate()">
              <app-meet-icon name="plus" /> Ajouter
            </button>
          }
        </div>
      </header>

      <div class="tools-row">
        <div class="tabs" role="group">
          @for (f of filters; track f.id) {
            <button type="button" [class.active]="roleFilter() === f.id" (click)="roleFilter.set(f.id)">
              {{ f.label }} <span>{{ roleCounts()[f.id] }}</span>
            </button>
          }
        </div>
        <div class="view-tools">
          <button type="button" class="chip" [class.active]="inactiveOnly()" (click)="inactiveOnly.set(!inactiveOnly())">
            Inactifs ({{ inactiveCount() }})
          </button>
          <select (change)="setSort($event)" aria-label="Trier">
            <option value="name" [selected]="sort() === 'name'">Trier : nom</option>
            <option value="role" [selected]="sort() === 'role'">Trier : rôle</option>
          </select>
          @if (isManager()) {
            <button type="button" class="chip" (click)="exportCsv()" [disabled]="!filtered().length">Exporter CSV</button>
          }
          <div class="view-switch" role="group">
            <button type="button" [class.active]="view() === 'list'" (click)="setView('list')" aria-label="Liste"><app-meet-icon name="list" /></button>
            <button type="button" [class.active]="view() === 'grid'" (click)="setView('grid')" aria-label="Grille"><app-meet-icon name="grid" /></button>
          </div>
        </div>
      </div>

      @if (svc.loading()) { <p class="results" role="status">Chargement…</p> }
      @if (svc.error()) { <p class="error-banner" role="alert">{{ svc.error() }}</p> }

      <div class="content">
        <section class="list-section" aria-label="Liste des comptes">
          @if (isFiltered()) {
            <p class="results" role="status">
              {{ filtered().length }} résultat(s)
              <button type="button" (click)="resetFilters()">Tout afficher</button>
            </p>
          }
          <div class="accounts-list" [class.grid]="view() === 'grid'">
            @for (a of filtered(); track a.id) {
              <article [class]="'account-card ' + (a.isActive ? 'active' : 'inactive')" [class.is-open]="profileId() === a.id">
                <div class="lead">
                  <span class="avatar" aria-hidden="true">{{ a.avatar }}</span>
                  <span class="status-dot" [class.active]="a.isActive"></span>
                </div>
                <div class="info">
                  <div class="title-line">
                    <h3 [title]="a.name">{{ a.name }}</h3>
                    <span [class]="'badge ' + a.role">{{ roleLabel(a.role) }}</span>
                    @if (!a.isActive) { <span class="badge inactive"><i></i>Inactif</span> }
                  </div>
                  <div class="meta">
                    <button type="button" class="mail" (click)="copyEmail(a.email)">
                      {{ a.email }} <app-meet-icon name="copy" />
                    </button>
                    <span><app-meet-icon name="calendar" />{{ a.createdAt | date:'d MMM yyyy' }}</span>
                  </div>
                </div>
                <div class="actions">
                  <button type="button" class="btn btn-outline" (click)="toggleProfile(a.id)">Voir profil</button>
                  @if (isManager()) {
                    <button type="button" class="btn btn-soft" (click)="openEdit(a)" title="Modifier"><app-meet-icon name="pen" /></button>
                    <button type="button" class="btn" [class.btn-danger-soft]="a.isActive" [class.btn-soft]="!a.isActive" (click)="pendingToggle.set(a)">
                      {{ a.isActive ? 'Désactiver' : 'Réactiver' }}
                    </button>
                  }
                </div>
              </article>
            } @empty {
              <div class="empty-state">
                <span class="empty-icon"><app-meet-icon name="search" /></span>
                <h3>Aucun compte trouvé</h3>
                <p>Essayez un autre mot-clé ou réinitialisez les filtres.</p>
                <button type="button" class="btn btn-soft" (click)="resetFilters()">Réinitialiser</button>
              </div>
            }
          </div>
        </section>

        <aside class="rail" aria-label="Résumé">
          <section class="spotlight">
            <span class="spot-tag live">Comptes actifs</span>
            <h2>{{ activeCount() }} sur {{ roleCounts().all }}</h2>
            <p>{{ roleCounts().student }} étudiant(s) · {{ roleCounts().teacher }} enseignant(s)</p>
            <span class="meter"><i [style.width.%]="activePct()"></i></span>
            <button type="button" class="btn" (click)="resetFilters()">Voir tous</button>
          </section>
          <section class="panel">
            <h2>Comptes inactifs</h2>
            @for (a of inactiveAccounts(); track a.id) {
              <button type="button" class="mini-link" (click)="toggleProfile(a.id)">
                <i></i><span><strong>{{ a.name }}</strong><small>{{ roleLabel(a.role) }}</small></span>
              </button>
            } @empty { <p>Tous les comptes sont actifs.</p> }
          </section>
          <section class="panel shortcuts">
            <h2>Raccourcis</h2>
            <div><span>Rechercher</span><kbd>/</kbd></div>
            @if (isManager()) { <div><span>Ajouter</span><kbd>N</kbd></div> }
            <div><span>Fermer</span><kbd>Échap</kbd></div>
          </section>
        </aside>
      </div>
    </main>

    @if (profile(); as p) {
      <div class="drawer-backdrop" (click)="profileId.set(null)"></div>
      <aside class="drawer" role="complementary">
        <header class="drawer-head">
          <div class="drawer-who">
            <span class="avatar big">{{ p.avatar }}</span>
            <div>
              <h2>{{ p.name }}</h2>
              <div class="drawer-badges">
                <span [class]="'badge ' + p.role">{{ roleLabel(p.role) }}</span>
                <span [class]="'badge ' + (p.isActive ? 'live' : 'inactive')"><i></i>{{ p.isActive ? 'Actif' : 'Inactif' }}</span>
              </div>
            </div>
          </div>
          <button type="button" class="icon" (click)="profileId.set(null)" aria-label="Fermer"><app-meet-icon name="close" /></button>
        </header>
        <div class="drawer-body">
          <dl>
            <div><dt>Email</dt><dd>{{ p.email }}</dd></div>
            <div><dt>Rôle</dt><dd>{{ roleLabel(p.role) }}</dd></div>
            <div><dt>Inscrit le</dt><dd>{{ p.createdAt | date:'d MMM yyyy' }}</dd></div>
          </dl>
          <div class="drawer-actions">
            <a class="btn btn-primary" [href]="'mailto:' + p.email">Envoyer un email</a>
            <button type="button" class="btn btn-outline" (click)="copyEmail(p.email)"><app-meet-icon name="copy" /> Copier l'email</button>
            @if (isManager()) {
              <button type="button" class="btn btn-soft" (click)="openEdit(p); profileId.set(null)"><app-meet-icon name="pen" /> Modifier</button>
              <button type="button" class="btn" [class.btn-danger-soft]="p.isActive" [class.btn-soft]="!p.isActive" (click)="pendingToggle.set(p)">
                {{ p.isActive ? 'Désactiver' : 'Réactiver' }}
              </button>
            }
          </div>
        </div>
      </aside>
    }

    @if (pendingToggle(); as target) {
      <div class="backdrop" (click)="pendingToggle.set(null)">
        <section class="dialog" role="dialog" aria-modal="true" (click)="$event.stopPropagation()">
          <span class="kicker">Confirmation</span>
          <h2>{{ target.isActive ? 'Désactiver' : 'Réactiver' }} ce compte ?</h2>
          <p>{{ target.name }} — {{ target.email }}</p>
          <div class="dialog-actions">
            <button type="button" class="btn btn-outline" (click)="pendingToggle.set(null)">Annuler</button>
            <button type="button" class="btn" [class.btn-danger]="target.isActive" [class.btn-primary]="!target.isActive" (click)="toggleConfirmed()">Confirmer</button>
          </div>
        </section>
      </div>
    }

    @if (formOpen()) {
      <div class="backdrop" (click)="closeForm()">
        <section class="dialog form-dialog" role="dialog" aria-modal="true" (click)="$event.stopPropagation()">
          <span class="kicker">{{ editTarget() ? 'Modifier le compte' : 'Nouveau compte' }}</span>
          <h2>{{ editTarget() ? editTarget()!.name : 'Créer un compte' }}</h2>
          <form (ngSubmit)="submitForm()">
            <div class="field">
              <label>Nom complet</label>
              <input type="text" [(ngModel)]="form.name" name="name" required placeholder="Prénom Nom" />
            </div>
            <div class="field">
              <label>Email</label>
              <input type="email" [(ngModel)]="form.email" name="email" required placeholder="email@exemple.com" />
            </div>
            @if (!editTarget()) {
              <div class="field">
                <label>Mot de passe</label>
                <input type="password" [(ngModel)]="form.password" name="password" required minlength="6" placeholder="Min. 6 caractères" />
              </div>
            }
            <div class="field">
              <label>Rôle</label>
              <select [(ngModel)]="form.role" name="role">
                <option value="student">Étudiant</option>
                <option value="teacher">Enseignant</option>
                <option value="manager">Manager</option>
              </select>
            </div>
            @if (editTarget()) {
              <div class="field">
                <label>Nouveau mot de passe <small>(laisser vide pour ne pas changer)</small></label>
                <input type="password" [(ngModel)]="form.newPassword" name="newPassword" minlength="6" placeholder="Nouveau mot de passe" />
              </div>
            }
            @if (formError()) { <p class="field-error">{{ formError() }}</p> }
            <div class="dialog-actions">
              <button type="button" class="btn btn-outline" (click)="closeForm()">Annuler</button>
              <button type="submit" class="btn btn-primary" [disabled]="formBusy()">
                {{ formBusy() ? 'Enregistrement…' : (editTarget() ? 'Enregistrer' : 'Créer') }}
              </button>
            </div>
          </form>
        </section>
      </div>
    }

    @if (toast()) {
      <div class="toast" role="status">{{ toast() }}</div>
    }
  `,
  styles: [
    MEETING_THEME,
    `
      :host { display: block; min-height: 100%; background: var(--canvas); }
      .page-wrap { display: flex; width: min(1200px, 100%); flex-direction: column; gap: 12px; margin: 0 auto; padding: 16px clamp(12px, 2.5vw, 24px) 32px; }
      .page-header { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 12px; }
      h1 { margin: 0; font-size: 1.3rem; letter-spacing: -.025em; }
      .heading-copy p { margin: 2px 0 0; color: var(--muted); font-size: .74rem; }
      .header-tools { display: flex; align-items: center; gap: 8px; }
      .search-box { display: flex; width: 270px; height: 32px; align-items: center; gap: 7px; padding: 0 9px; border: 1px solid var(--border); border-radius: 8px; background: var(--surface); color: var(--muted); }
      .search-box:focus-within { border-color: var(--navy); box-shadow: 0 0 0 3px rgb(17 30 54 / 10%); }
      .search-box app-meet-icon { width: 14px; height: 14px; }
      .search-box input { width: 100%; min-width: 0; border: 0; outline: 0; background: transparent; color: var(--ink); font: inherit; font-size: .74rem; }
      .search-box button { display: grid; padding: 2px; border: 0; background: none; color: var(--muted); cursor: pointer; }
      kbd { padding: 1px 6px; border: 1px solid var(--border); border-radius: 5px; background: var(--canvas); color: var(--muted); font: inherit; font-size: .62rem; }
      .tools-row { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 8px; border-bottom: 1px solid var(--border); }
      .tabs { display: flex; max-width: 100%; gap: 2px; overflow-x: auto; }
      .tabs button { display: inline-flex; align-items: center; gap: 6px; padding: 8px 10px 9px; border: 0; border-bottom: 2px solid transparent; background: none; color: var(--muted); font: inherit; font-size: .73rem; font-weight: 650; white-space: nowrap; cursor: pointer; }
      .tabs button:hover { color: var(--navy); }
      .tabs button.active { border-bottom-color: var(--navy); color: var(--navy); }
      .tabs span { min-width: 18px; padding: 0 5px; border-radius: 99px; background: var(--navy-tint); font-size: .6rem; line-height: 16px; }
      .tabs button.active span { background: var(--navy); color: #fff; }
      .view-tools { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; padding-bottom: 6px; }
      .chip, select { display: inline-flex; height: 28px; align-items: center; gap: 5px; padding: 0 9px; border: 1px solid var(--border); border-radius: 8px; background: var(--surface); color: var(--ink-secondary); font: inherit; font-size: .68rem; font-weight: 650; cursor: pointer; }
      .chip:disabled { opacity: .5; cursor: not-allowed; }
      .chip.active { border-color: #fca5a5; background: #fee2e2; color: #b91c1c; }
      .view-switch { display: flex; gap: 2px; padding: 2px; border-radius: 8px; background: var(--navy-tint); }
      .view-switch button { display: grid; width: 28px; height: 24px; place-items: center; border: 0; border-radius: 6px; background: transparent; color: var(--muted); cursor: pointer; }
      .view-switch button.active { background: var(--surface); color: var(--navy); box-shadow: 0 1px 4px rgb(17 30 54 / 14%); }
      .view-switch app-meet-icon { width: 14px; height: 14px; }
      .error-banner { padding: 8px 12px; border-radius: 8px; background: #fee2e2; color: #b91c1c; font-size: .72rem; }
      .content { display: grid; grid-template-columns: minmax(0, 1fr) 250px; align-items: start; gap: 14px; }
      .list-section { display: flex; min-width: 0; flex-direction: column; gap: 10px; }
      .results { display: flex; align-items: center; gap: 8px; margin: 0; color: var(--muted); font-size: .7rem; }
      .results button { padding: 0; border: 0; background: none; color: var(--accent); font: inherit; font-weight: 700; cursor: pointer; }
      .accounts-list { display: flex; flex-direction: column; gap: 6px; }
      .account-card { display: grid; min-width: 0; grid-template-columns: auto minmax(0, 1fr) auto; align-items: center; column-gap: 12px; padding: 10px 12px; border: 1px solid var(--border); border-radius: 11px; background: var(--surface); transition: border-color 140ms ease, box-shadow 140ms ease; animation: card-in 240ms ease-out backwards; }
      .account-card:hover { border-color: #c7d2e5; box-shadow: 0 8px 20px rgb(17 30 54 / 8%); }
      .account-card.inactive { opacity: .75; }
      .account-card.is-open { border-color: var(--navy); box-shadow: 0 0 0 2px rgb(17 30 54 / 10%); }
      .lead { position: relative; width: fit-content; }
      .avatar { display: grid; width: 38px; height: 38px; place-items: center; border-radius: 50%; background: var(--navy); color: #fff; font-size: .66rem; font-weight: 800; }
      .avatar.big { width: 46px; height: 46px; font-size: .8rem; }
      .status-dot { position: absolute; right: 0; bottom: 0; width: 10px; height: 10px; border: 2px solid var(--surface); border-radius: 50%; background: #cbd5e1; }
      .status-dot.active { background: var(--online); }
      .info { display: flex; min-width: 0; flex-direction: column; gap: 4px; }
      .title-line { display: flex; min-width: 0; flex-wrap: wrap; align-items: center; gap: 6px; }
      h3 { max-width: 100%; margin: 0; overflow: hidden; font-size: .84rem; text-overflow: ellipsis; white-space: nowrap; }
      .badge { display: inline-flex; align-items: center; gap: 4px; padding: 1px 7px; border-radius: 99px; background: var(--navy-soft); color: var(--ink-secondary); font-size: .58rem; font-weight: 750; white-space: nowrap; }
      .badge i { width: 5px; height: 5px; border-radius: 50%; background: currentColor; }
      .badge.student { background: #dbeafe; color: #1d4ed8; }
      .badge.teacher { background: #dcfce7; color: #15803d; }
      .badge.manager { background: #fef3c7; color: #92400e; }
      .badge.live { background: #dcfce7; color: #15803d; }
      .badge.inactive { background: #fee2e2; color: #b91c1c; }
      .meta { display: flex; flex-wrap: wrap; align-items: center; gap: 4px 12px; color: var(--muted); font-size: .66rem; }
      .meta > span { display: inline-flex; align-items: center; gap: 5px; }
      .meta app-meet-icon { width: 12px; height: 12px; }
      .mail { display: inline-flex; min-width: 0; align-items: center; gap: 5px; padding: 0; border: 0; background: none; color: var(--muted); font: inherit; cursor: pointer; }
      .mail:hover { color: var(--navy); }
      .actions { display: flex; align-items: center; justify-content: flex-end; gap: 5px; }
      .actions .btn { min-height: 28px; padding: 0 10px; font-size: .66rem; }
      .accounts-list.grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(min(100%, 250px), 1fr)); }
      .grid .account-card { display: flex; flex-direction: column; align-items: flex-start; gap: 9px; padding: 14px; }
      .grid .info { width: 100%; }
      .grid .actions { width: 100%; margin-top: auto; padding-top: 9px; border-top: 1px solid var(--border-subtle); justify-content: stretch; }
      .grid .actions .btn { flex: 1; }
      .grid h3 { white-space: normal; }
      .rail { position: sticky; top: 12px; display: flex; min-width: 0; flex-direction: column; gap: 10px; }
      .spotlight { display: flex; flex-direction: column; align-items: flex-start; gap: 4px; padding: 14px; border-radius: 12px; background: linear-gradient(145deg, var(--navy-hover), var(--navy-deep)); color: #fff; box-shadow: 0 10px 24px rgb(11 20 38 / 20%); }
      .spotlight h2 { margin: 5px 0 0; font-size: 1.1rem; line-height: 1.35; }
      .spotlight p { margin: 0; color: rgb(255 255 255 / 70%); font-size: .66rem; }
      .spotlight .btn { align-self: stretch; margin-top: 8px; background: #fff; color: var(--navy); }
      .spot-tag { padding: 2px 8px; border-radius: 99px; background: rgb(255 255 255 / 14%); font-size: .58rem; font-weight: 800; }
      .spot-tag.live { background: var(--online); color: #062814; }
      .meter { display: block; width: 100%; height: 5px; margin-top: 6px; overflow: hidden; border-radius: 99px; background: rgb(255 255 255 / 18%); }
      .meter i { display: block; height: 100%; border-radius: 99px; background: var(--online); }
      .panel { display: flex; flex-direction: column; gap: 4px; padding: 11px; border: 1px solid var(--border); border-radius: 12px; background: var(--surface); }
      .panel h2 { margin: 0 0 3px; font-size: .74rem; }
      .panel p { margin: 0; color: var(--muted); font-size: .66rem; line-height: 1.5; }
      .mini-link { display: flex; min-width: 0; align-items: center; gap: 8px; padding: 5px 6px; border: 0; border-radius: 7px; background: none; color: var(--ink); font: inherit; text-align: left; cursor: pointer; }
      .mini-link:hover { background: var(--navy-soft); }
      .mini-link i { width: 7px; height: 7px; flex: 0 0 7px; border-radius: 50%; background: #ef4444; }
      .mini-link span { display: flex; min-width: 0; flex-direction: column; }
      .mini-link strong { overflow: hidden; font-size: .68rem; text-overflow: ellipsis; white-space: nowrap; }
      .mini-link small { color: var(--muted); font-size: .6rem; }
      .shortcuts div { display: flex; justify-content: space-between; color: var(--muted); font-size: .66rem; }
      .empty-state { grid-column: 1 / -1; display: grid; justify-items: center; gap: 7px; padding: 28px 16px; border: 1px dashed #cbd5e1; border-radius: 11px; background: var(--surface); text-align: center; }
      .empty-icon { display: grid; width: 36px; height: 36px; place-items: center; border-radius: 10px; background: var(--navy-soft); }
      .empty-state h3 { font-size: .85rem; }
      .empty-state p { margin: 0; color: var(--muted); font-size: .7rem; }
      .icon { display: grid; width: 28px; height: 28px; place-items: center; padding: 0; border: 0; border-radius: 7px; background: transparent; color: var(--muted); cursor: pointer; }
      .icon:hover { background: var(--navy-soft); color: var(--navy); }
      .icon app-meet-icon { width: 14px; height: 14px; }
      .drawer-backdrop { position: fixed; z-index: 1300; inset: 0; background: rgb(11 20 38 / 22%); animation: fade-in 160ms ease-out; }
      .drawer { position: fixed; z-index: 1310; top: 0; right: 0; bottom: 0; display: flex; width: min(100%, 380px); flex-direction: column; border-left: 1px solid var(--border); background: var(--surface); box-shadow: -16px 0 40px rgb(11 20 38 / 16%); animation: drawer-in 220ms ease-out; }
      .drawer-head { display: flex; align-items: flex-start; justify-content: space-between; gap: 10px; padding: 14px 14px 12px; border-bottom: 1px solid var(--border); }
      .drawer-who { display: flex; align-items: center; gap: 10px; min-width: 0; }
      .drawer-head h2 { margin: 0 0 5px; font-size: .95rem; line-height: 1.3; }
      .drawer-badges { display: flex; flex-wrap: wrap; gap: 5px; }
      .drawer-body { display: flex; min-height: 0; flex: 1; flex-direction: column; gap: 12px; padding: 14px; overflow-y: auto; }
      .drawer dl { display: flex; flex-direction: column; gap: 6px; margin: 0; }
      .drawer dl div { display: flex; justify-content: space-between; gap: 10px; padding-bottom: 6px; border-bottom: 1px solid var(--border-subtle); font-size: .7rem; }
      .drawer dt { color: var(--muted); }
      .drawer dd { margin: 0; font-weight: 650; text-align: right; overflow-wrap: anywhere; }
      .drawer-actions { display: flex; flex-wrap: wrap; gap: 6px; }
      .drawer-actions a.btn { text-decoration: none; }
      .form-dialog { width: min(100%, 420px); }
      .field { display: flex; flex-direction: column; gap: 4px; margin-bottom: 10px; }
      .field label { font-size: .7rem; font-weight: 650; color: var(--ink-secondary); }
      .field label small { font-weight: 400; color: var(--muted); }
      .field input, .field select { width: 100%; height: 34px; padding: 0 9px; border: 1px solid var(--border); border-radius: 8px; background: var(--canvas); color: var(--ink); font: inherit; font-size: .74rem; }
      .field input:focus, .field select:focus { border-color: var(--navy); outline: none; box-shadow: 0 0 0 3px rgb(17 30 54 / 10%); }
      .field-error { margin: 0 0 8px; color: var(--danger); font-size: .7rem; }
      @keyframes drawer-in { from { transform: translateX(24px); opacity: 0; } }
      @keyframes card-in { from { opacity: 0; transform: translateY(6px); } }
      @media (max-width: 960px) { .content { grid-template-columns: minmax(0, 1fr); } .rail { position: static; order: -1; } .rail .panel { display: none; } }
      @media (max-width: 640px) { .header-tools { width: 100%; flex-wrap: wrap; } .search-box { width: auto; flex: 1 1 100%; } .header-tools .btn { flex: 1; } .view-tools { width: 100%; } .view-switch { margin-left: auto; } .account-card { grid-template-columns: auto minmax(0, 1fr); row-gap: 8px; } .actions { grid-column: 1 / -1; justify-content: flex-start; padding-top: 7px; border-top: 1px solid var(--border-subtle); } h3 { white-space: normal; } .accounts-list.grid { grid-template-columns: 1fr 1fr; } }
      @media (max-width: 440px) { .accounts-list.grid { grid-template-columns: 1fr; } }
    `,
  ],
})
export class AccountsComponent implements OnInit, OnDestroy {
  readonly svc = inject(AccountsService);
  private readonly auth = inject(AuthService);

  readonly isManager = computed(() => this.auth.role() === 'manager');
  readonly roleFilter = signal<AccountFilter>('all');
  readonly inactiveOnly = signal(false);
  readonly query = signal('');
  readonly sort = signal<SortMode>('name');
  readonly view = signal<ViewMode>(readStorage(VIEW_KEY) === 'grid' ? 'grid' : 'list');
  readonly profileId = signal<number | null>(null);
  readonly pendingToggle = signal<Account | null>(null);
  readonly toast = signal('');

  readonly formOpen = signal(false);
  readonly editTarget = signal<Account | null>(null);
  readonly formBusy = signal(false);
  readonly formError = signal('');
  form = { name: '', email: '', password: '', role: 'student', newPassword: '' };

  private toastTimer?: ReturnType<typeof setTimeout>;

  @ViewChild('search') private searchInput?: ElementRef<HTMLInputElement>;

  readonly filters: { id: AccountFilter; label: string }[] = [
    { id: 'all', label: 'Tous' },
    { id: 'student', label: 'Étudiants' },
    { id: 'teacher', label: 'Enseignants' },
  ];

  readonly roleCounts = computed(() => {
    const result: Record<AccountFilter, number> = { all: 0, student: 0, teacher: 0 };
    for (const a of this.svc.accounts()) {
      result.all++;
      if (a.role === 'student' || a.role === 'teacher') result[a.role]++;
    }
    return result;
  });

  readonly inactiveAccounts = computed(() => this.svc.accounts().filter(a => !a.isActive));
  readonly inactiveCount = computed(() => this.inactiveAccounts().length);
  readonly activeCount = computed(() => this.roleCounts().all - this.inactiveCount());
  readonly activePct = computed(() => {
    const total = this.roleCounts().all;
    return total ? Math.round((this.activeCount() / total) * 100) : 0;
  });
  readonly profile = computed(() => this.svc.accounts().find(a => a.id === this.profileId()) ?? null);

  readonly filtered = computed(() => {
    const role = this.roleFilter();
    const q = this.query().trim().toLocaleLowerCase();
    const inactiveOnly = this.inactiveOnly();
    const sort = this.sort();
    return this.svc.accounts()
      .filter(a =>
        (role === 'all' || a.role === role) &&
        (!inactiveOnly || !a.isActive) &&
        (!q || `${a.name} ${a.email}`.toLocaleLowerCase().includes(q))
      )
      .sort((a, b) => {
        if (sort === 'role') return a.role.localeCompare(b.role) || a.name.localeCompare(b.name, 'fr');
        return a.name.localeCompare(b.name, 'fr');
      });
  });

  readonly isFiltered = computed(() => !!this.query().trim() || this.roleFilter() !== 'all' || this.inactiveOnly());

  ngOnInit(): void {
    this.svc.load().subscribe();
  }

  ngOnDestroy(): void {
    clearTimeout(this.toastTimer);
  }

  @HostListener('document:keydown', ['$event'])
  onKey(event: KeyboardEvent): void {
    if (event.key === 'Escape') {
      if (this.formOpen()) { this.closeForm(); return; }
      if (this.pendingToggle()) { this.pendingToggle.set(null); return; }
      this.profileId.set(null);
      return;
    }
    if (event.repeat || event.ctrlKey || event.metaKey || event.altKey || isTypingTarget(event.target) || this.pendingToggle() || this.formOpen()) return;
    if (event.key === '/') { event.preventDefault(); this.searchInput?.nativeElement.focus(); }
    else if (event.key.toLowerCase() === 'n' && this.isManager()) { event.preventDefault(); this.openCreate(); }
  }

  roleLabel(role: AccountRole): string {
    if (role === 'student') return 'Étudiant';
    if (role === 'teacher') return 'Enseignant';
    return 'Manager';
  }

  setQuery(event: Event): void { this.query.set((event.target as HTMLInputElement).value); }
  setSort(event: Event): void { this.sort.set((event.target as HTMLSelectElement).value as SortMode); }
  setView(view: ViewMode): void { this.view.set(view); writeStorage(VIEW_KEY, view); }
  resetFilters(): void { this.query.set(''); this.roleFilter.set('all'); this.inactiveOnly.set(false); }
  toggleProfile(id: number): void { this.profileId.update(c => c === id ? null : id); }

  openCreate(): void {
    this.editTarget.set(null);
    this.form = { name: '', email: '', password: '', role: 'student', newPassword: '' };
    this.formError.set('');
    this.formOpen.set(true);
  }

  openEdit(a: Account): void {
    this.editTarget.set(a);
    this.form = { name: a.name, email: a.email, password: '', role: a.role, newPassword: '' };
    this.formError.set('');
    this.formOpen.set(true);
  }

  closeForm(): void { this.formOpen.set(false); this.editTarget.set(null); }

  submitForm(): void {
    this.formBusy.set(true);
    this.formError.set('');
    const target = this.editTarget();
    if (target) {
      const update$ = this.svc.update(target.id, { name: this.form.name, email: this.form.email, role: this.form.role });
      update$.subscribe({
        next: () => {
          if (this.form.newPassword) {
            this.svc.updatePassword(target.id, this.form.newPassword).subscribe({
              next: () => { this.formBusy.set(false); this.closeForm(); this.notify('Compte mis à jour.'); },
              error: (e) => { this.formBusy.set(false); this.formError.set(e.error?.message ?? 'Erreur'); },
            });
          } else {
            this.formBusy.set(false); this.closeForm(); this.notify('Compte mis à jour.');
          }
        },
        error: (e) => { this.formBusy.set(false); this.formError.set(e.error?.message ?? 'Erreur'); },
      });
    } else {
      this.svc.create({ name: this.form.name, email: this.form.email, password: this.form.password, role: this.form.role }).subscribe({
        next: () => { this.formBusy.set(false); this.closeForm(); this.notify('Compte créé.'); },
        error: (e) => { this.formBusy.set(false); this.formError.set(e.error?.message ?? 'Erreur'); },
      });
    }
  }

  toggleConfirmed(): void {
    const a = this.pendingToggle();
    if (!a) return;
    this.svc.toggleActive(a.id).subscribe({
      next: (updated) => {
        this.pendingToggle.set(null);
        this.notify(`${a.name} — compte ${updated.isActive ? 'réactivé' : 'désactivé'}.`);
      },
      error: (e) => { this.pendingToggle.set(null); this.notify(e.error?.message ?? 'Erreur'); },
    });
  }

  async copyEmail(email: string): Promise<void> {
    try { await navigator.clipboard.writeText(email); this.notify('Email copié.'); }
    catch { this.notify('Copie impossible dans ce navigateur.'); }
  }

  exportCsv(): void {
    const rows = [
      ['Nom', 'Email', 'Rôle', 'Statut', 'Inscrit le'],
      ...this.filtered().map(a => [
        a.name, a.email, this.roleLabel(a.role),
        a.isActive ? 'Actif' : 'Inactif',
        new Date(a.createdAt).toLocaleDateString('fr-FR'),
      ]),
    ];
    downloadCsv('comptes.csv', rows);
    this.notify(`${rows.length - 1} compte(s) exporté(s).`);
  }

  private notify(message: string): void {
    clearTimeout(this.toastTimer);
    this.toast.set(message);
    this.toastTimer = setTimeout(() => this.toast.set(''), 2400);
  }
}
