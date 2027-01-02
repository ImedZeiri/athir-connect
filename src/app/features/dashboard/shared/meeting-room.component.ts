import {
  Component,
  computed,
  effect,
  ElementRef,
  EventEmitter,
  HostListener,
  inject,
  Input,
  OnDestroy,
  OnInit,
  Output,
  signal,
  untracked,
} from '@angular/core';
import { NgTemplateOutlet } from '@angular/common';
import { AuthService } from '../../../core/services/auth.service';
import { Meeting } from '../../../core/services/meetings.service';
import {
  downloadFile,
  IconName,
  inviteLinkOf,
  inviteTextOf,
  isTypingTarget,
  MEETING_THEME,
  MeetIconComponent,
  readStorage,
  safeFileName,
  writeStorage,
} from './meetings-shared';
import { MeetingAttachmentsService } from '../../../core/services/meeting-attachments.service';
import { MeetingAttachmentsComponent } from './meeting-attachments.component';
import { WhiteboardComponent } from './whiteboard.component';
import {
  canModerateTarget,
  ModerationAction,
  ModerationCommand,
} from './meeting-permissions';
import {
  RoomSyncService,
  RemoteParticipant,
} from '../../../core/services/room-sync.service';
import { RecordingsService } from '../../../core/services/recordings.service';

interface Participant {
  id: string;
  name: string;
  role: string;
  initials: string;
  isLocal: boolean;
  cameraOn: boolean;
  micOn: boolean;
  handUp: boolean;
}

interface RoomMessage {
  id: number;
  text: string;
  time: string;
}

type Panel = 'people' | 'chat' | 'notes' | 'files';
type Device = 'camera' | 'mic' | 'screen';

const DEMO_GUESTS: never[] = [];

@Component({
  selector: 'app-meeting-room',
  standalone: true,
  imports: [
    NgTemplateOutlet,
    MeetIconComponent,
    WhiteboardComponent,
    MeetingAttachmentsComponent,
  ],
  template: `
    <main class="room" aria-label="Espace de réunion">
      <header class="room-header">
        <div class="title">
          <button
            type="button"
            class="head-btn"
            (click)="requestLeave()"
            aria-label="Retour aux réunions"
            title="Retour"
          >
            <app-meet-icon name="back" />
          </button>
          <div class="title-text">
            <h1>{{ meeting.title }}</h1>
            <p>
              <span class="online-dot"></span>{{ meeting.host }} ·
              {{
                joined()
                  ? participants().length + ' dans la salle'
                  : 'Préparation'
              }}
            </p>
          </div>
        </div>
        <div class="head-actions">
          @if (recording()) {
            <span class="rec-pill" role="status"
              ><span></span> Enregistrement {{ clock(recordSeconds()) }}</span
            >
          } @else {
            @if (uploadPercent() !== null) {
              <span class="rec-pill" role="status">Envoi {{ uploadPercent() }} %</span>
            }
            @if (remoteRec(); as rec) {
              <span
                class="rec-pill"
                role="status"
                [title]="'Enregistrement démarré à ' + rec.since"
                ><span></span> REC {{ clock(remoteRecSeconds()) }} · depuis
                {{ rec.since }}</span
              >
            }
          }
          @if (joined()) {
            <span class="timer" title="Temps passé dans la salle"
              ><app-meet-icon name="clock" />{{ clock(seconds()) }}</span
            >
          }
          <button
            type="button"
            class="head-btn"
            (click)="showInvite.set(true)"
            aria-haspopup="dialog"
            title="Inviter des participants"
          >
            <app-meet-icon name="copy" /><span class="label">Inviter</span>
          </button>
          <button
            type="button"
            class="head-btn"
            (click)="toggleFullscreen()"
            [attr.aria-pressed]="fullscreen()"
            [title]="
              fullscreen() ? 'Quitter le plein écran (F)' : 'Plein écran (F)'
            "
          >
            <app-meet-icon [name]="fullscreen() ? 'fullExit' : 'full'" /><span
              class="label"
              >{{ fullscreen() ? 'Réduire' : 'Plein écran' }}</span
            >
          </button>
          <button
            type="button"
            class="head-btn"
            (click)="openSettings()"
            aria-label="Réglages audio et vidéo"
            title="Réglages"
          >
            <app-meet-icon name="settings" />
          </button>
          <button
            type="button"
            class="head-btn help"
            (click)="showHelp.set(true)"
            aria-label="Raccourcis clavier"
            title="Raccourcis"
          >
            <app-meet-icon name="help" />
          </button>
        </div>
      </header>

      @if (deviceError()) {
        <p class="error" role="alert">
          <span>{{ deviceError() }}</span>
          <button
            type="button"
            (click)="deviceError.set('')"
            aria-label="Fermer le message"
          >
            <app-meet-icon name="close" />
          </button>
        </p>
      }

      @if (joined() && roomError()) {
        <p class="error" role="status">
          <span>{{ roomError() }}</span>
        </p>
      }

      @if (!joined()) {
        <section class="lobby" aria-label="Préparation avant d’entrer">
          <div class="lobby-inner">
            <div class="preview">
              @if (cameraStream()) {
                <video
                  [class.mirror]="mirror()"
                  autoplay
                  playsinline
                  [muted]="true"
                  [srcObject]="cameraStream()"
                ></video>
              } @else {
                <span class="avatar big">{{ myInitials }}</span>
                <small>Caméra désactivée</small>
              }
              <div class="preview-controls">
                <button
                  type="button"
                  class="round"
                  [class.off]="!micStream()"
                  (click)="toggleMic()"
                  [attr.aria-pressed]="!!micStream()"
                  [attr.aria-label]="
                    micStream() ? 'Couper le micro' : 'Activer le micro'
                  "
                  title="Micro (M)"
                >
                  <app-meet-icon [name]="micStream() ? 'mic' : 'micOff'" />
                </button>
                <button
                  type="button"
                  class="round"
                  [class.off]="!cameraStream()"
                  (click)="toggleCamera()"
                  [attr.aria-pressed]="!!cameraStream()"
                  [attr.aria-label]="
                    cameraStream() ? 'Couper la caméra' : 'Activer la caméra'
                  "
                  title="Caméra (V)"
                >
                  <app-meet-icon
                    [name]="cameraStream() ? 'camera' : 'cameraOff'"
                  />
                </button>
              </div>
            </div>
            <div class="lobby-card">
              <span class="kicker">Votre espace de réunion</span>
              <h2>Installez-vous, puis rejoignez la réunion.</h2>
              <p>
                Vérifiez votre caméra et votre micro. Vous pouvez aussi
                rejoindre sans les activer.
              </p>
              <span class="meter-label">{{
                micStream() ? 'Parlez pour tester le micro' : 'Micro désactivé'
              }}</span>
              <div
                class="meter"
                role="meter"
                aria-label="Niveau du micro"
                aria-valuemin="0"
                aria-valuemax="100"
                [attr.aria-valuenow]="micLevel()"
              >
                <span [style.width.%]="micLevel()"></span>
              </div>
              <ng-container *ngTemplateOutlet="deviceFields" />
              <label class="check">
                <input
                  type="checkbox"
                  [checked]="startFullscreen()"
                  (change)="startFullscreen.set(!startFullscreen())"
                />
                Ouvrir la réunion en plein écran
              </label>
              <p class="lobby-tip">
                Vos réglages restent accessibles pendant la réunion.
              </p>
              <button
                type="button"
                class="btn btn-primary join"
                (click)="join()"
              >
                Rejoindre la réunion
              </button>
            </div>
          </div>
        </section>
      } @else {
        <div
          class="meeting-context"
          [hidden]="presenting()"
          aria-label="Votre état dans la réunion"
        >
          <div class="context-status">
            <span class="state-pill" [class.is-muted]="!micStream()"
              ><app-meet-icon [name]="micStream() ? 'mic' : 'micOff'" />{{
                micStream() ? 'Micro actif' : 'Micro coupé'
              }}</span
            >
            <span class="state-pill" [class.is-muted]="!cameraStream()"
              ><app-meet-icon
                [name]="cameraStream() ? 'camera' : 'cameraOff'"
              />{{ cameraStream() ? 'Caméra active' : 'Caméra coupée' }}</span
            >
            @if (handUp()) {
              <span class="state-pill raised"
                ><app-meet-icon name="hand" />Votre main est levée</span
              >
            }
          </div>
          <span class="context-hint">{{
            presenting()
              ? 'Présentation en cours'
              : 'Double-cliquez sur un participant pour le mettre en avant'
          }}</span>
        </div>
        <div class="layout">
          @for (g of guests(); track g.socketId) {
            @if (remoteStreams().get(g.socketId); as s) {
              <audio autoplay [srcObject]="s"></audio>
            }
          }
          <section class="main" aria-label="Salle de réunion">
            @if (whiteboardOpen()) {
              <app-whiteboard
                [meetingId]="meeting.id"
                [meetingTitle]="meeting.title"
                (closed)="whiteboardOpen.set(false)"
                (shared)="shareBoard($event)"
              />
            } @else if (sharedBoard() && !presenting()) {
              <div class="stage">
                <img
                  [src]="sharedBoard()!"
                  alt="Tableau blanc partagé"
                  style="width:100%;height:100%;min-height:0;object-fit:contain"
                />
              </div>
            } @else {
              <div
                class="stage"
                [class.presenting]="presenting()"
                [class.no-strip]="presenting() && !showStrip()"
              >
                @if (screenStream()) {
                  <div class="share">
                    <video
                      autoplay
                      playsinline
                      [muted]="true"
                      [srcObject]="screenStream()"
                    ></video>
                    <span>Votre écran partagé</span>
                    <button
                      type="button"
                      class="btn btn-danger"
                      (click)="toggleScreen()"
                    >
                      Arrêter le partage
                    </button>
                  </div>
                } @else if (liveRemoteScreen()) {
                  <div class="share">
                    <video
                      autoplay
                      playsinline
                      [muted]="true"
                      [srcObject]="liveRemoteScreen()!"
                    ></video>
                    <span>Partage d'écran distant</span>
                  </div>
                }
                @if (presenting()) {
                  <button
                    type="button"
                    class="strip-toggle"
                    (click)="showStrip.set(!showStrip())"
                    [attr.aria-expanded]="showStrip()"
                    [attr.aria-label]="
                      (showStrip() ? 'Masquer' : 'Afficher') +
                      ' les participants'
                    "
                    [title]="
                      (showStrip() ? 'Masquer' : 'Afficher') +
                      ' les participants (O)'
                    "
                  >
                    <svg viewBox="0 0 24 24" aria-hidden="true">
                      <path d="m9 6 6 6-6 6" />
                    </svg>
                  </button>
                }
                <div
                  class="grid"
                  [class]="'grid ' + layoutMode()"
                  [class.few]="participants().length <= 3"
                  [style.--cols]="columns()"
                  [style.--others]="participants().length - 1"
                >
                  @for (p of participants(); track p.id) {
                    <article
                      class="tile"
                      [class.pinned]="pinnedId() === p.id"
                      [class.speaking]="p.isLocal && micLevel() > 12"
                      (dblclick)="togglePinned(p.id)"
                    >
                      @if (p.isLocal && cameraStream()) {
                        <video
                          [class.mirror]="mirror()"
                          autoplay
                          playsinline
                          [muted]="true"
                          [srcObject]="cameraStream()"
                        ></video>
                      } @else if (
                        !p.isLocal &&
                        p.cameraOn &&
                        remoteStreams().get(p.id)?.getVideoTracks()?.length
                      ) {
                        <video
                          autoplay
                          playsinline
                          [muted]="true"
                          [srcObject]="remoteStreams().get(p.id)!"
                        ></video>
                      } @else {
                        <div class="placeholder" [class.lit]="p.cameraOn">
                          <span class="avatar big">{{ p.initials }}</span>
                          <strong>{{ p.name }}</strong>
                          <small>{{
                            !p.isLocal && p.cameraOn
                              ? 'Connexion en cours…'
                              : 'Caméra désactivée'
                          }}</small>
                        </div>
                      }
                      @if (p.handUp) {
                        <span class="hand-badge"
                          ><app-meet-icon name="hand" /> Main levée</span
                        >
                      }
                      @if (p.isLocal && reaction()) {
                        <span class="reaction" aria-live="polite">{{
                          reaction()
                        }}</span>
                      }
                      <button
                        type="button"
                        class="pin"
                        [class.active]="pinnedId() === p.id"
                        (click)="togglePinned(p.id)"
                        [attr.aria-label]="
                          (pinnedId() === p.id
                            ? 'Détacher '
                            : 'Mettre en avant ') + p.name
                        "
                        title="Mettre en avant (ou double-clic)"
                      >
                        <app-meet-icon name="pin" />
                      </button>
                      <div class="caption" [class.muted]="!p.micOn">
                        <app-meet-icon
                          [name]="p.micOn ? 'mic' : 'micOff'"
                          role="img"
                          [attr.aria-label]="
                            p.micOn ? 'Micro actif' : 'Micro coupé'
                          "
                        />
                        <strong
                          >{{ p.name }}{{ p.isLocal ? ' (vous)' : '' }}</strong
                        >
                      </div>
                    </article>
                  }
                </div>
              </div>
            }
          </section>

          @if (panel(); as current) {
            <aside
              class="side"
              aria-label="Panneau latéral"
              id="meeting-side-panel"
            >
              <div class="side-head">
                <div class="tabs" role="group" aria-label="Choisir un panneau">
                  @for (tab of tabs; track tab.id) {
                    <button
                      type="button"
                      [class.active]="current === tab.id"
                      [attr.aria-pressed]="current === tab.id"
                      (click)="panel.set(tab.id)"
                    >
                      <app-meet-icon [name]="tab.icon" /><span>{{
                        tab.label
                      }}</span>
                      @if (tab.id === 'files' && attachmentCount()) {
                        <span class="count">{{ attachmentCount() }}</span>
                      }
                    </button>
                  }
                </div>
                <button
                  type="button"
                  class="side-close"
                  (click)="closePanel()"
                  aria-label="Fermer le panneau"
                  title="Fermer le panneau (Échap)"
                >
                  <app-meet-icon name="close" />
                </button>
              </div>

              @switch (current) {
                @case ('people') {
                  <div class="panel">
                    <input
                      class="field"
                      type="search"
                      placeholder="Rechercher un membre"
                      aria-label="Rechercher un membre"
                      [value]="peopleQuery()"
                      (input)="peopleQuery.set(value($event))"
                    />
                    @if (canModerate()) {
                      <div class="row">
                        <button
                          type="button"
                          class="btn btn-soft"
                          (click)="muteAll()"
                          [disabled]="!liveMics()"
                        >
                          Couper les micros
                        </button>
                        <button
                          type="button"
                          class="btn btn-soft"
                          (click)="stopAllCameras()"
                          [disabled]="!liveCameras()"
                        >
                          Couper les caméras
                        </button>
                        <button
                          type="button"
                          class="btn btn-outline"
                          (click)="lowerHands()"
                          [disabled]="!handCount()"
                        >
                          Baisser les mains
                        </button>
                      </div>
                      <p class="hint">
                        Vous pouvez couper un micro ou une caméra. Seul le
                        participant peut les réactiver.
                      </p>
                    }
                    <ul>
                      @for (p of visiblePeople(); track p.id) {
                        <li>
                          <span class="avatar">{{ p.initials }}<i></i></span>
                          <span class="person"
                            ><strong>{{ p.name }}</strong
                            ><small
                              >{{ p.role
                              }}{{ p.handUp ? ' · main levée' : '' }}</small
                            ></span
                          >
                          @if (canModerate() && !p.isLocal) {
                            <button
                              type="button"
                              class="mini"
                              [class.off]="!p.micOn"
                              [disabled]="!p.micOn"
                              (click)="disableGuest(p.id, 'disable-mic')"
                              [attr.aria-label]="
                                p.micOn
                                  ? 'Couper le micro de ' + p.name
                                  : 'Micro de ' + p.name + ' coupé'
                              "
                              [title]="
                                p.micOn
                                  ? 'Couper le micro'
                                  : 'Micro coupé : seul le participant peut le réactiver'
                              "
                            >
                              <app-meet-icon
                                [name]="p.micOn ? 'mic' : 'micOff'"
                              />
                            </button>
                            <button
                              type="button"
                              class="mini"
                              [class.off]="!p.cameraOn"
                              [disabled]="!p.cameraOn"
                              (click)="disableGuest(p.id, 'disable-camera')"
                              [attr.aria-label]="
                                p.cameraOn
                                  ? 'Couper la caméra de ' + p.name
                                  : 'Caméra de ' + p.name + ' coupée'
                              "
                              [title]="
                                p.cameraOn
                                  ? 'Couper la caméra'
                                  : 'Caméra coupée : seul le participant peut la réactiver'
                              "
                            >
                              <app-meet-icon
                                [name]="p.cameraOn ? 'camera' : 'cameraOff'"
                              />
                            </button>
                            @if (p.handUp) {
                              <button
                                type="button"
                                class="mini"
                                (click)="lowerHand(p.id)"
                                [attr.aria-label]="
                                  'Baisser la main de ' + p.name
                                "
                                title="Baisser la main"
                              >
                                <app-meet-icon name="hand" />
                              </button>
                            }
                            <button
                              type="button"
                              class="mini danger"
                              (click)="askRemove(p)"
                              [attr.aria-label]="'Retirer ' + p.name"
                              title="Retirer de la salle"
                            >
                              <app-meet-icon name="close" />
                            </button>
                          } @else {
                            <app-meet-icon
                              [name]="p.micOn ? 'mic' : 'micOff'"
                              role="img"
                              [attr.aria-label]="
                                p.micOn ? 'Micro actif' : 'Micro coupé'
                              "
                            />
                            <app-meet-icon
                              [name]="p.cameraOn ? 'camera' : 'cameraOff'"
                              role="img"
                              [attr.aria-label]="
                                p.cameraOn ? 'Caméra active' : 'Caméra coupée'
                              "
                            />
                          }
                        </li>
                      } @empty {
                        <li class="empty">Aucun membre trouvé.</li>
                      }
                    </ul>
                  </div>
                }
                @case ('chat') {
                  <div class="panel">
                    <p class="hint">
                      Messages visibles par tous les participants.
                    </p>
                    <div class="messages" aria-live="polite">
                      @for (message of chatMessages(); track message.id) {
                        <div class="bubble">
                          <p>{{ message.text }}</p>
                          <time>{{ message.time }}</time>
                        </div>
                      } @empty {
                        <p class="empty">La conversation commence ici.</p>
                      }
                    </div>
                    <form class="composer" (submit)="send($event)">
                      <input
                        class="field"
                        type="text"
                        placeholder="Écrire un message…"
                        aria-label="Votre message"
                        autocomplete="off"
                        [value]="draft()"
                        (input)="draft.set(value($event))"
                      />
                      <button
                        type="submit"
                        class="btn btn-primary"
                        [disabled]="!draft().trim()"
                        aria-label="Envoyer"
                      >
                        <app-meet-icon name="send" />
                      </button>
                    </form>
                  </div>
                }
                @case ('notes') {
                  <div class="panel">
                    <p class="hint">{{ notesStatus() }}</p>
                    <textarea
                      class="field notes"
                      placeholder="Points clés, décisions, tâches à suivre…"
                      aria-label="Notes de réunion"
                      [value]="notes()"
                      (input)="setNotes($event)"
                    ></textarea>
                    <button
                      type="button"
                      class="btn btn-soft"
                      (click)="downloadNotes()"
                      [disabled]="!notes().trim()"
                    >
                      <app-meet-icon name="download" /> Télécharger les notes
                    </button>
                  </div>
                }
                @case ('files') {
                  <app-meeting-attachments
                    [meetingId]="meeting.id"
                    [canModerate]="canModerate()"
                  />
                }
              }
            </aside>
          }
        </div>

        <nav class="dock" aria-label="Commandes de la réunion">
          <div class="dock-group center">
            <button
              type="button"
              class="control"
              [class.off]="!micStream()"
              (click)="toggleMic()"
              [attr.aria-pressed]="!!micStream()"
              [attr.aria-label]="
                micStream() ? 'Couper le micro' : 'Activer le micro'
              "
            >
              <span class="orb"
                ><app-meet-icon [name]="micStream() ? 'mic' : 'micOff'" /></span
              ><small data-key="M">{{
                micStream() ? 'Micro actif' : 'Micro coupé'
              }}</small>
            </button>
            <button
              type="button"
              class="control"
              [class.off]="!cameraStream()"
              (click)="toggleCamera()"
              [attr.aria-pressed]="!!cameraStream()"
              [attr.aria-label]="
                cameraStream() ? 'Couper la caméra' : 'Activer la caméra'
              "
            >
              <span class="orb"
                ><app-meet-icon
                  [name]="cameraStream() ? 'camera' : 'cameraOff'" /></span
              ><small data-key="V">{{
                cameraStream() ? 'Caméra active' : 'Caméra coupée'
              }}</small>
            </button>
            <button
              type="button"
              class="control"
              [class.active]="screenStream()"
              (click)="toggleScreen()"
              [attr.aria-pressed]="!!screenStream()"
              [attr.aria-label]="
                screenStream()
                  ? 'Arrêter le partage d’écran'
                  : 'Partager l’écran'
              "
            >
              <span class="orb"><app-meet-icon name="screen" /></span
              ><small data-key="S">{{
                screenStream() ? 'Arrêter le partage' : 'Partager'
              }}</small>
            </button>
            @if (canModerate()) {
              <button
                type="button"
                class="control"
                [class.active]="whiteboardOpen()"
                (click)="toggleWhiteboard()"
                [attr.aria-pressed]="whiteboardOpen()"
              >
                <span class="orb"><app-meet-icon name="board" /></span
                ><small data-key="W">Tableau</small>
              </button>
            }
            <button
              type="button"
              class="control"
              [class.active]="handUp()"
              (click)="toggleHand()"
              [attr.aria-pressed]="handUp()"
              [attr.aria-label]="handUp() ? 'Baisser la main' : 'Lever la main'"
            >
              <span class="orb"><app-meet-icon name="hand" /></span
              ><small data-key="H">{{
                handUp() ? 'Baisser la main' : 'Lever la main'
              }}</small>
            </button>
            <div class="reaction-wrap">
              <button
                type="button"
                class="control"
                [class.active]="reactionsOpen()"
                (click)="reactionsOpen.set(!reactionsOpen())"
                [attr.aria-expanded]="reactionsOpen()"
                aria-label="Choisir une réaction"
              >
                <span class="orb"><app-meet-icon name="smile" /></span
                ><small>Réagir</small>
              </button>
              @if (reactionsOpen()) {
                <div class="reaction-menu">
                  @for (emoji of emojis; track emoji) {
                    <button type="button" (click)="react(emoji)">
                      {{ emoji }}
                    </button>
                  }
                </div>
              }
            </div>
            @if (canModerate()) {
              @if (canRecord()) {
                <button
                  type="button"
                  class="control"
                  [class.off]="recording()"
                  (click)="toggleRecording()"
                  [attr.aria-pressed]="recording()"
                >
                  <span class="orb"><app-meet-icon name="record" /></span
                  ><small>{{ recording() ? 'Arrêter' : 'Enregistrer' }}</small>
                </button>
              }
            }
            <button
              type="button"
              class="control leave"
              (click)="requestLeave()"
            >
              <span class="orb"><app-meet-icon name="leave" /></span
              ><small>Quitter</small>
            </button>
          </div>
          <div class="dock-group panels">
            @for (tab of tabs; track tab.id) {
              <button
                type="button"
                class="control"
                [class.active]="panel() === tab.id"
                (click)="togglePanel(tab.id)"
                [attr.aria-expanded]="panel() === tab.id"
                aria-controls="meeting-side-panel"
              >
                <span class="orb">
                  <app-meet-icon [name]="tab.icon" />
                  @if (tab.id === 'people') {
                    <b [class.alert]="handCount()">{{
                      participants().length
                    }}</b>
                  }
                </span>
                <small [attr.data-key]="tab.key">{{ tab.label }}</small>
              </button>
            }
          </div>
        </nav>
      }

      <ng-template #deviceFields>
        @if (cameras().length) {
          <label class="device">
            <span>Caméra</span>
            <select (change)="selectDevice('camera', $event)">
              @for (device of cameras(); track device.deviceId) {
                <option
                  [value]="device.deviceId"
                  [selected]="device.deviceId === cameraId()"
                >
                  {{ device.label || 'Caméra ' + ($index + 1) }}
                </option>
              }
            </select>
          </label>
        }
        @if (mics().length) {
          <label class="device">
            <span>Micro</span>
            <select (change)="selectDevice('mic', $event)">
              @for (device of mics(); track device.deviceId) {
                <option
                  [value]="device.deviceId"
                  [selected]="device.deviceId === micId()"
                >
                  {{ device.label || 'Micro ' + ($index + 1) }}
                </option>
              }
            </select>
          </label>
        }
      </ng-template>

      @if (showSettings()) {
        <div class="backdrop" (click)="showSettings.set(false)">
          <section
            class="dialog settings"
            role="dialog"
            aria-modal="true"
            aria-labelledby="settings-title"
            (click)="$event.stopPropagation()"
          >
            <h2 id="settings-title">Réglages</h2>
            <ng-container *ngTemplateOutlet="deviceFields" />
            @if (!cameras().length && !mics().length) {
              <p>Activez la caméra ou le micro pour choisir un périphérique.</p>
            }
            <label class="check">
              <input
                type="checkbox"
                [checked]="mirror()"
                (change)="toggleMirror()"
              />
              Afficher ma vidéo en miroir
            </label>
            <div class="dialog-actions">
              <button
                type="button"
                class="btn btn-primary"
                (click)="showSettings.set(false)"
              >
                Terminé
              </button>
            </div>
          </section>
        </div>
      }
      @if (recordingOffer(); as offer) {
        <div class="backdrop">
          <section
            class="dialog"
            role="dialog"
            aria-modal="true"
            aria-labelledby="rec-title"
          >
            <span class="kicker">Enregistrement arrêté</span>
            <h2 id="rec-title">Télécharger l’enregistrement ?</h2>
            @if (recordingProgress() === null) {
              <p>
                {{ offer.name }} ({{ (offer.size / 1048576).toFixed(1) }} Mo)
              </p>
            } @else {
              <p role="status">
                Téléchargement : {{ recordingProgress() }} %. Restez dans la
                salle.
              </p>
            }
            <div class="dialog-actions">
              <button
                type="button"
                class="btn btn-outline"
                (click)="declineRecording()"
              >
                {{
                  recordingProgress() === null
                    ? 'Non merci'
                    : 'Masquer et annuler'
                }}
              </button>
              @if (recordingProgress() === null) {
                <button
                  type="button"
                  class="btn btn-danger"
                  (click)="acceptRecording()"
                >
                  Télécharger
                </button>
              }
            </div>
          </section>
        </div>
      }
      @if (showInvite()) {
        <div class="backdrop" (click)="showInvite.set(false)">
          <section class="dialog" role="dialog" aria-modal="true" aria-labelledby="invite-title" (click)="$event.stopPropagation()">
            <span class="kicker">Invitation</span>
            <h2 id="invite-title">Inviter des participants</h2>
            @for (row of inviteRows(); track row.label) {
              <div style="display:flex;align-items:center;gap:8px;margin-top:8px">
                <div style="flex:1;min-width:0">
                  <span class="kicker">{{ row.label }}</span>
                  <p style="overflow-wrap:anywhere;user-select:all">{{ row.value || row.empty }}</p>
                </div>
                @if (row.value) {
                  <button type="button" class="btn btn-soft" (click)="copyText(row.value, row.done)" [attr.aria-label]="'Copier : ' + row.label">
                    <app-meet-icon name="copy" />
                  </button>
                }
              </div>
            }
            <div class="dialog-actions">
              <button type="button" class="btn btn-outline" (click)="showInvite.set(false)">Fermer</button>
              <button type="button" class="btn btn-primary" (click)="copyInvite()"><app-meet-icon name="copy" /> Tout copier</button>
            </div>
          </section>
        </div>
      }
      @if (confirmLeave()) {
        <div class="backdrop" (click)="confirmLeave.set(false)">
          <section
            class="dialog"
            role="dialog"
            aria-modal="true"
            aria-labelledby="leave-title"
            (click)="$event.stopPropagation()"
          >
            <span class="kicker">Réunion</span>
            <h2 id="leave-title">Quitter la salle ?</h2>
            <p>
              {{
                recording()
                  ? 'L’enregistrement en cours sera arrêté et envoyé. Gardez l’application ouverte jusqu’à la fin de l’envoi.'
                  : canModerate()
                    ? 'Votre tableau blanc est joint à la réunion et vos notes restent sauvegardées sur cet appareil.'
                    : 'Vos notes restent sauvegardées sur cet appareil.'
              }}
            </p>
            <div class="dialog-actions">
              <button
                type="button"
                class="btn btn-outline"
                (click)="confirmLeave.set(false)"
              >
                Rester
              </button>
              @if (canEnd()) {
                <button
                  type="button"
                  class="btn btn-danger-soft"
                  (click)="endForAll()"
                >
                  Terminer la réunion
                </button>
              }
              <button type="button" class="btn btn-danger" (click)="leave()">
                Quitter
              </button>
            </div>
          </section>
        </div>
      }
      @if (confirmStopShare()) {
        <div class="backdrop" (click)="confirmStopShare.set(false)">
          <section
            class="dialog"
            role="alertdialog"
            aria-modal="true"
            aria-labelledby="stop-share-title"
            (click)="$event.stopPropagation()"
          >
            <h2 id="stop-share-title">Arrêter le partage d’écran ?</h2>
            <p>Les participants ne verront plus votre écran.</p>
            <div class="dialog-actions">
              <button
                type="button"
                class="btn btn-outline"
                (click)="confirmStopShare.set(false)"
              >
                Continuer le partage
              </button>
              <button
                type="button"
                class="btn btn-danger"
                (click)="confirmStop()"
              >
                Arrêter le partage
              </button>
            </div>
          </section>
        </div>
      }
      @if (removal(); as target) {
        <div class="backdrop" (click)="removal.set(null)">
          <section
            class="dialog"
            role="alertdialog"
            aria-modal="true"
            aria-labelledby="remove-title"
            (click)="$event.stopPropagation()"
          >
            <h2 id="remove-title">Retirer {{ target.name }} ?</h2>
            <p>Cette personne sera sortie de la salle.</p>
            <div class="dialog-actions">
              <button
                type="button"
                class="btn btn-outline"
                (click)="removal.set(null)"
              >
                Annuler
              </button>
              <button
                type="button"
                class="btn btn-danger"
                (click)="removeGuest(target.id)"
              >
                Retirer
              </button>
            </div>
          </section>
        </div>
      }
      @if (showHelp()) {
        <div class="backdrop" (click)="showHelp.set(false)">
          <section
            class="dialog"
            role="dialog"
            aria-modal="true"
            aria-labelledby="help-title"
            (click)="$event.stopPropagation()"
          >
            <h2 id="help-title">Raccourcis clavier</h2>
            <dl>
              @for (shortcut of shortcuts; track shortcut.key) {
                <div>
                  <dt>
                    <kbd>{{ shortcut.key }}</kbd>
                  </dt>
                  <dd>{{ shortcut.label }}</dd>
                </div>
              }
            </dl>
            <div class="dialog-actions">
              <button
                type="button"
                class="btn btn-primary"
                (click)="showHelp.set(false)"
              >
                Fermer
              </button>
            </div>
          </section>
        </div>
      }
      @if (toast()) {
        <div class="toast" role="status">{{ toast() }}</div>
      }
    </main>
  `,
  styles: [
    // @import doit rester seul dans sa propre feuille
    `
      @import url('https://fonts.googleapis.com/css2?family=Bricolage+Grotesque:opsz,wght@12..96,600;12..96,700&family=Figtree:wght@400;500;600;700&display=swap');
    `,
    MEETING_THEME,
    `
      /* Design autonome : aucun changement des services, des permissions ou des flux média. */
      :host {
        display: block;
        background: #101827;
      }
      .room {
        --navy-deep: #101827;
        --navy: #263650;
        --navy-hover: #344963;
        --accent: #2563eb;
        --online: #4ade80;
        --danger: #dc2626;
        --danger-soft: #fff1f2;
        --surface: #fff;
        --canvas: #f8fafc;
        --ink: #17243b;
        --ink-secondary: #43536b;
        --muted: #526178;
        --border: #d8e0eb;
        --border-subtle: #e8edf4;
        --navy-soft: #f0f4fa;
        --navy-tint: #e4ecf7;
        position: fixed;
        z-index: 1200;
        inset: 0;
        display: flex;
        height: 100vh;
        height: 100dvh;
        flex-direction: column;
        gap: 12px;
        padding: 16px 20px 12px;
        overflow: hidden;
        background: radial-gradient(ellipse at 10% 0, #1b2941 0, #101827 55%);
        color: var(--ink);
        font-family:
          Inter,
          ui-sans-serif,
          system-ui,
          -apple-system,
          BlinkMacSystemFont,
          'Segoe UI',
          sans-serif;
        font-size: 14px;
        line-height: 1.5;
      }
      .room,
      .room *,
      .room *::before,
      .room *::after {
        box-sizing: border-box;
      }
      button,
      input,
      select,
      textarea {
        font: inherit;
      }
      button {
        touch-action: manipulation;
      }
      button:disabled {
        cursor: not-allowed;
        opacity: 0.55;
      }
      button:focus-visible,
      input:focus-visible,
      select:focus-visible,
      textarea:focus-visible {
        outline: 3px solid #60a5fa;
        outline-offset: 3px;
      }
      app-meet-icon {
        display: inline-flex;
        width: 20px;
        height: 20px;
        flex: 0 0 auto;
      }
      .room-header {
        display: flex;
        flex: 0 0 auto;
        align-items: center;
        justify-content: space-between;
        gap: 16px;
        min-height: 52px;
        color: #fff;
      }
      .title,
      .head-actions {
        display: flex;
        align-items: center;
        gap: 12px;
      }
      .title,
      .title-text {
        min-width: 0;
      }
      .head-actions {
        flex: 0 0 auto;
        gap: 8px;
      }
      h1 {
        margin: 0;
        overflow: hidden;
        font-size: 18px;
        font-weight: 650;
        letter-spacing: -0.025em;
        text-overflow: ellipsis;
        white-space: nowrap;
      }
      .title p {
        display: flex;
        align-items: center;
        gap: 7px;
        margin: 3px 0 0;
        overflow: hidden;
        color: #b8c6d9;
        font-size: 12px;
        white-space: nowrap;
      }
      .online-dot {
        width: 7px;
        height: 7px;
        flex: 0 0 7px;
        border-radius: 50%;
        background: var(--online);
      }
      .head-btn {
        display: inline-flex;
        min-width: 44px;
        height: 44px;
        align-items: center;
        justify-content: center;
        gap: 8px;
        padding: 0 12px;
        border: 1px solid #35445c;
        border-radius: 12px;
        background: #202e44;
        color: #f1f5f9;
        font-size: 12px;
        font-weight: 600;
        cursor: pointer;
      }
      .head-btn:hover {
        background: #34445d;
        border-color: #526680;
      }
      .timer,
      .rec-pill {
        display: inline-flex;
        min-height: 34px;
        align-items: center;
        gap: 7px;
        padding: 5px 10px;
        border: 1px solid #35445c;
        border-radius: 99px;
        background: #202e44;
        font-size: 12px;
        font-weight: 600;
        font-variant-numeric: tabular-nums;
        white-space: nowrap;
      }
      .rec-pill {
        border-color: #a64454;
        background: #542535;
        color: #ffe4e6;
      }
      .rec-pill span {
        width: 7px;
        height: 7px;
        border-radius: 50%;
        background: #fb7185;
        animation: blink 1.5s infinite;
      }
      .meeting-context {
        display: flex;
        flex: 0 0 auto;
        align-items: center;
        justify-content: space-between;
        gap: 12px;
      }
      .context-status {
        display: flex;
        flex-wrap: wrap;
        gap: 8px;
      }
      .state-pill {
        display: inline-flex;
        align-items: center;
        gap: 6px;
        color: #bbf7d0;
        font-size: 12px;
      }
      .state-pill app-meet-icon {
        width: 15px;
        height: 15px;
      }
      .state-pill.is-muted {
        color: #c3cede;
      }
      .state-pill.raised {
        color: #fde68a;
      }
      .context-hint {
        color: #b8c6d9;
        font-size: 12px;
        text-align: right;
      }
      .error {
        display: flex;
        flex: 0 0 auto;
        align-items: center;
        justify-content: space-between;
        gap: 12px;
        margin: 0;
        padding: 10px 14px;
        border: 1px solid #fecdd3;
        border-radius: 12px;
        background: #fff1f2;
        color: #9f1239;
        font-size: 13px;
      }
      .error button {
        display: grid;
        min-width: 44px;
        min-height: 44px;
        place-items: center;
        border: 0;
        border-radius: 8px;
        background: none;
        color: inherit;
        cursor: pointer;
      }
      video {
        display: block;
        width: 100%;
        height: 100%;
        object-fit: contain;
      } /* image entière, jamais rognée */
      video.mirror {
        transform: scaleX(-1);
      }
      .lobby {
        display: flex;
        min-height: 0;
        flex: 1;
        overflow-y: auto;
        padding: 24px 0;
      }
      .lobby-inner {
        display: grid;
        width: min(1120px, 100%);
        grid-template-columns: minmax(0, 1.45fr) minmax(340px, 1fr);
        align-items: center;
        gap: 32px;
        margin: auto;
      }
      .preview {
        position: relative;
        display: flex;
        aspect-ratio: 16 / 11;
        flex-direction: column;
        align-items: center;
        justify-content: center;
        gap: 14px;
        overflow: hidden;
        border: 1px solid #394963;
        border-radius: 24px;
        background: radial-gradient(circle at 50% 40%, #2c3f5c, #18263c 75%);
        color: #d0daea;
      }
      .preview video {
        position: absolute;
        inset: 0;
      }
      .preview small {
        font-size: 13px;
      }
      .preview-controls {
        position: absolute;
        bottom: 22px;
        display: flex;
        gap: 12px;
        padding: 8px;
        border: 1px solid #465771;
        border-radius: 18px;
        background: rgb(16 24 39 / 80%);
        backdrop-filter: blur(8px);
      }
      .round {
        display: grid;
        width: 48px;
        height: 48px;
        place-items: center;
        border: 1px solid #526078;
        border-radius: 12px;
        background: #34435b;
        color: #fff;
        cursor: pointer;
      }
      .round:hover {
        background: #475973;
      }
      .round.off {
        border-color: #fda4af;
        background: #9f243d;
      }
      .lobby-card {
        display: flex;
        flex-direction: column;
        gap: 16px;
        padding: 32px;
        border: 1px solid #e2e8f0;
        border-radius: 24px;
        background: var(--surface);
        box-shadow: 0 24px 60px rgb(0 0 0 / 20%);
      }
      .kicker {
        color: #1d4ed8;
        font-size: 11px;
        font-weight: 750;
        letter-spacing: 0.1em;
        text-transform: uppercase;
      }
      .lobby-card h2 {
        margin: 0;
        font-size: 28px;
        line-height: 1.2;
        letter-spacing: -0.035em;
      }
      .lobby-card p {
        margin: 0;
        color: var(--muted);
        font-size: 14px;
        line-height: 1.65;
      }
      .lobby-card .lobby-tip {
        font-size: 12px;
      }
      .meter-label {
        color: var(--ink-secondary);
        font-size: 12px;
        font-weight: 600;
      }
      .meter {
        height: 8px;
        margin-top: -8px;
        overflow: hidden;
        border-radius: 99px;
        background: #e2e8f0;
      }
      .meter span {
        display: block;
        height: 100%;
        background: #16a34a;
        transition: width 90ms linear;
      }
      .check {
        display: flex;
        align-items: center;
        gap: 10px;
        color: var(--ink-secondary);
        font-size: 13px;
        cursor: pointer;
      }
      .check input {
        width: 18px;
        height: 18px;
        accent-color: #2563eb;
      }
      .btn {
        display: inline-flex;
        min-height: 44px;
        align-items: center;
        justify-content: center;
        gap: 8px;
        padding: 10px 16px;
        border: 1px solid transparent;
        border-radius: 11px;
        font-size: 13px;
        font-weight: 650;
        line-height: 1.35;
        cursor: pointer;
      }
      .btn-primary {
        background: #2563eb;
        color: #fff;
      }
      .btn-primary:hover:not(:disabled) {
        background: #1d4ed8;
      }
      .btn-soft {
        background: #eaf1ff;
        color: #1d4ed8;
      }
      .btn-outline {
        border-color: var(--border);
        background: #fff;
        color: var(--ink);
      }
      .btn-danger {
        background: #dc2626;
        color: #fff;
      }
      .btn-danger:hover:not(:disabled) {
        background: #b91c1c;
      }
      .btn-danger-soft {
        border-color: #fecdd3;
        background: #fff1f2;
        color: #be123c;
      }
      .join {
        min-height: 50px;
        width: 100%;
        font-size: 15px;
      }
      .layout {
        position: relative;
        display: flex;
        min-height: 0;
        flex: 1;
        gap: 16px;
      }
      .main {
        display: flex;
        min-width: 0;
        min-height: 0;
        flex: 1;
        flex-direction: column;
      }
      app-whiteboard {
        display: flex;
        min-height: 0;
        flex: 1;
        flex-direction: column;
        overflow: hidden;
        border-radius: 16px;
      }
      .stage {
        display: flex;
        min-height: 0;
        flex: 1;
        flex-direction: column;
        gap: 12px;
      }
      .share {
        position: relative;
        min-height: 150px;
        flex: 1;
        overflow: hidden;
        border: 1px solid #394963;
        border-radius: 18px;
        background: #080d16;
      }
      .share video {
        position: absolute;
        inset: 0;
        object-fit: contain;
      }
      .share span {
        position: absolute;
        left: 14px;
        top: 14px;
        max-width: 45%;
        padding: 7px 10px;
        border-radius: 8px;
        background: rgb(16 24 39 / 88%);
        color: #fff;
        font-size: 12px;
      }
      .share .btn {
        position: absolute;
        right: 14px;
        top: 14px;
      }
      .grid {
        display: grid;
        min-height: 0;
        flex: 1;
        gap: 12px;
        overflow: auto;
        scrollbar-width: thin;
        scrollbar-color: #64748b transparent;
      }
      .grid.gallery {
        grid-template-columns: repeat(var(--cols), minmax(0, 1fr));
        grid-auto-rows: minmax(160px, 1fr);
      }
      .grid.focused {
        grid-template-columns: minmax(0, 1fr) clamp(150px, 22%, 250px);
        grid-template-rows: repeat(var(--others), minmax(112px, 1fr));
        grid-auto-flow: row dense;
      }
      .grid.focused .tile {
        grid-column: 2;
      }
      .grid.focused .tile.pinned {
        grid-column: 1;
        grid-row: 1 / -1;
      }
      .grid.sharing {
        flex: 0 0 130px;
        grid-template-columns: none;
        grid-template-rows: 1fr;
        grid-auto-flow: column;
        grid-auto-columns: 180px;
        justify-content: safe center;
      }
      .tile {
        position: relative;
        min-width: 0;
        min-height: 0;
        overflow: hidden;
        border: 2px solid #35445d;
        border-radius: 18px;
        background: radial-gradient(ellipse at 50% 35%, #293c57, #1c2a40 80%);
        transition: border-color 150ms ease;
        animation: tile-in 180ms ease-out;
      }
      .tile.pinned {
        border-color: #60a5fa;
      }
      .tile.speaking {
        border-color: #4ade80;
        box-shadow: inset 0 0 0 1px #4ade80;
      }
      .tile video {
        position: absolute;
        inset: 0;
      }
      .placeholder {
        position: absolute;
        inset: 0;
        display: flex;
        flex-direction: column;
        align-items: center;
        justify-content: center;
        gap: 14px;
        color: #c3cede;
        font-size: 13px;
      }
      .placeholder.lit {
        background: radial-gradient(circle at 50% 42%, #345374, #1c2a40 72%);
      }
      .avatar {
        position: relative;
        display: grid;
        width: 38px;
        height: 38px;
        flex: 0 0 auto;
        place-items: center;
        border-radius: 50%;
        background: #eaf1ff;
        color: #234477;
        font-size: 12px;
        font-weight: 700;
      }
      .avatar.big {
        width: clamp(64px, 8vw, 104px);
        height: clamp(64px, 8vw, 104px);
        border: 1px solid #57749c;
        background: linear-gradient(145deg, #496591, #2e4369);
        color: #fff;
        font-size: clamp(22px, 2.5vw, 34px);
        box-shadow: 0 12px 32px rgb(0 0 0 / 15%);
      }
      .avatar i {
        position: absolute;
        right: 0;
        bottom: 0;
        width: 10px;
        height: 10px;
        border: 2px solid #fff;
        border-radius: 50%;
        background: #16a34a;
      }
      .grid.sharing .avatar.big,
      .grid.focused .tile:not(.pinned) .avatar.big {
        width: 48px;
        height: 48px;
        font-size: 18px;
      }
      .grid.sharing .placeholder small,
      .grid.focused .tile:not(.pinned) .placeholder small {
        display: none;
      }
      .caption {
        position: absolute;
        left: 10px;
        bottom: 10px;
        display: flex;
        max-width: calc(100% - 20px);
        align-items: center;
        gap: 8px;
        padding: 7px 10px;
        border: 1px solid rgb(255 255 255 / 12%);
        border-radius: 9px;
        background: rgb(12 20 34 / 86%);
        color: #fff;
        font-size: 12px;
        backdrop-filter: blur(8px);
      }
      .caption strong {
        overflow: hidden;
        font-weight: 600;
        text-overflow: ellipsis;
        white-space: nowrap;
      }
      .caption app-meet-icon {
        width: 16px;
        height: 16px;
      }
      .caption.muted app-meet-icon {
        color: #fda4af;
      }
      .pin {
        position: absolute;
        top: 10px;
        right: 10px;
        display: grid;
        width: 44px;
        height: 44px;
        place-items: center;
        border: 1px solid #526078;
        border-radius: 10px;
        background: rgb(16 24 39 / 80%);
        color: #dbeafe;
        cursor: pointer;
        opacity: 0.7;
        transition: opacity 140ms ease;
      }
      .tile:hover .pin,
      .pin:focus-visible,
      .pin.active {
        opacity: 1;
      }
      .pin.active {
        border-color: #60a5fa;
        background: #1d4ed8;
        color: #fff;
      }
      .hand-badge {
        position: absolute;
        top: 10px;
        left: 10px;
        display: inline-flex;
        align-items: center;
        gap: 6px;
        max-width: calc(100% - 70px);
        padding: 6px 10px;
        border-radius: 99px;
        background: #fef3c7;
        color: #78350f;
        font-size: 12px;
        font-weight: 650;
      }
      .hand-badge app-meet-icon {
        width: 16px;
        height: 16px;
      }
      .reaction {
        position: absolute;
        left: 50%;
        bottom: 50px;
        font-size: 44px;
        animation: rise 2.4s ease-out forwards;
      }
      .side {
        display: flex;
        width: 360px;
        min-width: 0;
        min-height: 0;
        flex: 0 0 360px;
        flex-direction: column;
        overflow: hidden;
        border: 1px solid #d8e0eb;
        border-radius: 18px;
        background: #fff;
        animation: slide 180ms ease-out;
      }
      .side-head {
        display: flex;
        align-items: center;
        gap: 8px;
        padding: 12px;
        border-bottom: 1px solid var(--border);
      }
      .tabs {
        display: flex;
        min-width: 0;
        flex: 1;
        gap: 2px;
        padding: 3px;
        border-radius: 10px;
        background: #f0f4fa;
      }
      .tabs button {
        flex: 1;
        min-width: 0;
        min-height: 44px;
        padding: 4px;
        border: 0;
        border-radius: 8px;
        background: transparent;
        color: #43536b;
        font-size: 11px;
        font-weight: 650;
        cursor: pointer;
      }
      .tabs button.active {
        background: #fff;
        color: #1d4ed8;
        box-shadow: 0 1px 5px rgb(23 36 59 / 12%);
      }
      .tabs .count {
        margin-left: 2px;
        padding: 1px 4px;
        border-radius: 99px;
        background: #2563eb;
        color: #fff;
        font-size: 10px;
      }
      .side-close {
        display: grid;
        width: 44px;
        height: 44px;
        flex: 0 0 44px;
        place-items: center;
        border: 0;
        border-radius: 10px;
        background: #f0f4fa;
        color: #43536b;
        cursor: pointer;
      }
      .side-close:hover {
        background: #e2e8f0;
      }
      .panel {
        display: flex;
        min-height: 0;
        flex: 1;
        flex-direction: column;
        gap: 14px;
        padding: 16px;
        overflow-y: auto;
      }
      .field {
        width: 100%;
        min-height: 44px;
        padding: 11px 12px;
        border: 1px solid #cbd5e1;
        border-radius: 11px;
        background: #f8fafc;
        color: #17243b;
        font-size: 14px;
      }
      .field::placeholder {
        color: #64748b;
        opacity: 1;
      }
      .row {
        display: flex;
        flex-wrap: wrap;
        gap: 8px;
      }
      .row .btn {
        flex: 1 1 auto;
        padding: 8px;
        font-size: 12px;
      }
      ul {
        min-height: 0;
        margin: 0;
        padding: 0;
        overflow-y: auto;
        list-style: none;
      }
      li {
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        gap: 6px;
        padding: 12px 0;
        border-bottom: 1px solid #e8edf4;
        color: var(--muted);
      }
      .person {
        display: flex;
        min-width: 72px;
        flex: 1;
        flex-direction: column;
        gap: 2px;
      }
      .person strong {
        overflow: hidden;
        color: #17243b;
        font-size: 13px;
        text-overflow: ellipsis;
        white-space: nowrap;
      }
      .person small {
        font-size: 11px;
      }
      .mini {
        display: grid;
        width: 44px;
        height: 44px;
        flex: 0 0 44px;
        place-items: center;
        padding: 0;
        border: 1px solid #e2e8f0;
        border-radius: 10px;
        background: #f0f4fa;
        color: #43536b;
        cursor: pointer;
      }
      .mini.off,
      .mini.danger {
        border-color: #fecdd3;
        background: #fff1f2;
        color: #be123c;
      }
      .hint {
        margin: 0;
        color: #526178;
        font-size: 12px;
        line-height: 1.6;
      }
      .messages {
        display: flex;
        min-height: 100px;
        flex: 1;
        flex-direction: column;
        gap: 12px;
        overflow-y: auto;
        padding: 4px 0;
      }
      .bubble {
        align-self: flex-start;
        max-width: 92%;
        padding: 12px 14px;
        border: 1px solid #dce6f7;
        border-radius: 14px 14px 14px 4px;
        background: #eef4ff;
        color: #17243b;
      }
      .bubble p {
        margin: 0;
        font-size: 14px;
        overflow-wrap: anywhere;
        white-space: pre-wrap;
      }
      .bubble time {
        display: block;
        margin-top: 5px;
        color: #526178;
        font-size: 11px;
        text-align: right;
      }
      .empty {
        justify-content: center;
        margin: auto 0;
        padding: 24px 12px;
        color: #526178;
        font-size: 13px;
        text-align: center;
      }
      .composer {
        display: flex;
        flex: 0 0 auto;
        gap: 8px;
        padding-top: 12px;
        border-top: 1px solid #e8edf4;
      }
      .composer .field {
        min-width: 0;
      }
      .composer .btn {
        width: 44px;
        flex: 0 0 44px;
        padding: 0;
      }
      .notes {
        min-height: 140px;
        flex: 1;
        resize: none;
        line-height: 1.7;
      }
      app-meeting-attachments {
        display: block;
        min-height: 0;
        flex: 1;
        overflow-y: auto;
      }
      .dock {
        display: flex;
        flex: 0 0 auto;
        align-items: center;
        justify-content: center;
        flex-wrap: wrap;
        gap: 12px 20px;
        padding: 12px 8px 0;
        border-top: 1px solid #344158;
      }
      .dock-group {
        display: flex;
        align-items: flex-start;
        gap: 4px;
      }
      .dock-group.panels {
        padding-left: 16px;
        border-left: 1px solid #344158;
      }
      .control {
        display: flex;
        width: 76px;
        min-height: 72px;
        flex: 0 0 76px;
        flex-direction: column;
        align-items: center;
        gap: 7px;
        padding: 4px 0;
        border: 0;
        border-radius: 12px;
        background: none;
        color: #fff;
        cursor: pointer;
      }
      .control small {
        color: #d0daea;
        font-size: 10px;
        font-weight: 600;
        line-height: 1.3;
        text-align: center;
      }
      .orb {
        position: relative;
        display: grid;
        width: 46px;
        height: 44px;
        place-items: center;
        border: 1px solid #43516a;
        border-radius: 12px;
        background: #28364d;
        transition: background 140ms ease;
      }
      .orb app-meet-icon {
        width: 21px;
        height: 21px;
      }
      .control:hover .orb {
        background: #40516d;
        border-color: #7284a0;
      }
      .control.active .orb {
        border-color: #93c5fd;
        background: #2563eb;
      }
      .control.off .orb {
        border-color: #a75263;
        background: #582b3a;
        color: #ffe4e6;
      }
      .control.leave {
        margin-left: 8px;
      }
      .control.leave .orb {
        border-color: #f87171;
        background: #dc2626;
      }
      .control.leave:hover .orb {
        background: #b91c1c;
      }
      .orb b {
        position: absolute;
        top: -7px;
        right: -7px;
        display: grid;
        min-width: 20px;
        height: 20px;
        place-items: center;
        padding: 0 4px;
        border: 2px solid #101827;
        border-radius: 99px;
        background: #bbf7d0;
        color: #14532d;
        font-size: 10px;
      }
      .orb b.alert {
        background: #fde68a;
        color: #78350f;
      }
      .reaction-wrap {
        position: relative;
        display: flex;
      }
      .reaction-menu {
        position: absolute;
        z-index: 20;
        bottom: calc(100% + 12px);
        left: 50%;
        display: flex;
        gap: 2px;
        padding: 6px;
        transform: translateX(-50%);
        border: 1px solid #e2e8f0;
        border-radius: 14px;
        background: #fff;
        box-shadow: 0 14px 34px rgb(0 0 0 / 35%);
      }
      .reaction-menu button {
        width: 44px;
        height: 44px;
        padding: 0;
        border: 0;
        border-radius: 10px;
        background: none;
        font-size: 24px;
        cursor: pointer;
      }
      .reaction-menu button:hover {
        background: #eaf1ff;
      }
      .device {
        display: flex;
        flex-direction: column;
        gap: 6px;
        color: #43536b;
        font-size: 12px;
        font-weight: 650;
      }
      .device select {
        width: 100%;
        min-width: 0;
        height: 44px;
        padding: 0 10px;
        border: 1px solid #cbd5e1;
        border-radius: 10px;
        background: #f8fafc;
        color: #17243b;
        font-size: 13px;
        font-weight: 400;
      }
      .backdrop {
        position: fixed;
        z-index: 1400;
        inset: 0;
        display: grid;
        place-items: center;
        padding: 20px;
        overflow-y: auto;
        background: rgb(5 12 24 / 72%);
        backdrop-filter: blur(6px);
      }
      .dialog {
        width: min(480px, 100%);
        max-height: calc(100dvh - 40px);
        overflow-y: auto;
        padding: 28px;
        border: 1px solid #d8e0eb;
        border-radius: 22px;
        background: #fff;
        color: #17243b;
        box-shadow: 0 32px 80px rgb(0 0 0 / 35%);
      }
      .dialog h2 {
        margin: 8px 0 12px;
        font-size: 23px;
        letter-spacing: -0.025em;
        line-height: 1.3;
      }
      .dialog p {
        color: #526178;
        font-size: 14px;
        line-height: 1.65;
      }
      .dialog-actions {
        display: flex;
        flex-wrap: wrap;
        justify-content: flex-end;
        gap: 10px;
        margin-top: 24px;
      }
      .settings {
        display: flex;
        flex-direction: column;
        gap: 16px;
      }
      .settings h2,
      .settings .dialog-actions {
        margin-block: 0;
      }
      .toast {
        position: fixed;
        z-index: 1500;
        left: 50%;
        bottom: 118px;
        width: max-content;
        max-width: calc(100vw - 32px);
        padding: 12px 18px;
        transform: translateX(-50%);
        border: 1px solid #64748b;
        border-radius: 12px;
        background: #263650;
        color: #fff;
        box-shadow: 0 12px 32px rgb(0 0 0 / 30%);
        font-size: 13px;
        text-align: center;
      }
      dl {
        margin: 12px 0 0;
      }
      dl div {
        display: flex;
        align-items: center;
        gap: 14px;
        padding: 9px 0;
        border-bottom: 1px solid #e8edf4;
        font-size: 13px;
      }
      dt {
        width: 92px;
        flex: 0 0 92px;
      }
      dd {
        margin: 0;
      }
      kbd {
        padding: 4px 7px;
        border: 1px solid #cbd5e1;
        border-bottom-width: 2px;
        border-radius: 6px;
        background: #f8fafc;
        color: #43536b;
        font-size: 11px;
      }
      @keyframes tile-in {
        from {
          opacity: 0;
        }
      }
      @keyframes blink {
        50% {
          opacity: 0.4;
        }
      }
      @keyframes slide {
        from {
          opacity: 0;
          transform: translateX(8px);
        }
      }
      @keyframes rise {
        0% {
          opacity: 0;
          transform: translate(-50%, 20px) scale(0.6);
        }
        20% {
          opacity: 1;
        }
        100% {
          opacity: 0;
          transform: translate(-50%, -90px) scale(1.2);
        }
      }
      @media (max-width: 1200px) {
        .room {
          padding: 12px;
          gap: 10px;
        }
        .head-btn .label {
          display: none;
        }
        .side {
          width: 330px;
          flex-basis: 330px;
        }
        .layout {
          gap: 12px;
        }
        .dock {
          gap: 8px 12px;
        }
        .control {
          width: 68px;
          flex-basis: 68px;
        }
        .dock-group.panels {
          padding-left: 10px;
        }
      }
      @media (max-width: 1000px) {
        .side {
          position: absolute;
          z-index: 10;
          inset: 0 0 0 auto;
          width: min(360px, 100%);
          box-shadow: -16px 0 50px rgb(0 0 0 / 35%);
        }
        .context-hint {
          display: none;
        }
        .lobby-inner {
          gap: 20px;
          grid-template-columns: minmax(0, 1.2fr) minmax(300px, 1fr);
        }
        .lobby-card {
          padding: 24px;
        }
        .lobby-card h2 {
          font-size: 24px;
        }
        .dock-group.panels {
          padding: 0;
          border: 0;
        }
        .toast {
          bottom: 190px;
        }
      }
      @media (max-width: 720px) {
        .room {
          gap: 8px;
          padding: 8px;
          padding-top: max(8px, env(safe-area-inset-top));
          padding-bottom: max(8px, env(safe-area-inset-bottom));
        }
        .room-header {
          flex-wrap: wrap;
          gap: 8px;
        }
        .title {
          flex: 1 1 100%;
          gap: 10px;
        }
        .head-actions {
          width: 100%;
          flex-wrap: wrap;
          gap: 6px;
        }
        h1 {
          font-size: 16px;
        }
        .title p {
          font-size: 11px;
        }
        .head-btn {
          padding: 0 10px;
        }
        .timer,
        .rec-pill {
          font-size: 11px;
          padding: 4px 7px;
        }
        .head-actions .head-btn.help {
          display: none;
        }
        .lobby {
          padding: 8px 0;
        }
        .lobby-inner {
          max-width: 520px;
          grid-template-columns: minmax(0, 1fr);
          gap: 16px;
        }
        .preview {
          aspect-ratio: 16 / 9;
          min-height: 190px;
          border-radius: 18px;
        }
        .preview-controls {
          bottom: 12px;
        }
        .lobby-card {
          padding: 24px;
          border-radius: 18px;
        }
        .grid {
          gap: 8px;
        }
        .grid.gallery {
          grid-template-columns: repeat(min(var(--cols), 2), minmax(0, 1fr));
          grid-auto-rows: minmax(150px, 1fr);
        }
        .grid.focused {
          display: flex;
          flex-direction: column;
        }
        .grid.focused .tile {
          flex: 0 0 125px;
        }
        .grid.focused .tile.pinned {
          flex: 0 0 58%;
          min-height: 180px;
          order: -1;
        }
        .tile {
          border-radius: 14px;
        }
        .avatar.big {
          width: 60px;
          height: 60px;
          font-size: 22px;
        }
        .placeholder {
          gap: 8px;
        }
        .placeholder small {
          font-size: 11px;
        }
        .caption {
          left: 6px;
          bottom: 6px;
          max-width: calc(100% - 12px);
          gap: 5px;
          padding: 5px 7px;
          font-size: 11px;
        }
        .pin {
          top: 6px;
          right: 6px;
        }
        .hand-badge {
          top: 6px;
          left: 6px;
          padding: 5px 6px;
          font-size: 10px;
        }
        .share {
          min-height: 160px;
        }
        .share span {
          top: auto;
          bottom: 8px;
          left: 8px;
          max-width: calc(100% - 16px);
        }
        .share .btn {
          right: 8px;
          top: 8px;
          font-size: 12px;
        }
        .grid.sharing {
          flex-basis: 112px;
          grid-auto-columns: 150px;
        }
        .dock {
          display: flex;
          flex-direction: column;
          align-items: stretch;
          flex-wrap: nowrap;
          gap: 4px;
          padding: 8px 0 0;
        }
        .dock-group.center {
          width: 100%;
          flex-wrap: nowrap;
          justify-content: flex-start;
          overflow-x: auto;
          overflow-y: hidden;
          scrollbar-width: thin;
          scrollbar-color: #64748b transparent;
          padding-bottom: 3px;
        }
        .dock-group.panels {
          justify-content: center;
        }
        .control {
          width: 68px;
          min-height: 67px;
          flex: 0 0 68px;
          gap: 5px;
        }
        .control small {
          display: block;
          font-size: 10px;
        }
        .control.leave {
          position: sticky;
          right: 0;
          margin-left: 4px;
          background: #101827;
        }
        .reaction-menu {
          position: fixed;
          left: 50%;
          bottom: 170px;
          max-width: calc(100vw - 16px);
        }
        .reaction-menu button {
          width: 42px;
        }
        .toast {
          bottom: 174px;
        }
        .backdrop {
          padding: 12px;
        }
        .dialog {
          max-height: calc(100dvh - 24px);
          padding: 24px;
        }
      }
      @media (max-height: 560px) and (min-width: 721px) {
        .room {
          gap: 6px;
          padding: 8px;
        }
        .meeting-context {
          display: none;
        }
        .dock {
          flex-wrap: nowrap;
          justify-content: flex-start;
          overflow-x: auto;
          padding-top: 6px;
        }
        .dock-group {
          flex: 0 0 auto;
        }
        .control {
          min-height: 60px;
        }
        .grid.gallery {
          grid-auto-rows: minmax(120px, 1fr);
        }
        .lobby {
          padding: 0;
        }
      }
      @media (prefers-reduced-motion: reduce) {
        .room *,
        .room *::before,
        .room *::after {
          animation: none !important;
          transition: none !important;
          scroll-behavior: auto !important;
        }
        .reaction {
          transform: translateX(-50%);
        }
      }

      /* ===== Thème clair compact ===== */
      .meeting-context[hidden] {
        display: none;
      }
      :host {
        background: #f3f5f9;
      }
      .room {
        --accent: #2f5bea;
        --ink: #172033;
        --muted: #5b667a;
        --border: #e2e7ef;
        --canvas: #f3f5f9;
        gap: 8px;
        padding: 8px 12px;
        background: var(--canvas);
        font-size: 13px;
      }
      app-meet-icon {
        width: 17px;
        height: 17px;
      }
      .room-header {
        min-height: 40px;
        color: var(--ink);
      }
      h1 {
        font-size: 15px;
      }
      .title p,
      .context-hint,
      .state-pill.is-muted {
        color: var(--muted);
      }
      .state-pill {
        color: #157347;
      }
      .state-pill.raised {
        color: #92600a;
      }
      .head-btn {
        min-width: 32px;
        height: 32px;
        padding: 0 9px;
        border-color: var(--border);
        border-radius: 8px;
        background: #fff;
        color: var(--ink);
      }
      .head-btn:hover {
        background: #eef2fb;
        border-color: #c5d0e6;
      }
      .timer,
      .rec-pill {
        min-height: 28px;
        border-color: var(--border);
        background: #fff;
      }
      .rec-pill {
        border-color: #f5c2c7;
        background: #fff1f2;
        color: #b4232f;
      }
      .btn {
        min-height: 34px;
        padding: 6px 12px;
        border-radius: 8px;
        font-size: 12px;
      }
      .join {
        min-height: 40px;
      }

      .preview,
      .tile,
      .placeholder.lit {
        border-color: var(--border);
        background: #e8edf6;
        color: var(--muted);
      }
      .preview {
        border-radius: 14px;
      }
      .preview-controls {
        bottom: 12px;
        border-color: var(--border);
        background: rgb(255 255 255 / 92%);
      }
      .round {
        width: 38px;
        height: 38px;
        border-color: var(--border);
        background: #fff;
        color: var(--ink);
      }
      .round:hover {
        background: #eef2fb;
      }
      .round.off {
        border-color: #f5c2c7;
        background: #fff1f2;
        color: #b4232f;
      }
      .lobby-inner {
        width: min(960px, 100%);
        gap: 20px;
      }
      .lobby-card {
        gap: 12px;
        padding: 22px;
        border-radius: 14px;
        box-shadow: 0 8px 28px rgb(23 32 51 / 8%);
      }
      .lobby-card h2 {
        font-size: 21px;
      }

      .layout {
        gap: 8px;
      }
      .tile {
        border-width: 1px;
        border-radius: 10px;
      }
      .tile.pinned {
        border-color: var(--accent);
      }
      .tile.speaking {
        border-color: #1f9d55;
        box-shadow: inset 0 0 0 2px #1f9d55;
      }
      .avatar {
        width: 32px;
        height: 32px;
      }
      .avatar.big {
        width: 64px;
        height: 64px;
        font-size: 21px;
        background: #dbe4fb;
        border-color: #c3d1f7;
        color: #23408f;
        box-shadow: none;
      }
      .caption {
        left: 6px;
        bottom: 6px;
        padding: 4px 8px;
        border-color: var(--border);
        background: rgb(255 255 255 / 94%);
        color: var(--ink);
        font-size: 11px;
      }
      .caption.muted app-meet-icon {
        color: #d92d3a;
      }
      .pin {
        top: 6px;
        right: 6px;
        width: 30px;
        height: 30px;
        border-color: var(--border);
        background: #fff;
        color: var(--ink);
        opacity: 0;
      }
      .pin.active {
        background: var(--accent);
        color: #fff;
      }
      @media (hover: none) {
        .pin {
          opacity: 1;
        }
      }

      /* Partage d’écran : contenu au centre, participants en colonne réduite */
      .stage {
        position: relative;
        gap: 8px;
      }
      .share {
        border-color: var(--border);
        border-radius: 10px;
        background: #e8edf6;
      }
      .share span {
        left: 8px;
        top: 8px;
        background: rgb(255 255 255 / 94%);
        color: var(--ink);
      }
      .share .btn {
        right: 8px;
        top: 8px;
      }
      .stage.presenting {
        flex-direction: row;
      }
      .stage.presenting > .grid {
        display: flex;
        flex: 0 0 168px;
        flex-direction: column;
        overflow: auto;
      }
      .stage.presenting > .grid .tile {
        flex: 0 0 104px;
      }
      .stage.presenting > .grid .avatar.big {
        width: 40px;
        height: 40px;
        font-size: 14px;
      }

      /* Panneau latéral */
      .side {
        width: min(320px, 100%);
        flex-basis: 320px;
        border-color: var(--border);
        border-radius: 12px;
        box-shadow: 0 6px 24px rgb(23 32 51 / 7%);
      }
      .side-head {
        gap: 4px;
        padding: 0 6px;
      }
      .tabs {
        gap: 0;
        padding: 0;
        background: none;
      }
      .tabs button {
        display: flex;
        flex-direction: column;
        align-items: center;
        gap: 2px;
        min-height: 48px;
        border-bottom: 2px solid transparent;
        border-radius: 0;
        color: var(--muted);
        font-size: 10px;
      }
      .tabs button.active {
        border-bottom-color: var(--accent);
        background: none;
        color: var(--accent);
        box-shadow: none;
      }
      .side-close {
        width: 30px;
        height: 30px;
        flex-basis: 30px;
        background: none;
      }
      .panel {
        gap: 10px;
        padding: 10px;
      }
      .field,
      .device select {
        min-height: 34px;
        height: 34px;
        padding: 6px 10px;
        border-color: var(--border);
        border-radius: 8px;
        background: #fff;
        font-size: 13px;
      }
      .field.notes {
        height: auto;
      }
      li {
        gap: 4px;
        padding: 7px 4px;
      }
      .mini {
        width: 30px;
        height: 30px;
        flex-basis: 30px;
        border-color: transparent;
        border-radius: 7px;
        background: #f3f5f9;
      }
      .bubble {
        padding: 8px 10px;
        border: 0;
        background: #eef2fd;
      }
      .composer .btn {
        width: 34px;
        flex-basis: 34px;
      }

      /* Barre de commandes : icônes compactes, libellés en infobulle et pour lecteurs d’écran */
      .dock {
        align-self: center;
        max-width: 100%;
        gap: 8px;
        padding: 5px 8px;
        border: 1px solid var(--border);
        border-radius: 14px;
        background: #fff;
        box-shadow: 0 6px 20px rgb(23 32 51 / 8%);
      }
      .dock-group.panels {
        padding-left: 8px;
        border-left: 1px solid var(--border);
      }
      .control,
      .control.leave {
        position: relative;
        width: 38px;
        min-height: 36px;
        flex: 0 0 38px;
        justify-content: center;
        gap: 0;
        padding: 0;
        color: var(--ink);
      }
      .control small {
        position: absolute;
        width: 1px;
        height: 1px;
        overflow: hidden;
        clip-path: inset(50%);
        white-space: nowrap;
      }
      .orb {
        width: 36px;
        height: 34px;
        border-color: transparent;
        border-radius: 9px;
        background: #f1f4f9;
      }
      .orb app-meet-icon {
        width: 17px;
        height: 17px;
      }
      .control:hover .orb {
        border-color: #c5d0e6;
        background: #e7ecf6;
      }
      .control.active .orb {
        border-color: var(--accent);
        background: var(--accent);
        color: #fff;
      }
      .control.off .orb {
        border-color: #f5c2c7;
        background: #fff1f2;
        color: #b4232f;
      }
      .control.leave {
        width: auto;
        flex-basis: auto;
        margin-left: 4px;
        background: #fff;
      }
      .control.leave .orb {
        display: flex;
        width: 44px;
        border-color: #d92d3a;
        background: #d92d3a;
        color: #fff;
      }
      .control.leave:hover .orb {
        background: #b4232f;
      }
      .orb b {
        border-color: #fff;
        min-width: 17px;
        height: 17px;
        top: -6px;
        right: -6px;
      }
      .reaction-menu button {
        width: 34px;
        height: 34px;
        font-size: 19px;
      }
      .backdrop {
        background: rgb(23 32 51 / 35%);
      }
      .dialog {
        padding: 20px;
        border-radius: 14px;
      }
      .dialog h2 {
        font-size: 18px;
      }
      .toast {
        bottom: 76px;
        border-color: var(--border);
        background: #fff;
        color: var(--ink);
        box-shadow: 0 8px 24px rgb(23 32 51 / 16%);
      }

      @media (max-width: 720px) {
        .stage.presenting {
          flex-direction: column;
        }
        .stage.presenting > .grid {
          flex: 0 0 90px;
          flex-direction: row;
        }
        .stage.presenting > .grid .tile {
          flex: 0 0 130px;
          min-height: 0;
          order: 0;
        }
        .dock {
          align-self: stretch;
          padding: 5px;
        }
        .dock-group.panels {
          padding: 0;
          border: 0;
        }
        .toast {
          bottom: 120px;
        }
        .reaction-menu {
          bottom: 110px;
        }
      }
      /* Panneau latéral : finitions */
      .room {
        font-size: 12px;
      }
      h1 {
        font-size: 14px;
      }
      .title p,
      .state-pill,
      .context-hint,
      .head-btn,
      .timer,
      .rec-pill {
        font-size: 11px;
      }
      .side {
        width: min(296px, 100%);
        flex-basis: 296px;
        background: #fbfcfe;
        font-size: 12px;
      }
      .side-head {
        padding: 6px;
        background: #fff;
      }
      .tabs {
        gap: 2px;
        padding: 2px;
        border-radius: 9px;
        background: #f1f4f9;
      }
      .tabs button {
        min-height: 40px;
        gap: 1px;
        border: 0;
        border-radius: 7px;
        font-size: 9.5px;
      }
      .tabs button.active {
        background: #fff;
        box-shadow: 0 1px 3px rgb(23 32 51 / 12%);
      }
      .tabs app-meet-icon {
        width: 14px;
        height: 14px;
      }
      .tabs .count {
        position: absolute;
        margin: -2px 0 0 18px;
        font-size: 8px;
      }
      .panel {
        gap: 8px;
        padding: 8px;
      }
      .panel .field {
        font-size: 12px;
      }
      .panel .field.notes {
        line-height: 1.55;
      }
      .row {
        gap: 4px;
      }
      .row .btn {
        min-height: 28px;
        padding: 4px 6px;
        font-size: 10.5px;
      }
      .hint {
        font-size: 10.5px;
        line-height: 1.45;
      }
      .panel ul {
        display: flex;
        flex-direction: column;
        gap: 4px;
      }
      .panel li {
        padding: 6px;
        border: 1px solid var(--border);
        border-radius: 8px;
        background: #fff;
      }
      .panel .avatar {
        width: 26px;
        height: 26px;
        font-size: 10px;
      }
      .panel .avatar i {
        width: 8px;
        height: 8px;
      }
      .person strong {
        font-size: 12px;
      }
      .person small {
        font-size: 10px;
      }
      .mini {
        width: 26px;
        height: 26px;
        flex-basis: 26px;
      }
      .mini app-meet-icon,
      .panel li > app-meet-icon {
        width: 13px;
        height: 13px;
      }
      .bubble {
        padding: 6px 9px;
      }
      .bubble p,
      .empty {
        font-size: 12px;
      }
      .bubble time {
        margin-top: 2px;
        font-size: 9.5px;
      }
      .control.leave .orb {
        align-items: center;
        justify-content: center;
        padding: 0;
        line-height: 0;
      }
      .placeholder strong {
        max-width: 90%;
        overflow: hidden;
        color: var(--ink);
        font-size: 12px;
        text-overflow: ellipsis;
        white-space: nowrap;
      }
      .stage.presenting .placeholder {
        gap: 4px;
      }
      .stage.presenting .placeholder strong {
        font-size: 10px;
      }

      /* ===== Raffinement : typographie et finitions ===== */
      .room {
        --font-ui:
          'Figtree', ui-sans-serif, system-ui, -apple-system, 'Segoe UI',
          sans-serif;
        --font-title: 'Bricolage Grotesque', var(--font-ui);
        font-family: var(--font-ui);
        font-size: 13.5px;
        line-height: 1.55;
        -webkit-font-smoothing: antialiased;
      }
      .room h1,
      .room h2,
      .room h3 {
        font-family: var(--font-title);
        font-weight: 700;
        letter-spacing: -0.012em;
      }
      .room h1 {
        font-size: 17px;
        line-height: 1.25;
      }
      .room .lobby-card h2 {
        font-size: 24px;
      }
      .room .dialog h2 {
        font-size: 20px;
      }
      .dialog {
        border: 1px solid var(--border);
        border-radius: 16px;
        box-shadow: 0 24px 60px rgb(23 32 51 / 22%);
      }
      .dialog p {
        max-width: 60ch;
        color: var(--muted);
      }
      .kicker {
        font-size: 12px;
        font-weight: 600;
        letter-spacing: 0;
        text-transform: none;
      }
      .title p {
        font-size: 12.5px;
      }
      .head-btn,
      .btn {
        font-weight: 600;
        transition:
          background-color 140ms ease,
          border-color 140ms ease;
      }
      .timer,
      .rec-pill,
      .caption,
      .count {
        font-variant-numeric: tabular-nums;
      }
      .rec-pill {
        font-weight: 700;
      }
      .room .tabs button {
        font-size: 11.5px;
        font-weight: 600;
      }
      .room .tabs .count {
        font-size: 10px;
      }
      .room .person strong,
      .room .placeholder strong {
        font-size: 13px;
        font-weight: 600;
      }
      .room .person small,
      .room .bubble time {
        font-size: 11px;
      }
      .room .hint,
      .room .row .btn {
        font-size: 11.5px;
      }
      .room .bubble p,
      .room .empty,
      .room .panel .field {
        font-size: 13px;
      }
      .room .caption {
        font-size: 12px;
        font-weight: 600;
        border-radius: 7px;
      }
      .room .panel li {
        border-radius: 10px;
        padding: 7px 8px;
      }
      .tile {
        border-radius: 12px;
      }
      .avatar,
      .avatar.big {
        font-family: var(--font-title);
        font-weight: 700;
      }
      .dock {
        border-radius: 16px;
      }
      .orb {
        border-radius: 10px;
      }

      /* Liste des participants repliable, avec sa ligne de séparation */
      .stage.presenting > .grid {
        flex: 0 0 182px;
        min-width: 0;
        padding-left: 10px;
        overflow-x: hidden;
        border-left: 1px solid #c5cfe0;
        transition:
          flex-basis 320ms ease,
          padding 320ms ease;
      }
      .stage.presenting > .grid .tile {
        width: 164px;
        transition:
          opacity 220ms ease,
          transform 320ms ease,
          visibility 320ms;
      }
      .stage.presenting.no-strip > .grid {
        flex-basis: 12px;
        padding-left: 0;
        overflow: hidden;
      }
      .stage.presenting.no-strip > .grid .tile {
        visibility: hidden;
        opacity: 0;
        transform: translateX(32px);
      }

      .stage.presenting {
        gap: 14px;
      }
      .stage.presenting > .grid .placeholder strong {
        display: none;
      }

      /* Bouton replier / déplier : posé sur la ligne, il la suit pendant la transition */
      .strip-toggle {
        position: absolute;
        z-index: 3;
        top: 50%;
        right: 169px;
        display: grid;
        width: 24px;
        height: 48px;
        place-items: center;
        padding: 0;
        transform: translateY(-50%);
        border: 1px solid #c5cfe0;
        border-radius: 12px;
        background: #fff;
        color: var(--ink);
        box-shadow: 0 2px 8px rgb(23 32 51 / 18%);
        cursor: pointer;
        transition:
          right 320ms ease,
          bottom 320ms ease,
          background-color 140ms ease;
      }
      .strip-toggle:hover {
        background: #e7ecf6;
      }
      .strip-toggle svg {
        width: 16px;
        height: 16px;
        fill: none;
        stroke: currentColor;
        stroke-width: 2.4;
        stroke-linecap: round;
        stroke-linejoin: round;
        transition: transform 320ms ease;
      }
      .stage.no-strip > .strip-toggle {
        right: 0;
      }
      .stage.no-strip > .strip-toggle svg {
        transform: rotate(180deg);
      }

      /* Infobulles de la barre de commandes */
      @media (hover: hover) and (min-width: 721px) {
        .dock {
          overflow: visible;
        }
        .control:hover small,
        .control:focus-visible small {
          z-index: 30;
          bottom: calc(100% + 12px);
          left: 50%;
          width: max-content;
          height: auto;
          overflow: visible;
          padding: 5px 9px;
          transform: translateX(-50%);
          clip-path: none;
          border-radius: 7px;
          background: #172033;
          color: #fff;
          box-shadow: 0 6px 16px rgb(23 32 51 / 25%);
          font-size: 11.5px;
          pointer-events: none;
        }
        .control small[data-key]::after {
          content: ' (' attr(data-key) ')';
        }
        .reaction-wrap .control[aria-expanded='true'] small {
          display: none;
        }
      }

      @media (max-width: 720px) {
        .stage.presenting > .grid {
          flex-basis: 102px;
          padding: 12px 0 0;
          overflow-x: auto;
          overflow-y: hidden;
          border-left: 0;
          border-top: 1px solid #c5cfe0;
        }
        .stage.presenting > .grid .tile {
          width: auto;
        }
        .stage.presenting.no-strip > .grid {
          flex-basis: 12px;
          padding: 0;
        }
        .stage.presenting.no-strip > .grid .tile {
          transform: translateY(32px);
        }
        .strip-toggle,
        .stage.no-strip > .strip-toggle {
          top: auto;
          right: auto;
          left: 50%;
          width: 48px;
          height: 24px;
          transform: translateX(-50%);
        }
        .strip-toggle {
          bottom: 90px;
        }
        .stage.no-strip > .strip-toggle {
          bottom: 0;
        }
        .strip-toggle svg {
          transform: rotate(90deg);
        }
        .stage.no-strip > .strip-toggle svg {
          transform: rotate(-90deg);
        }
      }
      /* ===== Mobile : finitions (en dernier pour primer sur le thème) ===== */
      @media (max-width: 720px) {
        .room-header {
          flex-wrap: wrap;
          row-gap: 6px;
        }
        .title {
          flex: 1 1 150px;
          gap: 8px;
        }
        .head-actions {
          width: auto;
          margin-left: auto;
          justify-content: flex-end;
        }
        .head-btn {
          min-width: 36px;
          height: 36px;
        }

        /* Le libellé reste une petite pastille en bas, au lieu d’être étiré sur toute la hauteur */
        .share span {
          top: auto;
          bottom: 8px;
          max-width: calc(100% - 16px);
        }

        .dock-group.center,
        .dock-group.panels {
          width: 100%;
          flex-wrap: wrap;
          justify-content: center;
          gap: 6px;
          overflow: visible;
        }
        .dock {
          gap: 6px;
        }
        .control {
          width: 40px;
          min-height: 40px;
          flex: 0 0 40px;
        }
        .orb {
          width: 40px;
          height: 40px;
        }
        .control.leave {
          position: relative;
          margin-left: 2px;
        }
      }
      @media (max-width: 400px) {
        .dock-group.center,
        .dock-group.panels {
          gap: 3px;
        }
        .control,
        .orb {
          width: 36px;
        }
        .control {
          flex-basis: 36px;
        }
        .control.leave {
          margin-left: 0;
        }
        .control.leave .orb {
          width: 36px;
        }
        .head-actions {
          gap: 4px;
        }
      }
      /* Téléphone en portrait : participants empilés, plus adaptés à une vidéo entière */
      @media (max-width: 720px) and (orientation: portrait) {
        .grid.gallery.few {
          grid-template-columns: minmax(0, 1fr);
          grid-auto-rows: minmax(150px, 1fr);
        }
        .preview {
          aspect-ratio: 4 / 3;
        }
      }
    `,
  ],
})
export class MeetingRoomComponent implements OnInit, OnDestroy {
  @Input({ required: true }) meeting!: Meeting;
  @Output() closed = new EventEmitter<void>();
  @Output() ended = new EventEmitter<void>();
  /** Commandes de modération à transmettre au serveur, qui doit revérifier le rôle de l’émetteur. */
  @Output() moderation = new EventEmitter<ModerationCommand>();

  private readonly auth = inject(AuthService);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);

  private readonly attachments = inject(MeetingAttachmentsService);
  private readonly roomSync = inject(RoomSyncService);
  private readonly recordingsSvc = inject(RecordingsService);
  readonly role = this.auth.role;
  readonly attachmentCount = computed(() =>
    this.attachments.count(this.meeting.id),
  );
  /** Même règle que le serveur : animateur de la réunion ou staff. */
  readonly canModerate = computed(
    () => !!this.meeting.isHost || ['manager', 'founder'].includes(this.role() as string),
  );
  readonly canRecord = computed(
    () => this.canModerate() && (this.meeting.recordingEnabled === true || this.recording()),
  );
  readonly canEnd = this.canModerate;
  readonly showInvite = signal(false);
  readonly removal = signal<Participant | null>(null);

  readonly joined = signal(false);
  readonly roomStatus = this.roomSync.connectionStatus;
  readonly roomError = this.roomSync.connectionError;
  readonly meetingEnded = this.roomSync.meetingEnded;
  private readonly closeWhenMeetingEnds = effect(() => {
    if (!this.meetingEnded()) return;
    untracked(() => {
      this.notify('La réunion est terminée.');
      this.leave();
    });
  });
  readonly cameraStream = signal<MediaStream | null>(null);
  readonly micStream = signal<MediaStream | null>(null);
  readonly screenStream = signal<MediaStream | null>(null);
  readonly micLevel = signal(0);
  readonly deviceError = signal('');
  readonly recording = signal(false);
  readonly recordSeconds = signal(0);
  readonly uploadPercent = signal<number | null>(null);
  readonly seconds = signal(0);

  readonly guests = this.roomSync.participants;
  readonly remoteStreams = this.roomSync.remoteStreams;
  readonly remoteScreenStream = this.roomSync.remoteScreenStream;
  readonly handUp = signal(false);
  readonly sharedBoard = this.roomSync.sharedBoard;
  private readonly boardStop = effect(() => {
    if (!this.whiteboardOpen()) untracked(() => this.roomSync.shareBoard(null));
  });
  readonly participants = computed<Participant[]>(() => [
    {
      id: this.roomSync.myId || 'local',
      name: this.myName,
      role: 'Vous',
      initials: this.myInitials,
      isLocal: true,
      cameraOn: !!this.cameraStream(),
      micOn: !!this.micStream(),
      handUp: this.handUp(),
    },
    ...this.roomSync.participants().map((p) => ({
      id: p.socketId,
      name: p.name,
      role: p.role,
      initials: p.initials,
      isLocal: false,
      cameraOn: p.cameraOn,
      micOn: p.micOn,
      handUp: p.handUp,
    })),
  ]);
  readonly peopleQuery = signal('');
  readonly visiblePeople = computed(() => {
    const query = this.peopleQuery().trim().toLocaleLowerCase();
    // Les mains levées apparaissent en premier.
    return this.participants()
      .filter((p) => !query || p.name.toLocaleLowerCase().includes(query))
      .sort((a, b) => Number(b.handUp) - Number(a.handUp));
  });
  readonly liveMics = computed(
    () => this.roomSync.participants().filter((g) => g.micOn).length,
  );
  readonly liveCameras = computed(
    () => this.roomSync.participants().filter((g) => g.cameraOn).length,
  );
  readonly handCount = computed(
    () => this.participants().filter((p) => p.handUp).length,
  );
  readonly layoutMode = computed(() => {
    if (this.presenting()) return 'sharing';
    return this.pinnedId() && this.participants().length > 1
      ? 'focused'
      : 'gallery';
  });
  readonly columns = computed(() => {
    const count = this.participants().length;
    return count <= 1 ? 1 : count <= 4 ? 2 : 3;
  });

  readonly panel = signal<Panel | null>(
    window.innerWidth > 900 ? 'people' : null,
  );
  readonly fullscreen = signal(false);
  readonly presenting = computed(
    () => !!this.screenStream() || !!this.liveRemoteScreen(),
  );
  readonly confirmStopShare = signal(false);
  /** Écran distant réellement actif : évite de garder la dernière image après l’arrêt du partage. */
  readonly liveRemoteScreen = signal<MediaStream | null>(null);
  private readonly watchRemoteScreen = effect((onCleanup) => {
    const stream = this.remoteScreenStream();
    const track = stream?.getVideoTracks()[0];
    const update = () =>
      this.liveRemoteScreen.set(
        stream && track && track.readyState === 'live' && !track.muted
          ? stream
          : null,
      );
    const events = ['mute', 'unmute', 'ended'];
    events.forEach((name) => track?.addEventListener(name, update));
    untracked(update);
    onCleanup(() =>
      events.forEach((name) => track?.removeEventListener(name, update)),
    );
  });
  readonly showStrip = signal(true);
  private panelBeforeShare: Panel | null = null;
  /** Au début d’un partage : ferme le panneau pour libérer l’écran, puis le restaure à la fin. */
  private readonly shareFocus = effect(() => {
    const on = this.presenting();
    untracked(() => {
      if (on) {
        this.panelBeforeShare = this.panel();
        this.panel.set(null);
        this.showStrip.set(true);
        this.pinnedId.set(null);
        this.whiteboardOpen.set(false);
      } else if (this.panelBeforeShare) {
        if (!this.panel()) this.panel.set(this.panelBeforeShare);
        this.panelBeforeShare = null;
      }
    });
  });
  readonly startFullscreen = signal(true);
  readonly pinnedId = signal<string | null>(null);
  readonly whiteboardOpen = signal(false);
  readonly reactionsOpen = signal(false);
  readonly reaction = signal('');
  readonly messages = this.roomSync.messages;
  readonly chatMessages = this.messages;
  /** Enregistrement lancé par un autre participant (état tenu par le serveur). */
  readonly remoteRec = computed(() => {
    const by = this.roomSync.participants().find((g) => g.recording);
    if (!by) return null;
    const start = by.recordingSince ?? Date.now();
    const since = new Date(start).toLocaleTimeString('fr-FR', {
      hour: '2-digit',
      minute: '2-digit',
    });
    return { start, since, by: by.name };
  });
  readonly remoteRecSeconds = computed(() => {
    this.seconds(); // actualisé par l’horloge de la salle
    const rec = this.remoteRec();
    return rec ? Math.max(0, Math.floor((Date.now() - rec.start) / 1000)) : 0;
  });
  private wasRemoteRec = false;
  private readonly recNotice = effect(() => {
    const on = !!this.remoteRec();
    untracked(() => {
      if (on !== this.wasRemoteRec)
        this.notify(
          on
            ? 'Cette réunion est enregistrée.'
            : 'L’enregistrement est arrêté.',
        );
      this.wasRemoteRec = on;
    });
  });
  private readonly recAnnounce = effect(() => {
    const recording = this.recording();
    untracked(() => {
      if (this.joined()) this.roomSync.updateState({ recording });
    });
  });
  readonly recordingOffer = this.roomSync.recordingOffer;
  readonly recordingProgress = this.roomSync.recordingProgress;
  declineRecording(): void {
    this.roomSync.declineRecording();
  }
  acceptRecording(): void {
    this.roomSync.acceptRecording();
  }
  readonly draft = signal('');
  readonly notes = signal('');
  readonly notesStatus = signal('Sauvegarde automatique sur cet appareil.');
  readonly confirmLeave = signal(false);
  readonly showHelp = signal(false);
  readonly toast = signal('');
  readonly showSettings = signal(false);
  readonly cameras = signal<MediaDeviceInfo[]>([]);
  readonly mics = signal<MediaDeviceInfo[]>([]);
  readonly cameraId = signal(readStorage('athir.camera') ?? '');
  readonly micId = signal(readStorage('athir.mic') ?? '');
  readonly mirror = signal(readStorage('athir.mirror') !== 'off');

  readonly tabs: { id: Panel; label: string; icon: IconName; key: string }[] = [
    { id: 'people', label: 'Membres', icon: 'users', key: 'P' },
    { id: 'chat', label: 'Messages', icon: 'chat', key: 'C' },
    { id: 'notes', label: 'Notes', icon: 'notes', key: 'N' },
    { id: 'files', label: 'Fichiers', icon: 'paperclip', key: 'J' },
  ];
  readonly emojis = ['👍', '👏', '❤️', '😂', '🎉', '🤔'];
  readonly shortcuts = [
    { key: 'M', label: 'Activer ou couper le micro' },
    { key: 'V', label: 'Activer ou couper la caméra' },
    { key: 'S', label: 'Partager l’écran' },
    {
      key: 'W',
      label: 'Ouvrir le tableau blanc (enseignant, manager et admin)',
    },
    { key: 'H', label: 'Lever ou baisser la main' },
    { key: 'F', label: 'Plein écran' },
    { key: 'O', label: 'Masquer les participants pendant un partage' },
    { key: 'P / C / N / J', label: 'Membres, messages, notes ou fichiers' },
    { key: 'Échap', label: 'Fermer le panneau' },
    { key: 'Maj', label: 'Formes régulières sur le tableau' },
    { key: 'Suppr', label: 'Effacer l’élément sélectionné' },
    { key: 'Ctrl+D', label: 'Dupliquer l’élément sélectionné' },
    { key: '1 à 0', label: 'Outils du tableau blanc' },
    { key: 'Ctrl+Z / Y', label: 'Annuler ou rétablir sur le tableau' },
  ];

  private readonly pending = new Set<Device>();
  /** Incrémenté à chaque coupure imposée : annule une demande d’accès encore en attente. */
  private readonly revoked: Record<Device, number> = {
    camera: 0,
    mic: 0,
    screen: 0,
  };
  private destroyed = false;
  private clockTimer?: ReturnType<typeof setInterval>;
  private toastTimer?: ReturnType<typeof setTimeout>;
  private reactionTimer?: ReturnType<typeof setTimeout>;
  private meterTimer?: ReturnType<typeof setInterval>;
  private audioContext?: AudioContext;
  private recorder?: MediaRecorder;
  /** Enregistrement « scène » : canvas + mixage audio, indépendants du micro et de la caméra. */
  private recDrawTimer?: ReturnType<typeof setInterval>;
  /** Cadenceur dans un Worker : les minuteries d’un onglet en arrière-plan (ex. pendant un partage) sont ralenties, pas celles d’un Worker. */
  private recWorker?: Worker;
  private recAudio?: {
    context: AudioContext;
    destination: MediaStreamAudioDestinationNode;
    mic?: MediaStreamAudioSourceNode;
    screen?: { stream: MediaStream; source: MediaStreamAudioSourceNode };
    remotes: Map<string, { stream: MediaStream; source: MediaStreamAudioSourceNode }>;
  };
  private readonly recVideos = new Map<string, HTMLVideoElement>();
  private recordingBoardImage?: HTMLImageElement;
  private recStartedAt = 0;
  /** Branche / débranche le micro dans l’enregistrement en cours, sans l’interrompre. */
  private moderationTimer?: ReturnType<typeof setInterval>;
  private readonly recMicSync = effect(() => {
    const mic = this.micStream();
    const screen = this.screenStream();
    const remotes = this.remoteStreams();
    untracked(() => {
      this.syncRecordingMic(mic);
      this.syncRecordingScreen(screen);
      this.syncRecordingRemotes(remotes);
    });
  });

  get myName(): string {
    return this.auth.currentUser()?.name || 'Vous';
  }

  get myInitials(): string {
    return this.myName
      .split(/\s+/)
      .map((part) => part.charAt(0))
      .join('')
      .slice(0, 2)
      .toUpperCase();
  }

  private get notesKey(): string {
    return 'athir.notes.' + this.meeting.id;
  }

  ngOnInit(): void {
    this.notes.set(readStorage(this.notesKey) ?? '');
    // Surveiller les commandes de modération reçues
    this.moderationTimer = setInterval(() => {
      const event = this.roomSync.moderationEvent();
      if (!event) return;
      this.roomSync.moderationEvent.set(null);
      switch (event.action) {
        case 'disable-mic':
          this.revoked.mic++;
          if (this.micStream()) void this.toggleMic();
          this.notify('Votre micro a été coupé par un modérateur.');
          break;
        case 'disable-camera':
          this.revoked.camera++;
          if (this.cameraStream()) void this.toggleCamera();
          this.notify('Votre caméra a été coupée par un modérateur.');
          break;
        case 'lower-hand':
          if (this.handUp()) this.toggleHand();
          break;
        case 'remove':
          this.leave();
          break;
      }
    }, 300);
  }

  ngOnDestroy(): void {
    this.destroyed = true;
    this.roomSync.disconnect();
    this.exitFullscreen();
    this.stopRecording();
    this.stopStream(this.cameraStream());
    this.stopStream(this.screenStream());
    this.stopMic();
    clearInterval(this.clockTimer);
    clearInterval(this.moderationTimer);
    clearTimeout(this.toastTimer);
    clearTimeout(this.reactionTimer);
  }

  @HostListener('document:keydown', ['$event'])
  onKey(event: KeyboardEvent): void {
    if (event.key === 'Escape') {
      // Ferme d’abord la fenêtre ou le menu ouvert, puis le panneau latéral.
      if (
        this.showInvite() ||
        this.showHelp() ||
        this.confirmLeave() ||
        this.reactionsOpen() ||
        this.showSettings() ||
        this.removal() ||
        this.confirmStopShare()
      ) {
        this.showInvite.set(false);
        this.confirmStopShare.set(false);
        this.removal.set(null);
        this.showSettings.set(false);
        this.showHelp.set(false);
        this.confirmLeave.set(false);
        this.reactionsOpen.set(false);
      } else if (!isTypingTarget(event.target)) {
        this.closePanel();
      }
      return;
    }
    if (
      event.repeat ||
      event.ctrlKey ||
      event.metaKey ||
      event.altKey ||
      isTypingTarget(event.target)
    )
      return;
    if (
      this.showInvite() ||
      this.showHelp() ||
      this.confirmLeave() ||
      this.showSettings() ||
      this.removal()
    )
      return;
    if (event.key.toLowerCase() === 'f') {
      void this.toggleFullscreen();
      return;
    }
    if (!this.joined()) {
      if (event.key.toLowerCase() === 'm') void this.toggleMic();
      if (event.key.toLowerCase() === 'v') void this.toggleCamera();
      return;
    }
    switch (event.key.toLowerCase()) {
      case 'm':
        void this.toggleMic();
        break;
      case 'v':
        void this.toggleCamera();
        break;
      case 's':
        void this.toggleScreen();
        break;
      case 'w':
        this.toggleWhiteboard();
        break;
      case 'h':
        this.toggleHand();
        break;
      case 'o':
        if (this.presenting()) this.showStrip.set(!this.showStrip());
        break;
      case 'p':
        this.togglePanel('people');
        break;
      case 'c':
        this.togglePanel('chat');
        break;
      case 'n':
        this.togglePanel('notes');
        break;
      case 'j':
        this.togglePanel('files');
        break;
    }
  }

  value(event: Event): string {
    return (event.target as HTMLInputElement).value;
  }

  clock(total: number): string {
    const pad = (n: number) => String(n).padStart(2, '0');
    const hours = Math.floor(total / 3600);
    return (
      (hours ? hours + ':' : '') +
      pad(Math.floor(total / 60) % 60) +
      ':' +
      pad(total % 60)
    );
  }

  @HostListener('document:click', ['$event'])
  onDocumentClick(event: Event): void {
    if (
      this.reactionsOpen() &&
      !(event.target as Element).closest?.('.reaction-wrap')
    ) {
      this.reactionsOpen.set(false);
    }
  }

  openSettings(): void {
    this.showSettings.set(true);
    void this.refreshDevices();
  }

  toggleMirror(): void {
    this.mirror.update((value) => !value);
    writeStorage('athir.mirror', this.mirror() ? 'on' : 'off');
  }

  async selectDevice(kind: 'camera' | 'mic', event: Event): Promise<void> {
    const id = (event.target as HTMLSelectElement).value;
    (kind === 'camera' ? this.cameraId : this.micId).set(id);
    writeStorage('athir.' + kind, id);
    // Redémarre le périphérique actif pour appliquer le nouveau choix.
    if (kind === 'camera' && this.cameraStream()) {
      await this.toggleCamera();
      await this.toggleCamera();
    } else if (kind === 'mic' && this.micStream()) {
      await this.toggleMic();
      await this.toggleMic();
    }
  }

  @HostListener('document:fullscreenchange')
  onFullscreenChange(): void {
    this.fullscreen.set(document.fullscreenElement === this.host.nativeElement);
  }

  togglePanel(id: Panel): void {
    this.panel.update((current) => (current === id ? null : id));
  }

  closePanel(): void {
    this.panel.set(null);
  }

  join(): void {
    if (this.joined()) return;
    if (this.startFullscreen() && !document.fullscreenElement)
      void this.toggleFullscreen();
    this.joined.set(true);
    // Rejoindre la room WebSocket avec l'état initial
    this.roomSync.connect(
      this.meeting.id,
      !!this.cameraStream(),
      !!this.micStream(),
    );
    this.syncLocalStreams();
    // après connect() : les écouteurs sont posés sur le bon socket
    void this.attachments.loadForMeeting(this.meeting.id);
    const start = Date.now();
    this.clockTimer = setInterval(() => {
      this.seconds.set(Math.floor((Date.now() - start) / 1000));
      this.recordSeconds.set(
        this.recording()
          ? Math.floor((Date.now() - this.recStartedAt) / 1000)
          : 0,
      );
    }, 500);
  }

  async toggleCamera(): Promise<void> {
    const active = this.cameraStream();
    if (active) {
      this.stopStream(active);
      this.cameraStream.set(null);
      if (this.joined()) this.roomSync.updateState({ cameraOn: false });
      this.syncLocalStreams();
      return;
    }
    const stream = await this.request('camera', () =>
      navigator.mediaDevices.getUserMedia({ video: this.videoConstraints() }),
    );
    if (!stream) return;
    this.watchTrack(stream, () => {
      if (this.cameraStream() === stream) {
        this.cameraStream.set(null);
        if (this.joined()) this.roomSync.updateState({ cameraOn: false });
        this.syncLocalStreams();
      }
    });
    this.cameraStream.set(stream);
    if (this.joined()) this.roomSync.updateState({ cameraOn: true });
    this.syncLocalStreams();
  }

  async toggleMic(): Promise<void> {
    const active = this.micStream();
    if (active) {
      this.stopMic();
      if (this.joined()) this.roomSync.updateState({ micOn: false });
      this.syncLocalStreams();
      return;
    }
    const stream = await this.request('mic', () =>
      navigator.mediaDevices.getUserMedia({
        audio: this.constraint(this.micId()),
      }),
    );
    if (!stream) return;
    this.watchTrack(stream, () => {
      if (this.micStream() === stream) {
        this.stopMic();
        if (this.joined()) this.roomSync.updateState({ micOn: false });
        this.syncLocalStreams();
      }
    });
    this.micStream.set(stream);
    this.startMeter(stream);
    if (this.joined()) this.roomSync.updateState({ micOn: true });
    this.syncLocalStreams();
  }

  async toggleScreen(): Promise<void> {
    const active = this.screenStream();
    if (active) {
      this.confirmStopShare.set(true);
      return;
    }
    const stream = await this.request('screen', () =>
      navigator.mediaDevices.getDisplayMedia({
        // Pris en charge selon le navigateur et la source sélectionnée.
        // La piste sera aussi envoyée au mixage de l'enregistrement.
        audio: true,
        video: {
          width: { ideal: 2560 },
          height: { ideal: 1440 },
          frameRate: { ideal: 30 },
        },
      }),
    );
    if (!stream) return;
    const screenTrack = stream.getVideoTracks()[0];
    if (screenTrack && 'contentHint' in screenTrack)
      screenTrack.contentHint = 'detail';
    screenTrack?.addEventListener('ended', () => {
      this.stopScreen();
    });
    this.screenStream.set(stream);
    this.whiteboardOpen.set(false);
    this.syncLocalStreams();
  }

  toggleWhiteboard(): void {
    if (!this.canModerate()) return;
    this.whiteboardOpen.update((open) => !open);
  }

  shareBoard(image: string): void {
    if (this.whiteboardOpen() && this.canModerate())
      this.roomSync.shareBoard(image);
  }

  toggleHand(): void {
    this.handUp.update((up) => !up);
    this.roomSync.updateState({ handUp: this.handUp() });
  }

  togglePinned(id: string): void {
    this.pinnedId.update((current) => (current === id ? null : id));
  }

  react(emoji: string): void {
    this.reactionsOpen.set(false);
    this.whiteboardOpen.set(false);
    clearTimeout(this.reactionTimer);
    this.reaction.set(emoji);
    this.reactionTimer = setTimeout(() => this.reaction.set(''), 2400);
  }

  /** Coupe le micro ou la caméra d’un participant via WebSocket. */
  disableGuest(id: string, action: 'disable-mic' | 'disable-camera'): void {
    if (!this.canModerate()) return;
    this.roomSync.sendModeration(action, id);
  }

  muteAll(): void {
    this.disableAll(
      'disable-mic',
      'Tous les micros des participants sont coupés.',
    );
  }

  stopAllCameras(): void {
    this.disableAll(
      'disable-camera',
      'Toutes les caméras des participants sont coupées.',
    );
  }

  lowerHand(id: string): void {
    if (!this.canModerate()) return;
    this.roomSync.sendModeration('lower-hand', id);
  }

  lowerHands(): void {
    if (!this.canModerate()) return;
    if (this.handUp()) this.toggleHand();
    this.roomSync
      .participants()
      .filter((g) => g.handUp)
      .forEach((g) => this.lowerHand(g.socketId));
  }

  askRemove(participant: Participant): void {
    if (this.allowed('remove', participant.id)) this.removal.set(participant);
  }

  removeGuest(id: string): void {
    this.removal.set(null);
    if (!this.canModerate()) return;
    this.roomSync.sendModeration('remove', id);
    if (this.pinnedId() === id) this.pinnedId.set(null);
    this.notify('Participant retiré de la salle.');
  }

  /**
   * À appeler quand le serveur transmet une commande visant l’utilisateur local.
   * `sender` doit être renseigné par le serveur à partir de la session authentifiée.
   */
  receiveModeration(
    command: ModerationCommand,
    sender: { id: string; role: string },
  ): void {
    if (
      command.targetId !== 'local' ||
      !canModerateTarget(sender.role, sender.id, command)
    )
      return;
    switch (command.action) {
      case 'disable-mic':
        this.revoked.mic++;
        if (this.micStream()) this.stopMic();
        this.notify(
          'Votre micro a été coupé par un modérateur. Vous seul pouvez le réactiver.',
        );
        break;
      case 'disable-camera':
        this.revoked.camera++;
        this.stopStream(this.cameraStream());
        this.cameraStream.set(null);
        this.notify(
          'Votre caméra a été coupée par un modérateur. Vous seul pouvez la réactiver.',
        );
        break;
      case 'lower-hand':
        this.handUp.set(false);
        break;
      case 'remove':
        this.leave();
        break;
    }
  }

  private allowed(action: ModerationAction, targetId: string): boolean {
    return canModerateTarget(this.role(), 'local', { action, targetId });
  }

  private disableAll(
    action: 'disable-mic' | 'disable-camera',
    message: string,
  ): void {
    if (!this.canModerate()) return;
    const field = action === 'disable-mic' ? 'micOn' : 'cameraOn';
    this.roomSync
      .participants()
      .filter((g) => g[field as keyof typeof g])
      .forEach((g) => this.disableGuest(g.socketId, action));
    this.notify(message);
  }

  private updateGuests(
    _match: (g: Participant) => boolean,
    _patch: Partial<Participant>,
  ): void {
    // State is now managed server-side via WebSocket
  }

  send(event: Event): void {
    event.preventDefault();
    const text = this.draft().trim();
    if (!text) return;
    this.roomSync.sendMessage(text);
    this.draft.set('');
  }

  setNotes(event: Event): void {
    this.notes.set(this.value(event));
    this.notesStatus.set(
      writeStorage(this.notesKey, this.notes())
        ? 'Notes sauvegardées sur cet appareil.'
        : 'Sauvegarde impossible : téléchargez vos notes.',
    );
  }

  downloadNotes(): void {
    const url = URL.createObjectURL(
      new Blob([this.meeting.title + '\n\n' + this.notes()], {
        type: 'text/plain;charset=utf-8',
      }),
    );
    downloadFile(url, safeFileName(this.meeting.title) + '-notes.txt');
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  /**
   * Enregistre la réunion dès le clic sur « Enregistrer », même sans micro, sans caméra et sans partage d’écran.
   * - Vidéo : un canvas 1920×1080 qui reproduit la fenêtre des participants (galerie, mise en avant ou partage d’écran
   *   + colonne de participants). Un participant sans caméra apparaît avec son avatar, son nom et l’état de son micro.
   * - Audio : une piste de mixage toujours présente (silencieuse), à laquelle le micro se branche dès qu’il est activé.
   * Activer ou couper le micro, la caméra ou le partage n’interrompt donc jamais l’enregistrement.
   */
  toggleRecording(): void {
    if (this.recording()) {
      this.stopRecording();
      return;
    }
    if (!this.canModerate()) return;
    const canvas = document.createElement('canvas');
    if (
      typeof MediaRecorder === 'undefined' ||
      typeof canvas.captureStream !== 'function'
    ) {
      this.notify('Enregistrement non pris en charge par ce navigateur.');
      return;
    }
    try {
      canvas.width = 1920;
      canvas.height = 1080;
      const context = canvas.getContext('2d', { alpha: false });
      if (!context) throw new Error('Canvas indisponible');
      // La scène est dessinée en coordonnées 1280×720, rendue en 1920×1080.
      context.scale(1.5, 1.5);
      context.imageSmoothingEnabled = true;
      context.imageSmoothingQuality = 'high';

      const audioContext = new AudioContext();
      void audioContext.resume();
      this.recAudio = {
        context: audioContext,
        destination: audioContext.createMediaStreamDestination(),
        remotes: new Map(),
      };
      // Source silencieuse permanente : la piste audio produit des données dès la première seconde,
      // même sans micro, ce qui évite que le muxer attende l’audio avant d’écrire le début du fichier.
      const silence = audioContext.createGain();
      silence.gain.value = 0;
      const tone = audioContext.createOscillator();
      tone.connect(silence);
      silence.connect(this.recAudio.destination);
      tone.start();
      this.syncRecordingMic(this.micStream());
      this.syncRecordingScreen(this.screenStream());
      // Les participants peuvent déjà être connectés avant le clic sur
      // « Enregistrer ». Dans ce cas, le signal remoteStreams ne change pas
      // au démarrage et l'ancien effet ne suffisait pas à brancher leur audio.
      this.syncRecordingRemotes(this.remoteStreams());
      this.recordSeconds.set(0);

      // Vidéo : une image est poussée à CHAQUE tick (requestFrame), même si la scène n’a pas changé
      // (personne sans caméra, pas de partage) ; sinon le navigateur n’émet presque aucune image au début.
      const videoStream = canvas.captureStream(0);
      const videoTrack = videoStream.getVideoTracks()[0] as
        | CanvasCaptureMediaStreamTrack
        | undefined;
      const canPush =
        !!videoTrack && typeof videoTrack.requestFrame === 'function';
      const frameSource = canPush ? videoStream : canvas.captureStream(30);
      const tick = () => {
        this.drawRecordingFrame(context, 1280, 720);
        if (canPush) videoTrack?.requestFrame();
      };
      this.recStartedAt = Date.now();
      tick();

      const stream = new MediaStream([
        ...frameSource.getVideoTracks(),
        ...this.recAudio.destination.stream.getAudioTracks(),
      ]);
      const mimeType = this.pickRecordingType();
      const recorder = new MediaRecorder(stream, {
        ...(mimeType ? { mimeType } : {}),
        videoBitsPerSecond: 1_500_000, // fichier plus léger à transférer
        audioBitsPerSecond: 96_000,
      });
      const upload = this.recordingsSvc.createUpload(
        recorder.mimeType || mimeType || 'video/webm',
        this.meeting.meetingId,
        (percent) => this.uploadPercent.set(percent),
      );
      recorder.ondataavailable = (e) => {
        if (e.data.size) upload.push(e.data);
      };
      recorder.onstop = () => {
        if (!this.recorder) this.releaseRecordingResources();
        else void audioContext.close().catch(() => undefined);
        this.recording.set(!!this.recorder);
        const durationSec = Math.round((Date.now() - this.recStartedAt) / 1000);
        void upload
          .finish(this.meeting.title, durationSec)
          .then(() => {
            if (!this.destroyed)
              this.notify('Enregistrement sauvegardé sur AWS S3.');
          })
          .catch((error: unknown) => {
            console.error('Upload de l’enregistrement échoué', error);
            if (!this.destroyed)
              this.notify('Échec de l’envoi de l’enregistrement.');
          })
          .finally(() => this.uploadPercent.set(null));
      };
      recorder.start(1000);
      this.recorder = recorder;
      this.startRecordingTicker(tick);
      this.recording.set(true);
      if (!mimeType.startsWith('video/mp4')) {
        this.deviceError.set(
          'Ce navigateur ne peut pas enregistrer en MP4 : le fichier sera en WebM. Utilisez une version récente de Chrome, Edge ou Safari.',
        );
      }
      this.notify(
        this.micStream() || this.cameraStream() || this.screenStream()
          ? 'Enregistrement démarré.'
          : 'Enregistrement démarré (participants uniquement). Activez le micro pour enregistrer le son.',
      );
    } catch {
      this.releaseRecordingResources();
      this.notify('Impossible de démarrer l’enregistrement.');
    }
  }

  private startRecordingTicker(tick: () => void): void {
    this.stopRecordingTicker();
    const interval = 1000 / 30;
    const fallback = () => {
      this.recWorker?.terminate();
      this.recWorker = undefined;
      if (!this.recDrawTimer) this.recDrawTimer = setInterval(tick, interval);
    };
    try {
      const url = URL.createObjectURL(
        new Blob(
          [
            'let t;onmessage=(e)=>{clearInterval(t);if(e.data)t=setInterval(()=>postMessage(0),e.data);};',
          ],
          { type: 'text/javascript' },
        ),
      );
      const worker = new Worker(url);
      URL.revokeObjectURL(url);
      worker.onmessage = () => tick();
      worker.onerror = fallback;
      worker.postMessage(interval);
      this.recWorker = worker;
    } catch {
      fallback();
    }
  }

  private stopRecordingTicker(): void {
    this.recWorker?.terminate();
    this.recWorker = undefined;
    clearInterval(this.recDrawTimer);
    this.recDrawTimer = undefined;
  }

  /** MP4 (H.264 + AAC) en priorité. WebM seulement si le navigateur ne sait pas produire de MP4. */
  private pickRecordingType(): string {
    const candidates = [
      'video/mp4;codecs=avc1.640028,mp4a.40.2', // H.264 High 4.0 (1080p)
      'video/mp4;codecs=avc1.4D4028,mp4a.40.2', // H.264 Main 4.0
      'video/mp4;codecs=avc1,mp4a.40.2',
      'video/mp4',
      'video/webm;codecs=vp9,opus',
      'video/webm;codecs=vp8,opus',
      'video/webm',
    ];
    return candidates.find((type) => MediaRecorder.isTypeSupported(type)) ?? '';
  }

  private syncRecordingMic(mic: MediaStream | null): void {
    const rec = this.recAudio;
    if (!rec) return;
    rec.mic?.disconnect();
    rec.mic = undefined;
    if (mic && mic.getAudioTracks().length) {
      rec.mic = rec.context.createMediaStreamSource(mic);
      rec.mic.connect(rec.destination);
    }
  }

  private syncRecordingScreen(screen: MediaStream | null): void {
    const rec = this.recAudio;
    if (!rec) return;
    if (rec.screen && rec.screen.stream !== screen) {
      rec.screen.source.disconnect();
      rec.screen = undefined;
    }
    if (!screen?.getAudioTracks().length || rec.screen) return;
    try {
      const source = rec.context.createMediaStreamSource(screen);
      source.connect(rec.destination);
      rec.screen = { stream: screen, source };
    } catch {
      // L'audio système dépend du navigateur et de la source partagée.
    }
  }

  /** Ajoute les pistes audio reçues des autres participants au mixage enregistré. */
  private syncRecordingRemotes(remotes: Map<string, MediaStream>): void {
    const rec = this.recAudio;
    if (!rec) return;

    for (const [id, entry] of rec.remotes) {
      if (remotes.get(id) !== entry.stream) {
        entry.source.disconnect();
        rec.remotes.delete(id);
      }
    }
    for (const [id, stream] of remotes) {
      if (!stream.getAudioTracks().length || rec.remotes.has(id)) continue;
      try {
        const source = rec.context.createMediaStreamSource(stream);
        source.connect(rec.destination);
        rec.remotes.set(id, { stream, source });
      } catch {
        // Le participant peut quitter exactement pendant la création de la source.
      }
    }
  }

  private recordingVideo(
    kind: string,
    stream: MediaStream,
  ): HTMLVideoElement {
    let video = this.recVideos.get(kind);
    if (!video) {
      video = document.createElement('video');
      video.muted = true;
      video.playsInline = true;
      this.recVideos.set(kind, video);
    }
    if (video.srcObject !== stream) {
      video.srcObject = stream;
      void video.play().catch(() => undefined);
    }
    return video;
  }

  private drawRecordingFrame(
    ctx: CanvasRenderingContext2D,
    w: number,
    h: number,
  ): void {
    ctx.fillStyle = '#0b1426';
    ctx.fillRect(0, 0, w, h);

    const people = this.participants();
    const screen = this.screenStream() ?? this.liveRemoteScreen();
    const pinned = people.find((p) => p.id === this.pinnedId());
    const gap = 8;
    const side = 210;

    const boardCanvas = this.whiteboardOpen()
      ? this.host.nativeElement.querySelector('app-whiteboard canvas') as HTMLCanvasElement | null
      : null;
    const boardImage = this.sharedBoard();

    if (boardCanvas) {
      this.drawCanvasFit(ctx, boardCanvas, gap, gap, w - side - gap * 3, h - gap * 2);
      this.drawTileColumn(ctx, people, w - side - gap, gap, side, h - gap * 2, gap);
    } else if (boardImage && !screen) {
      this.drawImageFit(ctx, this.recordingBoard(boardImage), gap, gap, w - side - gap * 3, h - gap * 2);
      this.drawTileColumn(ctx, people, w - side - gap, gap, side, h - gap * 2, gap);
    } else if (screen) {
      // Partage d’écran à gauche, participants en colonne à droite.
      this.drawVideoFit(
        ctx,
        this.recordingVideo('screen', screen),
        gap,
        gap,
        w - side - gap * 3,
        h - gap * 2,
      );
      this.drawTileColumn(
        ctx,
        people,
        w - side - gap,
        gap,
        side,
        h - gap * 2,
        gap,
      );
    } else if (pinned && people.length > 1) {
      // Participant mis en avant + les autres en colonne.
      const mainW = Math.round(w * 0.74);
      this.drawTile(ctx, pinned, gap, gap, mainW - gap * 1.5, h - gap * 2);
      this.drawTileColumn(
        ctx,
        people.filter((p) => p !== pinned),
        mainW + gap / 2,
        gap,
        w - mainW - gap * 1.5,
        h - gap * 2,
        gap,
      );
    } else {
      // Galerie : mêmes colonnes que l’écran de la réunion.
      const cols = this.columns();
      const rows = Math.ceil(people.length / cols);
      const tw = (w - gap * (cols + 1)) / cols;
      const th = (h - gap * (rows + 1)) / rows;
      people.forEach((p, i) => {
        this.drawTile(
          ctx,
          p,
          gap + (i % cols) * (tw + gap),
          gap + Math.floor(i / cols) * (th + gap),
          tw,
          th,
        );
      });
    }

    // Pastille REC + durée.
    const elapsed = this.clock(
      Math.floor((Date.now() - this.recStartedAt) / 1000),
    );
    ctx.save();
    ctx.fillStyle = 'rgb(11 20 38 / 70%)';
    ctx.fillRect(20, 20, 150, 36);
    ctx.fillStyle = '#ef4444';
    ctx.beginPath();
    ctx.arc(40, 38, 6, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#fff';
    ctx.font = '600 16px system-ui, sans-serif';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText('REC  ' + elapsed, 56, 38);
    ctx.restore();
  }

  private drawTileColumn(
    ctx: CanvasRenderingContext2D,
    people: Participant[],
    x: number,
    y: number,
    w: number,
    h: number,
    gap: number,
  ): void {
    if (!people.length) return;
    const th = Math.min(
      Math.round((w * 9) / 16),
      (h - gap * (people.length - 1)) / people.length,
    );
    people.forEach((p, i) =>
      this.drawTile(ctx, p, x, y + i * (th + gap), w, th),
    );
  }

  /** Vidéo ajustée (sans rognage) dans un rectangle ; rien n’est dessiné tant que la vidéo n’est pas prête. */
  private drawVideoFit(
    ctx: CanvasRenderingContext2D,
    video: HTMLVideoElement,
    x: number,
    y: number,
    w: number,
    h: number,
  ): void {
    if (video.readyState < 2 || !video.videoWidth) return;
    const scale = Math.min(w / video.videoWidth, h / video.videoHeight);
    const dw = video.videoWidth * scale;
    const dh = video.videoHeight * scale;
    ctx.drawImage(video, x + (w - dw) / 2, y + (h - dh) / 2, dw, dh);
  }

  private drawCanvasFit(
    ctx: CanvasRenderingContext2D,
    source: HTMLCanvasElement,
    x: number,
    y: number,
    w: number,
    h: number,
  ): void {
    if (!source.width || !source.height) return;
    const scale = Math.min(w / source.width, h / source.height);
    const dw = source.width * scale;
    const dh = source.height * scale;
    ctx.drawImage(source, x + (w - dw) / 2, y + (h - dh) / 2, dw, dh);
  }

  private recordingBoard(src: string): HTMLImageElement {
    if (!this.recordingBoardImage || this.recordingBoardImage.src !== src) {
      const image = new Image();
      image.src = src;
      this.recordingBoardImage = image;
    }
    return this.recordingBoardImage;
  }

  private drawImageFit(
    ctx: CanvasRenderingContext2D,
    image: HTMLImageElement,
    x: number,
    y: number,
    w: number,
    h: number,
  ): void {
    if (!image.complete || !image.naturalWidth || !image.naturalHeight) return;
    const scale = Math.min(w / image.naturalWidth, h / image.naturalHeight);
    const dw = image.naturalWidth * scale;
    const dh = image.naturalHeight * scale;
    ctx.drawImage(image, x + (w - dw) / 2, y + (h - dh) / 2, dw, dh);
  }

  /** Une tuile de participant, identique à l’écran : caméra locale, sinon avatar + nom + état du micro. */
  private drawTile(
    ctx: CanvasRenderingContext2D,
    p: Participant,
    x: number,
    y: number,
    w: number,
    h: number,
  ): void {
    const camera = p.isLocal
      ? this.cameraStream()
      : (p.cameraOn ? this.remoteStreams().get(p.id) ?? null : null);
    const speaking = p.isLocal && this.micLevel() > 12;
    const small = h < 150;

    ctx.save();
    ctx.beginPath();
    ctx.roundRect(x, y, w, h, 12);
    ctx.fillStyle = p.cameraOn && !camera ? '#1b2e50' : '#13213b';
    ctx.fill();
    ctx.clip();

    const video = camera ? this.recordingVideo(p.isLocal ? 'camera' : `camera:${p.id}`, camera) : null;
    if (video && video.readyState >= 2 && video.videoWidth) {
      // Remplit la tuile (rognage centré), sans effet miroir : c’est l’image que voient les autres.
      const scale = Math.max(w / video.videoWidth, h / video.videoHeight);
      const dw = video.videoWidth * scale;
      const dh = video.videoHeight * scale;
      ctx.drawImage(video, x + (w - dw) / 2, y + (h - dh) / 2, dw, dh);
    } else {
      const radius = Math.max(22, Math.min(64, Math.min(w, h) * 0.2));
      const cx = x + w / 2;
      const cy = y + h / 2 - (small ? 4 : 12);
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = p.isLocal ? '#d6a100' : '#3b82f6';
      ctx.beginPath();
      ctx.arc(cx, cy, radius, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#fff';
      ctx.font = `700 ${Math.round(radius * 0.6)}px system-ui, sans-serif`;
      ctx.fillText(p.initials, cx, cy);
      if (!small) {
        ctx.fillStyle = 'rgb(255 255 255 / 55%)';
        ctx.font = '500 13px system-ui, sans-serif';
        ctx.fillText(
          p.isLocal || !p.cameraOn ? 'Caméra désactivée' : 'Vidéo simulée',
          cx,
          cy + radius + 22,
        );
      }
    }

    // Main levée / réaction.
    if (p.handUp) {
      ctx.fillStyle = 'rgb(214 161 0 / 92%)';
      ctx.fillRect(x + 10, y + 10, 118, 24);
      ctx.fillStyle = '#0b1426';
      ctx.font = '700 12px system-ui, sans-serif';
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.fillText('✋ Main levée', x + 18, y + 22);
    }
    if (p.isLocal && this.reaction()) {
      ctx.font = '36px system-ui, sans-serif';
      ctx.textAlign = 'right';
      ctx.textBaseline = 'top';
      ctx.fillText(this.reaction(), x + w - 12, y + 10);
    }

    // Légende : état du micro + nom.
    ctx.font = `600 ${small ? 12 : 14}px system-ui, sans-serif`;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    const label = this.fitText(
      ctx,
      p.name + (p.isLocal ? ' (vous)' : ''),
      Math.max(40, w - 64),
    );
    const barW = ctx.measureText(label).width + 40;
    const barH = small ? 22 : 26;
    const by = y + h - barH - 8;
    ctx.fillStyle = 'rgb(11 20 38 / 72%)';
    ctx.beginPath();
    ctx.roundRect(x + 8, by, barW, barH, 6);
    ctx.fill();
    ctx.fillStyle = p.micOn ? '#22c55e' : '#ef4444';
    ctx.beginPath();
    ctx.arc(x + 20, by + barH / 2, 5, 0, Math.PI * 2);
    ctx.fill();
    if (!p.micOn) {
      ctx.strokeStyle = '#fff';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(x + 17, by + barH / 2 + 3);
      ctx.lineTo(x + 23, by + barH / 2 - 3);
      ctx.stroke();
    }
    ctx.fillStyle = '#fff';
    ctx.fillText(label, x + 32, by + barH / 2 + 1);
    ctx.restore();

    // Bordure : verte quand la personne parle, dorée pour la tuile mise en avant.
    ctx.save();
    ctx.lineWidth = 2;
    ctx.strokeStyle = speaking
      ? '#22c55e'
      : this.pinnedId() === p.id
        ? '#d6a100'
        : 'rgb(255 255 255 / 8%)';
    ctx.beginPath();
    ctx.roundRect(x, y, w, h, 12);
    ctx.stroke();
    ctx.restore();
  }

  private fitText(
    ctx: CanvasRenderingContext2D,
    text: string,
    maxWidth: number,
  ): string {
    if (ctx.measureText(text).width <= maxWidth) return text;
    let cut = text;
    while (cut.length > 1 && ctx.measureText(cut + '…').width > maxWidth)
      cut = cut.slice(0, -1);
    return cut + '…';
  }

  private releaseRecordingResources(): void {
    this.stopRecordingTicker();
    this.recAudio?.mic?.disconnect();
    this.recAudio?.screen?.source.disconnect();
    this.recAudio?.remotes.forEach(({ source }) => source.disconnect());
    void this.recAudio?.context.close().catch(() => undefined);
    this.recAudio = undefined;
    this.recVideos.forEach((video) => {
      video.pause();
      video.srcObject = null;
    });
    this.recVideos.clear();
    this.recordingBoardImage = undefined;
  }

  inviteRows() {
    const { meetingId, password, classId } = this.meeting;
    return [
      { label: 'Identifiant', value: meetingId ?? '', done: 'Identifiant copié.', empty: '—' },
      { label: 'Mot de passe', value: password ?? '', done: 'Mot de passe copié.',
        empty: classId ? 'Aucun : accès avec le compte de classe.' : 'Visible par l’animateur et le staff.' },
      { label: 'Lien d’invitation', value: inviteLinkOf(meetingId, password), done: 'Lien copié.', empty: '—' },
    ];
  }

  copyInvite(): Promise<void> {
    return this.copyText(inviteTextOf(this.meeting), 'Invitation copiée.');
  }

  async copyText(value: string, message: string): Promise<void> {
    try {
      await navigator.clipboard.writeText(value);
      this.notify(message);
    } catch {
      this.notify('Copie impossible : sélectionnez le texte manuellement.');
    }
  }

  async toggleFullscreen(): Promise<void> {
    try {
      if (document.fullscreenElement) await document.exitFullscreen();
      else await this.host.nativeElement.requestFullscreen();
    } catch {
      this.notify('Plein écran indisponible.');
    }
  }

  requestLeave(): void {
    if (this.joined()) this.confirmLeave.set(true);
    else this.leave();
  }

  leave(): void {
    this.exitFullscreen();
    this.closed.emit();
  }

  endForAll(): void {
    if (!this.canEnd()) return;
    this.exitFullscreen();
    this.ended.emit();
  }

  private exitFullscreen(): void {
    if (document.fullscreenElement)
      void document.exitFullscreen().catch(() => undefined);
  }

  private async request(
    device: Device,
    open: () => Promise<MediaStream>,
  ): Promise<MediaStream | null> {
    if (this.pending.has(device)) return null;
    this.pending.add(device);
    this.deviceError.set('');
    const revocation = this.revoked[device];
    try {
      // Les API média sont limitées aux contextes sécurisés. Sans ce contrôle,
      // un site servi en HTTP affiche un message trompeur pour les trois fonctions.
      if (!window.isSecureContext) {
        throw new DOMException(
          'La caméra, le micro et le partage nécessitent HTTPS.',
          'SecurityError',
        );
      }
      if (device !== 'screen' && !navigator.mediaDevices?.getUserMedia) {
        throw new DOMException(
          'Les API caméra et micro sont indisponibles dans ce navigateur.',
          'NotSupportedError',
        );
      }
      if (device === 'screen' && !navigator.mediaDevices?.getDisplayMedia) {
        throw new DOMException(
          'Le partage d’écran est indisponible dans ce navigateur.',
          'NotSupportedError',
        );
      }
      const stream = await open();
      // L’utilisateur a pu quitter la salle pendant la demande d’autorisation.
      if (this.destroyed || revocation !== this.revoked[device]) {
        this.stopStream(stream);
        return null;
      }
      void this.refreshDevices();
      return stream;
    } catch (error: unknown) {
      const label =
        device === 'camera'
          ? 'à la caméra'
          : device === 'mic'
            ? 'au micro'
            : 'au partage d’écran';
      let message =
        'Accès ' + label + ' impossible. Vérifiez les autorisations du navigateur.';
      const name = error instanceof DOMException ? error.name : '';

      if (!window.isSecureContext || name === 'SecurityError') {
        message =
          'Caméra, micro et partage d’écran nécessitent une connexion HTTPS. ' +
          'Ouvrez la réunion avec une adresse https:// (localhost est aussi autorisé).';
      } else if (name === 'NotFoundError') {
        message =
          device === 'screen'
            ? 'Aucun écran ou aucune fenêtre n’a été sélectionné.'
            : 'Aucun périphérique compatible n’a été trouvé.';
      } else if (name === 'NotReadableError' || name === 'TrackStartError') {
        message =
          'Le périphérique est déjà utilisé par une autre application ou un autre onglet.';
      } else if (name === 'OverconstrainedError') {
        if (device === 'camera') this.cameraId.set('');
        if (device === 'mic') this.micId.set('');
        message =
          'Le périphérique sélectionné n’est plus disponible. Choisissez-en un autre.';
      } else if (name === 'NotSupportedError') {
        message = 'Cette fonction n’est pas prise en charge par ce navigateur.';
      }

      // Annuler la boîte de dialogue de partage est une action normale.
      if (!this.destroyed && !(device === 'screen' && name === 'AbortError'))
        this.deviceError.set(message);
      return null;
    } finally {
      this.pending.delete(device);
    }
  }

  /** Demande du 1080p ; le navigateur retient la meilleure définition que la caméra sait fournir. */
  private videoConstraints(): MediaTrackConstraints {
    const id = this.cameraId();
    return {
      width: { ideal: 1920 },
      height: { ideal: 1080 },
      frameRate: { ideal: 30 },
      ...(id ? { deviceId: { ideal: id } } : {}),
    };
  }

  private constraint(id: string): MediaTrackConstraints | boolean {
    return id ? { deviceId: { ideal: id } } : true;
  }

  private async refreshDevices(): Promise<void> {
    try {
      const devices = (await navigator.mediaDevices.enumerateDevices()).filter(
        (d) => d.deviceId,
      );
      this.cameras.set(devices.filter((d) => d.kind === 'videoinput'));
      this.mics.set(devices.filter((d) => d.kind === 'audioinput'));
    } catch {
      this.cameras.set([]);
      this.mics.set([]);
    }
  }

  /** Remet l’interface à jour si le périphérique est débranché ou l’autorisation retirée. */
  private watchTrack(stream: MediaStream, onEnded: () => void): void {
    stream
      .getTracks()
      .forEach((track) => track.addEventListener('ended', onEnded));
  }

  private stopStream(stream: MediaStream | null): void {
    stream?.getTracks().forEach((track) => track.stop());
  }

  confirmStop(): void {
    this.stopScreen();
  }

  private stopScreen(): void {
    const stream = this.screenStream();
    if (!stream) return;
    this.stopStream(stream);
    this.screenStream.set(null);
    this.confirmStopShare.set(false);
    this.syncLocalStreams();
  }

  private syncLocalStreams(): void {
    const streams: MediaStream[] = [];
    const cam = this.cameraStream();
    const mic = this.micStream();
    const screen = this.screenStream();
    if (cam) streams.push(cam);
    if (mic) streams.push(mic);
    if (screen) streams.push(screen);
    this.roomSync.setLocalStreams(streams, screen);
  }

  private stopMic(): void {
    clearInterval(this.meterTimer);
    void this.audioContext?.close();
    this.audioContext = undefined;
    this.stopStream(this.micStream());
    this.micStream.set(null);
    this.micLevel.set(0);
  }

  private startMeter(stream: MediaStream): void {
    try {
      this.audioContext = new AudioContext();
      const analyser = this.audioContext.createAnalyser();
      analyser.fftSize = 256;
      this.audioContext.createMediaStreamSource(stream).connect(analyser);
      const data = new Uint8Array(analyser.frequencyBinCount);
      this.meterTimer = setInterval(() => {
        analyser.getByteFrequencyData(data);
        const average = data.reduce((sum, v) => sum + v, 0) / data.length;
        this.micLevel.set(Math.min(100, Math.round(average * 1.6)));
      }, 100);
    } catch {
      this.micLevel.set(0);
    }
  }

  private stopRecording(): void {
    const recorder = this.recorder;
    this.recorder = undefined;
    this.recording.set(false);
    this.stopRecordingTicker();
    if (recorder && recorder.state !== 'inactive') recorder.stop();
    else this.releaseRecordingResources();
  }

  private notify(message: string): void {
    clearTimeout(this.toastTimer);
    this.toast.set(message);
    this.toastTimer = setTimeout(() => this.toast.set(''), 2600);
  }
}
