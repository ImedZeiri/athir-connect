import { Injectable, signal } from '@angular/core';

@Injectable({ providedIn: 'root' })
export class MeetingModalService {
  private readonly _open = signal(false);
  readonly open = this._open.asReadonly();

  openCreateModal(): void {
    this._open.set(true);
  }

  consume(): void {
    this._open.set(false);
  }
}
