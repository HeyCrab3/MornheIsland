<template>
  <div>
    <!-- （2026-12-06 01:20）设备详情：从设备列表点进来，看单台设备的连接、插件与远程操作 -->
    <div class="dv-head">
      <el-button circle text @click="navigateTo('/devices')">
        <el-icon><ArrowLeft /></el-icon>
      </el-button>
      <div class="min-w-0">
        <div class="flex items-center gap-2 min-w-0">
          <h1 class="text-xl font-semibold truncate">
            {{ device?.className || device?.identity || $t('pages.devices.detail.title') }}
          </h1>
          <el-tag v-if="device" :type="device.online ? 'success' : 'info'" size="small" effect="plain">
            {{ device.online ? $t('pages.devices.detail.online') : $t('pages.devices.detail.offline') }}
          </el-tag>
          <el-tooltip v-if="device?.drift" placement="top" :content="$t('pages.devices.classIdentityMismatch')">
            <el-tag size="small" type="warning" effect="plain">{{ $t('pages.devices.extra.pendingOwnership') }}</el-tag>
          </el-tooltip>
        </div>
        <div class="text-xs text-gray-400 mt-0.5 font-mono">{{ cuid }}</div>
      </div>
      <div class="dv-actions">
        <el-button size="small" :loading="loading" @click="load">
          <el-icon class="mr-1"><Refresh /></el-icon>{{ $t('pages.classes.index.extra.refresh') }}
        </el-button>
        <el-button size="small" :disabled="!device?.classId" @click="openClass">
          <el-icon class="mr-1"><Notebook /></el-icon>{{ $t('pages.devices.detail.openClass') }}
        </el-button>
        <el-button size="small" :disabled="!device?.classId" @click="openBoard">
          <el-icon class="mr-1"><Picture /></el-icon>{{ $t('dashboard.viewBoard') }}
        </el-button>
      </div>
    </div>

    <el-empty v-if="loaded && !device" :description="$t('pages.devices.detail.notFound')">
      <div class="text-xs text-gray-400 max-w-md mx-auto leading-relaxed">
        {{ $t('pages.devices.detail.notFoundHint') }}
      </div>
      <el-button class="mt-3" size="small" @click="navigateTo('/devices')">
        {{ $t('pages.devices.detail.goBack') }}
      </el-button>
    </el-empty>

    <template v-else-if="device">
      <el-alert
        v-if="!device.online"
        type="info"
        :closable="false"
        show-icon
        class="mb-3"
        :title="$t('pages.devices.detail.offlineHint')"
      />
      <el-alert
        v-if="device.drift"
        type="warning"
        :closable="false"
        show-icon
        class="mb-3"
        :title="$t('pages.devices.detail.driftTitle')"
        :description="$t('pages.devices.classIdentityMismatch')"
      />

      <div class="dv-grid">
        <el-card shadow="never" class="dv-card">
          <template #header>
            <div class="flex items-center justify-between">
              <span class="font-medium">{{ $t('pages.devices.detail.infoTitle') }}</span>
            </div>
          </template>
          <el-descriptions :column="1" size="small" border>
            <el-descriptions-item :label="$t('pages.devices.detail.cuid')">
              <span class="font-mono text-xs break-all">{{ device.cuid }}</span>
            </el-descriptions-item>
            <el-descriptions-item :label="$t('pages.devices.detail.classLabel')">
              {{ device.className || '—' }}
            </el-descriptions-item>
            <el-descriptions-item :label="$t('pages.devices.detail.identityLabel')">
              <span class="font-mono text-xs">{{ device.identity || '—' }}</span>
            </el-descriptions-item>
            <el-descriptions-item :label="$t('pages.devices.detail.mac')">
              <span class="font-mono text-xs">{{ device.mac || '—' }}</span>
            </el-descriptions-item>
            <el-descriptions-item :label="$t('pages.devices.detail.firstSeen')">
              {{ fmt(device.firstSeen) }}
            </el-descriptions-item>
            <el-descriptions-item :label="$t('pages.devices.detail.lastSeen')">
              {{ fmt(device.lastSeen) }}
            </el-descriptions-item>
          </el-descriptions>
        </el-card>

        <el-card shadow="never" class="dv-card">
          <template #header>
            <div class="flex items-center justify-between">
              <span class="font-medium">{{ $t('pages.devices.detail.actions') }}</span>
            </div>
          </template>
          <div class="dv-btns">
            <el-button type="primary" plain :disabled="!device.online" @click="notifyVisible = true">
              <el-icon class="mr-1"><Bell /></el-icon>{{ $t('pages.devices.detail.notify') }}
            </el-button>
            <el-button :disabled="!device.online" @click="doDataUpdated">
              <el-icon class="mr-1"><RefreshRight /></el-icon>{{ $t('pages.devices.detail.dataUpdated') }}
            </el-button>
            <el-button :disabled="!device.online" @click="queryPlugins" :loading="querying">
              <el-icon class="mr-1"><Connection /></el-icon>{{ $t('pages.devices.detail.queryPlugins') }}
            </el-button>
            <el-button type="danger" plain :disabled="!device.online" @click="doRestart">
              <el-icon class="mr-1"><SwitchButton /></el-icon>{{ $t('pages.devices.detail.restart') }}
            </el-button>
          </div>
        </el-card>
      </div>

      <el-card shadow="never" class="dv-card mt-4">
        <template #header>
          <div class="flex items-center justify-between flex-wrap gap-2">
            <span class="font-medium">
              {{ $t('pages.devices.detail.plugins') }}
              <span class="text-xs text-gray-400 ml-1">({{ plugins.length }})</span>
            </span>
            <span v-if="device.pluginsUpdatedAt" class="text-xs text-gray-400">
              {{ $t('pages.devices.detail.pluginsUpdatedAt') }} {{ fmt(device.pluginsUpdatedAt) }}
            </span>
          </div>
        </template>
        <el-table :data="plugins" size="small" :empty-text="$t('pages.devices.detail.noPlugins')">
          <el-table-column prop="name" :label="$t('pages.devices.detail.pluginName')" min-width="200" show-overflow-tooltip />
          <el-table-column prop="version" :label="$t('pages.devices.detail.pluginVersion')" width="120">
            <template #default="{ row }">
              <span class="font-mono text-xs">{{ row.version || '—' }}</span>
            </template>
          </el-table-column>
          <el-table-column prop="author" :label="$t('pages.devices.detail.pluginAuthor')" width="160" show-overflow-tooltip />
        </el-table>
      </el-card>
    </template>

    <ResponsiveDrawer v-model:open="notifyVisible" :title="$t('pages.devices.detail.notifyTitle')">
      <el-form label-position="top">
        <el-form-item :label="$t('pages.classes.id.extra.notifyContent')" required>
          <el-input v-model="notifyForm.message" type="textarea" :rows="3" maxlength="200" show-word-limit />
        </el-form-item>
        <el-form-item :label="$t('pages.classes.id.extra.notifyDuration')">
          <el-input-number v-model="notifyForm.duration" :min="0" :max="600" :step="5" />
        </el-form-item>
        <div class="flex flex-wrap gap-4">
          <el-checkbox v-model="notifyForm.emergency">{{ $t('pages.classes.id.extra.notifyEmergency') }}</el-checkbox>
          <el-checkbox v-model="notifyForm.topmost">{{ $t('pages.classes.id.extra.notifyTopmost') }}</el-checkbox>
          <el-checkbox v-model="notifyForm.speech">{{ $t('pages.classes.id.extra.notifySpeech') }}</el-checkbox>
        </div>
      </el-form>
      <template #footer>
        <el-button @click="notifyVisible = false">{{ $t('reauth.cancel') }}</el-button>
        <el-button type="primary" :loading="notifySending" :disabled="!notifyForm.message.trim()" @click="sendNotify">
          {{ $t('pages.classes.id.extra.notifySend') }}
        </el-button>
      </template>
    </ResponsiveDrawer>
  </div>
</template>

<script setup lang="ts">
import ResponsiveDrawer from "@/components/ui/ResponsiveDrawer.vue";
import {
  ArrowLeft, Bell, Connection, Notebook, Picture, Refresh, RefreshRight, SwitchButton,
} from "@element-plus/icons-vue";
import { DEMO_DEVICES } from "@/composables/useTour";

const { t } = useI18n();
definePageMeta({ protected: true, title: "pageTitle.deviceDetail" });

const route = useRoute();
const cuid = computed(() => String(route.params.cuid || ""));

const loading = ref(false);
const loaded = ref(false);
const querying = ref(false);
const device = ref<any>(null);

function auth() {
  return { Authorization: `Bearer ${localStorage.getItem("token")}` };
}

async function load() {
  loading.value = true;
  // （2026-12-05 21:58）导览里的示例设备不在库里，直接从共享的示例表里取，
  // 这样点进详情页也能看到完整的连接信息排版，而不是一片空白。
  if (cuid.value.startsWith("demo-")) {
    device.value = DEMO_DEVICES.find((d) => d.cuid === cuid.value) || null;
    loading.value = false;
    loaded.value = true;
    return;
  }
  try {
    const res: any = await $fetch("/api/v1/console/ci/device-overview", { headers: auth() });
    const list: any[] = res?.data?.grpc || [];
    device.value = list.find((d) => String(d.cuid) === cuid.value) || null;
  } catch {
    device.value = null;
  } finally {
    loading.value = false;
    loaded.value = true;
  }
}

const plugins = computed<any[]>(() => device.value?.plugins || []);

function fmt(v: any) {
  if (!v) return "—";
  const d = new Date(v);
  if (Number.isNaN(d.getTime())) return "—";
  return d.toLocaleString("zh-CN", {
    year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit",
  });
}

function openClass() {
  const cid = device.value?.classId;
  if (cid) navigateTo(`/classes/${cid}`);
}
function openBoard() {
  const cid = device.value?.classId;
  if (!cid || !import.meta.client) return;
  window.open(`/board?id=${encodeURIComponent(cid)}`, "_blank", "noopener");
}

// ── 远程操作 ────────────────────────────────────────────────────────────────
const notifyVisible = ref(false);
const notifySending = ref(false);
const notifyForm = reactive({ message: "", duration: 10, emergency: false, topmost: false, speech: false });

async function sendNotify() {
  if (!notifyForm.message.trim()) return;
  notifySending.value = true;
  try {
    const res: any = await $fetch("/api/v1/console/ci/grpc/notification", {
      method: "POST",
      headers: auth(),
      body: {
        cuids: [cuid.value],
        messageContent: notifyForm.message.trim(),
        durationSeconds: notifyForm.duration,
        isEmergency: notifyForm.emergency,
        isTopmost: notifyForm.topmost,
        isSpeechEnabled: notifyForm.speech,
      },
    });
    const sent = res?.data?.sent || 0;
    if (sent) {
      ElMessage.success(t("pages.classes.id.extra.sentTo", { n: sent }));
      notifyVisible.value = false;
      notifyForm.message = "";
    } else {
      ElMessage.warning(t("pages.classes.id.extra.sendFailed"));
    }
  } catch (e: any) {
    ElMessage.error(e?.data?.msg || t("pages.classes.id.extra.sendFailed"));
  } finally {
    notifySending.value = false;
  }
}

async function doDataUpdated() {
  try {
    await $fetch("/api/v1/console/ci/grpc/data-updated", {
      method: "POST", headers: auth(), body: { cuids: [cuid.value] },
    });
    ElMessage.success(t("pages.classes.id.extra.dataUpdatedSent"));
  } catch (e: any) {
    ElMessage.error(e?.data?.msg || t("pages.classes.id.extra.sendFailed"));
  }
}

async function doRestart() {
  try {
    await ElMessageBox.confirm(
      t("pages.classes.id.extra.restartConfirm"),
      t("pages.classes.id.extra.pushRestart"),
      { type: "warning" },
    );
  } catch { return; }
  try {
    await $fetch("/api/v1/console/ci/grpc/restart", {
      method: "POST", headers: auth(), body: { cuids: [cuid.value] },
    });
    ElMessage.success(t("pages.classes.id.extra.restartSent"));
  } catch (e: any) {
    ElMessage.error(e?.data?.msg || t("pages.classes.id.extra.sendFailed"));
  }
}

async function queryPlugins() {
  querying.value = true;
  try {
    const res: any = await $fetch("/api/v1/console/ci/plugin/query", {
      method: "POST", headers: auth(), body: { cuid: cuid.value },
    });
    if (res?.data?.plugins) {
      device.value.plugins = res.data.plugins;
      device.value.pluginsUpdatedAt = new Date().toISOString();
      ElMessage.success(t("pages.devices.extra.pluginsFetched", { count: res.data.plugins.length }));
    } else {
      ElMessage.warning(res?.msg || t("pages.devices.deviceNotResponding"));
    }
  } catch (e: any) {
    ElMessage.error(e?.data?.msg || t("pages.devices.queryFailed"));
  } finally {
    querying.value = false;
  }
}

onMounted(load);
</script>

<style scoped>
.dv-head {
  display: flex;
  align-items: center;
  gap: 10px;
  margin-bottom: 12px;
  flex-wrap: wrap;
}
.dv-actions {
  margin-left: auto;
  display: flex;
  gap: 8px;
  flex-wrap: wrap;
}
.dv-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(300px, 1fr));
  gap: 12px;
}
.dv-card {
  min-width: 0;
}
.dv-btns {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}
.dv-btns :deep(.el-button) {
  margin-left: 0;
}
</style>
