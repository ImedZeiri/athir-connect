import {
  Component,
  computed,
  ElementRef,
  inject,
  signal,
  ViewChild,
} from '@angular/core';
import { AuthService } from '../../core/services/auth.service';
import { MeetingModalService } from '../../core/services/meeting-modal.service';
import {
  MeetingsService,
  Meeting,
  RecurrenceCycle,
} from '../../core/services/meetings.service';

type MeetingFilter = 'all' | 'live' | 'upcoming' | 'ended';

interface DemoParticipant {
  id: string;
  name: string;
  role: string;
  initials: string;
  isLocal: boolean;
  cameraOn: boolean;
  micOn: boolean;
}

const DEMO_PARTICIPANTS: DemoParticipant[] = [
  {
    id: 'local',
    name: 'Vous',
    role: 'Participant',
    initials: 'VO',
    isLocal: true,
    cameraOn: true,
    micOn: true,
  },
  {
    id: 'sonia',
    name: 'Sonia Mansouri',
    role: 'Enseignante',
    initials: 'SM',
    isLocal: false,
    cameraOn: true,
    micOn: true,
  },
  {
    id: 'yassine',
    name: 'Yassine Hamdi',
    role: 'Participant',
    initials: 'YH',
    isLocal: false,
    cameraOn: false,
    micOn: true,
  },
  {
    id: 'nour',
    name: 'Nour Ben Salah',
    role: 'Participant',
    initials: 'NB',
    isLocal: false,
    cameraOn: true,
    micOn: false,
  },
];

@Component({
  selector: 'app-meetings',
  standalone: true,
  imports: [],
  template: `
    @if (activeMeeting(); as active) {
      <main class="room-page">
        <header class="room-header">
          <button
            type="button"
            class="back-button"
            (click)="leaveRoom()"
            aria-label="Retour aux réunions"
          >
            <span aria-hidden="true">←</span> Réunions
          </button>
          <div class="room-heading">
            <div>
              <h1>{{ active.title }}</h1>
              <p>{{ active.host }} · {{ active.participants }} participants</p>
            </div>
            <span class="preview-pill"><span></span> Aperçu interactif</span>
          </div>
        </header>

        <div class="preview-notice" role="status">
          <span aria-hidden="true">ⓘ</span>
          Interface de démonstration : aucun flux vidéo, micro, partage d’écran
          ou enregistrement serveur n’est connecté.
        </div>

        <div class="room-layout">
          <section class="room-main" aria-label="Salle de réunion">
            @if (whiteboardVisible()) {
              <div class="whiteboard-panel">
                <div class="whiteboard-toolbar">
                  <div>
                    <span class="section-kicker">COLLABORATION</span>
                    <h2>Tableau blanc</h2>
                  </div>
                  <div class="whiteboard-actions">
                    <button
                      type="button"
                      class="tool-button"
                      (click)="clearWhiteboard()"
                    >
                      Effacer
                    </button>
                    <button
                      type="button"
                      class="button-primary compact"
                      (click)="downloadWhiteboard()"
                    >
                      Exporter en PNG
                    </button>
                    <button
                      type="button"
                      class="icon-button"
                      (click)="toggleWhiteboard()"
                      aria-label="Fermer le tableau blanc"
                    >
                      ×
                    </button>
                  </div>
                </div>
                <canvas
                  #whiteboardCanvas
                  class="whiteboard-canvas"
                  aria-label="Zone de dessin du tableau blanc"
                  (pointerdown)="startDrawing($event)"
                  (pointermove)="draw($event)"
                  (pointerup)="stopDrawing()"
                  (pointerleave)="stopDrawing()"
                ></canvas>
                <p class="whiteboard-note" role="status">
                  {{
                    whiteboardNotice() ||
                      'Dessinez avec la souris ou au doigt. Sauvegarde automatique sur cet appareil.'
                  }}
                </p>
              </div>
            } @else {
              <div class="video-stage">
                <div class="stage-topline">
                  <span class="live-indicator"
                    ><span></span> EN DIRECT · APERÇU</span
                  >
                  <span class="stage-duration">Salle de démonstration</span>
                </div>
                <div
                  class="participant-grid"
                  [class.grid-three]="demoParticipants().length === 3"
                  [class.grid-two]="demoParticipants().length <= 2"
                >
                  @for (
                    participant of demoParticipants();
                    track participant.id
                  ) {
                    <article
                      class="participant-tile"
                      [class.camera-off]="!participant.cameraOn"
                      [class.is-local]="participant.isLocal"
                    >
                      <div
                        class="mock-video"
                        [class.mock-video-alt]="
                          participant.id === 'yassine' ||
                          participant.id === 'nour'
                        "
                      >
                        @if (participant.cameraOn) {
                          <span class="mock-avatar">{{
                            participant.initials
                          }}</span>
                          <span class="video-placeholder">Aperçu caméra</span>
                        } @else {
                          <span class="avatar-large">{{
                            participant.initials
                          }}</span>
                          <span class="camera-off-label"
                            >Caméra désactivée</span
                          >
                        }
                      </div>
                      <div class="participant-caption">
                        <span class="participant-name"
                          >{{ participant.name
                          }}{{ participant.isLocal ? ' (vous)' : '' }}</span
                        >
                        <span
                          class="participant-state"
                          [class.muted]="!participant.micOn"
                        >
                          {{
                            participant.micOn ? 'Micro actif' : 'Micro coupé'
                          }}
                        </span>
                      </div>
                      @if (canModerate() && !participant.isLocal) {
                        <details class="participant-menu">
                          <summary
                            [attr.aria-label]="
                              'Actions pour ' + participant.name
                            "
                          >
                            •••
                          </summary>
                          <div class="participant-actions">
                            <button
                              type="button"
                              (click)="toggleParticipantMic(participant.id)"
                            >
                              {{
                                participant.micOn
                                  ? 'Couper le micro'
                                  : 'Réactiver le micro'
                              }}
                            </button>
                            <button
                              type="button"
                              (click)="toggleParticipantCamera(participant.id)"
                            >
                              {{
                                participant.cameraOn
                                  ? 'Couper la caméra'
                                  : 'Réactiver la caméra'
                              }}
                            </button>
                            <button
                              type="button"
                              class="remove-action"
                              (click)="removeParticipant(participant.id)"
                            >
                              Retirer de la salle
                            </button>
                          </div>
                        </details>
                      }
                    </article>
                  }
                </div>
                @if (screenSharing()) {
                  <div class="screen-share-preview">
                    <span aria-hidden="true">▣</span>
                    Le partage d’écran est affiché ici en aperçu.
                  </div>
                }
                <div class="call-controls" aria-label="Commandes de la réunion">
                  <button
                    type="button"
                    class="control-button"
                    [class.control-off]="!cameraOn()"
                    (click)="toggleCamera()"
                  >
                    <span aria-hidden="true">{{ cameraOn() ? '▣' : '▧' }}</span>
                    {{ cameraOn() ? 'Caméra' : 'Caméra coupée' }}
                  </button>
                  <button
                    type="button"
                    class="control-button"
                    [class.control-off]="!micOn()"
                    (click)="toggleMic()"
                  >
                    <span aria-hidden="true">{{ micOn() ? '♫' : '×' }}</span>
                    {{ micOn() ? 'Micro' : 'Micro coupé' }}
                  </button>
                  <button
                    type="button"
                    class="control-button"
                    [class.control-active]="screenSharing()"
                    (click)="toggleScreenSharing()"
                  >
                    <span aria-hidden="true">▣</span>
                    {{
                      screenSharing()
                        ? 'Arrêter le partage'
                        : 'Partager l’écran'
                    }}
                  </button>
                  <button
                    type="button"
                    class="control-button"
                    [class.control-active]="whiteboardVisible()"
                    (click)="toggleWhiteboard()"
                  >
                    <span aria-hidden="true">✎</span> Tableau blanc
                  </button>
                  <button
                    type="button"
                    class="control-button recording-disabled"
                    disabled
                    title="L’enregistrement vidéo n’est pas connecté dans cette maquette"
                  >
                    <span aria-hidden="true">●</span> Enregistrement
                  </button>
                  <button
                    type="button"
                    class="leave-button"
                    (click)="leaveRoom()"
                  >
                    Quitter l’aperçu
                  </button>
                </div>
              </div>
            }
          </section>

          <aside class="room-sidebar">
            <div class="sidebar-heading">
              <div>
                <span class="section-kicker">DANS LA SALLE</span>
                <h2>
                  Participants <span>{{ demoParticipants().length }}</span>
                </h2>
              </div>
              <button
                type="button"
                class="invite-button"
                (click)="copyAccess(active)"
              >
                Copier l’invitation
              </button>
            </div>
            <ul class="participant-list">
              @for (participant of demoParticipants(); track participant.id) {
                <li>
                  <span class="mini-avatar">{{ participant.initials }}</span>
                  <span class="list-person">
                    <strong
                      >{{ participant.name
                      }}{{ participant.isLocal ? ' (vous)' : '' }}</strong
                    >
                    <small>{{ participant.role }}</small>
                  </span>
                  <span
                    class="list-status"
                    [class.muted]="!participant.micOn"
                    [attr.aria-label]="
                      participant.micOn ? 'Micro actif' : 'Micro coupé'
                    "
                  >
                    {{ participant.micOn ? '♫' : '×' }}
                  </span>
                </li>
              }
            </ul>
            <div class="meeting-files">
              <span class="section-kicker">FICHIERS DE LA RÉUNION</span>
              <div class="file-placeholder">
                <span class="file-icon">▤</span>
                <span
                  ><strong>Tableau blanc</strong
                  ><small
                    >Sauvegarde automatique locale, séparée pour chaque
                    réunion.</small
                  ></span
                >
              </div>
              <div class="file-placeholder">
                <span class="file-icon">▶</span>
                <span
                  ><strong>Enregistrement</strong
                  ><small
                    >La sauvegarde serveur n’est pas connectée.</small
                  ></span
                >
              </div>
            </div>
          </aside>
        </div>
      </main>
    } @else {
      <main class="page-wrap">
        <header class="page-header">
          <div class="heading-copy">
            <span class="section-kicker">ATHIR CONNECT · ESPACE SESSIONS</span>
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
            <button
              type="button"
              class="button-primary new-meeting"
              (click)="openCreate($event)"
            >
              <span aria-hidden="true">＋</span> Nouvelle réunion
            </button>
          }
        </header>

        <section class="stats-grid" aria-label="Résumé des réunions">
          <article class="stat-card">
            <span class="stat-icon live-icon">●</span>
            <span class="stat-label">En direct</span>
            <strong>{{ countStatus('live') }}</strong>
            <small>Sessions ouvertes</small>
          </article>
          <article class="stat-card">
            <span class="stat-icon upcoming-icon">◷</span>
            <span class="stat-label">À venir</span>
            <strong>{{ countStatus('upcoming') }}</strong>
            <small>Sessions planifiées</small>
          </article>
          <article class="stat-card">
            <span class="stat-icon ended-icon">✓</span>
            <span class="stat-label">Terminées</span>
            <strong>{{ countStatus('ended') }}</strong>
            <small>Dans votre historique</small>
          </article>
        </section>

        <section class="meetings-section">
          <div class="section-heading">
            <div>
              <span class="section-kicker">VOTRE ACTIVITÉ</span>
              <h2>
                Toutes les réunions
                <span>{{ displayedMeetings().length }}</span>
              </h2>
            </div>
            <label class="search-box">
              <span aria-hidden="true">⌕</span>
              <input
                type="search"
                [value]="searchTerm()"
                (input)="setSearch($event)"
                placeholder="Rechercher une réunion"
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

          <div
            class="filter-row"
            role="group"
            aria-label="Filtrer les réunions"
          >
            @for (filter of filters; track filter.id) {
              <button
                type="button"
                class="filter-chip"
                [class.active]="statusFilter() === filter.id"
                [attr.aria-pressed]="statusFilter() === filter.id"
                (click)="setFilter(filter.id)"
              >
                {{ filter.label }} <span>{{ countStatus(filter.id) }}</span>
              </button>
            }
          </div>

          @if (displayedMeetings().length) {
            <div class="meetings-list">
              @for (m of displayedMeetings(); track m.id) {
                <article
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
                        <span><b aria-hidden="true">▦</b>{{ m.date }}</span>
                        <span><b aria-hidden="true">◷</b>{{ m.time }}</span>
                        <span><b aria-hidden="true">◴</b>{{ m.duration }}</span>
                        <span
                          ><b aria-hidden="true">♙</b
                          >{{ m.participants }} participants</span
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
                          <button
                            type="button"
                            class="button-primary compact"
                            (click)="openRoom(m)"
                          >
                            Rejoindre
                          </button>
                          @if (role() === 'manager') {
                            <button
                              type="button"
                              class="button-secondary compact"
                              (click)="copyAccess(m)"
                            >
                              {{
                                copiedId() === m.id
                                  ? 'Invitation copiée'
                                  : 'Copier l’invitation'
                              }}
                            </button>
                            <button
                              type="button"
                              class="button-danger compact"
                              (click)="end(m)"
                            >
                              Terminer
                            </button>
                          }
                        } @else {
                          <button
                            type="button"
                            class="button-secondary compact"
                            [attr.aria-expanded]="expandedMeetingId() === m.id"
                            (click)="toggleDetails(m.id)"
                          >
                            {{
                              expandedMeetingId() === m.id
                                ? 'Masquer les détails'
                                : 'Détails'
                            }}
                          </button>
                        }
                      </div>
                    </div>
                    @if (expandedMeetingId() === m.id) {
                      <section class="meeting-details">
                        <div>
                          <span class="section-kicker">À PROPOS</span>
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
                          <span class="section-kicker"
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
              <span class="empty-icon" aria-hidden="true">⌕</span>
              <h3>Aucune réunion trouvée</h3>
              <p>Essayez un autre mot-clé ou réinitialisez les filtres.</p>
              <button
                type="button"
                class="button-secondary compact"
                (click)="resetFilters()"
              >
                Réinitialiser les filtres
              </button>
            </div>
          }
        </section>
      </main>
    }
  `,
  styles: [
    `
      :host {
        --ink: #172b2b;
        --muted: #718081;
        --teal: #176b62;
        --teal-dark: #104d48;
        --teal-soft: #e7f4f1;
        --coral: #c35f4e;
        --line: #e4ece9;
        --surface: #ffffff;
        --canvas: #f5f8f7;
        display: block;
        color: var(--ink);
      }
      .page-wrap,
      .room-page {
        width: min(1440px, 100%);
        margin: 0 auto;
        padding: 34px clamp(18px, 4vw, 56px) 48px;
        display: flex;
        flex-direction: column;
        gap: 28px;
      }
      .page-header,
      .room-heading,
      .section-heading,
      .card-main,
      .card-footer,
      .sidebar-heading,
      .whiteboard-toolbar {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 18px;
      }
      .page-header {
        align-items: flex-end;
      }
      .heading-copy h1,
      .room-heading h1 {
        margin: 7px 0 6px;
        font-size: clamp(1.8rem, 3vw, 2.45rem);
        line-height: 1.1;
        letter-spacing: -0.04em;
        color: var(--ink);
      }
      .heading-copy p,
      .room-heading p {
        margin: 0;
        color: var(--muted);
        font-size: 0.94rem;
      }
      .section-kicker {
        color: #718481;
        font-size: 0.65rem;
        font-weight: 800;
        letter-spacing: 0.13em;
      }
      .button-primary,
      .button-secondary,
      .button-danger,
      .back-button,
      .tool-button,
      .icon-button,
      .control-button,
      .leave-button,
      .invite-button {
        display: inline-flex;
        align-items: center;
        justify-content: center;
        gap: 8px;
        border: 0;
        border-radius: 10px;
        font: inherit;
        font-weight: 700;
        text-decoration: none;
        cursor: pointer;
        transition:
          transform 140ms ease,
          background 140ms ease,
          box-shadow 140ms ease;
      }
      .button-primary {
        min-height: 44px;
        padding: 0 18px;
        color: #fff;
        background: var(--teal);
        box-shadow: 0 8px 20px rgb(23 107 98 / 18%);
      }
      .button-primary:hover {
        background: var(--teal-dark);
        transform: translateY(-1px);
      }
      .button-primary.compact,
      .button-secondary.compact,
      .button-danger.compact {
        min-height: 36px;
        padding: 0 13px;
        font-size: 0.75rem;
      }
      .button-secondary {
        min-height: 42px;
        padding: 0 15px;
        color: #314848;
        border: 1px solid var(--line);
        background: #fff;
      }
      .button-secondary:hover,
      .tool-button:hover {
        border-color: #c5d8d3;
        background: #f7fbfa;
      }
      .button-danger {
        min-height: 42px;
        padding: 0 15px;
        color: #a63831;
        background: #fff0ee;
      }
      .button-danger:hover {
        background: #ffe3df;
      }
      button:focus-visible,
      input:focus-visible,
      summary:focus-visible,
      canvas:focus-visible {
        outline: 3px solid rgb(23 107 98 / 32%);
        outline-offset: 2px;
      }
      .stats-grid {
        display: grid;
        grid-template-columns: repeat(3, minmax(0, 1fr));
        gap: 14px;
      }
      .stat-card {
        position: relative;
        display: grid;
        grid-template-columns: auto 1fr auto;
        align-items: center;
        column-gap: 13px;
        row-gap: 2px;
        min-height: 104px;
        padding: 18px 20px;
        border: 1px solid var(--line);
        border-radius: 16px;
        background: var(--surface);
        box-shadow: 0 6px 18px rgb(26 48 46 / 3%);
      }
      .stat-icon {
        grid-row: span 2;
        display: grid;
        width: 40px;
        height: 40px;
        place-items: center;
        border-radius: 12px;
        font-size: 1.1rem;
        font-weight: 800;
      }
      .live-icon {
        color: #c44d45;
        background: #fff0ee;
      }
      .upcoming-icon {
        color: #aa7821;
        background: #fff7e6;
      }
      .ended-icon {
        color: var(--teal);
        background: var(--teal-soft);
      }
      .stat-label {
        color: var(--muted);
        font-size: 0.78rem;
        font-weight: 700;
      }
      .stat-card strong {
        grid-column: 3;
        grid-row: 1 / span 2;
        font-size: 1.7rem;
        font-variant-numeric: tabular-nums;
      }
      .stat-card small {
        color: #8a9898;
        font-size: 0.7rem;
      }
      .meetings-section {
        display: flex;
        flex-direction: column;
        gap: 18px;
      }
      .section-heading {
        align-items: flex-end;
      }
      .section-heading h2,
      .sidebar-heading h2,
      .whiteboard-toolbar h2 {
        display: flex;
        align-items: center;
        gap: 9px;
        margin: 5px 0 0;
        color: var(--ink);
        font-size: 1.15rem;
        letter-spacing: -0.02em;
      }
      .section-heading h2 span,
      .sidebar-heading h2 span {
        display: inline-grid;
        min-width: 23px;
        height: 23px;
        place-items: center;
        padding: 0 6px;
        border-radius: 999px;
        color: var(--teal);
        background: var(--teal-soft);
        font-size: 0.68rem;
      }
      .search-box {
        display: flex;
        align-items: center;
        gap: 8px;
        width: min(340px, 100%);
        height: 42px;
        padding: 0 12px;
        border: 1px solid var(--line);
        border-radius: 10px;
        color: #899797;
        background: #fff;
      }
      .search-box > span {
        font-size: 1.35rem;
        line-height: 1;
      }
      .search-box input {
        width: 100%;
        min-width: 0;
        border: 0;
        outline: 0;
        color: var(--ink);
        background: transparent;
        font: inherit;
        font-size: 0.78rem;
      }
      .search-box input:focus-visible {
        outline: 0;
      }
      .search-box button {
        width: 23px;
        height: 23px;
        border: 0;
        border-radius: 50%;
        color: #667;
        background: #f0f4f3;
        cursor: pointer;
      }
      .filter-row {
        display: flex;
        flex-wrap: wrap;
        gap: 8px;
      }
      .filter-chip {
        display: inline-flex;
        align-items: center;
        gap: 9px;
        min-height: 34px;
        padding: 0 12px;
        border: 1px solid transparent;
        border-radius: 999px;
        color: #637372;
        background: #edf2f1;
        font: inherit;
        font-size: 0.73rem;
        font-weight: 700;
        cursor: pointer;
      }
      .filter-chip span {
        color: inherit;
        opacity: 0.7;
        font-size: 0.67rem;
      }
      .filter-chip.active {
        color: #fff;
        background: var(--teal);
        box-shadow: 0 4px 12px rgb(23 107 98 / 18%);
      }
      .meetings-list {
        display: grid;
        grid-template-columns: repeat(2, minmax(0, 1fr));
        align-items: start;
        gap: 14px;
      }
      .meeting-card {
        position: relative;
        overflow: hidden;
        min-width: 0;
        border: 1px solid var(--line);
        border-radius: 16px;
        background: var(--surface);
        box-shadow: 0 8px 20px rgb(26 48 46 / 4%);
        transition:
          border-color 160ms ease,
          box-shadow 160ms ease,
          transform 160ms ease;
      }
      .meeting-card:hover {
        border-color: #cddfda;
        box-shadow: 0 14px 30px rgb(26 48 46 / 8%);
        transform: translateY(-2px);
      }
      .meeting-card.is-live {
        border-color: #e8c7c2;
      }
      .meeting-card.is-joined {
        outline: 2px solid rgb(23 107 98 / 28%);
      }
      .card-accent {
        position: absolute;
        inset: 0 auto 0 0;
        width: 4px;
        background: #dce6e3;
      }
      .live-accent {
        background: var(--coral);
      }
      .card-content {
        display: flex;
        flex-direction: column;
        gap: 14px;
        padding: 17px 18px 16px 21px;
      }
      .card-topline {
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        gap: 7px;
      }
      .status-badge,
      .recurrence-tag,
      .joined-tag {
        display: inline-flex;
        align-items: center;
        gap: 6px;
        min-height: 23px;
        padding: 0 9px;
        border-radius: 999px;
        font-size: 0.64rem;
        font-weight: 800;
      }
      .status-badge.live {
        color: #a73b34;
        background: #fff0ee;
      }
      .status-badge.upcoming {
        color: #946519;
        background: #fff6e3;
      }
      .status-badge.ended {
        color: #58706b;
        background: #edf3f1;
      }
      .status-dot {
        width: 6px;
        height: 6px;
        border-radius: 50%;
        background: currentColor;
      }
      .status-badge.live .status-dot {
        animation: pulse 1.6s infinite;
      }
      .recurrence-tag {
        color: #44766c;
        background: #eef7f4;
      }
      .joined-tag {
        color: var(--teal);
        background: var(--teal-soft);
      }
      .card-main {
        align-items: flex-start;
      }
      .meeting-info {
        min-width: 0;
      }
      .meeting-info h3 {
        margin: 0 0 5px;
        color: var(--ink);
        font-size: 0.98rem;
        line-height: 1.35;
      }
      .meeting-info p {
        margin: 0;
        color: var(--muted);
        font-size: 0.72rem;
        line-height: 1.5;
      }
      .meeting-info p strong {
        color: #344848;
        font-weight: 700;
      }
      .meeting-info .meeting-description {
        margin-top: 7px;
        color: #738281;
      }
      .meeting-meta {
        display: grid;
        grid-template-columns: repeat(2, max-content);
        gap: 8px 14px;
        flex-shrink: 0;
      }
      .meeting-meta span {
        display: flex;
        align-items: center;
        gap: 6px;
        color: #70807f;
        font-size: 0.66rem;
        white-space: nowrap;
      }
      .meeting-meta b {
        color: var(--teal);
        font-size: 0.8rem;
      }
      .access-line {
        display: flex;
        align-items: center;
        gap: 8px;
        padding-top: 10px;
        border-top: 1px dashed var(--line);
        color: #71817e;
        font-size: 0.67rem;
      }
      .access-line code {
        padding: 3px 7px;
        border-radius: 5px;
        color: var(--teal-dark);
        background: #edf7f4;
        font-size: 0.7rem;
        font-weight: 800;
        user-select: all;
      }
      .card-footer {
        padding-top: 11px;
        border-top: 1px solid #eff3f2;
      }
      .room-state {
        display: inline-flex;
        align-items: center;
        gap: 7px;
        color: #72817f;
        font-size: 0.68rem;
      }
      .pulse-dot {
        width: 7px;
        height: 7px;
        border-radius: 50%;
        background: #c75249;
        box-shadow: 0 0 0 4px #fff0ee;
      }
      .meeting-actions {
        display: flex;
        flex-wrap: wrap;
        justify-content: flex-end;
        gap: 6px;
      }
      .empty-state {
        display: grid;
        justify-items: center;
        gap: 9px;
        padding: 48px 20px;
        border: 1px dashed #cad8d4;
        border-radius: 16px;
        background: #fbfdfc;
        text-align: center;
      }
      .empty-icon {
        display: grid;
        width: 48px;
        height: 48px;
        place-items: center;
        border-radius: 15px;
        color: var(--teal);
        background: var(--teal-soft);
        font-size: 1.8rem;
      }
      .empty-state h3 {
        margin: 3px 0 0;
        font-size: 1rem;
      }
      .empty-state p {
        margin: 0 0 6px;
        color: var(--muted);
        font-size: 0.78rem;
      }
      .meeting-details {
        display: grid;
        grid-template-columns: 1fr 1fr;
        gap: 20px;
        padding: 15px 0 2px;
        border-top: 1px solid var(--line);
      }
      .meeting-details p {
        margin: 7px 0 0;
        color: #687977;
        font-size: 0.72rem;
        line-height: 1.6;
      }
      .meeting-details small {
        display: block;
        margin-top: 8px;
        color: #71817f;
      }
      .details-files {
        padding-inline-start: 18px;
        border-inline-start: 1px solid var(--line);
      }
      @keyframes pulse {
        50% {
          opacity: 0.45;
        }
      }

      .room-page {
        min-height: 100vh;
        gap: 18px;
        background: #f4f7f6;
      }
      .room-header {
        display: flex;
        flex-direction: column;
        gap: 14px;
      }
      .back-button {
        align-self: flex-start;
        padding: 0;
        color: #687a78;
        background: transparent;
        font-size: 0.76rem;
      }
      .back-button:hover {
        color: var(--teal);
      }
      .back-button span {
        font-size: 1.2rem;
      }
      .room-heading h1 {
        margin-top: 0;
        font-size: 1.6rem;
      }
      .room-heading p {
        font-size: 0.75rem;
      }
      .preview-pill {
        display: inline-flex;
        align-items: center;
        gap: 7px;
        padding: 7px 10px;
        border: 1px solid #ead9b1;
        border-radius: 999px;
        color: #876321;
        background: #fff8e9;
        font-size: 0.66rem;
        font-weight: 800;
        white-space: nowrap;
      }
      .preview-pill span {
        width: 6px;
        height: 6px;
        border-radius: 50%;
        background: #d49b2a;
      }
      .preview-notice {
        display: flex;
        align-items: flex-start;
        gap: 9px;
        padding: 11px 14px;
        border: 1px solid #e9d9b5;
        border-radius: 11px;
        color: #745c2d;
        background: #fffaf0;
        font-size: 0.72rem;
        line-height: 1.5;
      }
      .room-layout {
        display: grid;
        grid-template-columns: minmax(0, 1fr) 290px;
        align-items: start;
        gap: 16px;
      }
      .room-main,
      .room-sidebar,
      .whiteboard-panel {
        min-width: 0;
        border: 1px solid #e1e9e6;
        border-radius: 15px;
        background: #fff;
        box-shadow: 0 10px 28px rgb(24 51 48 / 5%);
      }
      .video-stage {
        display: flex;
        flex-direction: column;
        gap: 14px;
        padding: 15px;
      }
      .stage-topline {
        display: flex;
        align-items: center;
        justify-content: space-between;
      }
      .live-indicator {
        display: inline-flex;
        align-items: center;
        gap: 7px;
        color: #af453f;
        font-size: 0.61rem;
        font-weight: 900;
        letter-spacing: 0.08em;
      }
      .live-indicator span {
        width: 7px;
        height: 7px;
        border-radius: 50%;
        background: #c85048;
      }
      .stage-duration {
        color: #879491;
        font-size: 0.67rem;
      }
      .participant-grid {
        display: grid;
        grid-template-columns: repeat(2, minmax(0, 1fr));
        gap: 10px;
      }
      .participant-grid.grid-three {
        grid-template-columns: repeat(3, minmax(0, 1fr));
      }
      .participant-grid.grid-two {
        grid-template-columns: repeat(2, minmax(0, 1fr));
      }
      .participant-tile {
        position: relative;
        overflow: hidden;
        min-height: 200px;
        border-radius: 11px;
        background: #182b2c;
      }
      .mock-video {
        position: absolute;
        inset: 0;
        display: flex;
        flex-direction: column;
        align-items: center;
        justify-content: center;
        gap: 10px;
        color: #e1eeee;
        background: radial-gradient(circle at 50% 40%, #49696a, #1b3335 70%);
      }
      .mock-video-alt {
        background: radial-gradient(circle at 50% 40%, #66505c, #302a3a 70%);
      }
      .mock-avatar,
      .avatar-large {
        display: grid;
        width: 70px;
        height: 70px;
        place-items: center;
        border: 1px solid rgb(255 255 255 / 40%);
        border-radius: 50%;
        color: #fff;
        background: rgb(255 255 255 / 13%);
        font-size: 1.15rem;
        font-weight: 800;
      }
      .video-placeholder,
      .camera-off-label {
        color: rgb(255 255 255 / 70%);
        font-size: 0.63rem;
      }
      .camera-off .mock-video {
        background: #293a3a;
      }
      .participant-caption {
        position: absolute;
        inset: auto 8px 8px;
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 6px;
        padding: 7px 9px;
        border: 1px solid rgb(255 255 255 / 8%);
        border-radius: 8px;
        color: #fff;
        background: rgb(12 23 23 / 70%);
        backdrop-filter: blur(8px);
      }
      .participant-name {
        overflow: hidden;
        font-size: 0.65rem;
        font-weight: 700;
        text-overflow: ellipsis;
        white-space: nowrap;
      }
      .participant-state {
        color: #b5e3d1;
        font-size: 0.57rem;
        white-space: nowrap;
      }
      .participant-state.muted {
        color: #f4b5ab;
      }
      .participant-menu {
        position: absolute;
        inset-block-start: 8px;
        inset-inline-end: 8px;
        z-index: 2;
      }
      .participant-menu summary {
        display: grid;
        width: 29px;
        height: 29px;
        place-items: center;
        border: 1px solid rgb(255 255 255 / 20%);
        border-radius: 8px;
        color: #fff;
        background: rgb(14 28 29 / 66%);
        cursor: pointer;
        font-size: 0.7rem;
        list-style: none;
      }
      .participant-menu summary::-webkit-details-marker {
        display: none;
      }
      .participant-actions {
        position: absolute;
        inset-block-start: 35px;
        inset-inline-end: 0;
        display: grid;
        width: 170px;
        padding: 5px;
        border: 1px solid var(--line);
        border-radius: 9px;
        background: #fff;
        box-shadow: 0 12px 30px rgb(0 0 0 / 15%);
      }
      .participant-actions button {
        padding: 9px 8px;
        border: 0;
        border-radius: 6px;
        color: #405452;
        background: transparent;
        text-align: start;
        font: inherit;
        font-size: 0.65rem;
        cursor: pointer;
      }
      .participant-actions button:hover {
        background: #f1f6f4;
      }
      .participant-actions .remove-action {
        color: #ae4038;
      }
      .screen-share-preview {
        display: flex;
        align-items: center;
        gap: 9px;
        padding: 12px;
        border: 1px dashed #bdd5cf;
        border-radius: 9px;
        color: #55706a;
        background: #f6fbf9;
        font-size: 0.7rem;
      }
      .call-controls {
        display: flex;
        flex-wrap: wrap;
        justify-content: center;
        gap: 7px;
        padding-top: 11px;
        border-top: 1px solid #edf1f0;
      }
      .control-button {
        min-height: 40px;
        padding: 0 11px;
        color: #455755;
        border: 1px solid #e1e9e6;
        background: #fff;
        font-size: 0.63rem;
      }
      .control-button:hover {
        background: #f4f8f7;
      }
      .control-button.control-off {
        color: #a8413a;
        border-color: #f0d1cc;
        background: #fff2f0;
      }
      .control-button.control-active {
        color: var(--teal);
        border-color: #b7d8d0;
        background: #ecf8f4;
      }
      .control-button.recording-disabled {
        color: #99a3a1;
        background: #f3f5f4;
        cursor: not-allowed;
      }
      .leave-button {
        min-height: 40px;
        padding: 0 13px;
        color: #fff;
        background: #b84840;
        font-size: 0.63rem;
      }
      .leave-button:hover {
        background: #963d37;
      }
      .room-sidebar {
        padding: 15px;
      }
      .sidebar-heading {
        align-items: flex-start;
      }
      .sidebar-heading h2 {
        font-size: 0.96rem;
      }
      .invite-button {
        margin-top: 3px;
        padding: 7px 8px;
        color: var(--teal);
        background: #eff8f5;
        font-size: 0.6rem;
        white-space: nowrap;
      }
      .participant-list {
        display: grid;
        gap: 3px;
        margin: 14px 0 0;
        padding: 0;
        list-style: none;
      }
      .participant-list li {
        display: flex;
        align-items: center;
        gap: 9px;
        min-width: 0;
        padding: 9px 0;
        border-bottom: 1px solid #eff3f2;
      }
      .mini-avatar {
        display: grid;
        width: 32px;
        height: 32px;
        flex: 0 0 auto;
        place-items: center;
        border-radius: 50%;
        color: var(--teal-dark);
        background: #e6f2ef;
        font-size: 0.58rem;
        font-weight: 800;
      }
      .list-person {
        display: grid;
        gap: 2px;
        min-width: 0;
        flex: 1;
      }
      .list-person strong {
        overflow: hidden;
        color: #314443;
        font-size: 0.65rem;
        text-overflow: ellipsis;
        white-space: nowrap;
      }
      .list-person small {
        color: #8a9694;
        font-size: 0.58rem;
      }
      .list-status {
        color: var(--teal);
        font-size: 0.7rem;
      }
      .list-status.muted {
        color: #bf5d52;
      }
      .meeting-files {
        display: grid;
        gap: 9px;
        margin-top: 20px;
        padding-top: 15px;
        border-top: 1px solid var(--line);
      }
      .file-placeholder {
        display: flex;
        align-items: flex-start;
        gap: 9px;
        padding: 10px;
        border: 1px solid #edf1f0;
        border-radius: 9px;
        background: #fbfcfc;
      }
      .file-icon {
        display: grid;
        width: 29px;
        height: 29px;
        flex: 0 0 auto;
        place-items: center;
        border-radius: 8px;
        color: var(--teal);
        background: var(--teal-soft);
      }
      .file-placeholder span:last-child {
        display: grid;
        gap: 3px;
      }
      .file-placeholder strong {
        color: #405350;
        font-size: 0.63rem;
      }
      .file-placeholder small {
        color: #86928f;
        font-size: 0.58rem;
        line-height: 1.4;
      }
      .whiteboard-panel {
        padding: 15px;
      }
      .whiteboard-toolbar {
        margin-bottom: 12px;
      }
      .whiteboard-toolbar h2 {
        font-size: 0.95rem;
      }
      .whiteboard-actions {
        display: flex;
        align-items: center;
        gap: 7px;
      }
      .tool-button {
        min-height: 34px;
        padding: 0 10px;
        color: #506361;
        border: 1px solid var(--line);
        background: #fff;
        font-size: 0.66rem;
      }
      .icon-button {
        width: 34px;
        height: 34px;
        color: #657371;
        border: 1px solid var(--line);
        background: #fff;
        font-size: 1.2rem;
      }
      .whiteboard-canvas {
        display: block;
        width: 100%;
        height: min(58vh, 460px);
        touch-action: none;
        border: 1px solid #e7ecea;
        border-radius: 10px;
        background-color: #fff;
        background-image: radial-gradient(#dfe8e5 0.7px, transparent 0.7px);
        background-size: 18px 18px;
        cursor: crosshair;
      }
      .whiteboard-note {
        margin: 9px 0 0;
        color: #7b8986;
        font-size: 0.65rem;
      }
      @media (max-width: 1040px) {
        .meetings-list {
          grid-template-columns: 1fr;
        }
        .room-layout {
          grid-template-columns: minmax(0, 1fr) 260px;
        }
        .meeting-meta {
          grid-template-columns: repeat(2, max-content);
        }
      }
      @media (max-width: 760px) {
        .page-wrap,
        .room-page {
          padding: 22px 16px 32px;
          gap: 21px;
        }
        .page-header {
          align-items: flex-start;
          flex-direction: column;
        }
        .new-meeting {
          align-self: stretch;
        }
        .stats-grid {
          gap: 8px;
        }
        .stat-card {
          grid-template-columns: 1fr auto;
          min-height: 92px;
          padding: 13px;
        }
        .stat-icon {
          grid-row: 1;
          width: 32px;
          height: 32px;
        }
        .stat-label {
          grid-column: 1;
          grid-row: 2;
        }
        .stat-card strong {
          grid-column: 2;
          grid-row: 1 / span 2;
          font-size: 1.45rem;
        }
        .stat-card small {
          display: none;
        }
        .section-heading {
          align-items: stretch;
          flex-direction: column;
        }
        .search-box {
          width: 100%;
        }
        .card-main {
          align-items: flex-start;
          flex-direction: column;
        }
        .meeting-meta {
          grid-template-columns: repeat(2, minmax(0, 1fr));
          width: 100%;
        }
        .card-footer {
          align-items: flex-start;
          flex-direction: column;
        }
        .meeting-actions {
          justify-content: flex-start;
        }
        .meeting-details {
          grid-template-columns: 1fr;
        }
        .details-files {
          padding: 12px 0 0;
          border-inline-start: 0;
          border-top: 1px solid var(--line);
        }
        .room-layout {
          grid-template-columns: 1fr;
        }
        .room-heading {
          align-items: flex-start;
          flex-direction: column;
        }
        .participant-grid,
        .participant-grid.grid-three,
        .participant-grid.grid-two {
          grid-template-columns: repeat(2, minmax(0, 1fr));
        }
        .participant-tile {
          min-height: 165px;
        }
        .room-sidebar {
          order: 2;
        }
        .whiteboard-toolbar {
          align-items: flex-start;
          flex-direction: column;
        }
        .whiteboard-actions {
          width: 100%;
        }
      }
      @media (max-width: 440px) {
        .stats-grid {
          grid-template-columns: 1fr;
        }
        .stat-card {
          min-height: 68px;
        }
        .stat-icon {
          grid-row: 1 / span 2;
        }
        .stat-label {
          grid-column: 2;
          grid-row: 1;
        }
        .stat-card strong {
          grid-column: 3;
          grid-row: 1 / span 2;
        }
        .participant-grid,
        .participant-grid.grid-three,
        .participant-grid.grid-two {
          grid-template-columns: 1fr;
        }
        .participant-tile {
          min-height: 210px;
        }
        .whiteboard-actions {
          flex-wrap: wrap;
        }
        .call-controls {
          justify-content: stretch;
        }
        .control-button,
        .leave-button {
          flex: 1 1 42%;
        }
      }
    `,
  ],
})
export class MeetingsComponent {
  @ViewChild('whiteboardCanvas')
  private whiteboardCanvas?: ElementRef<HTMLCanvasElement>;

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
  readonly demoParticipants = signal<DemoParticipant[]>([]);
  readonly cameraOn = signal(true);
  readonly micOn = signal(true);
  readonly screenSharing = signal(false);
  readonly whiteboardVisible = signal(false);
  readonly whiteboardNotice = signal('');
  readonly canModerate = computed(
    () => this.role() === 'teacher' || this.role() === 'manager',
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
    return this.meetings().filter((meeting) => {
      const matchesStatus = filter === 'all' || meeting.status === filter;
      const matchesQuery =
        !query ||
        [
          meeting.title,
          meeting.host,
          meeting.description ?? '',
          meeting.meetingId ?? '',
        ]
          .join(' ')
          .toLocaleLowerCase()
          .includes(query);
      return matchesStatus && matchesQuery;
    });
  });

  private drawing = false;
  private whiteboardSaveTimer: ReturnType<typeof setTimeout> | null = null;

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
  }

  statusLabel(status: Meeting['status']): string {
    return status === 'live'
      ? 'En direct'
      : status === 'upcoming'
        ? 'À venir'
        : 'Terminée';
  }

  openRoom(meeting: Meeting): void {
    if (meeting.status !== 'live') return;
    this.activeMeeting.set(meeting);
    this.demoParticipants.set(
      DEMO_PARTICIPANTS.map((participant, index) => ({
        ...participant,
        name: participant.isLocal
          ? this.auth.currentUser()?.name || 'Vous'
          : participant.name,
        role:
          index === 1
            ? 'Enseignante'
            : participant.isLocal
              ? 'Vous'
              : 'Participant',
      })),
    );
    this.cameraOn.set(true);
    this.micOn.set(true);
    this.screenSharing.set(false);
    this.whiteboardVisible.set(false);
    this.whiteboardNotice.set('');
  }

  leaveRoom(): void {
    this.saveWhiteboardNow();
    this.activeMeeting.set(null);
    this.whiteboardVisible.set(false);
    this.screenSharing.set(false);
    this.drawing = false;
  }

  toggleCamera(): void {
    this.cameraOn.update((value) => !value);
  }

  toggleMic(): void {
    this.micOn.update((value) => !value);
  }

  toggleScreenSharing(): void {
    this.screenSharing.update((value) => !value);
  }

  toggleDetails(meetingId: string): void {
    this.expandedMeetingId.update((current) =>
      current === meetingId ? null : meetingId,
    );
  }

  toggleWhiteboard(): void {
    const opening = !this.whiteboardVisible();
    if (!opening) this.saveWhiteboardNow();
    this.whiteboardVisible.set(opening);
    this.whiteboardNotice.set('');
    if (opening) setTimeout(() => this.prepareCanvas());
  }

  startDrawing(event: PointerEvent): void {
    const canvas = event.currentTarget as HTMLCanvasElement;
    const point = this.canvasPoint(event, canvas);
    const context = canvas.getContext('2d');
    if (!context) return;
    this.drawing = true;
    canvas.setPointerCapture(event.pointerId);
    context.beginPath();
    context.moveTo(point.x, point.y);
  }

  draw(event: PointerEvent): void {
    if (!this.drawing) return;
    const canvas = event.currentTarget as HTMLCanvasElement;
    const point = this.canvasPoint(event, canvas);
    const context = canvas.getContext('2d');
    if (!context) return;
    context.strokeStyle = '#176b62';
    context.lineWidth = 3;
    context.lineCap = 'round';
    context.lineJoin = 'round';
    context.lineTo(point.x, point.y);
    context.stroke();
    this.queueWhiteboardSave();
  }

  stopDrawing(): void {
    if (!this.drawing) return;
    this.drawing = false;
    this.saveWhiteboardNow();
  }

  clearWhiteboard(): void {
    const canvas = this.whiteboardCanvas?.nativeElement;
    const context = canvas?.getContext('2d');
    if (!canvas || !context) return;
    const ratio = window.devicePixelRatio || 1;
    context.clearRect(0, 0, canvas.width / ratio, canvas.height / ratio);
    context.fillStyle = '#fff';
    context.fillRect(0, 0, canvas.width / ratio, canvas.height / ratio);
    const meetingId = this.activeMeeting()?.id;
    const cleared = meetingId ? this.service.clearWhiteboard(meetingId) : false;
    this.whiteboardNotice.set(
      cleared
        ? 'Tableau effacé et sauvegarde locale mise à jour.'
        : 'Le tableau est effacé, mais sa sauvegarde locale a échoué.',
    );
  }

  downloadWhiteboard(): void {
    const canvas = this.whiteboardCanvas?.nativeElement;
    if (!canvas) return;
    const title = (this.activeMeeting()?.title || 'reunion').replace(
      /[^a-z0-9_-]+/gi,
      '-',
    );
    const link = document.createElement('a');
    link.download = `${title}-tableau-blanc.png`;
    link.href = canvas.toDataURL('image/png');
    link.click();
    this.whiteboardNotice.set(
      'Image PNG téléchargée. Le tableau reste sauvegardé automatiquement sur cet appareil.',
    );
  }

  toggleParticipantMic(id: string): void {
    this.demoParticipants.update((participants) =>
      participants.map((participant) =>
        participant.id === id
          ? { ...participant, micOn: !participant.micOn }
          : participant,
      ),
    );
  }

  toggleParticipantCamera(id: string): void {
    this.demoParticipants.update((participants) =>
      participants.map((participant) =>
        participant.id === id
          ? { ...participant, cameraOn: !participant.cameraOn }
          : participant,
      ),
    );
  }

  removeParticipant(id: string): void {
    this.demoParticipants.update((participants) =>
      participants.filter((participant) => participant.id !== id),
    );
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
  }

  async copyAccess(m: Meeting): Promise<void> {
    const text = `${m.title}\nIdentifiant : ${m.meetingId ?? '—'}${m.password ? `\nMot de passe : ${m.password}` : ''}`;
    try {
      await navigator.clipboard.writeText(text);
      this.copiedId.set(m.id);
      setTimeout(() => this.copiedId.set(null), 1800);
    } catch {
      this.copiedId.set(null);
    }
  }

  private prepareCanvas(): void {
    const canvas = this.whiteboardCanvas?.nativeElement;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    const ratio = window.devicePixelRatio || 1;
    canvas.width = Math.floor(rect.width * ratio);
    canvas.height = Math.floor(rect.height * ratio);
    const context = canvas.getContext('2d');
    if (!context) return;
    context.scale(ratio, ratio);
    context.fillStyle = '#fff';
    context.fillRect(0, 0, rect.width, rect.height);
    context.strokeStyle = '#176b62';
    context.lineWidth = 3;
    context.lineCap = 'round';
    context.lineJoin = 'round';
    const meetingId = this.activeMeeting()?.id;
    const savedImage = meetingId
      ? this.service.loadWhiteboard(meetingId)
      : null;
    if (savedImage) {
      const image = new Image();
      image.onload = () =>
        context.drawImage(image, 0, 0, rect.width, rect.height);
      image.onerror = () =>
        this.whiteboardNotice.set(
          'La sauvegarde locale existe mais n’a pas pu être restaurée.',
        );
      image.src = savedImage;
      this.whiteboardNotice.set(
        'Dernière version restaurée. Les prochaines modifications seront sauvegardées automatiquement.',
      );
    } else {
      this.whiteboardNotice.set(
        'Sauvegarde automatique activée sur cet appareil.',
      );
    }
  }

  private queueWhiteboardSave(): void {
    if (this.whiteboardSaveTimer) clearTimeout(this.whiteboardSaveTimer);
    this.whiteboardSaveTimer = setTimeout(() => this.saveWhiteboardNow(), 350);
  }

  private saveWhiteboardNow(): void {
    if (this.whiteboardSaveTimer) {
      clearTimeout(this.whiteboardSaveTimer);
      this.whiteboardSaveTimer = null;
    }
    const canvas = this.whiteboardCanvas?.nativeElement;
    const meetingId = this.activeMeeting()?.id;
    if (!canvas || !meetingId || !this.whiteboardVisible()) return;
    try {
      const saved = this.service.saveWhiteboard(
        meetingId,
        canvas.toDataURL('image/png'),
      );
      this.whiteboardNotice.set(
        saved
          ? 'Modifications sauvegardées automatiquement sur cet appareil.'
          : 'Sauvegarde impossible : vérifiez l’espace de stockage du navigateur.',
      );
    } catch {
      this.whiteboardNotice.set('Sauvegarde impossible dans ce navigateur.');
    }
  }

  private canvasPoint(
    event: PointerEvent,
    canvas: HTMLCanvasElement,
  ): { x: number; y: number } {
    const rect = canvas.getBoundingClientRect();
    return { x: event.clientX - rect.left, y: event.clientY - rect.top };
  }
}
