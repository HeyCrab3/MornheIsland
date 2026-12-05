<template>
  <div>
    <HomeWelcomeBanner />
    <HomeQuickStartupGuide />
    <div class="page-head">
      <div class="min-w-0">
        <h1 class="text-2xl font-semibold mb-1">{{ $t('dashboard.title') }}</h1>
        <p class="text-sm text-gray-500">{{ $t('dashboard.subtitle') }}</p>
      </div>
      <div class="page-head-actions">
        <el-button @click="navigateTo('/exams')">
          <el-icon class="mr-1"><EditPen /></el-icon>{{ $t('dashboard.configureExams') }}
        </el-button>
        <el-button @click="openBoard">
          <el-icon class="mr-1"><Picture /></el-icon>{{ $t('dashboard.viewBoard') }}
        </el-button>
      </div>
    </div>

    <el-row :gutter="16" class="mb-4">
      <!-- 待处理：把「配得对不对」这件事顶到首屏，而不是让用户自己数 -->
      <el-col :xs="24" :lg="14">
        <el-card shadow="never" data-tour="dash-todo" class="h-full mb-4 lg:mb-0">
          <template #header>
            <div class="flex items-center justify-between gap-2">
              <span class="font-medium">{{ $t('dashboard.todo.title') }}</span>
              <span class="text-xs text-gray-400 truncate">{{ $t('dashboard.todo.hint') }}</span>
            </div>
          </template>
          <div v-if="todoItems.length" class="todo-list">
            <div v-for="item in todoItems" :key="item.key" class="todo-row" @click="navigateTo(item.to)">
              <span class="todo-dot" :class="item.level" />
              <div class="min-w-0 flex-1">
                <div class="todo-title">{{ item.title }}</div>
                <div class="todo-desc">{{ item.desc }}</div>
              </div>
              <el-icon class="todo-go"><ArrowRight /></el-icon>
            </div>
          </div>
          <div v-else class="todo-empty">
            <el-icon :size="18" class="text-green-500"><CircleCheck /></el-icon>
            <span>{{ $t('dashboard.todo.empty') }}</span>
          </div>
        </el-card>
      </el-col>

      <!-- 概况：账号内四项（原四张统计卡）+ 全站一行（原「平台概览」五项），合并成一块 -->
      <el-col :xs="24" :lg="10">
        <el-card shadow="never" data-tour="dash-overview" class="h-full mb-4 lg:mb-0">
          <template #header><span class="font-medium">{{ $t('dashboard.overview.title') }}</span></template>
          <div class="ov-grid">
            <div v-for="c in statCards" :key="c.label" class="ov-item">
              <div class="ov-value">{{ c.value }}</div>
              <div class="ov-label">{{ c.label }}</div>
              <div v-if="c.hint" class="ov-hint" :title="c.hint">{{ c.hint }}</div>
            </div>
          </div>
          <div v-if="platformLine" class="ov-platform" :title="platformLine">{{ platformLine }}</div>
        </el-card>
      </el-col>
    </el-row>

        <el-row :gutter="16">
      <!-- 公告 -->
      <el-col :xs="24" :lg="8">
        <el-card :header="$t('dashboard.notices')" class="mb-4 lg:mb-0">
          <el-carousel v-if="platform.notices.length !== 0" height="200px">
            <el-carousel-item v-for="(item, index) in platform.notices" :key="index">
              <p class="text-lg font-medium">{{ item.title }}</p>
              <p class="text-sm text-gray-400">{{ $t('pages.index.publishedAt', { time: processTime(item.publishAt) }) }}</p>
              <p class="text-gray-600 dark:text-gray-400 mt-2">{{ item.content }}</p>
            </el-carousel-item>
          </el-carousel>
          <el-empty v-else :description="$t('dashboard.noNotices')" />
        </el-card>
      </el-col>

      <!-- 数据区 -->
      <el-col :xs="24" :lg="16">

        <!-- 最近活跃 -->
        <el-card shadow="hover">
          <template #header>
            <div class="flex items-center justify-between">
              <span class="font-medium">{{ $t('dashboard.recentActivity') }}</span>
              <span class="text-xs text-gray-400">{{ $t('pages.index.grpcOnlineSummary', { online: deviceSummary.grpcOnline, total: deviceSummary.grpc, static: deviceSummary.static }) }}</span>
            </div>
          </template>
          <div v-if="recentActivity.length" class="space-y-2">
            <div
              v-for="(r, i) in recentActivity"
              :key="r.key"
              class="flex items-center justify-between py-2 border-b border-gray-50 dark:border-gray-700 last:border-0 text-sm gap-2"
            >
              <div class="flex items-center gap-2 min-w-0">
                <span
                  class="w-2 h-2 rounded-full shrink-0"
                  :class="r.online ? 'bg-green-400' : 'bg-gray-300'"
                  :title="r.online ? $t('dashboard.online') : $t('dashboard.offline')"
                />
                <el-tag size="small" :type="r.mode === 'grpc' ? 'primary' : 'info'" effect="plain">
                  {{ r.mode === 'grpc' ? $t('dashboard.grpc') : $t('dashboard.static') }}
                </el-tag>
                <span class="text-xs truncate" :title="r.title">{{ r.label }}</span>
              </div>
              <span class="text-xs text-gray-400 whitespace-nowrap">{{ r.time }}</span>
            </div>
          </div>
          <div v-else class="text-center text-gray-400 py-8 text-sm">{{ $t('dashboard.noActivity') }}</div>
        </el-card>
      </el-col>
    </el-row>
  </div>
</template>

<script setup lang="ts">
import { School, Monitor, Notebook, Lock, EditPen, Picture, ArrowRight, CircleCheck } from "@element-plus/icons-vue";
import { usePlatformStore } from "#imports";

const { t } = useI18n();
definePageMeta({ protected: true, title: "pageTitle.dashboard" });

/** 看板是独立裸页面，新标签页打开，别把控制台顶掉 */
function openBoard() {
  if (!import.meta.client) return;
  window.open("/board", "_blank", "noopener");
}

const platform = usePlatformStore()
const stats = reactive({
  classCount: 0,
  deviceCount: 0,
  classplanCount: 0,
  policyCount: 0,
});

/** 两种接入方式的汇总：集控（gRPC）与静态（serverless）并存 */
const deviceSummary = reactive({ grpc: 0, grpcOnline: 0, static: 0, total: 0 });
const recentActivity = ref<
  { key: string; mode: "grpc" | "static"; label: string; title: string; online: boolean; time: string }[]
>([]);

const resourceBars = ref<
  { label: string; value: number; pct: number; color: string }[]
>([]);

const processTime = (isoTime: string) => {
  const date = new Date(isoTime);
  return date.toLocaleString("zh-CN");
};

function auth() {
  return { Authorization: `Bearer ${localStorage.getItem("token")}` };
}

function fmtTime(t: any): string {
  if (!t) return "-";
  const d = new Date(t);
  if (Number.isNaN(d.getTime())) return "-";
  return d.toLocaleString("zh-CN");
}

const statCards = computed(() => [
  {
    label: t('dashboard.cards.classCount'),
    value: stats.classCount,
    hint: "",
    gradient: "linear-gradient(135deg, #A6C2F7 0%, #859BC6 100%)",
    icon: School,
  },
  {
    label: t('dashboard.cards.deviceCount'),
    value: stats.deviceCount,
    hint: t('pages.index.grpcStatHint', { online: deviceSummary.grpcOnline, static: deviceSummary.static }),
    gradient: "linear-gradient(135deg, #9B8FC2 0%, #4D3B8E 100%)",
    icon: Monitor,
  },
  {
    label: t('dashboard.cards.classplanCount'),
    value: stats.classplanCount,
    hint: "",
    gradient: "linear-gradient(135deg, #34D399 0%, #10B981 100%)",
    icon: Notebook,
  },
  {
    label: t('dashboard.cards.policyCount'),
    value: stats.policyCount,
    hint: "",
    gradient: "linear-gradient(135deg, #FBBF24 0%, #F59E0B 100%)",
    icon: Lock,
  },
]);

/** 全站规模：与当前账号无关，纯展示平台的体量 */
const platformStats = reactive({
  users: 0,
  classes: 0,
  schools: 0,
  resourceTotal: 0,
  resourceTypes: [] as { key: string; label: string; count: number }[],
  deviceTotal: 0,
  deviceOnline: 0,
});

/** 千位分隔只在真的够大时才加，四位以内的数字加了反而难看 */
function formatCount(n: number): string {
  return n >= 10000 ? n.toLocaleString("en-US") : String(n);
}

const platformCards = computed(() => [
  {
    label: t('dashboard.cards.users'),
    value: formatCount(platformStats.users),
    hint: t('dashboard.cards.usersHint'),
  },
  {
    label: t('dashboard.cards.classes'),
    value: formatCount(platformStats.classes),
    hint: platformStats.schools ? t('pages.index.distributedIn', { count: platformStats.schools }) : t('pages.index.noOrganizationYet'),
  },
  {
    label: t('dashboard.cards.resources'),
    value: formatCount(platformStats.resourceTotal),
    hint: platformStats.resourceTypes.length
      ? platformStats.resourceTypes.map((t) => `${t.label} ${t.count}`).join(" · ")
      : "",
  },
  {
    label: t('dashboard.cards.schools'),
    value: formatCount(platformStats.schools),
    hint: t('pages.index.schoolAggregation'),
  },
  {
    label: t('dashboard.cards.devices'),
    value: `${formatCount(platformStats.deviceOnline)} / ${formatCount(platformStats.deviceTotal)}`,
    hint: t('dashboard.cards.devicesHint'),
  },
]);

/**
 * 待处理清单：只看「配没配对」这件事本身。
 * 数字全部来自首屏已有的 class/list 与 device-overview，不再多打一次接口。
 */
const todoItems = computed(() => {
  const items: { key: string; level: "warn" | "info" | "danger"; title: string; desc: string; to: string }[] = [];
  const noPlan = stats.classCount - stats.classplanCount;
  const noPolicy = stats.classCount - stats.policyCount;
  const offline = deviceSummary.grpc - deviceSummary.grpcOnline;

  if (stats.classCount === 0) {
    items.push({
      key: "start",
      level: "warn",
      title: t("dashboard.todo.startFirst"),
      desc: t("dashboard.todo.startFirstDesc"),
      to: "/quickcreate",
    });
    return items;
  }
  if (noPlan > 0) {
    items.push({
      key: "plan",
      level: "warn",
      title: t("dashboard.todo.classesWithoutPlan", { count: noPlan }),
      desc: t("dashboard.todo.classesWithoutPlanDesc"),
      to: "/classes",
    });
  }
  if (offline > 0) {
    items.push({
      key: "device",
      level: "danger",
      title: t("dashboard.todo.devicesOffline", { count: offline }),
      desc: t("dashboard.todo.devicesOfflineDesc"),
      to: "/devices",
    });
  }
  if (noPolicy > 0) {
    items.push({
      key: "policy",
      level: "info",
      title: t("dashboard.todo.classesWithoutPolicy", { count: noPolicy }),
      desc: t("dashboard.todo.classesWithoutPolicyDesc"),
      to: "/classes",
    });
  }
  return items;
});

/** 全站五项压成一行，避免再占一整块卡片 */
const platformLine = computed(() => {
  if (!platformStats.users && !platformStats.classes) return "";
  return t("dashboard.overview.platformLine", {
    users: formatCount(platformStats.users),
    classes: formatCount(platformStats.classes),
    schools: formatCount(platformStats.schools),
    resources: formatCount(platformStats.resourceTotal),
    online: formatCount(platformStats.deviceOnline),
    total: formatCount(platformStats.deviceTotal),
  });
});

async function loadPlatformStats() {
  try {
    const res: any = await $fetch("/api/v1/console/stats/platform", { headers: auth() });
    const d: any = res?.data;
    if (!d) return;
    platformStats.users = d.users ?? 0;
    platformStats.classes = d.classes ?? 0;
    platformStats.schools = d.schools ?? 0;
    platformStats.resourceTotal = d.resources?.total ?? 0;
    platformStats.resourceTypes = d.resources?.byType ?? [];
    platformStats.deviceTotal = d.devices?.total ?? 0;
    platformStats.deviceOnline = d.devices?.online ?? 0;
  } catch {
    // 统计失败不影响首页其余部分
  }
}

onMounted(async () => {
  loadPlatformStats();
  try {
    const [classesRes, overviewRes, cpRes, tlRes, sjRes, polRes] =
      await Promise.all([
        $fetch("/api/v1/console/ci/class/list", { headers: auth() }),
        $fetch("/api/v1/console/ci/device-overview", { headers: auth() }),
        $fetch("/api/v1/console/ci/classplan/list", { headers: auth() }),
        $fetch("/api/v1/console/ci/timelayout/list", { headers: auth() }),
        $fetch("/api/v1/console/ci/subjects/list", { headers: auth() }),
        $fetch("/api/v1/console/ci/policy/list", { headers: auth() }),
      ]);

    const classes: any[] = (classesRes as any)?.data || [];
    const ov: any = (overviewRes as any)?.data || {};
    const grpc: any[] = ov.grpc || [];
    const statics: any[] = ov.static || [];

    stats.classCount = classes.length;
    stats.classplanCount = classes.filter((c: any) => c.classplanId).length;
    stats.policyCount = classes.filter((c: any) => c.policyId).length;

    deviceSummary.grpc = ov.summary?.grpc ?? grpc.length;
    deviceSummary.grpcOnline = ov.summary?.grpcOnline ?? 0;
    deviceSummary.static = ov.summary?.static ?? statics.length;
    deviceSummary.total = ov.summary?.total ?? grpc.length + statics.length;
    // “已连接设备”把两种接入方式都算上
    stats.deviceCount = deviceSummary.total;

    // 资源统计
    const resCounts = [
      { label: t('composables.useciresource.plan'), value: ((cpRes as any)?.data || []).length, color: "#4CAF50" },
      { label: t('components.home.quickstartupguide.timeLayout'), value: ((tlRes as any)?.data || []).length, color: "#2196F3" },
      { label: t('components.home.quickstartupguide.subjects'), value: ((sjRes as any)?.data || []).length, color: "#FF9800" },
      { label: t('composables.useciresource.policy'), value: ((polRes as any)?.data || []).length, color: "#9C27B0" },
    ];
    const max = Math.max(...resCounts.map((r) => r.value), 1);
    resourceBars.value = resCounts.map((r) => ({
      ...r,
      pct: Math.round((r.value / max) * 100),
    }));

    // 最近活跃：把集控设备与静态设备按最后活跃时间合并排序
    const merged = [
      ...grpc.map((d: any) => ({
        key: `grpc:${d.cuid}`,
        mode: "grpc" as const,
        label: d.className || d.identity || d.cuid,
        title: t('pages.index.classTitle', { name: d.className || "—", identity: d.identity || "—", mac: d.mac || "—" }),
        online: !!d.online,
        ts: d.lastSeen ? new Date(d.lastSeen).getTime() : 0,
        time: fmtTime(d.lastSeen),
      })),
      ...statics.map((d: any) => ({
        key: `static:${d.ip}`,
        mode: "static" as const,
        label: d.className ? `${d.className} · ${d.ip}` : d.ip,
        title: t('pages.index.ipTitle', { ip: d.ip, path: d.lastPath || "—", count: d.requestCount ?? 0 }),
        online: false,
        ts: d.lastSeen ? new Date(d.lastSeen).getTime() : 0,
        time: fmtTime(d.lastSeen),
      })),
    ].sort((a, b) => b.ts - a.ts);

    recentActivity.value = merged.slice(0, 8);
  } catch {
    // 静默
  }
});
</script>

<style scoped>
/* 考试安排入口卡片：用品牌色描边 + 淡底，和普通统计卡区分开 */
.exam-entry {
  border-radius: var(--mi-radius-lg);
  border: 1px solid var(--mi-brand);
  background: var(--mi-brand-light);
}
.exam-entry :deep(.el-card__body) {
  padding: 16px 20px;
}
.exam-entry-icon {
  width: 40px;
  height: 40px;
  flex: none;
  border-radius: 12px;
  display: flex;
  align-items: center;
  justify-content: center;
  background: linear-gradient(135deg, #a6c2f7 0%, #859bc6 100%);
}
.stat-card {
  border-radius: var(--mi-radius-lg);
}
.stat-card :deep(.el-card__body) {
  padding: 20px;
}
.stat-icon {
  width: 44px;
  height: 44px;
  border-radius: 12px;
  display: flex;
  align-items: center;
  justify-content: center;
  box-shadow: var(--mi-shadow-sm);
}
/* 平台概览：一条横向数据带，数字为主、标签次之 */
.platform-band {
  border-radius: var(--mi-radius-lg);
  background: var(--mi-brand-light);
  border: 1px solid var(--el-border-color-lighter);
}
.platform-band :deep(.el-card__body) {
  padding: 16px 20px 18px;
}
.pb-head {
  display: flex;
  align-items: baseline;
  gap: 10px;
  margin-bottom: 14px;
}
.pb-grid {
  display: grid;
  grid-template-columns: repeat(5, minmax(0, 1fr));
  gap: 12px;
}
.pb-item {
  min-width: 0;
  padding-left: 12px;
  border-left: 1px solid var(--el-border-color-lighter);
}
.pb-item:first-child {
  padding-left: 0;
  border-left: none;
}
.pb-value {
  font-size: 24px;
  font-weight: 700;
  line-height: 1.15;
  font-variant-numeric: tabular-nums;
}
.pb-label {
  font-size: 12px;
  color: var(--el-text-color-regular);
  margin-top: 2px;
}
.pb-hint {
  font-size: 11px;
  color: var(--el-text-color-placeholder);
  margin-top: 4px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
@media (max-width: 768px) {
  .pb-grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 14px 12px;
  }
  .pb-item:nth-child(odd) {
    padding-left: 0;
    border-left: none;
  }
  .pb-value {
    font-size: 20px;
  }
}

/* 页头：标题与快捷入口同排，省掉「考试安排」那整行卡片 */
.page-head {
  display: flex;
  align-items: flex-end;
  justify-content: space-between;
  gap: 16px;
  margin-bottom: 18px;
}
.page-head-actions {
  display: flex;
  gap: 8px;
  flex: none;
}
@media (max-width: 768px) {
  .page-head {
    flex-direction: column;
    align-items: flex-start;
  }
}

/* 待处理清单 */
.todo-list {
  display: flex;
  flex-direction: column;
}
.todo-row {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 10px 6px;
  border-radius: 10px;
  cursor: pointer;
  transition: background 0.15s;
  border-bottom: 1px solid var(--el-border-color-extra-light);
}
.todo-row:last-child {
  border-bottom: none;
}
.todo-row:hover {
  background: var(--mi-brand-light);
}
.todo-dot {
  width: 8px;
  height: 8px;
  border-radius: 50%;
  flex: none;
}
.todo-dot.warn {
  background: #f59e0b;
}
.todo-dot.info {
  background: #409eff;
}
.todo-dot.danger {
  background: #f56c6c;
}
.todo-title {
  font-size: 14px;
  line-height: 1.4;
}
.todo-desc {
  font-size: 12px;
  color: var(--el-text-color-secondary);
  margin-top: 2px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.todo-go {
  color: var(--el-text-color-placeholder);
  flex: none;
}
.todo-empty {
  display: flex;
  align-items: center;
  gap: 8px;
  color: var(--el-text-color-secondary);
  font-size: 13px;
  padding: 18px 6px;
}

/* 概况：2×2 网格 + 一行全站 */
.ov-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 14px 12px;
}
.ov-item {
  min-width: 0;
}
.ov-value {
  font-size: 24px;
  font-weight: 600;
  line-height: 1.2;
  font-variant-numeric: tabular-nums;
}
.ov-label {
  font-size: 12px;
  color: var(--el-text-color-secondary);
  margin-top: 2px;
}
.ov-hint {
  font-size: 11px;
  color: var(--el-text-color-placeholder);
  margin-top: 2px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.ov-platform {
  margin-top: 14px;
  padding-top: 12px;
  border-top: 1px solid var(--el-border-color-extra-light);
  font-size: 12px;
  color: var(--el-text-color-secondary);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
</style>
