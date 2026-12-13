<template>
  <div>
    <!-- （2026-12-12 21:30）CW2 集控独立成页：班级页只留入口，不再内嵌面板 -->
    <div class="flex items-start justify-between flex-wrap gap-3 mb-5">
      <div>
        <h1 class="text-2xl font-semibold mb-1">Class Widgets 2</h1>
        <p class="text-sm text-gray-500 max-w-2xl">{{ $t('pages.cw2.extra.pageDesc') }}</p>
      </div>
      <div class="flex items-center gap-2 flex-wrap">
        <el-select v-model="classId" :placeholder="$t('pages.cw2.extra.pickClass')" filterable class="!w-64" @change="onClassChange">
          <el-option v-for="c in classes" :key="c._id" :label="c.name || c._id" :value="c._id" />
        </el-select>
        <el-button :loading="loading" :disabled="!classId" @click="refreshAll">
          <el-icon class="mr-1"><Refresh /></el-icon>{{ $t('pages.devices.extra.refresh') }}
        </el-button>
      </div>
    </div>

    <el-empty v-if="!classId" :description="$t('pages.cw2.extra.noClass')" />

    <div v-else v-loading="loading">
      <el-tabs v-model="tab">
        <!-- ── 设备与配对 ── -->
        <el-tab-pane :label="$t('pages.cw2.extra.tabDevices')" name="devices">
          <el-row :gutter="14">
            <el-col :xs="24" :lg="15">
              <el-card shadow="never" class="cw2-panel">
                <template #header>
                  <div class="flex items-center justify-between">
                    <span class="font-medium">{{ $t('pages.cw2.extra.deviceList') }}</span>
                    <span class="text-xs text-gray-400">
                      {{ $t('pages.cw2.extra.onlineOf', { online: onlineCount, total: devices.length }) }}
                    </span>
                  </div>
                </template>
                <el-table v-if="devices.length" :data="devices" size="small">
                  <el-table-column :label="$t('pages.cw2.extra.colName')" min-width="150">
                    <template #default="{ row }">
                      <div class="font-medium">{{ row.name || '—' }}</div>
                      <div class="text-xs text-gray-400 font-mono truncate">{{ row.installationId }}</div>
                    </template>
                  </el-table-column>
                  <el-table-column :label="$t('pages.cw2.extra.colStatus')" width="110">
                    <template #default="{ row }">
                      <el-tag v-if="row.revoked" size="small" type="danger" effect="plain">{{ $t('pages.devices.extra.cw2Revoked') }}</el-tag>
                      <el-tag v-else-if="row.online" size="small" type="success" effect="plain">{{ $t('pages.devices.extra.online') }}</el-tag>
                      <el-tag v-else size="small" type="info" effect="plain">{{ $t('pages.devices.extra.offline') }}</el-tag>
                    </template>
                  </el-table-column>
                  <el-table-column :label="$t('pages.cw2.extra.colVersion')" width="130">
                    <template #default="{ row }">
                      <span class="text-xs font-mono">{{ row.appVersion || '—' }} / {{ row.pluginVersion || '—' }}</span>
                    </template>
                  </el-table-column>
                  <el-table-column :label="$t('pages.cw2.extra.colRevisions')" width="110">
                    <template #default="{ row }">
                      <span class="text-xs font-mono">{{ row.scheduleRevision }} / {{ row.policyRevision }}</span>
                    </template>
                  </el-table-column>
                  <el-table-column :label="$t('pages.devices.extra.lastSeen')" width="160">
                    <template #default="{ row }">
                      <span class="text-xs">{{ fmtTime(row.lastSeen) }}</span>
                    </template>
                  </el-table-column>
                  <el-table-column width="90" align="right">
                    <template #default="{ row }">
                      <el-button size="small" text type="danger" :disabled="row.revoked" @click="revokeDevice(row)">
                        {{ $t('pages.devices.extra.unpair') }}
                      </el-button>
                    </template>
                  </el-table-column>
                </el-table>
                <el-empty v-else :image-size="80" :description="$t('pages.devices.extra.emptyCw2')" />
              </el-card>
            </el-col>

            <el-col :xs="24" :lg="9">
              <el-card shadow="never" class="cw2-panel">
                <template #header><span class="font-medium">{{ $t('pages.cw2.extra.pairing') }}</span></template>
                <p class="text-xs text-gray-500 mb-3">{{ $t('pages.cw2.extra.pairingHint') }}</p>
                <el-button type="primary" :loading="pairing" @click="doPairingCode">
                  {{ $t('pages.cw2.extra.generateCode') }}
                </el-button>
                <div v-if="pairingResult" class="pair-box mt-4">
                  <div class="text-xs text-gray-400 mb-1">{{ $t('pages.cw2.extra.code') }}</div>
                  <div class="pair-code font-mono">{{ pairingResult.code }}</div>
                  <div class="text-xs text-gray-400 mt-2">
                    {{ $t('pages.cw2.extra.expiresAt', { time: fmtTime(pairingResult.expiresAt) }) }}
                  </div>
                  <el-button size="small" class="mt-2" @click="copyPairingCode">{{ $t('pages.cw2.extra.copy') }}</el-button>
                </div>
              </el-card>
            </el-col>
          </el-row>
        </el-tab-pane>

        <!-- ── 课表 ── -->
        <el-tab-pane :label="$t('pages.cw2.extra.tabSchedule')" name="schedule">
          <el-card shadow="never" class="cw2-panel">
            <template #header>
              <div class="flex items-center justify-between flex-wrap gap-2">
                <span class="font-medium">
                  {{ $t('pages.cw2.extra.currentRevision', { n: revisions.schedule?.revision ?? 0 }) }}
                </span>
                <div class="flex gap-2">
                  <el-button size="small" :loading="previewing" @click="doPreview">{{ $t('pages.cw2.extra.preview') }}</el-button>
                  <el-button size="small" type="primary" :loading="publishing" @click="doPublishSchedule">
                    {{ $t('pages.cw2.extra.publishSchedule') }}
                  </el-button>
                </div>
              </div>
            </template>
            <div v-if="preview?.errors?.length" class="mb-3">
              <el-alert type="error" :closable="false" show-icon :title="$t('pages.cw2.extra.previewFailed', { count: preview.errors.length })" />
              <ul class="err-list">
                <li v-for="(e, i) in preview.errors" :key="i">{{ e }}</li>
              </ul>
            </div>
            <div v-if="preview?.warnings?.length" class="mb-3">
              <el-alert type="warning" :closable="false" show-icon :title="$t('pages.cw2.extra.warnings', { count: preview.warnings.length })" />
              <ul class="err-list">
                <li v-for="(w, i) in preview.warnings" :key="i">{{ w }}</li>
              </ul>
            </div>
            <div v-if="preview?.schedule" class="text-xs text-gray-500 mb-2">
              {{ $t('pages.cw2.extra.previewSummary', {
                days: preview.schedule.days?.length ?? 0,
                subjects: preview.schedule.subjects?.length ?? 0,
                entries: preview.schedule.assignments?.length ?? 0,
              }) }}
            </div>
            <el-table v-if="preview?.schedule?.days?.length" :data="preview.schedule.days" size="small" max-height="420">
              <el-table-column :label="$t('pages.cw2.extra.colDay')" width="110">
                <template #default="{ row }">{{ dayLabel(row) }}</template>
              </el-table-column>
              <el-table-column :label="$t('pages.cw2.extra.colEntries')">
                <template #default="{ row }">
                  <span class="text-xs">
                    {{ (row.entries || []).map((e: any) => `${e.start}-${e.end} ${e.subject || e.name || ''}`).join('；') || '—' }}
                  </span>
                </template>
              </el-table-column>
            </el-table>
            <el-empty v-else :image-size="70" :description="$t('pages.cw2.extra.previewEmpty')" />
          </el-card>
        </el-tab-pane>

        <!-- ── 策略 ── -->
        <el-tab-pane :label="$t('pages.cw2.extra.tabPolicy')" name="policy">
          <el-card shadow="never" class="cw2-panel">
            <template #header>
              <div class="flex items-center justify-between flex-wrap gap-2">
                <span class="font-medium">
                  {{ $t('pages.cw2.extra.currentRevision', { n: revisions.policy?.revision ?? 0 }) }}
                </span>
                <div class="flex gap-2">
                  <el-button size="small" @click="resetPolicy">{{ $t('pages.cw2.extra.resetPolicy') }}</el-button>
                  <el-button size="small" type="primary" :loading="publishingPolicy" @click="doPublishPolicy">
                    {{ $t('pages.cw2.extra.publishPolicy') }}
                  </el-button>
                </div>
              </div>
            </template>
            <el-alert type="info" :closable="false" show-icon class="mb-3" :title="$t('pages.cw2.extra.policyHint')" />
            <!-- （2026-12-13 18:20）策略库联动：可以直接挑一份存好的 CW2 策略发布，
                 也可以把当前这份表单另存回策略库 -->
            <div class="policy-lib">
              <el-select
                v-model="libraryPolicyId"
                size="small"
                filterable
                clearable
                :placeholder="$t('pages.cw2.extra.pickLibraryPolicy')"
                class="policy-lib-select"
                @change="onPickLibraryPolicy"
              >
                <el-option v-for="p in libraryPolicies" :key="p._id" :label="`${p.name}（v${p.version}）`" :value="p._id" />
              </el-select>
              <el-button size="small" @click="loadLibraryPolicies">{{ $t('pages.cw2.extra.refreshLibrary') }}</el-button>
              <el-button size="small" :loading="savingToLibrary" @click="saveToLibrary">
                {{ $t('pages.cw2.extra.saveToLibrary') }}
              </el-button>
              <span v-if="libraryNote" class="policy-lib-note">{{ libraryNote }}</span>
            </div>
            <div v-for="g in schema.groups" :key="g.key" class="policy-group">
              <div class="policy-group-head">{{ g.label }}</div>
              <div class="policy-rows">
                <div v-for="f in fieldsOf(g.key)" :key="f.key" class="policy-row">
                  <el-checkbox
                    :model-value="policy.on.has(f.key)"
                    class="policy-on"
                    @update:model-value="(v: any) => toggleField(f.key, !!v)"
                  >
                    {{ f.label }}
                  </el-checkbox>
                  <div class="policy-name font-mono">{{ f.key }}</div>
                  <div class="policy-control">
                    <el-switch
                      v-if="f.kind === 'bool'"
                      :model-value="policy.values[f.key] === true"
                      :disabled="!policy.on.has(f.key)"
                      @update:model-value="(v: any) => setValue(f.key, !!v)"
                    />
                    <el-select
                      v-else-if="f.kind === 'enum'"
                      :model-value="policy.values[f.key]"
                      :disabled="!policy.on.has(f.key)"
                      size="small"
                      @update:model-value="(v: any) => setValue(f.key, v)"
                    >
                      <el-option v-for="o in f.enum || []" :key="o" :label="o" :value="o" />
                    </el-select>
                    <el-input-number
                      v-else-if="f.kind === 'int' || f.kind === 'number'"
                      :model-value="policy.values[f.key]"
                      :min="f.min"
                      :max="f.max"
                      :step="f.kind === 'int' ? 1 : 0.05"
                      :precision="f.kind === 'int' ? 0 : 2"
                      :disabled="!policy.on.has(f.key)"
                      size="small"
                      controls-position="right"
                      class="!w-32"
                      @update:model-value="(v: any) => setValue(f.key, v)"
                    />
                    <el-input
                      v-else
                      :model-value="String(policy.values[f.key] ?? '')"
                      :disabled="!policy.on.has(f.key)"
                      size="small"
                      @update:model-value="(v: any) => setValue(f.key, String(v))"
                    />
                  </div>
                </div>
              </div>
            </div>
            <div class="mt-3">
              <div class="text-xs text-gray-400 mb-1">{{ $t('pages.cw2.extra.lockedKeys') }}</div>
              <el-select v-model="policy.lockedKeys" multiple filterable allow-create default-first-option class="w-full" size="small" />
              <div class="text-xs text-gray-400 mt-1">{{ $t('pages.cw2.extra.lockedHint') }}</div>
            </div>
          </el-card>
        </el-tab-pane>

        <!-- ── 命令 ── -->
        <el-tab-pane :label="$t('pages.cw2.extra.tabCommands')" name="commands">
          <el-card shadow="never" class="cw2-panel mb-4">
            <template #header><span class="font-medium">{{ $t('pages.cw2.extra.dispatch') }}</span></template>
            <div class="flex flex-wrap gap-2 items-start">
              <el-select v-model="commandType" class="!w-56" size="small">
                <el-option v-for="c in COMMAND_TYPES" :key="c.value" :label="c.label" :value="c.value" />
              </el-select>
              <el-input
                v-model="commandPayload"
                type="textarea"
                :rows="2"
                class="flex-1 min-w-60"
                :placeholder="$t('pages.cw2.extra.payloadPlaceholder')"
              />
              <el-button type="primary" size="small" :loading="sending" @click="doSendCommand">
                {{ $t('pages.cw2.extra.sendCommand') }}
              </el-button>
            </div>
            <div class="text-xs text-gray-400 mt-2">{{ $t('pages.cw2.extra.queueHint') }}</div>
          </el-card>

          <el-card shadow="never" class="cw2-panel">
            <template #header><span class="font-medium">{{ $t('pages.cw2.extra.history') }}</span></template>
            <el-table v-if="commands.length" :data="commands" size="small" max-height="420">
              <el-table-column :label="$t('pages.cw2.extra.colCommand')" width="180">
                <template #default="{ row }">
                  <span class="font-mono text-xs">{{ row.type }}</span>
                </template>
              </el-table-column>
              <el-table-column :label="$t('pages.cw2.extra.colState')" width="120">
                <template #default="{ row }">
                  <el-tag size="small" effect="plain" :type="row.ackCount > 0 ? 'success' : 'info'">
                    {{ row.ackCount > 0 ? $t('pages.cw2.extra.stateAcked') : $t('pages.cw2.extra.statePending') }}
                  </el-tag>
                </template>
              </el-table-column>
              <el-table-column :label="$t('pages.cw2.extra.colIssued')" width="160">
                <template #default="{ row }">
                  <span class="text-xs">{{ fmtTime(row.createdAt) }}</span>
                </template>
              </el-table-column>
              <el-table-column :label="$t('pages.cw2.extra.colResult')">
                <template #default="{ row }">
                  <span class="text-xs text-gray-500 truncate" :title="JSON.stringify(row.ackByStatus || {})">
                    {{ row.ackCount ? `${row.ackCount} 条 · ${JSON.stringify(row.ackByStatus || {})}` : '—' }}
                  </span>
                </template>
              </el-table-column>
            </el-table>
            <el-empty v-else :image-size="70" :description="$t('pages.cw2.extra.noCommands')" />
          </el-card>
        </el-tab-pane>
      </el-tabs>
    </div>
  </div>
</template>

<script setup lang="ts">
import { Refresh } from "@element-plus/icons-vue";

const { t } = useI18n();
definePageMeta({ protected: true, title: "pageTitle.cw2" });

/** 与后端 COMMAND_TYPES 对齐；payload 结构由客户端插件定，这里只做投递 */
const COMMAND_TYPES = [
  { value: "refresh_status", label: "refresh_status" },
  { value: "show_notification", label: "show_notification" },
  { value: "restart_app", label: "restart_app" },
  { value: "apply_config", label: "apply_config" },
  { value: "switch_schedule", label: "switch_schedule" },
  { value: "trigger_action", label: "trigger_action" },
  { value: "apply_class_swap", label: "apply_class_swap" },
  { value: "restore_class_swap", label: "restore_class_swap" },
  { value: "request_schedule_snapshot", label: "request_schedule_snapshot" },
  { value: "upload_diagnostics", label: "upload_diagnostics" },
];

const DAY_LABELS = ["周日", "周一", "周二", "周三", "周四", "周五", "周六"];

const authHeaders = () => ({ Authorization: `Bearer ${localStorage.getItem("token")}` });

const loading = ref(false);
const classes = ref<any[]>([]);
const classId = ref("");
const tab = ref("devices");

const devices = ref<any[]>([]);
const commands = ref<any[]>([]);
const revisions = reactive<{ schedule: any; policy: any }>({ schedule: null, policy: null });
const preview = ref<any>(null);
const pairingResult = ref<any>(null);

const pairing = ref(false);
const previewing = ref(false);
const publishing = ref(false);
const publishingPolicy = ref(false);

// （2026-12-13 18:24）策略库联动：列表来自 /cw2policy/list，选中后发布直接引用资源
const libraryPolicies = ref<any[]>([]);
const libraryPolicyId = ref("");
const savingToLibrary = ref(false);
const libraryNote = ref("");
const sending = ref(false);

const commandType = ref("refresh_status");
const commandPayload = ref("");

const onlineCount = computed(() => devices.value.filter((d: any) => d.online && !d.revoked).length);

/** 策略表单：on = 由平台接管的键；values = 接管时下发的值 */
const policy = reactive<{ on: Set<string>; values: Record<string, any>; lockedKeys: string[] }>({
  on: new Set<string>(),
  values: {},
  lockedKeys: [],
});
const schema = reactive<{ groups: any[]; fields: any[] }>({ groups: [], fields: [] });
const fieldsOf = (group: string) => schema.fields.filter((f: any) => f.group === group);

function fmtTime(v: any): string {
  if (!v) return "—";
  const d = new Date(v);
  return Number.isNaN(d.getTime()) ? "—" : d.toLocaleString();
}

function dayLabel(row: any): string {
  const w = Number(row.weekDays?.[0] ?? row.weekday);
  return Number.isFinite(w) ? DAY_LABELS[w % 7] : String(row.name || "—");
}

function setValue(key: string, v: any) {
  policy.values[key] = v;
}

function toggleField(key: string, on: boolean) {
  if (on) {
    policy.on.add(key);
    if (policy.values[key] === undefined) {
      const f = schema.fields.find((x: any) => x.key === key);
      policy.values[key] = f?.default ?? (f?.kind === "bool" ? false : f?.kind === "string" ? "" : f?.min ?? 0);
    }
  } else {
    policy.on.delete(key);
  }
}

/** 把已发布的策略回填到表单（只回填键表里认识的） */
function fillPolicy(overrides: Record<string, any>) {
  policy.on.clear();
  policy.values = {};
  for (const [k, v] of Object.entries(overrides || {})) {
    if (!schema.fields.some((f: any) => f.key === k)) continue;
    policy.on.add(k);
    policy.values[k] = v;
  }
}

function resetPolicy() {
  fillPolicy({});
  policy.lockedKeys = [];
}

function buildOverrides(): Record<string, any> {
  const out: Record<string, any> = {};
  for (const k of policy.on) {
    const v = policy.values[k];
    if (v !== undefined) out[k] = v;
  }
  return out;
}

async function loadClasses() {
  try {
    const res: any = await $fetch("/api/v1/console/ci/class/list", { headers: authHeaders() });
    const list = res?.data?.list || res?.data || [];
    classes.value = Array.isArray(list) ? list : [];
    // 从班级详情跳过来时带 ?classId=
    const wanted = String(useRoute().query.classId || "");
    if (wanted && classes.value.some((c: any) => String(c._id) === wanted)) classId.value = wanted;
    if (!classId.value && classes.value.length) {
      classId.value = classes.value[0]._id;
    }
    if (classId.value) {
      await refreshAll();
    }
    await loadLibraryPolicies();
  } catch {
    /* 静默 */
  }
}

async function refreshAll() {
  if (!classId.value) return;
  loading.value = true;
  const q = `classId=${encodeURIComponent(classId.value)}`;
  try {
    const [d, r, c, p] = await Promise.all([
      $fetch<any>(`/api/v1/console/ci/central/devices?${q}`, { headers: authHeaders() }),
      $fetch<any>(`/api/v1/console/ci/central/revisions?${q}`, { headers: authHeaders() }),
      $fetch<any>(`/api/v1/console/ci/central/commands?${q}`, { headers: authHeaders() }),
      $fetch<any>(`/api/v1/console/ci/central/policy?${q}`, { headers: authHeaders() }),
    ]);
    devices.value = d.data || [];
    revisions.schedule = r.data?.schedule ?? null;
    revisions.policy = r.data?.policy ?? null;
    commands.value = c.data || [];
    if (!schema.fields.length) {
      const s: any = await $fetch("/api/v1/console/ci/central/policy-schema", { headers: authHeaders() });
      schema.groups = s.data?.groups || [];
      schema.fields = s.data?.fields || [];
    }
    policy.lockedKeys = p.data?.lockedKeys || [];
    fillPolicy(p.data?.overrides || {});
  } catch (e: any) {
    ElMessage.error(e?.data?.msg || t("pages.cw2.extra.loadFailed"));
  } finally {
    loading.value = false;
  }
}

function onClassChange() {
  preview.value = null;
  pairingResult.value = null;
  refreshAll();
}

async function doPairingCode() {
  pairing.value = true;
  try {
    const res: any = await $fetch("/api/v1/console/ci/central/pairing-code", {
      method: "POST",
      headers: authHeaders(),
      body: { classId: classId.value, expiresInMinutes: 15 },
    });
    pairingResult.value = res.data;
  } catch (e: any) {
    ElMessage.error(e?.data?.msg || t("pages.cw2.extra.pairingFailed"));
  } finally {
    pairing.value = false;
  }
}

async function copyPairingCode() {
  try {
    await navigator.clipboard.writeText(pairingResult.value?.code || "");
    ElMessage.success(t("pages.cw2.extra.copied"));
  } catch {
    ElMessage.error(t("pages.cw2.extra.copyFailed"));
  }
}

async function revokeDevice(row: any) {
  try {
    await ElMessageBox.confirm(
      t("pages.devices.extra.cw2RevokeConfirm", { name: row.name || row.installationId }),
      t("pages.devices.extra.unpair"),
      { type: "warning" },
    );
  } catch {
    return;
  }
  try {
    await $fetch(`/api/v1/console/ci/central/devices/${row.id}/revoke`, {
      method: "POST",
      headers: authHeaders(),
    });
    ElMessage.success(t("pages.devices.extra.cw2RevokedDone"));
    await refreshAll();
  } catch (e: any) {
    ElMessage.error(e?.data?.msg || t("pages.cw2.extra.revokeFailed"));
  }
}

async function doPreview() {
  previewing.value = true;
  try {
    const res: any = await $fetch(
      `/api/v1/console/ci/central/preview/schedule?classId=${encodeURIComponent(classId.value)}`,
      { headers: authHeaders() },
    );
    preview.value = res.data;
  } catch (e: any) {
    ElMessage.error(e?.data?.msg || t("pages.cw2.extra.previewFailedShort"));
  } finally {
    previewing.value = false;
  }
}

async function doPublishSchedule() {
  publishing.value = true;
  try {
    const res: any = await $fetch("/api/v1/console/ci/central/publish/schedule", {
      method: "POST",
      headers: authHeaders(),
      body: { classId: classId.value },
    });
    ElMessage.success(t("pages.cw2.extra.schedulePublished", { revision: res.data?.revision }));
    if (res.data?.warnings?.length) preview.value = { errors: [], warnings: res.data.warnings, schedule: null };
    await refreshAll();
  } catch (e: any) {
    ElMessage.error(e?.data?.msg || t("pages.cw2.extra.publishFailed"));
  } finally {
    publishing.value = false;
  }
}

async function doPublishPolicy() {
  // 选了一份策略库资源就按资源发布（后端会重新读库里的最新内容），
  // 否则按当前表单发布。两条路都走同一个接口，只是 body 不同。
  if (!libraryPolicyId.value && !policy.on.size) {
    ElMessage.warning(t("pages.cw2.extra.policyEmpty"));
    return;
  }
  publishingPolicy.value = true;
  try {
    const body: any = { classId: classId.value };
    if (libraryPolicyId.value) {
      body.cw2PolicyId = libraryPolicyId.value;
    } else {
      body.policy = { overrides: buildOverrides(), locked_keys: policy.lockedKeys, schedule_readonly: true };
    }
    const res: any = await $fetch("/api/v1/console/ci/central/publish/policy", {
      method: "POST",
      headers: authHeaders(),
      body,
    });
    ElMessage.success(t("pages.cw2.extra.policyPublished", { revision: res.data?.revision }));
    await refreshAll();
  } catch (e: any) {
    ElMessage.error(e?.data?.msg || t("pages.cw2.extra.publishFailed"));
  } finally {
    publishingPolicy.value = false;
  }
}

async function loadLibraryPolicies() {
  try {
    const res: any = await $fetch("/api/v1/console/ci/cw2policy/list", { headers: authHeaders() });
    libraryPolicies.value = res.data || [];
  } catch {
    libraryPolicies.value = [];
  }
}

/** 选中策略库资源时，把它的内容回填到表单，方便在此基础上微调再发布 */
async function onPickLibraryPolicy(pid: any) {
  libraryNote.value = "";
  if (!pid) return;
  try {
    const res: any = await $fetch(`/api/v1/console/ci/cw2policy/${pid}`, { headers: authHeaders() });
    const data = res.data?.data || {};
    fillPolicy(data.overrides || {});
    policy.lockedKeys = Array.isArray(data.locked_keys) ? data.locked_keys : [];
    libraryNote.value = t("pages.cw2.extra.libraryLoaded", { name: res.data?.name || "" });
  } catch (e: any) {
    ElMessage.error(e?.data?.msg || t("pages.cw2.extra.loadFailed"));
  }
}

/** 把当前表单另存成一份策略库资源（名字自动带班级名与时间，省得用户想名字） */
async function saveToLibrary() {
  if (!policy.on.size) {
    ElMessage.warning(t("pages.cw2.extra.policyEmpty"));
    return;
  }
  savingToLibrary.value = true;
  try {
    const cls = classes.value.find((c: any) => String(c._id) === String(classId.value));
    const stamp = new Date();
    const name = `${cls?.name || t("pages.cw2.extra.unnamedClass")} · ${String(stamp.getMonth() + 1).padStart(2, "0")}-${String(stamp.getDate()).padStart(2, "0")} ${String(stamp.getHours()).padStart(2, "0")}:${String(stamp.getMinutes()).padStart(2, "0")}`;
    const res: any = await $fetch("/api/v1/console/ci/cw2policy", {
      method: "POST",
      headers: authHeaders(),
      body: {
        name,
        data: {
          overrides: buildOverrides(),
          locked_keys: policy.lockedKeys,
          schedule_readonly: true,
        },
      },
    });
    await loadLibraryPolicies();
    libraryPolicyId.value = res.data?._id || "";
    libraryNote.value = t("pages.cw2.extra.savedToLibrary", { name });
    ElMessage.success(t("pages.cw2.extra.savedToLibrary", { name }));
  } catch (e: any) {
    ElMessage.error(e?.data?.msg || t("pages.cw2.extra.saveFailed"));
  } finally {
    savingToLibrary.value = false;
  }
}

async function doSendCommand() {
  let payload: any = {};
  const raw = commandPayload.value.trim();
  if (raw) {
    try {
      payload = JSON.parse(raw);
    } catch {
      ElMessage.error(t("pages.cw2.extra.invalidJson"));
      return;
    }
  }
  sending.value = true;
  try {
    await $fetch("/api/v1/console/ci/central/commands", {
      method: "POST",
      headers: authHeaders(),
      body: { classId: classId.value, type: commandType.value, payload, expiresInSeconds: 300 },
    });
    ElMessage.success(t("pages.devices.extra.cw2Queued"));
    commandPayload.value = "";
    await refreshAll();
  } catch (e: any) {
    ElMessage.error(e?.data?.msg || t("pages.cw2.extra.sendFailed"));
  } finally {
    sending.value = false;
  }
}

onMounted(loadClasses);
</script>

<style scoped>
.cw2-panel {
  border-radius: 12px;
  margin-bottom: 14px;
}
.pair-box {
  border: 1px dashed var(--el-border-color);
  border-radius: 10px;
  padding: 12px;
}
.pair-code {
  font-size: 22px;
  letter-spacing: 2px;
  font-weight: 600;
  color: var(--el-color-primary);
}
.err-list {
  margin: 6px 0 0 0;
  padding-left: 20px;
  font-size: 12px;
  color: var(--el-color-danger);
}
.policy-group {
  margin-bottom: 16px;
}
.policy-group-head {
  font-weight: 600;
  font-size: 13px;
  margin-bottom: 6px;
  padding-bottom: 4px;
  border-bottom: 1px solid var(--el-border-color-lighter);
}
.policy-rows {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(360px, 1fr));
  gap: 4px 16px;
}
/* （2026-12-13 18:30）策略库联动那一行 */
.policy-lib {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
  margin-bottom: 12px;
}
.policy-lib-select {
  width: 260px;
}
.policy-lib-note {
  font-size: 12px;
  color: var(--el-text-color-secondary, #909399);
}
.policy-row {
  display: grid;
  grid-template-columns: 180px 1fr auto;
  align-items: center;
  gap: 8px;
  min-height: 32px;
}
.policy-on {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.policy-name {
  font-size: 11px;
  color: var(--el-text-color-placeholder);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.policy-control {
  display: flex;
  justify-content: flex-end;
}
</style>
