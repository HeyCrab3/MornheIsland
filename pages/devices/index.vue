<template>
  <div>
    <div class="flex items-center justify-between mb-5 flex-wrap gap-3">
      <div>
        <h1 class="text-2xl font-semibold mb-1">{{ $t('sidebar.items.devices') }}</h1>
        <p class="text-sm text-gray-500">
          {{ $t('pages.devices.extra.pageDesc') }}
        </p>
      </div>
      <div class="flex items-center gap-2 flex-wrap">
        <el-radio-group v-model="mode">
          <el-radio-button value="all">{{ $t('pages.devices.extra.all') }}</el-radio-button>
          <el-radio-button value="grpc">{{ $t('dashboard.grpc') }}</el-radio-button>
          <el-radio-button value="static">{{ $t('dashboard.static') }}</el-radio-button>
          <!-- （2026-12-12 21:12）Class Widgets 2 走 HTTP 轮询，指令与 CI 完全不同，单独一档 -->
          <el-radio-button value="cw2">CW2</el-radio-button>
        </el-radio-group>
        <el-button :loading="loading" @click="fetchAll">
          <el-icon class="mr-1"><Refresh /></el-icon>{{ $t('pages.devices.extra.refresh') }}
        </el-button>
      </div>
    </div>

    <!-- 统计 -->
    <el-row :gutter="16" class="mb-2">
      <el-col :xs="12" :sm="6">
        <el-card shadow="hover" class="stat-card mb-4">
          <div class="text-xs text-gray-400 mb-1">{{ $t('pages.devices.extra.totalDevices') }}</div>
          <div class="text-2xl font-bold">{{ summary.total }}</div>
        </el-card>
      </el-col>
      <el-col :xs="12" :sm="6">
        <el-card shadow="hover" class="stat-card mb-4" data-tour="dev-online">
          <div class="text-xs text-gray-400 mb-1">{{ $t('pages.devices.extra.grpcOnline') }}</div>
          <div class="text-2xl font-bold" style="color: #34d399">{{ summary.grpcOnline }}</div>
        </el-card>
      </el-col>
      <el-col :xs="12" :sm="6">
        <el-card shadow="hover" class="stat-card mb-4">
          <div class="text-xs text-gray-400 mb-1">{{ $t('pages.devices.extra.staticDevices') }}</div>
          <div class="text-2xl font-bold text-gray-500">{{ summary.static }}</div>
        </el-card>
      </el-col>
      <el-col :xs="12" :sm="4">
        <el-card shadow="hover" class="stat-card mb-4">
          <div class="text-xs text-gray-400 mb-1">{{ $t('pages.devices.extra.cw2Online') }}</div>
          <div class="text-2xl font-bold" style="color: #a78bfa">
            {{ summary.ccOnline ?? 0 }}<span class="text-sm text-gray-400 font-normal"> / {{ summary.cc ?? 0 }}</span>
          </div>
        </el-card>
      </el-col>
      <el-col :xs="12" :sm="4">
        <el-card shadow="hover" class="stat-card mb-4">
          <div class="text-xs text-gray-400 mb-1">{{ $t('pages.devices.extra.coveredClasses') }}</div>
          <div class="text-2xl font-bold">{{ classCount }}</div>
        </el-card>
      </el-col>
    </el-row>

    <div v-loading="loading" class="min-h-40">
      <template v-if="visibleGrpc.length">
        <div v-if="mode === 'all'" class="text-xs text-gray-400 mb-2">
          {{ $t('dashboard.grpc') }}（gRPC）· {{ visibleGrpc.length }} {{ $t('pages.devices.extra.unit') }}，{{ $t('pages.devices.extra.grpcHint') }}
        </div>

        <!-- 批量操作条 -->
        <div class="flex items-center flex-wrap gap-2 mb-3 px-3 py-2 rounded-lg batch-bar">
          <el-checkbox
            :model-value="allOnlineSelected"
            :indeterminate="someSelected"
            :disabled="!onlineCuids.length"
            @change="toggleSelectAll"
          >
            {{ $t('pages.devices.extra.selectAllOnline') }}（{{ onlineCuids.length }} {{ $t('pages.devices.extra.unit') }}）
          </el-checkbox>
          <span class="text-xs text-gray-400">{{ $t('pages.devices.extra.selectedCount') }} {{ selectedCuids.length }} {{ $t('pages.devices.extra.unit') }}</span>
          <el-button
            size="small"
            type="primary"
            :disabled="!selectedCuids.length"
            @click="openNotifyBatch"
          >
            {{ $t('pages.schools.id.batchPushNotification') }}
          </el-button>
          <el-button size="small" text :disabled="!selectedCuids.length" @click="selectedCuids = []">
            {{ $t('pages.devices.extra.clearSelection') }}
          </el-button>
        </div>

        <div class="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4 mb-4" data-tour="dev-list">
          <el-card
            v-for="d in visibleGrpc"
            :key="d.cuid"
            shadow="hover"
            class="device-card"
            :class="{ 'is-selected': selectedCuids.includes(d.cuid) }"
          >
            <div class="flex items-center gap-3">
              <el-checkbox
                :model-value="selectedCuids.includes(d.cuid)"
                :disabled="!d.online"
                class="shrink-0"
                @change="toggleSelect(d.cuid)"
                @click.stop
              />
              <div class="device-icon" :class="{ online: d.online }">
                <el-icon :size="20"><Monitor /></el-icon>
              </div>
              <div class="flex-1 min-w-0">
                <div class="font-semibold truncate flex items-center gap-1.5">
                  <span class="truncate">{{ d.className || d.identity || $t('pages.devices.unnamedDevice') }}</span>
                  <el-tooltip
                    v-if="d.drift"
                    placement="top"
                    :content="$t('pages.devices.classIdentityMismatch')"
                  >
                    <el-tag size="small" type="warning" effect="plain" class="shrink-0">{{ $t('pages.devices.extra.pendingOwnership') }}</el-tag>
                  </el-tooltip>
                </div>
                <!-- （2026-12-06 01:22）CUID 那一行右侧给出设备详情入口 -->
                <div class="text-xs text-gray-400 font-mono flex items-center gap-2 min-w-0">
                  <span class="truncate">{{ d.cuid }}</span>
                  <NuxtLink
                    data-tour="dev-detail"
                    :to="`/devices/${d.cuid}`"
                    class="font-sans shrink-0 text-blue-500 hover:underline"
                  >{{ $t('pages.devices.detail.title') }} ›</NuxtLink>
                </div>
              </div>
              <span class="status-dot" :class="{ online: d.online }" :title="d.online ? $t('dashboard.online') : $t('dashboard.offline')" />
            </div>

            <div class="mt-3 space-y-1 text-xs text-gray-500">
              <div class="flex justify-between gap-2">
                <span>{{ $t('pages.devices.extra.classIdentity') }}</span><span class="font-mono">{{ d.identity || '—' }}</span>
              </div>
              <div class="flex justify-between gap-2">
                <span>MAC</span><span class="font-mono truncate">{{ d.mac || '—' }}</span>
              </div>
              <div class="flex justify-between gap-2">
                <span>{{ $t('pages.devices.extra.lastSeen') }}</span><span>{{ formatTime(d.lastSeen) }}</span>
              </div>
              <div class="flex justify-between gap-2 items-center">
                <span>{{ $t('pages.devices.extra.pluginsInstalled') }}</span>
                <span
                  v-if="d.plugins?.length"
                  class="cursor-pointer underline decoration-dotted"
                  @click="togglePlugins(d.cuid)"
                >
                  {{ d.plugins.length }} {{ $t('pages.devices.extra.unitItem') }} {{ expandedPlugins === d.cuid ? '▲' : '▼' }}
                </span>
                <span v-else>{{ d.pluginsUpdatedAt ? $t('pages.devices.zeroCount') : $t('pages.devices.notCollected') }}</span>
              </div>
              <div v-if="d.pluginsUpdatedAt" class="flex justify-between gap-2">
                <span>{{ $t('pages.devices.extra.pluginsCollectedAt') }}</span><span>{{ formatTime(d.pluginsUpdatedAt) }}</span>
              </div>
              <div v-if="expandedPlugins === d.cuid" class="pl-2 pt-1 space-y-0.5">
                <div
                  v-for="id in d.plugins"
                  :key="id"
                  class="font-mono text-[11px] text-gray-400 truncate"
                  :title="id"
                >
                  {{ id }}
                </div>
              </div>
            </div>

            <div class="mt-3 pt-3 border-t border-neutral-200 dark:border-neutral-700 flex items-center gap-1.5 flex-wrap">
              <el-button size="small" :disabled="!d.online" @click="openNotify(d)">{{ $t('pages.devices.extra.pushNotification') }}</el-button>
              <el-button size="small" :disabled="!d.online" @click="sendDataUpdated(d)">{{ $t('pages.devices.extra.refreshData') }}</el-button>
              <el-button size="small" :disabled="!d.online" :loading="refreshingCuid === d.cuid" @click="refreshPlugins(d)">
                {{ $t('pages.devices.extra.refreshPlugins') }}
              </el-button>
              <el-button size="small" text type="danger" :disabled="!d.online" @click="confirmRestart(d)">{{ $t('pages.devices.restart') }}</el-button>
            </div>
          </el-card>
        </div>
      </template>

      <template v-if="visibleStatic.length">
        <div v-if="mode === 'all'" class="text-xs text-gray-400 mb-2 flex flex-wrap items-center gap-x-2">
          <span>{{ $t('pages.devices.extra.staticConfig') }} · {{ visibleStatic.length }} {{ $t('pages.devices.extra.unit') }}（{{ $t('pages.devices.extra.staticHint') }}）</span>
          <el-button
            v-if="visibleStatic.length"
            text
            size="small"
            type="danger"
            :loading="staticBusy === '__all__'"
            @click="ignoreAllStatic"
          >
            {{ $t('pages.devices.extra.ignoreAllStatic') }}
          </el-button>
        </div>
        <el-alert
          v-if="mode === 'static'"
          type="info"
          :closable="false"
          show-icon
          class="mb-3"
          :title="$t('pages.devices.staticModePolling')"
          :description="$t('pages.devices.unregisteredClientHint')"
        />
        <div v-if="mode === 'static' && visibleStatic.length" class="flex justify-end -mt-1 mb-2">
          <el-button text size="small" type="danger" :loading="staticBusy === '__all__'" @click="ignoreAllStatic">
            {{ $t('pages.devices.extra.ignoreAllStatic') }}
          </el-button>
        </div>
        <div class="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          <el-card v-for="d in visibleStatic" :key="d.ip" shadow="hover" class="device-card">
            <div class="flex items-center gap-3">
              <div class="device-icon">
                <el-icon :size="20"><Monitor /></el-icon>
              </div>
              <div class="flex-1 min-w-0">
                <div class="font-semibold truncate">{{ d.className || $t('pages.devices.unrecognizedClass') }}</div>
                <div class="text-xs text-gray-400 font-mono truncate">{{ d.ip }}</div>
              </div>
              <el-tag size="small" type="info" effect="plain">{{ $t('dashboard.static') }}</el-tag>
            </div>

            <div class="mt-3 space-y-1 text-xs text-gray-500">
              <div class="flex justify-between gap-2">
                <span>{{ $t('pages.devices.extra.classIdentity') }}</span><span class="font-mono">{{ d.identity || '—' }}</span>
              </div>
              <div class="flex justify-between gap-2">
                <span>{{ $t('pages.devices.extra.lastSeen') }}</span><span>{{ formatTime(d.lastSeen) }}</span>
              </div>
              <div class="flex justify-between gap-2">
                <span>{{ $t('pages.devices.extra.requestsTotal') }}</span><span>{{ d.requestCount ?? 0 }} {{ $t('pages.devices.extra.times') }}</span>
              </div>
              <div class="flex justify-between gap-2">
                <span>{{ $t('pages.devices.extra.lastRequest') }}</span>
                <span class="font-mono truncate" :title="d.lastPath">{{ shortPath(d.lastPath) }}</span>
              </div>
            </div>
            <!-- （2026-12-25 18:50）静态设备大多是切到 gRPC 前的历史请求残留，允许从本账号列表移除 -->
            <div class="mt-2 flex justify-end">
              <el-button size="small" text type="danger" :loading="staticBusy === d.ip" @click="ignoreStatic(d)">
                {{ $t('pages.devices.extra.ignoreStatic') }}
              </el-button>
            </div>
          </el-card>
        </div>
      </template>

      <!-- （2026-12-25 18:52）有已移除的静态设备时始终给一个恢复入口（列表清空后也要能找到） -->
      <div
        v-if="(mode === 'all' || mode === 'static') && summary.staticIgnored"
        class="text-xs text-gray-400 mb-3 flex flex-wrap items-center gap-x-2"
      >
        <span>{{ $t('pages.devices.extra.staticIgnoredHint', { count: summary.staticIgnored }) }}</span>
        <el-button text size="small" :loading="staticBusy === '__restore__'" @click="restoreIgnoredStatic">
          {{ $t('pages.devices.extra.restoreIgnored') }}
        </el-button>
      </div>

      <!-- （2026-12-12 21:14）Class Widgets 2：HTTP 轮询设备，指令集与 CI 不同 -->
      <template v-if="visibleCc.length">
        <div v-if="mode === 'all'" class="text-xs text-gray-400 mb-2 mt-2">
          Class Widgets 2 · {{ visibleCc.length }} {{ $t('pages.devices.extra.unit') }}（{{ $t('pages.devices.extra.cw2Hint') }}）
        </div>
        <el-alert
          v-if="mode === 'cw2'"
          type="info"
          :closable="false"
          show-icon
          class="mb-3"
          :title="$t('pages.devices.extra.cw2ModeTitle')"
          :description="$t('pages.devices.extra.cw2ModeDesc')"
        />
        <div class="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4 mb-4">
          <el-card v-for="d in visibleCc" :key="d.id" shadow="hover" class="device-card">
            <div class="flex items-center gap-3">
              <div class="device-icon">
                <el-icon :size="20"><Platform /></el-icon>
              </div>
              <div class="flex-1 min-w-0">
                <div class="font-semibold truncate">{{ d.name || $t('pages.devices.extra.unnamedDevice') }}</div>
                <div class="text-xs text-gray-400 truncate">{{ d.className || '—' }}</div>
              </div>
              <el-tag size="small" effect="dark" style="background: #7c3aed; border-color: #7c3aed">CW2</el-tag>
            </div>

            <div class="mt-3 space-y-1 text-xs text-gray-500">
              <div class="flex justify-between gap-2">
                <span>{{ $t('pages.devices.extra.cw2Status') }}</span>
                <span>
                  <el-tag v-if="d.revoked" size="small" type="danger" effect="plain">{{ $t('pages.devices.extra.cw2Revoked') }}</el-tag>
                  <el-tag v-else-if="d.online" size="small" type="success" effect="plain">{{ $t('pages.devices.extra.online') }}</el-tag>
                  <el-tag v-else size="small" type="info" effect="plain">{{ $t('pages.devices.extra.offline') }}</el-tag>
                </span>
              </div>
              <div class="flex justify-between gap-2">
                <span>{{ $t('pages.devices.extra.lastSeen') }}</span><span>{{ d.lastSeen ? formatTime(d.lastSeen) : '—' }}</span>
              </div>
              <div class="flex justify-between gap-2">
                <span>{{ $t('pages.devices.extra.installationId') }}</span>
                <span class="font-mono truncate" :title="d.installationId">{{ shortId(d.installationId) }}</span>
              </div>
              <div class="flex justify-between gap-2">
                <span>{{ $t('pages.devices.extra.cw2Versions') }}</span>
                <span class="font-mono">{{ d.appVersion || '—' }} / {{ d.pluginVersion || '—' }}</span>
              </div>
              <div class="flex justify-between gap-2">
                <span>{{ $t('pages.devices.extra.cw2Revisions') }}</span>
                <span class="font-mono">{{ d.scheduleRevision }} / {{ d.policyRevision }}</span>
              </div>
              <div v-if="d.lastError" class="flex justify-between gap-2">
                <span>{{ $t('pages.devices.extra.cw2LastError') }}</span>
                <span class="truncate" style="color: #f87171" :title="d.lastError">{{ d.lastError }}</span>
              </div>
            </div>

            <div class="mt-3 flex flex-wrap gap-1">
              <el-button size="small" :disabled="!d.online" :loading="ccBusy === d.id + ':refresh'" @click="ccCommand(d, 'refresh_status')">
                {{ $t('pages.devices.extra.cw2Refresh') }}
              </el-button>
              <el-button size="small" :disabled="!d.online" :loading="ccBusy === d.id + ':diag'" @click="ccCommand(d, 'upload_diagnostics')">
                {{ $t('pages.devices.extra.cw2Diagnostics') }}
              </el-button>
              <el-button size="small" :disabled="!d.online" @click="ccCustom(d)">
                {{ $t('pages.devices.extra.cw2Custom') }}
              </el-button>
              <el-button size="small" text type="danger" :disabled="!d.online" @click="confirmCcRestart(d)">
                {{ $t('pages.devices.restart') }}
              </el-button>
              <el-button size="small" text type="danger" :disabled="d.revoked" @click="confirmCcRevoke(d)">
                {{ $t('pages.devices.extra.unpair') }}
              </el-button>
            </div>
          </el-card>
        </div>
      </template>

      <el-empty
        v-if="!visibleGrpc.length && !visibleStatic.length && !visibleCc.length"
        :image-size="100"
        :description="mode === 'cw2'
          ? $t('pages.devices.extra.emptyCw2')
          : mode === 'static'
          ? $t('pages.devices.extra.emptyStatic')
          : mode === 'grpc'
            ? $t('pages.devices.extra.emptyGrpc')
            : $t('pages.devices.extra.emptyAll')"
      />
    </div>

    <!-- 推送通知 -->
    <ResponsiveDrawer
      v-model:open="notifyVisible"
      :title="
        notifyBatch?.length
          ? $t('pages.devices.extra.notifyBatchTitle', { count: notifyBatch.length })
          : $t('pages.devices.extra.notifyTargetTitle', { target: notifyTarget?.className || notifyTarget?.identity || '' })
      "
    >
      <el-form label-position="top" class="py-2">
        <el-form-item :label="$t('pages.devices.notificationContent')" required>
          <el-input
            v-model="notifyForm.messageContent"
            type="textarea"
            :rows="3"
            :placeholder="$t('pages.devices.notificationExample')"
          />
        </el-form-item>
        <el-form-item :label="$t('pages.devices.topMaskTextOptional')">
          <el-input v-model="notifyForm.messageMask" :placeholder="$t('pages.devices.defaultMaskText')" />
        </el-form-item>
        <div class="flex flex-wrap gap-4 text-sm">
          <el-checkbox v-model="notifyForm.isEmergency">{{ $t('pages.devices.extra.emergency') }}</el-checkbox>
          <el-checkbox v-model="notifyForm.isSpeechEnabled">{{ $t('pages.devices.extra.speech') }}</el-checkbox>
        </div>
        <div class="flex gap-4 mt-3">
          <el-form-item :label="$t('pages.devices.displayDurationSeconds')" class="flex-1">
            <el-input-number v-model="notifyForm.durationSeconds" :min="0" :max="600" class="w-full" />
          </el-form-item>
          <el-form-item :label="$t('pages.devices.repeatCount')" class="flex-1">
            <el-input-number v-model="notifyForm.repeatCounts" :min="1" :max="20" class="w-full" />
          </el-form-item>
        </div>
      </el-form>
      <template #footer>
        <el-button @click="notifyVisible = false">{{ $t('reauth.cancel') }}</el-button>
        <el-button type="primary" :loading="notifySending" @click="sendNotify">{{ $t('pages.devices.extra.send') }}</el-button>
      </template>
    </ResponsiveDrawer>

    <!-- 通用确认框 -->
    <AlertDialog v-model:open="confirmOpen">
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>{{ confirmState.title }}</AlertDialogTitle>
          <AlertDialogDescription>{{ confirmState.description }}</AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>{{ $t('reauth.cancel') }}</AlertDialogCancel>
          <AlertDialogAction
            class="bg-destructive text-destructive-foreground hover:bg-destructive/90"
            @click="runConfirm"
          >
            {{ confirmState.confirmText }}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  </div>
</template>

<script setup lang="ts">
import { Monitor, Platform, Refresh } from "@element-plus/icons-vue";
import { isDemoTour, DEMO_DEVICES } from "@/composables/useTour";
import ResponsiveDrawer from "@/components/ui/ResponsiveDrawer.vue";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";

const { t } = useI18n();
definePageMeta({ protected: true, title: "pageTitle.devices" });

const loading = ref(false);
const clients = ref<any[]>([]);
const staticDevices = ref<any[]>([]);
/** （2026-12-12 21:16）Class Widgets 2 设备与 CI 设备同页展示，但指令完全不同 */
const ccDevices = ref<any[]>([]);
const summary = reactive({ total: 0, grpc: 0, grpcOnline: 0, static: 0, staticIgnored: 0, classes: 0, cc: 0, ccOnline: 0 });

/** 三种接入方式并存，用这个切换看哪一类 */
const mode = ref<"all" | "grpc" | "static" | "cw2">("all");
const demoActive = computed(() => isDemoTour("devices"));
const visibleGrpc = computed(() => {
  const base = mode.value === "static" || mode.value === "cw2" ? [] : clients.value;
  return demoActive.value ? [...DEMO_DEVICES, ...base] : base;
});
const visibleStatic = computed(() =>
  mode.value === "grpc" || mode.value === "cw2" ? [] : staticDevices.value,
);
const visibleCc = computed(() => (mode.value === "all" || mode.value === "cw2" ? ccDevices.value : []));

const classCount = computed(
  () => new Set(clients.value.map((c) => c.identity).filter(Boolean)).size,
);

/** 导览期间统计也补上示例三台的数字，否则顶上全是 0，讲不通 */
watch(demoActive, (on) => {
  if (on) {
    summary.total = Math.max(summary.total, 3);
    summary.grpc = Math.max(summary.grpc, 3);
    summary.grpcOnline = Math.max(summary.grpcOnline, 2);
    summary.classes = Math.max(summary.classes, 3);
  } else {
    fetchAll();
  }
});

function auth() {
  return { Authorization: `Bearer ${localStorage.getItem("token")}` };
}

function formatTime(ts: number | string): string {
  if (!ts) return "-";
  return new Date(ts).toLocaleString();
}

/** 静态设备只知道它最后拉的是哪个端点，截短了显示 */
function shortPath(p: string): string {
  if (!p) return "—";
  return p.replace(/^\/v1\/ci\//, "").replace(/\.json$/, "");
}

async function fetchAll() {
  loading.value = true;
  try {
    const res: any = await $fetch("/api/v1/console/ci/device-overview", { headers: auth() });
    const d = res.data || {};
    clients.value = d.grpc || [];
    staticDevices.value = d.static || [];
    ccDevices.value = d.cc || [];
    Object.assign(summary, d.summary || {});
  } catch {
    /* 静默 */
  } finally {
    loading.value = false;
  }
}

/**
 * （2026-12-25 18:56）静态设备「移除 / 恢复」。
 *
 * 这些设备多数是切到集控（gRPC）之前来拉过静态清单的旧 IP，request_log 里会一直留着。
 * 移除只是往本账号的忽略名单里记一笔（后端 ci_static_device_ignores），不删历史日志。
 */
const staticBusy = ref("");

async function ignoreStatic(d: any) {
  try {
    await ElMessageBox.confirm(t("pages.devices.extra.ignoreStaticConfirm", { ip: d.ip }), t("pages.devices.extra.ignoreStaticTitle"), {
      type: "warning",
      confirmButtonText: t("pages.devices.extra.ignoreStatic"),
      cancelButtonText: t("reauth.cancel"),
    });
  } catch {
    return;
  }
  staticBusy.value = d.ip;
  try {
    const res: any = await $fetch("/api/v1/console/ci/static-devices/ignore", {
      method: "POST",
      headers: auth(),
      body: { ip: d.ip },
    });
    if (res?.code !== 0) throw new Error(res?.msg || "");
    ElMessage.success(t("pages.devices.extra.ignoreStaticDone"));
    await fetchAll();
  } catch (e: any) {
    ElMessage.error(e?.data?.msg || e?.message || t("pages.devices.extra.staticOpFailed"));
  } finally {
    staticBusy.value = "";
  }
}

async function ignoreAllStatic() {
  const count = visibleStatic.value.length;
  if (!count) return;
  try {
    await ElMessageBox.confirm(t("pages.devices.extra.ignoreAllConfirm", { count }), t("pages.devices.extra.ignoreAllTitle"), {
      type: "warning",
      confirmButtonText: t("pages.devices.extra.ignoreAllStatic"),
      cancelButtonText: t("reauth.cancel"),
    });
  } catch {
    return;
  }
  staticBusy.value = "__all__";
  try {
    const res: any = await $fetch("/api/v1/console/ci/static-devices/ignore-all", {
      method: "POST",
      headers: auth(),
      body: {},
    });
    if (res?.code !== 0) throw new Error(res?.msg || "");
    ElMessage.success(t("pages.devices.extra.ignoreAllDone", { count: res?.data?.ignored ?? count }));
    await fetchAll();
  } catch (e: any) {
    ElMessage.error(e?.data?.msg || e?.message || t("pages.devices.extra.staticOpFailed"));
  } finally {
    staticBusy.value = "";
  }
}

async function restoreIgnoredStatic() {
  try {
    await ElMessageBox.confirm(t("pages.devices.extra.restoreStaticConfirm"), t("pages.devices.extra.restoreStaticTitle"), {
      type: "info",
      confirmButtonText: t("pages.devices.extra.restoreIgnored"),
      cancelButtonText: t("reauth.cancel"),
    });
  } catch {
    return;
  }
  staticBusy.value = "__restore__";
  try {
    const res: any = await $fetch("/api/v1/console/ci/static-devices/unignore-all", {
      method: "POST",
      headers: auth(),
      body: {},
    });
    if (res?.code !== 0) throw new Error(res?.msg || "");
    ElMessage.success(t("pages.devices.extra.restoreStaticDone", { count: res?.data?.restored ?? summary.staticIgnored }));
    await fetchAll();
  } catch (e: any) {
    ElMessage.error(e?.data?.msg || e?.message || t("pages.devices.extra.staticOpFailed"));
  } finally {
    staticBusy.value = "";
  }
}

// ── Class Widgets 2（HTTP 轮询，指令集与 CI 不同）──
const ccBusy = ref("");

/** installationId / 设备 id 太长，卡片里只显示头尾 */
function shortId(v: string): string {
  const s = String(v || "");
  if (!s) return "—";
  if (s.length <= 16) return s;
  return `${s.slice(0, 8)}…${s.slice(-4)}`;
}

/**
 * （2026-12-12 21:20）CW2 命令一律进 cc_commands 队列，由设备下次 sync 拉走。
 * 这里只做「投递」，是否执行要看设备回执，所以提示语是"已排队"而不是"已执行"。
 */
async function ccCommand(d: any, type: string, payload: any = {}) {
  ccBusy.value = `${d.id}:${type === "upload_diagnostics" ? "diag" : type === "refresh_status" ? "refresh" : "custom"}`;
  try {
    const res: any = await $fetch("/api/v1/console/ci/central/commands", {
      method: "POST",
      headers: auth(),
      body: { deviceId: d.id, type, payload, expiresInSeconds: 600 },
    });
    if (res?.code !== 0) throw new Error(res?.msg || "发送失败");
    ElMessage.success(t("pages.devices.extra.cw2Queued"));
  } catch (e: any) {
    ElMessage.error(e?.data?.msg || e?.message || t("pages.devices.extra.cw2SendFailed"));
  } finally {
    ccBusy.value = "";
  }
}

/** 自由命令：CW2 的 payload 结构由客户端插件定义，这里给个模板让人自己填 */
async function ccCustom(d: any) {
  let raw = "";
  try {
    const r = await ElMessageBox.prompt(t("pages.devices.extra.cw2CustomTip"), t("pages.devices.extra.cw2CustomTitle"), {
      inputType: "textarea",
      inputValue: '{\n  "type": "show_notification",\n  "payload": {}\n}',
      confirmButtonText: t("pages.devices.extra.send"),
      cancelButtonText: t("reauth.cancel"),
    });
    raw = String(r.value || "").trim();
  } catch {
    return;
  }
  let parsed: any;
  try {
    parsed = JSON.parse(raw);
  } catch {
    ElMessage.error(t("pages.devices.extra.cw2InvalidJson"));
    return;
  }
  const type = String(parsed?.type || "").trim();
  if (!type) {
    ElMessage.error(t("pages.devices.extra.cw2InvalidJson"));
    return;
  }
  await ccCommand(d, type, parsed?.payload || {});
}

function confirmCcRestart(d: any) {
  ElMessageBox.confirm(
    t("pages.devices.extra.cw2RestartConfirm", { name: d.name || d.className || "" }),
    t("pages.devices.restart"),
    { type: "warning", confirmButtonText: t("pages.devices.restart"), cancelButtonText: t("reauth.cancel") },
  )
    .then(() => ccCommand(d, "restart_app"))
    .catch(() => {});
}

async function confirmCcRevoke(d: any) {
  try {
    await ElMessageBox.confirm(
      t("pages.devices.extra.cw2RevokeConfirm", { name: d.name || d.className || "" }),
      t("pages.devices.extra.unpair"),
      { type: "warning", confirmButtonText: t("pages.devices.extra.unpair"), cancelButtonText: t("reauth.cancel") },
    );
  } catch {
    return;
  }
  try {
    const res: any = await $fetch(`/api/v1/console/ci/central/devices/${d.id}/revoke`, {
      method: "POST",
      headers: auth(),
    });
    if (res?.code !== 0) throw new Error(res?.msg || "解绑失败");
    ElMessage.success(t("pages.devices.extra.cw2RevokedDone"));
    await fetchAll();
  } catch (e: any) {
    ElMessage.error(e?.data?.msg || e?.message || t("pages.devices.extra.cw2SendFailed"));
  }
}

// ── 推送通知（单个 / 批量）──
const notifyVisible = ref(false);
const notifySending = ref(false);
const notifyTarget = ref<any>(null);
/** 批量模式下要推送的 cuid 列表；null 表示单台模式 */
const notifyBatch = ref<string[] | null>(null);
const notifyForm = reactive({
  messageContent: "",
  messageMask: "",
  isEmergency: false,
  isSpeechEnabled: false,
  durationSeconds: 5,
  repeatCounts: 1,
});

// ── 批量选择 ──
const selectedCuids = ref<string[]>([]);
const onlineCuids = computed<string[]>(() =>
  (visibleGrpc.value || []).filter((d: any) => d.online).map((d: any) => d.cuid),
);
const allOnlineSelected = computed(
  () => onlineCuids.value.length > 0 && onlineCuids.value.every((c) => selectedCuids.value.includes(c)),
);
const someSelected = computed(() => selectedCuids.value.length > 0 && !allOnlineSelected.value);

function toggleSelect(cuid: string) {
  const i = selectedCuids.value.indexOf(cuid);
  if (i >= 0) selectedCuids.value.splice(i, 1);
  else selectedCuids.value.push(cuid);
}

function toggleSelectAll(checked: any) {
  selectedCuids.value = checked ? [...onlineCuids.value] : [];
}

function resetNotifyForm() {
  notifyForm.messageContent = "";
  notifyForm.messageMask = "";
  notifyForm.isEmergency = false;
  notifyForm.isSpeechEnabled = false;
  notifyForm.durationSeconds = 5;
  notifyForm.repeatCounts = 1;
}

function openNotify(d: any) {
  notifyBatch.value = null;
  notifyTarget.value = d;
  resetNotifyForm();
  notifyVisible.value = true;
}

function openNotifyBatch() {
  if (!selectedCuids.value.length) return ElMessage.warning(t('pages.devices.selectDevicesFirst'));
  notifyTarget.value = null;
  notifyBatch.value = [...selectedCuids.value];
  resetNotifyForm();
  notifyVisible.value = true;
}

async function sendNotify() {
  if (!notifyForm.messageContent.trim()) return ElMessage.warning(t('pages.devices.enterNotificationContent'));
  const batch = notifyBatch.value;
  const body: any = batch?.length
    ? { cuids: batch, ...notifyForm }
    : { cuid: notifyTarget.value?.cuid, ...notifyForm };

  notifySending.value = true;
  try {
    const res: any = await $fetch("/api/v1/console/ci/grpc/notification", {
      method: "POST",
      headers: auth(),
      body,
    });
    const sent = res.data?.sent ?? 0;
    if (res.data?.rejected?.length) {
      ElMessage.warning(t('pages.devices.extra.notifyPartiallyRejected', { sent, rejected: res.data.rejected.length }));
    } else {
      ElMessage.success(t('pages.devices.extra.notifySent', { sent }));
    }
    notifyVisible.value = false;
    if (batch?.length) selectedCuids.value = [];
  } catch (e: any) {
    ElMessage.error(e?.response?._data?.msg || t('pages.devices.pushFailed'));
  } finally {
    notifySending.value = false;
  }
}

async function sendDataUpdated(d: any) {
  try {
    const res: any = await $fetch("/api/v1/console/ci/grpc/data-updated", {
      method: "POST",
      headers: auth(),
      body: { cuid: d.cuid },
    });
    ElMessage.success(t('pages.devices.extra.refreshNotified', { sent: res.data?.sent ?? 0 }));
  } catch (e: any) {
    ElMessage.error(e?.response?._data?.msg || t('pages.devices.operationFailed'));
  }
}

// ── 已装插件（命令 104 查询，结果落库到 ci_clients.plugins）──
const expandedPlugins = ref<string | null>(null);
const refreshingCuid = ref("");

function togglePlugins(cuid: string) {
  expandedPlugins.value = expandedPlugins.value === cuid ? null : cuid;
}

async function refreshPlugins(d: any) {
  refreshingCuid.value = d.cuid;
  try {
    const res: any = await $fetch("/api/v1/console/ci/plugin/query", {
      method: "POST",
      headers: auth(),
      body: { cuid: d.cuid },
    });
    if (res.data?.plugins) {
      d.plugins = res.data.plugins;
      d.pluginsUpdatedAt = new Date().toISOString();
      ElMessage.success(t('pages.devices.extra.pluginsFetched', { count: res.data.plugins.length }));
    } else {
      ElMessage.warning(res.msg || t('pages.devices.deviceNotResponding'));
    }
  } catch (e: any) {
    ElMessage.error(e?.response?._data?.msg || t('pages.devices.queryFailed'));
  } finally {
    refreshingCuid.value = "";
  }
}

// ── 重启（带确认）──
const confirmOpen = ref(false);
const confirmState = ref({
  title: "",
  description: "",
  confirmText: t('components.resourceeditor.confirm'),
  onConfirm: null as null | (() => void),
});

function confirmRestart(d: any) {
  confirmState.value = {
    title: t('pages.devices.restartDevice'),
    description: t('pages.devices.extra.restartConfirm', { name: d.className || d.identity }),
    confirmText: t('pages.devices.restart'),
    onConfirm: () => doRestart(d),
  };
  confirmOpen.value = true;
}

function runConfirm() {
  confirmState.value.onConfirm?.();
}

async function doRestart(d: any) {
  try {
    const res: any = await $fetch("/api/v1/console/ci/grpc/restart", {
      method: "POST",
      headers: auth(),
      body: { cuid: d.cuid },
    });
    ElMessage.success(t('pages.devices.extra.restartDispatched', { sent: res.data?.sent ?? 0 }));
  } catch (e: any) {
    ElMessage.error(e?.response?._data?.msg || t('pages.devices.operationFailed'));
  }
}

onMounted(fetchAll);
</script>

<style scoped>
.stat-card {
  border-radius: var(--mi-radius-lg);
}
.stat-card :deep(.el-card__body) {
  padding: 16px 18px;
}
.device-card {
  border-radius: var(--mi-radius-lg);
  transition: transform 0.15s ease, box-shadow 0.15s ease;
}
.device-card.is-selected {
  border-color: var(--mi-brand);
  box-shadow: 0 0 0 1px var(--mi-brand);
}
.batch-bar {
  background: var(--mi-brand-light);
  border: 1px solid var(--mi-brand);
}
.device-card:hover {
  transform: translateY(-2px);
}
.device-card :deep(.el-card__body) {
  padding: 18px;
}
.device-icon {
  width: 42px;
  height: 42px;
  border-radius: 12px;
  background: var(--mi-brand-light);
  color: var(--mi-brand-deep);
  display: flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
  opacity: 0.55;
}
.device-icon.online {
  opacity: 1;
}
.status-dot {
  width: 9px;
  height: 9px;
  border-radius: 50%;
  background: var(--el-border-color, #d1d5db);
  flex-shrink: 0;
}
.status-dot.online {
  background: #34d399;
  box-shadow: 0 0 0 3px rgba(52, 211, 153, 0.18);
}
</style>
