<script setup lang="ts">
// （2026-12-26 18:52）小黑板重做：从底部弹出的抽屉（占 90% 高度），仿希沃白板「授课模式」UI。
// 工具：选择 / 笔 / 橡皮 / 形状 / 撤销 / 恢复 / 加页 / 清屏；支持多页、色板、形状面板、选中拖动与删除。
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from "vue";
import {
  Check,
  ChevronLeft,
  ChevronRight,
  Delete,
  Eraser,
  FilePlus2,
  MousePointer2,
  Pencil,
  Redo2,
  Shapes,
  Timer as TimerIcon,
  Trash2,
  Undo2,
  X,
} from "lucide-vue-next";

const props = defineProps<{ open: boolean; t: (k: string, p?: Record<string, unknown>) => string }>();
const emit = defineEmits<{ (e: "update:open", v: boolean): void; (e: "open-timer"): void }>();

type Pt = { x: number; y: number };
type StrokeEl = { id: number; kind: "stroke"; color: string; w: number; pts: Pt[] };
type ShapeEl = { id: number; kind: "shape"; shape: string; color: string; w: number; a: Pt; b: Pt };
type El = StrokeEl | ShapeEl;
type Page = { els: El[] };
type Tool = "select" | "pen" | "eraser" | "shape";

const COLORS = [
  "#ff1d1d", "#1a1a1a", "#ff8a00", "#ffc400",
  "#2b22c7", "#2f6bff", "#2f7a1e", "#6fe36f",
  "#ff2bd6", "#4aa6b8", "#8a7a67", "#ffffff",
];
const WIDTHS = [2.5, 4.5, 8];
const SHAPES = [
  "line", "dash", "arrow", "darrow", "rect",
  "roundRect", "ellipse", "triangle", "rtriangle", "parallelogram",
  "diamond", "trapezoid", "pentagon", "star", "heart",
  "lightning", "moon", "sun", "cloud", "message",
];
const SEG_SHAPES = new Set(["line", "dash", "arrow", "darrow"]);

const pages = ref<Page[]>([{ els: [] }]);
const cur = ref(0);
const undoStack = ref<string[]>([]);
const redoStack = ref<string[]>([]);
const tool = ref<Tool>("pen");
const color = ref("#1a1a1a");
const penW = ref(4.5);
const shapeId = ref("line");
const selId = ref<number | null>(null);
let nextId = 1;

const stageEl = ref<HTMLDivElement | null>(null);
const canvasEl = ref<HTMLCanvasElement | null>(null);
const shapePopEl = ref<HTMLDivElement | null>(null);
let W = 0;
let H = 0;

const curPage = computed<Page>(() => pages.value[Math.min(cur.value, pages.value.length - 1)] ?? { els: [] });
const isEmpty = computed(() => curPage.value.els.length === 0);
const canUndo = computed(() => undoStack.value.length > 0);
const canRedo = computed(() => redoStack.value.length > 0);
const selEl = computed<El | null>(() => {
  if (selId.value == null) return null;
  return curPage.value.els.find((e) => e.id === selId.value) ?? null;
});

/* ---------------- 历史（撤销 / 恢复） ---------------- */
function snap(): string {
  return JSON.stringify({ pages: pages.value, cur: cur.value });
}
function pushHistory(): void {
  undoStack.value.push(snap());
  if (undoStack.value.length > 80) undoStack.value.shift();
  redoStack.value = [];
}
function applySnap(s: string): void {
  const d = JSON.parse(s) as { pages: Page[]; cur: number };
  pages.value = d.pages;
  cur.value = Math.max(0, Math.min(d.cur ?? 0, pages.value.length - 1));
  selId.value = null;
  redraw();
}
function undo(): void {
  if (!undoStack.value.length) return;
  redoStack.value.push(snap());
  applySnap(undoStack.value.pop() as string);
}
function redo(): void {
  if (!redoStack.value.length) return;
  undoStack.value.push(snap());
  applySnap(redoStack.value.pop() as string);
}

/* ---------------- 页 ---------------- */
function addPage(): void {
  pushHistory();
  pages.value.push({ els: [] });
  cur.value = pages.value.length - 1;
  selId.value = null;
  redraw();
}
function goPage(i: number): void {
  if (i < 0 || i >= pages.value.length || i === cur.value) return;
  cur.value = i;
  selId.value = null;
  redraw();
}
function clearPage(): void {
  if (!curPage.value.els.length) return;
  pushHistory();
  curPage.value.els = [];
  selId.value = null;
  redraw();
}
function deleteSelected(): void {
  const id = selId.value;
  if (id == null) return;
  const els = curPage.value.els;
  const i = els.findIndex((e) => e.id === id);
  if (i < 0) {
    selId.value = null;
    return;
  }
  pushHistory();
  els.splice(i, 1);
  selId.value = null;
  redraw();
}
function setTool(t: Tool): void {
  tool.value = t;
  selId.value = null;
  redraw();
}
function close(): void {
  emit("update:open", false);
}

/* ---------------- 几何 & 命中 ---------------- */
function distToSeg(px: number, py: number, ax: number, ay: number, bx: number, by: number): number {
  const dx = bx - ax;
  const dy = by - ay;
  const len2 = dx * dx + dy * dy;
  let t = len2 ? ((px - ax) * dx + (py - ay) * dy) / len2 : 0;
  t = Math.max(0, Math.min(1, t));
  return Math.hypot(px - (ax + t * dx), py - (ay + t * dy));
}

function elBox(el: El): { x: number; y: number; w: number; h: number } {
  if (el.kind === "stroke") {
    let x1 = Infinity;
    let y1 = Infinity;
    let x2 = -Infinity;
    let y2 = -Infinity;
    for (const p of el.pts) {
      x1 = Math.min(x1, p.x * W);
      y1 = Math.min(y1, p.y * H);
      x2 = Math.max(x2, p.x * W);
      y2 = Math.max(y2, p.y * H);
    }
    return { x: x1, y: y1, w: Math.max(1, x2 - x1), h: Math.max(1, y2 - y1) };
  }
  const ax = el.a.x * W;
  const ay = el.a.y * H;
  const bx = el.b.x * W;
  const by = el.b.y * H;
  return { x: Math.min(ax, bx), y: Math.min(ay, by), w: Math.max(1, Math.abs(bx - ax)), h: Math.max(1, Math.abs(by - ay)) };
}

function hitEl(el: El, px: number, py: number, pad: number): boolean {
  if (el.kind === "stroke") {
    const pts = el.pts;
    const tol = Math.max(el.w / 2 + pad, 6);
    if (pts.length === 1) return Math.hypot(px - pts[0].x * W, py - pts[0].y * H) <= tol + 2;
    for (let i = 0; i < pts.length - 1; i++) {
      if (distToSeg(px, py, pts[i].x * W, pts[i].y * H, pts[i + 1].x * W, pts[i + 1].y * H) <= tol) return true;
    }
    return false;
  }
  const ax = el.a.x * W;
  const ay = el.a.y * H;
  const bx = el.b.x * W;
  const by = el.b.y * H;
  if (SEG_SHAPES.has(el.shape)) return distToSeg(px, py, ax, ay, bx, by) <= Math.max(el.w / 2 + pad, 8);
  const bb = elBox(el);
  return px >= bb.x - pad && px <= bb.x + bb.w + pad && py >= bb.y - pad && py <= bb.y + bb.h + pad;
}

function hitAt(pt: Pt): El | null {
  const px = pt.x * W;
  const py = pt.y * H;
  const els = curPage.value.els;
  for (let i = els.length - 1; i >= 0; i--) {
    if (hitEl(els[i], px, py, 6)) return els[i];
  }
  return null;
}

function translateEl(el: El, dx: number, dy: number): void {
  if (el.kind === "stroke") {
    for (const p of el.pts) {
      p.x += dx;
      p.y += dy;
    }
  } else {
    el.a.x += dx;
    el.a.y += dy;
    el.b.x += dx;
    el.b.y += dy;
  }
}

/* ---------------- 绘制 ---------------- */
function rrectPath(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number): void {
  const rr = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rr, y);
  ctx.arcTo(x + w, y, x + w, y + h, rr);
  ctx.arcTo(x + w, y + h, x, y + h, rr);
  ctx.arcTo(x, y + h, x, y, rr);
  ctx.arcTo(x, y, x + w, y, rr);
  ctx.closePath();
}

function drawSegShape(ctx: CanvasRenderingContext2D, s: string, ax: number, ay: number, bx: number, by: number, lw: number): void {
  ctx.save();
  ctx.lineWidth = lw;
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  if (s === "dash") ctx.setLineDash([Math.max(7, lw * 2.4), Math.max(5, lw * 1.8)]);
  ctx.beginPath();
  ctx.moveTo(ax, ay);
  ctx.lineTo(bx, by);
  ctx.stroke();
  const ang = Math.atan2(by - ay, bx - ax);
  const L = Math.max(11, lw * 3.6);
  const spread = 0.48;
  if (s === "arrow" || s === "darrow") {
    ctx.setLineDash([]);
    ctx.beginPath();
    ctx.moveTo(bx + L * Math.cos(ang + Math.PI - spread), by + L * Math.sin(ang + Math.PI - spread));
    ctx.lineTo(bx, by);
    ctx.lineTo(bx + L * Math.cos(ang + Math.PI + spread), by + L * Math.sin(ang + Math.PI + spread));
    ctx.stroke();
  }
  if (s === "darrow") {
    ctx.beginPath();
    ctx.moveTo(ax + L * Math.cos(ang - spread), ay + L * Math.sin(ang - spread));
    ctx.lineTo(ax, ay);
    ctx.lineTo(ax + L * Math.cos(ang + spread), ay + L * Math.sin(ang + spread));
    ctx.stroke();
  }
  ctx.restore();
}

/** 在矩形框 (x0,y0,w,h) 里画形状（单位坐标 0..1 映射到框内） */
function shapePath(ctx: CanvasRenderingContext2D, shape: string, x0: number, y0: number, w: number, h: number): void {
  const X = (u: number): number => x0 + u * w;
  const Y = (v: number): number => y0 + v * h;
  const poly = (arr: number[][]): void => {
    ctx.beginPath();
    arr.forEach(([u, v], i) => (i ? ctx.lineTo(X(u), Y(v)) : ctx.moveTo(X(u), Y(v))));
    ctx.closePath();
    ctx.stroke();
  };
  if (shape === "rect") {
    ctx.beginPath();
    ctx.rect(x0, y0, w, h);
    ctx.stroke();
    return;
  }
  if (shape === "roundRect") {
    rrectPath(ctx, x0, y0, w, h, Math.min(w, h) * 0.18);
    ctx.stroke();
    return;
  }
  if (shape === "ellipse") {
    ctx.beginPath();
    ctx.ellipse(x0 + w / 2, y0 + h / 2, w / 2, h / 2, 0, 0, Math.PI * 2);
    ctx.stroke();
    return;
  }
  if (shape === "pie") {
    ctx.beginPath();
    ctx.ellipse(x0 + w / 2, y0 + h / 2, w / 2, h / 2, 0, Math.PI * 0.38, Math.PI * 1.88);
    ctx.lineTo(x0 + w / 2, y0 + h / 2);
    ctx.closePath();
    ctx.stroke();
    return;
  }
  if (shape === "triangle") return poly([[0.5, 0], [1, 1], [0, 1]]);
  if (shape === "rtriangle") return poly([[0, 0], [0, 1], [1, 1]]);
  if (shape === "parallelogram") return poly([[0.24, 0], [1, 0], [0.76, 1], [0, 1]]);
  if (shape === "diamond") return poly([[0.5, 0], [1, 0.5], [0.5, 1], [0, 0.5]]);
  if (shape === "trapezoid") return poly([[0.2, 0], [0.8, 0], [1, 1], [0, 1]]);
  if (shape === "pentagon") {
    const pts: number[][] = [];
    for (let i = 0; i < 5; i++) {
      const a = -Math.PI / 2 + (i * Math.PI * 2) / 5;
      pts.push([0.5 + 0.5 * Math.cos(a), 0.5 + 0.5 * Math.sin(a)]);
    }
    return poly(pts);
  }
  if (shape === "star") {
    const pts: number[][] = [];
    for (let i = 0; i < 10; i++) {
      const a = -Math.PI / 2 + (i * Math.PI) / 5;
      const r = i % 2 === 0 ? 0.5 : 0.21;
      pts.push([0.5 + r * Math.cos(a), 0.5 + r * Math.sin(a)]);
    }
    return poly(pts);
  }
  if (shape === "heart") {
    ctx.beginPath();
    ctx.moveTo(X(0.5), Y(0.95));
    ctx.bezierCurveTo(X(0.05), Y(0.62), X(0.02), Y(0.28), X(0.25), Y(0.2));
    ctx.bezierCurveTo(X(0.4), Y(0.14), X(0.5), Y(0.24), X(0.5), Y(0.36));
    ctx.bezierCurveTo(X(0.5), Y(0.24), X(0.6), Y(0.14), X(0.75), Y(0.2));
    ctx.bezierCurveTo(X(0.98), Y(0.28), X(0.95), Y(0.62), X(0.5), Y(0.95));
    ctx.closePath();
    ctx.stroke();
    return;
  }
  if (shape === "lightning") return poly([[0.62, 0], [0.18, 0.56], [0.46, 0.56], [0.36, 1], [0.82, 0.44], [0.52, 0.44]]);
  if (shape === "moon") {
    const cx = x0 + w / 2;
    const cy = y0 + h / 2;
    const rx = w / 2;
    const ry = h / 2;
    ctx.beginPath();
    ctx.ellipse(cx, cy, rx, ry, 0, Math.PI * 0.32, Math.PI * 1.68, false);
    ctx.ellipse(cx + rx * 0.42, cy, rx * 0.78, ry * 0.92, 0, Math.PI * 1.52, Math.PI * 0.48, true);
    ctx.closePath();
    ctx.stroke();
    return;
  }
  if (shape === "sun") {
    const cx = x0 + w / 2;
    const cy = y0 + h / 2;
    ctx.beginPath();
    ctx.ellipse(cx, cy, w * 0.22, h * 0.22, 0, 0, Math.PI * 2);
    ctx.stroke();
    for (let i = 0; i < 8; i++) {
      const a = (i * Math.PI) / 4;
      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(a) * w * 0.32, cy + Math.sin(a) * h * 0.32);
      ctx.lineTo(cx + Math.cos(a) * w * 0.5, cy + Math.sin(a) * h * 0.5);
      ctx.stroke();
    }
    return;
  }
  if (shape === "cloud") {
    ctx.beginPath();
    ctx.moveTo(X(0.22), Y(0.8));
    ctx.bezierCurveTo(X(0.02), Y(0.8), X(0.02), Y(0.52), X(0.22), Y(0.52));
    ctx.bezierCurveTo(X(0.24), Y(0.2), X(0.62), Y(0.2), X(0.64), Y(0.5));
    ctx.bezierCurveTo(X(0.9), Y(0.46), X(0.98), Y(0.8), X(0.78), Y(0.8));
    ctx.closePath();
    ctx.stroke();
    return;
  }
  if (shape === "message") {
    rrectPath(ctx, x0, y0, w, h * 0.76, Math.min(w, h) * 0.14);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(X(0.26), Y(0.76));
    ctx.lineTo(X(0.2), Y(1));
    ctx.lineTo(X(0.44), Y(0.76));
    ctx.stroke();
  }
}

function drawStrokeEl(ctx: CanvasRenderingContext2D, el: StrokeEl): void {
  const pts = el.pts;
  if (!pts.length) return;
  ctx.save();
  ctx.strokeStyle = el.color;
  ctx.fillStyle = el.color;
  ctx.lineWidth = el.w;
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  if (pts.length === 1) {
    ctx.beginPath();
    ctx.arc(pts[0].x * W, pts[0].y * H, Math.max(1, el.w / 2), 0, Math.PI * 2);
    ctx.fill();
  } else {
    ctx.beginPath();
    ctx.moveTo(pts[0].x * W, pts[0].y * H);
    for (let i = 1; i < pts.length - 1; i++) {
      const mx = ((pts[i].x + pts[i + 1].x) / 2) * W;
      const my = ((pts[i].y + pts[i + 1].y) / 2) * H;
      ctx.quadraticCurveTo(pts[i].x * W, pts[i].y * H, mx, my);
    }
    const last = pts[pts.length - 1];
    ctx.lineTo(last.x * W, last.y * H);
    ctx.stroke();
  }
  ctx.restore();
}

function drawShapeEl(ctx: CanvasRenderingContext2D, el: ShapeEl): void {
  const ax = el.a.x * W;
  const ay = el.a.y * H;
  const bx = el.b.x * W;
  const by = el.b.y * H;
  if (SEG_SHAPES.has(el.shape)) {
    ctx.save();
    ctx.strokeStyle = el.color;
    ctx.fillStyle = el.color;
    drawSegShape(ctx, el.shape, ax, ay, bx, by, el.w);
    ctx.restore();
    return;
  }
  ctx.save();
  ctx.strokeStyle = el.color;
  ctx.fillStyle = el.color;
  ctx.lineWidth = el.w;
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  const x0 = Math.min(ax, bx);
  const y0 = Math.min(ay, by);
  const w = Math.max(2, Math.abs(bx - ax));
  const h = Math.max(2, Math.abs(by - ay));
  shapePath(ctx, el.shape, x0, y0, w, h);
  ctx.restore();
}

function redraw(): void {
  const cv = canvasEl.value;
  if (!cv || W < 2 || H < 2) return;
  const ctx = cv.getContext("2d");
  if (!ctx) return;
  const d = Math.min(2.5, window.devicePixelRatio || 1);
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, cv.width, cv.height);
  ctx.setTransform(d, 0, 0, d, 0, 0);
  for (const el of curPage.value.els) {
    if (el.kind === "stroke") drawStrokeEl(ctx, el);
    else drawShapeEl(ctx, el);
  }
  if (selId.value != null && tool.value === "select") {
    const el = selEl.value;
    if (el) {
      const bb = elBox(el);
      ctx.save();
      ctx.strokeStyle = "#2f7bff";
      ctx.lineWidth = 1.5;
      ctx.setLineDash([5, 4]);
      ctx.strokeRect(bb.x - 6, bb.y - 6, bb.w + 12, bb.h + 12);
      ctx.restore();
    }
  }
}

function resize(): void {
  const st = stageEl.value;
  const cv = canvasEl.value;
  if (!st || !cv) return;
  const r = st.getBoundingClientRect();
  if (r.width < 10 || r.height < 10) return;
  W = r.width;
  H = r.height;
  const d = Math.min(2.5, window.devicePixelRatio || 1);
  const bw = Math.max(1, Math.round(W * d));
  const bh = Math.max(1, Math.round(H * d));
  if (cv.width !== bw || cv.height !== bh) {
    cv.width = bw;
    cv.height = bh;
  }
  redraw();
}

/* ---------------- 形状面板的小图标（用同一套 shapePath 画） ---------------- */
function paintGlyphs(): void {
  const root = shapePopEl.value;
  if (!root) return;
  root.querySelectorAll<HTMLCanvasElement>("canvas[data-shape]").forEach((cv) => {
    const ctx = cv.getContext("2d");
    if (!ctx) return;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, cv.width, cv.height);
    const s = cv.dataset.shape as string;
    const on = shapeId.value === s;
    ctx.strokeStyle = on ? "#e8590c" : "#4b5563";
    ctx.fillStyle = ctx.strokeStyle;
    ctx.lineWidth = 2.6;
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    if (SEG_SHAPES.has(s)) drawSegShape(ctx, s, 8, 42, 46, 16, 2.6);
    else shapePath(ctx, s, 9, 9, 38, 38);
  });
}
function pickShape(s: string): void {
  shapeId.value = s;
  void nextTick(() => paintGlyphs());
}

/* ---------------- 指针交互 ---------------- */
type Drag =
  | { mode: "draw"; id: number }
  | { mode: "shape"; id: number }
  | { mode: "move"; id: number; last: Pt; histDone: boolean }
  | { mode: "erase"; histDone: boolean };
let drag: Drag | null = null;

function evPt(e: PointerEvent): Pt {
  const r = stageEl.value!.getBoundingClientRect();
  return { x: (e.clientX - r.left) / Math.max(1, r.width), y: (e.clientY - r.top) / Math.max(1, r.height) };
}

function eraseAt(pt: Pt): void {
  const px = pt.x * W;
  const py = pt.y * H;
  const els = curPage.value.els;
  const hits = els.filter((e) => hitEl(e, px, py, 10));
  if (!hits.length) return;
  const d = drag;
  if (d && d.mode === "erase" && !d.histDone) {
    pushHistory();
    d.histDone = true;
  }
  for (const h of hits) {
    const i = els.indexOf(h);
    if (i >= 0) els.splice(i, 1);
  }
  if (selId.value != null) selId.value = null;
  redraw();
}

function onPointerDown(e: PointerEvent): void {
  if (e.pointerType === "mouse" && e.button !== 0) return;
  if (!stageEl.value) return;
  const pt = evPt(e);
  try {
    (e.currentTarget as Element).setPointerCapture(e.pointerId);
  } catch {
    /* noop */
  }
  if (tool.value === "select") {
    const hit = hitAt(pt);
    selId.value = hit ? hit.id : null;
    drag = hit ? { mode: "move", id: hit.id, last: pt, histDone: false } : null;
    redraw();
    return;
  }
  if (tool.value === "eraser") {
    drag = { mode: "erase", histDone: false };
    eraseAt(pt);
    return;
  }
  if (tool.value === "pen") {
    pushHistory();
    const el: StrokeEl = { id: nextId++, kind: "stroke", color: color.value, w: penW.value, pts: [pt] };
    curPage.value.els.push(el);
    drag = { mode: "draw", id: el.id };
    redraw();
    return;
  }
  if (tool.value === "shape") {
    pushHistory();
    const el: ShapeEl = {
      id: nextId++,
      kind: "shape",
      shape: shapeId.value,
      color: color.value,
      w: Math.max(2, Math.round(penW.value * 0.8)),
      a: { x: pt.x, y: pt.y },
      b: { x: pt.x, y: pt.y },
    };
    curPage.value.els.push(el);
    drag = { mode: "shape", id: el.id };
    redraw();
  }
}

function onPointerMove(e: PointerEvent): void {
  const d = drag;
  if (!d) return;
  const pt = evPt(e);
  if (d.mode === "draw") {
    const el = curPage.value.els.find((x) => x.id === d.id) as StrokeEl | undefined;
    if (!el) return;
    const last = el.pts[el.pts.length - 1];
    if (Math.hypot((pt.x - last.x) * W, (pt.y - last.y) * H) < 1.4) return;
    el.pts.push(pt);
    redraw();
  } else if (d.mode === "shape") {
    const el = curPage.value.els.find((x) => x.id === d.id) as ShapeEl | undefined;
    if (!el) return;
    el.b = pt;
    redraw();
  } else if (d.mode === "move") {
    const el = curPage.value.els.find((x) => x.id === d.id);
    if (!el) return;
    const dx = pt.x - d.last.x;
    const dy = pt.y - d.last.y;
    if (Math.abs(dx) * W < 0.8 && Math.abs(dy) * H < 0.8) return;
    if (!d.histDone) {
      pushHistory();
      d.histDone = true;
    }
    translateEl(el, dx, dy);
    d.last = pt;
    redraw();
  } else if (d.mode === "erase") {
    eraseAt(pt);
  }
}

function onPointerUp(e: PointerEvent): void {
  const d = drag;
  if (!d) return;
  drag = null;
  try {
    (e.currentTarget as Element).releasePointerCapture?.(e.pointerId);
  } catch {
    /* noop */
  }
  if (d.mode === "shape") {
    const els = curPage.value.els;
    const el = els.find((x) => x.id === d.id) as ShapeEl | undefined;
    if (el && Math.abs(el.b.x - el.a.x) * W < 4 && Math.abs(el.b.y - el.a.y) * H < 4) {
      const i = els.indexOf(el);
      if (i >= 0) els.splice(i, 1);
      undoStack.value.pop();
      redraw();
    }
  }
}

/* ---------------- 键盘 ---------------- */
function onWinKey(e: KeyboardEvent): void {
  if (!props.open) return;
  const target = e.target as HTMLElement | null;
  const typing =
    !!target && (target.tagName === "INPUT" || target.tagName === "TEXTAREA" || target.isContentEditable === true);
  if (typing) return;
  const k = e.key.toLowerCase();
  if (e.key === "Delete" || e.key === "Backspace") {
    if (selId.value != null && tool.value === "select") {
      e.preventDefault();
      deleteSelected();
    }
  } else if ((e.ctrlKey || e.metaKey) && k === "z") {
    e.preventDefault();
    if (e.shiftKey) redo();
    else undo();
  } else if ((e.ctrlKey || e.metaKey) && k === "y") {
    e.preventDefault();
    redo();
  }
}

let ro: ResizeObserver | null = null;
function attachObserver(): void {
  if (ro) {
    ro.disconnect();
    ro = null;
  }
  const st = stageEl.value;
  if (!st || typeof ResizeObserver === "undefined") return;
  ro = new ResizeObserver(() => resize());
  ro.observe(st);
}

watch(
  () => props.open,
  async (v) => {
    if (v) {
      tool.value = "pen";
      selId.value = null;
      await nextTick();
      attachObserver();
      resize();
      requestAnimationFrame(() => resize());
      window.setTimeout(() => {
        if (props.open) resize();
      }, 340);
    } else if (ro) {
      ro.disconnect();
      ro = null;
    }
  }
);

watch(tool, (t) => {
  if (t === "shape") void nextTick(() => paintGlyphs());
});

onMounted(() => {
  window.addEventListener("keydown", onWinKey);
  window.addEventListener("resize", resize);
});
onBeforeUnmount(() => {
  window.removeEventListener("keydown", onWinKey);
  window.removeEventListener("resize", resize);
  if (ro) {
    ro.disconnect();
    ro = null;
  }
});
</script>

<template>
  <Teleport to="body">
    <Transition name="bbd">
      <div v-if="open" class="bbd-root" @pointerdown.self="close">
        <section class="bbd-drawer" role="dialog" :aria-label="t('bbTitle')">
          <header class="bbd-head">
            <div class="bbd-brand">
              <span class="bbd-mark"><Pencil :size="15" :stroke-width="2.6" /></span>
              <b>{{ t("bbTitle") }}</b>
            </div>
            <button type="button" class="bbd-close" @click="close">
              <X :size="16" />
              <span>{{ t("bbClose") }}</span>
            </button>
          </header>

          <div ref="stageEl" class="bbd-stage" :class="'tool-' + tool">
            <canvas
              ref="canvasEl"
              class="bbd-canvas"
              @pointerdown="onPointerDown"
              @pointermove="onPointerMove"
              @pointerup="onPointerUp"
              @pointercancel="onPointerUp"
              @contextmenu.prevent
            ></canvas>
            <div v-if="isEmpty" class="bbd-empty">{{ t("bbSpaceHint") }}</div>
            <div v-if="tool === 'eraser'" class="bbd-erasehint">
            <Eraser :size="16" />
              <span>{{ t("bbEraseHint") }}</span>
            </div>
          </div>

          <!-- 色板（笔） -->
          <div v-if="tool === 'pen'" class="bbd-pop bbd-palette">
            <div class="bbd-sizes">
              <button
                v-for="w in WIDTHS"
                :key="w"
                type="button"
                class="bbd-size"
                :class="{ on: penW === w }"
                :title="String(w)"
                @click="penW = w"
              >
                <i :style="{ width: w * 1.6 + 4 + 'px', height: w * 1.6 + 4 + 'px' }"></i>
              </button>
            </div>
            <div class="bbd-colors">
              <button
                v-for="c in COLORS"
                :key="c"
                type="button"
                class="bbd-color"
                :class="{ on: color === c }"
                :style="{ background: c }"
                @click="color = c"
              >
                <CheckOutlined v-if="color === c" :style="{ color: c === '#ffffff' ? '#1a1a1a' : '#fff' }" />
              </button>
            </div>
          </div>

          <!-- 形状面板 -->
          <div v-if="tool === 'shape'" ref="shapePopEl" class="bbd-pop bbd-shapes">
            <button
              v-for="s in SHAPES"
              :key="s"
              type="button"
              class="bbd-shapebtn"
              :class="{ on: shapeId === s }"
              @click="pickShape(s)"
            >
              <canvas :data-shape="s" width="56" height="56"></canvas>
            </button>
          </div>

          <footer class="bbd-foot">
            <div class="bbd-bar">
              <button type="button" class="bbd-tool" :class="{ on: tool === 'select' }" @click="setTool('select')">
                <MousePointer2 :size="20" />
                <span>{{ t("bbSelect") }}</span>
              </button>
              <button type="button" class="bbd-tool" :class="{ on: tool === 'pen' }" @click="setTool('pen')">
                <Pencil :size="20" />
                <span>{{ t("bbPen") }}</span>
              </button>
              <button type="button" class="bbd-tool" :class="{ on: tool === 'eraser' }" @click="setTool('eraser')">
                <Eraser :size="20" />
                <span>{{ t("bbEraser") }}</span>
              </button>
              <button type="button" class="bbd-tool" :class="{ on: tool === 'shape' }" @click="setTool('shape')">
                <Shapes :size="20" />
                <span>{{ t("bbShape") }}</span>
              </button>

              <button type="button" class="bbd-tool" @click="emit('open-timer')">
            <TimerIcon :size="20" />
            <span>{{ t("bbTimer") }}</span>
          </button>

          <i class="bbd-div"></i>

              <button type="button" class="bbd-tool" :disabled="!canUndo" @click="undo">
                <Undo2 :size="20" />
                <span>{{ t("bbUndo") }}</span>
              </button>
              <button type="button" class="bbd-tool" :disabled="!canRedo" @click="redo">
                <Redo2 :size="20" />
                <span>{{ t("bbRedo") }}</span>
              </button>

              <i class="bbd-div"></i>

              <button type="button" class="bbd-tool" @click="addPage">
                <FilePlus2 :size="20" />
                <span>{{ t("bbAddPage") }}</span>
              </button>
              <a-popconfirm
                :title="t('bbClearPageConfirm')"
                :ok-text="t('ok')"
                :cancel-text="t('cancel')"
                :disabled="isEmpty"
                @confirm="clearPage"
              >
                <button type="button" class="bbd-tool" :disabled="isEmpty">
                  <Trash2 :size="20" />
                  <span>{{ t("bbClearPage") }}</span>
                </button>
              </a-popconfirm>
              <button v-if="selEl" type="button" class="bbd-tool bbd-tool--del" @click="deleteSelected">
                <Delete :size="20" />
                <span>{{ t("bbDeleteSel") }}</span>
              </button>
            </div>

            <div class="bbd-pager">
              <button type="button" class="bbd-pg" :disabled="cur <= 0" @click="goPage(cur - 1)">
                <ChevronLeft :size="16" />
                <span>{{ t("bbPagePrev") }}</span>
              </button>
              <div class="bbd-pgnum">
                <b>{{ cur + 1 }} / {{ pages.length }}</b>
                <span>{{ t("bbPageLabel") }}</span>
              </div>
              <button type="button" class="bbd-pg" :disabled="cur >= pages.length - 1" @click="goPage(cur + 1)">
                <span>{{ t("bbPageNext") }}</span>
                <ChevronRight :size="16" />
              </button>
            </div>
          </footer>
        </section>
      </div>
    </Transition>
  </Teleport>
</template>

<style scoped>
/* —— 底部抽屉（90vh）与动画 —— */
.bbd-root {
  position: fixed;
  inset: 0;
  z-index: 2600;
  background: rgba(12, 16, 15, 0.45);
  display: flex;
  flex-direction: column;
  justify-content: flex-end;
}
.bbd-drawer {
  position: relative;
  height: 90vh;
  width: 100%;
  background: #f7f3ee;
  border-radius: 22px 22px 0 0;
  box-shadow: 0 -14px 50px rgba(0, 0, 0, 0.3);
  display: flex;
  flex-direction: column;
  overflow: hidden;
  font-family: "PingFang SC", "Microsoft YaHei", "Segoe UI", system-ui, sans-serif;
  color: #2c2621;
}
.bbd-enter-active,
.bbd-leave-active {
  transition: opacity 0.22s ease;
}
.bbd-enter-active .bbd-drawer,
.bbd-leave-active .bbd-drawer {
  transition: transform 0.3s cubic-bezier(0.22, 0.8, 0.3, 1);
}
.bbd-enter-from,
.bbd-leave-to {
  opacity: 0;
}
.bbd-enter-from .bbd-drawer,
.bbd-leave-to .bbd-drawer {
  transform: translateY(100%);
}

/* —— 顶栏 —— */
.bbd-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 12px 22px 8px;
  flex: none;
}
.bbd-brand {
  display: flex;
  align-items: center;
  gap: 8px;
  font-size: 15px;
  font-weight: 600;
  letter-spacing: 0.02em;
}
.bbd-mark {
  width: 24px;
  height: 24px;
  border-radius: 7px;
  background: linear-gradient(145deg, #ff9a52, #d1500a);
  color: #fff;
  display: flex;
  align-items: center;
  justify-content: center;
  box-shadow: 0 2px 6px rgba(232, 89, 12, 0.32);
}
.bbd-close {
  border: 0;
  background: transparent;
  color: #4b5563;
  font-size: 13px;
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 6px 12px;
  border-radius: 9px;
  cursor: pointer;
}
.bbd-close:hover {
  background: #ede7df;
  color: #111827;
}

/* —— 画布区（白板） —— */
.bbd-stage {
  position: relative;
  flex: 1;
  min-height: 0;
  margin: 0 16px 8px;
  border-radius: 16px;
  background: #fff;
  border: 1px solid #ebe5dd;
  box-shadow: 0 1px 0 rgba(0, 0, 0, 0.02), 0 6px 22px rgba(15, 40, 32, 0.06);
  overflow: hidden;
}
.bbd-canvas {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  display: block;
  touch-action: none;
  user-select: none;
}
.bbd-stage.tool-pen .bbd-canvas,
.bbd-stage.tool-shape .bbd-canvas {
  cursor: crosshair;
}
.bbd-stage.tool-eraser .bbd-canvas {
  cursor: cell;
}
.bbd-stage.tool-select .bbd-canvas {
  cursor: default;
}
.bbd-empty {
  position: absolute;
  inset: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  color: #c6beb3;
  font-size: 15px;
  letter-spacing: 0.06em;
  pointer-events: none;
}
.bbd-erasehint {
  position: absolute;
  left: 50%;
  bottom: 18px;
  transform: translateX(-50%);
  background: #fff;
  border: 1px solid #ebe5dd;
  box-shadow: 0 4px 14px rgba(0, 0, 0, 0.08);
  border-radius: 999px;
  padding: 8px 18px;
  font-size: 13px;
  color: #374151;
  display: flex;
  align-items: center;
  gap: 8px;
  pointer-events: none;
}

/* —— 浮动面板 —— */
.bbd-pop {
  position: absolute;
  z-index: 5;
  background: #fff;
  border: 1px solid #ede7df;
  border-radius: 16px;
  box-shadow: 0 12px 36px rgba(15, 40, 32, 0.18);
}
.bbd-palette {
  left: 28px;
  bottom: 96px;
  padding: 13px 15px;
  display: flex;
  align-items: center;
  gap: 14px;
}
.bbd-sizes {
  display: flex;
  flex-direction: column;
  gap: 8px;
  align-items: center;
  padding-right: 12px;
  border-right: 1px solid #f3efea;
}
.bbd-size {
  width: 30px;
  height: 30px;
  border-radius: 50%;
  border: 1.5px solid transparent;
  background: transparent;
  display: flex;
  align-items: center;
  justify-content: center;
  cursor: pointer;
  padding: 0;
}
.bbd-size i {
  display: block;
  border-radius: 50%;
  background: #374151;
}
.bbd-size.on {
  border-color: #e8590c;
  background: #fff1e6;
}
.bbd-size.on i {
  background: #e8590c;
}
.bbd-colors {
  display: grid;
  grid-template-columns: repeat(4, 34px);
  gap: 7px;
}
.bbd-color {
  width: 34px;
  height: 30px;
  border-radius: 7px;
  border: 1px solid rgba(0, 0, 0, 0.12);
  cursor: pointer;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 0;
  font-size: 13px;
}
.bbd-color.on {
  outline: 2px solid #e8590c;
  outline-offset: 2px;
}
.bbd-shapes {
  left: 50%;
  transform: translateX(-50%);
  bottom: 96px;
  padding: 8px;
  display: grid;
  grid-template-columns: repeat(5, 56px);
  gap: 4px;
}
.bbd-shapebtn {
  width: 56px;
  height: 56px;
  border: 0;
  background: transparent;
  border-radius: 10px;
  padding: 0;
  cursor: pointer;
  display: flex;
  align-items: center;
  justify-content: center;
}
.bbd-shapebtn canvas {
  width: 42px;
  height: 42px;
  display: block;
}
.bbd-shapebtn:hover {
  background: #f7f3ee;
}
.bbd-shapebtn.on {
  background: #fff1e6;
  box-shadow: inset 0 0 0 1.5px #e8590c;
}

/* —— 底栏 —— */
.bbd-foot {
  position: relative;
  flex: none;
  min-height: 86px;
  padding: 4px 22px 16px;
  display: flex;
  align-items: center;
  justify-content: center;
}
.bbd-bar {
  display: flex;
  align-items: center;
  gap: 2px;
  background: #fff;
  padding: 5px 8px;
  border-radius: 16px;
  border: 1px solid #ede7df;
  box-shadow: 0 6px 22px rgba(15, 40, 32, 0.1);
}
.bbd-tool {
  width: 58px;
  height: 56px;
  border: 0;
  background: transparent;
  border-radius: 12px;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 4px;
  color: #3f3a35;
  font-size: 11.5px;
  line-height: 1;
  cursor: pointer;
  transition: background 0.12s, color 0.12s;
  padding: 0;
  font-family: inherit;
}
.bbd-tool:hover:not(:disabled) {
  background: #f7f3ee;
}
.bbd-tool.on {
  background: linear-gradient(180deg, #ff9a52, #e8590c);
  color: #fff;
  box-shadow: 0 3px 10px rgba(232, 89, 12, 0.32);
}
.bbd-tool:disabled {
  opacity: 0.32;
  cursor: default;
}
.bbd-tool--del {
  color: #d23030;
}
.bbd-div {
  width: 1px;
  height: 30px;
  background: #ebe5dd;
  margin: 0 5px;
}
.bbd-pager {
  position: absolute;
  right: 22px;
  bottom: 20px;
  display: flex;
  align-items: center;
  background: #fff;
  border: 1px solid #ede7df;
  box-shadow: 0 4px 16px rgba(15, 40, 32, 0.08);
  border-radius: 14px;
  padding: 4px 6px;
}
.bbd-pg {
  display: flex;
  align-items: center;
  gap: 4px;
  border: 0;
  background: transparent;
  color: #374151;
  font-size: 12px;
  padding: 6px 8px;
  border-radius: 9px;
  cursor: pointer;
  font-family: inherit;
}
.bbd-pg:disabled {
  opacity: 0.3;
  cursor: default;
}
.bbd-pg:not(:disabled):hover {
  background: #f7f3ee;
}
.bbd-pgnum {
  display: flex;
  flex-direction: column;
  align-items: center;
  line-height: 1.15;
  padding: 0 10px;
}
.bbd-pgnum b {
  font-size: 14px;
  color: #111827;
  font-weight: 600;
}
.bbd-pgnum span {
  font-size: 10.5px;
  color: #978f84;
}
</style>
