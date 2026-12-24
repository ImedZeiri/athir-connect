import {
  AfterViewInit,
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
  ViewChild,
} from '@angular/core';
import { AuthService } from '../../../core/services/auth.service';
import { MeetingAttachmentsService } from '../../../core/services/meeting-attachments.service';
import { MeetingsService } from '../../../core/services/meetings.service';
import {
  dataUrlToBlob,
  downloadFile,
  IconName,
  isTypingTarget,
  MEETING_THEME,
  MeetIconComponent,
  readStorage,
  safeFileName,
  writeStorage,
} from './meetings-shared';

type Tool = 'select' | 'pan' | 'pen' | 'marker' | 'eraser' | 'line' | 'arrow' | 'rect' | 'ellipse' | 'text' | 'note';
type ShapeType = Exclude<Tool, 'select' | 'pan' | 'eraser'> | 'image';
type Background = 'dots' | 'grid' | 'blank';

interface Point {
  x: number;
  y: number;
}

interface Shape {
  id: string;
  type: ShapeType;
  color: string;
  size: number;
  points: Point[];
  text?: string;
  src?: string;
}

interface Board {
  pages: Shape[][];
  background: Background;
  width?: number;
  height?: number;
}

interface TextDraft {
  id?: string;
  type: 'text' | 'note';
  point: Point;
  value: string;
}

/* Surface virtuelle fixe : le dessin reste intact quand la fenêtre change de taille. */
const DEFAULT_WIDTH = 1600;
const DEFAULT_HEIGHT = 1000;
const MIN_SIDE = 400;
const MAX_SIDE = 4000;
const SURFACE_GAP = 28;
const PRESETS = [
  { id: '16-10', label: 'Écran 16:10', width: 1600, height: 1000 },
  { id: '16-9', label: 'Large 16:9', width: 1600, height: 900 },
  { id: '4-3', label: 'Classique 4:3', width: 1600, height: 1200 },
  { id: 'square', label: 'Carré', width: 1200, height: 1200 },
  { id: 'a4-p', label: 'A4 portrait', width: 1240, height: 1754 },
  { id: 'a4-l', label: 'A4 paysage', width: 1754, height: 1240 },
];

type Edge = 'e' | 's' | 'se';
const NOTE_W = 240;
const NOTE_H = 180;
const HISTORY_LIMIT = 60;

@Component({
  selector: 'app-whiteboard',
  standalone: true,
  imports: [MeetIconComponent],
  template: `
    <div class="board">
      <header class="board-header">
        <div>
          <span class="kicker">Collaboration</span>
          <h2>Tableau blanc</h2>
        </div>
        <div class="header-actions">
          <button type="button" class="icon-btn" (click)="undo()" [disabled]="!past().length" title="Annuler (Ctrl+Z)" aria-label="Annuler">
            <app-meet-icon name="undo" />
          </button>
          <button type="button" class="icon-btn" (click)="redo()" [disabled]="!future().length" title="Rétablir (Ctrl+Y)" aria-label="Rétablir">
            <app-meet-icon name="redo" />
          </button>
          <button type="button" class="btn btn-danger-soft" (click)="confirmClear()" [disabled]="!shapes().length">
            <app-meet-icon name="trash" /> Effacer la page
          </button>
          <button type="button" class="btn btn-primary" (click)="exportPng()">
            <app-meet-icon name="download" /> PNG
          </button>
          <button type="button" class="icon-btn" (click)="closed.emit()" aria-label="Fermer le tableau blanc" title="Fermer">
            <app-meet-icon name="close" />
          </button>
        </div>
      </header>

      <div class="workspace">
        <div class="rail" role="toolbar" aria-label="Outils de dessin">
          @for (item of tools; track item.id) {
            <button type="button" class="icon-btn" [class.active]="tool() === item.id" [attr.aria-pressed]="tool() === item.id"
              [title]="item.label + ' (' + item.key + ')'" [attr.aria-label]="item.label" (click)="chooseTool(item.id)">
              <app-meet-icon [name]="item.icon" />
            </button>
          }
        </div>
        <div class="toolbar" aria-label="Options de dessin">
        <div class="group">
          @for (swatch of colors; track swatch.value) {
            <button type="button" class="swatch" [style.background]="swatch.value" [class.active]="color() === swatch.value"
              [attr.aria-label]="swatch.label" [attr.aria-pressed]="color() === swatch.value" (click)="chooseColor(swatch.value)"></button>
          }
          <input type="color" class="color-input" [value]="color()" (input)="color.set(inputValue($event))" (change)="chooseColor(inputValue($event))" aria-label="Couleur personnalisée" />
        </div>
        <label class="group size">
          <span>Épaisseur</span>
          <input type="range" min="2" max="18" [value]="size()" (input)="size.set(+inputValue($event))" />
          <output>{{ size() }}</output>
        </label>
        <label class="group">
          <span>Papier</span>
          <select (change)="setPreset($event)" aria-label="Format du papier">
            @for (preset of presets; track preset.id) {
              <option [value]="preset.id" [selected]="presetId() === preset.id">{{ preset.label }}</option>
            }
            <option value="custom" disabled [selected]="presetId() === 'custom'">Personnalisé</option>
          </select>
        </label>
        <div class="group dims">
          <input type="number" min="400" max="4000" step="20" [value]="paperWidth()" (change)="setSide('width', $event)" aria-label="Largeur du papier" title="Largeur" />
          <span>×</span>
          <input type="number" min="400" max="4000" step="20" [value]="paperHeight()" (change)="setSide('height', $event)" aria-label="Hauteur du papier" title="Hauteur" />
        </div>
        <label class="group">
          <span>Fond</span>
          <select [value]="background()" (change)="setBackground($event)">
            <option value="dots">Points</option>
            <option value="grid">Quadrillage</option>
            <option value="blank">Uni</option>
          </select>
        </label>
        @if (selectedId()) {
          <div class="group selection">
            <button type="button" class="btn btn-soft" (click)="duplicateSelected()" title="Dupliquer (Ctrl+D)" aria-label="Dupliquer"><app-meet-icon name="copy" /><span class="text">Dupliquer</span></button>
            <button type="button" class="btn btn-danger-soft" (click)="deleteSelected()" title="Supprimer (Suppr)" aria-label="Supprimer"><app-meet-icon name="trash" /><span class="text">Supprimer</span></button>
          </div>
        }
      </div>

      <div class="surface" #surface [class.pannable]="tool() === 'pan' || spaceDown()" [class.panning]="panning()"
        (pointermove)="panMove($event)" (pointerup)="panEnd($event)" (pointercancel)="panEnd($event)"
        (lostpointercapture)="panEnd($event)" (mousedown)="blockAutoscroll($event)">
        <div class="sheet" (pointerdown)="sheetDown($event)">
          <div class="paper" #paper>
            <canvas #canvas [class]="canvasClass()" aria-label="Zone de dessin du tableau blanc"
              (pointerdown)="pointerDown($event)" (pointermove)="pointerMove($event)"
              (pointerup)="pointerUp()" (pointercancel)="pointerUp()" (dblclick)="editAt($event)"></canvas>
            @if (textDraft(); as draft) {
              <div class="text-editor" [style.left.%]="editorLeft(draft)" [style.top.%]="editorTop(draft)">
                <textarea #editor rows="3" [value]="draft.value" (input)="updateDraft($event)" (keydown)="editorKey($event)"
                  [placeholder]="draft.type === 'note' ? 'Votre note…' : 'Votre texte…'" aria-label="Texte à ajouter"></textarea>
                <div>
                  <button type="button" class="btn btn-outline" (click)="textDraft.set(null)">Annuler</button>
                  <button type="button" class="btn btn-primary" (click)="commitText()">{{ draft.id ? 'Enregistrer' : 'Ajouter' }}</button>
                </div>
              </div>
            }
            @for (handle of handles; track handle.edge) {
              <button type="button" [class]="'handle handle-' + handle.edge" [attr.aria-label]="handle.label" [title]="handle.label + ' (glisser ou flèches)'"
                (pointerdown)="resizeStart($event, handle.edge)" (pointermove)="resizeMove($event)" (pointerup)="resizeEnd()" (pointercancel)="resizeEnd()"
                (keydown)="resizeKey($event, handle.edge)"></button>
            }
          </div>
        </div>
      </div>

      </div>

      <footer class="board-footer">
        <div class="pages" aria-label="Pages du tableau">
          @for (page of pages(); track $index) {
            <button type="button" class="page-btn" [class.active]="pageIndex() === $index" (click)="goToPage($index)"
              [attr.aria-label]="'Page ' + ($index + 1)">{{ $index + 1 }}</button>
          }
          <button type="button" class="page-btn" (click)="addPage()" [disabled]="pages().length >= 10" aria-label="Ajouter une page" title="Ajouter une page">+</button>
          @if (pages().length > 1) {
            <button type="button" class="link-btn" (click)="deletePage()">Supprimer la page</button>
          }
        </div>
        <p role="status">{{ status() }}</p>
        <div class="zoom" role="group" aria-label="Zoom">
          <button type="button" class="page-btn" (click)="zoomBy(0.8)" aria-label="Zoom arrière" title="Zoom arrière">−</button>
          <button type="button" class="page-btn fit" [class.active]="zoom() === 'fit'" (click)="fitZoom()" title="Ajuster à la fenêtre">{{ zoom() === 'fit' ? 'Ajusté' : percent() + ' %' }}</button>
          <button type="button" class="page-btn" (click)="zoomBy(1.25)" aria-label="Zoom avant" title="Zoom avant">+</button>
        </div>
      </footer>

    @if (showClearConfirm()) {
      <div class="clear-backdrop" (click)="cancelClear()">
        <section class="clear-dialog" role="dialog" aria-modal="true" aria-labelledby="clear-title" aria-describedby="clear-desc" (click)="$event.stopPropagation()">
          <span class="clear-kicker">Tableau blanc</span>
          <h3 id="clear-title">Effacer la page {{ pageIndex() + 1 }} ?</h3>
          @if (clearPreview(); as preview) {
            <img class="clear-preview" [src]="preview" alt="Aperçu de la page à effacer" />
          }
          <p id="clear-desc">
            Voulez-vous enregistrer cette image dans les pièces jointes de la réunion avant de l’effacer ?
            Vous pourrez aussi annuler l’effacement avec Ctrl+Z.
          </p>
          @if (clearError()) {
            <p class="clear-error" role="alert">{{ clearError() }}</p>
          }
          <div class="clear-actions">
            <button type="button" class="btn btn-outline" (click)="cancelClear()" [disabled]="clearSaving()">Annuler</button>
            <button type="button" class="btn btn-danger-soft" (click)="clearPage()" [disabled]="clearSaving()">
              <app-meet-icon name="trash" /> Effacer sans enregistrer
            </button>
            <button type="button" class="btn btn-primary" autofocus (click)="saveAndClear()" [disabled]="clearSaving()">
              <app-meet-icon [name]="clearSaving() ? 'clock' : 'paperclip'" />
              {{ clearSaving() ? 'Enregistrement…' : 'Joindre puis effacer' }}
            </button>
          </div>
        </section>
      </div>
    }
    </div>
  `,
  styles: [
    MEETING_THEME,
    `
      :host { display: flex; min-height: 0; flex: 1; flex-direction: column; }
      .board { display: flex; min-height: 0; flex: 1; flex-direction: column; overflow: hidden; border-radius: 12px; background: var(--surface); }
      .board-header { flex: 0 0 auto; display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 8px; padding: 7px 10px; background: linear-gradient(135deg, var(--navy-deep), var(--navy) 55%, var(--navy-hover)); color: #fff; }
      .board-header .kicker { color: rgb(255 255 255 / 65%); }
      h2 { margin: 1px 0 0; font-size: .82rem; }
      .header-actions { display: flex; flex-wrap: wrap; align-items: center; gap: 4px; }
      .board-header .icon-btn { background: rgb(255 255 255 / 10%); color: #fff; }
      .board-header .btn-primary { background: #fff; color: var(--navy); }
      .icon-btn { display: grid; width: 28px; height: 28px; place-items: center; padding: 0; border: 0; border-radius: 7px; background: var(--navy-soft); color: var(--navy); cursor: pointer; }
      .icon-btn:hover:not(:disabled) { background: var(--navy-tint); }
      .board-header .icon-btn:hover:not(:disabled) { background: rgb(255 255 255 / 20%); }
      .icon-btn.active { background: var(--navy); color: #fff; }
      .icon-btn:disabled { opacity: .35; cursor: default; }
      .toolbar { flex: 0 0 auto; display: flex; flex-wrap: wrap; align-items: center; gap: 6px 12px; padding: 6px 10px; border-bottom: 1px solid var(--border); }
      .workspace { display: grid; min-height: 0; flex: 1; grid-template-columns: auto minmax(0, 1fr); grid-template-rows: auto minmax(0, 1fr); }
      .rail { display: grid; grid-row: 1 / -1; grid-template-columns: 28px; align-content: start; gap: 3px; padding: 6px; overflow-y: auto; border-right: 1px solid var(--border); background: #f8faff; }
      .surface, .toolbar { grid-column: 2; min-width: 0; }
      .selection { margin-left: auto; }
      .selection .btn { min-height: 26px; }
      .group { display: flex; flex-wrap: wrap; align-items: center; gap: 4px; color: var(--ink-secondary); font-size: .66rem; font-weight: 650; }
      .swatch { width: 18px; height: 18px; border: 2px solid #fff; border-radius: 50%; box-shadow: 0 0 0 1px var(--border); cursor: pointer; }
      .swatch.active { box-shadow: 0 0 0 2.5px var(--accent); }
      .color-input { width: 24px; height: 22px; padding: 0; border: 0; background: none; cursor: pointer; }
      .size input { width: 76px; accent-color: var(--navy); }
      select { padding: 3px 6px; border: 1px solid var(--border); border-radius: 7px; background: var(--canvas); color: var(--navy); font: inherit; }
      /* Zone défilante : la feuille est centrée si elle tient, sinon on peut la parcourir (molette, barres, outil Main, Espace + glisser). */
      .surface { display: grid; min-height: 160px; flex: 1; margin: 6px; overflow: auto; overscroll-behavior: contain; border-radius: 8px; background: var(--canvas); scrollbar-width: auto; }
      .sheet { margin: auto; padding: 14px; }
      .surface.pannable, .surface.pannable .sheet { cursor: grab; }
      .surface.panning, .surface.panning .sheet, .surface.panning canvas { cursor: grabbing !important; user-select: none; }
      .paper { position: relative; }
      canvas { display: block; width: 100%; height: 100%; border-radius: 4px; background: #fff; box-shadow: 0 0 0 1px var(--border), 0 6px 18px rgb(17 30 54 / 10%); touch-action: none; cursor: crosshair; }
      .handle { position: absolute; z-index: 1; padding: 0; border: 2px solid #fff; background: var(--accent); box-shadow: 0 1px 5px rgb(11 20 38 / 35%); touch-action: none; }
      .handle-e { top: 50%; right: -6px; width: 10px; height: 36px; margin-top: -18px; border-radius: 6px; cursor: ew-resize; }
      .handle-s { bottom: -6px; left: 50%; width: 36px; height: 10px; margin-left: -18px; border-radius: 6px; cursor: ns-resize; }
      .handle-se { right: -8px; bottom: -8px; width: 16px; height: 16px; border-radius: 50%; cursor: nwse-resize; }
      .dims input { width: 60px; padding: 4px 6px; border: 1px solid var(--border); border-radius: 7px; background: var(--canvas); color: var(--navy); font: inherit; }
      .zoom { display: flex; gap: 4px; }
      canvas.tool-select { cursor: move; }
      canvas.tool-pan { cursor: grab; }
      canvas.tool-eraser { cursor: cell; }
      canvas.tool-text, canvas.tool-note { cursor: text; }
      .text-editor { position: absolute; z-index: 2; width: min(240px, 70%); padding: 8px; border: 1px solid var(--border); border-radius: 10px; background: #fff; box-shadow: 0 14px 34px rgb(11 20 38 / 22%); }
      .text-editor textarea { width: 100%; resize: vertical; padding: 7px; border: 1px solid var(--border); border-radius: 7px; font: inherit; font-size: .78rem; }
      .text-editor div { display: flex; justify-content: flex-end; gap: 6px; margin-top: 6px; }
      .board-footer { flex: 0 0 auto; display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 6px; padding: 5px 10px; border-top: 1px solid var(--border); }
      .pages { display: flex; flex-wrap: wrap; align-items: center; gap: 5px; }
      .page-btn { min-width: 26px; height: 26px; border: 1px solid var(--border); border-radius: 7px; background: #fff; color: var(--navy); font: inherit; font-size: .66rem; font-weight: 700; cursor: pointer; }
      .page-btn.active { border-color: var(--navy); background: var(--navy); color: #fff; }
      .link-btn { border: 0; background: none; color: var(--danger); font: inherit; font-size: .68rem; cursor: pointer; }
      .board-footer p { margin: 0 0 0 auto; color: var(--muted); font-size: .64rem; }
      /* Petits écrans : barres compactes pour laisser la place au dessin. */
      @media (max-height: 700px), (max-width: 600px) {
        .board { overflow-y: auto; }
        .kicker, .size span { display: none; }
        .board-header { flex-wrap: nowrap; padding: 7px 10px; }
        .toolbar { flex-wrap: nowrap; gap: 12px; padding: 7px 10px; overflow-x: auto; }
        .group { flex: 0 0 auto; flex-wrap: nowrap; }
        .surface { margin: 4px; }
        .selection .text { display: none; }
        .rail { grid-template-columns: repeat(2, 28px); padding: 5px; }
        .board-footer { padding: 6px 10px; }
      }
      @media (max-width: 600px) {
        .workspace { display: flex; flex-direction: column; }
        .rail { display: flex; flex: 0 0 auto; overflow-x: auto; border-right: 0; border-bottom: 1px solid var(--border); }
        .rail .icon-btn { flex: 0 0 30px; }
        .board-footer p { display: none; }
        h2 { display: none; }
        .board-header { justify-content: flex-end; }
        .header-actions { flex-wrap: nowrap; }
        .header-actions .btn { padding: 0 10px; font-size: .7rem; }
      }
      .clear-backdrop { position: absolute; z-index: 50; inset: 0; display: grid; place-items: center; padding: 16px; background: rgb(11 20 38 / 52%); backdrop-filter: blur(3px); }
      .clear-dialog { width: min(100%, 380px); padding: 20px; border: 1px solid var(--border); border-radius: 14px; background: var(--surface); box-shadow: 0 20px 56px rgb(11 20 38 / 26%); }
      .clear-kicker { color: var(--accent); font-size: .6rem; font-weight: 750; letter-spacing: .09em; text-transform: uppercase; }
      .clear-dialog h3 { margin: 4px 0 8px; color: var(--navy); font-size: .95rem; }
      .clear-dialog p { margin: 0 0 16px; color: var(--muted); font-size: .72rem; line-height: 1.55; }
      .clear-actions { display: flex; flex-wrap: wrap; justify-content: flex-end; gap: 7px; }
      .clear-preview { display: block; width: 100%; max-height: 140px; margin: 0 0 12px; object-fit: contain; border: 1px solid var(--border); border-radius: 10px; background: var(--canvas); }
      .clear-error { margin: -6px 0 12px; padding: 7px 10px; border-radius: 8px; background: var(--danger-soft); color: var(--danger); font-weight: 600; }
      .clear-dialog { animation: pop-in 200ms ease-out; }
    `,
  ],
})
export class WhiteboardComponent implements OnInit, AfterViewInit, OnDestroy {
  @Input({ required: true }) meetingId!: string;
  @Input() meetingTitle = 'reunion';
  @Output() closed = new EventEmitter<void>();
  /** Image de la page affichée, à diffuser aux participants. */
  @Output() shared = new EventEmitter<string>();

  @ViewChild('canvas', { static: true }) private canvasRef!: ElementRef<HTMLCanvasElement>;
  @ViewChild('surface', { static: true }) private surfaceRef!: ElementRef<HTMLElement>;
  @ViewChild('paper', { static: true }) private paperRef!: ElementRef<HTMLElement>;
  @ViewChild('editor') set editorRef(ref: ElementRef<HTMLTextAreaElement> | undefined) {
    if (ref) setTimeout(() => ref.nativeElement.focus());
  }

  private readonly service = inject(MeetingsService);
  private readonly attachments = inject(MeetingAttachmentsService);
  private readonly auth = inject(AuthService);

  readonly tools: { id: Tool; label: string; icon: IconName; key: string }[] = [
    { id: 'select', label: 'Sélectionner / déplacer', icon: 'select', key: '1' },
    { id: 'pan', label: 'Main (parcourir la feuille)', icon: 'hand', key: 'h' },
    { id: 'pen', label: 'Stylo', icon: 'pen', key: '2' },
    { id: 'marker', label: 'Surligneur', icon: 'marker', key: '3' },
    { id: 'eraser', label: 'Gomme', icon: 'eraser', key: '4' },
    { id: 'line', label: 'Ligne', icon: 'line', key: '5' },
    { id: 'arrow', label: 'Flèche', icon: 'arrow', key: '6' },
    { id: 'rect', label: 'Rectangle', icon: 'rect', key: '7' },
    { id: 'ellipse', label: 'Ellipse', icon: 'ellipse', key: '8' },
    { id: 'text', label: 'Texte', icon: 'text', key: '9' },
    { id: 'note', label: 'Note adhésive', icon: 'note', key: '0' },
  ];
  readonly colors = [
    { value: '#111e36', label: 'Bleu nuit' },
    { value: '#3b82f6', label: 'Bleu' },
    { value: '#22c55e', label: 'Vert' },
    { value: '#f59e0b', label: 'Orange' },
    { value: '#dc2626', label: 'Rouge' },
    { value: '#8b5cf6', label: 'Violet' },
  ];

  readonly tool = signal<Tool>('pen');
  readonly color = signal('#111e36');
  readonly size = signal(4);
  readonly background = signal<Background>('dots');
  readonly pages = signal<Shape[][]>([[]]);
  readonly pageIndex = signal(0);
  readonly shapes = computed(() => this.pages()[this.pageIndex()] ?? []);
  readonly past = signal<Shape[][][]>([]);
  readonly future = signal<Shape[][][]>([]);
  readonly textDraft = signal<TextDraft | null>(null);
  readonly selectedId = signal<string | null>(null);
  readonly paperWidth = signal(DEFAULT_WIDTH);
  readonly paperHeight = signal(DEFAULT_HEIGHT);
  readonly zoom = signal<number | 'fit'>('fit');
  readonly percent = signal(100);
  readonly presetId = computed(
    () => PRESETS.find((p) => p.width === this.paperWidth() && p.height === this.paperHeight())?.id ?? 'custom',
  );
  readonly presets = PRESETS;
  readonly handles: { edge: Edge; label: string }[] = [
    { edge: 'e', label: 'Redimensionner la largeur' },
    { edge: 's', label: 'Redimensionner la hauteur' },
    { edge: 'se', label: 'Redimensionner le papier' },
  ];
  private scale = 1;
  private resizing: { edge: Edge; x: number; y: number; width: number; height: number; scale: number; factorX: number; factorY: number; wasFit: boolean } | null = null;
  readonly status = signal('Sauvegarde automatique sur cet appareil.');
  readonly hasContent = computed(() => this.pages().some((page) => page.length > 0));
  /** Dernière version jointe à la réunion, par page : évite de régénérer les pages inchangées. */
  private readonly attached = new Map<number, { shapes: Shape[]; sig: string }>();
  private attachChain: Promise<void> = Promise.resolve();

  private current: Shape | null = null;
  private dragFrom: Point | null = null;
  private gestureStart: Shape[][] | null = null;
  private pointerActive = false;
  private saveTimer: ReturnType<typeof setTimeout> | null = null;
  private resizeObserver?: ResizeObserver;
  readonly spaceDown = signal(false);
  readonly panning = signal(false);
  private pan: { id: number; x: number; y: number; left: number; top: number } | null = null;
  private readonly wheelHandler = (event: WheelEvent): void => this.onWheel(event);
  private readonly images = new Map<string, HTMLImageElement>();

  private get storageKey(): string {
    return 'athir.whiteboard.v2.' + this.meetingId;
  }

  ngOnInit(): void {
    this.load();
    // Jointure initiale : le contenu déjà présent est ajouté aux pièces jointes sans action de l’utilisateur.
    if (this.hasContent()) this.attachToMeeting();
  }

  ngAfterViewInit(): void {
    this.resizeObserver = new ResizeObserver(() => this.layout());
    this.resizeObserver.observe(this.surfaceRef.nativeElement);
    // Écouteur non passif : nécessaire pour intercepter Ctrl + molette (zoom) sans zoomer la page.
    this.surfaceRef.nativeElement.addEventListener('wheel', this.wheelHandler, { passive: false });
    this.layout();
    this.publish();
  }

  ngOnDestroy(): void {
    this.resizeObserver?.disconnect();
    this.surfaceRef.nativeElement.removeEventListener('wheel', this.wheelHandler);
    this.commitText();
    if (this.saveTimer) this.save();
  }

  @HostListener('window:beforeunload')
  flush(): void {
    if (this.saveTimer) this.save();
  }

  @HostListener('document:keyup', ['$event'])
  onKeyUp(event: KeyboardEvent): void {
    if (event.code === 'Space') this.spaceDown.set(false);
  }

  @HostListener('window:blur')
  onBlur(): void {
    this.spaceDown.set(false);
  }

  @HostListener('document:keydown', ['$event'])
  onKey(event: KeyboardEvent): void {
    if (this.showClearConfirm()) {
      if (event.key === 'Escape') this.cancelClear();
      return;
    }
    if (isTypingTarget(event.target)) return;
    // Espace maintenu = main temporaire (comme dans la plupart des outils de dessin).
    if (event.code === 'Space' && !(event.target instanceof HTMLButtonElement)) {
      event.preventDefault();
      this.spaceDown.set(true);
      return;
    }
    if (!event.ctrlKey && !event.metaKey && (event.key === '+' || event.key === '=')) {
      this.zoomBy(1.25);
      return;
    }
    if (!event.ctrlKey && !event.metaKey && event.key === '-') {
      this.zoomBy(0.8);
      return;
    }
    if (this.selectedId() && (event.key === 'Delete' || event.key === 'Backspace')) {
      event.preventDefault();
      this.deleteSelected();
      return;
    }
    const key = event.key.toLowerCase();
    if (event.ctrlKey || event.metaKey) {
      if (key === 'z') {
        event.preventDefault();
        event.shiftKey ? this.redo() : this.undo();
      } else if (key === 'd' && this.selectedId()) {
        event.preventDefault();
        this.duplicateSelected();
      } else if (key === 'y') {
        event.preventDefault();
        this.redo();
      }
      return;
    }
    const match = this.tools.find((item) => item.key === event.key);
    if (match) this.chooseTool(match.id);
  }

  inputValue(event: Event): string {
    return (event.target as HTMLInputElement).value;
  }

  chooseTool(tool: Tool): void {
    this.commitText();
    this.tool.set(tool);
    this.select(null);
    if (tool === 'pan') this.status.set('Glissez pour parcourir la feuille. Ctrl + molette pour zoomer.');
  }

  canvasClass(): string {
    return 'tool-' + (this.spaceDown() ? 'pan' : this.tool());
  }

  blockAutoscroll(event: MouseEvent): void {
    // Évite le défilement automatique du navigateur au clic molette (réservé au déplacement de la vue).
    if (event.button === 1) event.preventDefault();
  }

  /* ───── Déplacement de la vue ───── */

  sheetDown(event: PointerEvent): void {
    // Glisser sur le fond gris (hors feuille) déplace la vue, quel que soit l’outil.
    if (event.target !== event.currentTarget || !event.isPrimary) return;
    if (event.button !== 0 && event.button !== 1) return;
    this.startPan(event);
  }

  private startPan(event: PointerEvent): void {
    event.preventDefault();
    const surface = this.surfaceRef.nativeElement;
    try {
      surface.setPointerCapture(event.pointerId);
    } catch {
      /* capture indisponible : le déplacement fonctionne tant que le pointeur reste sur la zone */
    }
    this.pan = { id: event.pointerId, x: event.clientX, y: event.clientY, left: surface.scrollLeft, top: surface.scrollTop };
    this.panning.set(true);
  }

  panMove(event: PointerEvent): void {
    const pan = this.pan;
    if (!pan || event.pointerId !== pan.id) return;
    const surface = this.surfaceRef.nativeElement;
    surface.scrollLeft = pan.left - (event.clientX - pan.x);
    surface.scrollTop = pan.top - (event.clientY - pan.y);
  }

  panEnd(event: PointerEvent): void {
    if (!this.pan || event.pointerId !== this.pan.id) return;
    const surface = this.surfaceRef.nativeElement;
    if (surface.hasPointerCapture(event.pointerId)) surface.releasePointerCapture(event.pointerId);
    this.pan = null;
    this.panning.set(false);
  }

  private onWheel(event: WheelEvent): void {
    // Sans Ctrl : défilement natif (molette, Maj + molette, pavé tactile). Avec Ctrl / pincement : zoom.
    if (!event.ctrlKey && !event.metaKey) return;
    event.preventDefault();
    const raw = Math.exp(-event.deltaY * (event.deltaMode === 1 ? 0.05 : 0.0025));
    this.zoomAt(Math.min(2, Math.max(0.5, raw)), event.clientX, event.clientY);
  }

  setBackground(event: Event): void {
    this.background.set((event.target as HTMLSelectElement).value as Background);
    this.render();
    this.queueSave();
  }

  pointerDown(event: PointerEvent): void {
    if (!event.isPrimary) return;
    const wantsPan = event.button === 1 || (event.button === 0 && (this.tool() === 'pan' || this.spaceDown()));
    if (wantsPan) {
      this.startPan(event);
      return;
    }
    if (event.button !== 0) return;
    event.preventDefault();
    if (this.textDraft()) {
      this.commitText();
      return;
    }
    const point = this.toPoint(event);
    const tool = this.tool();
    if (tool === 'pan') return;
    if (tool === 'text' || tool === 'note') {
      this.textDraft.set({ type: tool, point, value: '' });
      return;
    }
    this.canvasRef.nativeElement.setPointerCapture(event.pointerId);
    this.pointerActive = true;
    this.gestureStart = this.pages();
    if (tool === 'eraser') {
      this.eraseAt(point);
    } else if (tool === 'select') {
      const hit = this.hitTest(point);
      this.current = hit;
      this.dragFrom = hit ? point : null;
      this.select(hit?.id ?? null);
    } else {
      const freehand = tool === 'pen' || tool === 'marker';
      this.current = {
        id: this.newId(),
        type: tool,
        color: this.color(),
        size: this.size(),
        points: freehand ? [point] : [point, point],
      };
      this.render();
    }
  }

  pointerMove(event: PointerEvent): void {
    if (!this.pointerActive || !event.isPrimary) return;
    const point = this.toPoint(event);
    const tool = this.tool();
    if (tool === 'eraser') {
      this.eraseAt(point);
      return;
    }
    if (!this.current) return;
    if (tool === 'select') {
      if (!this.dragFrom) return;
      const dx = point.x - this.dragFrom.x;
      const dy = point.y - this.dragFrom.y;
      const moved: Shape = { ...this.current, points: this.current.points.map((p) => ({ x: p.x + dx, y: p.y + dy })) };
      this.current = moved;
      this.dragFrom = point;
      this.setShapes(this.shapes().map((s) => (s.id === moved.id ? moved : s)));
    } else if (tool === 'pen' || tool === 'marker') {
      this.current.points.push(point);
    } else {
      this.current.points[1] = event.shiftKey ? this.constrain(this.current, point) : point;
    }
    this.render();
  }

  pointerUp(): void {
    if (!this.pointerActive) return;
    this.pointerActive = false;
    const tool = this.tool();
    if (this.current && tool !== 'select') {
      const [a, b] = this.current.points;
      const tooSmall = tool !== 'pen' && tool !== 'marker' && Math.hypot(b.x - a.x, b.y - a.y) < 4;
      if (!tooSmall) this.setShapes([...this.shapes(), this.current]);
    }
    this.current = null;
    this.dragFrom = null;
    if (this.gestureStart && this.gestureStart !== this.pages()) {
      this.remember(this.gestureStart);
      this.queueSave();
    }
    this.gestureStart = null;
    this.render();
  }

  updateDraft(event: Event): void {
    const value = (event.target as HTMLTextAreaElement).value;
    this.textDraft.update((draft) => (draft ? { ...draft, value } : draft));
  }

  editorKey(event: KeyboardEvent): void {
    if (event.key === 'Escape') {
      event.stopPropagation();
      this.textDraft.set(null);
    } else if (event.key === 'Enter' && !event.shiftKey) {
      event.preventDefault();
      this.commitText();
    }
  }

  commitText(): void {
    const draft = this.textDraft();
    if (!draft) return;
    this.textDraft.set(null);
    const text = draft.value.trim();
    if (draft.id) {
      const original = this.shapes().find((shape) => shape.id === draft.id);
      if (!original || original.text === text) return;
      this.change(
        text
          ? this.shapes().map((shape) => (shape.id === draft.id ? { ...shape, text } : shape))
          : this.shapes().filter((shape) => shape.id !== draft.id),
      );
      return;
    }
    if (!text) return;
    this.change([
      ...this.shapes(),
      { id: this.newId(), type: draft.type, color: this.color(), size: this.size(), points: [draft.point], text },
    ]);
  }

  editAt(event: MouseEvent): void {
    if (this.tool() !== 'select') return;
    const shape = this.hitTest(this.toPoint(event));
    if (!shape || (shape.type !== 'text' && shape.type !== 'note')) return;
    this.textDraft.set({ id: shape.id, type: shape.type, point: shape.points[0], value: shape.text ?? '' });
  }

  chooseColor(value: string): void {
    this.color.set(value);
    const id = this.selectedId();
    if (!id) return;
    this.change(this.shapes().map((shape) => (shape.id === id ? { ...shape, color: value } : shape)));
  }

  deleteSelected(): void {
    const id = this.selectedId();
    if (!id || this.pointerActive) return;
    this.selectedId.set(null);
    this.change(this.shapes().filter((shape) => shape.id !== id));
  }

  duplicateSelected(): void {
    const source = this.shapes().find((shape) => shape.id === this.selectedId());
    if (!source || this.pointerActive) return;
    const copy: Shape = { ...source, id: this.newId(), points: source.points.map((p) => ({ x: p.x + 30, y: p.y + 30 })) };
    this.selectedId.set(copy.id);
    this.change([...this.shapes(), copy]);
  }

  editorLeft(draft: TextDraft): number {
    return Math.min((draft.point.x / this.paperWidth()) * 100, 60);
  }

  editorTop(draft: TextDraft): number {
    return Math.min((draft.point.y / this.paperHeight()) * 100, 55);
  }

  undo(): void {
    const previous = this.past().at(-1);
    if (!previous || this.pointerActive) return;
    this.future.update((list) => [this.pages(), ...list]);
    this.past.update((list) => list.slice(0, -1));
    this.restore(previous);
  }

  redo(): void {
    const next = this.future()[0];
    if (!next || this.pointerActive) return;
    this.past.update((list) => [...list, this.pages()]);
    this.future.update((list) => list.slice(1));
    this.restore(next);
  }

  readonly showClearConfirm = signal(false);
  readonly clearSaving = signal(false);
  readonly clearError = signal('');
  readonly clearPreview = signal<string | null>(null);

  confirmClear(): void {
    this.commitText();
    if (!this.shapes().length) return;
    this.clearError.set('');
    try {
      this.clearPreview.set(this.snapshot(this.shapes(), 560));
    } catch {
      this.clearPreview.set(null);
    }
    this.showClearConfirm.set(true);
  }

  cancelClear(): void {
    if (this.clearSaving()) return;
    this.showClearConfirm.set(false);
    this.clearPreview.set(null);
    this.clearError.set('');
  }

  /**
   * Joint une copie PNG de la page aux pièces jointes de la réunion, puis l’efface.
   * L’image est capturée AVANT l’effacement et reçoit un nom horodaté, distinct des
   * pages synchronisées automatiquement : la synchronisation qui suit l’effacement ne la supprime donc pas.
   * En cas d’échec, la page n’est pas effacée.
   */
  async saveAndClear(): Promise<void> {
    if (this.clearSaving()) return;
    const page = this.pageIndex() + 1;
    this.clearSaving.set(true);
    this.clearError.set('');
    try {
      const png = dataUrlToBlob(this.snapshot(this.shapes(), 2400));
      const stamp = new Date();
      const time = String(stamp.getHours()).padStart(2, '0') + 'h' + String(stamp.getMinutes()).padStart(2, '0') + 'm' + String(stamp.getSeconds()).padStart(2, '0');
      await this.attachments.add(this.meetingId, png, {
        name: safeFileName(this.meetingTitle) + '-tableau-page-' + page + '-' + time + '.png',
        kind: 'whiteboard',
        author: this.auth.currentUser()?.name || 'Participant',
      });
      this.clearPage();
      this.status.set('Image jointe à la réunion. Page effacée (Ctrl+Z pour la récupérer).');
    } catch (error) {
      this.clearError.set(error instanceof Error ? error.message : 'Impossible de joindre l’image. La page n’a pas été effacée.');
    } finally {
      this.clearSaving.set(false);
    }
  }

  clearPage(): void {
    this.showClearConfirm.set(false);
    this.clearPreview.set(null);
    this.clearError.set('');
    this.textDraft.set(null);
    this.selectedId.set(null);
    this.change([]);
    this.status.set('Page effacée. Ctrl+Z pour la récupérer.');
  }

  addPage(): void {
    this.commitText();
    this.remember(this.pages());
    this.pages.update((pages) => [...pages, []]);
    this.goToPage(this.pages().length - 1);
    this.queueSave();
  }

  deletePage(): void {
    this.selectedId.set(null);
    this.textDraft.set(null);
    this.remember(this.pages());
    this.pages.update((pages) => pages.filter((_, i) => i !== this.pageIndex()));
    this.goToPage(Math.min(this.pageIndex(), this.pages().length - 1));
    this.queueSave();
  }

  goToPage(index: number): void {
    this.commitText();
    this.selectedId.set(null);
    this.pageIndex.set(index);
    this.render();
    this.publish();
  }

  exportPng(): void {
    this.commitText();
    const name = safeFileName(this.meetingTitle) + '-tableau-page-' + (this.pageIndex() + 1) + '.png';
    try {
      downloadFile(this.snapshot(this.shapes()), name);
      this.status.set('Image PNG téléchargée.');
    } catch {
      this.status.set('Export impossible dans ce navigateur.');
    }
  }

  /**
   * Joint automatiquement chaque page non vide (PNG) aux pièces jointes de la réunion.
   * Appelée à l’ouverture puis après chaque modification (via la sauvegarde différée).
   * Le nom est stable par page : le service retire l’ancienne version après l’ajout de la nouvelle.
   */
  private attachToMeeting(): void {
    this.attachChain = this.attachChain.then(() => this.syncAttachments());
  }

  /** Images du tableau créées par l’utilisateur courant : on ne supprime jamais celles d’un autre. */
  private myBoardFiles() {
    const me = this.auth.currentUser()?.name || 'Participant';
    return this.attachments.forMeeting(this.meetingId).filter((item) => item.kind === 'whiteboard' && item.author === me);
  }

  private async syncAttachments(): Promise<void> {
    const pages = this.pages();
    const sig = this.paperWidth() + 'x' + this.paperHeight() + ':' + this.background();
    const base = safeFileName(this.meetingTitle) + '-tableau';
    const author = this.auth.currentUser()?.name || 'Participant';
    try {
      for (let i = 0; i < pages.length; i++) {
        const name = base + '-page-' + (i + 1) + '.png';
        const done = this.attached.get(i);
        if (!pages[i].length) {
          // Page vidée : on retire l’ancienne image.
          for (const old of this.myBoardFiles().filter((item) => item.name === name)) await this.attachments.remove(old.id);
          this.attached.delete(i);
          continue;
        }
        if (done && done.shapes === pages[i] && done.sig === sig) continue;
        await this.attachments.add(this.meetingId, dataUrlToBlob(this.snapshot(pages[i], 2400)), {
          name,
          kind: 'whiteboard',
          author,
        });
        this.attached.set(i, { shapes: pages[i], sig });
      }
      // Pages supprimées : on retire les images en trop.
      for (const item of this.myBoardFiles()) {
        const match = item.name.startsWith(base + '-page-') && /-page-(\d+)\.png$/.exec(item.name);
        if (match && Number(match[1]) > pages.length) await this.attachments.remove(item.id);
      }
      this.status.set('Enregistré et joint à la réunion.');
    } catch (error) {
      this.status.set(error instanceof Error ? error.message : 'Impossible de joindre le tableau à la réunion.');
    }
  }

  private change(shapes: Shape[]): void {
    this.remember(this.pages());
    this.setShapes(shapes);
    this.render();
    this.queueSave();
  }

  private setShapes(shapes: Shape[]): void {
    this.pages.update((pages) => pages.map((page, i) => (i === this.pageIndex() ? shapes : page)));
  }

  private remember(state: Shape[][]): void {
    this.past.update((list) => [...list, state].slice(-HISTORY_LIMIT));
    this.future.set([]);
  }

  private restore(state: Shape[][]): void {
    this.selectedId.set(null);
    this.textDraft.set(null);
    this.pages.set(state);
    this.pageIndex.set(Math.min(this.pageIndex(), state.length - 1));
    this.render();
    this.queueSave();
  }

  private eraseAt(point: Point): void {
    const hit = this.hitTest(point);
    if (!hit) return;
    this.setShapes(this.shapes().filter((shape) => shape.id !== hit.id));
    this.render();
  }

  private hitTest(point: Point): Shape | null {
    return [...this.shapes()].reverse().find((shape) => this.touches(shape, point)) ?? null;
  }

  private touches(shape: Shape, p: Point): boolean {
    const [a, b = a] = shape.points;
    const margin = Math.max(14, shape.size * (shape.type === 'marker' ? 3 : 1));
    const inside = (x: number, y: number, w: number, h: number) => p.x >= x && p.x <= x + w && p.y >= y && p.y <= y + h;
    switch (shape.type) {
      case 'image':
        // La gomme ne doit pas supprimer d’un coup tout un ancien tableau importé.
        return this.tool() === 'select' && inside(a.x, a.y, DEFAULT_WIDTH, DEFAULT_HEIGHT);
      case 'note':
        return inside(a.x, a.y, NOTE_W, NOTE_H);
      case 'text': {
        const font = 18 + shape.size * 2;
        const lines = (shape.text ?? '').split('\n');
        const longest = Math.max(...lines.map((line) => line.length));
        return inside(a.x, a.y, longest * font * 0.6, lines.length * font * 1.3);
      }
      case 'rect':
      case 'ellipse':
        return inside(
          Math.min(a.x, b.x) - margin,
          Math.min(a.y, b.y) - margin,
          Math.abs(b.x - a.x) + margin * 2,
          Math.abs(b.y - a.y) + margin * 2,
        );
      default:
        return shape.points.some((start, i) => this.distance(p, start, shape.points[i + 1] ?? start) <= margin);
    }
  }

  private distance(p: Point, a: Point, b: Point): number {
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const t = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / (dx * dx + dy * dy || 1)));
    return Math.hypot(p.x - a.x - t * dx, p.y - a.y - t * dy);
  }

  private toPoint(event: MouseEvent): Point {
    const rect = this.canvasRef.nativeElement.getBoundingClientRect();
    return {
      x: ((event.clientX - rect.left) / rect.width) * this.paperWidth(),
      y: ((event.clientY - rect.top) / rect.height) * this.paperHeight(),
    };
  }

  /** Calcule la taille affichée du papier selon l’espace disponible et le zoom. */
  private layout(): void {
    const canvas = this.canvasRef.nativeElement;
    const surface = this.surfaceRef.nativeElement;
    if (!surface.clientWidth || !surface.clientHeight) return;
    const width = this.paperWidth();
    const height = this.paperHeight();
    const zoom = this.zoom();
    const fit = Math.min((surface.clientWidth - SURFACE_GAP) / width, (surface.clientHeight - SURFACE_GAP) / height);
    this.scale = Math.max(0.05, zoom === 'fit' ? fit : zoom);
    this.percent.set(Math.round(this.scale * 100));
    const cssWidth = width * this.scale;
    const cssHeight = height * this.scale;
    const paper = this.paperRef.nativeElement;
    paper.style.width = cssWidth + 'px';
    paper.style.height = cssHeight + 'px';
    // Limite la mémoire du canvas lorsque le zoom est élevé.
    const ratio = Math.min(window.devicePixelRatio || 1, 4096 / Math.max(cssWidth, cssHeight));
    canvas.width = Math.max(1, Math.round(cssWidth * ratio));
    canvas.height = Math.max(1, Math.round(cssHeight * ratio));
    this.render();
  }

  setPreset(event: Event): void {
    const preset = PRESETS.find((p) => p.id === (event.target as HTMLSelectElement).value);
    if (!preset) return;
    this.zoom.set('fit');
    this.setPaper(preset.width, preset.height);
    this.queueSave();
  }

  setSide(side: 'width' | 'height', event: Event): void {
    const input = event.target as HTMLInputElement;
    const value = Number(input.value);
    if (input.value && Number.isFinite(value)) {
      this.setPaper(side === 'width' ? value : this.paperWidth(), side === 'height' ? value : this.paperHeight());
      this.queueSave();
    }
    input.value = String(side === 'width' ? this.paperWidth() : this.paperHeight());
  }

  zoomBy(factor: number): void {
    this.commitText();
    this.zoomAt(factor);
  }

  /** Zoome en gardant fixe le point de la feuille situé sous (clientX, clientY), ou le centre de la zone. */
  private zoomAt(factor: number, clientX?: number, clientY?: number): void {
    const surface = this.surfaceRef.nativeElement;
    const box = surface.getBoundingClientRect();
    const x = clientX ?? box.left + box.width / 2;
    const y = clientY ?? box.top + box.height / 2;
    const before = this.paperRef.nativeElement.getBoundingClientRect();
    const fx = before.width ? (x - before.left) / before.width : 0.5;
    const fy = before.height ? (y - before.top) / before.height : 0.5;
    this.zoom.set(Math.min(3, Math.max(0.1, this.scale * factor)));
    this.layout();
    const after = this.paperRef.nativeElement.getBoundingClientRect();
    surface.scrollLeft += after.left + fx * after.width - x;
    surface.scrollTop += after.top + fy * after.height - y;
  }

  fitZoom(): void {
    this.zoom.set('fit');
    this.layout();
  }

  resizeStart(event: PointerEvent, edge: Edge): void {
    if (!event.isPrimary || event.button !== 0) return;
    event.preventDefault();
    this.commitText();
    (event.currentTarget as HTMLElement).setPointerCapture(event.pointerId);
    const surface = this.surfaceRef.nativeElement;
    // Papier centré : le bord ne bouge que de la moitié du changement de taille.
    this.resizing = {
      edge,
      x: event.clientX,
      y: event.clientY,
      width: this.paperWidth(),
      height: this.paperHeight(),
      scale: this.scale,
      factorX: this.paperWidth() * this.scale < surface.clientWidth - SURFACE_GAP ? 2 : 1,
      factorY: this.paperHeight() * this.scale < surface.clientHeight - SURFACE_GAP ? 2 : 1,
      wasFit: this.zoom() === 'fit',
    };
    // L’échelle reste figée pendant le glissement pour suivre le pointeur.
    this.zoom.set(this.scale);
  }

  resizeMove(event: PointerEvent): void {
    const start = this.resizing;
    if (!start) return;
    const dx = ((event.clientX - start.x) * start.factorX) / start.scale;
    const dy = ((event.clientY - start.y) * start.factorY) / start.scale;
    this.setPaper(
      start.edge === 's' ? start.width : start.width + dx,
      start.edge === 'e' ? start.height : start.height + dy,
    );
  }

  resizeEnd(): void {
    if (!this.resizing) return;
    if (this.resizing.wasFit) this.zoom.set('fit');
    this.resizing = null;
    this.layout();
    this.queueSave();
  }

  resizeKey(event: KeyboardEvent, edge: Edge): void {
    const dx = event.key === 'ArrowRight' ? 100 : event.key === 'ArrowLeft' ? -100 : 0;
    const dy = event.key === 'ArrowDown' ? 100 : event.key === 'ArrowUp' ? -100 : 0;
    if (!dx && !dy) return;
    event.preventDefault();
    this.setPaper(this.paperWidth() + (edge === 's' ? 0 : dx), this.paperHeight() + (edge === 'e' ? 0 : dy));
    this.queueSave();
  }

  private setPaper(width: number, height: number): void {
    this.paperWidth.set(this.clampSide(width));
    this.paperHeight.set(this.clampSide(height));
    this.layout();
  }

  private clampSide(value: number): number {
    return Math.min(MAX_SIDE, Math.max(MIN_SIDE, Math.round(value)));
  }

  private render(): void {
    const canvas = this.canvasRef?.nativeElement;
    const context = canvas?.getContext('2d');
    if (!canvas || !context) return;
    context.setTransform(canvas.width / this.paperWidth(), 0, 0, canvas.height / this.paperHeight(), 0, 0);
    const draft = this.current && this.tool() !== 'select' ? [this.current] : [];
    this.paint(context, [...this.shapes(), ...draft]);
    // Le cadre de sélection n’apparaît qu’à l’écran, jamais dans l’export.
    const selected = this.shapes().find((shape) => shape.id === this.selectedId());
    if (selected) this.paintSelection(context, selected);
  }

  private select(id: string | null): void {
    this.selectedId.set(id);
    this.render();
  }

  private paintSelection(context: CanvasRenderingContext2D, shape: Shape): void {
    let xs = shape.points.map((p) => p.x);
    let ys = shape.points.map((p) => p.y);
    const [a] = shape.points;
    if (shape.type === 'note') {
      xs = [a.x, a.x + NOTE_W];
      ys = [a.y, a.y + NOTE_H];
    } else if (shape.type === 'text') {
      const font = 18 + shape.size * 2;
      const lines = (shape.text ?? '').split('\n');
      context.font = '600 ' + font + 'px system-ui, sans-serif';
      xs = [a.x, a.x + Math.max(...lines.map((line) => context.measureText(line).width))];
      ys = [a.y, a.y + lines.length * font * 1.3];
    } else if (shape.type === 'image') {
      xs = [0, DEFAULT_WIDTH];
      ys = [0, DEFAULT_HEIGHT];
    }
    const pad = 12;
    const x = Math.min(...xs) - pad;
    const y = Math.min(...ys) - pad;
    context.save();
    context.strokeStyle = '#3b82f6';
    context.lineWidth = 3;
    context.setLineDash([10, 8]);
    context.strokeRect(x, y, Math.max(...xs) + pad - x, Math.max(...ys) + pad - y);
    context.restore();
  }

  private constrain(shape: Shape, point: Point): Point {
    const start = shape.points[0];
    const dx = point.x - start.x;
    const dy = point.y - start.y;
    if (shape.type === 'rect' || shape.type === 'ellipse') {
      const side = Math.max(Math.abs(dx), Math.abs(dy));
      return { x: start.x + side * (Math.sign(dx) || 1), y: start.y + side * (Math.sign(dy) || 1) };
    }
    const step = Math.PI / 4;
    const angle = Math.round(Math.atan2(dy, dx) / step) * step;
    const length = Math.hypot(dx, dy);
    return { x: start.x + length * Math.cos(angle), y: start.y + length * Math.sin(angle) };
  }

  private snapshot(shapes: Shape[], maxSide = MAX_SIDE): string {
    const ratio = Math.min(1, maxSide / Math.max(this.paperWidth(), this.paperHeight()));
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(this.paperWidth() * ratio);
    canvas.height = Math.round(this.paperHeight() * ratio);
    const context = canvas.getContext('2d');
    if (!context) throw new Error('Canvas indisponible');
    context.scale(ratio, ratio);
    this.paint(context, shapes);
    return canvas.toDataURL('image/png');
  }

  private paint(context: CanvasRenderingContext2D, shapes: Shape[]): void {
    context.fillStyle = '#fff';
    context.fillRect(0, 0, this.paperWidth(), this.paperHeight());
    this.paintBackground(context);
    for (const shape of shapes) this.paintShape(context, shape);
  }

  private paintBackground(context: CanvasRenderingContext2D): void {
    const kind = this.background();
    if (kind === 'blank') return;
    context.fillStyle = '#d5ddea';
    context.strokeStyle = '#edf1f7';
    context.lineWidth = 1;
    context.beginPath();
    for (let x = 40; x < this.paperWidth(); x += 40) {
      if (kind === 'grid') {
        context.moveTo(x, 0);
        context.lineTo(x, this.paperHeight());
      } else {
        for (let y = 40; y < this.paperHeight(); y += 40) context.fillRect(x - 1.5, y - 1.5, 3, 3);
      }
    }
    if (kind === 'grid') {
      for (let y = 40; y < this.paperHeight(); y += 40) {
        context.moveTo(0, y);
        context.lineTo(this.paperWidth(), y);
      }
      context.stroke();
    }
  }

  private paintShape(context: CanvasRenderingContext2D, shape: Shape): void {
    const [a, b = a] = shape.points;
    context.save();
    context.strokeStyle = shape.color;
    context.fillStyle = shape.color;
    context.lineWidth = shape.size;
    context.lineCap = 'round';
    context.lineJoin = 'round';
    context.beginPath();
    switch (shape.type) {
      case 'pen':
      case 'marker':
        if (shape.type === 'marker') {
          context.globalAlpha = 0.3;
          context.lineWidth = shape.size * 5;
        }
        context.moveTo(a.x, a.y);
        for (const p of shape.points) context.lineTo(p.x, p.y);
        context.stroke();
        break;
      case 'line':
      case 'arrow': {
        context.moveTo(a.x, a.y);
        context.lineTo(b.x, b.y);
        if (shape.type === 'arrow') {
          const angle = Math.atan2(b.y - a.y, b.x - a.x);
          const head = 14 + shape.size * 2;
          for (const side of [-1, 1]) {
            context.moveTo(b.x, b.y);
            context.lineTo(b.x - head * Math.cos(angle + side * 0.5), b.y - head * Math.sin(angle + side * 0.5));
          }
        }
        context.stroke();
        break;
      }
      case 'rect':
        context.strokeRect(a.x, a.y, b.x - a.x, b.y - a.y);
        break;
      case 'ellipse':
        context.ellipse((a.x + b.x) / 2, (a.y + b.y) / 2, Math.abs(b.x - a.x) / 2, Math.abs(b.y - a.y) / 2, 0, 0, Math.PI * 2);
        context.stroke();
        break;
      case 'text': {
        const font = 18 + shape.size * 2;
        context.font = '600 ' + font + 'px system-ui, sans-serif';
        context.textBaseline = 'top';
        (shape.text ?? '').split('\n').forEach((line, i) => context.fillText(line, a.x, a.y + i * font * 1.3));
        break;
      }
      case 'note':
        context.shadowColor = 'rgba(11, 20, 38, .18)';
        context.shadowBlur = 16;
        context.shadowOffsetY = 6;
        context.fillStyle = '#fef3c7';
        context.fillRect(a.x, a.y, NOTE_W, NOTE_H);
        context.shadowColor = 'transparent';
        context.fillStyle = shape.color;
        context.fillRect(a.x, a.y, NOTE_W, 8);
        context.fillStyle = '#111e36';
        context.font = '600 22px system-ui, sans-serif';
        context.textBaseline = 'top';
        this.wrap(context, shape.text ?? '', NOTE_W - 32)
          .slice(0, 5)
          .forEach((line, i) => context.fillText(line, a.x + 16, a.y + 26 + i * 29));
        break;
      case 'image': {
        const image = this.image(shape.src ?? '');
        if (image.complete && image.naturalWidth) {
          const scale = Math.min(DEFAULT_WIDTH / image.naturalWidth, DEFAULT_HEIGHT / image.naturalHeight);
          context.drawImage(image, a.x, a.y, image.naturalWidth * scale, image.naturalHeight * scale);
        }
        break;
      }
    }
    context.restore();
  }

  private wrap(context: CanvasRenderingContext2D, text: string, width: number): string[] {
    const lines: string[] = [];
    for (const paragraph of text.split('\n')) {
      let line = '';
      for (const char of paragraph) {
        if (context.measureText(line + char).width > width && line) {
          const space = line.lastIndexOf(' ');
          lines.push(space > 0 ? line.slice(0, space) : line);
          line = space > 0 ? line.slice(space + 1) : '';
        }
        line += char;
      }
      lines.push(line);
    }
    return lines;
  }

  private image(src: string): HTMLImageElement {
    let image = this.images.get(src);
    if (!image) {
      image = new Image();
      image.onload = () => this.render();
      image.onerror = () => this.status.set('L’ancienne sauvegarde n’a pas pu être restaurée.');
      image.src = src;
      this.images.set(src, image);
    }
    return image;
  }

  private load(): void {
    const raw = readStorage(this.storageKey);
    if (raw) {
      try {
        const board = JSON.parse(raw) as Board;
        const valid =
          Array.isArray(board.pages) &&
          board.pages.length > 0 &&
          board.pages.every((page) => Array.isArray(page) && page.every((shape) => shape.points?.length > 0));
        if (valid) {
          this.pages.set(board.pages);
          this.background.set(board.background ?? 'dots');
          this.paperWidth.set(this.clampSide(Number(board.width) || DEFAULT_WIDTH));
          this.paperHeight.set(this.clampSide(Number(board.height) || DEFAULT_HEIGHT));
          this.status.set('Dernière version restaurée.');
          return;
        }
      } catch {
        this.status.set('Sauvegarde illisible : nouveau tableau.');
      }
    }
    // Reprise des tableaux enregistrés en PNG par l’ancienne version.
    const legacy = this.service.loadWhiteboard(this.meetingId);
    if (legacy) {
      this.pages.set([[{ id: this.newId(), type: 'image', color: '#000', size: 1, points: [{ x: 0, y: 0 }], src: legacy }]]);
      this.status.set('Ancien tableau restauré.');
    }
  }

  private publish(): void {
    try { this.shared.emit(this.snapshot(this.shapes(), 1600)); } catch { /* canvas indisponible */ }
  }

  private queueSave(): void {
    if (this.saveTimer) clearTimeout(this.saveTimer);
    this.saveTimer = setTimeout(() => this.save(), 400);
  }

  private save(): void {
    if (this.saveTimer) clearTimeout(this.saveTimer);
    this.saveTimer = null;
    const board: Board = {
      pages: this.pages(),
      background: this.background(),
      width: this.paperWidth(),
      height: this.paperHeight(),
    };
    let saved = writeStorage(this.storageKey, JSON.stringify(board));
    try {
      // Aperçu PNG conservé via le service existant.
      const filled = this.shapes().length ? this.shapes() : this.pages().find((page) => page.length);
      const synced = filled
        ? this.service.saveWhiteboard(this.meetingId, this.snapshot(filled, DEFAULT_WIDTH))
        : this.service.clearWhiteboard(this.meetingId);
      saved = saved && synced;
    } catch {
      saved = false;
    }
    this.status.set(saved ? 'Sauvegardé sur cet appareil.' : 'Sauvegarde incomplète : exportez en PNG par sécurité.');
    this.attachToMeeting();
    this.publish();
  }

  private newId(): string {
    return Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
  }
}