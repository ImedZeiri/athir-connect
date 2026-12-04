import {
  Component,
  computed,
  ElementRef,
  EventEmitter,
  HostListener,
  inject,
  Input,
  OnDestroy,
  OnInit,
  Output,
  signal,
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


const DEMO_GUESTS: Omit<Participant, 'isLocal' | 'handUp'>[] = [
  { id: 'sonia', name: 'Sonia Mansouri', role: 'Enseignante', initials: 'SM', cameraOn: true, micOn: true },
  { id: 'yassine', name: 'Yassine Hamdi', role: 'Participant', initials: 'YH', cameraOn: false, micOn: true },
  { id: 'nour', name: 'Nour Ben Salah', role: 'Participant', initials: 'NB', cameraOn: true, micOn: false },
];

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
                }
                <div class="grid" [class]="'grid ' + layoutMode()" [style.--cols]="columns()" [style.--others]="participants().length - 1">
                  @for (p of participants(); track p.id) {
                    <article class="tile" [class.pinned]="pinnedId() === p.id" [class.speaking]="p.isLocal && micLevel() > 12" (dblclick)="togglePinned(p.id)">
                      @if (p.isLocal && cameraStream()) {
                        <video [class.mirror]="mirror()" autoplay playsinline [muted]="true" [srcObject]="cameraStream()"></video>
                      } @else {
                        <div class="placeholder" [class.lit]="p.cameraOn">
                          <span class="avatar big">{{ p.initials }}</span>
                          <small>{{ p.cameraOn ? 'Vidéo simulée' : 'Caméra désactivée' }}</small>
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
                        <button type="button" class="btn btn-soft" (click)="muteAll()">Couper tous les micros</button>
                        <button type="button" class="btn btn-outline" (click)="lowerHands()" [disabled]="!handCount()">Baisser les mains</button>
                      </div>
                    }
                    <ul>
                      @for (p of visiblePeople(); track p.id) {
                        <li>
                          <span class="avatar">{{ p.initials }}<i></i></span>
                          <span class="person"><strong>{{ p.name }}</strong><small>{{ p.role }}{{ p.handUp ? ' · main levée' : '' }}</small></span>
                          @if (canModerate() && !p.isLocal) {
                            <button type="button" class="mini" [class.off]="!p.micOn" (click)="toggleGuest(p.id, 'micOn')" [attr.aria-label]="(p.micOn ? 'Couper le micro de ' : 'Réactiver le micro de ') + p.name">
                              <app-meet-icon [name]="p.micOn ? 'mic' : 'micOff'" />
                            </button>
                            <button type="button" class="mini" [class.off]="!p.cameraOn" (click)="toggleGuest(p.id, 'cameraOn')" [attr.aria-label]="(p.cameraOn ? 'Couper la caméra de ' : 'Réactiver la caméra de ') + p.name">
                              <app-meet-icon [name]="p.cameraOn ? 'camera' : 'cameraOff'" />
                            </button>
                            <button type="button" class="mini danger" (click)="removeGuest(p.id)" [attr.aria-label]="'Retirer ' + p.name" title="Retirer">
                              <app-meet-icon name="close" />
                            </button>
                          } @else {
                            <app-meet-icon [name]="p.micOn ? 'mic' : 'micOff'" />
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
            <button type="button" class="control" [class.active]="whiteboardOpen()" (click)="toggleWhiteboard()" [attr.aria-pressed]="whiteboardOpen()" title="Tableau blanc (W)">
              <span class="orb"><app-meet-icon name="board" /></span><small>Tableau</small>
            </button>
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
            <button type="button" class="control" [class.off]="recording()" (click)="toggleRecording()" [attr.aria-pressed]="recording()">
              <span class="orb"><app-meet-icon name="record" /></span><small>{{ recording() ? 'Arrêter' : 'Enregistrer' }}</small>
            </button>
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
            <p>{{ recording() ? 'L’enregistrement en cours sera arrêté et téléchargé.' : 'Votre tableau blanc est joint à la réunion et vos notes restent sauvegardées sur cet appareil.' }}</p>
            <div class="dialog-actions">
              <button type="button" class="btn btn-outline" (click)="confirmLeave.set(false)">Rester</button>
              @if (role() === 'manager') {
                <button type="button" class="btn btn-danger-soft" (click)="endForAll()">Terminer la réunion</button>
              }
              <button type="button" class="btn btn-danger" (click)="leave()">Quitter</button>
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
      .tile { position: relative; min-width: 0; min-height: 0; overflow: hidden; border: 2px solid rgb(255 255 255 / 6%); border-radius: 11px; background: var(--navy); transition: border-color 150ms ease; border-width: 1.5px; border-style: solid; }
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
      .row { display: flex; gap: 5px; }
      .row .btn { flex: 1 1 auto; padding: 0 6px; font-size: .64rem; white-space: nowrap; }
      ul { min-height: 0; margin: 0; padding: 0; overflow-y: auto; list-style: none; }
      li { display: flex; align-items: center; gap: 6px; padding: 6px 1px; border-bottom: 1px solid var(--border-subtle); color: var(--muted); }
      .person { display: flex; min-width: 0; flex: 1; flex-direction: column; gap: 0; }
      .person strong { overflow: hidden; color: var(--ink); font-size: .72rem; text-overflow: ellipsis; white-space: nowrap; }
      .person small { font-size: .62rem; }
      .mini { display: grid; width: 25px; height: 25px; flex: 0 0 25px; place-items: center; padding: 0; border: 0; border-radius: 7px; background: var(--navy-soft); color: var(--navy); cursor: pointer; }
      .mini.off, .mini.danger { background: var(--danger-soft); color: var(--danger); }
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

  private readonly auth = inject(AuthService);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);

  private readonly attachments = inject(MeetingAttachmentsService);
  readonly role = this.auth.role;
  readonly attachmentCount = computed(() => this.attachments.count(this.meeting.id));
  readonly canModerate = computed(() => this.role() === 'teacher' || this.role() === 'manager');

  readonly joined = signal(false);
  readonly cameraStream = signal<MediaStream | null>(null);
  readonly micStream = signal<MediaStream | null>(null);
  readonly screenStream = signal<MediaStream | null>(null);
  readonly micLevel = signal(0);
  readonly deviceError = signal('');
  readonly recording = signal(false);
  readonly recordSeconds = signal(0);
  readonly seconds = signal(0);

  readonly guests = signal<Participant[]>([]);
  readonly handUp = signal(false);
  readonly participants = computed<Participant[]>(() => [
    {
      id: 'local',
      name: this.myName,
      role: 'Vous',
      initials: this.myInitials,
      isLocal: true,
      cameraOn: !!this.cameraStream(),
      micOn: !!this.micStream(),
      handUp: this.handUp(),
    },
    ...this.guests(),
  ]);
  readonly peopleQuery = signal('');
  readonly visiblePeople = computed(() => {
    const query = this.peopleQuery().trim().toLocaleLowerCase();
    return this.participants().filter((p) => !query || p.name.toLocaleLowerCase().includes(query));
  });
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
  readonly messages = signal<RoomMessage[]>([]);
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
    { key: 'W', label: 'Ouvrir le tableau blanc' },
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
  private destroyed = false;
  private clockTimer?: ReturnType<typeof setInterval>;
  private toastTimer?: ReturnType<typeof setTimeout>;
  private reactionTimer?: ReturnType<typeof setTimeout>;
  private meterTimer?: ReturnType<typeof setInterval>;
  private audioContext?: AudioContext;
  private recorder?: MediaRecorder;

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
    this.guests.set(DEMO_GUESTS.map((guest) => ({ ...guest, isLocal: false, handUp: false })));
    this.notes.set(readStorage(this.notesKey) ?? '');
  }

  ngOnDestroy(): void {
    this.destroyed = true;
    this.exitFullscreen();
    this.stopRecording();
    this.stopStream(this.cameraStream());
    this.stopStream(this.screenStream());
    this.stopMic();
    clearInterval(this.clockTimer);
    clearTimeout(this.toastTimer);
    clearTimeout(this.reactionTimer);
  }

  @HostListener('document:keydown', ['$event'])
  onKey(event: KeyboardEvent): void {
    if (event.key === 'Escape') {
      // Ferme d’abord la fenêtre ou le menu ouvert, puis le panneau latéral.
      if (this.showHelp() || this.confirmLeave() || this.reactionsOpen() || this.showSettings()) {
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
    if (this.showHelp() || this.confirmLeave() || this.showSettings()) return;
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
    // La demande de plein écran doit partir directement du clic.
    if (this.startFullscreen() && !document.fullscreenElement) void this.toggleFullscreen();
    this.joined.set(true);
    const start = Date.now();
    let recordStart = 0;
    this.clockTimer = setInterval(() => {
      this.seconds.set(Math.floor((Date.now() - start) / 1000));
      if (this.recording()) {
        recordStart ||= Date.now();
        this.recordSeconds.set(Math.floor((Date.now() - recordStart) / 1000));
      } else {
        recordStart = 0;
        this.recordSeconds.set(0);
      }
    }, 500);
  }

  async toggleCamera(): Promise<void> {
    const active = this.cameraStream();
    if (active) {
      this.stopRecordingIfUsing(active);
      this.stopStream(active);
      this.cameraStream.set(null);
      return;
    }
    const stream = await this.request('camera', () => navigator.mediaDevices.getUserMedia({ video: this.constraint(this.cameraId()) }));
    if (stream) this.cameraStream.set(stream);
  }

  async toggleMic(): Promise<void> {
    const active = this.micStream();
    if (active) {
      this.stopRecordingIfUsing(active);
      this.stopMic();
      return;
    }
    const stream = await this.request('mic', () => navigator.mediaDevices.getUserMedia({ audio: this.constraint(this.micId()) }));
    if (!stream) return;
    this.micStream.set(stream);
    this.startMeter(stream);
  }

  async toggleScreen(): Promise<void> {
    const active = this.screenStream();
    if (active) {
      this.stopScreen();
      return;
    }
    const stream = await this.request('screen', () => navigator.mediaDevices.getDisplayMedia({ video: true }));
    if (!stream) return;
    stream.getVideoTracks()[0]?.addEventListener('ended', () => this.stopScreen());
    this.screenStream.set(stream);
    this.whiteboardOpen.set(false);
  }

  toggleWhiteboard(): void {
    this.whiteboardOpen.update((open) => !open);
  }

  toggleHand(): void {
    this.handUp.update((up) => !up);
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

  toggleGuest(id: string, field: 'micOn' | 'cameraOn'): void {
    this.guests.update((list) => list.map((g) => (g.id === id ? { ...g, [field]: !g[field] } : g)));
  }

  removeGuest(id: string): void {
    this.guests.update((list) => list.filter((g) => g.id !== id));
    if (this.pinnedId() === id) this.pinnedId.set(null);
    this.notify('Participant retiré de la salle.');
  }

  muteAll(): void {
    this.guests.update((list) => list.map((g) => ({ ...g, micOn: false })));
    this.notify('Tous les micros des participants sont coupés.');
  }

  lowerHands(): void {
    this.handUp.set(false);
    this.guests.update((list) => list.map((g) => ({ ...g, handUp: false })));
  }

  send(event: Event): void {
    event.preventDefault();
    const text = this.draft().trim();
    if (!text) return;
    const time = new Date().toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
    this.messages.update((list) => [...list, { id: Date.now() + list.length, text, time }]);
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

  toggleRecording(): void {
    if (this.recording()) {
      this.stopRecording();
      return;
    }
    if (typeof MediaRecorder === 'undefined') {
      this.notify('Enregistrement non pris en charge par ce navigateur.');
      return;
    }
    const video = (this.screenStream() ?? this.cameraStream())?.getVideoTracks() ?? [];
    const tracks = [...video, ...(this.micStream()?.getAudioTracks() ?? [])];
    if (!tracks.length) {
      this.notify('Activez le micro, la caméra ou le partage avant d’enregistrer.');
      return;
    }
    try {
      const chunks: Blob[] = [];
      const recorder = new MediaRecorder(new MediaStream(tracks));
      const fileBase = safeFileName(this.meeting.title) + '-enregistrement';
      recorder.ondataavailable = (e) => {
        if (e.data.size) chunks.push(e.data);
      };
      recorder.onstop = () => {
        this.recording.set(false);
        if (!chunks.length) return;
        const type = recorder.mimeType || chunks[0].type;
        const url = URL.createObjectURL(new Blob(chunks, { type }));
        downloadFile(url, fileBase + (type.includes('mp4') ? '.mp4' : '.webm'));
        setTimeout(() => URL.revokeObjectURL(url), 1000);
        if (!this.destroyed) this.notify('Enregistrement téléchargé sur cet appareil.');
      };
      recorder.start(1000);
      this.recorder = recorder;
      this.recording.set(true);
    } catch {
      this.notify('Impossible de démarrer l’enregistrement.');
    }
  }

  async copyInvite(): Promise<void> {
    const m = this.meeting;
    const text = [m.title, 'Identifiant : ' + (m.meetingId ?? '—'), m.password ? 'Mot de passe : ' + m.password : '']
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
    try {
      const stream = await open();
      // L’utilisateur a pu quitter la salle pendant la demande d’autorisation.
      if (this.destroyed) {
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

  private stopStream(stream: MediaStream | null): void {
    stream?.getTracks().forEach((track) => track.stop());
  }

  private stopScreen(): void {
    const stream = this.screenStream();
    if (!stream) return;
    this.stopRecordingIfUsing(stream);
    this.stopStream(stream);
    this.screenStream.set(null);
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

  private stopRecordingIfUsing(stream: MediaStream): void {
    const ids = new Set(stream.getTracks().map((track) => track.id));
    if (this.recorder?.stream.getTracks().some((track) => ids.has(track.id))) this.stopRecording();
  }

  private stopRecording(): void {
    if (this.recorder && this.recorder.state !== 'inactive') this.recorder.stop();
    this.recorder = undefined;
    this.recording.set(false);
  }

  private notify(message: string): void {
    clearTimeout(this.toastTimer);
    this.toast.set(message);
    this.toastTimer = setTimeout(() => this.toast.set(''), 2600);
  }
}