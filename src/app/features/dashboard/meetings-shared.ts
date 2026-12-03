import { Component, Input } from '@angular/core';

/** Jetons et composants visuels repris du thème de la messagerie (chat). */
export const MEETING_THEME = `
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
    --border: #e3e8f2;
    --border-subtle: #edf1f7;
    --muted: #64748b;
    --ink: #111e36;
    --ink-secondary: #475569;
    --danger: #dc2626;
    --danger-soft: #fef2f2;
    display: block;
    color: var(--ink);
    font-family: inherit;
    -webkit-font-smoothing: antialiased;
  }
  *, *::before, *::after { box-sizing: border-box; }
  .btn {
    display: inline-flex; align-items: center; justify-content: center; gap: 7px;
    min-height: 36px; padding: 0 14px; border: 1px solid transparent; border-radius: 9px;
    font: inherit; font-size: .76rem; font-weight: 700; cursor: pointer;
    transition: background 140ms ease, transform 140ms ease, box-shadow 140ms ease;
  }
  .btn-primary { background: var(--navy); color: #fff; box-shadow: 0 6px 16px rgb(17 30 54 / 18%); }
  .btn-primary:hover:not(:disabled) { background: var(--navy-hover); transform: translateY(-1px); }
  .btn-soft { background: var(--navy-soft); color: var(--navy); }
  .btn-soft:hover:not(:disabled) { background: var(--navy-tint); }
  .btn-outline { background: var(--surface); border-color: var(--border); color: var(--ink-secondary); }
  .btn-outline:hover:not(:disabled) { background: var(--canvas); }
  .btn-danger { background: var(--danger); color: #fff; }
  .btn-danger:hover:not(:disabled) { background: #b91c1c; }
  .btn-danger-soft { background: var(--danger-soft); color: var(--danger); }
  .btn-danger-soft:hover:not(:disabled) { background: #fee2e2; }
  .btn:disabled { opacity: .45; cursor: not-allowed; }
  .kicker { color: var(--muted); font-size: .6rem; font-weight: 750; letter-spacing: .1em; text-transform: uppercase; }
  .backdrop {
    position: fixed; z-index: 1400; inset: 0; display: grid; place-items: center; padding: 16px;
    background: rgb(11 20 38 / 55%); backdrop-filter: blur(3px);
  }
  .dialog {
    width: min(100%, 390px); max-height: 100%; overflow-y: auto; padding: 20px;
    border: 1px solid var(--border); border-radius: 14px; background: var(--surface); color: var(--ink);
    box-shadow: 0 20px 56px rgb(11 20 38 / 28%);
  }
  .dialog h2 { margin: 4px 0 8px; font-size: 1.05rem; }
  .dialog p { margin: 0; color: var(--muted); font-size: .76rem; line-height: 1.55; }
  .dialog-actions { display: flex; flex-wrap: wrap; justify-content: flex-end; gap: 8px; margin-top: 18px; }
  .toast {
    position: fixed; z-index: 1500; left: 50%; bottom: 22px; transform: translateX(-50%);
    max-width: calc(100% - 32px); padding: 10px 16px; border-radius: 10px;
    background: var(--navy-deep); color: #fff; font-size: .74rem; font-weight: 650;
    box-shadow: 0 12px 30px rgb(11 20 38 / 35%);
  }
  button:focus-visible, input:focus-visible, textarea:focus-visible, select:focus-visible {
    outline: 2.5px solid rgb(59 130 246 / 55%); outline-offset: 2px;
  }
  @media (prefers-reduced-motion: reduce) {
    *, *::before, *::after { transition-duration: .01ms !important; animation-duration: .01ms !important; }
  }
`;

const ICONS = {
  back: 'M19 12H5m6-6-6 6 6 6',
  plus: 'M12 5v14M5 12h14',
  close: 'm6 6 12 12M18 6 6 18',
  search: 'M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14Zm5-2 4 4',
  calendar: 'M5 5h14v15H5zM5 10h14M9 3v4m6-4v4',
  clock: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18Zm0-14v5l3 2',
  users: 'M16 20v-1.5a4 4 0 0 0-4-4H7a4 4 0 0 0-4 4V20m6.5-9a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7Zm6.5-6.8a3.5 3.5 0 0 1 0 6.6m2 3.9a4 4 0 0 1 3 3.8V20',
  star: 'm12 3.5 2.6 5.3 5.9.9-4.3 4.1 1 5.8-5.2-2.7-5.2 2.7 1-5.8-4.3-4.1 5.9-.9z',
  copy: 'M9 9h11v11H9zM15 9V4H4v11h5',
  camera: 'M3 7h12v10H3zm12 4 6-4v10l-6-4',
  cameraOff: 'M3 7h12v10H3zm12 4 6-4v10l-6-4M4 3l16 18',
  mic: 'M12 3a3 3 0 0 0-3 3v5a3 3 0 0 0 6 0V6a3 3 0 0 0-3-3Zm-6 8a6 6 0 0 0 12 0m-6 6v4m-3 0h6',
  micOff: 'M12 3a3 3 0 0 0-3 3v5a3 3 0 0 0 6 0V6a3 3 0 0 0-3-3Zm-6 8a6 6 0 0 0 12 0m-6 6v4m-3 0h6M4 3l16 18',
  screen: 'M3 5h18v12H3zm5 16h8m-4-4v4m0-7V8m-3 3 3-3 3 3',
  board: 'M4 4h16v12H4zm4 17 4-5 4 5M8 12l3-4 2 3 3-3',
  record: 'M12 20a8 8 0 1 0 0-16 8 8 0 0 0 0 16Zm0-5a3 3 0 1 0 0-6 3 3 0 0 0 0 6Z',
  hand: 'M8 12V6a1.5 1.5 0 0 1 3 0v4-6a1.5 1.5 0 0 1 3 0v6-4.5a1.5 1.5 0 0 1 3 0V14c0 4-2.5 7-6 7-3 0-4.500-1.500-7-6l-1-2c1-1.500 2.500-1 3.5.500L8 15',
  smile: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18Zm-4-7c2 3 6 3 8 0M9 9h.01M15 9h.01',
  pin: 'm14 3 7 7-4 1-3 5-2 1-6-6 1-2 5-3zM9 15l-6 6',
  full: 'M4 9V4h5m6 0h5v5m0 6v5h-5m-6 0H4v-5',
  exitFull: 'M9 4v5H4m16 0h-5V4m0 16v-5h5M4 15h5v5',
  panel: 'M4 4h16v16H4zM15 4v16',
  leave: 'M14 4h5v16h-5M10 8l-4 4 4 4m-4-4h10',
  help: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18Zm-2.500-11.500a2.500 2.500 0 1 1 3.500 2.300c-.7.4-1 .9-1 1.700M12 17h.01',
  send: 'M4 12 20 4l-5 16-3-7zm8 1 8-9',
  download: 'M12 4v11m-5-5 5 5 5-5M5 20h14',
  list: 'M9 6h11M9 12h11M9 18h11M4 6h.01M4 12h.01M4 18h.01',
  grid: 'M4 4h7v7H4zm9 0h7v7h-7zM4 13h7v7H4zm9 0h7v7h-7z',
  select: 'm5 3 14 8-6 2-3 6z',
  pen: 'M4 20l1-5L16 4l4 4L9 19zM14 6l4 4',
  marker: 'm7 15 8-11 5 4-8 11H8zM4 21h12',
  eraser: 'm4 15 9-10 7 7-8 8H9zm4-4 7 7M12 20h8',
  line: 'M5 19 19 5',
  arrow: 'M5 19 19 5M9 5h10v10',
  rect: 'M4 6h16v12H4z',
  ellipse: 'M12 19c5 0 9-3 9-7s-4-7-9-7-9 3-9 7 4 7 9 7Z',
  text: 'M5 6V4h14v2M12 4v16m-3 0h6',
  note: 'M4 4h16v10l-6 6H4zm10 16v-6h6',
  undo: 'M9 7 4 12l5 5m-5-5h10a6 6 0 0 1 6 6',
  redo: 'm15 7 5 5-5 5m5-5H10a6 6 0 0 0-6 6',
  trash: 'M5 7h14M10 4h4M7 7l1 13h8l1-13m-7 4v5m4-5v5',
} as const;

export type IconName = keyof typeof ICONS;

@Component({
  selector: 'app-meet-icon',
  standalone: true,
  template: `<svg viewBox="0 0 24 24" aria-hidden="true"><path [attr.d]="path" /></svg>`,
  styles: [
    `
      :host { display: inline-grid; width: 16px; height: 16px; flex: 0 0 auto; }
      svg { width: 100%; height: 100%; fill: none; stroke: currentColor; stroke-width: 1.75; stroke-linecap: round; stroke-linejoin: round; }
    `,
  ],
})
export class MeetIconComponent {
  @Input() name: IconName = 'help';
  get path(): string {
    return ICONS[this.name];
  }
}

export function readStorage(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

export function writeStorage(key: string, value: string): boolean {
  try {
    localStorage.setItem(key, value);
    return true;
  } catch {
    return false;
  }
}

export function downloadFile(href: string, fileName: string): void {
  const link = document.createElement('a');
  link.href = href;
  link.download = fileName;
  link.click();
}

export function safeFileName(value: string): string {
  return (
    value
      .normalize('NFD')
      .replace(/[̀-ͯ]/g, '')
      .replace(/[^a-z0-9_-]+/gi, '-')
      .replace(/^-+|-+$/g, '') || 'reunion'
  );
}

export function isTypingTarget(target: EventTarget | null): boolean {
  return (
    target instanceof HTMLElement &&
    (target.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName))
  );
}