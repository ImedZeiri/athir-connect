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
import { canModerateTarget, isModerator, ModerationAction, ModerationCommand } from './meeting-permissions';
import { RoomSyncService, RemoteParticipant } from '../../../core/services/room-sync.service';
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
  imports: [NgTemplateOutlet, MeetIconComponent, WhiteboardComponent, MeetingAttachmentsComponent],
  template: `
    <main class="room">
      <header class="room-header">
        <div class="title">
          <button type="button" class="head-btn" (click)="requestLeave()" aria-label="Retour aux réunions" title="Retour">
            <app-meet-icon name="back" />
          </button>
          <div class="title-text">
            <h1>{{ meeting.title }}</h1>
            <p><span class="online-dot"></span>{{ meeting.host }} · {{ joined() ? participants().length + ' dans la salle' : 'Préparation' }}</p>
          </div>
        </div>
        <div class="head-actions">
          @if (recording()) {
            <span class="rec-pill"><span></span> REC {{ clock(recordSeconds()) }}</span>
          }
          @if (joined()) {
            <span class="timer" title="Temps passé dans la salle"><app-meet-icon name="clock" />{{ clock(seconds()) }}</span>
          }
          <button type="button" class="head-btn" (click)="copyInvite()" title="Copier l’invitation"><app-meet-icon name="copy" /><span class="label">Inviter</span></button>
          <button type="button" class="head-btn" (click)="toggleFullscreen()" [attr.aria-pressed]="fullscreen()" [title]="fullscreen() ? 'Quitter le plein écran (F)' : 'Plein écran (F)'">
            <app-meet-icon [name]="fullscreen() ? 'fullExit' : 'full'" /><span class="label">{{ fullscreen() ? 'Réduire' : 'Plein écran' }}</span>
          </button>
          <button type="button" class="head-btn" (click)="openSettings()" aria-label="Réglages audio et vidéo" title="Réglages"><app-meet-icon name="settings" /></button>
          <button type="button" class="head-btn help" (click)="showHelp.set(true)" aria-label="Raccourcis clavier" title="Raccourcis"><app-meet-icon name="help" /></button>
        </div>
      </header>

      @if (deviceError()) {
        <p class="error" role="alert">
          <span>{{ deviceError() }}</span>
          <button type="button" (click)="deviceError.set('')" aria-label="Fermer le message"><app-meet-icon name="close" /></button>
        </p>
      }

      @if (!joined()) {
        <section class="lobby" aria-label="Préparation avant d’entrer">
          <div class="lobby-inner">
            <div class="preview">
              @if (cameraStream()) {
                <video [class.mirror]="mirror()" autoplay playsinline [muted]="true" [srcObject]="cameraStream()"></video>
              } @else {
                <span class="avatar big">{{ myInitials }}</span>
                <small>Caméra désactivée</small>
              }
              <div class="preview-controls">
                <button type="button" class="round" [class.off]="!micStream()" (click)="toggleMic()" [attr.aria-pressed]="!!micStream()" aria-label="Micro" title="Micro (M)">
                  <app-meet-icon [name]="micStream() ? 'mic' : 'micOff'" />
                </button>
                <button type="button" class="round" [class.off]="!cameraStream()" (click)="toggleCamera()" [attr.aria-pressed]="!!cameraStream()" aria-label="Caméra" title="Caméra (V)">
                  <app-meet-icon [name]="cameraStream() ? 'camera' : 'cameraOff'" />
                </button>
              </div>
            </div>
            <div class="lobby-card">
              <span class="kicker">Avant d’entrer</span>
              <h2>Prêt à rejoindre ?</h2>
              <p>Vérifiez votre image et votre son. Vous pourrez les modifier à tout moment.</p>
              <span class="meter-label">{{ micStream() ? 'Parlez pour tester le micro' : 'Micro désactivé' }}</span>
              <div class="meter" role="meter" aria-label="Niveau du micro" aria-valuemin="0" aria-valuemax="100" [attr.aria-valuenow]="micLevel()">
                <span [style.width.%]="micLevel()"></span>
              </div>
              <ng-container *ngTemplateOutlet="deviceFields" />
              <label class="check">
                <input type="checkbox" [checked]="startFullscreen()" (change)="startFullscreen.set(!startFullscreen())" />
                Ouvrir la réunion en plein écran
              </label>
              <button type="button" class="btn btn-primary join" (click)="join()">Rejoindre la réunion</button>
            </div>
          </div>
        </section>
      } @else {
        <div class="layout">
          <section class="main" aria-label="Salle de réunion">
            @if (whiteboardOpen()) {
              <app-whiteboard [meetingId]="meeting.id" [meetingTitle]="meeting.title" (closed)="whiteboardOpen.set(false)" />
            } @else {
              <div class="stage">
                @if (screenStream()) {
                  <div class="share">
                    <video autoplay playsinline [muted]="true" [srcObject]="screenStream()"></video>
                    <span>Votre écran partagé</span>
                    <button type="button" class="btn btn-danger" (click)="toggleScreen()">Arrêter le partage</button>
                  </div>
                } @else if (remoteScreenStream()) {
                  <div class="share">
                    <video autoplay playsinline [muted]="false" [srcObject]="remoteScreenStream()!"></video>
                    <span>Partage d'écran distant</span>
                  </div>
                }
                <div class="grid" [class]="'grid ' + layoutMode()" [style.--cols]="columns()" [style.--others]="participants().length - 1">
                  @for (p of participants(); track p.id) {
                    <article class="tile" [class.pinned]="pinnedId() === p.id" [class.speaking]="p.isLocal && micLevel() > 12" (dblclick)="togglePinned(p.id)">
                      @if (p.isLocal && cameraStream()) {
                        <video [class.mirror]="mirror()" autoplay playsinline [muted]="true" [srcObject]="cameraStream()"></video>
                      } @else if (!p.isLocal && remoteStreams().get(p.id)?.getVideoTracks()?.length) {
                        <video autoplay playsinline [muted]="false" [srcObject]="remoteStreams().get(p.id)!"></video>
                      } @else {
                        <div class="placeholder" [class.lit]="p.cameraOn">
                          <span class="avatar big">{{ p.initials }}</span>
                          <small>{{ (!p.isLocal && p.cameraOn) ? 'Connexion en cours…' : 'Caméra désactivée' }}</small>
                        </div>
                      }
                      @if (p.handUp) {
                        <span class="hand-badge"><app-meet-icon name="hand" /> Main levée</span>
                      }
                      @if (p.isLocal && reaction()) {
                        <span class="reaction" aria-live="polite">{{ reaction() }}</span>
                      }
                      <button type="button" class="pin" [class.active]="pinnedId() === p.id" (click)="togglePinned(p.id)"
                        [attr.aria-label]="(pinnedId() === p.id ? 'Détacher ' : 'Mettre en avant ') + p.name" title="Mettre en avant (ou double-clic)">
                        <app-meet-icon name="pin" />
                      </button>
                      <div class="caption" [class.muted]="!p.micOn">
                        <app-meet-icon [name]="p.micOn ? 'mic' : 'micOff'" role="img" [attr.aria-label]="p.micOn ? 'Micro actif' : 'Micro coupé'" />
                        <strong>{{ p.name }}{{ p.isLocal ? ' (vous)' : '' }}</strong>
                      </div>
                    </article>
                  }
                </div>
              </div>
            }
          </section>

          @if (panel(); as current) {
            <aside class="side" aria-label="Panneau latéral">
              <div class="side-head">
                <div class="tabs" role="tablist">
                  @for (tab of tabs; track tab.id) {
                    <button type="button" role="tab" [class.active]="current === tab.id" [attr.aria-selected]="current === tab.id" (click)="panel.set(tab.id)">{{ tab.label }}@if (tab.id === 'files' && attachmentCount()) { <span class="count">{{ attachmentCount() }}</span> }</button>
                  }
                </div>
                <button type="button" class="side-close" (click)="closePanel()" aria-label="Fermer le panneau" title="Fermer le panneau (Échap)">
                  <app-meet-icon name="close" />
                </button>
              </div>

              @switch (current) {
                @case ('people') {
                  <div class="panel">
                    <input class="field" type="search" placeholder="Rechercher un membre" aria-label="Rechercher un membre"
                      [value]="peopleQuery()" (input)="peopleQuery.set(value($event))" />
                    @if (canModerate()) {
                      <div class="row">
                        <button type="button" class="btn btn-soft" (click)="muteAll()" [disabled]="!liveMics()">Couper les micros</button>
                        <button type="button" class="btn btn-soft" (click)="stopAllCameras()" [disabled]="!liveCameras()">Couper les caméras</button>
                        <button type="button" class="btn btn-outline" (click)="lowerHands()" [disabled]="!handCount()">Baisser les mains</button>
                      </div>
                      <p class="hint">Vous pouvez couper un micro ou une caméra. Seul le participant peut les réactiver.</p>
                    }
                    <ul>
                      @for (p of visiblePeople(); track p.id) {
                        <li>
                          <span class="avatar">{{ p.initials }}<i></i></span>
                          <span class="person"><strong>{{ p.name }}</strong><small>{{ p.role }}{{ p.handUp ? ' · main levée' : '' }}</small></span>
                          @if (canModerate() && !p.isLocal) {
                            <button type="button" class="mini" [class.off]="!p.micOn" [disabled]="!p.micOn" (click)="disableGuest(p.id, 'disable-mic')"
                              [attr.aria-label]="p.micOn ? 'Couper le micro de ' + p.name : 'Micro de ' + p.name + ' coupé'"
                              [title]="p.micOn ? 'Couper le micro' : 'Micro coupé : seul le participant peut le réactiver'">
                              <app-meet-icon [name]="p.micOn ? 'mic' : 'micOff'" />
                            </button>
                            <button type="button" class="mini" [class.off]="!p.cameraOn" [disabled]="!p.cameraOn" (click)="disableGuest(p.id, 'disable-camera')"
                              [attr.aria-label]="p.cameraOn ? 'Couper la caméra de ' + p.name : 'Caméra de ' + p.name + ' coupée'"
                              [title]="p.cameraOn ? 'Couper la caméra' : 'Caméra coupée : seul le participant peut la réactiver'">
                              <app-meet-icon [name]="p.cameraOn ? 'camera' : 'cameraOff'" />
                            </button>
                            @if (p.handUp) {
                              <button type="button" class="mini" (click)="lowerHand(p.id)" [attr.aria-label]="'Baisser la main de ' + p.name" title="Baisser la main">
                                <app-meet-icon name="hand" />
                              </button>
                            }
                            <button type="button" class="mini danger" (click)="askRemove(p)" [attr.aria-label]="'Retirer ' + p.name" title="Retirer de la salle">
                              <app-meet-icon name="close" />
                            </button>
                          } @else {
                            <app-meet-icon [name]="p.micOn ? 'mic' : 'micOff'" role="img" [attr.aria-label]="p.micOn ? 'Micro actif' : 'Micro coupé'" />
                            <app-meet-icon [name]="p.cameraOn ? 'camera' : 'cameraOff'" role="img" [attr.aria-label]="p.cameraOn ? 'Caméra active' : 'Caméra coupée'" />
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
                    <p class="hint">Messages visibles uniquement par vous.</p>
                    <div class="messages" aria-live="polite">
                      @for (message of messages(); track message.id) {
                        <div class="bubble"><p>{{ message.text }}</p><time>{{ message.time }}</time></div>
                      } @empty {
                        <p class="empty">La conversation commence ici.</p>
                      }
                    </div>
                    <form class="composer" (submit)="send($event)">
                      <input class="field" type="text" placeholder="Écrire un message…" aria-label="Votre message" autocomplete="off"
                        [value]="draft()" (input)="draft.set(value($event))" />
                      <button type="submit" class="btn btn-primary" [disabled]="!draft().trim()" aria-label="Envoyer"><app-meet-icon name="send" /></button>
                    </form>
                  </div>
                }
                @case ('notes') {
                  <div class="panel">
                    <p class="hint">{{ notesStatus() }}</p>
                    <textarea class="field notes" placeholder="Points clés, décisions, tâches à suivre…" aria-label="Notes de réunion"
                      [value]="notes()" (input)="setNotes($event)"></textarea>
                    <button type="button" class="btn btn-soft" (click)="downloadNotes()" [disabled]="!notes().trim()">
                      <app-meet-icon name="download" /> Télécharger les notes
                    </button>
                  </div>
                }
                @case ('files') {
                  <app-meeting-attachments [meetingId]="meeting.id" [canModerate]="canModerate()" />
                }
              }
            </aside>
          }
        </div>

        <nav class="dock" aria-label="Commandes de la réunion">
          <div class="dock-group center">
            <button type="button" class="control" [class.off]="!micStream()" (click)="toggleMic()" [attr.aria-pressed]="!!micStream()" title="Micro (M)">
              <span class="orb"><app-meet-icon [name]="micStream() ? 'mic' : 'micOff'" /></span><small>Micro</small>
            </button>
            <button type="button" class="control" [class.off]="!cameraStream()" (click)="toggleCamera()" [attr.aria-pressed]="!!cameraStream()" title="Caméra (V)">
              <span class="orb"><app-meet-icon [name]="cameraStream() ? 'camera' : 'cameraOff'" /></span><small>Caméra</small>
            </button>
            <button type="button" class="control" [class.active]="screenStream()" (click)="toggleScreen()" [attr.aria-pressed]="!!screenStream()" title="Partager l’écran (S)">
              <span class="orb"><app-meet-icon name="screen" /></span><small>Partager</small>
            </button>
            @if (canModerate()) {
              <button type="button" class="control" [class.active]="whiteboardOpen()" (click)="toggleWhiteboard()" [attr.aria-pressed]="whiteboardOpen()" title="Tableau blanc (W)">
                <span class="orb"><app-meet-icon name="board" /></span><small>Tableau</small>
              </button>
            }
            <button type="button" class="control" [class.active]="handUp()" (click)="toggleHand()" [attr.aria-pressed]="handUp()" title="Lever la main (H)">
              <span class="orb"><app-meet-icon name="hand" /></span><small>Main</small>
            </button>
            <div class="reaction-wrap">
              <button type="button" class="control" [class.active]="reactionsOpen()" (click)="reactionsOpen.set(!reactionsOpen())" [attr.aria-expanded]="reactionsOpen()">
                <span class="orb"><app-meet-icon name="smile" /></span><small>Réagir</small>
              </button>
              @if (reactionsOpen()) {
                <div class="reaction-menu">
                  @for (emoji of emojis; track emoji) {
                    <button type="button" (click)="react(emoji)">{{ emoji }}</button>
                  }
                </div>
              }
            </div>
            @if (canModerate()) {
            <button type="button" class="control" [class.off]="recording()" (click)="toggleRecording()" [attr.aria-pressed]="recording()" title="Enregistrer la réunion (micro et caméra facultatifs)">
              <span class="orb"><app-meet-icon name="record" /></span><small>{{ recording() ? 'Arrêter' : 'Enregistrer' }}</small>
            </button>
            }
            <button type="button" class="control leave" (click)="requestLeave()">
              <span class="orb"><app-meet-icon name="leave" /></span><small>Quitter</small>
            </button>
          </div>
          <div class="dock-group panels">
            @for (tab of tabs; track tab.id) {
              <button type="button" class="control" [class.active]="panel() === tab.id" (click)="togglePanel(tab.id)" [attr.aria-pressed]="panel() === tab.id" [title]="tab.label + ' (' + tab.key + ')'">
                <span class="orb">
                  <app-meet-icon [name]="tab.icon" />
                  @if (tab.id === 'people') {
                    <b [class.alert]="handCount()">{{ participants().length }}</b>
                  }
                </span>
                <small>{{ tab.label }}</small>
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
                <option [value]="device.deviceId" [selected]="device.deviceId === cameraId()">{{ device.label || 'Caméra ' + ($index + 1) }}</option>
              }
            </select>
          </label>
        }
        @if (mics().length) {
          <label class="device">
            <span>Micro</span>
            <select (change)="selectDevice('mic', $event)">
              @for (device of mics(); track device.deviceId) {
                <option [value]="device.deviceId" [selected]="device.deviceId === micId()">{{ device.label || 'Micro ' + ($index + 1) }}</option>
              }
            </select>
          </label>
        }
      </ng-template>

      @if (showSettings()) {
        <div class="backdrop" (click)="showSettings.set(false)">
          <section class="dialog settings" role="dialog" aria-modal="true" aria-labelledby="settings-title" (click)="$event.stopPropagation()">
            <h2 id="settings-title">Réglages</h2>
            <ng-container *ngTemplateOutlet="deviceFields" />
            @if (!cameras().length && !mics().length) {
              <p>Activez la caméra ou le micro pour choisir un périphérique.</p>
            }
            <label class="check">
              <input type="checkbox" [checked]="mirror()" (change)="toggleMirror()" />
              Afficher ma vidéo en miroir
            </label>
            <div class="dialog-actions"><button type="button" class="btn btn-primary" (click)="showSettings.set(false)">Terminé</button></div>
          </section>
        </div>
      }
      @if (confirmLeave()) {
        <div class="backdrop" (click)="confirmLeave.set(false)">
          <section class="dialog" role="dialog" aria-modal="true" aria-labelledby="leave-title" (click)="$event.stopPropagation()">
            <span class="kicker">Réunion</span>
            <h2 id="leave-title">Quitter la salle ?</h2>
            <p>{{ recording() ? 'L’enregistrement en cours sera arrêté et téléchargé.' : canModerate() ? 'Votre tableau blanc est joint à la réunion et vos notes restent sauvegardées sur cet appareil.' : 'Vos notes restent sauvegardées sur cet appareil.' }}</p>
            <div class="dialog-actions">
              <button type="button" class="btn btn-outline" (click)="confirmLeave.set(false)">Rester</button>
              @if (canEnd()) {
                <button type="button" class="btn btn-danger-soft" (click)="endForAll()">Terminer la réunion</button>
              }
              <button type="button" class="btn btn-danger" (click)="leave()">Quitter</button>
            </div>
          </section>
        </div>
      }
      @if (removal(); as target) {
        <div class="backdrop" (click)="removal.set(null)">
          <section class="dialog" role="alertdialog" aria-modal="true" aria-labelledby="remove-title" (click)="$event.stopPropagation()">
            <h2 id="remove-title">Retirer {{ target.name }} ?</h2>
            <p>Cette personne sera sortie de la salle.</p>
            <div class="dialog-actions">
              <button type="button" class="btn btn-outline" (click)="removal.set(null)">Annuler</button>
              <button type="button" class="btn btn-danger" (click)="removeGuest(target.id)">Retirer</button>
            </div>
          </section>
        </div>
      }
      @if (showHelp()) {
        <div class="backdrop" (click)="showHelp.set(false)">
          <section class="dialog" role="dialog" aria-modal="true" aria-labelledby="help-title" (click)="$event.stopPropagation()">
            <h2 id="help-title">Raccourcis clavier</h2>
            <dl>
              @for (shortcut of shortcuts; track shortcut.key) {
                <div><dt><kbd>{{ shortcut.key }}</kbd></dt><dd>{{ shortcut.label }}</dd></div>
              }
            </dl>
            <div class="dialog-actions"><button type="button" class="btn btn-primary" (click)="showHelp.set(false)">Fermer</button></div>
          </section>
        </div>
      }
      @if (toast()) {
        <div class="toast" role="status">{{ toast() }}</div>
      }
    </main>
  `,
  styles: [
    MEETING_THEME,
    `
      :host { display: block; background: var(--navy-deep); }
      .room { position: fixed; z-index: 1200; inset: 0; display: flex; height: 100vh; height: 100dvh; flex-direction: column; gap: 7px; padding: 7px 9px; overflow: hidden; background: var(--navy-deep); color: var(--ink); }
      .room-header { display: flex; flex: 0 0 auto; align-items: center; justify-content: space-between; gap: 8px; min-height: 36px; color: #fff; }
      .title, .head-actions { display: flex; align-items: center; gap: 8px; }
      .title { min-width: 0; }
      .title-text { min-width: 0; }
      .head-actions { flex: 0 0 auto; gap: 5px; }
      h1 { margin: 0; overflow: hidden; font-size: .88rem; letter-spacing: -.01em; text-overflow: ellipsis; white-space: nowrap; }
      .title p { display: flex; align-items: center; gap: 6px; margin: 1px 0 0; overflow: hidden; color: rgb(255 255 255 / 68%); font-size: .66rem; white-space: nowrap; }
      .online-dot { width: 7px; height: 7px; flex: 0 0 7px; border-radius: 50%; background: var(--online); }
      .head-btn { display: inline-flex; min-width: 30px; height: 30px; align-items: center; justify-content: center; gap: 5px; padding: 0 9px; border: 1px solid rgb(255 255 255 / 12%); border-radius: 8px; background: rgb(255 255 255 / 8%); color: #fff; font: inherit; font-size: .68rem; font-weight: 700; cursor: pointer; }
      .head-btn:hover { background: rgb(255 255 255 / 18%); }
      .timer, .rec-pill { display: inline-flex; height: 26px; align-items: center; gap: 6px; padding: 0 9px; border-radius: 999px; background: rgb(255 255 255 / 8%); font-size: .68rem; font-weight: 700; font-variant-numeric: tabular-nums; }
      .rec-pill { background: var(--danger); }
      .rec-pill span { width: 7px; height: 7px; border-radius: 50%; background: #fff; animation: blink 1.2s infinite; }
      .error { display: flex; flex: 0 0 auto; align-items: center; justify-content: space-between; gap: 10px; margin: 0; padding: 8px 12px; border-radius: 10px; background: var(--danger-soft); color: #991b1b; font-size: .76rem; }
      .error button { display: grid; padding: 4px; border: 0; background: none; color: inherit; cursor: pointer; }
      video { width: 100%; height: 100%; object-fit: cover; }
      video.mirror { transform: scaleX(-1); }

      .lobby { display: flex; min-height: 0; flex: 1; overflow-y: auto; }
      .lobby-inner { display: grid; width: min(860px, 100%); grid-template-columns: minmax(0, 1.7fr) minmax(280px, 1fr); align-items: center; gap: 14px; margin: auto; }
      .preview { position: relative; display: flex; aspect-ratio: 16 / 10; flex-direction: column; align-items: center; justify-content: center; gap: 8px; overflow: hidden; border: 1px solid rgb(255 255 255 / 10%); border-radius: 14px; background: radial-gradient(circle at 50% 40%, var(--navy-hover), var(--navy) 75%); color: rgb(255 255 255 / 72%); }
      .preview video { position: absolute; inset: 0; }
      .preview-controls { position: absolute; bottom: 11px; display: flex; gap: 9px; }
      .round { display: grid; width: 40px; height: 40px; place-items: center; border: 1px solid rgb(255 255 255 / 20%); border-radius: 50%; background: rgb(255 255 255 / 16%); color: #fff; cursor: pointer; backdrop-filter: blur(6px); }
      .round.off { border-color: transparent; background: var(--danger); }
      .round app-meet-icon { width: 17px; height: 17px; }
      .lobby-card { display: flex; flex-direction: column; gap: 8px; padding: 18px; border-radius: 14px; background: var(--surface); box-shadow: 0 24px 60px rgb(0 0 0 / 30%); }
      .lobby-card h2 { margin: 0; font-size: 1.05rem; letter-spacing: -.02em; }
      .lobby-card p { margin: 0; color: var(--muted); font-size: .72rem; line-height: 1.55; }
      .meter-label { margin-top: 2px; color: var(--ink-secondary); font-size: .66rem; font-weight: 700; }
      .meter { height: 6px; overflow: hidden; border-radius: 99px; background: var(--navy-tint); }
      .meter span { display: block; height: 100%; background: var(--online); transition: width 90ms linear; }
      .check { display: flex; align-items: center; gap: 7px; margin-top: 4px; color: var(--ink-secondary); font-size: .7rem; cursor: pointer; }
      .check input { width: 14px; height: 14px; accent-color: var(--navy); }
      .join { min-height: 36px; margin-top: 4px; font-size: .75rem; }

      .layout { position: relative; display: flex; min-height: 0; flex: 1; gap: 7px; }
      .main { display: flex; min-width: 0; min-height: 0; flex: 1; flex-direction: column; }
      app-whiteboard { display: flex; min-height: 0; flex: 1; flex-direction: column; }
      .stage { display: flex; min-height: 0; flex: 1; flex-direction: column; gap: 7px; }
      .share { position: relative; min-height: 0; flex: 1; overflow: hidden; border-radius: 16px; background: #000; }
      .share video { position: absolute; inset: 0; object-fit: contain; }
      .share span { position: absolute; left: 12px; top: 12px; padding: 6px 11px; border-radius: 9px; background: rgb(11 20 38 / 82%); color: #fff; font-size: .74rem; }
      .share .btn { position: absolute; right: 12px; top: 12px; }
      .grid { display: grid; min-height: 0; flex: 1; gap: 7px; overflow: auto; }
      .grid.gallery { grid-template-columns: repeat(var(--cols), minmax(0, 1fr)); grid-auto-rows: minmax(120px, 1fr); }
      .grid.focused { grid-template-columns: minmax(0, 1fr) clamp(130px, 18%, 210px); grid-template-rows: repeat(var(--others), minmax(84px, 1fr)); grid-auto-flow: row dense; }
      .grid.focused .tile { grid-column: 2; }
      .grid.focused .tile.pinned { grid-column: 1; grid-row: 1 / -1; }
      .grid.sharing { flex: 0 0 104px; grid-auto-flow: column; grid-auto-columns: 160px; justify-content: safe center; }
      .tile { position: relative; min-width: 0; min-height: 0; overflow: hidden; border: 1.5px solid rgb(255 255 255 / 6%); border-radius: 11px; background: var(--navy); transition: border-color 150ms ease; }
      .tile.pinned { border-color: var(--accent); }
      .tile.speaking { border-color: var(--online); }
      .tile video { position: absolute; inset: 0; }
      .placeholder { position: absolute; inset: 0; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 7px; color: rgb(255 255 255 / 60%); font-size: .68rem; }
      .placeholder.lit { background: radial-gradient(circle at 50% 42%, #2c4a77, var(--navy) 72%); }
      .avatar { position: relative; display: grid; width: 28px; height: 28px; flex: 0 0 auto; place-items: center; border-radius: 50%; background: var(--navy-tint); color: var(--navy); font-size: .6rem; font-weight: 800; }
      .avatar.big { width: 58px; height: 58px; border: 2px solid rgb(255 255 255 / 18%); background: linear-gradient(145deg, var(--navy-hover), var(--navy-deep)); color: #fff; font-size: .95rem; }
      .avatar i { position: absolute; right: -1px; bottom: 0; width: 8px; height: 8px; border: 2px solid #fff; border-radius: 50%; background: var(--online); }
      .grid.sharing .avatar.big, .grid.focused .tile:not(.pinned) .avatar.big { width: 44px; height: 44px; font-size: .8rem; }
      .grid.sharing .placeholder small, .grid.focused .tile:not(.pinned) .placeholder small { display: none; }
      .caption { position: absolute; left: 7px; bottom: 7px; display: flex; max-width: calc(100% - 20px); align-items: center; gap: 5px; padding: 4px 8px; border-radius: 7px; background: rgb(11 20 38 / 76%); color: #fff; font-size: .66rem; backdrop-filter: blur(6px); }
      .caption strong { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
      .caption.muted app-meet-icon { color: #fca5a5; }
      .pin { position: absolute; top: 7px; right: 7px; display: grid; width: 26px; height: 26px; place-items: center; border: 0; border-radius: 7px; background: rgb(11 20 38 / 70%); color: #fff; cursor: pointer; opacity: 0; transition: opacity 140ms ease; }
      .tile:hover .pin, .pin:focus-visible, .pin.active { opacity: 1; }
      .pin.active { background: var(--accent); }
      @media (hover: none) { .pin { opacity: 1; } }
      .hand-badge { position: absolute; top: 7px; left: 7px; display: inline-flex; align-items: center; gap: 5px; padding: 3px 8px; border-radius: 99px; background: #fef3c7; color: #92400e; font-size: .62rem; font-weight: 800; }
      .reaction { position: absolute; left: 50%; bottom: 46px; font-size: 2.6rem; animation: rise 2.4s ease-out forwards; }

      .side { display: flex; width: 280px; min-height: 0; flex: 0 0 280px; flex-direction: column; overflow: hidden; border-radius: 12px; background: var(--surface); animation: slide 180ms ease-out; }
      .side-head { display: flex; align-items: center; gap: 6px; padding: 6px; border-bottom: 1px solid var(--border); }
      .tabs { display: flex; flex: 1; gap: 2px; padding: 3px; border-radius: 9px; background: var(--navy-soft); }
      .tabs button { flex: 1; padding: 5px 4px; border: 0; border-radius: 7px; background: transparent; color: var(--ink-secondary); font: inherit; font-size: .68rem; font-weight: 700; cursor: pointer; }
      .tabs button.active { background: var(--navy); color: #fff; }
      .tabs .count { margin-left: 4px; padding: 0 5px; border-radius: 99px; background: var(--accent); color: #fff; font-size: .56rem; }
      .side-close { display: grid; width: 28px; height: 28px; flex: 0 0 28px; place-items: center; border: 0; border-radius: 8px; background: var(--navy-soft); color: var(--navy); cursor: pointer; }
      .side-close:hover { background: var(--navy-tint); }
      .panel { display: flex; min-height: 0; flex: 1; flex-direction: column; gap: 7px; padding: 8px; }
      .field { width: 100%; padding: 6px 9px; border: 1px solid var(--border); border-radius: 8px; background: var(--canvas); color: var(--ink); font: inherit; font-size: .72rem; }
      .row { display: flex; flex-wrap: wrap; gap: 5px; }
      .row .btn { flex: 1 1 auto; min-height: 28px; padding: 0 6px; font-size: .64rem; white-space: nowrap; }
      ul { min-height: 0; margin: 0; padding: 0; overflow-y: auto; list-style: none; }
      li { display: flex; align-items: center; gap: 6px; padding: 6px 1px; border-bottom: 1px solid var(--border-subtle); color: var(--muted); }
      .person { display: flex; min-width: 0; flex: 1; flex-direction: column; gap: 0; }
      .person strong { overflow: hidden; color: var(--ink); font-size: .72rem; text-overflow: ellipsis; white-space: nowrap; }
      .person small { font-size: .62rem; }
      .mini { display: grid; width: 25px; height: 25px; flex: 0 0 25px; place-items: center; padding: 0; border: 0; border-radius: 7px; background: var(--navy-soft); color: var(--navy); cursor: pointer; }
      .mini.off, .mini.danger { background: var(--danger-soft); color: var(--danger); }
      .mini:disabled { cursor: default; opacity: .65; }
      button:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
      .hint { margin: 0; color: var(--muted); font-size: .64rem; }
      .messages { display: flex; min-height: 0; flex: 1; flex-direction: column; gap: 8px; overflow-y: auto; }
      .bubble { align-self: flex-end; max-width: 88%; padding: 6px 9px; border-radius: 14px 14px 4px 14px; background: var(--navy); color: #fff; }
      .bubble p { margin: 0; font-size: .72rem; overflow-wrap: anywhere; }
      .bubble time { display: block; margin-top: 3px; font-size: .6rem; opacity: .7; text-align: right; }
      .empty { justify-content: center; margin: auto 0; color: var(--muted); font-size: .76rem; text-align: center; }
      .composer { display: flex; gap: 7px; }
      .notes { min-height: 0; flex: 1; resize: none; line-height: 1.6; }

      .dock { display: grid; flex: 0 0 auto; grid-template-columns: 1fr auto 1fr; align-items: center; gap: 8px; }
      .dock-group { display: flex; align-items: flex-start; gap: 3px; }
      .dock-group.center { grid-column: 2; }
      .dock-group.panels { grid-column: 3; justify-self: end; }
      .control { display: flex; width: 56px; flex-direction: column; align-items: center; gap: 3px; padding: 1px 0; border: 0; background: none; color: #fff; font: inherit; cursor: pointer; }
      .control small { color: rgb(255 255 255 / 72%); font-size: .59rem; font-weight: 650; white-space: nowrap; }
      .orb { position: relative; display: grid; width: 36px; height: 36px; place-items: center; border-radius: 11px; background: rgb(255 255 255 / 10%); transition: background 140ms ease, transform 140ms ease; }
      .orb app-meet-icon { width: 17px; height: 17px; }
      .control:hover .orb { background: rgb(255 255 255 / 20%); transform: translateY(-2px); }
      .control.active .orb { background: var(--accent); }
      .control.off .orb, .control.leave .orb { background: var(--danger); }
      .orb b { position: absolute; top: -5px; right: -5px; display: grid; min-width: 16px; height: 16px; place-items: center; padding: 0 4px; border: 2px solid var(--navy-deep); border-radius: 99px; background: var(--online); color: #062814; font-size: .56rem; }
      .orb b.alert { background: #fbbf24; color: #451a03; }
      .reaction-wrap { position: relative; display: flex; }
      .reaction-menu { position: absolute; z-index: 5; bottom: calc(100% + 10px); left: 50%; display: flex; gap: 3px; padding: 5px; transform: translateX(-50%); border-radius: 11px; background: #fff; box-shadow: 0 14px 34px rgb(0 0 0 / 35%); }
      .reaction-menu button { padding: 4px; border: 0; border-radius: 9px; background: none; font-size: 1.1rem; cursor: pointer; }
      .reaction-menu button:hover { background: var(--navy-soft); }
      .device { display: flex; flex-direction: column; gap: 3px; color: var(--ink-secondary); font-size: .68rem; font-weight: 700; }
      .device select { width: 100%; height: 30px; padding: 0 10px; border: 1px solid var(--border); border-radius: 8px; background: var(--canvas); color: var(--ink); font: inherit; font-weight: 500; }
      .settings { display: flex; flex-direction: column; gap: 9px; }
      .settings h2, .settings .dialog-actions { margin-block: 0; }
      .tile { animation: tile-in 260ms ease-out; }
      @keyframes tile-in { from { opacity: 0; transform: scale(.96); } }
      .toast { bottom: 78px; border: 1px solid rgb(255 255 255 / 14%); }

      dl { margin: 12px 0 0; }
      dl div { display: flex; align-items: center; gap: 12px; padding: 6px 0; border-bottom: 1px solid var(--border-subtle); font-size: .78rem; }
      dt { width: 84px; }
      dd { margin: 0; }
      kbd { padding: 3px 8px; border: 1px solid var(--border); border-radius: 6px; background: var(--canvas); font-size: .68rem; }
      @keyframes blink { 50% { opacity: .3; } }
      @keyframes slide { from { opacity: 0; transform: translateX(16px); } }
      @keyframes rise { 0% { opacity: 0; transform: translate(-50%, 20px) scale(.6); } 20% { opacity: 1; } 100% { opacity: 0; transform: translate(-50%, -90px) scale(1.2); } }

      @media (prefers-reduced-motion: reduce) { .tile, .side, .reaction, .rec-pill span { animation-duration: 1ms; animation-iteration-count: 1; } }

      @media (max-width: 1100px) {
        .dock { display: flex; flex-wrap: wrap; justify-content: center; }
        .head-btn .label { display: none; }
      }
      @media (max-width: 900px) {
        .side { position: absolute; z-index: 10; inset: 0 0 0 auto; width: min(340px, 100%); box-shadow: 0 20px 50px rgb(0 0 0 / 45%); }
        .lobby-inner { grid-template-columns: minmax(0, 1fr); max-width: 560px; gap: 14px; }
        .lobby-card { padding: 20px; }
      }
      @media (max-width: 600px) {
        .room { gap: 6px; padding: 6px; }
        .timer, .head-btn.help { display: none; }
        .head-btn { padding: 0 7px; }
        h1 { font-size: .8rem; }
        .grid.gallery { grid-template-columns: repeat(2, minmax(0, 1fr)); }
        .grid.focused { display: flex; flex-direction: column; }
        .grid.focused .tile { flex: 0 0 92px; }
        .grid.focused .tile.pinned { flex: 0 0 60%; order: -1; }
        .avatar.big { width: 44px; height: 44px; font-size: .8rem; }
        .dock, .dock-group { gap: 4px; }
        .dock-group.center { flex-wrap: wrap; justify-content: center; }
        .control { width: 40px; }
        .control small { display: none; }
        .dock-group.panels { width: 100%; justify-content: center; }
        .toast { bottom: 104px; }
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
  readonly attachmentCount = computed(() => this.attachments.count(this.meeting.id));
  readonly canModerate = computed(() => isModerator(this.role()));
  readonly canEnd = computed(() => this.role() === 'manager');
  readonly removal = signal<Participant | null>(null);

  readonly joined = signal(false);
  readonly cameraStream = signal<MediaStream | null>(null);
  readonly micStream = signal<MediaStream | null>(null);
  readonly screenStream = signal<MediaStream | null>(null);
  readonly micLevel = signal(0);
  readonly deviceError = signal('');
  readonly recording = signal(false);
  readonly recordSeconds = signal(0);
  readonly seconds = signal(0);

  readonly guests = this.roomSync.participants;
  readonly remoteStreams = this.roomSync.remoteStreams;
  readonly remoteScreenStream = this.roomSync.remoteScreenStream;
  readonly handUp = signal(false);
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
    ...this.roomSync.participants().map(p => ({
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
  readonly liveMics = computed(() => this.roomSync.participants().filter((g) => g.micOn).length);
  readonly liveCameras = computed(() => this.roomSync.participants().filter((g) => g.cameraOn).length);
  readonly handCount = computed(() => this.participants().filter((p) => p.handUp).length);
  readonly layoutMode = computed(() => {
    if (this.screenStream()) return 'sharing';
    return this.pinnedId() && this.participants().length > 1 ? 'focused' : 'gallery';
  });
  readonly columns = computed(() => {
    const count = this.participants().length;
    return count <= 1 ? 1 : count <= 4 ? 2 : 3;
  });

  readonly panel = signal<Panel | null>(window.innerWidth > 900 ? 'people' : null);
  readonly fullscreen = signal(false);
  readonly startFullscreen = signal(true);
  readonly pinnedId = signal<string | null>(null);
  readonly whiteboardOpen = signal(false);
  readonly reactionsOpen = signal(false);
  readonly reaction = signal('');
  readonly messages = this.roomSync.messages;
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
    { key: 'W', label: 'Ouvrir le tableau blanc (enseignant et manager)' },
    { key: 'H', label: 'Lever ou baisser la main' },
    { key: 'F', label: 'Plein écran' },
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
  private readonly revoked: Record<Device, number> = { camera: 0, mic: 0, screen: 0 };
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
  private recAudio?: { context: AudioContext; destination: MediaStreamAudioDestinationNode; mic?: MediaStreamAudioSourceNode };
  private readonly recVideos = new Map<'screen' | 'camera', HTMLVideoElement>();
  private recStartedAt = 0;
  /** Branche / débranche le micro dans l’enregistrement en cours, sans l’interrompre. */
  private moderationTimer?: ReturnType<typeof setInterval>;
  private readonly recMicSync = effect(() => {
    const mic = this.micStream();
    untracked(() => this.syncRecordingMic(mic));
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
    this.roomSync.connect(this.meeting.id, false, false);
    this.syncLocalStreams();
    // Charger les pièces jointes existantes et s'abonner aux mises à jour temps réel
    void this.attachments.loadForMeeting(this.meeting.id);
    // Surveiller les commandes de modération reçues
    this.moderationTimer = setInterval(() => {
      const event = this.roomSync.moderationEvent();
      if (!event) return;
      this.roomSync.moderationEvent.set(null);
      switch (event.action) {
        case 'disable-mic':
          if (this.micStream()) this.stopMic();
          this.notify('Votre micro a été coupé par un modérateur.');
          break;
        case 'disable-camera':
          this.stopStream(this.cameraStream());
          this.cameraStream.set(null);
          this.notify('Votre caméra a été coupée par un modérateur.');
          break;
        case 'lower-hand':
          this.handUp.set(false);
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
      if (this.showHelp() || this.confirmLeave() || this.reactionsOpen() || this.showSettings() || this.removal()) {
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
    if (event.repeat || event.ctrlKey || event.metaKey || event.altKey || isTypingTarget(event.target)) return;
    if (this.showHelp() || this.confirmLeave() || this.showSettings() || this.removal()) return;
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
      case 'm': void this.toggleMic(); break;
      case 'v': void this.toggleCamera(); break;
      case 's': void this.toggleScreen(); break;
      case 'w': this.toggleWhiteboard(); break;
      case 'h': this.toggleHand(); break;
      case 'p': this.togglePanel('people'); break;
      case 'c': this.togglePanel('chat'); break;
      case 'n': this.togglePanel('notes'); break;
      case 'j': this.togglePanel('files'); break;
    }
  }

  value(event: Event): string {
    return (event.target as HTMLInputElement).value;
  }

  clock(total: number): string {
    const pad = (n: number) => String(n).padStart(2, '0');
    const hours = Math.floor(total / 3600);
    return (hours ? hours + ':' : '') + pad(Math.floor(total / 60) % 60) + ':' + pad(total % 60);
  }

  @HostListener('document:click', ['$event'])
  onDocumentClick(event: Event): void {
    if (this.reactionsOpen() && !(event.target as Element).closest?.('.reaction-wrap')) {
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
    if (this.startFullscreen() && !document.fullscreenElement) void this.toggleFullscreen();
    this.joined.set(true);
    // Rejoindre la room WebSocket avec l'état initial
    this.roomSync.connect(this.meeting.id, !!this.cameraStream(), !!this.micStream());
    this.syncLocalStreams();
    const start = Date.now();
    this.clockTimer = setInterval(() => {
      this.seconds.set(Math.floor((Date.now() - start) / 1000));
      this.recordSeconds.set(this.recording() ? Math.floor((Date.now() - this.recStartedAt) / 1000) : 0);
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
    const stream = await this.request('camera', () => navigator.mediaDevices.getUserMedia({ video: this.videoConstraints() }));
    if (!stream) return;
    this.watchTrack(stream, () => {
      if (this.cameraStream() === stream) { this.cameraStream.set(null); if (this.joined()) this.roomSync.updateState({ cameraOn: false }); this.syncLocalStreams(); }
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
    const stream = await this.request('mic', () => navigator.mediaDevices.getUserMedia({ audio: this.constraint(this.micId()) }));
    if (!stream) return;
    this.watchTrack(stream, () => {
      if (this.micStream() === stream) { this.stopMic(); if (this.joined()) this.roomSync.updateState({ micOn: false }); this.syncLocalStreams(); }
    });
    this.micStream.set(stream);
    this.startMeter(stream);
    if (this.joined()) this.roomSync.updateState({ micOn: true });
    this.syncLocalStreams();
  }

  async toggleScreen(): Promise<void> {
    const active = this.screenStream();
    if (active) {
      this.stopScreen();
      return;
    }
    const stream = await this.request('screen', () => navigator.mediaDevices.getDisplayMedia({ video: { width: { ideal: 2560 }, height: { ideal: 1440 }, frameRate: { ideal: 30 } } }));
    if (!stream) return;
    const screenTrack = stream.getVideoTracks()[0];
    if (screenTrack && 'contentHint' in screenTrack) screenTrack.contentHint = 'detail';
    screenTrack?.addEventListener('ended', () => { this.stopScreen(); });
    this.screenStream.set(stream);
    this.whiteboardOpen.set(false);
    this.syncLocalStreams();
  }

  toggleWhiteboard(): void {
    if (!this.canModerate()) return;
    this.whiteboardOpen.update((open) => !open);
  }

  toggleHand(): void {
    this.handUp.update((up) => !up);
    this.roomSync.updateState({ handUp: !this.handUp() });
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
    this.disableAll('disable-mic', 'Tous les micros des participants sont coupés.');
  }

  stopAllCameras(): void {
    this.disableAll('disable-camera', 'Toutes les caméras des participants sont coupées.');
  }

  lowerHand(id: string): void {
    if (!this.canModerate()) return;
    this.roomSync.sendModeration('lower-hand', id);
  }

  lowerHands(): void {
    if (!this.canModerate()) return;
    this.handUp.set(false);
    this.roomSync.participants().filter((g) => g.handUp).forEach((g) => this.lowerHand(g.socketId));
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
  receiveModeration(command: ModerationCommand, sender: { id: string; role: string }): void {
    if (command.targetId !== 'local' || !canModerateTarget(sender.role, sender.id, command)) return;
    switch (command.action) {
      case 'disable-mic':
        this.revoked.mic++;
        if (this.micStream()) this.stopMic();
        this.notify('Votre micro a été coupé par un modérateur. Vous seul pouvez le réactiver.');
        break;
      case 'disable-camera':
        this.revoked.camera++;
        this.stopStream(this.cameraStream());
        this.cameraStream.set(null);
        this.notify('Votre caméra a été coupée par un modérateur. Vous seul pouvez la réactiver.');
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

  private disableAll(action: 'disable-mic' | 'disable-camera', message: string): void {
    if (!this.canModerate()) return;
    const field = action === 'disable-mic' ? 'micOn' : 'cameraOn';
    this.roomSync.participants().filter((g) => g[field as keyof typeof g]).forEach((g) => this.disableGuest(g.socketId, action));
    this.notify(message);
  }

  private updateGuests(_match: (g: Participant) => boolean, _patch: Partial<Participant>): void {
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
      writeStorage(this.notesKey, this.notes()) ? 'Notes sauvegardées sur cet appareil.' : 'Sauvegarde impossible : téléchargez vos notes.',
    );
  }

  downloadNotes(): void {
    const url = URL.createObjectURL(new Blob([this.meeting.title + '\n\n' + this.notes()], { type: 'text/plain;charset=utf-8' }));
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
    if (typeof MediaRecorder === 'undefined' || typeof canvas.captureStream !== 'function') {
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
      this.recAudio = { context: audioContext, destination: audioContext.createMediaStreamDestination() };
      // Source silencieuse permanente : la piste audio produit des données dès la première seconde,
      // même sans micro, ce qui évite que le muxer attende l’audio avant d’écrire le début du fichier.
      const silence = audioContext.createGain();
      silence.gain.value = 0;
      const tone = audioContext.createOscillator();
      tone.connect(silence);
      silence.connect(this.recAudio.destination);
      tone.start();
      this.syncRecordingMic(this.micStream());
      this.recordSeconds.set(0);

      // Vidéo : une image est poussée à CHAQUE tick (requestFrame), même si la scène n’a pas changé
      // (personne sans caméra, pas de partage) ; sinon le navigateur n’émet presque aucune image au début.
      const videoStream = canvas.captureStream(0);
      const videoTrack = videoStream.getVideoTracks()[0] as CanvasCaptureMediaStreamTrack | undefined;
      const canPush = !!videoTrack && typeof videoTrack.requestFrame === 'function';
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
      const chunks: Blob[] = [];
      const recorder = new MediaRecorder(stream, {
        ...(mimeType ? { mimeType } : {}),
        videoBitsPerSecond: 12_000_000,
        audioBitsPerSecond: 192_000,
      });
      const fileBase = safeFileName(this.meeting.title) + '-enregistrement';
      recorder.ondataavailable = (e) => {
        if (e.data.size) chunks.push(e.data);
      };
      recorder.onstop = () => {
        if (!this.recorder) this.releaseRecordingResources();
        else void audioContext.close().catch(() => undefined);
        this.recording.set(!!this.recorder);
        if (!chunks.length) return;
        const type = recorder.mimeType || chunks[0].type;
        const blob = new Blob(chunks, { type });
        const ext = type.includes('mp4') ? '.mp4' : '.webm';
        const fileName = fileBase + ext;
        // Téléchargement local
        const url = URL.createObjectURL(blob);
        downloadFile(url, fileName);
        setTimeout(() => URL.revokeObjectURL(url), 1000);
        // Upload sur S3
        const file = new File([blob], fileName, { type });
        const durationSec = Math.round((Date.now() - this.recStartedAt) / 1000);
        void this.recordingsSvc.upload(file, this.meeting.title, this.meeting.meetingId, durationSec)
          .then(() => { if (!this.destroyed) this.notify('Enregistrement sauvegardé sur AWS S3.'); })
          .catch(() => { if (!this.destroyed) this.notify('Enregistrement téléchargé localement (upload S3 échoué).'); });
        if (!this.destroyed) this.notify('Enregistrement téléchargé sur cet appareil.');
      };
      recorder.start(1000);
      this.recorder = recorder;
      this.startRecordingTicker(tick);
      this.recording.set(true);
      if (!mimeType.startsWith('video/mp4')) {
        this.deviceError.set('Ce navigateur ne peut pas enregistrer en MP4 : le fichier sera en WebM. Utilisez une version récente de Chrome, Edge ou Safari.');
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
        new Blob(['let t;onmessage=(e)=>{clearInterval(t);if(e.data)t=setInterval(()=>postMessage(0),e.data);};'], { type: 'text/javascript' }),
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

  private recordingVideo(kind: 'screen' | 'camera', stream: MediaStream): HTMLVideoElement {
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

  private drawRecordingFrame(ctx: CanvasRenderingContext2D, w: number, h: number): void {
    ctx.fillStyle = '#0b1426';
    ctx.fillRect(0, 0, w, h);

    const people = this.participants();
    const screen = this.screenStream();
    const pinned = people.find((p) => p.id === this.pinnedId());
    const gap = 8;
    const side = 210;

    if (screen) {
      // Partage d’écran à gauche, participants en colonne à droite.
      this.drawVideoFit(ctx, this.recordingVideo('screen', screen), gap, gap, w - side - gap * 3, h - gap * 2);
      this.drawTileColumn(ctx, people, w - side - gap, gap, side, h - gap * 2, gap);
    } else if (pinned && people.length > 1) {
      // Participant mis en avant + les autres en colonne.
      const mainW = Math.round(w * 0.74);
      this.drawTile(ctx, pinned, gap, gap, mainW - gap * 1.5, h - gap * 2);
      this.drawTileColumn(ctx, people.filter((p) => p !== pinned), mainW + gap / 2, gap, w - mainW - gap * 1.5, h - gap * 2, gap);
    } else {
      // Galerie : mêmes colonnes que l’écran de la réunion.
      const cols = this.columns();
      const rows = Math.ceil(people.length / cols);
      const tw = (w - gap * (cols + 1)) / cols;
      const th = (h - gap * (rows + 1)) / rows;
      people.forEach((p, i) => {
        this.drawTile(ctx, p, gap + (i % cols) * (tw + gap), gap + Math.floor(i / cols) * (th + gap), tw, th);
      });
    }

    // Pastille REC + durée.
    const elapsed = this.clock(Math.floor((Date.now() - this.recStartedAt) / 1000));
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

  private drawTileColumn(ctx: CanvasRenderingContext2D, people: Participant[], x: number, y: number, w: number, h: number, gap: number): void {
    if (!people.length) return;
    const th = Math.min(Math.round((w * 9) / 16), (h - gap * (people.length - 1)) / people.length);
    people.forEach((p, i) => this.drawTile(ctx, p, x, y + i * (th + gap), w, th));
  }

  /** Vidéo ajustée (sans rognage) dans un rectangle ; rien n’est dessiné tant que la vidéo n’est pas prête. */
  private drawVideoFit(ctx: CanvasRenderingContext2D, video: HTMLVideoElement, x: number, y: number, w: number, h: number): void {
    if (video.readyState < 2 || !video.videoWidth) return;
    const scale = Math.min(w / video.videoWidth, h / video.videoHeight);
    const dw = video.videoWidth * scale;
    const dh = video.videoHeight * scale;
    ctx.drawImage(video, x + (w - dw) / 2, y + (h - dh) / 2, dw, dh);
  }

  /** Une tuile de participant, identique à l’écran : caméra locale, sinon avatar + nom + état du micro. */
  private drawTile(ctx: CanvasRenderingContext2D, p: Participant, x: number, y: number, w: number, h: number): void {
    const camera = p.isLocal ? this.cameraStream() : null;
    const speaking = p.isLocal && this.micLevel() > 12;
    const small = h < 150;

    ctx.save();
    ctx.beginPath();
    ctx.roundRect(x, y, w, h, 12);
    ctx.fillStyle = p.cameraOn && !camera ? '#1b2e50' : '#13213b';
    ctx.fill();
    ctx.clip();

    const video = camera ? this.recordingVideo('camera', camera) : null;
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
        ctx.fillText(p.isLocal || !p.cameraOn ? 'Caméra désactivée' : 'Vidéo simulée', cx, cy + radius + 22);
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
    const label = this.fitText(ctx, p.name + (p.isLocal ? ' (vous)' : ''), Math.max(40, w - 64));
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
    ctx.strokeStyle = speaking ? '#22c55e' : this.pinnedId() === p.id ? '#d6a100' : 'rgb(255 255 255 / 8%)';
    ctx.beginPath();
    ctx.roundRect(x, y, w, h, 12);
    ctx.stroke();
    ctx.restore();
  }

  private fitText(ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string {
    if (ctx.measureText(text).width <= maxWidth) return text;
    let cut = text;
    while (cut.length > 1 && ctx.measureText(cut + '…').width > maxWidth) cut = cut.slice(0, -1);
    return cut + '…';
  }

  private releaseRecordingResources(): void {
    this.stopRecordingTicker();
    this.recAudio?.mic?.disconnect();
    void this.recAudio?.context.close().catch(() => undefined);
    this.recAudio = undefined;
    this.recVideos.forEach((video) => {
      video.pause();
      video.srcObject = null;
    });
    this.recVideos.clear();
  }

  async copyInvite(): Promise<void> {
    const m = this.meeting;
    const text = [m.title, 'Identifiant : ' + (m.meetingId ?? '—'), this.canModerate() && m.password ? 'Mot de passe : ' + m.password : '']
      .filter(Boolean)
      .join('\n');
    try {
      await navigator.clipboard.writeText(text);
      this.notify('Invitation copiée.');
    } catch {
      this.notify('Copie impossible dans ce navigateur.');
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
    if (document.fullscreenElement) void document.exitFullscreen().catch(() => undefined);
  }

  private async request(device: Device, open: () => Promise<MediaStream>): Promise<MediaStream | null> {
    if (this.pending.has(device)) return null;
    this.pending.add(device);
    this.deviceError.set('');
    const revocation = this.revoked[device];
    try {
      const stream = await open();
      // L’utilisateur a pu quitter la salle pendant la demande d’autorisation.
      if (this.destroyed || revocation !== this.revoked[device]) {
        this.stopStream(stream);
        return null;
      }
      void this.refreshDevices();
      return stream;
    } catch {
      const label = device === 'camera' ? 'à la caméra' : device === 'mic' ? 'au micro' : 'au partage d’écran';
      if (!this.destroyed) this.deviceError.set('Accès ' + label + ' impossible. Vérifiez les autorisations du navigateur.');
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
      const devices = (await navigator.mediaDevices.enumerateDevices()).filter((d) => d.deviceId);
      this.cameras.set(devices.filter((d) => d.kind === 'videoinput'));
      this.mics.set(devices.filter((d) => d.kind === 'audioinput'));
    } catch {
      this.cameras.set([]);
      this.mics.set([]);
    }
  }

  /** Remet l’interface à jour si le périphérique est débranché ou l’autorisation retirée. */
  private watchTrack(stream: MediaStream, onEnded: () => void): void {
    stream.getTracks().forEach((track) => track.addEventListener('ended', onEnded));
  }

  private stopStream(stream: MediaStream | null): void {
    stream?.getTracks().forEach((track) => track.stop());
  }

  private stopScreen(): void {
    const stream = this.screenStream();
    if (!stream) return;
    this.stopStream(stream);
    this.screenStream.set(null);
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
    this.roomSync.setLocalStreams(streams);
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