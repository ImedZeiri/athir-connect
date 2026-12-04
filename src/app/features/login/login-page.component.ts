import { Component, signal, inject, Input, Output, EventEmitter } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { AuthService } from '../../core/services/auth.service';
import { tap } from 'rxjs';

interface DemoAccount {
  role: string;
  email: string;
  password: string;
  tone: 'yellow' | 'blue' | 'red';
}

@Component({
  selector: 'app-login-page',
  standalone: true,
  imports: [FormsModule, RouterLink],
  template: `
    <div class="login-wrap">
      <div class="login-card">

        <!-- Panneau marque -->
        <aside class="brand-panel">
          <span class="shape shape-yellow" aria-hidden="true"></span>
          <span class="shape shape-red" aria-hidden="true"></span>
          <span class="shape shape-ring" aria-hidden="true"></span>

          <div class="brand-content">
            <img src="assets/logo.jpg" alt="ATHIR CONNECT" width="72" height="72">
            <p class="brand-name">ATHIR CONNECT</p>
            <p class="tagline"><span class="rule" aria-hidden="true"></span>Apprendre. Se préparer. Aller plus loin.</p>
          </div>

          @if (modal) {
          } @else {
            <a class="back-home" routerLink="/">← Retour au site</a>
          }
        </aside>

        <!-- Formulaire -->
        <section class="form-panel">
          <header class="form-head">
            <h1>Connexion</h1>
            <p>Connectez-vous à votre espace.</p>
          </header>

          <form class="login-form" (ngSubmit)="submit()">
            <div class="field">
              <label for="email">Adresse e-mail</label>
              <input
                id="email"
                type="email"
                name="email"
                autocomplete="email"
                placeholder="exemple&#64;athir.tn"
                [(ngModel)]="email"
                required
              >
            </div>

            <div class="field">
              <label for="password">Mot de passe</label>
              <div class="password-wrap">
                <input
                  id="password"
                  [type]="showPwd() ? 'text' : 'password'"
                  name="password"
                  autocomplete="current-password"
                  placeholder="••••••••"
                  [(ngModel)]="password"
                  required
                >
                <button
                  type="button"
                  class="toggle-pwd"
                  (click)="showPwd.set(!showPwd())"
                  [attr.aria-label]="showPwd() ? 'Masquer le mot de passe' : 'Afficher le mot de passe'"
                  [attr.aria-pressed]="showPwd()"
                >
                  @if (showPwd()) {
                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94"/><path d="M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19"/><line x1="1" y1="1" x2="23" y2="23"/></svg>
                  } @else {
                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/><circle cx="12" cy="12" r="3"/></svg>
                  }
                </button>
              </div>
            </div>

            @if (error()) {
              <p class="login-error" role="alert">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="10"/><line x1="12" y1="8" x2="12" y2="12"/><line x1="12" y1="16" x2="12.01" y2="16"/></svg>
                E-mail ou mot de passe incorrect. Vérifiez vos informations et réessayez.
              </p>
            }

            <button class="btn-login" type="submit" [disabled]="loading()">
              @if (loading()) {
                <span class="spinner" role="status" aria-label="Connexion en cours"></span>
              } @else {
                Se connecter
              }
            </button>
          </form>

        </section>

      </div>
    </div>
  `,
  styles: [`
    :host {
      --blue: #0f1e3d;
      --navy: #1a3a6b;
      --yellow: #f2b632;
      --red: #d7263d;
      --white: #ffffff;
      --ink: #14213d;
      --muted: #5b6785;
      --line: #d5dcee;
      --bg: #f3f6fc;
      /* Ajustez à la hauteur réelle de votre en-tête */
      --header-h: 96px;
      display: block;
    }

    * { box-sizing: border-box; }

    .login-wrap {
      min-height: calc(100dvh - var(--header-h));
      display: grid;
      place-items: center;
      padding: 28px 16px;
      background: transparent;
    }

    .login-card {
      width: 100%;
      max-width: 880px;
      height: 60vh;
      display: grid;
      grid-template-columns: 5fr 6fr;
      background: var(--white);
      border-radius: 22px;
      overflow: hidden;
      box-shadow: 0 24px 60px -20px rgb(15 37 102 / 32%), 0 2px 8px rgb(15 37 102 / 8%);
    }

    /* ---------- Panneau marque ---------- */
    .brand-panel {
      position: relative;
      overflow: hidden;
      display: flex;
      flex-direction: column;
      justify-content: space-between;
      gap: 28px;
      padding: 36px 32px 24px;
      color: var(--white);
      background: linear-gradient(160deg, var(--blue) 0%, var(--navy) 100%);
    }

    .shape { position: absolute; display: block; pointer-events: none; }
    .shape-yellow {
      width: 170px; height: 170px;
      inset-block-start: -64px; inset-inline-end: -54px;
      border-radius: 50%;
      background: var(--yellow);
    }
    .shape-red {
      width: 104px; height: 104px;
      inset-block-end: 64px; inset-inline-end: -30px;
      border-radius: 50% 0 0 50%;
      background: var(--red);
    }
    .shape-ring {
      width: 130px; height: 130px;
      inset-block-end: -44px; inset-inline-start: -40px;
      border-radius: 50%;
      border: 20px solid rgb(255 255 255 / 12%);
    }

    .brand-content {
      position: relative;
      margin-block-start: 20px;
      font-family: Georgia, "Times New Roman", serif;
      font-size: 12px;
      font-style: italic;
      img {
        display: block;
        width: 72px;
        height: 72px;
        border-radius: 50%;
        object-fit: cover;
        background: var(--white);
        box-shadow: 0 0 0 3px rgb(255 255 255 / 25%);
        margin-block-end: 20px;
      }
    }

    /* Nom de marque : hérite de Georgia 12px, mais reste droit et en gras */
    .brand-name {
      margin: 0 0 10px;
      font-size: 13px;
      font-weight: 700;
      font-style: normal;
      letter-spacing: .12em;
      line-height: 1.2;
      color: var(--white);
    }

    /* Slogan : Georgia 12px italique (hérité de .brand-content) */
    .tagline {
      display: flex;
      align-items: center;
      gap: 10px;
      margin: 0;
      font-size: 12px;
      font-style: italic;
      line-height: 1.45;
      color: rgb(255 255 255 / 88%);
      .rule {
        flex: none;
        width: 22px;
        height: 2px;
        background: var(--yellow);
      }
    }

    .back-home {
      position: relative;
      align-self: flex-start;
      font-size: .82rem;
      font-weight: 600;
      font-style: normal;
      color: var(--white);
      text-decoration: none;
      padding-block: 4px;
      border-block-end: 2px solid var(--yellow);
      &:hover { color: var(--yellow); }
      &:focus-visible { outline: 3px solid var(--yellow); outline-offset: 4px; border-radius: 2px; }
    }

    /* ---------- Formulaire (centré) ---------- */
    .form-panel {
      padding: 34px 36px 26px;
      display: flex;
      flex-direction: column;
      justify-content: center;   /* centrage vertical */
      align-items: center;       /* centrage horizontal */
      gap: 18px;
    }

    /* on limite la largeur du contenu du formulaire pour qu'il reste lisible */
    .form-panel > * {
      width: 100%;
      max-width: 360px;
    }

    .form-head {
      h1 {
        margin: 0 0 4px;
        font-size: 1.6rem;
        font-weight: 700;
        letter-spacing: 0;
        line-height: 1.2;
        color: var(--navy);
      }
      p {
        margin: 0;
        font-size: .9rem;
        color: var(--muted);
      }
    }

    .login-form {
      display: flex;
      flex-direction: column;
      gap: 14px;
    }

    .field {
      display: flex;
      flex-direction: column;
      gap: 6px;
      label {
        font-size: .82rem;
        font-weight: 700;
        color: var(--navy);
      }
      input {
        width: 100%;
        height: 44px;
        padding: 0 14px;
        border: 1.5px solid var(--line);
        border-radius: 12px;
        background: var(--white);
        font-family: inherit;
        font-size: .92rem;
        color: var(--ink);
        transition: border-color .18s;
        &:hover { border-color: #aebbe0; }
        &:focus {
          outline: 3px solid rgb(242 182 50 / 60%);
          outline-offset: 0;
          border-color: var(--blue);
        }
        &::placeholder { color: #9aa5c4; }
        /* Neutralise le bleu de l'autofill Chrome / Safari */
        &:-webkit-autofill,
        &:-webkit-autofill:hover,
        &:-webkit-autofill:focus {
          -webkit-text-fill-color: var(--ink);
          box-shadow: 0 0 0 100px var(--white) inset;
          font-family: inherit;
        }
      }
    }

    .password-wrap {
      position: relative;
      input { padding-inline-end: 46px; }
    }
    .toggle-pwd {
      position: absolute;
      inset-block-start: 50%;
      inset-inline-end: 8px;
      transform: translateY(-50%);
      width: 32px;
      height: 32px;
      background: none;
      border: none;
      border-radius: 8px;
      cursor: pointer;
      color: var(--muted);
      display: grid;
      place-items: center;
      svg { width: 18px; height: 18px; }
      &:hover { color: var(--blue); background: var(--bg); }
      &:focus-visible { outline: 3px solid var(--yellow); outline-offset: 1px; }
    }

    .login-error {
      display: flex;
      align-items: flex-start;
      gap: 8px;
      margin: 0;
      padding: 10px 12px;
      border-radius: 10px;
      background: #fdecee;
      border: 1px solid #f3b7bf;
      border-inline-start: 4px solid var(--red);
      color: #a31b2d;
      font-size: .82rem;
      font-weight: 600;
      line-height: 1.4;
      svg { width: 16px; height: 16px; flex-shrink: 0; margin-block-start: 1px; }
    }

    .btn-login {
      height: 46px;
      border: none;
      border-radius: 12px;
      background: var(--navy);
      color: var(--white);
      font-family: inherit;
      font-size: .95rem;
      font-weight: 700;
      cursor: pointer;
      display: grid;
      place-items: center;
      box-shadow: 0 6px 16px -6px rgb(29 63 168 / 60%);
      transition: background .18s, transform .12s;
      &:hover:not(:disabled) { background: #2549c0; }
      &:active:not(:disabled) { transform: translateY(1px); }
      &:focus-visible { outline: 3px solid var(--yellow); outline-offset: 3px; }
      &:disabled { opacity: .7; cursor: not-allowed; }
    }

    .spinner {
      width: 20px;
      height: 20px;
      border: 3px solid rgb(255 255 255 / 35%);
      border-top-color: var(--yellow);
      border-radius: 50%;
      animation: spin .7s linear infinite;
    }
    @keyframes spin { to { transform: rotate(360deg); } }

    /* ---------- Comptes de démonstration ---------- */
    .login-hints {
      padding-block-start: 16px;
      border-block-start: 1px dashed var(--line);
      p {
        margin: 0 0 10px;
        font-size: .78rem;
        color: var(--muted);
      }
    }

    .demo-list {
      display: grid;
      grid-template-columns: repeat(3, 1fr);
      gap: 8px;
    }

    .demo {
      --accent: var(--blue);
      display: flex;
      align-items: center;
      justify-content: center;
      gap: 8px;
      padding: 9px 8px;
      border: 1.5px solid var(--line);
      border-radius: 999px;
      background: var(--white);
      font-family: inherit;
      font-size: .8rem;
      font-weight: 600;
      color: var(--navy);
      cursor: pointer;
      transition: background .15s, border-color .15s;
      .dot {
        width: 9px;
        height: 9px;
        border-radius: 50%;
        background: var(--accent);
      }
      &.yellow { --accent: var(--yellow); }
      &.blue   { --accent: var(--blue); }
      &.red    { --accent: var(--red); }
      &:hover { background: var(--bg); border-color: var(--accent); }
      &:focus-visible { outline: 3px solid var(--yellow); outline-offset: 2px; }
    }

    /* ---------- Responsive ---------- */
    @media (max-width: 820px) {
      .login-card { grid-template-columns: 1fr; max-width: 460px; height: auto; }
      .brand-panel { padding: 22px 24px 18px; gap: 12px; }
      .brand-content {
        margin-block-start: 0;
        display: grid;
        grid-template-columns: auto 1fr;
        column-gap: 14px;
        align-items: center;
        img { width: 56px; height: 56px; margin: 0; grid-row: span 2; }
        .brand-name { font-size: 1.05rem; margin: 0 0 4px; }
        .tagline { font-size: .88rem; }
      }
      .shape-red, .shape-ring { display: none; }
      .shape-yellow { width: 100px; height: 100px; inset-block-start: -38px; inset-inline-end: -28px; }
      .back-home { display: none; }
      .form-panel {
        padding: 26px 22px 22px;
        justify-content: flex-start; /* évite le centrage vertical sur mobile */
      }
    }

    @media (prefers-reduced-motion: reduce) {
      .btn-login, .field input, .demo { transition: none; }
      .spinner { animation-duration: 1.6s; }
    }
  `]
})
export class LoginPageComponent {
  @Input() modal = false;
  @Output() dismissed = new EventEmitter<void>();
  private readonly auth   = inject(AuthService);
  private readonly router = inject(Router);

  email    = '';
  password = '';
  error    = signal(false);
  loading  = signal(false);
  showPwd  = signal(false);

  readonly demoAccounts: DemoAccount[] = [
    { role: 'Étudiant',   email: 'amira@athir.tn', password: 'student123', tone: 'yellow' },
    { role: 'Enseignant', email: 'sonia@athir.tn', password: 'teacher123', tone: 'blue'   },
    { role: 'Manager',    email: 'nadia@athir.tn', password: 'manager123', tone: 'red'    },
  ];

  fill(acc: DemoAccount): void {
    this.email = acc.email;
    this.password = acc.password;
    this.error.set(false);
  }

  submit(): void {
    this.error.set(false);
    this.loading.set(true);

    this.auth.login(this.email, this.password).pipe(
      tap({
        next: () => {
          this.loading.set(false);
          if (this.modal) { this.dismissed.emit(); } else { this.router.navigate(['/dashboard']); }
        },
        error: () => {
          this.loading.set(false);
          this.error.set(true);
        },
      })
    ).subscribe();
  }
}