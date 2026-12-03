import { Component, computed, HostListener, inject, OnDestroy, signal } from '@angular/core';
import { AuthService } from '../../core/services/auth.service';
import { MeetingModalService } from '../../core/services/meeting-modal.service';
import {
  MeetingsService,
  Meeting,
  RecurrenceCycle,
} from '../../core/services/meetings.service';
import { MeetingRoomComponent } from './meeting-room.component';
import {
  MEETING_THEME,
  MeetIconComponent,
  readStorage,
  writeStorage,
} from './meetings-shared';

type MeetingFilter = 'all' | 'live' | 'upcoming' | 'ended';
type ViewMode = 'grid' | 'list';

const FAVORITES_KEY = 'athir.meetings.favorites';
const VIEW_KEY = 'athir.meetings.view';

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
  imports: [MeetIconComponent, MeetingRoomComponent],
  template: `
    @if (activeMeeting(); as active) {
      <app-meeting-room [meeting]="active" (closed)="activeMeeting.set(null)" (ended)="endFromRoom(active)" />
    } @else {
      <main class="page-wrap">
        <header class="page-header">
          <div class="heading-copy">
            <span class="kicker">Athir Connect <span class="eyebrow-dash"></span> Espace sessions</span>
            <h1>Réunions</h1>
            <p>
              @switch (role()) {
                @case ('teacher') {
                  Organisez vos sessions et accompagnez vos participants.
                }
                @case ('manager') {
                  Lancez vos sessions et gardez votre équipe coordonnée.
                }
                @default {
                  Retrouvez vos sessions passées et à venir.
                }
              }
            </p>
          </div>
          @if (role() === 'manager') {
            <button type="button" class="btn new-meeting" (click)="openCreate($event)">
              <app-meet-icon name="plus" /> Nouvelle réunion
            </button>
          }
        </header>

        @if (spotlight(); as next) {
          <section class="spotlight" aria-label="Réunion à la une">
            <div>
              <span class="spot-tag" [class.live]="next.status === 'live'">{{ next.status === 'live' ? 'En direct maintenant' : 'Prochaine réunion' }}</span>
              <h2>{{ next.title }}</h2>
              <p>{{ next.host }} · {{ next.date }} · {{ next.time }} · {{ next.duration }}</p>
            </div>
            @if (next.status === 'live') {
              <button type="button" class="btn btn-soft" (click)="openRoom(next)"><app-meet-icon name="camera" /> Rejoindre</button>
            } @else {
              <button type="button" class="btn btn-soft" (click)="showDetails(next.id)">Voir les détails</button>
            }
          </section>
        }

        <section class="stats-grid" aria-label="Résumé des réunions">
          <button type="button" class="stat-card" [class.active]="statusFilter() === 'live'" [attr.aria-pressed]="statusFilter() === 'live'" (click)="setFilter(statusFilter() === 'live' ? 'all' : 'live')">
            <span class="stat-icon live-icon"><app-meet-icon name="camera" /></span>
            <span class="stat-label">En direct</span>
            <strong>{{ countStatus('live') }}</strong>
            <small>Sessions ouvertes</small>
          </button>
          <button type="button" class="stat-card" [class.active]="statusFilter() === 'upcoming'" [attr.aria-pressed]="statusFilter() === 'upcoming'" (click)="setFilter(statusFilter() === 'upcoming' ? 'all' : 'upcoming')">
            <span class="stat-icon upcoming-icon"><app-meet-icon name="clock" /></span>
            <span class="stat-label">À venir</span>
            <strong>{{ countStatus('upcoming') }}</strong>
            <small>Sessions planifiées</small>
          </button>
          <button type="button" class="stat-card" [class.active]="statusFilter() === 'ended'" [attr.aria-pressed]="statusFilter() === 'ended'" (click)="setFilter(statusFilter() === 'ended' ? 'all' : 'ended')">
            <span class="stat-icon ended-icon"><app-meet-icon name="calendar" /></span>
            <span class="stat-label">Terminées</span>
            <strong>{{ countStatus('ended') }}</strong>
            <small>Dans votre historique</small>
          </button>
        </section>

        <section class="meetings-section">
          <div class="section-heading">
            <div>
              <span class="kicker">VOTRE ACTIVITÉ</span>
              <h2>
                Toutes les réunions
                <span>{{ displayedMeetings().length }}</span>
              </h2>
            </div>
            <label class="search-box">
              <app-meet-icon name="search" />
              <input
                type="search"
                [value]="searchTerm()"
                (input)="setSearch($event)"
                id="meetings-search"
                placeholder="Rechercher une réunion  ( / )"
                aria-label="Rechercher une réunion"
              />
              @if (searchTerm()) {
                <button
                  type="button"
                  (click)="searchTerm.set('')"
                  aria-label="Effacer la recherche"
                >
                  ×
                </button>
              }
            </label>
          </div>

          <div class="tools-row sticky-tools">
            <div class="filter-row" role="group" aria-label="Filtrer les réunions">
              @for (filter of filters; track filter.id) {
                <button type="button" class="filter-chip" [class.active]="statusFilter() === filter.id"
                  [attr.aria-pressed]="statusFilter() === filter.id" (click)="setFilter(filter.id)">
                  {{ filter.label }} <span>{{ countStatus(filter.id) }}</span>
                </button>
              }
              <button type="button" class="filter-chip" [class.active]="favoritesOnly()" [attr.aria-pressed]="favoritesOnly()"
                (click)="favoritesOnly.set(!favoritesOnly())">
                <app-meet-icon name="star" /> Favoris
              </button>
            </div>
            <div class="view-switch" role="group" aria-label="Affichage">
              <button type="button" [class.active]="view() === 'grid'" (click)="setView('grid')" aria-label="Affichage en grille"><app-meet-icon name="grid" /></button>
              <button type="button" [class.active]="view() === 'list'" (click)="setView('list')" aria-label="Affichage en liste"><app-meet-icon name="list" /></button>
            </div>
          </div>

          @if (displayedMeetings().length) {
            <div class="meetings-list" [class.single]="view() === 'list'">
              @for (m of displayedMeetings(); track m.id) {
                <article
                  [attr.id]="'meeting-' + m.id"
                  class="meeting-card"
                  [class.is-live]="m.status === 'live'"
                  [class.is-joined]="joinedId() === m.id"
                >
                  <div
                    class="card-accent"
                    [class.live-accent]="m.status === 'live'"
                  ></div>
                  <div class="card-content">
                    <div class="card-topline">
                      <span
                        class="status-badge"
                        [class.live]="m.status === 'live'"
                        [class.upcoming]="m.status === 'upcoming'"
                        [class.ended]="m.status === 'ended'"
                      >
                        <span class="status-dot"></span
                        >{{ statusLabel(m.status) }}
                      </span>
                      @if (m.isRecurring) {
                        <span class="recurrence-tag"
                          >↻ {{ cycleLabel(m.recurrenceCycle!) }}</span
                        >
                      }
                      @if (joinedId() === m.id) {
                        <span class="joined-tag">Vous avez rejoint</span>
                      }
                      <button type="button" class="favorite" [class.active]="favorites().includes(m.id)"
                        [attr.aria-pressed]="favorites().includes(m.id)" [attr.aria-label]="'Favori : ' + m.title"
                        (click)="toggleFavorite(m.id)">
                        <app-meet-icon name="star" />
                      </button>
                    </div>
                    <div class="card-main">
                      <div class="meeting-info">
                        <h3>{{ m.title }}</h3>
                        <p>
                          Animé par <strong>{{ m.host }}</strong>
                        </p>
                        @if (m.description) {
                          <p class="meeting-description">{{ m.description }}</p>
                        }
                      </div>
                      <div class="meeting-meta">
                        <span><app-meet-icon name="calendar" />{{ m.date }}</span>
                        <span><app-meet-icon name="clock" />{{ m.time }}</span>
                        <span><app-meet-icon name="clock" />{{ m.duration }}</span>
                        <span
                          ><app-meet-icon name="users" />{{ m.participants }} participants</span
                        >
                      </div>
                    </div>
                    @if (
                      role() === 'manager' &&
                      m.meetingId &&
                      m.status !== 'ended'
                    ) {
                      <div class="access-line">
                        <span>ID de réunion</span><code>{{ m.meetingId }}</code>
                      </div>
                    }
                    <div class="card-footer">
                      <span class="room-state">
                        @if (m.status === 'live') {
                          <span class="pulse-dot"></span> La salle est ouverte
                        } @else if (m.status === 'upcoming') {
                          Commence à {{ m.time }}
                        } @else {
                          Réunion terminée
                        }
                      </span>
                      <div class="meeting-actions">
                        @if (m.status === 'live') {
                          <button type="button" class="btn btn-primary" (click)="openRoom(m)">Rejoindre</button>
                        } @else {
                          <button type="button" class="btn btn-outline" [attr.aria-expanded]="expandedMeetingId() === m.id" (click)="toggleDetails(m.id)">
                            {{ expandedMeetingId() === m.id ? 'Masquer les détails' : 'Détails' }}
                          </button>
                        }
                        @if (role() === 'manager' && m.status !== 'ended') {
                          <button type="button" class="btn btn-soft" (click)="copyAccess(m)">
                            <app-meet-icon name="copy" /> {{ copiedId() === m.id ? 'Copiée' : 'Invitation' }}
                          </button>
                        }
                        @if (role() === 'manager' && m.status === 'live') {
                          <button type="button" class="btn btn-danger-soft" (click)="pendingEnd.set(m)">Terminer</button>
                        }
                      </div>
                    </div>
                    @if (expandedMeetingId() === m.id) {
                      <section class="meeting-details">
                        <div>
                          <span class="kicker">À PROPOS</span>
                          <p>
                            {{
                              m.description ||
                                'Aucune description n’a été ajoutée à cette réunion.'
                            }}
                          </p>
                          @if (m.isRecurring) {
                            <small
                              >Récurrence :
                              {{ cycleLabel(m.recurrenceCycle!) }}</small
                            >
                          }
                        </div>
                        <div class="details-files">
                          <span class="kicker"
                            >TABLEAU BLANC & ENREGISTREMENT</span
                          >
                          <p>
                            Les fichiers associés apparaîtront ici lorsque la
                            sauvegarde sera reliée à l’application.
                          </p>
                        </div>
                      </section>
                    }
                  </div>
                </article>
              }
            </div>
          } @else {
            <div class="empty-state">
              <span class="empty-icon"><app-meet-icon name="search" /></span>
              <h3>Aucune réunion trouvée</h3>
              <p>Essayez un autre mot-clé ou réinitialisez les filtres.</p>
              <button
                type="button"
                class="btn btn-soft"
                (click)="resetFilters()"
              >
                Réinitialiser les filtres
              </button>
            </div>
          }
        </section>
      </main>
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
      @import url('https://fonts.googleapis.com/css2?family=DM+Sans:wght@400;500;600;700&family=Manrope:wght@500;600;700;800&display=swap');
      .page-wrap { display: flex; width: min(1360px, 100%); flex-direction: column; gap: 24px; margin: 0 auto; padding: 28px clamp(16px, 4vw, 48px) 48px; }
      .page-header { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 16px; padding: 24px; border-radius: 16px; background: linear-gradient(135deg, var(--navy-deep), var(--navy) 55%, var(--navy-hover)); color: #fff; box-shadow: 0 14px 34px rgb(11 20 38 / 20%); }
      .page-header .kicker { color: #93c5fd; }
      h1 { margin: 6px 0; font-size: clamp(1.7rem, 3vw, 2.2rem); letter-spacing: -.03em; }
      .heading-copy p { margin: 0; color: rgb(255 255 255 / 74%); font-size: .94rem; }
      .new-meeting { min-height: 42px; background: #fff; color: var(--navy); }
      .spotlight { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 14px; padding: 18px 20px; border: 1px solid var(--border); border-left: 4px solid var(--navy); border-radius: 14px; background: var(--surface); }
      .spotlight h2 { margin: 8px 0 3px; font-size: 1.05rem; }
      .spotlight p { margin: 0; color: var(--muted); font-size: .84rem; }
      .spot-tag { padding: 4px 9px; border-radius: 99px; background: var(--navy-tint); font-size: .7rem; font-weight: 800; }
      .spot-tag.live { background: #dcfce7; color: #15803d; }
      .stats-grid { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 12px; }
      .stat-card { display: grid; grid-template-columns: auto 1fr auto; align-items: center; column-gap: 12px; padding: 20px 22px; border: 1px solid var(--border); border-radius: 16px; background: var(--surface); }
      .stat-icon { grid-row: 1 / span 2; display: grid; width: 40px; height: 40px; place-items: center; border-radius: 11px; background: var(--navy-soft); color: var(--navy); }
      .live-icon { background: #dcfce7; color: #15803d; }
      .upcoming-icon { background: #dbeafe; color: #1d4ed8; }
      .stat-label { font-size: .85rem; font-weight: 700; }
      .stat-card small { grid-column: 2; color: var(--muted); font-size: .74rem; }
      .stat-card strong { grid-column: 3; grid-row: 1 / span 2; font-size: 1.7rem; font-variant-numeric: tabular-nums; }
      .meetings-section { display: flex; flex-direction: column; gap: 14px; }
      .section-heading, .tools-row, .card-main, .card-footer { display: flex; align-items: center; justify-content: space-between; gap: 14px; }
      .section-heading h2 { display: flex; align-items: center; gap: 8px; margin: 4px 0 0; font-size: 1.1rem; }
      .section-heading h2 span { padding: 3px 8px; border-radius: 99px; background: var(--navy-tint); font-size: .76rem; }
      .search-box { display: flex; width: min(340px, 100%); height: 40px; align-items: center; gap: 8px; padding: 0 11px; border: 1px solid var(--border); border-radius: 9px; background: var(--surface); color: var(--muted); }
      .search-box:focus-within { border-color: var(--navy); box-shadow: 0 0 0 3px rgb(17 30 54 / 10%); }
      .search-box input { width: 100%; min-width: 0; border: 0; outline: 0; background: transparent; color: var(--ink); font: inherit; font-size: .85rem; }
      .search-box button { border: 0; background: none; color: var(--muted); font-size: 1rem; cursor: pointer; }
      .filter-row { display: flex; flex-wrap: wrap; gap: 7px; }
      .filter-chip { display: inline-flex; min-height: 34px; align-items: center; gap: 7px; padding: 0 13px; border: 0; border-radius: 99px; background: var(--navy-soft); color: var(--ink-secondary); font: inherit; font-size: .8rem; font-weight: 700; cursor: pointer; }
      .filter-chip span { opacity: .7; }
      .filter-chip.active { background: var(--navy); color: #fff; }
      .view-switch { display: flex; gap: 3px; padding: 3px; border-radius: 10px; background: var(--navy-soft); }
      .view-switch button { display: grid; width: 32px; height: 30px; place-items: center; border: 0; border-radius: 7px; background: transparent; color: var(--muted); cursor: pointer; }
      .view-switch button.active { background: var(--surface); color: var(--navy); box-shadow: 0 2px 6px rgb(17 30 54 / 12%); }
      .meetings-list { display: grid; grid-template-columns: repeat(auto-fill, minmax(min(100%, 460px), 1fr)); align-items: stretch; gap: 16px; }
      .meetings-list.single { grid-template-columns: minmax(0, 1fr); }
      .meeting-card { position: relative; min-width: 0; overflow: hidden; border: 1px solid var(--border); border-radius: 14px; background: var(--surface); transition: box-shadow 150ms ease, transform 150ms ease; }
      .meeting-card:hover { transform: translateY(-2px); box-shadow: 0 14px 30px rgb(17 30 54 / 10%); }
      .meeting-card.is-joined { outline: 2px solid var(--accent); }
      .card-accent { position: absolute; inset: 0 auto 0 0; width: 4px; background: var(--navy-tint); }
      .live-accent { background: var(--online); }
      .card-content { display: flex; height: 100%; flex-direction: column; gap: 15px; padding: 20px 20px 18px 24px; }
      .card-footer { margin-top: auto; }
      .card-topline { display: flex; flex-wrap: wrap; align-items: center; gap: 7px; }
      .status-badge, .recurrence-tag, .joined-tag { display: inline-flex; align-items: center; gap: 6px; padding: 4px 9px; border-radius: 99px; background: var(--navy-soft); font-size: .72rem; font-weight: 800; }
      .status-badge.live { background: #dcfce7; color: #15803d; }
      .status-badge.upcoming { background: #dbeafe; color: #1d4ed8; }
      .status-badge.ended { color: var(--muted); }
      .status-dot { width: 6px; height: 6px; border-radius: 50%; background: currentColor; }
      .favorite { display: grid; width: 30px; height: 30px; margin-left: auto; place-items: center; border: 0; border-radius: 8px; background: transparent; color: #94a3b8; cursor: pointer; }
      .favorite.active { background: #fef3c7; color: #b45309; }
      .card-main { align-items: flex-start; }
      .meeting-info { min-width: 0; }
      .meeting-info h3 { margin: 0 0 5px; font-size: 1.08rem; }
      .meeting-info p { margin: 0; color: var(--muted); font-size: .82rem; line-height: 1.5; }
      .meeting-info .meeting-description { margin-top: 6px; }
      .meeting-meta { display: grid; grid-template-columns: repeat(2, max-content); flex-shrink: 0; gap: 8px 14px; }
      .meeting-meta span { display: flex; align-items: center; gap: 6px; color: var(--ink-secondary); font-size: .76rem; }
      .meeting-meta app-meet-icon { width: 13px; height: 13px; }
      .access-line { display: flex; align-items: center; gap: 8px; padding-top: 10px; border-top: 1px dashed var(--border); color: var(--muted); font-size: .76rem; }
      .access-line code { padding: 3px 7px; border-radius: 6px; background: var(--navy-soft); color: var(--navy); font-weight: 800; user-select: all; }
      .card-footer { flex-wrap: wrap; padding-top: 11px; border-top: 1px solid var(--border-subtle); }
      .room-state { display: inline-flex; align-items: center; gap: 8px; color: var(--muted); font-size: .76rem; }
      .pulse-dot { width: 7px; height: 7px; border-radius: 50%; background: var(--online); box-shadow: 0 0 0 4px #dcfce7; }
      .meeting-actions { display: flex; flex-wrap: wrap; gap: 6px; }
      .meeting-details { display: grid; grid-template-columns: 1fr 1fr; gap: 18px; padding-top: 14px; border-top: 1px solid var(--border); }
      .meeting-details p { margin: 6px 0 0; color: var(--ink-secondary); font-size: .82rem; line-height: 1.6; }
      .meeting-details small { display: block; margin-top: 8px; color: var(--muted); }
      .empty-state { display: grid; justify-items: center; gap: 9px; padding: 44px 20px; border: 1px dashed #cbd5e1; border-radius: 14px; background: var(--surface); text-align: center; }
      .empty-icon { display: grid; width: 48px; height: 48px; place-items: center; border-radius: 14px; background: var(--navy-soft); }
      .empty-state h3, .empty-state p { margin: 0; }
      .empty-state p { color: var(--muted); font-size: .84rem; }
      @media (max-width: 760px) {
        .stats-grid, .meeting-details { grid-template-columns: minmax(0, 1fr); }
        .section-heading, .card-main { align-items: stretch; flex-direction: column; }
        .search-box { width: 100%; }
        .view-switch { display: none; }
      }

      /* ---- Style inspiré du tableau de bord ---- */
      :host {
        --navy: #152239; --navy-deep: #152239; --navy-hover: #244b8c; --accent: #4774c8; --online: #49b88a;
        --surface: #fff; --canvas: #f5f7fb; --border: #e5eaf2; --border-subtle: #eef1f6; --muted: #8895a8;
        --ink: #24334b; --ink-secondary: #55677f; --title: #1d2d45; --navy-soft: #f0f4fa; --navy-tint: #eaf0fa;
        display: block; min-height: 100dvh; background: var(--canvas); color: var(--ink);
        font-family: 'DM Sans', system-ui, sans-serif; -webkit-font-smoothing: antialiased;
      }
      h1, h2, h3 { font-family: 'Manrope', 'DM Sans', sans-serif; }
      .page-wrap { max-width: 1440px; width: 100%; gap: 14px; padding: clamp(12px, 2vw, 26px) clamp(12px, 2.4vw, 32px) 40px; }
      .eyebrow-dash { display: inline-block; width: 11px; height: 1px; margin: 0 7px; background: #b8c8db; vertical-align: middle; }
      .kicker { color: #6682ae; font-size: 9px; font-weight: 800; letter-spacing: .16em; text-transform: uppercase; }

      /* En-tête clair */
      .page-header { padding: 0; border-radius: 0; background: none; color: var(--ink); box-shadow: none; }
      .page-header .kicker { color: #6682ae; }
      h1 { margin: 5px 0 3px; color: var(--title); font-size: clamp(20px, 2.2vw, 25px); font-weight: 800; letter-spacing: -.04em; }
      .heading-copy p { color: var(--muted); font-size: 12px; }
      .new-meeting { min-height: 34px; padding: 0 13px; border: 1px solid #315a9e; border-radius: 8px; background: #315a9e; color: #fff; font-size: 12px; font-weight: 700; box-shadow: 0 6px 16px #315a9e33; transition: background .2s, transform .2s; }
      .new-meeting:hover { background: #244b8c; transform: translateY(-1px); }

      /* Réunion à la une = panneau */
      .spotlight { padding: 14px 16px; border: 1px solid var(--border); border-radius: 10px; background: var(--surface); box-shadow: 0 2px 10px #233a5b07; position: relative; overflow: hidden; }
      .spotlight::before { content: ''; position: absolute; left: 0; top: 12px; bottom: 12px; width: 3px; border-radius: 0 3px 3px 0; background: var(--accent); }
      .spotlight:has(.spot-tag.live)::before { background: var(--online); }
      .spotlight h2 { margin: 6px 0 2px; color: #283952; font-size: 14px; font-weight: 800; }
      .spotlight p { color: #98a4b2; font-size: 11px; }
      .spot-tag { padding: 3px 7px; background: var(--navy-tint); color: #2b548f; font-size: 9px; letter-spacing: .02em; }
      .spot-tag.live { background: #e8f7ee; color: #27865c; }

      /* Indicateurs façon metric-card */
      .stats-grid { gap: 12px; }
      .stat-card { position: relative; display: grid; grid-template-columns: 1fr auto; grid-template-rows: auto auto auto; width: 100%; padding: 13px 15px 11px; overflow: hidden; border: 1px solid var(--border); border-radius: 10px; background: var(--surface); box-shadow: 0 2px 10px #233a5b07; color: inherit; font: inherit; text-align: left; cursor: pointer; transition: transform .2s, box-shadow .2s, border-color .2s; --c: var(--accent); }
      .stat-card::before { content: ''; position: absolute; left: 0; top: 12px; bottom: 12px; width: 3px; border-radius: 0 3px 3px 0; background: var(--c); opacity: .85; }
      .stat-card:has(.live-icon) { --c: #49b88a; }
      .stat-card:has(.upcoming-icon) { --c: #4774c8; }
      .stat-card:has(.ended-icon) { --c: #9aa8ba; }
      .stat-card:hover { transform: translateY(-1px); box-shadow: 0 8px 20px #233a5b12; }
      .stat-card.active { border-color: color-mix(in srgb, var(--c) 45%, white); box-shadow: 0 0 0 3px color-mix(in srgb, var(--c) 14%, transparent); }
      .stat-icon { grid-column: 2; grid-row: 1; width: 26px; height: 26px; padding: 6px; border-radius: 7px; background: color-mix(in srgb, var(--c) 11%, white) !important; color: var(--c) !important; }
      .stat-label { grid-column: 1; grid-row: 1; align-self: center; color: #6f7d92; font-size: 11px; font-weight: 700; }
      .stat-card strong { grid-column: 1 / -1; grid-row: 2; margin: 8px 0 4px; color: #202f47; font: 800 clamp(22px, 2.3vw, 27px)/1.1 'Manrope', sans-serif; letter-spacing: -.05em; }
      .stat-card small { grid-column: 1 / -1; grid-row: 3; color: #a2adba; font-size: 10px; }

      /* Section liste = panneau */
      .meetings-section { gap: 12px; padding: 14px 16px; border: 1px solid var(--border); border-radius: 10px; background: var(--surface); box-shadow: 0 2px 10px #233a5b07; }
      .section-heading h2 { color: #283952; font-size: 13px; font-weight: 800; }
      .section-heading h2 span { min-width: 24px; padding: 2px 7px; background: var(--navy-tint); color: #2b548f; font-size: 10px; text-align: center; }
      .search-box { height: 34px; border-color: #dfe5ef; border-radius: 8px; background: #f8fafd; font-size: 12px; }
      .search-box input { font-size: 12px; }
      .search-box:focus-within { border-color: #93b6f1; background: #fff; box-shadow: 0 0 0 3px #4774c81f; }
      .sticky-tools { position: sticky; z-index: 5; top: 0; flex-wrap: wrap; margin: 0 -16px; padding: 8px 16px; border-block: 1px solid var(--border-subtle); background: color-mix(in srgb, #fff 92%, transparent); backdrop-filter: blur(10px); }
      .filter-chip { min-height: 28px; padding: 0 10px; border: 1px solid #dfe5ef; background: #fff; color: var(--ink-secondary); font-size: 11px; transition: background .15s, color .15s; }
      .filter-chip:not(.active):hover { background: #f0f4fa; }
      .filter-chip.active { border-color: #315a9e; background: #315a9e; color: #fff; }
      .view-switch { background: #f0f4fa; }
      .view-switch button { width: 28px; height: 26px; }

      /* Cartes réunion */
      .meetings-list { grid-template-columns: repeat(auto-fill, minmax(min(100%, 360px), 1fr)); gap: 12px; }
      .meeting-card { border-color: var(--border); border-radius: 10px; box-shadow: none; transition: transform .2s, box-shadow .2s, border-color .2s; }
      .meeting-card:hover { transform: translateY(-1px); border-color: #d6dfec; box-shadow: 0 8px 20px #233a5b12; }
      .meeting-card.is-live { border-color: #d9efe4; }
      .card-accent { inset: 12px auto 12px 0; width: 3px; border-radius: 0 3px 3px 0; background: #c5cfdf; }
      .live-accent { background: var(--online); }
      .card-content { gap: 11px; padding: 14px 15px 12px 18px; }
      .status-badge, .recurrence-tag, .joined-tag { padding: 3px 7px; font-size: 9px; letter-spacing: .02em; }
      .status-badge.live { background: #e8f7ee; color: #27865c; }
      .status-badge.upcoming { background: var(--navy-tint); color: #2b548f; }
      .recurrence-tag { background: #f0f4fa; color: var(--ink-secondary); }
      .joined-tag { background: #fff3e7; color: #9d6b48; }
      .favorite { width: 26px; height: 26px; color: #b8c3d2; }
      .favorite.active { background: #fff3e7; color: #c98a3c; }
      .card-main { flex-direction: column; gap: 10px; }
      .meeting-info h3 { margin-bottom: 3px; color: #283952; font-size: 14px; font-weight: 800; line-height: 1.3; letter-spacing: -.01em; overflow: hidden; display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; }
      .meeting-info p { color: #98a4b2; font-size: 11px; }
      .meeting-info p strong { color: var(--ink-secondary); }
      .meeting-info .meeting-description { color: #738197; overflow: hidden; display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; }
      .meeting-meta { display: flex; flex-wrap: wrap; gap: 5px; }
      .meeting-meta span { padding: 3px 7px; border-radius: 999px; background: #f0f4fa; color: var(--ink-secondary); font-size: 10px; font-weight: 700; }
      .meeting-meta app-meet-icon { width: 11px; height: 11px; }
      .access-line { font-size: 10px; }
      .access-line code { padding: 2px 6px; background: var(--navy-tint); color: #2b548f; font-size: 10px; }
      .card-footer { padding-top: 9px; border-top-color: var(--border-subtle); }
      .room-state { color: #98a4b2; font-size: 10.5px; }
      .pulse-dot { background: var(--online); box-shadow: 0 0 0 3px #49b88a22; animation: pulse 1.6s ease-in-out infinite; }
      .meeting-actions .btn { min-height: 30px; padding: 5px 11px; border-radius: 6px; font-size: 11px; font-weight: 700; }
      .meeting-actions .btn-primary { border-color: #315a9e; background: #315a9e; }
      .meeting-actions .btn-primary:hover { background: #244b8c; }
      .meetings-list.single { gap: 0; }
      .meetings-list.single .meeting-card { border-width: 0 0 1px; border-radius: 0; }
      .meetings-list.single .meeting-card:hover { transform: none; box-shadow: none; background: #f8fafd; }
      .meetings-list.single .card-main { flex-direction: row; align-items: center; }
      .meetings-list.single .meeting-meta { justify-content: flex-end; max-width: 50%; }
      .empty-state { border: 1px dashed var(--border); border-radius: 10px; background: #f8fafd; font-size: 12px; }
      .empty-state h3 { color: #283952; font-size: 14px; }
      .toast { background: var(--navy); }
      @keyframes pulse { 50% { box-shadow: 0 0 0 6px #49b88a00; } }
      @media (max-width: 720px) {
        .stats-grid { grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 8px; }
        .stat-card { padding: 10px 11px; }
        .stat-icon, .stat-card small { display: none; }
        .section-heading { flex-direction: column; align-items: stretch; }
        .search-box { width: 100%; }
        .filter-row { flex-wrap: nowrap; overflow-x: auto; scrollbar-width: none; }
        .filter-chip { flex-shrink: 0; }
        .meetings-list.single .card-main { flex-direction: column; align-items: flex-start; }
        .meetings-list.single .meeting-meta { max-width: none; justify-content: flex-start; }
        .card-footer { flex-direction: column; align-items: stretch; }
        .meeting-actions .btn { flex: 1; }
      }
    `,
  ],
})
export class MeetingsComponent implements OnDestroy {
  private readonly meetingModal = inject(MeetingModalService);
  private readonly service = inject(MeetingsService);
  private readonly auth = inject(AuthService);
  readonly role = this.auth.role;

  readonly meetings = this.service.meetings;
  readonly joinedId = this.service.joinedId;
  readonly copiedId = signal<string | null>(null);
  readonly searchTerm = signal('');
  readonly statusFilter = signal<MeetingFilter>('all');
  readonly expandedMeetingId = signal<string | null>(null);
  readonly activeMeeting = signal<Meeting | null>(null);
  readonly pendingEnd = signal<Meeting | null>(null);
  readonly toast = signal('');
  readonly favorites = signal<string[]>(loadFavorites());
  readonly favoritesOnly = signal(false);
  readonly view = signal<ViewMode>(readStorage(VIEW_KEY) === 'list' ? 'list' : 'grid');
  readonly spotlight = computed(
    () =>
      this.meetings().find((m) => m.status === 'live') ??
      this.meetings().find((m) => m.status === 'upcoming') ??
      null,
  );
  readonly filters: { id: MeetingFilter; label: string }[] = [
    { id: 'all', label: 'Toutes' },
    { id: 'live', label: 'En direct' },
    { id: 'upcoming', label: 'À venir' },
    { id: 'ended', label: 'Terminées' },
  ];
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
      .sort((a, b) => Number(favorites.includes(b.id)) - Number(favorites.includes(a.id)));
  });

  @HostListener('document:keydown', ['$event'])
  onKey(event: KeyboardEvent): void {
    if (this.activeMeeting() || event.key !== '/') return;
    const target = event.target as HTMLElement | null;
    if (target && (target.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName))) return;
    event.preventDefault();
    document.getElementById('meetings-search')?.focus();
  }

  private toastTimer?: ReturnType<typeof setTimeout>;
  private copyTimer?: ReturnType<typeof setTimeout>;

  ngOnDestroy(): void {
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
    if (meeting.status !== 'live') return;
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

  end(m: Meeting): void {
    this.service.end(m.id);
    this.pendingEnd.set(null);
    this.notify('Réunion terminée.');
  }

  endFromRoom(m: Meeting): void {
    this.activeMeeting.set(null);
    this.end(m);
  }

  async copyAccess(m: Meeting): Promise<void> {
    const text = `${m.title}\nIdentifiant : ${m.meetingId ?? '—'}${m.password ? `\nMot de passe : ${m.password}` : ''}`;
    try {
      await navigator.clipboard.writeText(text);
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