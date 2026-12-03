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
import { MeetingsService } from '../../core/services/meetings.service';
import {
  downloadFile,
  IconName,
  isTypingTarget,
  MEETING_THEME,
  MeetIconComponent,
  readStorage,
  safeFileName,
  writeStorage,
} from './meetings-shared';

type Tool = 'select' | 'pen' | 'marker' | 'eraser' | 'line' | 'arrow' | 'rect' | 'ellipse' | 'text' | 'note';
type ShapeType = Exclude<Tool, 'select' | 'eraser'> | 'image';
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
}

interface TextDraft {
  type: 'text' | 'note';
  point: Point;
  value: string;
}

/* Surface virtuelle fixe : le dessin reste intact quand la fenêtre change de taille. */
const WIDTH = 1600;
const HEIGHT = 1000;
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
          <button type="button" class="btn btn-danger-soft" (click)="clearPage()" [disabled]="!shapes().length">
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

      <div class="toolbar" role="toolbar" aria-label="Outils de dessin">
        <div class="group">
          @for (item of tools; track item.id) {
            <button type="button" class="icon-btn" [class.active]="tool() === item.id" [attr.aria-pressed]="tool() === item.id"
              [title]="item.label + ' (' + item.key + ')'" [attr.aria-label]="item.label" (click)="chooseTool(item.id)">
              <app-meet-icon [name]="item.icon" />
            </button>
          }
        </div>
        <div class="group">
          @for (swatch of colors; track swatch.value) {
            <button type="button" class="swatch" [style.background]="swatch.value" [class.active]="color() === swatch.value"
              [attr.aria-label]="swatch.label" [attr.aria-pressed]="color() === swatch.value" (click)="color.set(swatch.value)"></button>
          }
          <input type="color" class="color-input" [value]="color()" (input)="color.set(inputValue($event))" aria-label="Couleur personnalisée" />
        </div>
        <label class="group size">
          <span>Épaisseur</span>
          <input type="range" min="2" max="18" [value]="size()" (input)="size.set(+inputValue($event))" />
          <output>{{ size() }}</output>
        </label>
        <label class="group">
          <span>Fond</span>
          <select [value]="background()" (change)="setBackground($event)">
            <option value="dots">Points</option>
            <option value="grid">Quadrillage</option>
            <option value="blank">Uni</option>
          </select>
        </label>
      </div>

      <div class="surface">
        <div class="paper">
          <canvas #canvas [class]="'tool-' + tool()" aria-label="Zone de dessin du tableau blanc"
            (pointerdown)="pointerDown($event)" (pointermove)="pointerMove($event)"
            (pointerup)="pointerUp()" (pointercancel)="pointerUp()"></canvas>
          @if (textDraft(); as draft) {
            <div class="text-editor" [style.left.%]="editorLeft(draft)" [style.top.%]="editorTop(draft)">
              <textarea #editor rows="3" [value]="draft.value" (input)="updateDraft($event)" (keydown)="editorKey($event)"
                [placeholder]="draft.type === 'note' ? 'Votre note…' : 'Votre texte…'" aria-label="Texte à ajouter"></textarea>
              <div>
                <button type="button" class="btn btn-outline" (click)="textDraft.set(null)">Annuler</button>
                <button type="button" class="btn btn-primary" (click)="commitText()">Ajouter</button>
              </div>
            </div>
          }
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
      </footer>
    </div>
  `,
  styles: [
    MEETING_THEME,
    `
      :host { height: 100%; min-height: 0; }
      .board { display: flex; height: 100%; flex-direction: column; overflow: hidden; border: 1px solid var(--border); border-radius: 14px; background: var(--surface); }
      .board-header { flex: 0 0 auto; display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 10px; padding: 12px 14px; background: linear-gradient(135deg, var(--navy-deep), var(--navy) 55%, var(--navy-hover)); color: #fff; }
      .board-header .kicker { color: rgb(255 255 255 / 65%); }
      h2 { margin: 2px 0 0; font-size: .95rem; }
      .header-actions { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; }
      .board-header .icon-btn { background: rgb(255 255 255 / 10%); color: #fff; }
      .board-header .btn-primary { background: #fff; color: var(--navy); }
      .icon-btn { display: grid; width: 34px; height: 34px; place-items: center; padding: 0; border: 0; border-radius: 8px; background: var(--navy-soft); color: var(--navy); cursor: pointer; }
      .icon-btn:hover:not(:disabled) { background: var(--navy-tint); }
      .board-header .icon-btn:hover:not(:disabled) { background: rgb(255 255 255 / 20%); }
      .icon-btn.active { background: var(--navy); color: #fff; }
      .icon-btn:disabled { opacity: .35; cursor: default; }
      .toolbar { flex: 0 0 auto; display: flex; flex-wrap: wrap; align-items: center; gap: 10px 18px; padding: 10px 14px; border-bottom: 1px solid var(--border); }
      .group { display: flex; flex-wrap: wrap; align-items: center; gap: 5px; color: var(--ink-secondary); font-size: .7rem; font-weight: 650; }
      .swatch { width: 24px; height: 24px; border: 2px solid #fff; border-radius: 50%; box-shadow: 0 0 0 1px var(--border); cursor: pointer; }
      .swatch.active { box-shadow: 0 0 0 2.5px var(--accent); }
      .color-input { width: 30px; height: 28px; padding: 0; border: 0; background: none; cursor: pointer; }
      .size input { width: 100px; accent-color: var(--navy); }
      select { padding: 5px 8px; border: 1px solid var(--border); border-radius: 8px; background: var(--canvas); color: var(--navy); font: inherit; }
      .surface { display: grid; min-height: 160px; flex: 1; place-items: center; margin: 10px; container-type: size; }
      .board { background: var(--canvas) !important; overflow-y: auto; }
      .toolbar, .board-footer { background: var(--surface); }
      .paper { position: relative; width: min(100cqw, 160cqh); aspect-ratio: 16 / 10; }
      canvas { display: block; width: 100%; height: 100%; border: 1px solid var(--border); border-radius: 10px; background: #fff; box-shadow: 0 8px 24px rgb(17 30 54 / 8%); touch-action: none; cursor: crosshair; }
      canvas.tool-select { cursor: move; }
      canvas.tool-eraser { cursor: cell; }
      canvas.tool-text, canvas.tool-note { cursor: text; }
      .text-editor { position: absolute; z-index: 2; width: min(240px, 70%); padding: 8px; border: 1px solid var(--border); border-radius: 10px; background: #fff; box-shadow: 0 14px 34px rgb(11 20 38 / 22%); }
      .text-editor textarea { width: 100%; resize: vertical; padding: 7px; border: 1px solid var(--border); border-radius: 7px; font: inherit; font-size: .78rem; }
      .text-editor div { display: flex; justify-content: flex-end; gap: 6px; margin-top: 6px; }
      .board-footer { flex: 0 0 auto; display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 8px; padding: 9px 14px; border-top: 1px solid var(--border); }
      .pages { display: flex; flex-wrap: wrap; align-items: center; gap: 5px; }
      .page-btn { min-width: 30px; height: 30px; border: 1px solid var(--border); border-radius: 8px; background: #fff; color: var(--navy); font: inherit; font-size: .72rem; font-weight: 700; cursor: pointer; }
      .page-btn.active { border-color: var(--navy); background: var(--navy); color: #fff; }
      .link-btn { border: 0; background: none; color: var(--danger); font: inherit; font-size: .68rem; cursor: pointer; }
      .board-footer p { margin: 0; color: var(--muted); font-size: .68rem; }
    `,
  ],
})
export class WhiteboardComponent implements OnInit, AfterViewInit, OnDestroy {
  @Input({ required: true }) meetingId!: string;
  @Input() meetingTitle = 'reunion';
  @Output() closed = new EventEmitter<void>();

  @ViewChild('canvas', { static: true }) private canvasRef!: ElementRef<HTMLCanvasElement>;
  @ViewChild('editor') set editorRef(ref: ElementRef<HTMLTextAreaElement> | undefined) {
    if (ref) setTimeout(() => ref.nativeElement.focus());
  }

  private readonly service = inject(MeetingsService);

  readonly tools: { id: Tool; label: string; icon: IconName; key: string }[] = [
    { id: 'select', label: 'Déplacer', icon: 'select', key: '1' },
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
  readonly status = signal('Sauvegarde automatique sur cet appareil.');

  private current: Shape | null = null;
  private dragFrom: Point | null = null;
  private gestureStart: Shape[][] | null = null;
  private pointerActive = false;
  private saveTimer: ReturnType<typeof setTimeout> | null = null;
  private resizeObserver?: ResizeObserver;
  private readonly images = new Map<string, HTMLImageElement>();

  private get storageKey(): string {
    return 'athir.whiteboard.v2.' + this.meetingId;
  }

  ngOnInit(): void {
    this.load();
  }

  ngAfterViewInit(): void {
    this.resizeObserver = new ResizeObserver(() => this.resize());
    this.resizeObserver.observe(this.canvasRef.nativeElement);
    this.resize();
  }

  ngOnDestroy(): void {
    this.resizeObserver?.disconnect();
    this.commitText();
    if (this.saveTimer) this.save();
  }

  @HostListener('window:beforeunload')
  flush(): void {
    if (this.saveTimer) this.save();
  }

  @HostListener('document:keydown', ['$event'])
  onKey(event: KeyboardEvent): void {
    if (isTypingTarget(event.target)) return;
    const key = event.key.toLowerCase();
    if (event.ctrlKey || event.metaKey) {
      if (key === 'z') {
        event.preventDefault();
        event.shiftKey ? this.redo() : this.undo();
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
  }

  setBackground(event: Event): void {
    this.background.set((event.target as HTMLSelectElement).value as Background);
    this.render();
    this.queueSave();
  }

  pointerDown(event: PointerEvent): void {
    if (!event.isPrimary || event.button !== 0) return;
    event.preventDefault();
    if (this.textDraft()) {
      this.commitText();
      return;
    }
    const point = this.toPoint(event);
    const tool = this.tool();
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
      this.current.points[1] = point;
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
    if (!text) return;
    this.change([
      ...this.shapes(),
      { id: this.newId(), type: draft.type, color: this.color(), size: this.size(), points: [draft.point], text },
    ]);
  }

  editorLeft(draft: TextDraft): number {
    return Math.min((draft.point.x / WIDTH) * 100, 68);
  }

  editorTop(draft: TextDraft): number {
    return Math.min((draft.point.y / HEIGHT) * 100, 62);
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

  clearPage(): void {
    this.textDraft.set(null);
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
    this.textDraft.set(null);
    this.remember(this.pages());
    this.pages.update((pages) => pages.filter((_, i) => i !== this.pageIndex()));
    this.goToPage(Math.min(this.pageIndex(), this.pages().length - 1));
    this.queueSave();
  }

  goToPage(index: number): void {
    this.commitText();
    this.pageIndex.set(index);
    this.render();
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
        return this.tool() === 'select' && inside(a.x, a.y, WIDTH, HEIGHT);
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

  private toPoint(event: PointerEvent): Point {
    const rect = this.canvasRef.nativeElement.getBoundingClientRect();
    return {
      x: ((event.clientX - rect.left) / rect.width) * WIDTH,
      y: ((event.clientY - rect.top) / rect.height) * HEIGHT,
    };
  }

  private resize(): void {
    const canvas = this.canvasRef.nativeElement;
    const rect = canvas.getBoundingClientRect();
    if (!rect.width) return;
    const ratio = window.devicePixelRatio || 1;
    canvas.width = Math.round(rect.width * ratio);
    canvas.height = Math.round(rect.height * ratio);
    this.render();
  }

  private render(): void {
    const canvas = this.canvasRef?.nativeElement;
    const context = canvas?.getContext('2d');
    if (!canvas || !context) return;
    context.setTransform(canvas.width / WIDTH, 0, 0, canvas.height / HEIGHT, 0, 0);
    const draft = this.current && this.tool() !== 'select' ? [this.current] : [];
    this.paint(context, [...this.shapes(), ...draft]);
  }

  private snapshot(shapes: Shape[]): string {
    const canvas = document.createElement('canvas');
    canvas.width = WIDTH;
    canvas.height = HEIGHT;
    const context = canvas.getContext('2d');
    if (!context) throw new Error('Canvas indisponible');
    this.paint(context, shapes);
    return canvas.toDataURL('image/png');
  }

  private paint(context: CanvasRenderingContext2D, shapes: Shape[]): void {
    context.fillStyle = '#fff';
    context.fillRect(0, 0, WIDTH, HEIGHT);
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
    for (let x = 40; x < WIDTH; x += 40) {
      if (kind === 'grid') {
        context.moveTo(x, 0);
        context.lineTo(x, HEIGHT);
      } else {
        for (let y = 40; y < HEIGHT; y += 40) context.fillRect(x - 1.5, y - 1.5, 3, 3);
      }
    }
    if (kind === 'grid') {
      for (let y = 40; y < HEIGHT; y += 40) {
        context.moveTo(0, y);
        context.lineTo(WIDTH, y);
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
          const scale = Math.min(WIDTH / image.naturalWidth, HEIGHT / image.naturalHeight);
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

  private queueSave(): void {
    if (this.saveTimer) clearTimeout(this.saveTimer);
    this.saveTimer = setTimeout(() => this.save(), 400);
  }

  private save(): void {
    if (this.saveTimer) clearTimeout(this.saveTimer);
    this.saveTimer = null;
    const board: Board = { pages: this.pages(), background: this.background() };
    let saved = writeStorage(this.storageKey, JSON.stringify(board));
    try {
      // Aperçu PNG conservé via le service existant.
      const filled = this.shapes().length ? this.shapes() : this.pages().find((page) => page.length);
      const synced = filled
        ? this.service.saveWhiteboard(this.meetingId, this.snapshot(filled))
        : this.service.clearWhiteboard(this.meetingId);
      saved = saved && synced;
    } catch {
      saved = false;
    }
    this.status.set(saved ? 'Sauvegardé sur cet appareil.' : 'Sauvegarde incomplète : exportez en PNG par sécurité.');
  }

  private newId(): string {
    return Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
  }
}