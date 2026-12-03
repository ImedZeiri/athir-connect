import { Injectable } from '@angular/core';

declare global {
  interface Window {
    JitsiMeetExternalAPI: new (domain: string, options: JitsiOptions) => JitsiApi;
  }
}

export interface JitsiOptions {
  roomName: string;
  parentNode: HTMLElement;
  userInfo?: { displayName: string; email?: string };
  configOverwrite?: Record<string, unknown>;
  interfaceConfigOverwrite?: Record<string, unknown>;
  lang?: string;
}

export interface JitsiApi {
  addEventListeners(listeners: Record<string, (...args: unknown[]) => void>): void;
  executeCommand(command: string, ...args: unknown[]): void;
  dispose(): void;
}

const JITSI_SCRIPT_URL = 'https://meet.jit.si/external_api.js';
const JITSI_DOMAIN = 'meet.jit.si';

@Injectable({ providedIn: 'root' })
export class JitsiService {
  private scriptLoaded = false;
  private loading: Promise<void> | null = null;

  loadSdk(): Promise<void> {
    if (this.scriptLoaded) return Promise.resolve();
    if (this.loading) return this.loading;

    this.loading = new Promise<void>((resolve, reject) => {
      const script = document.createElement('script');
      script.src = JITSI_SCRIPT_URL;
      script.async = true;
      script.onload = () => { this.scriptLoaded = true; resolve(); };
      script.onerror = () => reject(new Error('Impossible de charger le SDK Jitsi.'));
      document.head.appendChild(script);
    });

    return this.loading;
  }

  createMeeting(container: HTMLElement, roomName: string, displayName: string, email?: string): JitsiApi {
    return new window.JitsiMeetExternalAPI(JITSI_DOMAIN, {
      roomName,
      parentNode: container,
      userInfo: { displayName, email },
      lang: 'fr',
      configOverwrite: {
        startWithAudioMuted: false,
        startWithVideoMuted: false,
        enableWelcomePage: false,
        prejoinPageEnabled: true,
        disableDeepLinking: true,
      },
      interfaceConfigOverwrite: {
        SHOW_JITSI_WATERMARK: false,
        SHOW_WATERMARK_FOR_GUESTS: false,
        TOOLBAR_BUTTONS: [
          'microphone', 'camera', 'closedcaptions', 'desktop', 'fullscreen',
          'fodeviceselection', 'hangup', 'chat', 'recording', 'livestreaming',
          'etherpad', 'sharedvideo', 'settings', 'raisehand', 'videoquality',
          'filmstrip', 'invite', 'feedback', 'stats', 'shortcuts',
          'tileview', 'select-background', 'download', 'help', 'mute-everyone',
          'security', 'whiteboard',
        ],
      },
    });
  }

  /** Convertit le meetingId de la réunion en nom de room Jitsi valide */
  toRoomName(meetingId: string): string {
    return `AthirConnect-${meetingId.replace(/[^a-zA-Z0-9]/g, '-')}`;
  }
}
