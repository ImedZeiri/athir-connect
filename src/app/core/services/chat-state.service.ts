import { Injectable, signal } from '@angular/core';

@Injectable({ providedIn: 'root' })
export class ChatStateService {
  readonly expanded = signal(false);
  open(): void { this.expanded.set(true); }
  toggle(): void { this.expanded.update(v => !v); }
  close(): void { this.expanded.set(false); }
}
