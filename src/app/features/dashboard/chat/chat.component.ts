import {
  AfterViewChecked,
  Component,
  computed,
  ElementRef,
  HostBinding,
  HostListener,
  inject,
  Input,
  OnDestroy,
  signal,
  ViewChild
} from '@angular/core';
import { DomSanitizer, SafeResourceUrl } from '@angular/platform-browser';
import { FormsModule } from '@angular/forms';
import { AuthService } from '../../../core/services/auth.service';

interface ChatAttachment {
  id: number;
  name: string;
  size: number;
  type: string;
  url: string;
  safeUrl: SafeResourceUrl;
  durationSeconds?: number;
  previewText?: string;
}

interface Message {
  id: number;
  author: string;
  avatar: string;
  text: string;
  time: string;
  mine: boolean;
  attachments?: ChatAttachment[];
}

interface ChatUser {
  id: string;
  name: string;
  initials: string;
  online: boolean;
}

interface GroupCandidate extends ChatUser {
  selected: boolean;
}

type ConversationKind = 'channel' | 'direct' | 'group';

interface Conversation {
  id: string;
  title: string;
  kind: ConversationKind;
  participants: string[];
  messages: Message[];
  pinnedMessageId?: number;
}

@Component({
  selector: 'app-chat',
  standalone: true,
  imports: [FormsModule],
  template: `
    <section class="chat-shell" [class.collapsed]="!expanded" aria-label="Messagerie">
      @if (expanded) {
        <header class="chat-header">
          <div class="chat-header-left">
            <span class="chat-mark" aria-hidden="true">
              <svg viewBox="0 0 24 24"><path d="M4 5.5A2.5 2.5 0 0 1 6.5 3h11A2.5 2.5 0 0 1 20 5.5v8a2.5 2.5 0 0 1-2.5 2.5H11l-5 4v-4.2a2.5 2.5 0 0 1-2-2.3Z"/></svg>
            </span>
            <div class="chat-heading">
              <strong>{{ activeConversation.title }}</strong>
              <span class="chat-subtitle">
                @if (activeConversation.kind === 'channel') {
                  <span class="online-dot" aria-hidden="true"></span>
                  {{ onlineUsers.length }} membres en ligne
                } @else if (activeConversation.kind === 'direct') {
                  <span class="online-dot" aria-hidden="true"></span>
                  Discussion privée
                } @else {
                  {{ activeConversation.participants.length }} membres
                }
              </span>
            </div>
          </div>
          <div class="header-actions">
            <button
              class="header-action"
              type="button"
              aria-label="Rechercher"
              title="Rechercher"
              (click)="openSearch()"
            >
              <svg viewBox="0 0 20 20" aria-hidden="true"><circle cx="9" cy="9" r="5.5"/><path d="m14 14 3 3"/></svg>
            </button>
            <button
              class="header-action"
              type="button"
              [class.is-active]="showPeople"
              [attr.aria-expanded]="showPeople"
              aria-label="Afficher les membres en ligne"
              title="Membres en ligne"
              (click)="showPeople = !showPeople"
            >
              <svg viewBox="0 0 20 20" aria-hidden="true"><path d="M13.7 17v-1.2a3 3 0 0 0-3-3H5a3 3 0 0 0-3 3V17m6-7a3 3 0 1 0 0-6 3 3 0 0 0 0 6Zm5-5.8a3 3 0 0 1 0 5.8m1 2.8a3 3 0 0 1 3 3V17"/></svg>
              <span class="online-count">{{ onlineUsers.length }}</span>
            </button>
            <button
              class="header-action"
              type="button"
              aria-label="Créer un groupe"
              title="Créer un groupe"
              (click)="openGroupDialog()"
            >
              <svg viewBox="0 0 20 20" aria-hidden="true"><path d="M10 4.5v11M4.5 10h11"/></svg>
            </button>
            @if (activeConversation.kind === 'direct') {
              <button
                class="header-action"
                type="button"
                aria-label="Ouvrir les options d’appel vocal"
                title="Appel vocal"
                (click)="openCallDialog()"
              >
                <svg viewBox="0 0 20 20" aria-hidden="true"><path d="M6.1 2.8 8.7 6l-1.5 1.8a12 12 0 0 0 5 5l1.8-1.5 3.2 2.6-.8 3a1.5 1.5 0 0 1-1.7 1.1A15.5 15.5 0 0 1 2 5.7a1.5 1.5 0 0 1 1.1-1.7z"/></svg>
              </button>
            }
            <button
              class="header-action"
              type="button"
              [class.is-active]="wide"
              [attr.aria-label]="wide ? 'Masquer le panneau des discussions' : 'Ouvrir le panneau des discussions'"
              [title]="wide ? 'Masquer le panneau latéral' : 'Ouvrir le panneau latéral'"
              [attr.aria-pressed]="wide"
              (click)="onToggleWide()"
            >
              <svg viewBox="0 0 20 20" aria-hidden="true">
                <rect x="2.75" y="3.5" width="14.5" height="13" rx="2.25"/>
                <path d="M7.5 3.5v13"/>
                @if (wide) {
                  <path d="m13 8-2.25 2L13 12"/>
                } @else {
                  <path d="m11 8 2.25 2L11 12"/>
                }
              </svg>
            </button>
            <button
              class="header-action collapse-button"
              type="button"
              aria-label="Réduire la messagerie"
              title="Réduire"
              (click)="onToggle()"
            >
              <svg viewBox="0 0 20 20" aria-hidden="true"><path d="m5.5 8 4.5 4.5L14.5 8"/></svg>
            </button>
          </div>
        </header>
      } @else {
        <button
          class="collapsed-launcher"
          type="button"
          aria-label="Ouvrir la messagerie"
          title="Ouvrir la messagerie"
          (click)="onToggle()"
        >
          <span class="collapsed-icon" aria-hidden="true">
            <svg viewBox="0 0 24 24">
              <path d="M4 5.5A2.5 2.5 0 0 1 6.5 3h11A2.5 2.5 0 0 1 20 5.5v7.5a2.5 2.5 0 0 1-2.5 2.5H12l-4.5 3.5v-3.5h-1A2.5 2.5 0 0 1 4 13Z"/>
              <path d="M8.5 8h7m-7 3h4.5"/>
            </svg>
          </span>
          <span class="collapsed-count" [attr.aria-label]="onlineUsers.length + ' membres en ligne'">{{ onlineUsers.length }}</span>
          <span class="collapsed-tooltip" aria-hidden="true">Ouvrir le chat</span>
        </button>
      }

      @if (expanded) {
        <div class="chat-body" [class.is-wide]="wide">
          @if (wide) {
            <aside class="wide-sidebar" aria-label="Navigation des discussions">
              <div class="sidebar-heading">
                <div>
                  <span class="sidebar-eyebrow">MESSAGERIE</span>
                  <strong>Discussions</strong>
                </div>
                <button class="toolbar-create" type="button" aria-label="Créer un groupe" title="Créer un groupe" (click)="openGroupDialog()">
                  <svg viewBox="0 0 20 20" aria-hidden="true"><path d="M10 4.5v11M4.5 10h11"/></svg>
                </button>
              </div>
              <div class="sidebar-section">
                <span class="sidebar-section-title">CONVERSATIONS</span>
                @for (conversation of conversations; track conversation.id) {
                  <button
                    class="conversation-link"
                    type="button"
                    [class.is-active]="conversation.id === activeConversationId"
                    (click)="selectConversation(conversation.id)"
                  >
                    <span class="conversation-kind-icon" [class.is-channel]="conversation.kind === 'channel'">
                      {{ conversation.kind === 'channel' ? '#' : conversation.kind === 'group' ? '◉' : '•' }}
                    </span>
                    <span class="conversation-link-title">{{ conversation.title }}</span>
                    @if (conversation.kind === 'direct' && isUserOnline(conversation.participants[0])) {
                      <i class="online-dot" aria-label="En ligne"></i>
                    }
                  </button>
                }
              </div>
              <div class="sidebar-section sidebar-online">
                <span class="sidebar-section-title">EN LIGNE <span>{{ onlineUsers.length }}</span></span>
                @for (user of onlineUsers; track user.id) {
                  <button class="sidebar-person" type="button" (click)="openDirectChat(user)">
                    <span class="sidebar-avatar">{{ user.initials }}<i></i></span>
                    <span class="sidebar-person-name">{{ user.name }}</span>
                  </button>
                }
              </div>
            </aside>
          }
          <div class="chat-main">
          @if (showPeople) {
            <section class="people-panel" aria-label="Membres en ligne">
              <div class="panel-heading">
                <div>
                  <h2>Membres</h2>
                  <p>{{ onlineUsers.length }} personnes en ligne</p>
                </div>
                <button class="text-button" type="button" (click)="showPeople = false">Fermer</button>
              </div>
              <div class="people-list">
                @for (user of onlineUsers; track user.id) {
                  <div class="person-row">
                    <span class="person-avatar">
                      {{ user.initials }}
                      <i [class.is-online]="user.online" aria-label="En ligne"></i>
                    </span>
                    <span class="person-name">
                      <strong>{{ user.name }}</strong>
                      <small>{{ user.online ? 'En ligne' : 'Hors ligne' }}</small>
                    </span>
                    <button class="message-person" type="button" (click)="openDirectChat(user)" [attr.aria-label]="'Écrire à ' + user.name">
                      <svg viewBox="0 0 20 20" aria-hidden="true"><path d="M3.5 5h13v9.5H9.2l-3.7 2.8v-2.8h-2z"/></svg>
                    </button>
                  </div>
                }
              </div>
            </section>
          } @else {
            <div class="conversation-toolbar">
              <label class="conversation-select">
                <span class="visually-hidden">Choisir une conversation</span>
                <select
                  [ngModel]="activeConversationId"
                  (ngModelChange)="selectConversation($event)"
                  name="conversation"
                  aria-label="Choisir une conversation"
                >
                  @for (conversation of conversations; track conversation.id) {
                    <option [value]="conversation.id">
                      {{ conversation.kind === 'channel' ? '# ' : conversation.kind === 'group' ? 'Groupe · ' : 'Privé · ' }}{{ conversation.title }}
                    </option>
                  }
                </select>
                <svg viewBox="0 0 16 16" aria-hidden="true"><path d="m4.5 6.25 3.5 3.5 3.5-3.5"/></svg>
              </label>
              <button class="toolbar-create" type="button" aria-label="Créer un groupe" title="Créer un groupe" (click)="openGroupDialog()">
                <svg viewBox="0 0 20 20" aria-hidden="true"><path d="M10 4.5v11M4.5 10h11"/></svg>
              </button>
            </div>

            @if (pinnedMessage; as pinned) {
              <div class="pinned-banner">
                <button class="pin-symbol" type="button" aria-label="Afficher le message épinglé" (click)="scrollToPinned()">
                  <svg viewBox="0 0 16 16" aria-hidden="true"><path d="m10.8 2.5 2.7 2.7-2 1.1-.4 3.1-1.2 1.2-2.1-2.1-3.5 3.5-.7-.7 3.5-3.5L5 5.7l1.2-1.2 3.1-.4z"/></svg>
                </button>
                <span class="pinned-copy">
                  <strong>Message épinglé · {{ pinned.author }}</strong>
                  <small>{{ pinned.text || 'Pièce jointe' }}</small>
                </span>
                <button class="unpin-label" type="button" (click)="togglePin(pinned)" aria-label="Désépingler le message" title="Désépingler">
                  <svg viewBox="0 0 16 16" aria-hidden="true"><path d="m4.5 4.5 7 7m0-7-7 7"/></svg>
                </button>
              </div>
            }

            <div class="messages" #msgList aria-live="polite" aria-relevant="additions">
              @for (message of activeConversation.messages; track message.id) {
                <article
                  class="message-row"
                  [class.mine]="message.mine"
                  [class.pinned-message]="message.id === activeConversation.pinnedMessageId"
                  [attr.id]="'message-' + message.id"
                >
                  @if (!message.mine) {
                    <span class="message-avatar" [attr.aria-label]="message.author">{{ message.avatar }}</span>
                  }
                  <div class="message-content">
                    @if (!message.mine) {
                      <span class="message-author">{{ message.author }}</span>
                    }
                    <div class="message-bubble">
                      @if (message.text) {
                        <p>{{ message.text }}</p>
                      }
                      @if (message.attachments?.length) {
                        <div class="attachment-list">
                          @for (attachment of message.attachments; track attachment.id) {
                            @if (isImage(attachment)) {
                              <button class="image-attachment-preview" type="button" (click)="openAttachment(attachment)" [attr.aria-label]="'Agrandir ' + attachment.name">
                                <img [src]="attachment.url" [alt]="attachment.name" loading="lazy" />
                                <span>Cliquer pour agrandir</span>
                              </button>
                            } @else if (isPdf(attachment)) {
                              <div class="pdf-attachment-preview" role="button" tabindex="0" (click)="openAttachment(attachment)" (keydown)="onAttachmentKeydown($event, attachment)" [attr.aria-label]="'Aperçu PDF : ' + attachment.name">
                                <iframe [src]="attachment.safeUrl" [title]="'Aperçu de ' + attachment.name" loading="lazy"></iframe>
                                <div class="pdf-preview-caption"><strong>PDF · {{ attachment.name }}</strong><span>Cliquer pour ouvrir en grand</span></div>
                              </div>
                            } @else if (isAudio(attachment)) {
                              <div class="voice-attachment">
                                <div class="voice-attachment-heading">
                                  <span class="voice-wave-icon" aria-hidden="true">
                                    <svg viewBox="0 0 16 16"><path d="M2.5 8h1.5m2-3v6m2.5-4.5v3m2.5-5v7m2.5-3.5h1"/></svg>
                                  </span>
                                  <span><strong>Message vocal</strong><small>{{ formatDuration(attachment.durationSeconds ?? 0) }} · {{ formatSize(attachment.size) }}</small></span>
                                </div>
                                <audio controls preload="metadata" [src]="attachment.url" [attr.aria-label]="'Message vocal de ' + message.author"></audio>
                              </div>
                            } @else {
                              <button class="attachment-card" type="button" (click)="openAttachment(attachment)">
                                <span class="attachment-icon" aria-hidden="true">{{ isDocument(attachment) ? 'DOC' : '↗' }}</span>
                                <span class="attachment-info">
                                  <strong>{{ attachment.name }}</strong>
                                  <small>{{ formatSize(attachment.size) }} · Aperçu</small>
                                </span>
                                <span class="attachment-open" aria-hidden="true">↗</span>
                              </button>
                            }
                          }
                        </div>
                      }
                      <div class="message-meta">
                        <time>{{ message.time }}</time>
                        <button
                          class="pin-message"
                          type="button"
                          [class.is-pinned]="message.id === activeConversation.pinnedMessageId"
                          [attr.aria-label]="message.id === activeConversation.pinnedMessageId ? 'Désépingler le message' : 'Épingler le message'"
                          [title]="message.id === activeConversation.pinnedMessageId ? 'Désépingler' : 'Épingler'"
                          (click)="togglePin(message)"
                        >
                          <svg viewBox="0 0 16 16" aria-hidden="true"><path d="m10.8 2.5 2.7 2.7-2 1.1-.4 3.1-1.2 1.2-2.1-2.1-3.5 3.5-.7-.7 3.5-3.5L5 5.7l1.2-1.2 3.1-.4z"/></svg>
                        </button>
                      </div>
                    </div>
                  </div>
                </article>
              } @empty {
                <div class="empty-state">
                  <span class="empty-icon" aria-hidden="true">
                    <svg viewBox="0 0 20 20"><path d="M4 5.5A2 2 0 0 1 6 3.5h8a2 2 0 0 1 2 2v6a2 2 0 0 1-2 2H9.5l-3.5 3v-3H6a2 2 0 0 1-2-2z"/></svg>
                  </span>
                  <strong>La conversation commence ici</strong>
                  <p>Envoyez le premier message à {{ activeConversation.title }}.</p>
                </div>
              }
            </div>

            <form class="chat-composer" (ngSubmit)="send()">
              @if (pendingAttachments.length) {
                <div class="pending-files" aria-label="Pièces jointes à envoyer">
                  @for (attachment of pendingAttachments; track attachment.id) {
                    <span class="file-chip">
                      <span>{{ attachment.name }}</span>
                      <button type="button" (click)="removePendingAttachment(attachment.id)" [attr.aria-label]="'Retirer ' + attachment.name">×</button>
                    </span>
                  }
                </div>
              }
              @if (voiceError) {
                <p class="voice-error" role="alert">{{ voiceError }}</p>
              }
              @if (isRecording) {
                <div class="recording-status" role="status">
                  <span class="recording-indicator"></span>
                  <strong>Enregistrement</strong>
                  <time>{{ formatDuration(recordingSeconds) }}</time>
                  <span class="recording-wave" aria-hidden="true">▂ ▅ ▃ ▆ ▄ ▇ ▂</span>
                </div>
              }
              <div class="composer-row">
                <label class="attach-button" title="Joindre un fichier">
                  <input #fileInput type="file" multiple accept="image/*,application/pdf,.doc,.docx,.txt,.md,.rtf,.xls,.xlsx,.ppt,.pptx" (change)="onFilesSelected($event)" aria-label="Joindre une image ou un document" />
                  <svg viewBox="0 0 20 20" aria-hidden="true"><path d="m7.2 10.8 5.1-5.1a2.5 2.5 0 0 1 3.5 3.5l-6.6 6.6a4 4 0 0 1-5.7-5.7l6.3-6.3"/></svg>
                </label>
                <input
                  class="message-input"
                  type="text"
                  [(ngModel)]="draft"
                  name="draft"
                  placeholder="Écrire un message…"
                  autocomplete="off"
                  aria-label="Votre message"
                />
                @if (isRecording) {
                  <button class="voice-cancel-button" type="button" aria-label="Annuler l’enregistrement" title="Annuler" (click)="cancelVoiceRecording()">
                    <svg viewBox="0 0 16 16" aria-hidden="true"><path d="m4.5 4.5 7 7m0-7-7 7"/></svg>
                  </button>
                  <button class="recording-stop-button" type="button" aria-label="Arrêter et envoyer le message vocal" title="Arrêter et envoyer" (click)="stopVoiceRecording()">
                    <svg viewBox="0 0 20 20" aria-hidden="true"><path d="m4.5 10.5 3.5 3.5 7.5-8.5"/></svg>
                  </button>
                } @else {
                  <button class="voice-button" type="button" aria-label="Enregistrer un message vocal" title="Message vocal" (click)="startVoiceRecording()">
                    <svg viewBox="0 0 20 20" aria-hidden="true"><rect x="7.2" y="2.8" width="5.6" height="9.4" rx="2.8"/><path d="M4.8 9.6a5.2 5.2 0 0 0 10.4 0M10 14.8v2.4m-2.6 0h5.2"/></svg>
                  </button>
                  <button class="send-button" type="submit" [disabled]="!draft.trim() && !pendingAttachments.length" aria-label="Envoyer le message">
                    <svg viewBox="0 0 20 20" aria-hidden="true"><path d="M3.5 10 16.5 3.5l-4.2 13-2.5-5.4L3.5 10Zm6.3 1.1 6.7-7.6"/></svg>
                  </button>
                }
              </div>
              <p class="composer-hint">Entrée pour envoyer · Fichier · Message vocal</p>
            </form>
          }
          </div>
        </div>
      }

      @if (searchOpen) {
        <div class="dialog-backdrop" (click)="closeSearch()">
          <section class="search-dialog" role="dialog" aria-modal="true" aria-label="Rechercher" (click)="$event.stopPropagation()">
            <div class="search-dialog-head">
              <svg viewBox="0 0 20 20" aria-hidden="true"><circle cx="9" cy="9" r="5.5"/><path d="m14 14 3 3"/></svg>
              <input
                type="search"
                class="search-dialog-input"
                placeholder="Rechercher une personne, un groupe, un message…"
                aria-label="Rechercher"
                [value]="searchQuery()"
                (input)="searchQuery.set($any($event.target).value)"
                name="searchQuery"
                autofocus
              />
              <button class="dialog-close" type="button" aria-label="Fermer" (click)="closeSearch()">
                <svg viewBox="0 0 16 16" aria-hidden="true"><path d="m4.5 4.5 7 7m0-7-7 7"/></svg>
              </button>
            </div>
            <div class="search-results">
              @if (searchQuery().trim() && !searchResults().length) {
                <p class="search-empty">Aucun résultat pour « {{ searchQuery() }} »</p>
              }
              @for (result of searchResults(); track $index) {
                <button class="search-result-row" type="button" (click)="selectSearchResult(result)">
                  <span class="search-result-icon" [class]="result.kind">
                    @if (result.kind === 'person') { 👤 }
                    @else if (result.kind === 'group') { 💬 }
                    @else { 🔍 }
                  </span>
                  <span class="search-result-text">
                    <strong>{{ result.label }}</strong>
                    <small>{{ result.sub }}</small>
                  </span>
                  <span class="search-result-kind">{{ result.kind === 'person' ? 'Personne' : result.kind === 'group' ? 'Conversation' : 'Message' }}</span>
                </button>
              }
            </div>
          </section>
        </div>
      }

      @if (showCreateGroup) {
        <div class="dialog-backdrop" (click)="closeGroupDialog()">
          <section class="group-dialog" role="dialog" aria-modal="true" aria-labelledby="group-dialog-title" (click)="$event.stopPropagation()">
            <div class="dialog-heading">
              <div>
                <span class="dialog-kicker">Nouvelle discussion</span>
                <h2 id="group-dialog-title">Créer un groupe</h2>
              </div>
              <button class="dialog-close" type="button" aria-label="Fermer" (click)="closeGroupDialog()">
                <svg viewBox="0 0 16 16" aria-hidden="true"><path d="m4.5 4.5 7 7m0-7-7 7"/></svg>
              </button>
            </div>
            <form (ngSubmit)="createGroup()">
              <label class="field-label" for="group-name">Nom du groupe</label>
              <input
                id="group-name"
                class="group-name-input"
                type="text"
                [(ngModel)]="groupName"
                name="groupName"
                maxlength="40"
                placeholder="Ex. Groupe IELTS"
                required
              />
              <span class="field-label member-label">Ajouter des membres</span>
              <div class="candidate-list">
                @for (candidate of groupCandidates; track candidate.id) {
                  <label class="candidate-row">
                    <input type="checkbox" [(ngModel)]="candidate.selected" [name]="'member-' + candidate.id" />
                    <span class="candidate-avatar">{{ candidate.initials }}</span>
                    <span>{{ candidate.name }}</span>
                    @if (candidate.online) { <i class="online-dot" aria-label="En ligne"></i> }
                  </label>
                }
              </div>
              @if (groupError) {
                <p class="group-error" role="alert">{{ groupError }}</p>
              }
              <div class="dialog-actions">
                <button class="cancel-button" type="button" (click)="closeGroupDialog()">Annuler</button>
                <button class="create-button" type="submit" [disabled]="!groupName.trim()">Créer le groupe</button>
              </div>
            </form>
          </section>
        </div>
      }

      @if (selectedAttachment; as attachment) {
        <div class="viewer-backdrop" (click)="closeAttachmentPreview()">
          <section
            class="attachment-viewer"
            [class.is-image]="isImage(attachment)"
            role="dialog"
            aria-modal="true"
            [attr.aria-label]="attachment.name"
            (click)="$event.stopPropagation()"
          >
            <a class="viewer-download-float" [href]="attachment.url" [download]="attachment.name"
               aria-label="Télécharger" title="Télécharger">
              <svg viewBox="0 0 16 16" aria-hidden="true"><path d="M8 2.5v8m0 0L5 7.5m3 3 3-3M3 13h10"/></svg>
            </a>
            <button class="viewer-close-float" type="button" aria-label="Fermer l’aperçu" title="Fermer (Échap)" (click)="closeAttachmentPreview()">
              <svg viewBox="0 0 16 16" aria-hidden="true"><path d="m4.5 4.5 7 7m0-7-7 7"/></svg>
            </button>

            <div class="viewer-stage">
              @if (isImage(attachment)) {
                <img class="viewer-image" [src]="attachment.url" [alt]="attachment.name" />
              } @else if (isPdf(attachment)) {
                <iframe class="viewer-pdf" [src]="attachment.safeUrl" [title]="'Aperçu de ' + attachment.name"></iframe>
              } @else if (isAudio(attachment)) {
                <div class="viewer-audio">
                  <span class="viewer-audio-icon" aria-hidden="true">
                    <svg viewBox="0 0 20 20"><path d="M3 10h2m2.5-4v8m3-6v4m3-6.5v9m3-4.5h1.5"/></svg>
                  </span>
                  <strong>Message vocal</strong>
                  <audio controls autoplay [src]="attachment.url"></audio>
                </div>
              } @else if (isTextDocument(attachment)) {
                @if (attachment.previewText !== undefined) {
                  <pre class="text-document-preview">{{ attachment.previewText }}</pre>
                } @else {
                  <div class="document-fallback"><span class="document-fallback-icon">TXT</span><strong>Chargement de l’aperçu…</strong></div>
                }
              } @else {
                <div class="document-fallback">
                  <span class="document-fallback-icon">{{ getFileExtension(attachment.name) }}</span>
                  <strong>{{ attachment.name }}</strong>
                  <p>Ce format doit être ouvert dans une application compatible pour afficher son contenu.</p>
                  <a class="viewer-download" [href]="attachment.url" [download]="attachment.name">Télécharger le document</a>
                </div>
              }
            </div>
          </section>
        </div>
      }

      @if (callDialogOpen) {
        <div class="dialog-backdrop call-backdrop" (click)="closeCallDialog()">
          <section class="call-dialog" role="dialog" aria-modal="true" aria-labelledby="call-dialog-title" (click)="$event.stopPropagation()">
            <button class="dialog-close call-close" type="button" aria-label="Fermer" (click)="closeCallDialog()">
              <svg viewBox="0 0 16 16" aria-hidden="true"><path d="m4.5 4.5 7 7m0-7-7 7"/></svg>
            </button>
            <span class="call-avatar">{{ getInitials(activeConversation.title) }}</span>
            <span class="dialog-kicker">DISCUSSION PRIVÉE</span>
            <h2 id="call-dialog-title">Appel vocal</h2>
            <strong class="call-person-name">{{ activeConversation.title }}</strong>
            <p class="call-explanation">L’interface d’appel est prête, mais la connexion audio entre deux personnes nécessite un serveur de signalisation WebRTC dans votre application.</p>
            @if (microphoneStatus) {
              <p class="microphone-status" role="status">{{ microphoneStatus }}</p>
            }
            <button class="create-button mic-test-button" type="button" [disabled]="microphoneBusy" (click)="testMicrophone()">
              {{ microphoneBusy ? 'Vérification…' : 'Tester mon microphone' }}
            </button>
          </section>
        </div>
      }
    </section>
  `,
  styles: [`
    :host {
      --navy: #111e36;
      --navy-deep: #0b1426;
      --navy-hover: #1b2e50;
      --navy-soft: #eef2f8;
      --navy-tint: #e2e9f4;
      --accent: #3b82f6;
      --online: #22c55e;
      --surface: #ffffff;
      --canvas: #f5f7fb;
      --sidebar-bg: #f8faff;
      --border: #e3e8f2;
      --border-subtle: #edf1f7;
      --muted: #64748b;
      --ink: #111e36;
      --ink-secondary: #475569;
      --danger: #dc2626;
      --danger-soft: #fef2f2;
      --z-header: 10;
      --z-sticky: 20;
      --z-tooltip: 30;
      --z-dialog: 40;
      --z-call-dialog: 50;
      --z-launcher: 1300;
      --z-viewer: 2000;
      display: flex;
      width: 100%;
      height: 100%;
      min-height: 0;
      flex-direction: column;
      color: var(--ink);
      font-family: inherit;
      -webkit-font-smoothing: antialiased;
    }

    /* Hôte replié : il ne prend plus de place, seul le launcher flotte */
    :host(.is-collapsed) {
      width: 0;
      height: 0;
      min-height: 0;
      flex: 0 0 0;
      overflow: visible;
      pointer-events: none;
    }

    .chat-shell {
      position: relative;
      display: flex;
      width: 100%;
      height: 100%;
      min-height: 0;
      flex-direction: column;
      overflow: hidden;
      border-radius: 0;
      background: var(--surface);
      box-shadow: 0 12px 36px rgb(17 30 54 / 10%);
    }

    .chat-header {
      position: relative;
      z-index: var(--z-header);
      display: flex;
      min-height: 58px;
      align-items: center;
      justify-content: space-between;
      gap: 10px;
      padding: 0 12px;
      border-bottom: 1px solid rgb(255 255 255 / 8%);
      background: linear-gradient(135deg, var(--navy-deep) 0%, var(--navy) 55%, var(--navy-hover) 100%);
      color: #fff;
    }

    .chat-header-left, .header-actions { display: flex; align-items: center; }
    .chat-header-left { min-width: 0; gap: 9px; }
    .chat-mark {
      display: grid;
      width: 32px;
      height: 32px;
      flex: 0 0 32px;
      place-items: center;
      border: 1px solid rgb(255 255 255 / 14%);
      border-radius: 9px;
      background: rgb(255 255 255 / 10%);
    }
    .chat-mark svg { width: 15px; height: 15px; fill: none; stroke: currentColor; stroke-width: 1.75; stroke-linecap: round; stroke-linejoin: round; }
    .chat-heading { display: flex; min-width: 0; flex-direction: column; gap: 2px; }
    .chat-heading strong { overflow: hidden; font-size: .84rem; font-weight: 700; letter-spacing: -.01em; text-overflow: ellipsis; white-space: nowrap; }
    .chat-subtitle { display: flex; align-items: center; gap: 5px; color: rgb(255 255 255 / 72%); font-size: .67rem; }
    .online-dot { display: inline-block; width: 6px; height: 6px; flex: 0 0 6px; border-radius: 50%; background: var(--online); }
    .header-actions { gap: 4px; flex: 0 0 auto; }
    .header-action, .toolbar-create, .message-person, .dialog-close {
      display: grid;
      place-items: center;
      border: 0;
      cursor: pointer;
    }
    .header-action {
      position: relative;
      width: 30px;
      height: 30px;
      border-radius: 8px;
      background: transparent;
      color: rgb(255 255 255 / 82%);
      transition: background 150ms ease, color 150ms ease;
    }
    .header-action:hover, .header-action.is-active { background: rgb(255 255 255 / 14%); color: #fff; }
    .header-action svg { width: 14px; height: 14px; fill: none; stroke: currentColor; stroke-width: 1.7; stroke-linecap: round; stroke-linejoin: round; }
    .online-count {
      position: absolute;
      z-index: 2;
      top: -2px;
      right: -2px;
      display: grid;
      min-width: 14px;
      height: 14px;
      place-items: center;
      padding: 0 3px;
      border: 1.5px solid var(--navy);
      border-radius: 999px;
      background: var(--online);
      color: #062814;
      font-size: .52rem;
      font-weight: 800;
      line-height: 1;
    }
    .collapse-button { background: rgb(255 255 255 / 9%); }
    .collapse-button:hover { background: rgb(255 255 255 / 20%); }

    .chat-body { display: flex; min-height: 0; flex: 1; flex-direction: column; background: var(--canvas); }
    .chat-body.is-wide { flex-direction: row; background: var(--surface); }
    .chat-main { display: flex; min-width: 0; min-height: 0; flex: 1; flex-direction: column; background: var(--canvas); }
    .wide-sidebar {
      display: flex;
      width: 216px;
      min-width: 196px;
      flex: 0 0 216px;
      flex-direction: column;
      overflow-y: auto;
      border-right: 1px solid var(--border);
      background: var(--sidebar-bg);
    }
    .sidebar-heading {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      padding: 13px 12px 11px;
      border-bottom: 1px solid var(--border);
      background: var(--surface);
    }
    .sidebar-heading > div { display: flex; min-width: 0; flex-direction: column; gap: 2px; }
    .sidebar-heading strong { color: var(--navy); font-size: .84rem; letter-spacing: -.01em; }
    .sidebar-eyebrow { color: var(--muted); font-size: .54rem; font-weight: 700; letter-spacing: .1em; }
    .sidebar-section { padding: 12px 8px 8px; }
    .sidebar-section-title {
      display: flex;
      align-items: center;
      justify-content: space-between;
      margin: 0 6px 6px;
      color: var(--muted);
      font-size: .56rem;
      font-weight: 750;
      letter-spacing: .09em;
    }
    .sidebar-section-title > span {
      display: grid;
      min-width: 18px;
      height: 18px;
      place-items: center;
      border-radius: 999px;
      background: var(--navy-tint);
      color: var(--navy);
      font-size: .56rem;
      font-weight: 700;
      letter-spacing: 0;
    }
    .conversation-link {
      display: flex;
      width: 100%;
      min-width: 0;
      align-items: center;
      gap: 8px;
      padding: 7px 8px;
      border: 0;
      border-radius: 8px;
      background: transparent;
      color: var(--ink-secondary);
      text-align: left;
      font: inherit;
      font-size: .72rem;
      cursor: pointer;
      transition: background 140ms ease, color 140ms ease;
    }
    .conversation-link:hover { background: var(--navy-soft); color: var(--navy); }
    .conversation-link.is-active {
      background: var(--navy-tint);
      color: var(--navy);
      font-weight: 650;
      box-shadow: inset 2.5px 0 0 var(--navy);
    }
    .conversation-kind-icon {
      display: grid;
      width: 20px;
      height: 20px;
      flex: 0 0 20px;
      place-items: center;
      border-radius: 6px;
      background: var(--navy-soft);
      color: var(--muted);
      font-size: .68rem;
      font-weight: 750;
    }
    .conversation-kind-icon.is-channel { background: var(--navy-tint); color: var(--navy); }
    .conversation-link-title { min-width: 0; flex: 1; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .sidebar-online { border-top: 1px solid var(--border); }
    .sidebar-person {
      display: flex;
      width: 100%;
      min-width: 0;
      align-items: center;
      gap: 8px;
      padding: 6px 7px;
      border: 0;
      border-radius: 8px;
      background: transparent;
      color: var(--ink-secondary);
      text-align: left;
      font: inherit;
      font-size: .68rem;
      cursor: pointer;
      transition: background 140ms ease, color 140ms ease;
    }
    .sidebar-person:hover { background: var(--navy-soft); color: var(--navy); }
    .sidebar-person-name { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .sidebar-avatar {
      position: relative;
      display: grid;
      width: 24px;
      height: 24px;
      flex: 0 0 24px;
      place-items: center;
      border-radius: 50%;
      background: var(--navy-tint);
      color: var(--navy);
      font-size: .54rem;
      font-weight: 750;
    }
    .sidebar-avatar i {
      position: absolute;
      right: -1px;
      bottom: -1px;
      width: 7px;
      height: 7px;
      border: 1.5px solid var(--sidebar-bg);
      border-radius: 50%;
      background: var(--online);
    }

    .conversation-toolbar {
      position: relative;
      z-index: 2;
      display: flex;
      align-items: center;
      gap: 7px;
      padding: 8px 11px;
      border-bottom: 1px solid var(--border);
      background: var(--surface);
    }
    .conversation-select { position: relative; display: flex; min-width: 0; flex: 1; align-items: center; }
    .conversation-select select {
      width: 100%;
      min-width: 0;
      appearance: none;
      padding: 7px 26px 7px 10px;
      border: 1px solid var(--border);
      border-radius: 8px;
      outline: none;
      background: var(--canvas);
      color: var(--navy);
      font: inherit;
      font-size: .73rem;
      font-weight: 650;
      cursor: pointer;
      transition: border-color 140ms ease, box-shadow 140ms ease, background 140ms ease;
    }
    .conversation-select select:hover { border-color: #cbd5e1; }
    .conversation-select select:focus { border-color: var(--navy); background: var(--surface); box-shadow: 0 0 0 3px rgb(17 30 54 / 10%); }
    .conversation-select > svg { position: absolute; right: 9px; width: 12px; height: 12px; pointer-events: none; fill: none; stroke: var(--muted); stroke-width: 1.8; stroke-linecap: round; stroke-linejoin: round; }
    .toolbar-create {
      width: 30px;
      height: 30px;
      flex: 0 0 30px;
      border-radius: 8px;
      background: var(--navy-soft);
      color: var(--navy);
      transition: background 140ms ease, transform 140ms ease;
    }
    .toolbar-create:hover { background: var(--navy-tint); }
    .toolbar-create svg { width: 14px; height: 14px; fill: none; stroke: currentColor; stroke-width: 1.8; stroke-linecap: round; }

    .pinned-banner {
      position: relative;
      z-index: var(--z-sticky);
      display: flex;
      min-width: 0;
      align-items: center;
      gap: 8px;
      margin: 8px 11px 0;
      padding: 7px 9px;
      border: 1px solid #f0dfa8;
      border-radius: 9px;
      background: #fefbf0;
      color: #6b4e16;
      text-align: left;
    }
    .pin-symbol {
      display: grid;
      width: 22px;
      height: 22px;
      flex: 0 0 22px;
      place-items: center;
      padding: 0;
      border: 0;
      border-radius: 6px;
      background: #f8ecc7;
      color: #9a6b13;
      cursor: pointer;
    }
    .pin-symbol svg { width: 12px; height: 12px; fill: none; stroke: currentColor; stroke-width: 1.7; stroke-linecap: round; stroke-linejoin: round; }
    .pinned-copy { display: flex; min-width: 0; flex: 1; flex-direction: column; gap: 1px; }
    .pinned-copy strong, .pinned-copy small { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .pinned-copy strong { font-size: .66rem; font-weight: 700; }
    .pinned-copy small { color: #8c6d2c; font-size: .63rem; }
    .unpin-label {
      display: grid;
      width: 20px;
      height: 20px;
      flex: 0 0 20px;
      place-items: center;
      border: 0;
      border-radius: 6px;
      background: transparent;
      color: inherit;
      cursor: pointer;
    }
    .unpin-label:hover { background: #f8ecc7; }
    .unpin-label svg { width: 11px; height: 11px; fill: none; stroke: currentColor; stroke-width: 1.8; stroke-linecap: round; }

    .messages {
      display: flex;
      min-height: 0;
      flex: 1;
      flex-direction: column;
      gap: 10px;
      overflow-y: auto;
      padding: 13px 12px 12px;
      scroll-behavior: smooth;
    }
    .messages::-webkit-scrollbar, .people-list::-webkit-scrollbar, .candidate-list::-webkit-scrollbar, .wide-sidebar::-webkit-scrollbar { width: 5px; }
    .messages::-webkit-scrollbar-thumb, .people-list::-webkit-scrollbar-thumb, .candidate-list::-webkit-scrollbar-thumb, .wide-sidebar::-webkit-scrollbar-thumb { border-radius: 999px; background: #cbd5e1; }
    .message-row { display: flex; align-items: flex-end; gap: 7px; }
    .message-row.mine { flex-direction: row-reverse; }
    .message-avatar, .person-avatar, .candidate-avatar {
      position: relative;
      display: grid;
      flex: 0 0 auto;
      place-items: center;
      border-radius: 50%;
      background: var(--navy-tint);
      color: var(--navy);
      font-weight: 750;
    }
    .message-avatar { width: 26px; height: 26px; font-size: .56rem; }
    .message-content { display: flex; max-width: 82%; min-width: 0; flex-direction: column; gap: 3px; }
    .mine .message-content { align-items: flex-end; }
    .message-author { padding-left: 3px; color: var(--navy); font-size: .64rem; font-weight: 700; }
    .message-bubble {
      min-width: 68px;
      max-width: 100%;
      padding: 8px 10px 5px;
      border: 1px solid var(--border);
      border-radius: 4px 12px 12px 12px;
      background: var(--surface);
      box-shadow: 0 1px 3px rgb(17 30 54 / 4%);
    }
    .mine .message-bubble {
      border-color: var(--navy);
      border-radius: 12px 12px 4px 12px;
      background: linear-gradient(135deg, var(--navy) 0%, #192b4c 100%);
      color: #fff;
      box-shadow: 0 2px 8px rgb(17 30 54 / 14%);
    }
    .pinned-message .message-bubble { outline: 2px solid #eab308; outline-offset: 1px; }
    .message-bubble p { margin: 0; font-size: .77rem; line-height: 1.48; overflow-wrap: anywhere; }
    .message-meta { display: flex; align-items: center; justify-content: flex-end; gap: 3px; margin-top: 3px; }
    .message-meta time { color: var(--muted); font-size: .59rem; font-variant-numeric: tabular-nums; }
    .mine .message-meta time { color: rgb(255 255 255 / 68%); }
    .pin-message {
      display: grid;
      width: 20px;
      height: 20px;
      place-items: center;
      border: 0;
      border-radius: 5px;
      background: transparent;
      color: var(--muted);
      opacity: .55;
      cursor: pointer;
      transition: opacity 140ms ease, background 140ms ease, color 140ms ease;
    }
    .mine .pin-message { color: rgb(255 255 255 / 70%); }
    .message-row:hover .pin-message, .pin-message:focus-visible, .pin-message.is-pinned { opacity: 1; }
    .pin-message:hover { background: rgb(17 30 54 / 7%); }
    .mine .pin-message:hover { background: rgb(255 255 255 / 12%); }
    .pin-message svg { width: 11px; height: 11px; fill: none; stroke: currentColor; stroke-width: 1.6; stroke-linecap: round; stroke-linejoin: round; }
    .pin-message.is-pinned { color: #eab308; }

    .attachment-list { display: grid; gap: 5px; margin-top: 5px; }
    .attachment-card {
      display: flex;
      width: 100%;
      min-width: 0;
      align-items: center;
      gap: 7px;
      padding: 6px 7px;
      border: 1px solid var(--border);
      border-radius: 8px;
      background: var(--canvas);
      color: var(--navy);
      text-align: left;
      font: inherit;
      cursor: pointer;
      transition: background 140ms ease;
    }
    .mine .attachment-card { border-color: rgb(255 255 255 / 18%); background: rgb(255 255 255 / 10%); color: #fff; }
    .attachment-card:hover { background: var(--navy-soft); }
    .mine .attachment-card:hover { background: rgb(255 255 255 / 18%); }
    .attachment-icon {
      display: grid;
      width: 26px;
      height: 26px;
      flex: 0 0 26px;
      place-items: center;
      border-radius: 6px;
      background: var(--navy-tint);
      font-size: .56rem;
      font-weight: 800;
    }
    .mine .attachment-icon { background: rgb(255 255 255 / 15%); }
    .attachment-info { display: flex; min-width: 0; flex-direction: column; gap: 1px; }
    .attachment-info strong, .attachment-info small { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .attachment-info strong { max-width: 175px; font-size: .65rem; }
    .attachment-info small { color: var(--muted); font-size: .57rem; }
    .mine .attachment-info small { color: rgb(255 255 255 / 70%); }
    .attachment-open { margin-left: auto; color: var(--muted); font-size: .72rem; }
    .mine .attachment-open { color: rgb(255 255 255 / 75%); }
    .image-attachment-preview {
      position: relative;
      display: block;
      width: min(100%, 248px);
      height: 156px;
      overflow: hidden;
      padding: 0;
      border: 1px solid rgb(17 30 54 / 12%);
      border-radius: 10px;
      background: var(--navy-tint);
      cursor: zoom-in;
    }
    .image-attachment-preview img { width: 100%; height: 100%; object-fit: cover; transition: transform 180ms ease; }
    .image-attachment-preview:hover img { transform: scale(1.03); }
    .image-attachment-preview > span {
      position: absolute;
      right: 6px;
      bottom: 6px;
      left: 6px;
      padding: 4px 7px;
      border-radius: 6px;
      background: rgb(11 20 38 / 74%);
      color: #fff;
      font-size: .58rem;
      text-align: center;
      backdrop-filter: blur(4px);
    }
    .pdf-attachment-preview {
      width: min(100%, 264px);
      overflow: hidden;
      border: 1px solid var(--border);
      border-radius: 9px;
      background: var(--surface);
      cursor: zoom-in;
    }
    .pdf-attachment-preview:focus-visible { outline: 2.5px solid var(--accent); outline-offset: 2px; }
    .pdf-attachment-preview iframe { display: block; width: 100%; height: 126px; border: 0; background: var(--canvas); pointer-events: none; }
    .pdf-preview-caption { display: flex; flex-direction: column; gap: 2px; padding: 6px 8px; }
    .pdf-preview-caption strong { overflow: hidden; color: var(--navy); font-size: .63rem; text-overflow: ellipsis; white-space: nowrap; }
    .pdf-preview-caption span { color: var(--muted); font-size: .57rem; }
    .voice-attachment {
      width: min(100%, 264px);
      padding: 7px 8px;
      border: 1px solid var(--border);
      border-radius: 9px;
      background: var(--canvas);
      color: var(--navy);
    }
    .mine .voice-attachment { border-color: rgb(255 255 255 / 18%); background: rgb(255 255 255 / 10%); color: #fff; }
    .voice-attachment-heading { display: flex; align-items: center; gap: 7px; margin-bottom: 5px; }
    .voice-wave-icon {
      display: grid;
      width: 24px;
      height: 24px;
      flex: 0 0 24px;
      place-items: center;
      border-radius: 7px;
      background: var(--navy-tint);
    }
    .voice-wave-icon svg { width: 13px; height: 13px; fill: none; stroke: currentColor; stroke-width: 1.7; stroke-linecap: round; }
    .mine .voice-wave-icon { background: rgb(255 255 255 / 15%); }
    .voice-attachment-heading > span:last-child { display: flex; flex-direction: column; gap: 1px; }
    .voice-attachment-heading strong { font-size: .64rem; }
    .voice-attachment-heading small { color: var(--muted); font-size: .57rem; font-variant-numeric: tabular-nums; }
    .mine .voice-attachment-heading small { color: rgb(255 255 255 / 72%); }
    .voice-attachment audio { display: block; width: 100%; height: 32px; }

    .empty-state {
      display: flex;
      flex: 1;
      flex-direction: column;
      align-items: center;
      justify-content: center;
      padding: 24px;
      color: var(--muted);
      text-align: center;
    }
    .empty-icon {
      display: grid;
      width: 36px;
      height: 36px;
      place-items: center;
      margin-bottom: 10px;
      border-radius: 11px;
      background: var(--navy-soft);
      color: var(--navy);
    }
    .empty-icon svg { width: 16px; height: 16px; fill: none; stroke: currentColor; stroke-width: 1.7; stroke-linecap: round; stroke-linejoin: round; }
    .empty-state strong { color: var(--navy); font-size: .82rem; }
    .empty-state p { max-width: 220px; margin: 5px 0 0; font-size: .7rem; line-height: 1.5; }

    .chat-composer { flex: 0 0 auto; padding: 9px 11px 8px; border-top: 1px solid var(--border); background: var(--surface); }
    .composer-row { display: flex; align-items: center; gap: 6px; }
    .attach-button {
      display: grid;
      width: 32px;
      height: 32px;
      flex: 0 0 32px;
      place-items: center;
      border-radius: 8px;
      color: var(--muted);
      cursor: pointer;
      transition: background 140ms ease, color 140ms ease;
    }
    .attach-button:hover { background: var(--navy-soft); color: var(--navy); }
    .attach-button:focus-within { outline: 2.5px solid rgb(17 30 54 / 28%); outline-offset: 1px; }
    .attach-button input { position: absolute; width: 1px; height: 1px; overflow: hidden; clip: rect(0, 0, 0, 0); }
    .attach-button svg { width: 15px; height: 15px; fill: none; stroke: currentColor; stroke-width: 1.75; stroke-linecap: round; stroke-linejoin: round; }
    .message-input {
      min-width: 0;
      height: 34px;
      flex: 1;
      padding: 0 11px;
      border: 1px solid var(--border);
      border-radius: 9px;
      outline: none;
      background: var(--canvas);
      color: var(--ink);
      font: inherit;
      font-size: .75rem;
      transition: border-color 140ms ease, box-shadow 140ms ease, background 140ms ease;
    }
    .message-input::placeholder { color: #94a3b8; }
    .message-input:focus { border-color: var(--navy); background: var(--surface); box-shadow: 0 0 0 3px rgb(17 30 54 / 10%); }
    .send-button, .voice-button, .voice-cancel-button, .recording-stop-button {
      display: grid;
      width: 32px;
      height: 32px;
      flex: 0 0 32px;
      place-items: center;
      border: 0;
      border-radius: 8px;
      cursor: pointer;
      transition: transform 140ms ease, background 140ms ease;
    }
    .send-button { background: var(--navy); color: #fff; }
    .send-button:hover:not(:disabled) { background: var(--navy-hover); }
    .send-button:disabled { background: #cbd5e1; cursor: default; }
    .send-button svg, .voice-button svg, .recording-stop-button svg {
      width: 14px;
      height: 14px;
      fill: none;
      stroke: currentColor;
      stroke-width: 1.75;
      stroke-linecap: round;
      stroke-linejoin: round;
    }
    .voice-button { background: var(--navy-soft); color: var(--navy); }
    .voice-button:hover { background: var(--navy-tint); }
    .voice-cancel-button { background: var(--danger-soft); color: var(--danger); }
    .voice-cancel-button:hover { background: #fee2e2; }
    .voice-cancel-button svg { width: 13px; height: 13px; fill: none; stroke: currentColor; stroke-width: 1.8; stroke-linecap: round; }
    .recording-stop-button { background: #dcfce7; color: #15803d; }
    .recording-stop-button:hover { background: #bbf7d0; }
    .recording-status {
      display: flex;
      align-items: center;
      gap: 8px;
      margin-bottom: 7px;
      padding: 7px 10px;
      border: 1px solid #fecaca;
      border-radius: 9px;
      background: var(--danger-soft);
      color: #991b1b;
    }
    .recording-status strong { font-size: .67rem; }
    .recording-status time { font-variant-numeric: tabular-nums; font-size: .67rem; font-weight: 750; }
    .recording-indicator {
      width: 7px;
      height: 7px;
      border-radius: 50%;
      background: var(--danger);
      box-shadow: 0 0 0 4px rgb(220 38 38 / 14%);
      animation: recording-pulse 1.2s ease-in-out infinite;
    }
    .recording-wave { margin-left: auto; color: #dc2626; font-size: .68rem; letter-spacing: .12em; }
    .voice-error { margin: 0 0 7px; padding: 6px 9px; border-radius: 8px; background: var(--danger-soft); color: #991b1b; font-size: .65rem; }
    @keyframes recording-pulse { 50% { box-shadow: 0 0 0 7px rgb(220 38 38 / 5%); opacity: .65; } }
    .composer-hint { margin: 5px 0 0 38px; color: #94a3b8; font-size: .59rem; }
    .pending-files { display: flex; flex-wrap: wrap; gap: 5px; margin-bottom: 7px; }
    .file-chip {
      display: inline-flex;
      max-width: 100%;
      align-items: center;
      gap: 5px;
      padding: 3px 7px;
      border: 1px solid var(--border);
      border-radius: 7px;
      background: var(--canvas);
      color: var(--navy);
      font-size: .61rem;
    }
    .file-chip span { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .file-chip button { border: 0; background: transparent; color: var(--muted); font-size: .82rem; cursor: pointer; }

    .people-panel { display: flex; min-height: 0; flex: 1; flex-direction: column; background: var(--surface); }
    .panel-heading { display: flex; align-items: flex-start; justify-content: space-between; padding: 15px 14px 12px; border-bottom: 1px solid var(--border); }
    .panel-heading h2 { margin: 0; color: var(--navy); font-size: .88rem; }
    .panel-heading p { margin: 3px 0 0; color: var(--muted); font-size: .67rem; }
    .text-button {
      padding: 5px 9px;
      border: 0;
      border-radius: 7px;
      background: var(--navy-soft);
      color: var(--navy);
      font: inherit;
      font-size: .65rem;
      font-weight: 650;
      cursor: pointer;
    }
    .text-button:hover { background: var(--navy-tint); }
    .people-list { overflow-y: auto; padding: 6px 10px; }
    .person-row { display: flex; align-items: center; gap: 9px; padding: 9px 4px; border-bottom: 1px solid var(--border-subtle); }
    .person-avatar { width: 34px; height: 34px; font-size: .62rem; }
    .person-avatar i { position: absolute; right: -1px; bottom: 0; width: 9px; height: 9px; border: 2px solid var(--surface); border-radius: 50%; background: #94a3b8; }
    .person-avatar i.is-online { background: var(--online); }
    .person-name { display: flex; min-width: 0; flex: 1; flex-direction: column; gap: 2px; }
    .person-name strong { overflow: hidden; color: var(--ink); font-size: .73rem; text-overflow: ellipsis; white-space: nowrap; }
    .person-name small { color: var(--muted); font-size: .61rem; }
    .message-person { width: 28px; height: 28px; border-radius: 8px; background: var(--navy-soft); color: var(--navy); transition: background 140ms ease; }
    .message-person:hover { background: var(--navy-tint); }
    .message-person svg { width: 13px; height: 13px; fill: none; stroke: currentColor; stroke-width: 1.7; stroke-linecap: round; stroke-linejoin: round; }

    .dialog-backdrop {
      position: absolute;
      z-index: var(--z-dialog);
      inset: 0;
      display: grid;
      place-items: center;
      padding: 16px;
      background: rgb(11 20 38 / 52%);
      backdrop-filter: blur(3px);
    }
    .group-dialog {
      width: min(100%, 340px);
      max-height: 100%;
      overflow-y: auto;
      padding: 18px;
      border: 1px solid var(--border);
      border-radius: 14px;
      background: var(--surface);
      box-shadow: 0 20px 56px rgb(11 20 38 / 26%);
    }
    .dialog-heading { display: flex; align-items: flex-start; justify-content: space-between; margin-bottom: 16px; }
    .dialog-kicker { color: var(--accent); font-size: .6rem; font-weight: 750; letter-spacing: .09em; text-transform: uppercase; }
    .dialog-heading h2 { margin: 3px 0 0; color: var(--navy); font-size: 1rem; letter-spacing: -.01em; }
    .dialog-close {
      width: 26px;
      height: 26px;
      border-radius: 7px;
      background: var(--navy-soft);
      color: var(--muted);
      transition: background 140ms ease, color 140ms ease;
    }
    .dialog-close:hover { background: var(--navy-tint); color: var(--navy); }
    .dialog-close svg { width: 12px; height: 12px; fill: none; stroke: currentColor; stroke-width: 1.85; stroke-linecap: round; }
    .field-label { display: block; margin-bottom: 6px; color: var(--ink-secondary); font-size: .68rem; font-weight: 700; }
    .group-name-input {
      width: 100%;
      height: 36px;
      box-sizing: border-box;
      margin-bottom: 14px;
      padding: 0 11px;
      border: 1px solid var(--border);
      border-radius: 8px;
      outline: none;
      background: var(--canvas);
      color: var(--ink);
      font: inherit;
      font-size: .74rem;
    }
    .group-name-input:focus { border-color: var(--navy); background: var(--surface); box-shadow: 0 0 0 3px rgb(17 30 54 / 10%); }
    .member-label { margin-bottom: 5px; }
    .candidate-list { max-height: 185px; overflow-y: auto; padding: 3px 0; }
    .candidate-row { display: flex; align-items: center; gap: 9px; padding: 7px 6px; border-radius: 8px; color: var(--ink); font-size: .71rem; cursor: pointer; }
    .candidate-row:hover { background: var(--navy-soft); }
    .candidate-row input { accent-color: var(--navy); }
    .candidate-avatar { width: 26px; height: 26px; font-size: .54rem; }
    .candidate-row .online-dot { margin-left: auto; }
    .group-error { margin: 8px 0 0; color: var(--danger); font-size: .66rem; }
    .dialog-actions { display: flex; justify-content: flex-end; gap: 8px; margin-top: 15px; }
    .cancel-button, .create-button { min-height: 34px; padding: 0 12px; border-radius: 8px; font: inherit; font-size: .68rem; font-weight: 700; cursor: pointer; transition: background 140ms ease; }
    .cancel-button { border: 1px solid var(--border); background: var(--surface); color: var(--ink-secondary); }
    .cancel-button:hover { background: var(--canvas); }
    .create-button { border: 1px solid var(--navy); background: var(--navy); color: #fff; }
    .create-button:hover:not(:disabled) { background: var(--navy-hover); }
    .create-button:disabled { border-color: #cbd5e1; background: #cbd5e1; cursor: default; }
    .visually-hidden { position: absolute; width: 1px; height: 1px; overflow: hidden; clip: rect(0, 0, 0, 0); white-space: nowrap; }

    /* ── Recherche ── */
    .search-dialog {
      width: min(100%, 400px);
      max-height: min(520px, 90%);
      display: flex;
      flex-direction: column;
      overflow: hidden;
      border: 1px solid var(--border);
      border-radius: 14px;
      background: var(--surface);
      box-shadow: 0 20px 56px rgb(11 20 38 / 26%);
    }
    .search-dialog-head {
      display: flex;
      align-items: center;
      gap: 9px;
      padding: 11px 12px;
      border-bottom: 1px solid var(--border);
      background: var(--surface);
    }
    .search-dialog-head > svg { width: 15px; height: 15px; flex: 0 0 15px; fill: none; stroke: var(--muted); stroke-width: 1.8; stroke-linecap: round; }
    .search-dialog-input {
      min-width: 0;
      flex: 1;
      border: 0;
      outline: 0;
      background: transparent;
      color: var(--ink);
      font: inherit;
      font-size: .78rem;
    }
    .search-dialog-input::placeholder { color: #94a3b8; }
    .search-results { overflow-y: auto; padding: 6px; }
    .search-empty { padding: 16px; color: var(--muted); font-size: .72rem; text-align: center; }
    .search-result-row {
      display: flex;
      width: 100%;
      align-items: center;
      gap: 10px;
      padding: 8px 9px;
      border: 0;
      border-radius: 9px;
      background: transparent;
      color: var(--ink);
      font: inherit;
      text-align: left;
      cursor: pointer;
      transition: background 120ms ease;
    }
    .search-result-row:hover { background: var(--navy-soft); }
    .search-result-icon { font-size: .9rem; flex: 0 0 auto; }
    .search-result-text { display: flex; min-width: 0; flex: 1; flex-direction: column; gap: 1px; }
    .search-result-text strong { overflow: hidden; font-size: .72rem; font-weight: 650; text-overflow: ellipsis; white-space: nowrap; }
    .search-result-text small { color: var(--muted); font-size: .62rem; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .search-result-kind { padding: 1px 7px; border-radius: 99px; background: var(--navy-tint); color: var(--navy); font-size: .58rem; font-weight: 700; white-space: nowrap; }

    /* ── Modale zoom (sans header) ── */
    .viewer-backdrop {
      position: fixed;
      z-index: var(--z-viewer);
      inset: 0;
      display: grid;
      place-items: center;
      padding: clamp(10px, 3vw, 32px);
      background: rgb(11 20 38 / 88%);
      backdrop-filter: blur(6px);
      pointer-events: auto;
    }
    .attachment-viewer {
      position: relative;
      display: flex;
      width: min(100%, 1240px);
      height: min(100%, 880px);
      min-height: 240px;
      flex-direction: column;
      overflow: hidden;
      border-radius: 14px;
      background: var(--navy-deep);
      box-shadow: 0 28px 84px rgb(0 0 0 / 56%);
    }
    .attachment-viewer.is-image {
      width: auto;
      height: auto;
      max-width: 100%;
      max-height: 100%;
      background: transparent;
      box-shadow: none;
    }
    .viewer-close-float, .viewer-download-float {
      position: absolute;
      top: 10px;
      z-index: 10;
      display: grid;
      width: 32px;
      height: 32px;
      place-items: center;
      padding: 0;
      border: 1px solid rgb(255 255 255 / 18%);
      border-radius: 9px;
      background: rgb(11 20 38 / 72%);
      color: #fff;
      cursor: pointer;
      backdrop-filter: blur(4px);
      transition: background 140ms ease;
    }
    .viewer-close-float { right: 10px; }
    .viewer-download-float { right: 50px; }
    .viewer-close-float:hover, .viewer-download-float:hover { background: rgb(11 20 38 / 94%); }
    .viewer-close-float svg, .viewer-download-float svg {
      width: 13px; height: 13px; fill: none; stroke: currentColor;
      stroke-width: 1.9; stroke-linecap: round; stroke-linejoin: round;
    }
    .viewer-stage { display: grid; min-height: 0; flex: 1; place-items: center; overflow: auto; background: transparent; }
    .viewer-image { display: block; max-width: 100%; max-height: min(88vh, 880px); object-fit: contain; border-radius: 12px; }
    .viewer-pdf { width: 100%; height: 100%; min-height: 400px; border: 0; background: var(--canvas); }
    .viewer-audio {
      display: flex;
      width: min(400px, 90%);
      flex-direction: column;
      align-items: center;
      gap: 14px;
      padding: 26px;
      border: 1px solid rgb(255 255 255 / 12%);
      border-radius: 14px;
      background: var(--navy);
      color: #fff;
    }
    .viewer-audio-icon {
      display: grid;
      width: 52px;
      height: 52px;
      place-items: center;
      border-radius: 14px;
      background: rgb(255 255 255 / 10%);
      color: #93c5fd;
    }
    .viewer-audio-icon svg { width: 22px; height: 22px; fill: none; stroke: currentColor; stroke-width: 1.7; stroke-linecap: round; }
    .viewer-audio audio { width: 100%; }
    .text-document-preview {
      width: min(900px, 92%);
      max-height: 92%;
      overflow: auto;
      margin: 0;
      padding: 22px;
      border-radius: 10px;
      background: var(--surface);
      color: var(--ink);
      font: .8rem/1.65 ui-monospace, SFMono-Regular, Menlo, monospace;
      white-space: pre-wrap;
      overflow-wrap: anywhere;
    }
    .document-fallback {
      display: flex;
      width: min(420px, 90%);
      flex-direction: column;
      align-items: center;
      gap: 10px;
      padding: 28px;
      border: 1px solid var(--border);
      border-radius: 14px;
      background: var(--surface);
      color: var(--navy);
      text-align: center;
    }
    .document-fallback-icon {
      display: grid;
      min-width: 52px;
      height: 52px;
      place-items: center;
      padding: 0 10px;
      border-radius: 14px;
      background: var(--navy-soft);
      color: var(--navy);
      font-size: .78rem;
      font-weight: 800;
    }
    .document-fallback p { margin: 0; color: var(--muted); font-size: .72rem; line-height: 1.55; }
    .viewer-download {
      display: inline-flex;
      min-height: 34px;
      align-items: center;
      padding: 0 14px;
      border-radius: 8px;
      background: var(--navy);
      color: #fff;
      font-size: .68rem;
      font-weight: 700;
      text-decoration: none;
    }
    .viewer-download:hover { background: var(--navy-hover); }

    .call-backdrop { z-index: var(--z-call-dialog); }
    .call-dialog {
      position: relative;
      display: flex;
      width: min(100%, 370px);
      flex-direction: column;
      align-items: center;
      padding: 28px 22px 22px;
      border: 1px solid var(--border);
      border-radius: 16px;
      background: linear-gradient(180deg, #ffffff 0%, #f5f7fb 100%);
      box-shadow: 0 22px 64px rgb(11 20 38 / 28%);
      text-align: center;
    }
    .call-close { position: absolute; top: 12px; right: 12px; }
    .call-avatar {
      display: grid;
      width: 58px;
      height: 58px;
      place-items: center;
      margin-bottom: 12px;
      border: 3px solid var(--navy-tint);
      border-radius: 50%;
      background: linear-gradient(145deg, var(--navy-hover), var(--navy-deep));
      color: #fff;
      font-size: 1rem;
      font-weight: 750;
      box-shadow: 0 8px 20px rgb(17 30 54 / 20%);
    }
    .call-dialog h2 { margin: 4px 0 2px; color: var(--navy); font-size: 1.1rem; }
    .call-person-name { color: var(--ink-secondary); font-size: .75rem; }
    .call-explanation { margin: 12px 0 14px; color: var(--muted); font-size: .71rem; line-height: 1.55; }
    .microphone-status { width: 100%; box-sizing: border-box; margin: 0 0 12px; padding: 8px 10px; border-radius: 8px; background: var(--navy-soft); color: var(--navy); font-size: .68rem; line-height: 1.45; }
    .mic-test-button { min-height: 36px; }

    /* ── Replié : seul le launcher flottant reste ── */
    .chat-shell.collapsed {
      height: 0;
      overflow: visible;
      background: transparent;
      box-shadow: none;
    }
    .collapsed-launcher {
      position: fixed;
      right: calc(-1px + env(safe-area-inset-right, 0px));
      bottom: calc(50vh + env(safe-area-inset-bottom, 0px));
      z-index: var(--z-launcher);
      display: grid;
      width: 44px;
      height: 44px;
      place-items: center;
      padding: 0;
      border-bottom-left-radius:10px;
      border-top-left-radius:10px;
      background: linear-gradient(145deg, var(--navy-hover), var(--navy-deep));
      color: #fff;
      cursor: pointer;
      pointer-events: auto;
      box-shadow: 0 6px 18px rgb(11 20 38 / 34%), 0 1px 4px rgb(0 0 0 / 16%);
      transition: transform 160ms ease, box-shadow 160ms ease;
    }
    .collapsed-launcher:hover {
      transform: translateY(-2px);
      box-shadow: 0 10px 24px rgb(11 20 38 / 40%), 0 2px 6px rgb(0 0 0 / 18%);
    }
    .collapsed-launcher:active { transform: scale(.95); }
    .collapsed-launcher:focus-visible { outline: 2.5px solid #93c5fd; outline-offset: 2px; }
    .collapsed-icon { display: grid; place-items: center; }
    .collapsed-icon svg { width: 20px; height: 20px; fill: none; stroke: #fff; stroke-width: 1.7; stroke-linecap: round; stroke-linejoin: round; }
    .collapsed-count {
      position: absolute;
      top: -5px;
      right: 30px;
      display: grid;
      min-width: 16px;
      height: 16px;
      place-items: center;
      padding: 0 3px;
      border: 2px solid var(--surface);
      border-radius: 999px;
      background: var(--online);
      color: #062814;
      font-size: .52rem;
      font-weight: 800;
    }
    .collapsed-tooltip {
      position: absolute;
      z-index: var(--z-tooltip);
      right: 0;
      bottom: calc(100% + 8px);
      padding: 5px 8px;
      transform: translateY(4px);
      border-radius: 7px;
      background: var(--navy);
      color: #fff;
      font-size: .63rem;
      font-weight: 650;
      white-space: nowrap;
      opacity: 0;
      visibility: hidden;
      pointer-events: none;
      transition: opacity 140ms ease, transform 140ms ease, visibility 140ms;
    }
    .collapsed-launcher:hover .collapsed-tooltip,
    .collapsed-launcher:focus-visible .collapsed-tooltip { transform: none; opacity: 1; visibility: visible; }

    /* Apparition douce à l'ouverture (opacité seulement, pas de transform) */
    .chat-shell:not(.collapsed) { animation: chat-fade-in 160ms ease-out; }
    @keyframes chat-fade-in { from { opacity: 0; } }

    button:focus-visible, a:focus-visible, select:focus-visible, input:focus-visible { outline: 2.5px solid rgb(59 130 246 / 55%); outline-offset: 2px; }

    @media (max-width: 420px) {
      .chat-header { gap: 6px; padding-inline: 9px; }
      .header-actions { gap: 2px; }
      .header-action { width: 28px; height: 28px; }
      .chat-header-left { gap: 7px; }
      .chat-heading strong { max-width: 108px; }
      .messages { padding-inline: 9px; }
      .message-content { max-width: 88%; }
    }
    @media (max-width: 560px) {
      .chat-body.is-wide .wide-sidebar { display: none; }
    }
    @media (prefers-reduced-motion: reduce) {
      *, *::before, *::after { scroll-behavior: auto !important; transition-duration: .01ms !important; animation-duration: .01ms !important; }
    }
  `]
})
export class ChatComponent implements AfterViewChecked, OnDestroy {
  @Input() expanded = true;
  @Input() wide = false;
  @Input() onToggle: () => void = () => {};
  @Input() onToggleWide: () => void = () => {};

  @ViewChild('msgList') private msgList?: ElementRef<HTMLElement>;

  @HostBinding('class.is-collapsed') get isCollapsed(): boolean {
    return !this.expanded;
  }

  @HostListener('document:keydown.escape')
  onEscape(): void {
    if (this.searchOpen) { this.closeSearch(); return; }
    if (this.selectedAttachment) this.closeAttachmentPreview();
    else if (this.callDialogOpen) this.closeCallDialog();
    else if (this.showCreateGroup) this.closeGroupDialog();
  }

  private readonly auth = inject(AuthService);
  private readonly sanitizer = inject(DomSanitizer);
  private idCounter = 100;
  private prevMessageKey = '';
  private mediaRecorder?: MediaRecorder;
  private recordingStream?: MediaStream;
  private recordingInterval?: number;
  private recordingChunks: Blob[] = [];
  private saveRecordingOnStop = false;
  private recordingConversationId = 'general';

  draft = '';
  activeConversationId = 'general';
  showPeople = false;
  showCreateGroup = false;
  selectedAttachment: ChatAttachment | null = null;
  callDialogOpen = false;
  microphoneBusy = false;
  microphoneStatus = '';
  isRecording = false;
  recordingSeconds = 0;
  voiceError = '';
  groupName = '';
  groupError = '';
  pendingAttachments: ChatAttachment[] = [];

  // ── Recherche ──
  searchOpen = false;
  readonly searchQuery = signal('');
  readonly searchResults = computed(() => {
    const q = this.searchQuery().trim().toLowerCase();
    if (!q) return [];
    type R = { kind: 'person' | 'group' | 'message'; label: string; sub: string; conversationId: string; messageId?: number };
    const results: R[] = [];
    for (const user of this.onlineUsers) {
      if (user.name.toLowerCase().includes(q))
        results.push({ kind: 'person', label: user.name, sub: 'En ligne', conversationId: `direct-${user.id}` });
    }
    for (const conv of this.conversations) {
      if (conv.title.toLowerCase().includes(q))
        results.push({ kind: 'group', label: conv.title, sub: conv.kind === 'channel' ? 'Canal' : conv.kind === 'group' ? 'Groupe' : 'Privé', conversationId: conv.id });
    }
    for (const conv of this.conversations) {
      for (const msg of conv.messages) {
        if (msg.text.toLowerCase().includes(q))
          results.push({ kind: 'message', label: msg.text.slice(0, 60) + (msg.text.length > 60 ? '…' : ''), sub: `${msg.author} · ${conv.title}`, conversationId: conv.id, messageId: msg.id });
      }
    }
    return results.slice(0, 20);
  });

  openSearch(): void { this.searchOpen = true; this.searchQuery.set(''); }
  closeSearch(): void { this.searchOpen = false; this.searchQuery.set(''); }

  selectSearchResult(result: { kind: 'person' | 'group' | 'message'; conversationId: string; messageId?: number }): void {
    if (result.kind === 'person') {
      const userId = result.conversationId.replace('direct-', '');
      const user = this.onlineUsers.find(u => u.id === userId);
      if (user) this.openDirectChat(user);
    } else {
      const existing = this.conversations.find(c => c.id === result.conversationId);
      if (existing) { this.activeConversationId = result.conversationId; this.showPeople = false; }
    }
    this.closeSearch();
    if (result.messageId) {
      setTimeout(() => {
        this.msgList?.nativeElement.querySelector(`#message-${result.messageId}`)?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }, 80);
    }
  }

  readonly onlineUsers: ChatUser[] = [
    { id: 'sonia', name: 'Sonia Mansouri', initials: 'SM', online: true },
    { id: 'amira', name: 'Amira Bensalem', initials: 'AB', online: true },
    { id: 'karim', name: 'Karim Trabelsi', initials: 'KT', online: true },
    { id: 'yassine', name: 'Yassine Hamdi', initials: 'YH', online: true },
    { id: 'ines', name: 'Inès Gharbi', initials: 'IG', online: true }
  ];

  readonly groupCandidates: GroupCandidate[] = this.onlineUsers.map((user) => ({
    ...user,
    selected: false
  }));

  readonly conversations: Conversation[] = [
    {
      id: 'general',
      title: 'Canal général',
      kind: 'channel',
      participants: this.onlineUsers.map((user) => user.id),
      messages: [
        { id: 1, author: 'Sonia Mansouri', avatar: 'SM', text: 'Bonjour à tous ! Le cours de demain commence à 10h00.', time: '09:12', mine: false },
        { id: 2, author: 'Amira Bensalem', avatar: 'AB', text: 'Merci pour le rappel ! Est-ce qu’on aura le support de cours avant ?', time: '09:15', mine: false },
        { id: 3, author: 'Sonia Mansouri', avatar: 'SM', text: 'Oui, je l’envoie ce soir dans la section Documents.', time: '09:17', mine: false },
        { id: 4, author: 'Karim Trabelsi', avatar: 'KT', text: 'Super, merci beaucoup !', time: '09:20', mine: false },
        { id: 5, author: 'Yassine Hamdi', avatar: 'YH', text: 'Rappel : la session IELTS de jeudi est décalée à 15h00.', time: '10:05', mine: false },
        { id: 6, author: 'Moi', avatar: this.auth.currentUser()?.avatar ?? 'ME', text: 'Noté, merci Yassine !', time: '10:08', mine: true },
        { id: 7, author: 'Sonia Mansouri', avatar: 'SM', text: 'N’oubliez pas de préparer les exercices pages 34–36 pour demain.', time: '11:30', mine: false },
        { id: 8, author: 'Moi', avatar: this.auth.currentUser()?.avatar ?? 'ME', text: 'D’accord, je les ferai ce soir.', time: '11:45', mine: true }
      ]
    }
  ];

  get activeConversation(): Conversation {
    return this.conversations.find((conversation) => conversation.id === this.activeConversationId)
      ?? this.conversations[0]!;
  }

  get pinnedMessage(): Message | undefined {
    return this.activeConversation.messages.find(
      (message) => message.id === this.activeConversation.pinnedMessageId
    );
  }

  isImage(attachment: ChatAttachment): boolean {
    return attachment.type.startsWith('image/');
  }

  isPdf(attachment: ChatAttachment): boolean {
    return attachment.type === 'application/pdf' || attachment.name.toLowerCase().endsWith('.pdf');
  }

  isAudio(attachment: ChatAttachment): boolean {
    return attachment.type.startsWith('audio/');
  }

  isDocument(attachment: ChatAttachment): boolean {
    return !this.isImage(attachment) && !this.isPdf(attachment) && !this.isAudio(attachment);
  }

  isTextDocument(attachment: ChatAttachment): boolean {
    const extension = this.getFileExtension(attachment.name).toLowerCase();
    return attachment.type.startsWith('text/') || ['txt', 'md', 'csv', 'json', 'xml', 'log'].includes(extension);
  }

  isUserOnline(id: string | undefined): boolean {
    return this.onlineUsers.some((user) => user.id === id && user.online);
  }

  getInitials(name: string): string {
    return name.split(/\s+/).filter(Boolean).slice(0, 2).map((part) => part.charAt(0)).join('').toUpperCase();
  }

  getFileExtension(name: string): string {
    const extension = name.split('.').pop();
    return extension && extension !== name ? extension.slice(0, 5).toUpperCase() : 'FICHIER';
  }

  formatDuration(seconds: number): string {
    const minutes = Math.floor(seconds / 60);
    return `${minutes}:${String(seconds % 60).padStart(2, '0')}`;
  }

  ngAfterViewChecked(): void {
    const key = `${this.activeConversationId}:${this.activeConversation.messages.length}:${this.showPeople}`;
    if (key !== this.prevMessageKey) {
      this.prevMessageKey = key;
      if (!this.showPeople) {
        const element = this.msgList?.nativeElement;
        if (element) element.scrollTop = element.scrollHeight;
      }
    }
  }

  ngOnDestroy(): void {
    this.clearRecordingInterval();
    this.saveRecordingOnStop = false;
    if (this.mediaRecorder?.state === 'recording') this.mediaRecorder.stop();
    this.recordingStream?.getTracks().forEach((track) => track.stop());
    this.recordingStream = undefined;
    for (const attachment of this.pendingAttachments) {
      URL.revokeObjectURL(attachment.url);
    }
    for (const conversation of this.conversations) {
      for (const message of conversation.messages) {
        for (const attachment of message.attachments ?? []) {
          URL.revokeObjectURL(attachment.url);
        }
      }
    }
  }

  selectConversation(id: string): void {
    this.activeConversationId = id;
    this.showPeople = false;
  }

  openDirectChat(user: ChatUser): void {
    const id = `direct-${user.id}`;
    let conversation = this.conversations.find((item) => item.id === id);
    if (!conversation) {
      conversation = {
        id,
        title: user.name,
        kind: 'direct',
        participants: [user.id],
        messages: []
      };
      this.conversations.push(conversation);
    }
    this.activeConversationId = conversation.id;
    this.showPeople = false;
  }

  openCallDialog(): void {
    this.microphoneStatus = '';
    this.callDialogOpen = true;
  }

  closeCallDialog(): void {
    this.callDialogOpen = false;
  }

  async testMicrophone(): Promise<void> {
    this.microphoneBusy = true;
    this.microphoneStatus = '';
    try {
      if (!navigator.mediaDevices?.getUserMedia) {
        this.microphoneStatus = 'Ce navigateur ne permet pas de tester le microphone.';
        return;
      }
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      stream.getTracks().forEach((track) => track.stop());
      this.microphoneStatus = 'Microphone autorisé. L’appel avec un autre utilisateur attend la connexion WebRTC.';
    } catch {
      this.microphoneStatus = 'Accès au microphone refusé. Autorisez-le dans les réglages du navigateur.';
    } finally {
      this.microphoneBusy = false;
    }
  }

  openGroupDialog(): void {
    this.groupError = '';
    this.groupName = '';
    for (const candidate of this.groupCandidates) candidate.selected = false;
    this.showCreateGroup = true;
  }

  closeGroupDialog(): void {
    this.showCreateGroup = false;
    this.groupError = '';
  }

  createGroup(): void {
    const name = this.groupName.trim();
    const members = this.groupCandidates.filter((candidate) => candidate.selected);
    if (!name) return;
    if (members.length < 2) {
      this.groupError = 'Sélectionnez au moins deux membres pour créer un groupe.';
      return;
    }

    const conversation: Conversation = {
      id: `group-${this.nextId()}`,
      title: name,
      kind: 'group',
      participants: ['me', ...members.map((member) => member.id)],
      messages: []
    };
    this.conversations.push(conversation);
    this.activeConversationId = conversation.id;
    this.showPeople = false;
    this.closeGroupDialog();
  }

  togglePin(message: Message): void {
    this.activeConversation.pinnedMessageId =
      this.activeConversation.pinnedMessageId === message.id ? undefined : message.id;
  }

  scrollToPinned(): void {
    const element = this.msgList?.nativeElement;
    const pinnedId = this.activeConversation.pinnedMessageId;
    if (!element || pinnedId === undefined) return;
    element.querySelector(`#message-${pinnedId}`)?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  }

  async openAttachment(attachment: ChatAttachment): Promise<void> {
    this.selectedAttachment = attachment;
    if (!this.isTextDocument(attachment) || attachment.previewText !== undefined) return;
    if (attachment.size > 1_000_000) {
      attachment.previewText = 'Aperçu texte limité aux fichiers de moins de 1 Mo. Téléchargez le fichier pour le consulter.';
      return;
    }
    try {
      const response = await fetch(attachment.url);
      attachment.previewText = (await response.text()).slice(0, 12000);
    } catch {
      attachment.previewText = 'Impossible de lire l’aperçu. Téléchargez le fichier pour le consulter.';
    }
  }

  onAttachmentKeydown(event: KeyboardEvent, attachment: ChatAttachment): void {
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      void this.openAttachment(attachment);
    }
  }

  closeAttachmentPreview(): void {
    this.selectedAttachment = null;
  }

  async startVoiceRecording(): Promise<void> {
    this.voiceError = '';
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
      this.voiceError = 'L’enregistrement vocal n’est pas disponible dans ce navigateur.';
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      this.recordingStream = stream;
      this.recordingConversationId = this.activeConversationId;
      this.recordingChunks = [];
      this.recordingSeconds = 0;
      this.saveRecordingOnStop = false;

      const mimeType = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4']
        .find((type) => MediaRecorder.isTypeSupported(type));
      const recorder = mimeType
        ? new MediaRecorder(stream, { mimeType })
        : new MediaRecorder(stream);
      this.mediaRecorder = recorder;
      recorder.ondataavailable = (event) => {
        if (event.data.size) this.recordingChunks.push(event.data);
      };
      recorder.onstop = () => this.finishVoiceRecording();
      recorder.start(250);
      this.isRecording = true;
      this.recordingInterval = window.setInterval(() => this.recordingSeconds += 1, 1000);
    } catch {
      this.recordingStream?.getTracks().forEach((track) => track.stop());
      this.recordingStream = undefined;
      this.mediaRecorder = undefined;
      this.isRecording = false;
      this.voiceError = 'Autorisez l’accès au microphone pour enregistrer un message vocal.';
    }
  }

  stopVoiceRecording(): void {
    if (!this.mediaRecorder || this.mediaRecorder.state === 'inactive') return;
    this.saveRecordingOnStop = true;
    this.isRecording = false;
    this.clearRecordingInterval();
    this.mediaRecorder.stop();
  }

  cancelVoiceRecording(): void {
    this.saveRecordingOnStop = false;
    this.isRecording = false;
    this.clearRecordingInterval();
    if (this.mediaRecorder && this.mediaRecorder.state !== 'inactive') {
      this.mediaRecorder.stop();
    } else {
      this.recordingStream?.getTracks().forEach((track) => track.stop());
      this.recordingStream = undefined;
      this.mediaRecorder = undefined;
      this.recordingChunks = [];
      this.recordingSeconds = 0;
    }
  }

  private finishVoiceRecording(): void {
    const shouldSend = this.saveRecordingOnStop;
    const durationSeconds = this.recordingSeconds;
    const type = this.mediaRecorder?.mimeType || this.recordingChunks[0]?.type || 'audio/webm';
    const blob = new Blob(this.recordingChunks, { type });
    this.clearRecordingInterval();
    this.recordingStream?.getTracks().forEach((track) => track.stop());
    this.recordingStream = undefined;
    this.mediaRecorder = undefined;
    this.recordingChunks = [];
    this.isRecording = false;

    if (shouldSend && blob.size) {
      const conversation = this.conversations.find((item) => item.id === this.recordingConversationId);
      const attachment = this.createBlobAttachment(blob, durationSeconds, type);
      (conversation ?? this.activeConversation).messages.push({
        id: this.nextId(),
        author: 'Moi',
        avatar: this.auth.currentUser()?.avatar ?? 'ME',
        text: '',
        time: new Date().toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' }),
        mine: true,
        attachments: [attachment]
      });
    } else if (shouldSend) {
      this.voiceError = 'Aucun son n’a été enregistré. Réessayez.';
    }

    this.saveRecordingOnStop = false;
    this.recordingSeconds = 0;
  }

  private clearRecordingInterval(): void {
    if (this.recordingInterval !== undefined) {
      window.clearInterval(this.recordingInterval);
      this.recordingInterval = undefined;
    }
  }

  onFilesSelected(event: Event): void {
    const input = event.target as HTMLInputElement;
    for (const file of Array.from(input.files ?? [])) {
      this.pendingAttachments.push(this.createFileAttachment(file));
    }
    input.value = '';
  }

  private createFileAttachment(file: File): ChatAttachment {
    const type = file.type || this.inferMimeType(file.name);
    const url = URL.createObjectURL(file);
    return {
      id: this.nextId(),
      name: file.name,
      size: file.size,
      type,
      url,
      safeUrl: this.sanitizer.bypassSecurityTrustResourceUrl(url)
    };
  }

  private createBlobAttachment(blob: Blob, durationSeconds: number, type: string): ChatAttachment {
    const id = this.nextId();
    const extension = type.includes('mp4') ? 'm4a' : 'webm';
    const url = URL.createObjectURL(blob);
    return {
      id,
      name: `message-vocal-${id}.${extension}`,
      size: blob.size,
      type,
      url,
      safeUrl: this.sanitizer.bypassSecurityTrustResourceUrl(url),
      durationSeconds
    };
  }

  private inferMimeType(fileName: string): string {
    const extension = fileName.split('.').pop()?.toLowerCase();
    const types: Record<string, string> = {
      pdf: 'application/pdf', txt: 'text/plain', md: 'text/markdown',
      csv: 'text/csv', json: 'application/json', xml: 'text/xml',
      png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg',
      gif: 'image/gif', webp: 'image/webp', svg: 'image/svg+xml',
      doc: 'application/msword',
      docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
    };
    return types[extension ?? ''] ?? 'application/octet-stream';
  }

  removePendingAttachment(id: number): void {
    const attachment = this.pendingAttachments.find((item) => item.id === id);
    if (attachment) URL.revokeObjectURL(attachment.url);
    this.pendingAttachments = this.pendingAttachments.filter((item) => item.id !== id);
  }

  formatSize(size: number): string {
    if (size < 1024) return `${size} o`;
    if (size < 1024 * 1024) return `${(size / 1024).toFixed(0)} Ko`;
    return `${(size / (1024 * 1024)).toFixed(1)} Mo`;
  }

  send(): void {
    const text = this.draft.trim();
    if (!text && !this.pendingAttachments.length) return;

    this.activeConversation.messages.push({
      id: this.nextId(),
      author: 'Moi',
      avatar: this.auth.currentUser()?.avatar ?? 'ME',
      text,
      time: new Date().toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' }),
      mine: true,
      attachments: [...this.pendingAttachments]
    });
    this.draft = '';
    this.pendingAttachments = [];
  }

  private nextId(): number {
    return ++this.idCounter;
  }
}