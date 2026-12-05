<template>
  <!-- （2026-12-05 23:52）主页面布局的实时预览（WYSIWYG）。
       不是真渲染（ClassIsland 的组件要靠插件运行时画），而是按 ComponentProfile 的
       行/组件结构 + 各组件的 Settings 值画一个「像那么回事」的模拟窗口：
       · 行的顺序 = 布局文件里的顺序，IsVisible=false 的行直接不画
       · 组件按 GUID 走各自的示意画法（时钟走真实时间、文本取 Settings 里的文字）
       · 点组件 = 打开它的设置；拖动 = 调顺序 -->
  <div class="lp-root">
    <div class="lp-screen" :style="{ '--lp-zoom': String(scale) }">
      <div class="lp-wallpaper" />
      <div class="lp-window">
        <template v-for="(line, li) in visibleLines" :key="line.__key">
          <div
            class="lp-line"
            :class="{
              'is-active': activeLine === line.__index,
              'is-main': line.IsMainLine,
            }"
            :draggable="true"
            @dragstart="onLineDragStart(line.__index, $event)"
            @dragover.prevent="onLineDragOver(line.__index, $event)"
            @drop.prevent="onLineDrop(line.__index)"
            @click="emit('select', line.__index, -1)"
          >
            <template v-if="(line.Children || []).length">
              <div
                v-for="(child, ci) in line.Children"
                :key="ci"
                class="lp-child"
                :class="{
                  'is-dim': child.IsVisible === false,
                  'is-active':
                    activeLine === line.__index && activeChild === ci,
                }"
                :draggable="true"
                @dragstart.stop="onChildDragStart(line.__index, ci, $event)"
                @dragover.prevent.stop="onChildDragOver(line.__index, ci, $event)"
                @drop.prevent.stop="onChildDrop(line.__index, ci)"
                @click.stop="emit('select', line.__index, ci)"
              >
                <div class="lp-widget">
                  <div class="lp-widget-main">
                    {{ mockPrimary(child, line.__index, ci) }}
                  </div>
                  <div v-if="mockSecondary(child, line.__index, ci)" class="lp-widget-sub">
                    {{ mockSecondary(child, line.__index, ci) }}
                  </div>
                </div>
                <div class="lp-child-badge">{{ componentName(child.Id) }}</div>
              </div>
            </template>
            <div v-else class="lp-line-empty">空行（客户端不会显示内容）</div>
          </div>
        </template>

        <div v-if="!visibleLines.length" class="lp-empty">
          还没有可见的行
        </div>
      </div>
    </div>

    <div class="lp-hint">
      点组件改设置 · 拖动调顺序 · 虚线的表示当前隐藏（IsVisible=false）
    </div>
  </div>
</template>

<script setup lang="ts">
// （2026-12-05 23:52）预览用的「假渲染」：真渲染依赖客户端插件运行时，网页端拿不到，
// 所以这里用结构 + 设置值做近似。目的不是像素级还原，而是让排版/顺序/显隐一眼可见。
import {
  componentName,
  shortGuid,
  isBuiltin,
} from "~/composables/useCiComponents";

const props = withDefaults(
  defineProps<{
    lines: any[];
    scale?: number;
    activeLine?: number | null;
    activeChild?: number | null;
    /** 设置抽屉里还没提交的草稿值：传进来就让预览立即跟着变，不用先点保存 */
    override?: { line: number; child: number; settings: Record<string, any> } | null;
  }>(),
  { scale: 1, activeLine: null, activeChild: null, override: null },
);

const emit = defineEmits<{
  (e: "select", lineIndex: number, childIndex: number): void;
  (e: "reorder-child", lineIndex: number, from: number, to: number): void;
  (e: "reorder-line", from: number, to: number): void;
}>();

/** 行加一个稳定 key：布局文件里行是数组，没有 id，用索引 + 首次出现顺序即可 */
const visibleLines = computed(() =>
  (props.lines || [])
    .map((line, index) => ({ ...line, __index: index, __key: index }))
    .filter((line) => line.IsVisible !== false),
);

// ── 拖动 ────────────────────────────────────────────────────────────────────
let dragChild: { line: number; child: number } | null = null;
let dragLine: number | null = null;

function onChildDragStart(
  lineIndex: number | string,
  childIndex: number | string,
  e: DragEvent,
) {
  dragChild = { line: Number(lineIndex), child: Number(childIndex) };
  dragLine = null;
  if (e.dataTransfer) e.dataTransfer.effectAllowed = "move";
}

function onChildDragOver(
  _lineIndex: number | string,
  _childIndex: number | string,
  e: DragEvent,
) {
  if (dragChild) e.preventDefault();
}

function onChildDrop(lineIndex: number | string, childIndex: number | string) {
  if (!dragChild) return;
  const li = Number(lineIndex);
  const ci = Number(childIndex);
  if (dragChild.line === li && dragChild.child !== ci) {
    emit("reorder-child", li, dragChild.child, ci);
  }
  dragChild = null;
}

function onLineDragStart(lineIndex: number, e: DragEvent) {
  dragLine = lineIndex;
  dragChild = null;
  if (e.dataTransfer) e.dataTransfer.effectAllowed = "move";
}

function onLineDragOver(_lineIndex: number, e: DragEvent) {
  if (dragLine !== null) e.preventDefault();
}

function onLineDrop(lineIndex: number) {
  if (dragLine !== null && dragLine !== lineIndex) {
    emit("reorder-line", dragLine, lineIndex);
  }
  dragLine = null;
}

// ── 示意内容 ────────────────────────────────────────────────────────────────
// 内置组件的 GUID 见 composables/useCiComponents.ts 的 BUILTIN_COMPONENTS
const G = {
  clock: "9e1af71d-8f77-4b21-a342-448787104dd9",
  date: "df3f8295-21f6-482e-bada-fa0e5f14bb66",
  schedule: "1db2017d-e374-4bc6-9d57-0b4adf03a6b8",
  weather: "ca495086-e297-4beb-9603-c5c1c1a8551e",
  text: "ee8f66bd-c423-4e7c-ab46-aa9976b00e08",
  divider: "ab0f26d5-9df6-4575-b844-73b04d0907c1",
  countdown: "7c645d35-8151-48ba-b4ac-15017460d994",
  stack: "2d849ece-9f21-4c78-9434-415cfc283294",
  scroll: "70fcd5ea-3fae-4e06-aca2-4f4df47f9acd",
  carousel: "7e19a113-d281-4f33-970a-834a0b78b5ad",
  group: "c911d762-107f-40c6-84cc-0146ab3c86b1",
};

// 预览里的「当前时间」每 10 秒走一格，让时钟组件看起来是活的
const now = ref(new Date());
let timer: any = null;
onMounted(() => {
  timer = setInterval(() => {
    now.value = new Date();
  }, 10_000);
});
onBeforeUnmount(() => {
  if (timer) clearInterval(timer);
});

const WEEK = ["日", "一", "二", "三", "四", "五", "六"];

function pad(n: number) {
  return String(n).padStart(2, "0");
}

type NumLike = number | string | undefined;

function settingsOf(child: any, lineIndex?: NumLike, childIndex?: NumLike): any {
  const base =
    child?.Settings && typeof child.Settings === "object" ? child.Settings : {};
  // 抽屉里改了但还没保存的字段先盖上去，做到「边改边看」
  const o: any = props.override;
  if (o && o.line === Number(lineIndex) && o.child === Number(childIndex)) {
    return { ...base, ...(o.settings || {}) };
  }
  return base;
}

function mockPrimary(child: any, lineIndex?: NumLike, childIndex?: NumLike): string {
  const guid = String(child?.Id || "").toLowerCase();
  const s = settingsOf(child, lineIndex, childIndex);
  const d = now.value;
  switch (guid) {
    case G.clock:
      return s.ShowSeconds
        ? `${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`
        : `${pad(d.getHours())}:${pad(d.getMinutes())}`;
    case G.date:
      return `${d.getMonth() + 1} 月 ${d.getDate()} 日 周${WEEK[d.getDay()]}`;
    case G.schedule:
      return "语文 · 第 3 节";
    case G.weather:
      return "12°C 多云";
    case G.text:
      return String(s.Text ?? s.Content ?? s.Value ?? "文本内容");
    case G.countdown:
      return "距下课 23:14";
    case G.divider:
      return "";
    case G.stack:
    case G.scroll:
    case G.carousel:
    case G.group:
      return "容器";
    default:
      break;
  }
  // 插件组件：拿设置里第一个「像内容」的字符串当示意，没有就显示组件名
  const scalar = Object.entries(s).find(
    ([, v]) => typeof v === "string" && v.length > 0 && v.length < 40,
  );
  if (scalar) return String(scalar[1]);
  return componentName(child?.Id);
}

function mockSecondary(child: any, lineIndex?: NumLike, childIndex?: NumLike): string {
  const guid = String(child?.Id || "").toLowerCase();
  const s = settingsOf(child, lineIndex, childIndex);
  if (guid === G.schedule) return "下一节 数学";
  if (guid === G.weather) return String(s.ShowWarning ? "预警：大风蓝色" : "");
  if (guid === G.stack || guid === G.scroll || guid === G.carousel) {
    const n = Object.keys(s).length;
    return n ? `${n} 项设置` : "";
  }
  if (guid === G.divider) return "";
  if (!isBuiltin(child?.Id)) return shortGuid(child?.Id);
  return "";
}
</script>

<style scoped>
.lp-root {
  border-radius: 14px;
  overflow: hidden;
}

/* 预览画布：只做「屏幕」的边界，真正的底色是被模拟的壁纸 */
.lp-screen {
  position: relative;
  padding: 18px 14px;
  border-radius: 14px;
  overflow: hidden;
  background: #0f1115;
  min-height: 220px;
  display: flex;
  align-items: center;
  justify-content: center;
}

.lp-wallpaper {
  position: absolute;
  inset: 0;
  background:
    radial-gradient(120% 90% at 15% 10%, #6d7cff55, transparent 60%),
    radial-gradient(110% 80% at 85% 20%, #ff8ac955, transparent 55%),
    radial-gradient(120% 120% at 50% 110%, #21d4fd44, transparent 60%),
    linear-gradient(135deg, #1b2140, #2a1b3d 55%, #10202c);
}

.lp-window {
  position: relative;
  display: flex;
  flex-direction: column;
  gap: 6px;
  padding: 10px 14px;
  border-radius: 18px;
  background: rgb(20 22 28 / 0.62);
  border: 1px solid rgb(255 255 255 / 0.16);
  box-shadow:
    inset 0 1px 0 rgb(255 255 255 / 0.18),
    0 12px 30px rgb(0 0 0 / 0.35);
  backdrop-filter: blur(8px) saturate(160%);
  transform: scale(var(--lp-zoom, 1));
  transition: transform 0.15s ease;
  max-width: 100%;
}

.lp-line {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 5px 8px;
  border-radius: 10px;
  border: 1px dashed transparent;
  cursor: grab;
  min-height: 34px;
}
.lp-line:hover {
  border-color: rgb(255 255 255 / 0.16);
}
.lp-line.is-main {
  padding-top: 7px;
  padding-bottom: 7px;
}
.lp-line.is-active {
  border-color: rgb(120 170 255 / 0.75);
  background: rgb(120 170 255 / 0.1);
}
.lp-line-empty {
  color: rgb(255 255 255 / 0.32);
  font-size: 12px;
}

.lp-child {
  position: relative;
  padding: 5px 9px 5px;
  border-radius: 8px;
  border: 1px solid rgb(255 255 255 / 0.14);
  background: rgb(255 255 255 / 0.06);
  color: #fff;
  cursor: pointer;
  min-width: 54px;
}
.lp-child:hover {
  border-color: rgb(120 170 255 / 0.7);
}
.lp-child.is-active {
  border-color: #7cb0ff;
  background: rgb(120 170 255 / 0.22);
}
.lp-child.is-dim {
  opacity: 0.45;
  border-style: dashed;
}

.lp-widget {
  display: flex;
  flex-direction: column;
  gap: 1px;
  line-height: 1.2;
}
.lp-widget-main {
  font-size: 15px;
  font-weight: 600;
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
}
.lp-widget-sub {
  font-size: 11px;
  color: rgb(255 255 255 / 0.62);
  white-space: nowrap;
}

/* 组件名的小角标：只在悬停时出现，避免遮住示意内容 */
.lp-child-badge {
  position: absolute;
  left: 6px;
  bottom: -18px;
  font-size: 10px;
  color: rgb(255 255 255 / 0.55);
  white-space: nowrap;
  opacity: 0;
  transition: opacity 0.12s ease;
  pointer-events: none;
}
.lp-child:hover .lp-child-badge {
  opacity: 1;
}

.lp-empty {
  color: rgb(255 255 255 / 0.4);
  font-size: 13px;
  padding: 24px 10px;
}

.lp-hint {
  margin-top: 6px;
  font-size: 12px;
  color: var(--mi-text-secondary, #909399);
}
</style>
