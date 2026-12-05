<!--（2026-12-05 21:24）新手导览的渲染器：全局只挂一个 el-tour，步骤来自 composables/useTour.ts。
     自动播放：进入某个功能页时，如果这条导览没看过，等页面数据落定（900ms）再播一次。
     手动播放：右下角帮助按钮里的「功能导览」，会强制重播当前页面这条。 -->
<template>
  <el-tour
    v-model="tourOpen"
    v-model:current="current"
    :mask="maskStyle"
    :gap="{ offset: 8, radius: 10 }"
    :z-index="4000"
    :show-arrow="true"
    :scroll-into-view-options="{ block: 'center' }"
    @change="onChange"
    @finish="onFinish"
    @close="onClose"
  >
    <el-tour-step
      v-for="(s, i) in steps"
      :key="`${activeId}-${i}`"
      :target="resolveTarget(s.target)"
      :title="$t(s.titleKey)"
      :description="$t(s.descKey)"
      :placement="s.placement || 'bottom'"
      :next-button-props="{
        children: i === steps.length - 1
          ? $t('tour.common.done')
          : $t('tour.common.next'),
      }"
      :prev-button-props="{ children: $t('tour.common.prev') }"
    />
  </el-tour>
</template>

<script setup lang="ts">
import { nextTick, watch } from "vue";
import { useRoute, navigateTo } from "#imports";
import { useTour, TOURS } from "@/composables/useTour";

const route = useRoute();
const { open, current, activeId, steps, startTour, endTour, tourSeen, tourIdForPath } = useTour();

/** el-tour 的 v-model 是布尔；关掉就走统一的 endTour（会记「已看过」） */
const tourOpen = computed({
  get: () => open.value,
  set: (v: boolean) => {
    if (!v) endTour(true);
  },
});

/** 遮罩走品牌色，比默认黑好认 */
const maskStyle = { color: "rgba(15, 23, 42, 0.55)" };

/** 步骤目标是选择器字符串，交给 el-tour 自己查；查不到它会把内容居中显示 */
function resolveTarget(sel: string | null) {
  if (!sel) return null;
  return () => (document.querySelector(sel) as HTMLElement | null);
}

/** 跨步骤跳页：这一步声明了 route 就先跳过去，等目标元素出来 */
async function onChange(index: number) {
  const step = steps.value[index];
  if (!step?.route) return;
  const target = step.route;
  if (route.path.replace(/\/+$/, "") === target.replace(/\/+$/, "")) return;
  await navigateTo(target);
  await nextTick();
}

function onFinish() {
  endTour(true);
}

function onClose() {
  endTour(true);
}

/** 自动播放：每个功能第一次进入时播一次；同一会话里不重复触发 */
const autoTried = new Set<string>();

async function maybeAutoStart(path: string) {
  const id = tourIdForPath(path);
  if (!id) return;
  if (open.value) return;
  if (tourSeen(id)) return;
  if (autoTried.has(id)) return;
  const tour = TOURS[id];
  if (!tour) return;
  autoTried.add(id);
  // 等接口回来、卡片渲染完。详情页要先确认目标存在，否则说明这条数据还没加载出来。
  await new Promise((r) => setTimeout(r, 900));
  if (open.value) return;
  if (tour.requiredTarget && !document.querySelector(tour.requiredTarget)) return;
  startTour(id);
}

watch(
  () => route.path,
  (p) => {
    // 每进入一个新页面重置「自动尝试」与步骤指针
    maybeAutoStart(p);
  },
  { immediate: true },
);

// 帮助按钮那边通过 window 事件请求重播（避免再引一个 store）
if (typeof window !== "undefined") {
  window.addEventListener("mi-tour:start", (e: any) => {
    const id = e?.detail?.id || tourIdForPath(route.path);
    if (id) startTour(id, true);
  });
}
</script>
