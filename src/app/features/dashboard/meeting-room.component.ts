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
import { AuthService } from '../../core/services/auth.service';
import { Meeting } from '../../core/services/meetings.service';
import {
  downloadFile,
  isTypingTarget,
  MEETING_THEME,
  MeetIconComponent,
  readStorage,
  safeFileName,
  writeStorage,
} from './meetings-shared';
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

type Panel = 'people' | 'chat' | 'notes';
type Device = 'camera' | 'mic' | 'screen';

const DEMO_GUESTS: Omit<Participant, 'isLocal' | 'handUp'>[] = [
  { id: 'sonia', name: 'Sonia Mansouri', role: 'Enseignante', initials: 'SM', cameraOn: true, micOn: true },
  { id: 'yassine', name: 'Yassine Hamdi', role: 'Participant', initials: 'YH', cameraOn: false, micOn: true },
  { id: 'nour', name: 'Nour Ben Salah', role: 'Participant', initials: 'NB', cameraOn: true, micOn: false },
];

@Component({
  selector: 'app-meeting-room',
  standalone: true,
  imports: [MeetIconComponent, WhiteboardComponent],
  template: `
    <main class="room" [class.joined]="joined()" [class.is-full]="isFullscreen()">
      <header class="room-header">
        <div class="title">
          <button type="button" class="head-btn" (click)="requestLeave()" aria-label="Retour aux réunions" title="Retour">
            <app-meet-icon name="back" />
          </button>
          <div>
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
          <button type="button" class="head-btn wide" (click)="copyInvite()"><app-meet-icon name="copy" /><span>Inviter</span></button>
          <button type="button" class="head-btn" (click)="toggleFullscreen()" [attr.aria-label]="isFullscreen() ? 'Quitter le plein écran' : 'Plein écran'" [title]="isFullscreen() ? 'Quitter le plein écran (F)' : 'Plein écran (F)'"><app-meet-icon [name]="isFullscreen() ? 'exitFull' : 'full'" /></button>
          <button type="button" class="head-btn" (click)="showHelp.set(true)" aria-label="Raccourcis clavier" title="Raccourcis"><app-meet-icon name="help" /></button>
        </div>
      </header>

      @if (!joined()) {
        <section class="lobby" aria-label="Préparation avant d’entrer">
          <div class="preview">
            @if (cameraStream()) {
              <video class="mirror" autoplay playsinline [muted]="true" [srcObject]="cameraStream()"></video>
            } @else {
              <span class="avatar big">{{ myInitials }}</span>
              <small>Caméra désactivée</small>
            }
            <div class="preview-controls">
              <button type="button" class="round" [class.off]="!micStream()" (click)="toggleMic()" [attr.aria-pressed]="!!micStream()" aria-label="Micro">
                <app-meet-icon [name]="micStream() ? 'mic' : 'micOff'" />
              </button>
              <button type="button" class="round" [class.off]="!cameraStream()" (click)="toggleCamera()" [attr.aria-pressed]="!!cameraStream()" aria-label="Caméra">
                <app-meet-icon [name]="cameraStream() ? 'camera' : 'cameraOff'" />
              </button>
            </div>
          </div>
          <div class="lobby-card">
            <span class="kicker">Avant d’entrer</span>
            <h2>Prêt à rejoindre ?</h2>
            <p>Testez votre caméra et votre micro. Vous pouvez aussi entrer avec les deux coupés.</p>
            <span class="meter-label">Niveau du micro</span>
            <div class="meter" role="meter" aria-label="Niveau du micro" aria-valuemin="0" aria-valuemax="100" [attr.aria-valuenow]="micLevel()">
              <span [style.width.%]="micLevel()"></span>
            </div>
            @if (deviceError()) {
              <p class="error" role="alert">{{ deviceError() }}</p>
            }
            <button type="button" class="btn btn-primary join" (click)="join()">Rejoindre la réunion</button>
          </div>
        </section>
      } @else {
        <div class="layout" [class.no-side]="!sideOpen()">
          <section class="main" aria-label="Salle de réunion">
            @if (whiteboardOpen()) {
              <app-whiteboard [meetingId]="meeting.id" [meetingTitle]="meeting.title" (closed)="whiteboardOpen.set(false)" />
            } @else {
              <div class="stage">
                @if (screenStream()) {
                  <div class="share">
                    <video autoplay playsinline [muted]="true" [srcObject]="screenStream()"></video>
                    <span>Votre partage d’écran (aperçu local)</span>
                  </div>
                }
                <div class="grid" [class.focused]="pinnedId()" [class.compact]="screenStream()">
                  @for (p of participants(); track p.id) {
                    <article class="tile" [class.pinned]="pinnedId() === p.id" [class.local]="p.isLocal" [class.speaking]="p.isLocal && micLevel() > 18">
                      @if (p.isLocal && cameraStream()) {
                        <video class="mirror" autoplay playsinline [muted]="true" [srcObject]="cameraStream()"></video>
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
                        [attr.aria-label]="(pinnedId() === p.id ? 'Détacher ' : 'Mettre en avant ') + p.name" title="Mettre en avant">
                        <app-meet-icon name="pin" />
                      </button>
                      <div class="caption">
                        <strong>{{ p.name }}{{ p.isLocal ? ' (vous)' : '' }}</strong>
                        <app-meet-icon [name]="p.micOn ? 'mic' : 'micOff'" [class.muted]="!p.micOn"
                          [attr.aria-label]="p.micOn ? 'Micro actif' : 'Micro coupé'" role="img" />
                      </div>
                    </article>
                  }
                </div>
              </div>
            }
          </section>

          @if (sideOpen()) {
          <aside class="side" aria-label="Panneau latéral">
            <div class="side-head">
            <div class="tabs" role="tablist">
              @for (tab of tabs; track tab.id) {
                <button type="button" role="tab" [class.active]="panel() === tab.id" [attr.aria-selected]="panel() === tab.id" (click)="openPanel(tab.id)">
                  {{ tab.label }}
                  @if (tab.id === 'people') {
                    <span>{{ participants().length }}</span>
                  }
                  @if (tab.id === 'chat' && unread()) {
                    <b class="badge">{{ unread() }}</b>
                  }
                </button>
              }
            </div>
            <button type="button" class="side-close" (click)="sideOpen.set(false)" aria-label="Fermer le panneau" title="Fermer le panneau (P)">
              <app-meet-icon name="close" />
            </button>
            </div>

            @switch (panel()) {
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
                          <button type="button" class="mini" (click)="toggleGuest(p.id, 'micOn')" [attr.aria-label]="(p.micOn ? 'Couper le micro de ' : 'Réactiver le micro de ') + p.name">
                            <app-meet-icon [name]="p.micOn ? 'mic' : 'micOff'" />
                          </button>
                          <button type="button" class="mini" (click)="toggleGuest(p.id, 'cameraOn')" [attr.aria-label]="(p.cameraOn ? 'Couper la caméra de ' : 'Réactiver la caméra de ') + p.name">
                            <app-meet-icon [name]="p.cameraOn ? 'camera' : 'cameraOff'" />
                          </button>
                          <button type="button" class="mini danger" (click)="removeGuest(p.id)" [attr.aria-label]="'Retirer ' + p.name">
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
                  <p class="hint">Messages visibles uniquement par vous dans cette démonstration.</p>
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
            }
          </aside>
          }
        </div>

        <nav class="dock" aria-label="Commandes de la réunion">
          <button type="button" class="control" [class.off]="!micStream()" (click)="toggleMic()" [attr.aria-pressed]="!!micStream()">
            <app-meet-icon [name]="micStream() ? 'mic' : 'micOff'" /><span>Micro</span>
            @if (micStream()) {
              <i class="level" [style.width.%]="micLevel()"></i>
            }
          </button>
          <button type="button" class="control" [class.off]="!cameraStream()" (click)="toggleCamera()" [attr.aria-pressed]="!!cameraStream()">
            <app-meet-icon [name]="cameraStream() ? 'camera' : 'cameraOff'" /><span>Caméra</span>
          </button>
          <button type="button" class="control" [class.active]="screenStream()" (click)="toggleScreen()" [attr.aria-pressed]="!!screenStream()">
            <app-meet-icon name="screen" /><span>Partager</span>
          </button>
          <button type="button" class="control" [class.active]="whiteboardOpen()" (click)="toggleWhiteboard()" [attr.aria-pressed]="whiteboardOpen()">
            <app-meet-icon name="board" /><span>Tableau</span>
          </button>
          <button type="button" class="control" [class.active]="handUp()" (click)="toggleHand()" [attr.aria-pressed]="handUp()">
            <app-meet-icon name="hand" /><span>{{ handUp() ? 'Baisser' : 'Lever la main' }}</span>
          </button>
          <div class="reaction-wrap">
            <button type="button" class="control" (click)="reactionsOpen.set(!reactionsOpen())" [attr.aria-expanded]="reactionsOpen()">
              <app-meet-icon name="smile" /><span>Réagir</span>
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
            <app-meet-icon name="record" /><span>{{ recording() ? 'Arrêter' : 'Enregistrer' }}</span>
          </button>
          <span class="dock-sep" aria-hidden="true"></span>
          <button type="button" class="control" [class.active]="sideOpen() && panel() === 'chat'" (click)="openPanel('chat')">
            <app-meet-icon name="send" /><span>Messages</span>
            @if (unread()) { <b class="badge dock-badge">{{ unread() }}</b> }
          </button>
          <button type="button" class="control" [class.active]="sideOpen()" (click)="toggleSide()" [attr.aria-pressed]="sideOpen()">
            <app-meet-icon name="panel" /><span>Panneau</span>
          </button>
          <button type="button" class="control" [class.active]="isFullscreen()" (click)="toggleFullscreen()" [attr.aria-pressed]="isFullscreen()">
            <app-meet-icon [name]="isFullscreen() ? 'exitFull' : 'full'" /><span>{{ isFullscreen() ? 'Réduire' : 'Plein écran' }}</span>
          </button>
          <button type="button" class="control leave" (click)="requestLeave()"><app-meet-icon name="leave" /><span>Quitter</span></button>
        </nav>
        @if (deviceError()) {
          <p class="error" role="alert">{{ deviceError() }}</p>
        }
      }

      @if (confirmLeave()) {
        <div class="backdrop" (click)="confirmLeave.set(false)">
          <section class="dialog" role="dialog" aria-modal="true" aria-labelledby="leave-title" (click)="$event.stopPropagation()">
            <span class="kicker">Réunion</span>
            <h2 id="leave-title">Quitter la salle ?</h2>
            <p>{{ recording() ? 'L’enregistrement en cours sera arrêté et téléchargé.' : 'Votre tableau blanc et vos notes restent sauvegardés sur cet appareil.' }}</p>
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
      .room { display: flex; min-height: 100vh; flex-direction: column; gap: 12px; padding: clamp(10px, 2vw, 22px); background: var(--canvas); }
      .room-header { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 12px; padding: 12px 14px; border-radius: 14px; background: linear-gradient(135deg, var(--navy-deep), var(--navy) 55%, var(--navy-hover)); color: #fff; box-shadow: 0 12px 30px rgb(11 20 38 / 18%); }
      .title, .head-actions { display: flex; align-items: center; gap: 10px; }
      .head-actions { flex-wrap: wrap; gap: 7px; }
      h1 { margin: 0; font-size: 1.05rem; letter-spacing: -.01em; }
      .title p { display: flex; align-items: center; gap: 6px; margin: 3px 0 0; color: rgb(255 255 255 / 72%); font-size: .72rem; }
      .online-dot { width: 7px; height: 7px; border-radius: 50%; background: var(--online); }
      .head-btn { display: inline-flex; min-width: 34px; height: 34px; align-items: center; justify-content: center; gap: 6px; padding: 0 9px; border: 1px solid rgb(255 255 255 / 14%); border-radius: 9px; background: rgb(255 255 255 / 10%); color: #fff; font: inherit; font-size: .72rem; font-weight: 700; cursor: pointer; }
      .head-btn:hover { background: rgb(255 255 255 / 20%); }
      .timer, .rec-pill { display: inline-flex; align-items: center; gap: 6px; padding: 6px 10px; border-radius: 999px; background: rgb(255 255 255 / 10%); font-size: .72rem; font-weight: 700; font-variant-numeric: tabular-nums; }
      .rec-pill { background: var(--danger); }
      .rec-pill span { width: 7px; height: 7px; border-radius: 50%; background: #fff; animation: blink 1.2s infinite; }
      .notice { margin: 0; padding: 9px 13px; border: 1px solid #bfdbfe; border-radius: 10px; background: #eff6ff; color: #1e40af; font-size: .72rem; line-height: 1.5; }
      .error { margin: 0; padding: 8px 11px; border-radius: 9px; background: var(--danger-soft); color: #991b1b; font-size: .72rem; }
      video { width: 100%; height: 100%; object-fit: cover; }
      video.mirror { transform: scaleX(-1); }
      .lobby { display: grid; grid-template-columns: minmax(0, 1.6fr) minmax(260px, 1fr); gap: 16px; align-items: stretch; }
      .preview { position: relative; display: flex; min-height: 360px; flex-direction: column; align-items: center; justify-content: center; gap: 10px; overflow: hidden; border-radius: 16px; background: radial-gradient(circle at 50% 40%, var(--navy-hover), var(--navy-deep) 72%); color: rgb(255 255 255 / 72%); }
      .preview video { position: absolute; inset: 0; }
      .preview-controls { position: absolute; bottom: 14px; display: flex; gap: 10px; }
      .round { display: grid; width: 46px; height: 46px; place-items: center; border: 1px solid rgb(255 255 255 / 20%); border-radius: 50%; background: rgb(255 255 255 / 15%); color: #fff; cursor: pointer; backdrop-filter: blur(6px); }
      .round.off { background: var(--danger); }
      .lobby-card { display: flex; flex-direction: column; justify-content: center; gap: 10px; padding: 24px; border: 1px solid var(--border); border-radius: 16px; background: var(--surface); }
      .lobby-card h2 { margin: 0; font-size: 1.3rem; }
      .lobby-card p { margin: 0; color: var(--muted); font-size: .78rem; line-height: 1.55; }
      .lobby-card p.error { color: #991b1b; }
      .meter-label { margin-top: 6px; color: var(--ink-secondary); font-size: .7rem; font-weight: 700; }
      .meter { height: 8px; overflow: hidden; border-radius: 99px; background: var(--navy-tint); }
      .meter span { display: block; height: 100%; background: var(--online); transition: width 90ms linear; }
      .join { min-height: 44px; margin-top: 8px; }
      .layout { display: grid; grid-template-columns: minmax(0, 1fr) 320px; gap: 12px; flex: 1; align-items: start; }
      .main { min-width: 0; }
      .stage { display: flex; flex-direction: column; gap: 10px; padding: 10px; border-radius: 16px; background: var(--navy-deep); }
      .share { position: relative; aspect-ratio: 16 / 9; overflow: hidden; border-radius: 12px; background: #000; }
      .share video { object-fit: contain; }
      .share span { position: absolute; left: 10px; top: 10px; padding: 5px 9px; border-radius: 8px; background: rgb(11 20 38 / 80%); color: #fff; font-size: .68rem; }
      .grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 10px; }
      .grid.compact { grid-template-columns: repeat(4, minmax(0, 1fr)); }
      .grid.focused { grid-template-columns: repeat(3, minmax(0, 1fr)); }
      .tile { position: relative; min-height: 230px; overflow: hidden; border: 2px solid transparent; border-radius: 12px; background: var(--navy); }
      .grid.compact .tile { min-height: 130px; }
      .grid.focused .tile { min-height: 130px; }
      .grid.focused .tile.pinned { grid-column: 1 / -1; order: -1; min-height: 380px; border-color: var(--accent); }
      .tile video { position: absolute; inset: 0; }
      .placeholder { position: absolute; inset: 0; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 8px; color: rgb(255 255 255 / 65%); }
      .placeholder.lit { background: radial-gradient(circle at 50% 40%, #31507f, var(--navy-deep) 75%); }
      .avatar { position: relative; display: grid; width: 34px; height: 34px; flex: 0 0 auto; place-items: center; border-radius: 50%; background: var(--navy-tint); color: var(--navy); font-size: .66rem; font-weight: 800; }
      .avatar.big { width: 68px; height: 68px; border: 3px solid rgb(255 255 255 / 20%); background: linear-gradient(145deg, var(--navy-hover), var(--navy-deep)); color: #fff; font-size: 1.1rem; }
      .avatar i { position: absolute; right: -1px; bottom: 0; width: 9px; height: 9px; border: 2px solid #fff; border-radius: 50%; background: var(--online); }
      .caption { position: absolute; inset: auto 8px 8px; display: flex; align-items: center; justify-content: space-between; gap: 8px; padding: 7px 10px; border-radius: 9px; background: rgb(11 20 38 / 76%); color: #fff; font-size: .72rem; }
      .caption strong { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
      .caption .muted { color: #fca5a5; }
      .pin { position: absolute; top: 8px; right: 8px; display: grid; width: 30px; height: 30px; place-items: center; border: 0; border-radius: 8px; background: rgb(11 20 38 / 70%); color: #fff; cursor: pointer; }
      .pin.active { background: var(--accent); }
      .hand-badge { position: absolute; top: 8px; left: 8px; display: inline-flex; align-items: center; gap: 5px; padding: 5px 9px; border-radius: 99px; background: #fef3c7; color: #92400e; font-size: .66rem; font-weight: 800; }
      .reaction { position: absolute; left: 50%; bottom: 46px; font-size: 2.4rem; animation: rise 2.4s ease-out forwards; }
      .side { display: flex; height: 100%; min-width: 0; flex-direction: column; overflow: hidden; border: 1px solid var(--border); border-radius: 14px; background: var(--surface); }
      .tabs { display: flex; gap: 4px; padding: 7px; border-bottom: 1px solid var(--border); background: #f8faff; }
      .tabs button { flex: 1; padding: 8px 4px; border: 0; border-radius: 8px; background: transparent; color: var(--ink-secondary); font: inherit; font-size: .72rem; font-weight: 700; cursor: pointer; }
      .tabs button.active { background: var(--navy); color: #fff; }
      .tabs span { margin-left: 4px; opacity: .7; }
      .panel { display: flex; min-height: 0; flex: 1; flex-direction: column; gap: 9px; padding: 11px; }
      .field { width: 100%; padding: 9px 11px; border: 1px solid var(--border); border-radius: 9px; background: var(--canvas); color: var(--ink); font: inherit; font-size: .76rem; }
      .row { display: flex; flex-wrap: wrap; gap: 6px; }
      ul { margin: 0; padding: 0; overflow-y: auto; list-style: none; }
      li { display: flex; align-items: center; gap: 8px; padding: 9px 2px; border-bottom: 1px solid var(--border-subtle); color: var(--muted); }
      .person { display: flex; min-width: 0; flex: 1; flex-direction: column; gap: 2px; }
      .person strong { overflow: hidden; color: var(--ink); font-size: .74rem; text-overflow: ellipsis; white-space: nowrap; }
      .person small { font-size: .64rem; }
      .mini { display: grid; width: 28px; height: 28px; place-items: center; padding: 0; border: 0; border-radius: 8px; background: var(--navy-soft); color: var(--navy); cursor: pointer; }
      .mini.danger { background: var(--danger-soft); color: var(--danger); }
      .hint { margin: 0; color: var(--muted); font-size: .66rem; }
      .messages { display: flex; min-height: 0; flex: 1; flex-direction: column; gap: 7px; overflow-y: auto; }
      .bubble { align-self: flex-end; max-width: 88%; padding: 8px 11px; border-radius: 12px 12px 3px 12px; background: var(--navy); color: #fff; }
      .bubble p { margin: 0; font-size: .76rem; overflow-wrap: anywhere; }
      .bubble time { display: block; margin-top: 3px; font-size: .58rem; opacity: .7; text-align: right; }
      .empty { justify-content: center; margin: 20px 0; color: var(--muted); font-size: .72rem; text-align: center; }
      .composer { display: flex; gap: 6px; }
      .notes { flex: 1; resize: none; line-height: 1.6; }
      .dock { position: sticky; z-index: 20; bottom: 10px; display: flex; flex-wrap: wrap; justify-content: center; gap: 7px; align-self: center; padding: 9px; border-radius: 16px; background: var(--navy-deep); box-shadow: 0 16px 40px rgb(11 20 38 / 30%); }
      .control { position: relative; display: flex; min-width: 76px; flex-direction: column; align-items: center; gap: 5px; padding: 9px 10px; overflow: hidden; border: 0; border-radius: 11px; background: rgb(255 255 255 / 9%); color: #fff; font: inherit; font-size: .64rem; font-weight: 700; cursor: pointer; }
      .control:hover { background: rgb(255 255 255 / 18%); }
      .control.active { background: var(--accent); }
      .control.off { background: rgb(220 38 38 / 75%); }
      .control.leave { background: var(--danger); }
      .level { position: absolute; left: 0; bottom: 0; height: 3px; background: var(--online); }
      .reaction-wrap { position: relative; display: flex; }
      .reaction-menu { position: absolute; bottom: calc(100% + 14px); left: 50%; display: flex; gap: 3px; padding: 6px; transform: translateX(-50%); border: 1px solid var(--border); border-radius: 12px; background: #fff; box-shadow: 0 14px 30px rgb(11 20 38 / 25%); }
      .reaction-menu button { padding: 5px; border: 0; border-radius: 8px; background: none; font-size: 1.3rem; cursor: pointer; }
      .reaction-menu button:hover { background: var(--navy-soft); }
      dl { margin: 12px 0 0; }
      dl div { display: flex; align-items: center; gap: 12px; padding: 6px 0; border-bottom: 1px solid var(--border-subtle); font-size: .76rem; }
      dt { width: 64px; }
      dd { margin: 0; }
      kbd { padding: 3px 8px; border: 1px solid var(--border); border-radius: 6px; background: var(--canvas); font-size: .68rem; }
      /* ---- Layout & dimensions ---- */
      :host { display: block; }
      :host(:fullscreen) { overflow: auto; background: var(--canvas); }
      .room.joined { height: 100vh; height: 100dvh; min-height: 0; overflow: hidden; }
      .room.joined .layout { min-height: 0; align-items: stretch; grid-template-columns: minmax(0, 1fr) 340px; transition: grid-template-columns .25s ease; }
      .room.joined .layout.no-side { grid-template-columns: minmax(0, 1fr); }
      .room.joined .main { display: flex; min-height: 0; flex-direction: column; }
      .room.joined .stage { flex: 1; min-height: 0; overflow-y: auto; }
      .room.joined .grid { flex: 1; grid-auto-rows: minmax(160px, 1fr); }
      .room.joined .grid .tile { min-height: 0; }
      .room.joined .grid.focused { grid-template-rows: minmax(0, 1fr) auto; grid-auto-rows: 120px; grid-template-columns: repeat(auto-fill, minmax(170px, 1fr)); }
      .room.joined .grid.focused .tile.pinned { min-height: 0; }
      .layout.no-side .grid:not(.focused):not(.compact) { grid-template-columns: repeat(auto-fit, minmax(300px, 1fr)); }
      .tile { transition: border-color .2s, box-shadow .2s; }
      .tile:hover { box-shadow: 0 0 0 1px rgb(255 255 255 / 12%); }
      .tile .pin { opacity: 0; transition: opacity .15s; }
      .tile:hover .pin, .tile:focus-within .pin, .pin.active { opacity: 1; }
      @media (hover: none) { .tile .pin { opacity: 1; } }
      .side { animation: slideIn .22s ease; box-shadow: 0 10px 30px rgb(11 20 38 / 8%); }
      .side-head { display: flex; align-items: center; gap: 4px; padding-right: 7px; border-bottom: 1px solid var(--border); background: #f8faff; }
      .side-head .tabs { flex: 1; border-bottom: 0; }
      .side-close { display: grid; width: 30px; height: 30px; flex: 0 0 auto; place-items: center; padding: 0; border: 0; border-radius: 8px; background: transparent; color: var(--ink-secondary); cursor: pointer; }
      .side-close:hover { background: var(--navy-soft); color: var(--navy); }
      .dock { position: relative; bottom: auto; flex-shrink: 0; flex-wrap: nowrap; max-width: 100%; overflow-x: auto; scrollbar-width: none; }
      .reaction-wrap { position: static; }
      .dock-sep { width: 1px; align-self: stretch; margin: 4px 2px; background: rgb(255 255 255 / 14%); }
      .control { transition: background .15s, transform .1s; }
      .control:active { transform: scale(.96); }
      .room.is-full { padding: 10px; gap: 10px; }
      .room.is-full .room-header { padding: 8px 12px; border-radius: 12px; }
      /* ---- Polish ---- */
      .room-header { border: 1px solid rgb(255 255 255 / 6%); }
      .head-btn { transition: background .15s; }
      .stage { box-shadow: inset 0 0 0 1px rgb(255 255 255 / 5%); }
      .tile { border-radius: 14px; }
      .tile.speaking { border-color: var(--online); box-shadow: 0 0 0 3px rgb(34 197 94 / 25%); }
      .caption { backdrop-filter: blur(8px); background: rgb(11 20 38 / 62%); }
      .tabs button { position: relative; transition: background .15s, color .15s; }
      .tabs button:not(.active):hover { background: var(--navy-soft); color: var(--navy); }
      .badge { display: inline-grid; min-width: 17px; height: 17px; margin-left: 5px; padding: 0 4px; place-items: center; border-radius: 99px; background: var(--danger); color: #fff; font-size: .6rem; font-weight: 800; font-style: normal; }
      .dock-badge { position: absolute; top: 4px; right: 10px; margin: 0; }
      .dock { gap: 6px; padding: 8px 10px; border: 1px solid rgb(255 255 255 / 8%); border-radius: 18px; background: rgb(11 20 38 / 94%); backdrop-filter: blur(12px); }
      .control { min-width: 72px; border-radius: 12px; }
      .control:focus-visible { outline-offset: -2px; }
      .control.leave { min-width: 84px; }
      .control.leave:hover { background: #b91c1c; }
      .field:focus { border-color: var(--accent); outline: none; box-shadow: 0 0 0 3px rgb(59 130 246 / 18%); }
      .messages { padding-right: 2px; scroll-behavior: smooth; }
      .lobby { flex: 1; align-items: center; max-width: 1180px; width: 100%; margin: auto; }
      .preview { aspect-ratio: 16 / 10; min-height: 0; box-shadow: 0 20px 50px rgb(11 20 38 / 25%); }
      .lobby-card { box-shadow: 0 12px 32px rgb(11 20 38 / 8%); }
      @keyframes slideIn { from { opacity: 0; transform: translateX(16px); } to { opacity: 1; transform: none; } }
      @keyframes blink { 50% { opacity: .3; } }
      @keyframes rise { 0% { opacity: 0; transform: translate(-50%, 20px) scale(.6); } 20% { opacity: 1; } 100% { opacity: 0; transform: translate(-50%, -90px) scale(1.2); } }
      @media (max-width: 960px) {
        .layout, .lobby, .room.joined .layout { grid-template-columns: minmax(0, 1fr); }
        .room.joined .layout:not(.no-side) { grid-template-rows: minmax(0, 1fr) minmax(0, 44%); }
        .side { height: 100%; }
        .dock-sep { display: none; }
        .grid.compact { grid-template-columns: repeat(2, minmax(0, 1fr)); }
      }
      @media (max-width: 520px) {
        .grid, .grid.focused, .grid.compact { grid-template-columns: minmax(0, 1fr); }
        .tile { min-height: 190px; }
        .preview { min-height: 270px; }
        .head-btn.wide span { display: none; }
        .control { min-width: 62px; padding-inline: 6px; }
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

  readonly role = this.auth.role;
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

  readonly panel = signal<Panel>('people');
  readonly pinnedId = signal<string | null>(null);
  readonly whiteboardOpen = signal(false);
  readonly sideOpen = signal(readStorage('meet.sideOpen') !== '0');
  readonly unread = signal(0);
  readonly isFullscreen = signal(false);
  readonly reactionsOpen = signal(false);
  readonly reaction = signal('');
  readonly messages = signal<RoomMessage[]>([]);
  readonly draft = signal('');
  readonly notes = signal('');
  readonly notesStatus = signal('Sauvegarde automatique sur cet appareil.');
  readonly confirmLeave = signal(false);
  readonly showHelp = signal(false);
  readonly toast = signal('');

  readonly tabs: { id: Panel; label: string }[] = [
    { id: 'people', label: 'Membres' },
    { id: 'chat', label: 'Messages' },
    { id: 'notes', label: 'Notes' },
  ];
  readonly emojis = ['👍', '👏', '❤️', '😂', '🎉', '🤔'];
  readonly shortcuts = [
    { key: 'M', label: 'Activer ou couper le micro' },
    { key: 'V', label: 'Activer ou couper la caméra' },
    { key: 'S', label: 'Partager l’écran' },
    { key: 'W', label: 'Ouvrir le tableau blanc' },
    { key: 'H', label: 'Lever ou baisser la main' },
    { key: 'P', label: 'Afficher ou masquer le panneau' },
    { key: 'F', label: 'Plein écran' },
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
      this.showHelp.set(false);
      this.confirmLeave.set(false);
      this.reactionsOpen.set(false);
      return;
    }
    if (event.repeat || event.ctrlKey || event.metaKey || event.altKey || isTypingTarget(event.target)) return;
    if (!this.joined() || this.showHelp() || this.confirmLeave()) return;
    switch (event.key.toLowerCase()) {
      case 'm': void this.toggleMic(); break;
      case 'p': this.toggleSide(); break;
      case 'f': void this.toggleFullscreen(); break;
      case 'v': void this.toggleCamera(); break;
      case 's': void this.toggleScreen(); break;
      case 'w': this.toggleWhiteboard(); break;
      case 'h': this.toggleHand(); break;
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

  join(): void {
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
    const stream = await this.request('camera', () => navigator.mediaDevices.getUserMedia({ video: true }));
    if (stream) this.cameraStream.set(stream);
  }

  async toggleMic(): Promise<void> {
    const active = this.micStream();
    if (active) {
      this.stopRecordingIfUsing(active);
      this.stopMic();
      return;
    }
    const stream = await this.request('mic', () => navigator.mediaDevices.getUserMedia({ audio: true }));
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
    if (!this.sideOpen() || this.panel() !== 'chat') this.unread.update((n) => n + 1);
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

  @HostListener('document:fullscreenchange')
  onFullscreenChange(): void {
    this.isFullscreen.set(document.fullscreenElement === this.host.nativeElement);
  }

  toggleSide(): void {
    this.sideOpen.update((open) => !open);
    writeStorage('meet.sideOpen', this.sideOpen() ? '1' : '0');
    if (this.sideOpen() && this.panel() === 'chat') this.unread.set(0);
  }

  openPanel(id: Panel): void {
    this.panel.set(id);
    if (!this.sideOpen()) {
      this.sideOpen.set(true);
      writeStorage('meet.sideOpen', '1');
    }
    if (id === 'chat') this.unread.set(0);
  }

  @HostListener('window:beforeunload', ['$event'])
  onBeforeUnload(event: BeforeUnloadEvent): void {
    if (this.joined() && (this.recording() || this.screenStream())) {
      event.preventDefault();
      event.returnValue = '';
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
      return stream;
    } catch {
      const label = device === 'camera' ? 'à la caméra' : device === 'mic' ? 'au micro' : 'au partage d’écran';
      if (!this.destroyed) this.deviceError.set('Accès ' + label + ' impossible. Vérifiez les autorisations du navigateur.');
      return null;
    } finally {
      this.pending.delete(device);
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