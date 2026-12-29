import {
  Component,
  computed,
  effect,
  ElementRef,
  HostListener,
  inject,
  OnDestroy,
  OnInit,
  signal,
  ViewChild,
} from '@angular/core';
import { AuthService } from '../../../core/services/auth.service';
import { MeetingModalService } from '../../../core/services/meeting-modal.service';
import {
  MeetingsService,
  Meeting,
  RecurrenceCycle,
} from '../../../core/services/meetings.service';
import { MeetingAttachmentsService } from '../../../core/services/meeting-attachments.service';
import { MeetingAttachmentsComponent } from '../shared/meeting-attachments.component';
import { MeetingRoomComponent } from '../shared/meeting-room.component';
import {
  inviteLinkOf,
  inviteTextOf,
  isTypingTarget,
  MEETING_THEME,
  MeetIconComponent,
  readStorage,
  writeStorage,
} from '../shared/meetings-shared';

type MeetingFilter = 'all' | 'live' | 'upcoming' | 'ended';
type ViewMode = 'grid' | 'list';
type SortMode = 'status' | 'title';

const FAVORITES_KEY = 'athir.meetings.favorites';
const VIEW_KEY = 'athir.meetings.view';

const STATUS_ORDER: Record<Meeting['status'], number> = { live: 0, upcoming: 1, ended: 2 };

function loadFavorites(): string[] {
  try {
    const value: unknown = JSON.parse(readStorage(FAVORITES_KEY) ?? '[]');
    return Array.isArray(value) ? value.filter((id) => typeof id === 'string') : [];
  } catch {
    return [];
  }
}

@Component({
  selector: 'app-meetings',
  standalone: true,
  imports: [MeetIconComponent, MeetingRoomComponent, MeetingAttachmentsComponent],
  template: `
    @if (activeMeeting(); as active) {
      <app-meeting-room [meeting]="active" (closed)="activeMeeting.set(null)" (ended)="endFromRoom(active)" />
    } @else {
      <main class="page-wrap">
        <header class="page-header">
          <div class="heading-copy">
            <h1>Réunions</h1>
            <p>
              @switch ($any(role())) {
                @case ('teacher') {
                  Organisez vos sessions et accompagnez vos participants.
                }
                @case ('manager') {
                  Lancez vos sessions et gardez votre équipe coordonnée.
                }
                @case ('super_admin') {
                  Suivez et gérez toutes les réunions.
                }
                @default {
                  Retrouvez vos sessions passées et à venir.
                }
              }
            </p>
          </div>
          <div class="header-tools">
            <label class="search-box">
              <app-meet-icon name="search" />
              <input #search type="search" [value]="searchTerm()" (input)="setSearch($event)"
                placeholder="Rechercher une réunion" aria-label="Rechercher une réunion" />
              @if (searchTerm()) {
                <button type="button" (click)="searchTerm.set('')" aria-label="Effacer la recherche"><app-meet-icon name="close" /></button>
              } @else {
                <kbd>/</kbd>
              }
            </label>
            @if (isStaff()) {
              <button type="button" class="btn btn-primary new-meeting" (click)="openCreate($event)">
                <app-meet-icon name="plus" /> Nouvelle réunion
              </button>
            }
          </div>
        </header>

        <div class="tools-row">
          <div class="tabs" role="group" aria-label="Filtrer les réunions">
            @for (filter of filters; track filter.id) {
              <button type="button" [class.active]="statusFilter() === filter.id" [attr.aria-pressed]="statusFilter() === filter.id" (click)="setFilter(filter.id)">
                {{ filter.label }} <span>{{ countStatus(filter.id) }}</span>
              </button>
            }
          </div>
          <div class="view-tools">
            <button type="button" class="chip" [class.active]="favoritesOnly()" [attr.aria-pressed]="favoritesOnly()" (click)="favoritesOnly.set(!favoritesOnly())">
              <app-meet-icon name="star" /> Favoris
            </button>
            <select (change)="setSort($event)" aria-label="Trier les réunions">
              <option value="status" [selected]="sort() === 'status'">Trier : statut</option>
              <option value="title" [selected]="sort() === 'title'">Trier : titre</option>
            </select>
            <div class="view-switch" role="group" aria-label="Affichage">
              <button type="button" [class.active]="view() === 'list'" [attr.aria-pressed]="view() === 'list'" (click)="setView('list')" aria-label="Affichage en liste"><app-meet-icon name="list" /></button>
              <button type="button" [class.active]="view() === 'grid'" [attr.aria-pressed]="view() === 'grid'" (click)="setView('grid')" aria-label="Affichage en grille"><app-meet-icon name="grid" /></button>
            </div>
          </div>
        </div>

        <div class="content">
          <section class="meetings-section" aria-label="Liste des réunions">
            @if (isFiltered()) {
              <p class="results" role="status">
                {{ displayedMeetings().length }} résultat(s)
                <button type="button" (click)="resetFilters()">Tout afficher</button>
              </p>
            }

            @if (loadError()) {
              <p class="results" role="alert">
                Impossible d’actualiser les réunions.
                <button type="button" (click)="refresh()">Réessayer</button>
              </p>
            }

            @for (group of groups(); track group.id) {
              <div class="group">
                @if (group.label) {
                  <h2 [class]="'group-title ' + group.id">{{ group.label }} <span>{{ group.items.length }}</span></h2>
                }
                <div class="meetings-list" [class.grid]="view() === 'grid'">
                  @for (m of group.items; track m.id) {
                    <article [attr.id]="'meeting-' + m.id" [class]="'meeting-card ' + m.status" [class.is-joined]="joinedId() === m.id" [class.is-open]="expandedMeetingId() === m.id">
                      <div class="when">
                        <strong>{{ m.time }}</strong>
                        <small>{{ m.date }}</small>
                      </div>

                      <div class="info">
                        <div class="title-line">
                          <h3 [title]="m.title">{{ m.title }}</h3>
                          <span [class]="'badge ' + m.status"><i></i>{{ statusLabel(m.status) }}</span>
                          @if (m.isRecurring) {
                            <span class="badge">↻ {{ cycleLabel(m.recurrenceCycle!) }}</span>
                          }
                          @if (joinedId() === m.id) {
                            <span class="badge">Vous avez rejoint</span>
                          }
                        </div>
                        <div class="meta">
                          <span><span class="avatar" aria-hidden="true">{{ initials(m.host) }}</span>{{ m.host }}</span>
                          <span><app-meet-icon name="clock" />{{ m.duration }}</span>
                          <span><app-meet-icon name="users" />{{ m.participants }} participants</span>
                          @if (attachmentCount(m.id); as files) {
                            <span><app-meet-icon name="paperclip" />{{ files }} pièce(s) jointe(s)</span>
                          }
                          @if (isStaff() && m.meetingId && m.status !== 'ended') {
                            <button type="button" class="id" (click)="copyId(m.meetingId)" title="Copier l’identifiant">
                              {{ m.meetingId }} <app-meet-icon name="copy" />
                            </button>
                          }
                        </div>
                        @if (m.description) {
                          <p class="description">{{ m.description }}</p>
                        }
                      </div>

                      <div class="actions">
                        <button type="button" class="icon favorite" [class.active]="favorites().includes(m.id)"
                          [attr.aria-pressed]="favorites().includes(m.id)" [attr.aria-label]="'Favori : ' + m.title" title="Favori" (click)="toggleFavorite(m.id)">
                          <app-meet-icon name="star" />
                        </button>
                        @if ((isStaff() || m.isHost) && m.status !== 'ended') {
                          <button type="button" class="icon" (click)="copyAccess(m)" [attr.aria-label]="'Copier l’invitation : ' + m.title"
                            [title]="copiedId() === m.id ? 'Invitation copiée' : 'Copier l’invitation'">
                            <app-meet-icon name="copy" />
                          </button>
                        }
                        @if ((isStaff() || m.isHost) && m.status === 'upcoming' && !m.classId) {
                          <button type="button" class="btn btn-primary" [disabled]="busyId() === m.id" (click)="start(m)">
                            {{ busyId() === m.id ? 'Démarrage…' : 'Démarrer' }}
                          </button>
                        }
                        @if ((isStaff() || m.isHost) && m.status === 'live') {
                          <button type="button" class="btn btn-danger-soft" (click)="pendingEnd.set(m)">Terminer</button>
                        }
                        <button type="button" class="btn btn-outline" [attr.aria-expanded]="expandedMeetingId() === m.id" aria-controls="meeting-details" (click)="toggleDetails(m.id)">
                          Détails
                        </button>
                        @if (m.status === 'live') {
                          <button type="button" class="btn btn-primary join" (click)="openRoom(m)"><app-meet-icon name="camera" /> Rejoindre</button>
                        }
                      </div>

                    </article>
                  }
                </div>
              </div>
            } @empty {
              @if (loading()) {
                <p class="results" role="status">Chargement des réunions…</p>
              } @else if (!loadError()) {
              <div class="empty-state">
                <span class="empty-icon"><app-meet-icon name="search" /></span>
                <h3>Aucune réunion trouvée</h3>
                <p>Essayez un autre mot-clé ou réinitialisez les filtres.</p>
                <button type="button" class="btn btn-soft" (click)="resetFilters()">Réinitialiser les filtres</button>
              </div>
              }
            }
          </section>

          <aside class="rail" aria-label="Résumé">
            @if (spotlight(); as next) {
              <section class="spotlight">
                <span class="spot-tag" [class.live]="next.status === 'live'">{{ next.status === 'live' ? 'En direct maintenant' : 'Prochaine réunion' }}</span>
                <h2>{{ next.title }}</h2>
                <p>{{ next.host }}</p>
                <p>{{ next.date }} · {{ next.time }} · {{ next.duration }}</p>
                @if (next.status === 'live') {
                  <button type="button" class="btn" (click)="openRoom(next)"><app-meet-icon name="camera" /> Rejoindre</button>
                } @else if (next.id) {
                  <button type="button" class="btn" (click)="showDetails(next.id)">Voir les détails</button>
                }
              </section>
            }
            <section class="panel">
              <h2>Favoris</h2>
              @for (m of favoriteMeetings(); track m.id) {
                <button type="button" class="favorite-link" (click)="showDetails(m.id)">
                  <i [class]="m.status"></i>
                  <span><strong>{{ m.title }}</strong><small>{{ m.date }} · {{ m.time }}</small></span>
                </button>
              } @empty {
                <p>Touchez l’étoile d’une réunion pour la retrouver ici.</p>
              }
            </section>
            <section class="panel shortcuts">
              <h2>Raccourcis</h2>
              <div><span>Rechercher</span><kbd>/</kbd></div>
              @if (isStaff()) {
                <div><span>Nouvelle réunion</span><kbd>N</kbd></div>
              }
            </section>
          </aside>
        </div>
      </main>
    }
    @if (detailsMeeting(); as d) {
      <div class="drawer-backdrop" (click)="expandedMeetingId.set(null)"></div>
      <aside id="meeting-details" class="drawer" role="complementary" [attr.aria-label]="'Détails : ' + d.title">
        <header class="drawer-head">
          <div>
            <span [class]="'badge ' + d.status"><i></i>{{ statusLabel(d.status) }}</span>
            <h2>{{ d.title }}</h2>
          </div>
          <button type="button" class="icon" (click)="expandedMeetingId.set(null)" aria-label="Fermer les détails" title="Fermer (Échap)"><app-meet-icon name="close" /></button>
        </header>
        <div class="drawer-body">
          <section class="drawer-info">
            <span class="kicker">À propos</span>
            <p>{{ d.description || 'Aucune description n’a été ajoutée à cette réunion.' }}</p>
            <dl>
              <div><dt><app-meet-icon name="users" /> Animateur</dt><dd>{{ d.host }}</dd></div>
              <div><dt><app-meet-icon name="calendar" /> Date</dt><dd>{{ d.date }} · {{ d.time }}</dd></div>
              <div><dt><app-meet-icon name="clock" /> Durée</dt><dd>{{ d.duration }}</dd></div>
              <div><dt><app-meet-icon name="users" /> Participants</dt><dd>{{ d.participants }}</dd></div>
              @if (d.isRecurring) {
                <div><dt>↻ Récurrence</dt><dd>{{ cycleLabel(d.recurrenceCycle!) }}</dd></div>
              }
            </dl>
            @if ((isStaff() || d.isHost) && d.status !== 'ended') {
              <span class="kicker">Accès à la réunion</span>
              @for (row of accessRows(d); track row.label) {
                <div class="access-row">
                  <div><small>{{ row.label }}</small><span>{{ row.value || row.empty }}</span></div>
                  @if (row.value) {
                    <button type="button" class="icon" (click)="copy(row.value, row.done)" [attr.aria-label]="'Copier : ' + row.label" [title]="'Copier : ' + row.label">
                      <app-meet-icon name="copy" />
                    </button>
                  }
                </div>
              }
            }
            <div class="drawer-actions">
              @if (d.status === 'live') {
                <button type="button" class="btn btn-primary" (click)="openRoom(d)"><app-meet-icon name="camera" /> Rejoindre</button>
              }
              @if ((isStaff() || d.isHost) && d.status !== 'ended') {
                <button type="button" class="btn btn-outline" (click)="copyAccess(d)"><app-meet-icon name="copy" /> Tout copier</button>
              }
            </div>
          </section>
          <app-meeting-attachments [meetingId]="d.id" [canModerate]="isStaff() || role() === 'teacher'" />
        </div>
      </aside>
    }
    @if (pendingEnd(); as target) {
      <div class="backdrop" (click)="pendingEnd.set(null)">
        <section class="dialog" role="dialog" aria-modal="true" aria-labelledby="end-title" (click)="$event.stopPropagation()">
          <span class="kicker">Confirmation</span>
          <h2 id="end-title">Terminer la réunion ?</h2>
          <p>« {{ target.title }} » sera marquée comme terminée.</p>
          <div class="dialog-actions">
            <button type="button" class="btn btn-outline" (click)="pendingEnd.set(null)">Annuler</button>
            <button type="button" class="btn btn-danger" (click)="end(target)">Terminer</button>
          </div>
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
      :host { min-height: 100%; background: var(--canvas); }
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
      .view-tools { display: flex; align-items: center; gap: 6px; padding-bottom: 6px; }
      .chip, select { display: inline-flex; height: 28px; align-items: center; gap: 5px; padding: 0 9px; border: 1px solid var(--border); border-radius: 8px; background: var(--surface); color: var(--ink-secondary); font: inherit; font-size: .68rem; font-weight: 650; cursor: pointer; }
      .chip app-meet-icon { width: 13px; height: 13px; }
      .chip.active { border-color: #fcd34d; background: #fef3c7; color: #92400e; }
      .view-switch { display: flex; gap: 2px; padding: 2px; border-radius: 8px; background: var(--navy-tint); }
      .view-switch button { display: grid; width: 28px; height: 24px; place-items: center; border: 0; border-radius: 6px; background: transparent; color: var(--muted); cursor: pointer; }
      .view-switch button.active { background: var(--surface); color: var(--navy); box-shadow: 0 1px 4px rgb(17 30 54 / 14%); }
      .view-switch app-meet-icon { width: 14px; height: 14px; }
      .content { display: grid; grid-template-columns: minmax(0, 1fr) 250px; align-items: start; gap: 14px; }
      .meetings-section { display: flex; min-width: 0; flex-direction: column; gap: 14px; }
      .results { display: flex; align-items: center; gap: 8px; margin: 0; color: var(--muted); font-size: .7rem; }
      .results button { padding: 0; border: 0; background: none; color: var(--accent); font: inherit; font-weight: 700; cursor: pointer; }
      .group { display: flex; flex-direction: column; gap: 6px; }
      .group-title { display: flex; align-items: center; gap: 7px; margin: 0; color: var(--ink-secondary); font-size: .64rem; font-weight: 800; letter-spacing: .08em; text-transform: uppercase; }
      .group-title::before { width: 7px; height: 7px; border-radius: 50%; background: #94a3b8; content: ''; }
      .group-title.live::before { background: var(--online); box-shadow: 0 0 0 3px #dcfce7; }
      .group-title.upcoming::before { background: var(--accent); }
      .group-title span { color: var(--muted); font-weight: 650; }
      .meetings-list { display: flex; flex-direction: column; gap: 6px; }
      .meeting-card { display: grid; min-width: 0; grid-template-columns: 76px minmax(0, 1fr) auto; align-items: center; column-gap: 12px; padding: 10px 12px 10px 10px; border: 1px solid var(--border); border-radius: 11px; background: var(--surface); transition: border-color 140ms ease, box-shadow 140ms ease; animation: card-in 240ms ease-out backwards; }
      .meeting-card:hover { border-color: #c7d2e5; box-shadow: 0 8px 20px rgb(17 30 54 / 8%); }
      .meeting-card.live { border-color: #bbf7d0; }
      .meeting-card.is-joined { outline: 2px solid var(--accent); }
      .when { display: flex; min-height: 48px; flex-direction: column; align-items: center; justify-content: center; gap: 1px; padding: 5px 4px; border-radius: 8px; background: var(--navy-soft); text-align: center; }
      .when strong { font-size: .85rem; font-variant-numeric: tabular-nums; }
      .when small { color: var(--muted); font-size: .58rem; line-height: 1.3; }
      .live .when { background: #dcfce7; color: #14532d; }
      .upcoming .when { background: #e8f0fe; }
      .ended .when { color: var(--muted); }
      .info { display: flex; min-width: 0; flex-direction: column; gap: 4px; }
      .title-line { display: flex; min-width: 0; flex-wrap: wrap; align-items: center; gap: 6px; }
      h3 { max-width: 100%; margin: 0; overflow: hidden; font-size: .84rem; text-overflow: ellipsis; white-space: nowrap; }
      .badge { display: inline-flex; align-items: center; gap: 4px; padding: 1px 7px; border-radius: 99px; background: var(--navy-soft); color: var(--ink-secondary); font-size: .58rem; font-weight: 750; white-space: nowrap; }
      .badge i { width: 5px; height: 5px; border-radius: 50%; background: currentColor; }
      .badge.live { background: #dcfce7; color: #15803d; }
      .badge.upcoming { background: #dbeafe; color: #1d4ed8; }
      .meta { display: flex; flex-wrap: wrap; align-items: center; gap: 4px 12px; color: var(--muted); font-size: .66rem; }
      .meta > span { display: inline-flex; align-items: center; gap: 5px; }
      .meta app-meet-icon { width: 12px; height: 12px; }
      .avatar { display: grid; width: 18px; height: 18px; place-items: center; border-radius: 50%; background: var(--navy); color: #fff; font-size: .48rem; font-weight: 800; }
      .id { display: inline-flex; align-items: center; gap: 5px; padding: 1px 6px; border: 1px dashed #cbd5e1; border-radius: 6px; background: none; color: var(--navy); font: 700 .62rem ui-monospace, Menlo, monospace; cursor: pointer; }
      .id:hover { border-color: var(--navy); background: var(--navy-soft); }
      .description { margin: 0; overflow: hidden; color: var(--ink-secondary); font-size: .67rem; text-overflow: ellipsis; white-space: nowrap; }
      .actions { display: flex; align-items: center; justify-content: flex-end; gap: 5px; }
      .actions .btn { min-height: 28px; padding: 0 9px; font-size: .66rem; }
      .actions .btn app-meet-icon { width: 13px; height: 13px; }
      .icon { display: grid; width: 28px; height: 28px; place-items: center; padding: 0; border: 0; border-radius: 7px; background: transparent; color: var(--muted); cursor: pointer; }
      .icon:hover { background: var(--navy-soft); color: var(--navy); }
      .icon app-meet-icon { width: 14px; height: 14px; }
      .favorite.active { background: #fef3c7; color: #b45309; }
      .meeting-card.is-open { border-color: var(--navy); box-shadow: 0 0 0 2px rgb(17 30 54 / 10%); }
      .drawer-backdrop { position: fixed; z-index: 1300; inset: 0; background: rgb(11 20 38 / 22%); animation: fade-in 160ms ease-out; }
      .drawer { position: fixed; z-index: 1310; top: 0; right: 0; bottom: 0; display: flex; width: min(100%, 400px); flex-direction: column; border-left: 1px solid var(--border); background: var(--surface); box-shadow: -16px 0 40px rgb(11 20 38 / 16%); animation: drawer-in 220ms ease-out; }
      .drawer-head { display: flex; align-items: flex-start; justify-content: space-between; gap: 10px; padding: 14px 14px 10px; border-bottom: 1px solid var(--border); }
      .drawer-head h2 { margin: 6px 0 0; font-size: .95rem; line-height: 1.35; }
      .drawer-body { display: flex; min-height: 0; flex: 1; flex-direction: column; gap: 6px; overflow-y: auto; }
      .drawer-info { display: flex; flex-direction: column; gap: 6px; padding: 12px 14px 4px; }
      .drawer-info p { margin: 0; color: var(--ink-secondary); font-size: .72rem; line-height: 1.55; }
      .drawer dl { display: flex; flex-direction: column; gap: 5px; margin: 4px 0; }
      .drawer dl div { display: flex; justify-content: space-between; gap: 10px; padding-bottom: 5px; border-bottom: 1px solid var(--border-subtle); font-size: .68rem; }
      .drawer dt { display: inline-flex; align-items: center; gap: 6px; color: var(--muted); }
      .drawer dt app-meet-icon { width: 12px; height: 12px; }
      .drawer dd { margin: 0; font-weight: 650; text-align: right; }
      .drawer-actions { display: flex; flex-wrap: wrap; gap: 6px; }
      .access-row { display: flex; align-items: center; gap: 8px; padding: 6px 9px; border: 1px solid var(--border); border-radius: 8px; }
      .access-row div { display: flex; min-width: 0; flex: 1; flex-direction: column; font-size: .72rem; overflow-wrap: anywhere; user-select: text; }
      .access-row small { color: var(--muted); font-size: .6rem; }
      .drawer app-meeting-attachments { flex: 0 0 auto; min-height: 260px; border-top: 1px solid var(--border-subtle); }
      @keyframes drawer-in { from { transform: translateX(24px); opacity: 0; } }
      .meetings-list.grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(min(100%, 270px), 1fr)); }
      .grid .meeting-card { display: flex; flex-direction: column; align-items: stretch; gap: 9px; padding: 11px; }
      .grid .when { min-height: 0; flex-direction: row; justify-content: flex-start; align-items: baseline; gap: 8px; padding: 6px 9px; }
      .grid .description { display: -webkit-box; white-space: normal; -webkit-box-orient: vertical; -webkit-line-clamp: 2; }
      .grid h3 { white-space: normal; }
      .grid .actions { flex-wrap: wrap; margin-top: auto; padding-top: 8px; border-top: 1px solid var(--border-subtle); }
      .grid .favorite { margin-right: auto; }
      .grid .join { flex: 1 1 100%; min-height: 31px; }
      .rail { position: sticky; top: 12px; display: flex; min-width: 0; flex-direction: column; gap: 10px; }
      .spotlight { display: flex; flex-direction: column; align-items: flex-start; gap: 4px; padding: 14px; border-radius: 12px; background: linear-gradient(145deg, var(--navy-hover), var(--navy-deep)); color: #fff; box-shadow: 0 10px 24px rgb(11 20 38 / 20%); }
      .spotlight h2 { margin: 5px 0 0; font-size: .9rem; line-height: 1.35; }
      .spotlight p { margin: 0; color: rgb(255 255 255 / 70%); font-size: .66rem; }
      .spotlight .btn { align-self: stretch; margin-top: 8px; background: #fff; color: var(--navy); }
      .spot-tag { padding: 2px 8px; border-radius: 99px; background: rgb(255 255 255 / 14%); font-size: .58rem; font-weight: 800; }
      .spot-tag.live { background: var(--online); color: #062814; }
      .panel { display: flex; flex-direction: column; gap: 4px; padding: 11px; border: 1px solid var(--border); border-radius: 12px; background: var(--surface); }
      .panel h2 { margin: 0 0 3px; font-size: .74rem; }
      .panel p { margin: 0; color: var(--muted); font-size: .66rem; line-height: 1.5; }
      .favorite-link { display: flex; min-width: 0; align-items: center; gap: 8px; padding: 5px 6px; border: 0; border-radius: 7px; background: none; color: var(--ink); font: inherit; text-align: left; cursor: pointer; }
      .favorite-link:hover { background: var(--navy-soft); }
      .favorite-link i { width: 7px; height: 7px; flex: 0 0 7px; border-radius: 50%; background: #94a3b8; }
      .favorite-link i.live { background: var(--online); }
      .favorite-link i.upcoming { background: var(--accent); }
      .favorite-link span { display: flex; min-width: 0; flex-direction: column; }
      .favorite-link strong { overflow: hidden; font-size: .68rem; text-overflow: ellipsis; white-space: nowrap; }
      .favorite-link small { color: var(--muted); font-size: .6rem; }
      .shortcuts div { display: flex; justify-content: space-between; color: var(--muted); font-size: .66rem; }
      .empty-state { display: grid; justify-items: center; gap: 7px; padding: 28px 16px; border: 1px dashed #cbd5e1; border-radius: 11px; background: var(--surface); text-align: center; }
      .empty-icon { display: grid; width: 36px; height: 36px; place-items: center; border-radius: 10px; background: var(--navy-soft); }
      .empty-state h3 { font-size: .85rem; }
      .empty-state p { margin: 0; color: var(--muted); font-size: .7rem; }
      @keyframes card-in { from { opacity: 0; transform: translateY(6px); } }
      @media (max-width: 960px) {
        .content { grid-template-columns: minmax(0, 1fr); }
        .rail { position: static; order: -1; }
        .rail .panel { display: none; }
        .spotlight { padding: 12px; }
        .meeting-card { grid-template-columns: 68px minmax(0, 1fr); row-gap: 8px; }
        .actions { grid-column: 1 / -1; padding-top: 7px; border-top: 1px solid var(--border-subtle); }
        .actions .favorite { margin-right: auto; }
      }
      @media (max-width: 560px) {
        .header-tools { width: 100%; flex-wrap: wrap; }
        .search-box { width: auto; flex: 1 1 100%; }
        .search-box kbd { display: none; }
        .new-meeting { flex: 1; }
        .tabs { width: 100%; }
        .view-tools { width: 100%; }
        .view-switch { margin-left: auto; }
        .meeting-card { grid-template-columns: minmax(0, 1fr); }
        .when { min-height: 0; flex-direction: row; justify-content: flex-start; align-items: baseline; gap: 8px; padding: 5px 9px; }
        .actions { flex-wrap: wrap; }
        h3 { white-space: normal; }
        .description { white-space: normal; }
        }
    `,
  ],
})
export class MeetingsComponent implements OnInit, OnDestroy {
  private readonly meetingModal = inject(MeetingModalService);
  private readonly service = inject(MeetingsService);
  private readonly auth = inject(AuthService);
  private readonly attachments = inject(MeetingAttachmentsService);
  readonly role = this.auth.role;
  readonly isStaff = computed(() => ['manager', 'super_admin'].includes(this.role() as string));

  readonly meetings = this.service.meetings;
  readonly joinedId = this.service.joinedId;
  readonly copiedId = signal<string | null>(null);
  readonly searchTerm = signal('');
  readonly statusFilter = signal<MeetingFilter>('all');
  readonly expandedMeetingId = signal<string | null>(null);
  readonly activeMeeting = signal<Meeting | null>(null);
  readonly detailsMeeting = computed(() => this.meetings().find((m) => m.id === this.expandedMeetingId()) ?? null);
  readonly pendingEnd = signal<Meeting | null>(null);
  readonly toast = signal('');
  readonly loading = signal(true);
  readonly loadError = signal(false);
  readonly busyId = signal<string | null>(null);
  readonly favorites = signal<string[]>(loadFavorites());
  readonly favoritesOnly = signal(false);
  readonly view = signal<ViewMode>(readStorage(VIEW_KEY) === 'grid' ? 'grid' : 'list');
  /** La réunion en direct, sinon la plus proche entre réunion planifiée et prochain cours. */
  readonly spotlight = computed<Meeting | null>(() => {
    const live = this.meetings().find((m) => m.status === 'live');
    if (live) return live;
    const time = (m: Meeting) => new Date(m.startsAt ?? 0).getTime();
    const candidates = this.meetings().filter((m) => m.status === 'upcoming');
    const next = this.service.nextClass();
    // id vide : ce cours n'a pas encore de réunion, donc pas de détails
    if (next) candidates.push({ ...next, id: '', hostId: 0, status: 'upcoming', participants: 0 });
    return candidates.sort((a, b) => time(a) - time(b))[0] ?? null;
  });
  readonly filters: { id: MeetingFilter; label: string }[] = [
    { id: 'all', label: 'Toutes' },
    { id: 'live', label: 'En direct' },
    { id: 'upcoming', label: 'À venir' },
    { id: 'ended', label: 'Terminées' },
  ];
  readonly sort = signal<SortMode>('status');
  readonly isFiltered = computed(
    () => !!this.searchTerm().trim() || this.statusFilter() !== 'all' || this.favoritesOnly(),
  );
  readonly displayedMeetings = computed(() => {
    const query = this.searchTerm().trim().toLocaleLowerCase();
    const filter = this.statusFilter();
    const favorites = this.favorites();
    const favoritesOnly = this.favoritesOnly();
    return this.meetings()
      .filter((meeting) => {
        const matchesStatus = filter === 'all' || meeting.status === filter;
        const matchesFavorite = !favoritesOnly || favorites.includes(meeting.id);
        const matchesQuery =
          !query ||
          [meeting.title, meeting.host, meeting.description ?? '', meeting.meetingId ?? '']
            .join(' ')
            .toLocaleLowerCase()
            .includes(query);
        return matchesStatus && matchesFavorite && matchesQuery;
      })
      .sort(
        (a, b) =>
          Number(favorites.includes(b.id)) - Number(favorites.includes(a.id)) ||
          (this.sort() === 'title'
            ? a.title.localeCompare(b.title, 'fr')
            : STATUS_ORDER[a.status] - STATUS_ORDER[b.status] ||
              (a.status === 'upcoming'
                ? new Date(a.startsAt ?? 0).getTime() - new Date(b.startsAt ?? 0).getTime()
                : 0)),
      );
  });

  /** Groupes par statut en vue liste ; liste unique en grille, avec filtre ou tri par titre. */
  readonly groups = computed(() => {
    const items = this.displayedMeetings();
    if (!items.length) return [];
    if (this.view() === 'grid' || this.statusFilter() !== 'all' || this.sort() === 'title') {
      return [{ id: 'all', label: '', items }];
    }
    return [
      { id: 'live', label: 'En direct' },
      { id: 'upcoming', label: 'À venir' },
      { id: 'ended', label: 'Terminées' },
    ]
      .map((group) => ({ ...group, items: items.filter((m) => m.status === group.id) }))
      .filter((group) => group.items.length);
  });
  readonly favoriteMeetings = computed(() =>
    this.meetings().filter((m) => this.favorites().includes(m.id)),
  );

  private refreshTimer?: ReturnType<typeof setInterval>;
  private toastTimer?: ReturnType<typeof setTimeout>;
  private copyTimer?: ReturnType<typeof setTimeout>;

  constructor() {
    effect(() => {
      const joined = this.service.joinedMeeting();
      if (joined && !this.activeMeeting()) {
        this.expandedMeetingId.set(null);
        this.activeMeeting.set(joined);
        this.service.joinedMeeting.set(null);
      }
    }, { allowSignalWrites: true });

    effect(() => {
      const createdId = this.service.lastCreatedId();
      if (!createdId) return;
      this.service.lastCreatedId.set(null);
      // pas d'ouverture automatique : le panneau recouvrirait la fenêtre de création
      this.service.loadAll().catch(() => {});
    }, { allowSignalWrites: true });
  }

  @ViewChild('search') private searchInput?: ElementRef<HTMLInputElement>;

  @HostListener('document:keydown', ['$event'])
  onKey(event: KeyboardEvent): void {
    if (this.activeMeeting()) return;
    if (event.key === 'Escape') {
      if (this.pendingEnd()) this.pendingEnd.set(null);
      else this.expandedMeetingId.set(null);
      return;
    }
    if (event.repeat || event.ctrlKey || event.metaKey || event.altKey || isTypingTarget(event.target) || this.pendingEnd()) return;
    if (event.key === '/') {
      event.preventDefault();
      this.searchInput?.nativeElement.focus();
    } else if (event.key.toLowerCase() === 'n' && this.isStaff()) {
      event.preventDefault();
      this.openCreate();
    }
  }

  setSort(event: Event): void {
    this.sort.set((event.target as HTMLSelectElement).value as SortMode);
  }

  attachmentCount(meetingId: string): number {
    return this.attachments.count(meetingId);
  }

  initials(name: string): string {
    return name.split(/\s+/).map((part) => part.charAt(0)).join('').slice(0, 2).toUpperCase();
  }

  copyId(id: string): Promise<void> {
    return this.copy(id, 'Identifiant copié.');
  }

  async copy(value: string, message: string): Promise<void> {
    try {
      await navigator.clipboard.writeText(value);
      this.notify(message);
    } catch {
      this.notify('Copie impossible dans ce navigateur.');
    }
  }

  ngOnInit(): void {
    this.refresh();
    // les réunions de cours apparaissent sans recharger la page
    this.refreshTimer = setInterval(() => this.refresh(), 10_000);
  }

  /** Le staff n'a pas la fenêtre « Rejoindre » : le lien d'invitation ouvre les détails. */
  private inviteCode =
    typeof window === 'undefined' ? undefined : new URLSearchParams(window.location.search).get('join')?.toUpperCase();

  private openInvited(): void {
    if (!this.inviteCode || !this.isStaff()) return;
    const meeting = this.meetings().find((m) => m.meetingId === this.inviteCode);
    if (!meeting) return;
    this.inviteCode = undefined;
    this.showDetails(meeting.id);
  }

  refresh(): void {
    this.service.loadAll()
      .then(() => {
        this.loadError.set(false);
        this.closeEndedRoom();
        this.openInvited();
      })
      .catch(() => this.loadError.set(true))
      .finally(() => this.loading.set(false));
    this.service.loadNextClass().catch(() => {});
  }

  /** Filet de sécurité : ferme la salle même si l'événement temps réel est manqué. */
  private closeEndedRoom(): void {
    const active = this.activeMeeting();
    if (!active || this.meetings().find((m) => m.id === active.id)?.status === 'live') return;
    this.activeMeeting.set(null);
    this.notify('La réunion est terminée.');
  }

  ngOnDestroy(): void {
    clearInterval(this.refreshTimer);
    clearTimeout(this.toastTimer);
    clearTimeout(this.copyTimer);
  }

  openCreate(event?: Event): void {
    // Le header écoute les clics extérieurs pour fermer ses menus.
    // Ne pas lui laisser intercepter ce clic qui vient justement d'ouvrir le menu.
    event?.stopPropagation();
    this.meetingModal.openCreateModal();
  }

  countStatus(status: MeetingFilter): number {
    return status === 'all'
      ? this.meetings().length
      : this.meetings().filter((meeting) => meeting.status === status).length;
  }

  setSearch(event: Event): void {
    this.searchTerm.set((event.target as HTMLInputElement).value);
  }

  setFilter(filter: MeetingFilter): void {
    this.statusFilter.set(filter);
  }

  resetFilters(): void {
    this.searchTerm.set('');
    this.statusFilter.set('all');
    this.favoritesOnly.set(false);
  }

  statusLabel(status: Meeting['status']): string {
    return status === 'live'
      ? 'En direct'
      : status === 'upcoming'
        ? 'À venir'
        : 'Terminée';
  }

  setView(view: ViewMode): void {
    this.view.set(view);
    writeStorage(VIEW_KEY, view);
  }

  toggleFavorite(id: string): void {
    this.favorites.update((list) =>
      list.includes(id) ? list.filter((item) => item !== id) : [...list, id],
    );
    writeStorage(FAVORITES_KEY, JSON.stringify(this.favorites()));
  }

  openRoom(meeting: Meeting): void {
    this.expandedMeetingId.set(null);
    this.activeMeeting.set(meeting);
  }

  showDetails(meetingId: string): void {
    this.resetFilters();
    this.expandedMeetingId.set(meetingId);
    setTimeout(() =>
      document.getElementById('meeting-' + meetingId)?.scrollIntoView({ behavior: 'smooth', block: 'center' }),
    );
  }

  toggleDetails(meetingId: string): void {
    this.expandedMeetingId.update((current) => (current === meetingId ? null : meetingId));
  }

  cycleLabel(cycle: RecurrenceCycle): string {
    const labels: Record<RecurrenceCycle, string> = {
      daily: 'Quotidienne',
      weekly: 'Hebdomadaire',
      biweekly: 'Bi-hebdomadaire',
      monthly: 'Mensuelle',
    };
    return labels[cycle];
  }

  start(m: Meeting): void {
    if (this.busyId()) return;
    this.busyId.set(m.id);
    this.service
      .start(m.id)
      .then(() => this.service.loadAll())
      .then(() => this.notify('Réunion démarrée.'))
      .catch(() => this.notify('Impossible de démarrer la réunion.'))
      .finally(() => this.busyId.set(null));
  }

  end(m: Meeting): void {
    this.pendingEnd.set(null);
    if (this.busyId()) return;
    this.busyId.set(m.id);
    this.service
      .end(m.id)
      .then(() => this.notify('Réunion terminée.'))
      .catch(() => this.notify('Impossible de terminer la réunion.'))
      .finally(() => this.busyId.set(null));
  }

  endFromRoom(m: Meeting): void {
    this.activeMeeting.set(null);
    this.end(m);
  }

  accessRows(m: Meeting) {
    return [
      { label: 'Identifiant', value: m.meetingId ?? '', done: 'Identifiant copié.', empty: '—' },
      { label: 'Mot de passe', value: m.password ?? '', done: 'Mot de passe copié.',
        empty: m.classId ? 'Aucun : accès avec le compte de classe.' : 'Indisponible (ancienne réunion).' },
      { label: 'Lien d’invitation', value: inviteLinkOf(m.meetingId, m.password), done: 'Lien copié.', empty: '—' },
    ];
  }

  async copyAccess(m: Meeting): Promise<void> {
    try {
      await navigator.clipboard.writeText(inviteTextOf(m));
      this.copiedId.set(m.id);
      clearTimeout(this.copyTimer);
      this.copyTimer = setTimeout(() => this.copiedId.set(null), 1800);
      this.notify('Invitation copiée.');
    } catch {
      this.copiedId.set(null);
      this.notify('Copie impossible dans ce navigateur.');
    }
  }

  private notify(message: string): void {
    clearTimeout(this.toastTimer);
    this.toast.set(message);
    this.toastTimer = setTimeout(() => this.toast.set(''), 2400);
  }
}