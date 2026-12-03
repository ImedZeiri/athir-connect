import { Component, inject } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { AuthService } from '../../core/services/auth.service';

interface Message {
  id: number;
  author: string;
  avatar: string;
  text: string;
  time: string;
  mine: boolean;
}

@Component({
  selector: 'app-chat',
  standalone: true,
  imports: [FormsModule],
  template: `
    <div class="page-wrap">
      <header class="page-header">
        <div class="channel-info">
          <span class="channel-dot"></span>
          <div>
            <h2># Canal général</h2>
            <p>{{ messages.length }} messages · 5 membres en ligne</p>
          </div>
        </div>
      </header>

      <div class="chat-body">
        <div class="messages">
          @for (m of messages; track m.id) {
            <div class="message" [class.mine]="m.mine">
              @if (!m.mine) {
                <span class="msg-avatar">{{ m.avatar }}</span>
              }
              <div class="msg-bubble">
                @if (!m.mine) {
                  <span class="msg-author">{{ m.author }}</span>
                }
                <p>{{ m.text }}</p>
                <span class="msg-time">{{ m.time }}</span>
              </div>
            </div>
          }
        </div>

        <form class="chat-input" (ngSubmit)="send()">
          <input
            type="text"
            [(ngModel)]="draft"
            name="draft"
            placeholder="Écrire un message…"
            autocomplete="off"
          />
          <button type="submit" [disabled]="!draft.trim()">
            <svg viewBox="0 0 20 20" aria-hidden="true"><path d="M3 10l14-7-5 7 5 7-14-7Z"/></svg>
          </button>
        </form>
      </div>
    </div>
  `,
  styles: [`
    :host { --teal: #19403c; --coral: #be644d; }
    .page-wrap { padding: 28px 32px; display: flex; flex-direction: column; gap: 20px; height: calc(100vh - 120px); }
    .page-header {
      flex-shrink: 0;
      h2 { margin: 0 0 2px; font-size: 1.1rem; font-weight: 800; color: var(--teal); }
      p  { margin: 0; font-size: .75rem; color: #667781; }
    }
    .channel-info { display: flex; align-items: center; gap: 10px; }
    .channel-dot { width: 10px; height: 10px; border-radius: 50%; background: #22b36b; flex-shrink: 0; }
    .chat-body {
      flex: 1; min-height: 0; background: #fff; border-radius: 16px;
      box-shadow: 0 2px 8px rgb(0 0 0 / 5%);
      display: flex; flex-direction: column; overflow: hidden;
    }
    .messages {
      flex: 1; overflow-y: auto; padding: 20px 20px 10px;
      display: flex; flex-direction: column; gap: 14px;
    }
    .message {
      display: flex; align-items: flex-end; gap: 8px;
      &.mine { flex-direction: row-reverse; }
    }
    .msg-avatar {
      width: 30px; height: 30px; border-radius: 50%; flex-shrink: 0;
      background: var(--teal); color: #fff;
      font-size: .65rem; font-weight: 700;
      display: grid; place-items: center;
    }
    .msg-bubble {
      max-width: 60%; display: flex; flex-direction: column; gap: 3px;
      .mine & { align-items: flex-end; }
    }
    .msg-author { font-size: .7rem; font-weight: 700; color: var(--teal); padding-inline-start: 2px; }
    .msg-bubble p {
      margin: 0; padding: 9px 13px; border-radius: 14px;
      font-size: .82rem; line-height: 1.45; color: #1a2e2b;
      background: #f0f4f3;
      .mine & { background: var(--teal); color: #fff; border-radius: 14px 14px 4px 14px; }
    }
    .message:not(.mine) .msg-bubble p { border-radius: 4px 14px 14px 14px; }
    .msg-time { font-size: .65rem; color: #8696a0; padding-inline: 2px; }
    .chat-input {
      flex-shrink: 0; display: flex; gap: 10px;
      padding: 14px 16px; border-top: 1px solid #eef2f1;
      input {
        flex: 1; padding: 10px 14px; border: 1.5px solid #d4d9e8; border-radius: 10px;
        font: inherit; font-size: .84rem; color: #1a2e2b; background: #fafbfe;
        &:focus { outline: none; border-color: var(--teal); }
      }
      button {
        width: 40px; height: 40px; border: none; border-radius: 10px;
        background: var(--teal); color: #fff; cursor: pointer; display: grid; place-items: center;
        svg { width: 16px; height: 16px; fill: currentColor; }
        &:disabled { opacity: .4; cursor: default; }
      }
    }
    @media (max-width: 680px) {
      .page-wrap { padding: 16px; height: calc(100vh - 80px); }
    }
  `]
})
export class ChatComponent {
  private readonly auth = inject(AuthService);
  draft = '';

  readonly messages: Message[] = [
    { id: 1, author: 'Sonia Mansouri',  avatar: 'SM', text: 'Bonjour à tous ! Le cours de demain commence à 10h00.', time: '09:12', mine: false },
    { id: 2, author: 'Amira Bensalem',  avatar: 'AB', text: 'Merci pour le rappel ! Est-ce qu\'on aura le support de cours avant ?', time: '09:15', mine: false },
    { id: 3, author: 'Sonia Mansouri',  avatar: 'SM', text: 'Oui, je l\'envoie ce soir dans la section Documents.', time: '09:17', mine: false },
    { id: 4, author: 'Karim Trabelsi',  avatar: 'KT', text: 'Super, merci beaucoup !', time: '09:20', mine: false },
    { id: 5, author: 'Yassine Hamdi',   avatar: 'YH', text: 'Rappel : la session IELTS de jeudi est décalée à 15h00.', time: '10:05', mine: false },
    { id: 6, author: 'Moi',             avatar: this.auth.currentUser()?.avatar ?? 'ME', text: 'Noté, merci Yassine !', time: '10:08', mine: true },
    { id: 7, author: 'Sonia Mansouri',  avatar: 'SM', text: 'N\'oubliez pas de préparer les exercices pages 34–36 pour demain.', time: '11:30', mine: false },
    { id: 8, author: 'Moi',             avatar: this.auth.currentUser()?.avatar ?? 'ME', text: 'D\'accord, je les ferai ce soir.', time: '11:45', mine: true },
  ];

  send(): void {
    if (!this.draft.trim()) return;
    this.messages.push({
      id: Date.now(),
      author: 'Moi',
      avatar: this.auth.currentUser()?.avatar ?? 'ME',
      text: this.draft.trim(),
      time: new Date().toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' }),
      mine: true
    });
    this.draft = '';
  }
}
