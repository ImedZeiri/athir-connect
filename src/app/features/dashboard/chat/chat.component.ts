import {
  AfterViewChecked,
  Component,
  computed,
  effect,
  ElementRef,
  HostBinding,
  HostListener,
  inject,
  Input,
  OnDestroy,
  OnInit,
  signal,
  ViewChild
} from '@angular/core';
import { DomSanitizer, SafeResourceUrl } from '@angular/platform-browser';
import { FormsModule } from '@angular/forms';
import { firstValueFrom } from 'rxjs';
import { AuthService } from '../../../core/services/auth.service';
import { ChatApiService, ChatConversation, ChatMsg, OnlineUser } from '../../../core/services/chat-api.service';

interface ChatAttachment {
  id: number;
  /** fichier local, avant envoi */
  file?: File;
  name: string;
  size: number;
  type: string;
  url: string;
  safeUrl: SafeResourceUrl;
  durationSeconds?: number;
  previewText?: string;
  /** messageId API pour récupérer l'URL signée S3 */
  apiMessageId?: string;
}

interface Message {
  /** uuid de l'API */
  id: string;
  author: string;
  avatar: string;
  text: string;
  time: string;
  mine: boolean;
  attachments?: ChatAttachment[];
}

interface ChatUser {
  id: number;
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
  /** l'autre membre en premier (discussion directe) */
  participants: number[];
  messages: Message[];
  pinnedMessageId?: string;
}

/** Vercel refuse les requêtes de plus de 4,5 Mo. */
const MAX_FILE_SIZE = 4 * 1024 * 1024;
const PAGE_SIZE = 50;
const REFRESH_MS = 10_000;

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
                  {{ onlineNow.length }} membres en ligne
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
              <span class="online-count">{{ onlineNow.length }}</span>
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
          <span class="collapsed-count" [attr.aria-label]="onlineNow.length + ' membres en ligne'">{{ onlineNow.length }}</span>
          <span class="collapsed-tooltip" aria-hidden="true">Ouvrir le chat</span>
        </button>
      }

      @if (expanded) {
        <div class="chat-body" [class.is-wide]="wide">
          @if (wide) {
            <aside class="wide-sidebar" aria-label="Navigation des discussions">
              <div class="sidebar-heading">
                <div>
                  <span class="sidebar-eyebrow">Messagerie</span>
                  <strong>Discussions</strong>
                </div>
                <button class="toolbar-create" type="button" aria-label="Créer un groupe" title="Créer un groupe" (click)="openGroupDialog()">
                  <svg viewBox="0 0 20 20" aria-hidden="true"><path d="M10 4.5v11M4.5 10h11"/></svg>
                </button>
              </div>
              <div class="sidebar-section">
                <span class="sidebar-section-title">Conversations</span>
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
                <span class="sidebar-section-title">En ligne <span>{{ onlineNow.length }}</span></span>
                @for (user of onlineNow; track user.id) {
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
                  <p>{{ onlineNow.length }} personnes en ligne</p>
                </div>
                <button class="text-button" type="button" (click)="showPeople = false">Fermer</button>
              </div>
              <div class="people-list">
                @for (user of onlineUsers; track user.id) {
                  <div class="person-row">
                    <span class="person-avatar">
                      {{ user.initials }}
                      <i [class.is-online]="user.online" [attr.aria-label]="user.online ? 'En ligne' : 'Hors ligne'"></i>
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
              @if (hasOlder) {
                <button class="text-button load-older" type="button" (click)="loadOlder()">Messages précédents</button>
              }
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
                            @if (!attachment.url) {
                              <button class="attachment-card" type="button" (click)="openAttachment(attachment)">
                                <span class="attachment-info"><strong>{{ attachment.name }}</strong><small>Chargement…</small></span>
                              </button>
                            } @else if (isImage(attachment)) {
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
                        @if (message.mine) {
                          <button class="pin-message" type="button" aria-label="Supprimer le message" title="Supprimer" (click)="deleteMessage(message)">
                            <svg viewBox="0 0 16 16" aria-hidden="true"><path d="M3 4.5h10M6.5 4.5V3h3v1.5m-5 0 .5 8.5h6l.5-8.5"/></svg>
                          </button>
                        }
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
              @if (errorMessage) {
                <p class="voice-error" role="alert">{{ errorMessage }}</p>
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
                  <button class="send-button" type="submit" [disabled]="sending || !activeConversation.id || (!draft.trim() && !pendingAttachments.length)" aria-label="Envoyer le message">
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
            <span class="dialog-kicker">Discussion privée</span>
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
    /* ── Tokens : mêmes variables que le visualiseur d'archives ── */
    :host {
      --accent: var(--a-accent, var(--color-accent, #2563eb));
      --accent-soft: var(--a-accent-soft, var(--color-accent-light, #eff6ff));
      --surface: var(--a-surface, var(--color-surface, #fff));
      --hover: var(--a-hover, #f3f4f6);
      --muted: var(--a-muted, var(--color-muted, #6b7280));
      --danger: var(--a-danger, var(--color-danger, #dc2626));
      --line: color-mix(in srgb, var(--a-border, var(--color-border, #d1d5db)) 65%, transparent);
      --glass: color-mix(in srgb, var(--surface) 78%, transparent);
      --pane: color-mix(in srgb, var(--surface) 40%, transparent);
      --field: color-mix(in srgb, var(--surface) 60%, transparent);
      --tint: color-mix(in srgb, var(--accent) 9%, transparent);
      --tint-strong: color-mix(in srgb, var(--accent) 16%, transparent);
      --ink-2: color-mix(in srgb, currentColor 75%, transparent);
      --online: #22c55e;
      --amber: #eab308;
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
      box-sizing: border-box;
      padding: 8px;
      flex-direction: column;
      color: inherit;
      font-family: inherit;
      -webkit-font-smoothing: antialiased;
      /* la marge transparente laisse passer les clics vers la page */
      pointer-events: none;
    }

    /* Hôte replié : il ne prend plus de place, seul le launcher flotte */
    :host(.is-collapsed) {
      width: 0;
      height: 0;
      min-height: 0;
      padding: 0;
      flex: 0 0 0;
      overflow: visible;
      pointer-events: none;
    }

    /* ── Panneau en verre dépoli ──
       Le flou est porté par ::before : un backdrop-filter sur le conteneur lui-même
       casserait les éléments « fixed » (visionneuse, launcher) qu'il contient. */
    .chat-shell {
      position: relative;
      isolation: isolate;
      display: flex;
      width: 100%;
      height: 100%;
      min-height: 0;
      flex-direction: column;
      overflow: hidden;
      pointer-events: auto;
      border: 1px solid var(--line);
      border-radius: 16px;
      box-shadow: inset 0 1px 0 color-mix(in srgb, #fff 35%, transparent), 0 28px 64px -18px rgb(15 23 42 / 32%), 0 6px 18px -6px rgb(15 23 42 / 12%);
    }
    .chat-shell::before {
      content: '';
      position: absolute;
      inset: 0;
      z-index: -1;
      background: var(--glass);
      -webkit-backdrop-filter: blur(24px) saturate(1.5);
      backdrop-filter: blur(24px) saturate(1.5);
    }
    @supports not ((-webkit-backdrop-filter: blur(1px)) or (backdrop-filter: blur(1px))) {
      .chat-shell::before { background: var(--surface); }
    }

    /* ── En-tête ── */
    .chat-header {
      position: relative;
      z-index: var(--z-header);
      display: flex;
      min-height: 52px;
      align-items: center;
      justify-content: space-between;
      gap: 10px;
      padding: 8px 12px;
      border-bottom: 1px solid var(--line);
      background: var(--pane);
    }
    .chat-header-left, .header-actions { display: flex; align-items: center; }
    .chat-header-left { min-width: 0; gap: 10px; }
    .chat-mark {
      display: grid;
      width: 32px;
      height: 32px;
      flex: 0 0 32px;
      place-items: center;
      border-radius: 10px;
      background: color-mix(in srgb, var(--accent) 12%, transparent);
      color: var(--accent);
      box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--accent) 18%, transparent);
    }
    .chat-mark svg { width: 16px; height: 16px; fill: none; stroke: currentColor; stroke-width: 1.75; stroke-linecap: round; stroke-linejoin: round; }
    .chat-heading { display: flex; min-width: 0; flex-direction: column; gap: 1px; }
    .chat-heading strong { overflow: hidden; font-size: .84rem; font-weight: 600; letter-spacing: -.01em; line-height: 1.3; text-overflow: ellipsis; white-space: nowrap; }
    .chat-subtitle { display: flex; align-items: center; gap: 5px; color: var(--muted); font-size: .7rem; line-height: 1.3; }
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
      color: inherit;
      transition: background-color .15s, color .15s, box-shadow .15s, transform .14s cubic-bezier(.3, 1.4, .5, 1);
    }
    .header-action:hover { background: var(--accent-soft); color: var(--accent); }
    .header-action:active { transform: scale(.92); }
    .header-action.is-active { background: var(--accent); color: #fff; box-shadow: 0 2px 8px -2px color-mix(in srgb, var(--accent) 60%, transparent); }
    .header-action svg { width: 14px; height: 14px; fill: none; stroke: currentColor; stroke-width: 1.7; stroke-linecap: round; stroke-linejoin: round; }
    .online-count {
      position: absolute;
      z-index: 2;
      top: -3px;
      right: -3px;
      display: grid;
      min-width: 14px;
      height: 14px;
      place-items: center;
      padding: 0 3px;
      border: 1.5px solid var(--surface);
      border-radius: 999px;
      background: var(--online);
      color: #062814;
      font-size: .52rem;
      font-weight: 800;
      line-height: 1;
    }

    /* ── Corps ── */
    .chat-body { display: flex; min-height: 0; flex: 1; flex-direction: column; background: color-mix(in srgb, var(--hover) 45%, transparent); }
    .chat-body.is-wide { flex-direction: row; }
    .chat-main { display: flex; min-width: 0; min-height: 0; flex: 1; flex-direction: column; }

    /* ── Barre latérale (mode large) ── */
    .wide-sidebar {
      display: flex;
      width: 216px;
      min-width: 196px;
      flex: 0 0 216px;
      flex-direction: column;
      overflow-y: auto;
      border-right: 1px solid var(--line);
      background: var(--pane);
    }
    .sidebar-heading {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      padding: 10px 12px;
      border-bottom: 1px solid var(--line);
    }
    .sidebar-heading > div { display: flex; min-width: 0; flex-direction: column; gap: 1px; }
    .sidebar-heading strong { font-size: .84rem; font-weight: 600; letter-spacing: -.01em; line-height: 1.3; }
    .sidebar-eyebrow { color: var(--muted); font-size: .7rem; line-height: 1.3; }
    .sidebar-section { padding: 10px 8px 6px; }
    .sidebar-section-title {
      display: flex;
      align-items: center;
      justify-content: space-between;
      margin: 0 6px 5px;
      color: var(--muted);
      font-size: .68rem;
      font-weight: 600;
    }
    .sidebar-section-title > span {
      display: grid;
      min-width: 18px;
      height: 18px;
      place-items: center;
      border-radius: 999px;
      background: var(--tint-strong);
      color: var(--accent);
      font-size: .62rem;
      font-weight: 700;
    }
    .conversation-link, .sidebar-person {
      display: flex;
      width: 100%;
      min-width: 0;
      align-items: center;
      gap: 8px;
      border: 0;
      border-radius: 8px;
      background: transparent;
      color: var(--ink-2);
      text-align: left;
      font: inherit;
      cursor: pointer;
      transition: background-color .15s, color .15s;
    }
    .conversation-link { padding: 6px 8px; font-size: .74rem; }
    .sidebar-person { padding: 5px 7px; font-size: .72rem; }
    .conversation-link:hover, .sidebar-person:hover { background: var(--accent-soft); color: var(--accent); }
    .conversation-link.is-active { background: var(--tint-strong); color: var(--accent); font-weight: 600; box-shadow: inset 2px 0 0 var(--accent); }
    .conversation-kind-icon {
      display: grid;
      width: 20px;
      height: 20px;
      flex: 0 0 20px;
      place-items: center;
      border-radius: 6px;
      background: var(--tint);
      color: var(--muted);
      font-size: .68rem;
      font-weight: 700;
    }
    .conversation-kind-icon.is-channel, .conversation-link.is-active .conversation-kind-icon { background: var(--tint-strong); color: var(--accent); }
    .conversation-link-title { min-width: 0; flex: 1; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .sidebar-online { border-top: 1px solid var(--line); }
    .sidebar-person-name { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .sidebar-avatar {
      position: relative;
      display: grid;
      width: 24px;
      height: 24px;
      flex: 0 0 24px;
      place-items: center;
      border-radius: 50%;
      background: var(--tint-strong);
      color: var(--accent);
      font-size: .56rem;
      font-weight: 700;
    }
    .sidebar-avatar i { position: absolute; right: -1px; bottom: -1px; width: 7px; height: 7px; border: 1.5px solid var(--surface); border-radius: 50%; background: var(--online); }

    /* ── Barre de conversation ── */
    .conversation-toolbar {
      position: relative;
      z-index: 2;
      display: flex;
      align-items: center;
      gap: 6px;
      padding: 6px 12px;
      border-bottom: 1px solid var(--line);
      background: var(--pane);
    }
    .conversation-select { position: relative; display: flex; min-width: 0; flex: 1; align-items: center; }
    .conversation-select select {
      width: 100%;
      min-width: 0;
      appearance: none;
      padding: 6px 26px 6px 10px;
      border: 1px solid var(--line);
      border-radius: 8px;
      outline: none;
      background: var(--field);
      color: inherit;
      font: inherit;
      font-size: .74rem;
      font-weight: 600;
      cursor: pointer;
      transition: border-color .15s, box-shadow .15s, background-color .15s;
    }
    .conversation-select select:hover { border-color: color-mix(in srgb, var(--accent) 40%, var(--line)); }
    .conversation-select select:focus { border-color: var(--accent); background: var(--surface); box-shadow: 0 0 0 3px color-mix(in srgb, var(--accent) 16%, transparent); }
    .conversation-select > svg { position: absolute; right: 9px; width: 12px; height: 12px; pointer-events: none; fill: none; stroke: var(--muted); stroke-width: 1.8; stroke-linecap: round; stroke-linejoin: round; }
    .toolbar-create {
      width: 30px;
      height: 30px;
      flex: 0 0 30px;
      border-radius: 8px;
      background: var(--tint);
      color: var(--accent);
      transition: background-color .15s, transform .14s cubic-bezier(.3, 1.4, .5, 1);
    }
    .toolbar-create:hover { background: var(--tint-strong); }
    .toolbar-create:active { transform: scale(.92); }
    .toolbar-create svg { width: 14px; height: 14px; fill: none; stroke: currentColor; stroke-width: 1.8; stroke-linecap: round; }

    /* ── Message épinglé ── */
    .pinned-banner {
      position: relative;
      z-index: var(--z-sticky);
      display: flex;
      min-width: 0;
      align-items: center;
      gap: 8px;
      margin: 8px 12px 0;
      padding: 6px 8px;
      border: 1px solid color-mix(in srgb, var(--amber) 35%, transparent);
      border-radius: 10px;
      background: color-mix(in srgb, var(--amber) 12%, transparent);
      color: #7a5a14;
      text-align: left;
      animation: chat-fade .25s ease backwards;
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
      background: color-mix(in srgb, var(--amber) 22%, transparent);
      color: #8f6410;
      cursor: pointer;
    }
    .pin-symbol svg { width: 12px; height: 12px; fill: none; stroke: currentColor; stroke-width: 1.7; stroke-linecap: round; stroke-linejoin: round; }
    .pinned-copy { display: flex; min-width: 0; flex: 1; flex-direction: column; gap: 1px; }
    .pinned-copy strong, .pinned-copy small { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .pinned-copy strong { font-size: .68rem; font-weight: 600; }
    .pinned-copy small { opacity: .8; font-size: .66rem; }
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
      transition: background-color .15s;
    }
    .unpin-label:hover { background: color-mix(in srgb, var(--amber) 22%, transparent); }
    .unpin-label svg { width: 11px; height: 11px; fill: none; stroke: currentColor; stroke-width: 1.8; stroke-linecap: round; }

    /* ── Messages ── */
    .messages {
      display: flex;
      min-height: 0;
      flex: 1;
      flex-direction: column;
      gap: 8px;
      overflow-y: auto;
      padding: 12px 12px 10px;
      scroll-behavior: smooth;
      scrollbar-width: thin;
    }
    .messages::-webkit-scrollbar, .people-list::-webkit-scrollbar, .candidate-list::-webkit-scrollbar, .wide-sidebar::-webkit-scrollbar { width: 5px; }
    .messages::-webkit-scrollbar-thumb, .people-list::-webkit-scrollbar-thumb, .candidate-list::-webkit-scrollbar-thumb, .wide-sidebar::-webkit-scrollbar-thumb { border-radius: 999px; background: color-mix(in srgb, var(--muted) 35%, transparent); }
    .message-row { display: flex; align-items: flex-end; gap: 7px; animation: msg-in .22s cubic-bezier(.16, 1, .3, 1) backwards; }
    .message-row.mine { flex-direction: row-reverse; }
    .message-avatar, .person-avatar, .candidate-avatar {
      position: relative;
      display: grid;
      flex: 0 0 auto;
      place-items: center;
      border-radius: 50%;
      background: var(--tint-strong);
      color: var(--accent);
      font-weight: 700;
    }
    .message-avatar { width: 26px; height: 26px; font-size: .56rem; }
    .message-content { display: flex; max-width: 82%; min-width: 0; flex-direction: column; gap: 3px; }
    .mine .message-content { align-items: flex-end; }
    .message-author { padding-left: 3px; color: var(--muted); font-size: .66rem; font-weight: 600; }
    .message-bubble {
      min-width: 68px;
      max-width: 100%;
      padding: 7px 10px 4px;
      border: 1px solid var(--line);
      border-radius: 4px 12px 12px 12px;
      background: color-mix(in srgb, var(--surface) 82%, transparent);
      box-shadow: 0 1px 2px rgb(15 23 42 / 5%);
    }
    .mine .message-bubble {
      border-color: transparent;
      border-radius: 12px 12px 4px 12px;
      background: linear-gradient(160deg, color-mix(in srgb, var(--accent) 88%, #fff) 0%, var(--accent) 100%);
      color: #fff;
      box-shadow: 0 6px 14px -6px color-mix(in srgb, var(--accent) 65%, transparent);
    }
    .pinned-message .message-bubble { outline: 2px solid var(--amber); outline-offset: 1px; }
    .message-bubble p { margin: 0; font-size: .77rem; line-height: 1.48; overflow-wrap: anywhere; }
    .message-meta { display: flex; align-items: center; justify-content: flex-end; gap: 3px; margin-top: 2px; }
    .message-meta time { color: var(--muted); font-size: .62rem; font-variant-numeric: tabular-nums; }
    .mine .message-meta time { color: rgb(255 255 255 / 72%); }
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
      transition: opacity .15s, background-color .15s, color .15s;
    }
    .mine .pin-message { color: rgb(255 255 255 / 72%); }
    .message-row:hover .pin-message, .pin-message:focus-visible, .pin-message.is-pinned { opacity: 1; }
    .pin-message:hover { background: rgb(15 23 42 / 8%); }
    .mine .pin-message:hover { background: rgb(255 255 255 / 16%); }
    .pin-message svg { width: 11px; height: 11px; fill: none; stroke: currentColor; stroke-width: 1.6; stroke-linecap: round; stroke-linejoin: round; }
    .pin-message.is-pinned { color: var(--amber); }

    /* ── Pièces jointes ── */
    .attachment-list { display: grid; gap: 5px; margin-top: 5px; }
    .attachment-card {
      display: flex;
      width: 100%;
      min-width: 0;
      align-items: center;
      gap: 7px;
      padding: 5px 7px;
      border: 1px solid var(--line);
      border-radius: 8px;
      background: var(--field);
      color: inherit;
      text-align: left;
      font: inherit;
      cursor: pointer;
      transition: background-color .15s;
    }
    .mine .attachment-card { border-color: rgb(255 255 255 / 20%); background: rgb(255 255 255 / 12%); color: #fff; }
    .attachment-card:hover { background: var(--tint); }
    .mine .attachment-card:hover { background: rgb(255 255 255 / 20%); }
    .attachment-icon {
      display: grid;
      width: 26px;
      height: 26px;
      flex: 0 0 26px;
      place-items: center;
      border-radius: 6px;
      background: var(--tint-strong);
      color: var(--accent);
      font-size: .56rem;
      font-weight: 800;
    }
    .mine .attachment-icon { background: rgb(255 255 255 / 18%); color: #fff; }
    .attachment-info { display: flex; min-width: 0; flex-direction: column; gap: 1px; }
    .attachment-info strong, .attachment-info small { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .attachment-info strong { max-width: 175px; font-size: .67rem; font-weight: 600; }
    .attachment-info small { color: var(--muted); font-size: .6rem; }
    .mine .attachment-info small { color: rgb(255 255 255 / 72%); }
    .attachment-open { margin-left: auto; color: var(--muted); font-size: .72rem; }
    .mine .attachment-open { color: rgb(255 255 255 / 78%); }
    .image-attachment-preview {
      position: relative;
      display: block;
      width: min(100%, 248px);
      height: 150px;
      overflow: hidden;
      padding: 0;
      border: 1px solid var(--line);
      border-radius: 10px;
      background: var(--tint-strong);
      cursor: zoom-in;
    }
    .image-attachment-preview img { width: 100%; height: 100%; object-fit: cover; transition: transform .28s cubic-bezier(.3, 1.15, .4, 1); }
    .image-attachment-preview:hover img { transform: scale(1.04); }
    .image-attachment-preview > span {
      position: absolute;
      right: 6px;
      bottom: 6px;
      left: 6px;
      padding: 3px 7px;
      border-radius: 6px;
      background: rgb(15 23 42 / 62%);
      color: #fff;
      font-size: .6rem;
      text-align: center;
      -webkit-backdrop-filter: blur(6px);
      backdrop-filter: blur(6px);
    }
    .pdf-attachment-preview {
      width: min(100%, 264px);
      overflow: hidden;
      border: 1px solid var(--line);
      border-radius: 10px;
      background: var(--field);
      cursor: zoom-in;
    }
    .pdf-attachment-preview:focus-visible { outline: 2px solid color-mix(in srgb, var(--accent) 60%, transparent); outline-offset: 1px; }
    .pdf-attachment-preview iframe { display: block; width: 100%; height: 120px; border: 0; background: var(--hover); pointer-events: none; }
    .pdf-preview-caption { display: flex; flex-direction: column; gap: 1px; padding: 5px 8px; }
    .pdf-preview-caption strong { overflow: hidden; font-size: .65rem; font-weight: 600; text-overflow: ellipsis; white-space: nowrap; }
    .pdf-preview-caption span { color: var(--muted); font-size: .6rem; }
    .voice-attachment {
      width: min(100%, 264px);
      padding: 6px 8px;
      border: 1px solid var(--line);
      border-radius: 10px;
      background: var(--field);
      color: inherit;
    }
    .mine .voice-attachment { border-color: rgb(255 255 255 / 20%); background: rgb(255 255 255 / 12%); color: #fff; }
    .voice-attachment-heading { display: flex; align-items: center; gap: 7px; margin-bottom: 4px; }
    .voice-wave-icon {
      display: grid;
      width: 24px;
      height: 24px;
      flex: 0 0 24px;
      place-items: center;
      border-radius: 7px;
      background: var(--tint-strong);
      color: var(--accent);
    }
    .voice-wave-icon svg { width: 13px; height: 13px; fill: none; stroke: currentColor; stroke-width: 1.7; stroke-linecap: round; }
    .mine .voice-wave-icon { background: rgb(255 255 255 / 18%); color: #fff; }
    .voice-attachment-heading > span:last-child { display: flex; flex-direction: column; gap: 1px; }
    .voice-attachment-heading strong { font-size: .66rem; font-weight: 600; }
    .voice-attachment-heading small { color: var(--muted); font-size: .6rem; font-variant-numeric: tabular-nums; }
    .mine .voice-attachment-heading small { color: rgb(255 255 255 / 74%); }
    .voice-attachment audio { display: block; width: 100%; height: 32px; }

    .load-older { align-self: center; flex: 0 0 auto; }

    /* ── État vide ── */
    .empty-state {
      display: flex;
      flex: 1;
      flex-direction: column;
      align-items: center;
      justify-content: center;
      padding: 24px;
      color: var(--muted);
      text-align: center;
      animation: chat-fade .3s ease backwards;
    }
    .empty-icon {
      display: grid;
      width: 36px;
      height: 36px;
      place-items: center;
      margin-bottom: 10px;
      border-radius: 11px;
      background: color-mix(in srgb, var(--accent) 12%, transparent);
      color: var(--accent);
      box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--accent) 18%, transparent);
    }
    .empty-icon svg { width: 16px; height: 16px; fill: none; stroke: currentColor; stroke-width: 1.7; stroke-linecap: round; stroke-linejoin: round; }
    .empty-state strong { color: inherit; font-size: .82rem; font-weight: 600; }
    .empty-state p { max-width: 220px; margin: 4px 0 0; font-size: .72rem; line-height: 1.5; }

    /* ── Zone de saisie ── */
    .chat-composer { flex: 0 0 auto; padding: 8px 12px 6px; border-top: 1px solid var(--line); background: var(--pane); }
    .composer-row { display: flex; align-items: center; gap: 6px; }
    .attach-button {
      display: grid;
      width: 30px;
      height: 30px;
      flex: 0 0 30px;
      place-items: center;
      border-radius: 8px;
      color: var(--muted);
      cursor: pointer;
      transition: background-color .15s, color .15s, transform .14s cubic-bezier(.3, 1.4, .5, 1);
    }
    .attach-button:hover { background: var(--accent-soft); color: var(--accent); }
    .attach-button:active { transform: scale(.92); }
    .attach-button:focus-within { outline: 2px solid color-mix(in srgb, var(--accent) 60%, transparent); outline-offset: 1px; }
    .attach-button input { position: absolute; width: 1px; height: 1px; overflow: hidden; clip: rect(0, 0, 0, 0); }
    .attach-button svg { width: 15px; height: 15px; fill: none; stroke: currentColor; stroke-width: 1.75; stroke-linecap: round; stroke-linejoin: round; }
    .message-input {
      min-width: 0;
      height: 32px;
      flex: 1;
      padding: 0 11px;
      border: 1px solid var(--line);
      border-radius: 10px;
      outline: none;
      background: var(--field);
      color: inherit;
      font: inherit;
      font-size: .76rem;
      transition: border-color .15s, box-shadow .15s, background-color .15s;
    }
    .message-input::placeholder { color: var(--muted); opacity: .8; }
    .message-input:focus { border-color: var(--accent); background: var(--surface); box-shadow: 0 0 0 3px color-mix(in srgb, var(--accent) 16%, transparent); }
    .send-button, .voice-button, .voice-cancel-button, .recording-stop-button {
      display: grid;
      width: 30px;
      height: 30px;
      flex: 0 0 30px;
      place-items: center;
      border: 0;
      border-radius: 8px;
      cursor: pointer;
      transition: background-color .15s, color .15s, box-shadow .15s, transform .14s cubic-bezier(.3, 1.4, .5, 1);
    }
    .send-button:active:not(:disabled), .voice-button:active, .voice-cancel-button:active, .recording-stop-button:active { transform: scale(.92); }
    .send-button { background: var(--accent); color: #fff; box-shadow: 0 4px 10px -4px color-mix(in srgb, var(--accent) 65%, transparent); }
    .send-button:hover:not(:disabled) { background: color-mix(in srgb, var(--accent) 88%, #000); }
    .send-button:disabled { background: color-mix(in srgb, var(--muted) 28%, transparent); color: color-mix(in srgb, var(--muted) 80%, transparent); box-shadow: none; cursor: default; }
    .send-button svg, .voice-button svg, .recording-stop-button svg {
      width: 14px;
      height: 14px;
      fill: none;
      stroke: currentColor;
      stroke-width: 1.75;
      stroke-linecap: round;
      stroke-linejoin: round;
    }
    .voice-button { background: var(--tint); color: var(--accent); }
    .voice-button:hover { background: var(--tint-strong); }
    .voice-cancel-button { background: color-mix(in srgb, var(--danger) 12%, transparent); color: var(--danger); }
    .voice-cancel-button:hover { background: color-mix(in srgb, var(--danger) 20%, transparent); }
    .voice-cancel-button svg { width: 13px; height: 13px; fill: none; stroke: currentColor; stroke-width: 1.8; stroke-linecap: round; }
    .recording-stop-button { background: color-mix(in srgb, var(--online) 18%, transparent); color: #15803d; }
    .recording-stop-button:hover { background: color-mix(in srgb, var(--online) 28%, transparent); }
    .recording-status {
      display: flex;
      align-items: center;
      gap: 8px;
      margin-bottom: 6px;
      padding: 6px 10px;
      border: 1px solid color-mix(in srgb, var(--danger) 28%, transparent);
      border-radius: 10px;
      background: color-mix(in srgb, var(--danger) 9%, transparent);
      color: var(--danger);
      animation: chat-fade .2s ease backwards;
    }
    .recording-status strong { font-size: .68rem; font-weight: 600; }
    .recording-status time { font-variant-numeric: tabular-nums; font-size: .68rem; font-weight: 700; }
    .recording-indicator {
      width: 7px;
      height: 7px;
      border-radius: 50%;
      background: var(--danger);
      box-shadow: 0 0 0 4px color-mix(in srgb, var(--danger) 14%, transparent);
      animation: recording-pulse 1.2s ease-in-out infinite;
    }
    .recording-wave { margin-left: auto; font-size: .68rem; letter-spacing: .12em; }
    .voice-error { margin: 0 0 6px; padding: 5px 9px; border-radius: 8px; background: color-mix(in srgb, var(--danger) 10%, transparent); color: var(--danger); font-size: .68rem; }
    @keyframes recording-pulse { 50% { box-shadow: 0 0 0 7px color-mix(in srgb, var(--danger) 5%, transparent); opacity: .65; } }
    .composer-hint { margin: 4px 0 0 36px; color: var(--muted); font-size: .62rem; }
    .pending-files { display: flex; flex-wrap: wrap; gap: 5px; margin-bottom: 6px; }
    .file-chip {
      display: inline-flex;
      max-width: 100%;
      align-items: center;
      gap: 5px;
      padding: 2px 7px;
      border: 1px solid var(--line);
      border-radius: 7px;
      background: var(--field);
      color: inherit;
      font-size: .64rem;
      animation: chat-fade .2s ease backwards;
    }
    .file-chip span { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .file-chip button { border: 0; background: transparent; color: var(--muted); font-size: .82rem; cursor: pointer; transition: color .15s; }
    .file-chip button:hover { color: var(--danger); }

    /* ── Panneau des membres ── */
    .people-panel { display: flex; min-height: 0; flex: 1; flex-direction: column; animation: chat-fade .22s ease backwards; }
    .panel-heading { display: flex; align-items: flex-start; justify-content: space-between; padding: 10px 12px; border-bottom: 1px solid var(--line); background: var(--pane); }
    .panel-heading h2 { margin: 0; font-size: .84rem; font-weight: 600; letter-spacing: -.01em; }
    .panel-heading p { margin: 1px 0 0; color: var(--muted); font-size: .7rem; }
    .text-button {
      height: 28px;
      padding: 0 .6rem;
      border: 1px solid var(--line);
      border-radius: 8px;
      background: transparent;
      color: inherit;
      font: inherit;
      font-size: .74rem;
      font-weight: 500;
      cursor: pointer;
      transition: background-color .15s, color .15s, transform .14s cubic-bezier(.3, 1.4, .5, 1);
    }
    .text-button:hover { background: var(--accent-soft); color: var(--accent); }
    .text-button:active { transform: scale(.94); }
    .people-list { overflow-y: auto; padding: 4px 10px; scrollbar-width: thin; }
    .person-row { display: flex; align-items: center; gap: 9px; padding: 7px 4px; border-bottom: 1px solid var(--line); }
    .person-row:last-child { border-bottom: 0; }
    .person-avatar { width: 32px; height: 32px; font-size: .62rem; }
    .person-avatar i { position: absolute; right: -1px; bottom: 0; width: 9px; height: 9px; border: 2px solid var(--surface); border-radius: 50%; background: var(--muted); }
    .person-avatar i.is-online { background: var(--online); }
    .person-name { display: flex; min-width: 0; flex: 1; flex-direction: column; gap: 1px; }
    .person-name strong { overflow: hidden; font-size: .74rem; font-weight: 600; text-overflow: ellipsis; white-space: nowrap; }
    .person-name small { color: var(--muted); font-size: .64rem; }
    .message-person { width: 28px; height: 28px; border-radius: 8px; background: var(--tint); color: var(--accent); transition: background-color .15s, transform .14s cubic-bezier(.3, 1.4, .5, 1); }
    .message-person:hover { background: var(--tint-strong); }
    .message-person:active { transform: scale(.92); }
    .message-person svg { width: 13px; height: 13px; fill: none; stroke: currentColor; stroke-width: 1.7; stroke-linecap: round; stroke-linejoin: round; }

    /* ── Dialogues : voile flouté + carte en verre ── */
    .dialog-backdrop {
      position: absolute;
      z-index: var(--z-dialog);
      inset: 0;
      display: grid;
      place-items: center;
      padding: 16px;
      background: color-mix(in srgb, #0f172a 26%, transparent);
      -webkit-backdrop-filter: blur(6px) saturate(1.1);
      backdrop-filter: blur(6px) saturate(1.1);
      animation: chat-fade .2s ease backwards;
    }
    .group-dialog, .search-dialog, .call-dialog {
      border: 1px solid var(--line);
      border-radius: 16px;
      background: color-mix(in srgb, var(--surface) 94%, transparent);
      box-shadow: inset 0 1px 0 color-mix(in srgb, #fff 35%, transparent), 0 24px 56px -16px rgb(15 23 42 / 40%);
      animation: dialog-in .32s cubic-bezier(.16, 1, .3, 1) backwards;
    }
    .group-dialog { width: min(100%, 340px); max-height: 100%; overflow-y: auto; padding: 16px; }
    .dialog-heading { display: flex; align-items: flex-start; justify-content: space-between; margin-bottom: 14px; }
    .dialog-kicker { color: var(--muted); font-size: .7rem; font-weight: 500; }
    .dialog-heading h2 { margin: 2px 0 0; font-size: .95rem; font-weight: 600; letter-spacing: -.01em; }
    .dialog-close {
      width: 28px;
      height: 28px;
      border-radius: 8px;
      background: transparent;
      color: var(--muted);
      transition: background-color .15s, color .15s, transform .14s cubic-bezier(.3, 1.4, .5, 1);
    }
    .dialog-close:hover { background: color-mix(in srgb, var(--danger) 12%, transparent); color: var(--danger); }
    .dialog-close:active { transform: scale(.92); }
    .dialog-close svg { width: 12px; height: 12px; fill: none; stroke: currentColor; stroke-width: 1.85; stroke-linecap: round; }
    .field-label { display: block; margin-bottom: 5px; color: var(--ink-2); font-size: .7rem; font-weight: 600; }
    .group-name-input {
      width: 100%;
      height: 34px;
      box-sizing: border-box;
      margin-bottom: 12px;
      padding: 0 11px;
      border: 1px solid var(--line);
      border-radius: 8px;
      outline: none;
      background: var(--field);
      color: inherit;
      font: inherit;
      font-size: .76rem;
      transition: border-color .15s, box-shadow .15s, background-color .15s;
    }
    .group-name-input:focus { border-color: var(--accent); background: var(--surface); box-shadow: 0 0 0 3px color-mix(in srgb, var(--accent) 16%, transparent); }
    .member-label { margin-bottom: 4px; }
    .candidate-list { max-height: 185px; overflow-y: auto; padding: 2px 0; scrollbar-width: thin; }
    .candidate-row { display: flex; align-items: center; gap: 9px; padding: 6px; border-radius: 8px; font-size: .73rem; cursor: pointer; transition: background-color .15s; }
    .candidate-row:hover { background: var(--accent-soft); }
    .candidate-row input { accent-color: var(--accent); }
    .candidate-avatar { width: 26px; height: 26px; font-size: .54rem; }
    .candidate-row .online-dot { margin-left: auto; }
    .group-error { margin: 8px 0 0; color: var(--danger); font-size: .68rem; }
    .dialog-actions { display: flex; justify-content: flex-end; gap: 6px; margin-top: 14px; }
    .cancel-button, .create-button {
      height: 30px;
      padding: 0 .75rem;
      border-radius: 8px;
      font: inherit;
      font-size: .76rem;
      font-weight: 600;
      cursor: pointer;
      transition: background-color .15s, border-color .15s, color .15s, box-shadow .15s, transform .12s;
    }
    .cancel-button:active, .create-button:active:not(:disabled) { transform: scale(.96); }
    .cancel-button { border: 1px solid var(--line); background: transparent; color: inherit; font-weight: 500; }
    .cancel-button:hover { background: var(--accent-soft); color: var(--accent); }
    .create-button { border: 1px solid transparent; background: var(--accent); color: #fff; box-shadow: 0 4px 10px -4px color-mix(in srgb, var(--accent) 65%, transparent); }
    .create-button:hover:not(:disabled) { background: color-mix(in srgb, var(--accent) 88%, #000); }
    .create-button:disabled { background: color-mix(in srgb, var(--muted) 28%, transparent); color: color-mix(in srgb, var(--muted) 80%, transparent); box-shadow: none; cursor: default; }
    .visually-hidden { position: absolute; width: 1px; height: 1px; overflow: hidden; clip: rect(0, 0, 0, 0); white-space: nowrap; }

    /* ── Recherche ── */
    .search-dialog { display: flex; width: min(100%, 400px); max-height: min(520px, 90%); flex-direction: column; overflow: hidden; }
    .search-dialog-head { display: flex; align-items: center; gap: 9px; padding: 9px 10px 9px 12px; border-bottom: 1px solid var(--line); }
    .search-dialog-head > svg { width: 15px; height: 15px; flex: 0 0 15px; fill: none; stroke: var(--muted); stroke-width: 1.8; stroke-linecap: round; }
    .search-dialog-input { min-width: 0; flex: 1; border: 0; outline: 0; background: transparent; color: inherit; font: inherit; font-size: .8rem; }
    .search-dialog-input::placeholder { color: var(--muted); opacity: .8; }
    .search-results { overflow-y: auto; padding: 5px; scrollbar-width: thin; }
    .search-empty { padding: 16px; color: var(--muted); font-size: .74rem; text-align: center; }
    .search-result-row {
      display: flex;
      width: 100%;
      align-items: center;
      gap: 10px;
      padding: 7px 9px;
      border: 0;
      border-radius: 9px;
      background: transparent;
      color: inherit;
      font: inherit;
      text-align: left;
      cursor: pointer;
      transition: background-color .15s;
    }
    .search-result-row:hover { background: var(--accent-soft); }
    .search-result-icon { font-size: .9rem; flex: 0 0 auto; }
    .search-result-text { display: flex; min-width: 0; flex: 1; flex-direction: column; gap: 1px; }
    .search-result-text strong { overflow: hidden; font-size: .74rem; font-weight: 600; text-overflow: ellipsis; white-space: nowrap; }
    .search-result-text small { overflow: hidden; color: var(--muted); font-size: .64rem; text-overflow: ellipsis; white-space: nowrap; }
    .search-result-kind { padding: 1px 7px; border-radius: 99px; background: var(--tint-strong); color: var(--accent); font-size: .6rem; font-weight: 600; white-space: nowrap; }

    /* ── Visionneuse de pièce jointe ── */
    .viewer-backdrop {
      position: fixed;
      z-index: var(--z-viewer);
      inset: 0;
      display: grid;
      place-items: center;
      padding: clamp(10px, 3vw, 32px);
      background: color-mix(in srgb, #0f172a 55%, transparent);
      -webkit-backdrop-filter: blur(14px) saturate(1.2);
      backdrop-filter: blur(14px) saturate(1.2);
      pointer-events: auto;
      animation: chat-fade .25s ease backwards;
    }
    .attachment-viewer {
      position: relative;
      display: flex;
      width: min(100%, 1240px);
      height: min(100%, 880px);
      min-height: 240px;
      flex-direction: column;
      overflow: hidden;
      border: 1px solid rgb(255 255 255 / 10%);
      border-radius: 16px;
      background: #0f172a;
      box-shadow: 0 32px 90px -20px rgb(0 0 0 / 60%);
      animation: dialog-in .35s cubic-bezier(.16, 1, .3, 1) backwards;
    }
    .attachment-viewer.is-image { width: auto; height: auto; max-width: 100%; max-height: 100%; border: 0; background: transparent; box-shadow: none; }
    .viewer-close-float, .viewer-download-float {
      position: absolute;
      top: 10px;
      z-index: 10;
      display: grid;
      width: 30px;
      height: 30px;
      place-items: center;
      padding: 0;
      border: 1px solid rgb(255 255 255 / 16%);
      border-radius: 8px;
      background: rgb(15 23 42 / 60%);
      color: #fff;
      cursor: pointer;
      -webkit-backdrop-filter: blur(8px);
      backdrop-filter: blur(8px);
      transition: background-color .15s, transform .14s cubic-bezier(.3, 1.4, .5, 1);
    }
    .viewer-close-float { right: 10px; }
    .viewer-download-float { right: 46px; }
    .viewer-close-float:hover, .viewer-download-float:hover { background: rgb(15 23 42 / 92%); }
    .viewer-close-float:hover { background: color-mix(in srgb, var(--danger) 80%, #0f172a); }
    .viewer-close-float:active, .viewer-download-float:active { transform: scale(.92); }
    .viewer-close-float svg, .viewer-download-float svg { width: 13px; height: 13px; fill: none; stroke: currentColor; stroke-width: 1.9; stroke-linecap: round; stroke-linejoin: round; }
    .viewer-stage { display: grid; min-height: 0; flex: 1; place-items: center; overflow: auto; background: transparent; }
    .viewer-image { display: block; max-width: 100%; max-height: min(88vh, 880px); object-fit: contain; border-radius: 12px; }
    .viewer-pdf { width: 100%; height: 100%; min-height: 400px; border: 0; background: var(--hover); }
    .viewer-audio {
      display: flex;
      width: min(400px, 90%);
      flex-direction: column;
      align-items: center;
      gap: 12px;
      padding: 24px;
      border: 1px solid rgb(255 255 255 / 12%);
      border-radius: 16px;
      background: rgb(255 255 255 / 6%);
      color: #fff;
    }
    .viewer-audio-icon { display: grid; width: 48px; height: 48px; place-items: center; border-radius: 14px; background: rgb(255 255 255 / 10%); color: #93c5fd; }
    .viewer-audio-icon svg { width: 22px; height: 22px; fill: none; stroke: currentColor; stroke-width: 1.7; stroke-linecap: round; }
    .viewer-audio audio { width: 100%; }
    .text-document-preview {
      width: min(900px, 92%);
      max-height: 92%;
      overflow: auto;
      margin: 0;
      padding: 18px;
      border-radius: 10px;
      background: var(--surface);
      color: inherit;
      font: .78rem/1.6 ui-monospace, SFMono-Regular, Menlo, monospace;
      white-space: pre-wrap;
      overflow-wrap: anywhere;
    }
    .document-fallback {
      display: flex;
      width: min(420px, 90%);
      flex-direction: column;
      align-items: center;
      gap: 10px;
      padding: 24px;
      border: 1px solid var(--line);
      border-radius: 16px;
      background: var(--surface);
      text-align: center;
    }
    .document-fallback-icon {
      display: grid;
      min-width: 48px;
      height: 48px;
      place-items: center;
      padding: 0 10px;
      border-radius: 14px;
      background: color-mix(in srgb, var(--accent) 12%, transparent);
      color: var(--accent);
      box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--accent) 18%, transparent);
      font-size: .76rem;
      font-weight: 800;
    }
    .document-fallback p { margin: 0; color: var(--muted); font-size: .74rem; line-height: 1.55; }
    .viewer-download {
      display: inline-flex;
      height: 30px;
      align-items: center;
      padding: 0 .85rem;
      border-radius: 8px;
      background: var(--accent);
      color: #fff;
      font-size: .76rem;
      font-weight: 600;
      text-decoration: none;
      box-shadow: 0 4px 10px -4px color-mix(in srgb, var(--accent) 65%, transparent);
      transition: background-color .15s, transform .12s;
    }
    .viewer-download:hover { background: color-mix(in srgb, var(--accent) 88%, #000); }
    .viewer-download:active { transform: scale(.96); }

    /* ── Appel vocal ── */
    .call-backdrop { z-index: var(--z-call-dialog); }
    .call-dialog { position: relative; display: flex; width: min(100%, 360px); flex-direction: column; align-items: center; padding: 26px 20px 20px; text-align: center; }
    .call-close { position: absolute; top: 10px; right: 10px; }
    .call-avatar {
      display: grid;
      width: 56px;
      height: 56px;
      place-items: center;
      margin-bottom: 10px;
      border-radius: 50%;
      background: linear-gradient(160deg, color-mix(in srgb, var(--accent) 88%, #fff) 0%, var(--accent) 100%);
      color: #fff;
      font-size: 1rem;
      font-weight: 700;
      box-shadow: 0 0 0 4px color-mix(in srgb, var(--accent) 16%, transparent), 0 10px 22px -8px color-mix(in srgb, var(--accent) 65%, transparent);
    }
    .call-dialog h2 { margin: 3px 0 1px; font-size: 1.05rem; font-weight: 600; letter-spacing: -.01em; }
    .call-person-name { color: var(--ink-2); font-size: .76rem; font-weight: 600; }
    .call-explanation { margin: 10px 0 12px; color: var(--muted); font-size: .72rem; line-height: 1.55; }
    .microphone-status { width: 100%; box-sizing: border-box; margin: 0 0 10px; padding: 7px 10px; border-radius: 8px; background: var(--tint); color: var(--accent); font-size: .7rem; line-height: 1.45; }
    .mic-test-button { height: 32px; }

    /* ── Replié : seul le launcher flottant reste ── */
    .chat-shell.collapsed { height: 0; overflow: visible; border: 0; border-radius: 0; background: transparent; box-shadow: none; isolation: auto; }
    .chat-shell.collapsed::before { display: none; }
    .collapsed-launcher {
      position: fixed;
      right: calc(-1px + env(safe-area-inset-right, 0px));
      bottom: calc(50vh + env(safe-area-inset-bottom, 0px));
      z-index: var(--z-launcher);
      display: grid;
      width: 40px;
      height: 40px;
      place-items: center;
      padding: 0;
      border: 1px solid var(--line);
      border-right: 0;
      border-radius: 12px 0 0 12px;
      color: var(--glass);
      -webkit-backdrop-filter: blur(16px) saturate(1.5);
      backdrop-filter: blur(16px) saturate(1.5);
      background: #09152a;
      cursor: pointer;
      pointer-events: auto;
      box-shadow: inset 0 1px 0 color-mix(in srgb, #fff 35%, transparent), 0 10px 24px -8px rgb(15 23 42 / 35%);
      transition: transform .16s cubic-bezier(.3, 1.4, .5, 1), box-shadow .16s, background-color .15s;
    }
    .collapsed-launcher:hover { transform: scale(.95); box-shadow: inset 0 1px 0 color-mix(in srgb, #fff 35%, transparent), 0 14px 28px -8px rgb(15 23 42 / 40%); }
    .collapsed-launcher:active { transform: scale(.95); }
    .collapsed-icon { display: grid; place-items: center; }
    .collapsed-icon svg { width: 20px; height: 20px; fill: none; stroke: currentColor; stroke-width: 1.7; stroke-linecap: round; stroke-linejoin: round; }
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
      padding: 4px 8px;
      transform: translateY(4px);
      border-radius: 7px;
      background: rgb(15 23 42 / 90%);
      color: #fff;
      font-size: .66rem;
      font-weight: 600;
      white-space: nowrap;
      opacity: 0;
      visibility: hidden;
      pointer-events: none;
      transition: opacity .15s, transform .15s, visibility .15s;
    }
    .collapsed-launcher:hover .collapsed-tooltip,
    .collapsed-launcher:focus-visible .collapsed-tooltip { transform: none; opacity: 1; visibility: visible; }

    /* ── Animations ── */
    .chat-shell:not(.collapsed) { animation: chat-in .42s cubic-bezier(.16, 1, .3, 1) backwards; }
    .chat-shell:not(.collapsed)::before, .chat-header, .chat-body { animation: chat-fade .3s ease backwards; }
    @keyframes chat-in { from { transform: translateY(8px) scale(.985); } }
    @keyframes chat-fade { from { opacity: 0; } }
    @keyframes dialog-in { from { opacity: 0; transform: translateY(8px) scale(.97); } }
    @keyframes msg-in { from { opacity: 0; transform: translateY(4px); } }

    button:focus-visible, a:focus-visible, select:focus-visible, input:focus-visible { outline: 2px solid color-mix(in srgb, var(--accent) 60%, transparent); outline-offset: 1px; }
    .collapsed-launcher:focus-visible { outline-offset: 2px; }

    @media (max-width: 560px) {
      :host { padding: 6px; }
      .chat-body.is-wide .wide-sidebar { display: none; }
    }
    @media (max-width: 420px) {
      .chat-header { gap: 6px; padding-inline: 9px; }
      .header-actions { gap: 2px; }
      .header-action { width: 28px; height: 28px; }
      .chat-header-left { gap: 7px; }
      .chat-heading strong { max-width: 108px; }
      .messages { padding-inline: 9px; }
      .message-content { max-width: 88%; }
    }
    @media (prefers-reduced-motion: reduce) {
      *, *::before, *::after { scroll-behavior: auto !important; transition-duration: .01ms !important; animation-duration: .01ms !important; }
    }
  `]
})
export class ChatComponent implements OnInit, AfterViewChecked, OnDestroy {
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
  private readonly api = inject(ChatApiService);
  private readonly sanitizer = inject(DomSanitizer);
  private idCounter = 100;
  private prevMessageKey = '';
  private mediaRecorder?: MediaRecorder;
  private recordingStream?: MediaStream;
  private recordingInterval?: number;
  private recordingChunks: Blob[] = [];
  private saveRecordingOnStop = false;
  private recordingConversationId = '';
  private refreshInterval?: number;
  private destroyed = false;
  private readonly joinedRooms = new Set<string>();
  private readonly loaded = new Set<string>();
  private readonly attachmentCache = new Map<string, ChatAttachment>();
  /** historique par conversation */
  private readonly messages = signal<Record<string, Message[]>>({});
  private readonly older = signal<Record<string, boolean>>({});

  draft = '';
  activeConversationId = '';
  sending = false;
  errorMessage = '';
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
    type R = { kind: 'person' | 'group' | 'message'; label: string; sub: string; conversationId: string; messageId?: string };
    const results: R[] = [];
    for (const user of this.onlineUsers) {
      if (user.name.toLowerCase().includes(q))
        results.push({ kind: 'person', label: user.name, sub: user.online ? 'En ligne' : 'Hors ligne', conversationId: String(user.id) });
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

  selectSearchResult(result: { kind: 'person' | 'group' | 'message'; conversationId: string; messageId?: string }): void {
    if (result.kind === 'person') {
      const user = this.onlineUsers.find(u => u.id === Number(result.conversationId));
      if (user) void this.openDirectChat(user);
    } else {
      this.selectConversation(result.conversationId);
    }
    this.closeSearch();
    if (result.messageId) {
      setTimeout(() => {
        this.msgList?.nativeElement.querySelector(`#message-${result.messageId}`)?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }, 80);
    }
  }

  // ── Données de l'API ──

  private readonly usersView = computed<ChatUser[]>(() =>
    this.api.onlineUsers().map(u => ({ id: u.id, name: u.name, initials: this.getInitials(u.name), online: u.online })));

  private readonly candidatesView = computed<GroupCandidate[]>(() =>
    this.usersView().map(u => ({ ...u, selected: false })));

  private readonly conversationsView = computed<Conversation[]>(() => {
    const me = this.myId;
    const history = this.messages();
    return this.api.conversations()
      .map(c => {
        const others = c.participants.filter(p => p.id !== me);
        return {
          id: c.id,
          kind: c.kind,
          // le titre diffusé par WebSocket est celui vu par le créateur : on le recalcule
          title: c.kind === 'direct' ? others[0]?.name ?? 'Utilisateur inconnu' : c.title ?? 'Sans titre',
          participants: [...others, ...c.participants.filter(p => p.id === me)].map(p => p.id),
          messages: history[c.id] ?? [],
          pinnedMessageId: c.pinnedMessageId ?? undefined
        };
      })
      .sort((a, b) => Number(b.kind === 'channel') - Number(a.kind === 'channel'));
  });

  private get myId(): number {
    return Number(this.auth.currentUser()?.id);
  }

  get onlineUsers(): ChatUser[] { return this.usersView(); }
  get onlineNow(): ChatUser[] { return this.usersView().filter(u => u.online); }
  get groupCandidates(): GroupCandidate[] { return this.candidatesView(); }
  get conversations(): Conversation[] { return this.conversationsView(); }
  get hasOlder(): boolean { return !!this.older()[this.activeConversation.id]; }

  constructor() {
    // à chaque changement de la liste : rejoindre les rooms et choisir une conversation
    effect(() => {
      const list = this.conversationsView();
      for (const conversation of list) {
        if (this.joinedRooms.has(conversation.id)) continue;
        this.joinedRooms.add(conversation.id);
        this.api.joinRoom(conversation.id);
      }
      if (!this.activeConversationId && list.length) {
        const first = list[0]!.id;
        queueMicrotask(() => this.selectConversation(first));
      }
    });
  }

  ngOnInit(): void {
    this.api.connect();
    this.api.onConnect(() => {
      // après une (re)connexion, le serveur a oublié les rooms
      for (const id of this.joinedRooms) this.api.joinRoom(id);
      this.refresh();
    });
    this.api.onMessage(msg => this.upsert(msg.conversationId, [this.toMessage(msg)]));
    this.api.onDelete(id => this.removeMessage(id));
    this.api.loadUsers();
    this.api.loadConversations();
    // filet de sécurité si le temps réel manque un événement
    this.refreshInterval = window.setInterval(() => this.refresh(), REFRESH_MS);
  }

  private refresh(): void {
    this.api.loadConversations();
    if (this.activeConversationId) void this.loadMessages(this.activeConversationId);
  }

  private async loadMessages(conversationId: string, before?: string): Promise<void> {
    try {
      const list = await firstValueFrom(this.api.getMessages(conversationId, PAGE_SIZE, before));
      if (this.destroyed) return;
      const firstLoad = !this.loaded.has(conversationId);
      this.loaded.add(conversationId);
      if (before || firstLoad) {
        this.older.update(o => ({ ...o, [conversationId]: list.length === PAGE_SIZE }));
      }
      // retire les messages supprimés côté serveur dans la plage reçue
      if (!before && list.length) {
        const ids = new Set(list.map(m => m.id));
        const from = Date.parse(list[0]!.createdAt);
        const to = Date.parse(list[list.length - 1]!.createdAt);
        this.messages.update(all => ({
          ...all,
          [conversationId]: (all[conversationId] ?? []).filter(m => {
            const at = this.sentAt.get(m.id)!;
            return at < from || at > to || ids.has(m.id);
          })
        }));
      }
      this.upsert(conversationId, list.map(m => this.toMessage(m)));
    } catch {
      this.errorMessage = 'Impossible de charger les messages.';
    }
  }

  loadOlder(): void {
    const oldest = this.activeConversation.messages[0];
    if (oldest) void this.loadMessages(this.activeConversation.id, oldest.id);
  }

  private readonly sentAt = new Map<string, number>();

  private toMessage(msg: ChatMsg): Message {
    this.sentAt.set(msg.id, Date.parse(msg.createdAt));
    const mine = msg.authorId === this.myId;
    return {
      id: msg.id,
      author: mine ? 'Moi' : msg.authorName,
      avatar: msg.authorAvatar && msg.authorAvatar.length <= 3 ? msg.authorAvatar : this.getInitials(msg.authorName),
      text: msg.text,
      time: new Date(msg.createdAt).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' }),
      mine,
      attachments: msg.hasFile ? [this.toAttachment(msg)] : []
    };
  }

  private toAttachment(msg: ChatMsg): ChatAttachment {
    let attachment = this.attachmentCache.get(msg.id);
    if (!attachment) {
      const name = msg.fileName ?? 'fichier';
      attachment = {
        id: this.nextId(),
        name,
        size: msg.fileSize,
        type: msg.fileMime ?? this.inferMimeType(name),
        url: '',
        safeUrl: this.sanitizer.bypassSecurityTrustResourceUrl('about:blank'),
        apiMessageId: msg.id
      };
      this.attachmentCache.set(msg.id, attachment);
      void this.resolveUrl(attachment);
    }
    return attachment;
  }

  /** Récupère l'URL signée S3 (elle expire : on la redemande à l'ouverture). */
  private async resolveUrl(attachment: ChatAttachment): Promise<void> {
    if (!attachment.apiMessageId) return;
    try {
      const { url } = await firstValueFrom(this.api.getFileUrl(attachment.apiMessageId));
      attachment.url = url;
      attachment.safeUrl = this.sanitizer.bypassSecurityTrustResourceUrl(url);
      // nouvelle référence pour redessiner la vue
      this.messages.update(all => ({ ...all }));
    } catch {
      this.errorMessage = `Impossible d’ouvrir « ${attachment.name} ».`;
    }
  }

  private upsert(conversationId: string, incoming: Message[]): void {
    this.messages.update(all => {
      const byId = new Map((all[conversationId] ?? []).map(m => [m.id, m]));
      for (const message of incoming) byId.set(message.id, message);
      const sorted = [...byId.values()].sort((a, b) => this.sentAt.get(a.id)! - this.sentAt.get(b.id)!);
      return { ...all, [conversationId]: sorted };
    });
  }

  private removeMessage(messageId: string): void {
    this.messages.update(all => Object.fromEntries(
      Object.entries(all).map(([id, list]) => [id, list.filter(m => m.id !== messageId)])));
  }

  async deleteMessage(message: Message): Promise<void> {
    this.errorMessage = '';
    try {
      await firstValueFrom(this.api.deleteMessage(message.id));
      this.removeMessage(message.id);
    } catch {
      this.errorMessage = 'Le message n’a pas pu être supprimé.';
    }
  }

  get activeConversation(): Conversation {
    return this.conversations.find((conversation) => conversation.id === this.activeConversationId)
      ?? this.conversations[0]
      ?? { id: '', title: 'Messagerie', kind: 'channel', participants: [], messages: [] };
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

  isUserOnline(id: number | undefined): boolean {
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
    const key = `${this.activeConversationId}:${this.activeConversation.messages.at(-1)?.id}:${this.showPeople}`;
    if (key !== this.prevMessageKey) {
      this.prevMessageKey = key;
      if (!this.showPeople) {
        const element = this.msgList?.nativeElement;
        if (element) element.scrollTop = element.scrollHeight;
      }
    }
  }

  ngOnDestroy(): void {
    this.destroyed = true;
    window.clearInterval(this.refreshInterval);
    this.api.disconnect();
    this.clearRecordingInterval();
    this.saveRecordingOnStop = false;
    if (this.mediaRecorder?.state === 'recording') this.mediaRecorder.stop();
    this.recordingStream?.getTracks().forEach((track) => track.stop());
    this.recordingStream = undefined;
    for (const attachment of this.pendingAttachments) {
      URL.revokeObjectURL(attachment.url);
    }
  }

  selectConversation(id: string): void {
    this.activeConversationId = id;
    this.showPeople = false;
    this.errorMessage = '';
    void this.loadMessages(id);
  }

  async openDirectChat(user: ChatUser): Promise<void> {
    const existing = this.conversations.find(c => c.kind === 'direct' && c.participants.includes(user.id));
    if (existing) { this.selectConversation(existing.id); return; }
    try {
      this.addConversation(await firstValueFrom(this.api.createConversation('direct', [user.id])));
    } catch {
      this.showPeople = false;
      this.errorMessage = 'Impossible d’ouvrir la discussion.';
    }
  }

  private addConversation(conversation: ChatConversation): void {
    this.api.conversations.update(list =>
      list.some(c => c.id === conversation.id) ? list : [conversation, ...list]);
    this.selectConversation(conversation.id);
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

  async createGroup(): Promise<void> {
    const name = this.groupName.trim();
    const members = this.groupCandidates.filter((candidate) => candidate.selected);
    if (!name) return;
    if (members.length < 2) {
      this.groupError = 'Sélectionnez au moins deux membres pour créer un groupe.';
      return;
    }
    try {
      this.addConversation(await firstValueFrom(
        this.api.createConversation('group', members.map(m => m.id), name)));
      this.closeGroupDialog();
    } catch {
      this.groupError = 'Le groupe n’a pas pu être créé. Réessayez.';
    }
  }

  async togglePin(message: Message): Promise<void> {
    const { id, pinnedMessageId } = this.activeConversation;
    const next = pinnedMessageId === message.id ? null : message.id;
    const setPin = (value: string | null) => this.api.conversations.update(list =>
      list.map(c => c.id === id ? { ...c, pinnedMessageId: value } : c));
    setPin(next);
    try {
      await firstValueFrom(this.api.pinMessage(id, next));
    } catch {
      setPin(pinnedMessageId ?? null);
      this.errorMessage = 'L’épinglage a échoué.';
    }
  }

  scrollToPinned(): void {
    const element = this.msgList?.nativeElement;
    const pinnedId = this.activeConversation.pinnedMessageId;
    if (!element || pinnedId === undefined) return;
    element.querySelector(`#message-${pinnedId}`)?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  }

  async openAttachment(attachment: ChatAttachment): Promise<void> {
    this.selectedAttachment = attachment;
    await this.resolveUrl(attachment);
    if (!attachment.url) return;
    if (!this.isTextDocument(attachment) || attachment.previewText !== undefined) return;
    if (attachment.size > 1_000_000) {
      attachment.previewText = 'Aperçu texte limité aux fichiers de moins de 1 Mo. Téléchargez le fichier pour le consulter.';
      return;
    }
    try {
      const response = await fetch(attachment.url);
      if (!response.ok) throw new Error();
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
      const attachment = this.createBlobAttachment(blob, durationSeconds, type);
      void this.deliver(this.recordingConversationId, '', [attachment]);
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
    this.errorMessage = '';
    for (const file of Array.from(input.files ?? [])) {
      if (file.size > MAX_FILE_SIZE) {
        this.errorMessage = `« ${file.name} » dépasse la limite de 4 Mo.`;
        continue;
      }
      this.pendingAttachments.push(this.createFileAttachment(file));
    }
    input.value = '';
  }

  private createFileAttachment(file: File): ChatAttachment {
    const type = file.type || this.inferMimeType(file.name);
    const url = URL.createObjectURL(file);
    return {
      id: this.nextId(),
      file,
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
      file: new File([blob], `message-vocal-${id}.${extension}`, { type }),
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
    const conversationId = this.activeConversation.id;
    if (this.sending || !conversationId || (!text && !this.pendingAttachments.length)) return;

    const attachments = this.pendingAttachments;
    this.draft = '';
    this.pendingAttachments = [];
    void this.deliver(conversationId, text, attachments);
  }

  /** L'API accepte un fichier par message : le texte part avec le premier. */
  private async deliver(conversationId: string, text: string, attachments: ChatAttachment[]): Promise<void> {
    this.sending = true;
    this.errorMessage = '';
    const queue = [...attachments];
    let remainingText = text;
    try {
      do {
        const msg = await firstValueFrom(this.api.sendMessage(conversationId, remainingText, queue[0]?.file));
        this.upsert(conversationId, [this.toMessage(msg)]);
        remainingText = '';
        const sent = queue.shift();
        if (sent) URL.revokeObjectURL(sent.url);
      } while (queue.length);
    } catch {
      // rien n'est perdu : on remet ce qui n'est pas parti dans la zone de saisie
      this.draft = this.draft || remainingText;
      this.pendingAttachments = [...queue, ...this.pendingAttachments];
      this.errorMessage = 'Envoi impossible. Vérifiez votre connexion et réessayez.';
    } finally {
      this.sending = false;
    }
  }

  private nextId(): number {
    return ++this.idCounter;
  }
}