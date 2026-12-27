<template>
  <div>
    <!-- （2026-12-06 01:05）班级详情重做：标题区 + 总览 / 资源关联 / 设备管理 / 学校 四个页签 -->
    <div class="cd-head">
      <el-button circle text @click="navigateTo('/classes')">
        <el-icon><ArrowLeft /></el-icon>
      </el-button>
      <div class="min-w-0">
        <div class="flex items-center gap-2 min-w-0">
          <h1 class="text-xl font-semibold truncate">
            {{ cls?.name || cls?.identity || $t('pages.classes.id.classDetails') }}
          </h1>
          <el-tag v-if="cls?.name && cls?.identity" size="small" effect="plain" class="font-mono shrink-0">
            {{ cls.identity }}
          </el-tag>
          <el-tag v-if="school" size="small" type="info" effect="plain" class="shrink-0">
            {{ school.name }}
          </el-tag>
        </div>
        <div class="text-xs text-gray-400 mt-0.5">
          {{ $t('pages.classes.id.extra.subtitle') }}
        </div>
      </div>
      <div class="cd-actions" data-tour="cd-actions">
        <el-button size="small" @click="copyClassId">
          <el-icon class="mr-1"><CopyDocument /></el-icon>{{ $t('pages.classes.id.extra.copyClassId') }}
        </el-button>
        <!-- （2026-12-26 17:20）按日期换课入口 -->
        <el-button size="small" @click="openSwap">
          <el-icon class="mr-1"><Switch /></el-icon>{{ $t('pages.classes.id.extra.swapDay') }}
        </el-button>
        <el-button size="small" type="primary" plain @click="openBoard">
          <el-icon class="mr-1"><Picture /></el-icon>{{ $t('dashboard.viewBoard') }}
        </el-button>
        <el-button size="small" @click="openQr">
          <el-icon class="mr-1"><Cellphone /></el-icon>{{ $t('pages.classes.id.extra.qrNotify') }}
        </el-button>
      </div>
    </div>

    <el-tabs v-model="tab" class="cd-tabs" data-tour="cd-tabs">
      <!-- ───────────── 总览 ───────────── -->
      <el-tab-pane :label="$t('pages.classes.id.extra.tabOverview')" name="overview">
        <div class="cd-grid" data-tour="cd-grid">
          <div class="cd-card">
            <div class="cd-card-title">{{ $t('pages.classes.id.extra.ovResources') }}</div>
            <div class="cd-chips">
              <span
                v-for="chip in resourceChips"
                :key="chip.key"
                class="cd-chip"
                :class="chip.ok ? 'is-ok' : 'is-miss'"
              >
                <b>{{ chip.ok ? '✓' : '—' }}</b>{{ chip.label }}
                <i v-if="chip.ok" class="cd-chip-v">{{ chip.version }}</i>
              </span>
            </div>
            <div class="cd-card-foot">
              <span :class="missingRequired.length ? 'text-amber-500' : 'text-emerald-500'">
                {{ missingRequired.length
                  ? $t('pages.classes.id.extra.ovResourceMissing', { n: missingRequired.length })
                  : $t('pages.classes.id.extra.ovResourceReady') }}
              </span>
              <el-button size="small" text type="primary" @click="tab = 'resources'">
                {{ $t('pages.classes.id.extra.tabResources') }} ›
              </el-button>
            </div>
          </div>

          <div class="cd-card">
            <div class="cd-card-title">{{ $t('pages.classes.id.extra.ovDevices') }}</div>
            <div class="cd-big">
              <span :class="deviceStats.online ? 'text-emerald-500' : ''">{{ deviceStats.online }}</span>
              <span class="cd-big-sub">/{{ deviceStats.total }}</span>
            </div>
            <div class="cd-card-foot">
              <span class="text-xs text-gray-400">{{ $t('pages.classes.id.extra.ovDeviceHint') }}</span>
              <el-button size="small" text type="primary" @click="tab = 'devices'">
                {{ $t('pages.classes.id.extra.tabDevices') }} ›
              </el-button>
            </div>
          </div>

          <div class="cd-card">
            <div class="cd-card-title">{{ $t('pages.classes.id.extra.ovSchool') }}</div>
            <template v-if="school">
              <div class="text-base font-medium truncate">{{ school.name }}</div>
              <div class="text-xs text-gray-400 mt-1">
                {{ $t('pages.classes.id.extra.ovSchoolRole', { role: roleLabel(school.role) }) }}
              </div>
              <div class="cd-card-foot">
                <el-button size="small" text type="primary" @click="navigateTo(`/schools/${school.id}`)">
                  {{ $t('pages.classes.id.extra.ovSchoolOpen') }} ›
                </el-button>
              </div>
            </template>
            <template v-else>
              <div class="text-sm text-gray-400">{{ $t('pages.classes.id.extra.ovNoSchool') }}</div>
              <div class="cd-card-foot">
                <el-button size="small" text type="primary" @click="tab = 'school'">
                  {{ $t('pages.classes.id.extra.tabSchool') }} ›
                </el-button>
              </div>
            </template>
          </div>

          <div class="cd-card">
            <div class="cd-card-title">{{ $t('pages.classes.id.extra.ovQuick') }}</div>
            <div class="cd-quick">
              <el-button size="small" @click="tab = 'resources'">{{ $t('pages.classes.id.extra.tabResources') }}</el-button>
              <el-button size="small" @click="tab = 'devices'">{{ $t('pages.classes.id.extra.deploy') }}</el-button>
              <el-button size="small" @click="openQr">{{ $t('pages.classes.id.extra.qrNotify') }}</el-button>
              <el-button size="small" @click="openBoard">{{ $t('dashboard.viewBoard') }}</el-button>
            </div>
            <div class="cd-card-foot">
              <span class="text-xs text-gray-400">
                {{ $t('pages.classes.id.extra.ovIdentity', { id }) }}
              </span>
            </div>
          </div>
        </div>

        <el-alert
          v-if="missingRequired.length"
          type="warning"
          :closable="false"
          show-icon
          class="mt-3"
          :title="$t('pages.classes.id.extra.ovMissingTitle')"
        >
          <div class="text-sm">
            {{ missingRequired.map((s) => t(s.label)).join('、') }}
            {{ $t('pages.classes.id.extra.ovMissingAfter') }}
          </div>
        </el-alert>
      </el-tab-pane>

      <!-- ───────────── 资源关联 ───────────── -->
      <el-tab-pane :label="$t('pages.classes.id.extra.tabResources')" name="resources">
        <el-card v-loading="loading" shadow="never" class="cd-panel">
          <el-form label-position="top" @submit.prevent="doSave">
            <el-row :gutter="16">
              <el-col :xs="24" :sm="12">
                <el-form-item :label="$t('pages.classes.index.className')" required>
                  <el-input v-model="form.name" />
                </el-form-item>
              </el-col>
              <el-col :xs="24" :sm="12">
                <el-form-item :label="$t('pages.classes.id.classIdentity')">
                  <el-input v-model="form.identity" disabled />
                  <span class="text-xs text-gray-400">{{ $t('pages.classes.id.extra.identityImmutable') }}</span>
                </el-form-item>
              </el-col>
            </el-row>

            <el-divider content-position="left">{{ $t('components.resourceeditor.linkedResources') }}</el-divider>

            <el-row :gutter="16">
              <el-col :xs="24" :sm="12" v-for="sel in selectFields" :key="sel.key">
                <el-form-item :label="t(sel.label)" :required="sel.required">
                  <el-select
                    v-model="form[sel.key]"
                    clearable
                    :placeholder="sel.required ? $t('pages.classes.id.extra.pleaseSelect') : $t('pages.classes.id.extra.notLinkedOptional')"
                    class="w-full"
                  >
                    <el-option
                      v-for="r in resources[sel.listKey]"
                      :key="r._id"
                      :label="`${r.name}${r.version ? ' (v' + r.version + ')' : ''}`"
                      :value="r._id"
                    />
                  </el-select>
                  <span v-if="!sel.required" class="text-xs text-gray-400">{{ $t('pages.classes.id.extra.optionalUnlinkedHint') }}</span>
                  <span v-else-if="!resources[sel.listKey].length" class="text-xs text-amber-500">
                    {{ $t('pages.classes.id.extra.noResourceYet') }}
                  </span>
                </el-form-item>
              </el-col>
            </el-row>

            <el-divider />
            <div class="flex items-center gap-2">
              <el-button type="primary" :loading="saving" @click="doSave">{{ $t('pages.subaccounts.save') }}</el-button>
              <span v-if="missingRequired.length" class="text-xs text-amber-500">
                {{ $t('pages.classes.id.extra.saveMissingBefore') }}{{ missingRequired.map((s) => t(s.label)).join('、') }}
              </span>
            </div>
          </el-form>
        </el-card>
      </el-tab-pane>

      <!-- ───────────── 设备管理 ───────────── -->
      <el-tab-pane :label="$t('pages.classes.id.extra.tabDevices')" name="devices">
        <el-card shadow="never" class="cd-panel mb-4">
          <template #header>
            <div class="flex items-center justify-between flex-wrap gap-2">
              <span class="font-medium">{{ $t('pages.classes.id.extra.deviceTitle') }}</span>
              <div class="flex items-center gap-2">
                <span class="text-xs text-gray-400">
                  {{ $t('pages.classes.id.extra.ovDeviceOnline', { online: deviceStats.online, total: deviceStats.total }) }}
                </span>
                <el-button size="small" :loading="deviceLoading" @click="loadDevices">
                  {{ $t('pages.classes.index.extra.refresh') }}
                </el-button>
              </div>
            </div>
          </template>
          <el-table :data="devices" size="small" :empty-text="$t('pages.classes.id.extra.deviceEmpty')">
            <el-table-column :label="$t('pages.classes.id.extra.colStatus')" width="90">
              <template #default="{ row }">
                <el-tag :type="row.online ? 'success' : 'info'" size="small" effect="plain">
                  {{ row.online ? $t('pages.classes.id.extra.online') : $t('pages.classes.id.extra.offline') }}
                </el-tag>
              </template>
            </el-table-column>
            <el-table-column :label="$t('pages.classes.id.extra.colMac')" width="150">
              <template #default="{ row }">
                <span class="font-mono text-xs">{{ row.mac || '—' }}</span>
              </template>
            </el-table-column>
            <el-table-column :label="$t('pages.classes.id.extra.colLastSeen')" min-width="150">
              <template #default="{ row }">
                <span class="text-xs text-gray-500">{{ fmtTime(row.lastSeen) }}</span>
              </template>
            </el-table-column>
            <el-table-column :label="$t('pages.classes.id.extra.colPlugins')" width="80">
              <template #default="{ row }">
                <span class="text-xs">{{ row.plugins?.length || 0 }}</span>
              </template>
            </el-table-column>
            <el-table-column :label="$t('components.subjectseditor.actions')" width="230" align="right">
              <template #default="{ row }">
                <el-button size="small" text type="primary" :disabled="!row.online" @click="openNotify(row)">
                  {{ $t('pages.classes.id.extra.pushNotify') }}
                </el-button>
                <el-button size="small" text :disabled="!row.online" @click="doDataUpdated(row)">
                  {{ $t('pages.classes.id.extra.pushData') }}
                </el-button>
                <el-button size="small" text type="danger" :disabled="!row.online" @click="doRestart(row)">
                  {{ $t('pages.classes.id.extra.pushRestart') }}
                </el-button>
              </template>
            </el-table-column>
          </el-table>
          <div v-if="!devices.length" class="text-xs text-gray-400 mt-2">
            {{ $t('pages.classes.id.extra.deviceEmptyHint') }}
          </div>
        </el-card>

        <!-- 部署下发 -->
        <el-card class="cd-panel" v-if="canDeploy">
          <template #header>
            <span class="font-medium">{{ $t('pages.classes.id.extra.deploy') }}</span>
          </template>

          <el-alert type="info" :closable="false" show-icon class="mb-4">
            <template #title>{{ $t('pages.classes.id.extra.deploySteps') }}</template>
            <ol class="m-0 pl-4 text-sm">
              <li>{{ $t('pages.classes.id.extra.stepSave') }}</li>
              <li>{{ $t('pages.classes.id.extra.stepCopy') }} <code>ManagementPreset.json</code></li>
              <li>{{ $t('pages.classes.id.extra.stepPlace') }}</li>
              <li>{{ $t('pages.classes.id.extra.stepJoin') }}</li>
              <li v-if="bootstrapUrl">
                {{ $t('pages.classes.id.extra.bootstrapIntroBefore') }}<a :href="bootstrapUrl" target="_blank" class="underline">{{ $t('pages.classes.id.extra.bootstrapIntroLink') }}</a>{{ $t('pages.classes.id.extra.bootstrapIntroAfter') }}
              </li>
            </ol>
          </el-alert>

          <!-- 加入模式 -->
          <div class="mb-4">
            <div class="text-sm font-medium mb-2">{{ $t('pages.classes.id.extra.joinMode') }}</div>
            <el-radio-group v-model="presetMode" class="mb-3">
              <el-radio-button value="serverless">{{ $t('pages.classes.id.extra.staticConfig') }}</el-radio-button>
              <el-radio-button value="grpc">{{ $t('pages.classes.id.extra.grpcServer') }}</el-radio-button>
            </el-radio-group>
            <el-tooltip placement="top">
              <template #content>
                <p>{{ $t('pages.classes.id.extra.staticModeDesc') }}</p>
                <p>{{ $t('pages.classes.id.extra.grpcTooltipDesc') }}</p>
              </template>
              <el-text style="margin-left: 15px" class="inline cursor-pointer select-none relative top-1">
                <el-icon><QuestionFilled/></el-icon> {{ $t('pages.classes.id.extra.modeDifference') }}
              </el-text>
            </el-tooltip>
            <div v-if="presetMode === 'serverless'" class="text-xs text-gray-500">
              {{ $t('pages.classes.id.extra.staticModeHint') }}
            </div>
            <div v-else>
              <div class="text-xs text-gray-500 mb-2">
                {{ $t('pages.classes.id.extra.grpcLiveHint') }}
              </div>
              <el-input v-model="grpcAddress" size="small" :placeholder="$t('pages.classes.index.hostUrlExample')">
                <template #prepend>{{ $t('pages.classes.index.extra.grpcAddress') }}</template>
              </el-input>
              <div class="text-xs text-gray-500 mt-2 leading-relaxed">
                {{ $t('pages.classes.id.extra.grpcHint1Before') }}<b>{{ $t('pages.classes.id.extra.grpcHint1Bold') }}</b>{{ $t('pages.classes.id.extra.grpcHint1After') }}
                {{ $t('pages.classes.id.extra.grpcHint2') }}
                {{ $t('pages.classes.id.extra.grpcHint3Before') }} <code>https://域名</code>；
                {{ $t('pages.classes.id.extra.grpcHint4Before') }} <code>public_grpc_address</code>。
              </div>
              <el-alert
                v-if="grpcEndpoint.loaded && !grpcEndpoint.isConfigured"
                type="warning"
                :closable="false"
                show-icon
                class="mt-2"
                :title="$t('pages.classes.id.inferredAddressWarning')"
                :description="$t('pages.classes.id.inferredAddressHint')"
              />
              <GrpcProxyNotice :address="grpcAddress" />
            </div>
          </div>

          <pre class="text-xs bg-gray-50 dark:bg-neutral-700 p-3 rounded overflow-auto max-h-48 mb-3">{{ presetText }}</pre>

          <div class="flex gap-2">
            <el-button type="primary" @click="copyPreset">
              <el-icon class="mr-1"><CopyDocument /></el-icon>{{ $t('pages.classes.id.extra.copyConfig') }}
            </el-button>
            <el-button @click="downloadPreset">
              <el-icon class="mr-1"><Download /></el-icon>{{ $t('pages.classes.index.downloadConfigFile') }}
            </el-button>
          </div>
        </el-card>
        <el-card v-else class="cd-panel">
          <template #header>
            <span class="font-medium">{{ $t('pages.classes.id.extra.deploy') }}</span>
          </template>

          <el-alert type="warning" :closable="false" show-icon>
            <template #title>
              {{ $t('pages.classes.id.extra.linkBeforeDeploy') }}{{ missingRequired.map((s) => t(s.label)).join("、") || $t('pages.classes.id.requiredResources') }}{{ $t('pages.classes.id.extra.linkBeforeDeployAfter') }}
            </template>
            {{ $t('pages.classes.id.extra.requiredFieldsNote') }}
          </el-alert>
        </el-card>

        <!-- （2026-12-12 21:34）CW2 集控已独立成页，这里只留入口，避免两个地方各改一套 -->
        <el-card shadow="never" class="cd-panel">
          <div class="flex items-center justify-between flex-wrap gap-2">
            <div>
              <div class="text-sm font-medium">Class Widgets 2</div>
              <div class="text-xs text-gray-400 mt-1">{{ $t('pages.classes.id.extra.cw2MovedHint') }}</div>
            </div>
            <el-button size="small" type="primary" plain @click="openCw2">
              {{ $t('pages.classes.id.extra.cw2Open') }}
            </el-button>
          </div>
        </el-card>
      </el-tab-pane>

      <!-- ───────────── 学校 ───────────── -->
      <el-tab-pane :label="$t('pages.classes.id.extra.tabSchool')" name="school">
        <el-card shadow="never" class="cd-panel">
          <template v-if="school">
            <div class="text-base font-medium">{{ school.name }}</div>
            <div class="text-xs text-gray-400 mt-1">
              {{ $t('pages.classes.id.extra.ovSchoolRole', { role: roleLabel(school.role) }) }}
            </div>
            <div class="mt-3 flex gap-2">
              <el-button size="small" type="primary" plain @click="navigateTo(`/schools/${school.id}`)">
                {{ $t('pages.classes.id.extra.ovSchoolOpen') }}
              </el-button>
              <el-button size="small" @click="navigateTo('/schools')">
                {{ $t('pages.classes.id.extra.schoolAll') }}
              </el-button>
            </div>
          </template>
          <template v-else>
            <el-empty :image-size="90" :description="$t('pages.classes.id.extra.ovNoSchool')">
              <div class="text-xs text-gray-400 max-w-md mx-auto leading-relaxed">
                {{ $t('pages.classes.id.extra.schoolHint') }}
              </div>
              <div class="mt-3 flex gap-2 justify-center">
                <el-button size="small" type="primary" @click="navigateTo('/schools')">
                  {{ $t('pages.classes.id.extra.schoolGo') }}
                </el-button>
                <el-button size="small" @click="navigateTo('/classes')">
                  {{ $t('pages.classes.id.extra.schoolUpgrade') }}
                </el-button>
              </div>
            </el-empty>
          </template>
        </el-card>
      </el-tab-pane>
    </el-tabs>

    <!-- 单台设备发通知 -->
    <ResponsiveDrawer v-model:open="notifyVisible" :title="$t('pages.classes.id.extra.notifyTitle')">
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

    <NotifyQrDialog v-model="qrVisible" :class-id="id" />
  </div>
</template>

<script setup lang="ts">
import ResponsiveDrawer from "@/components/ui/ResponsiveDrawer.vue";
import { ArrowLeft, CopyDocument, Download, Picture, QuestionFilled, Cellphone } from "@element-plus/icons-vue";

const { t } = useI18n();
definePageMeta({ protected: true, title: "pageTitle.classDetail" });

const { buildPreset, copyPreset: doCopyPreset, downloadPreset: doDownloadPreset, defaultGrpcAddress, loadGrpcEndpoint, grpcEndpoint } = useManagementPreset();
const {
  url: bootstrapUrl,
  fetchUrl: fetchBootstrapUrl,
} = useBootstrapPlugin();

const route = useRoute();
const id = route.params.id as string;

// （2026-12-06 01:05）四个页签：总览 / 资源关联 / 设备管理 / 学校
const tab = ref<"overview" | "resources" | "devices" | "school">("overview");

/** 看板要的是班级 ID，这里直接给出去，省得用户自己去地址栏抠 */
function copyClassId() {
  navigator.clipboard.writeText(id).then(
    () => ElMessage.success(t("pages.classes.id.extra.classIdCopied", { id })),
    () => ElMessage.error(t("components.cw2centralpanel.copyFailed")),
  );
}

function openBoard() {
  if (!import.meta.client) return;
  window.open(`/board?id=${encodeURIComponent(id)}`, "_blank", "noopener");
}

/** （2026-12-12 21:36）CW2 集控在独立页面，带上当前班级 */
function openCw2() {
  navigateTo(`/cw2?classId=${encodeURIComponent(id)}`);
}

/** （2026-12-26 17:20）按日期换课：带上当前班级，默认今天 */
function openSwap() {
  navigateTo(`/swap?classId=${encodeURIComponent(id)}`);
}

// 扫码发通知：具体逻辑在 NotifyQrDialog 里，这里只负责开关
const qrVisible = ref(false);
function openQr() {
  qrVisible.value = true;
}
const loading = ref(false);
const saving = ref(false);
const cls = ref<any>({
  classplanId: null,
  timelayoutId: null,
  subjectsId: null,
  policyId: null,
});

/**
 * 关联资源字段。type 同时决定「拉哪个 list 接口」和「结果写进哪个 key」，
 * 两者共用一个声明，避免下标对不上。
 *
 * 之前这里是手写下标映射：请求了 5 个资源类型（含 settings）却只有 4 个 key，
 * 于是「设置」的列表被写进了 policies，「策略」下拉框里显示的其实是设置；
 * 真正的策略列表被写到了 resources[undefined]，页面上根本读不到。
 *
 * required 决定「部署下发」的门槛，也是表单上的必填标记；策略可选。
 *
 * label 存 i18n key，显示时再 t()，保证 no_prefix 切换语言后标签会更新。
 */
const selectFields = [
  { key: "classplanId", label: "components.home.quickstartupguide.archive", type: "classplan", listKey: "classplans", required: true },
  { key: "timelayoutId", label: "components.home.quickstartupguide.timeLayout", type: "timelayout", listKey: "timelayouts", required: true },
  { key: "subjectsId", label: "components.home.quickstartupguide.subjects", type: "subjects", listKey: "subjects", required: true },
  { key: "policyId", label: "composables.useciresource.policy", type: "policy", listKey: "policies", required: false },
] as const;

const form = reactive<Record<string, string>>({
  identity: "", name: "",
  classplanId: "", timelayoutId: "", subjectsId: "", policyId: "",
});

const resources = reactive<Record<string, any[]>>({
  classplans: [], timelayouts: [], subjects: [], policies: [],
});

function authHeaders() {
  return { Authorization: `Bearer ${localStorage.getItem("token")}` };
}

async function fetchAll() {
  loading.value = true;
  try {
    const [classRes, ...resourceResults] = await Promise.all([
      $fetch(`/api/v1/console/ci/class/${id}`, { headers: authHeaders() }),
      ...selectFields.map((s) =>
        $fetch(`/api/v1/console/ci/${s.type}/list`, { headers: authHeaders() }),
      ),
    ]);

    const data = (classRes as any).data;
    cls.value = data;
    form.identity = data.identity || "";
    form.name = data.name || "";

    resourceResults.forEach((r: any, i: number) => {
      resources[selectFields[i].listKey] = (r.data || []).map((item: any) => ({ ...item, _id: String(item._id) }));
    });

    // 填充已关联的 ID
    const refKeys = ["classplanId", "timelayoutId", "subjectsId", "policyId"];
    refKeys.forEach((k) => {
      const populated = data[k.replace("Id", "")]; // data.classplan, data.timelayout etc
      const raw = data[k]; // data.classplanId etc
      const rawStr = (() => {
        if (!raw) return "";
        if (typeof raw === "string") return raw;
        if (raw._id) return String(raw._id);
        if (raw.$oid) return raw.$oid;
        return String(raw);
      })();
      form[k] = populated?._id || rawStr;
    });
  } finally {
    loading.value = false;
  }
}

async function doSave() {
  if (missingRequired.value.length) {
    ElMessage.warning(t("pages.classes.id.extra.saveMissingBefore") + missingRequired.value.map((s) => t(s.label)).join("、") + t("pages.classes.id.extra.saveMissingAfter"));
    return;
  }
  saving.value = true;
  try {
    await $fetch(`/api/v1/console/ci/class/${id}`, {
      method: "PUT",
      headers: authHeaders(),
      body: {
        name: form.name,
        classplanId: form.classplanId || undefined,
        timelayoutId: form.timelayoutId || undefined,
        subjectsId: form.subjectsId || undefined,
        policyId: form.policyId || undefined,
      },
    });
    ElMessage.success(t("components.resourceeditor.saved"));
    await fetchAll();
  } catch (e: any) {
    ElMessage.error(t("components.resourceeditor.saveFailed"));
  } finally {
    saving.value = false;
  }
}

const missingRequired = computed(() =>
  selectFields.filter((s) => s.required && !form[s.key]),
);

/** 必填资源（档案 / 时间表 / 课程表）齐了才允许下发配置；策略可选 */
const canDeploy = computed(() => missingRequired.value.length === 0);

// ── 总览：资源四枚小标签（带版本号） ────────────────────────────────────────
const resourceChips = computed(() =>
  selectFields.map((s) => {
    const rid = form[s.key];
    const list = resources[s.listKey] || [];
    const hit = list.find((r: any) => String(r._id) === String(rid));
    return {
      key: s.key,
      label: t(s.label),
      ok: !!rid,
      version: hit?.version ? `v${hit.version}` : "",
    };
  }),
);

// ── 设备：只取属于这个班级的 ────────────────────────────────────────────────
const devices = ref<any[]>([]);
const deviceLoading = ref(false);
const deviceStats = computed(() => ({
  total: devices.value.length,
  online: devices.value.filter((d) => d.online).length,
}));

async function loadDevices() {
  deviceLoading.value = true;
  try {
    const res: any = await $fetch("/api/v1/console/ci/device-overview", { headers: authHeaders() });
    const all: any[] = res?.data?.grpc || [];
    devices.value = all.filter((d) => String(d.classId || "") === String(id));
  } catch {
    devices.value = [];
  } finally {
    deviceLoading.value = false;
  }
}

function fmtTime(v: any) {
  if (!v) return "—";
  const d = new Date(v);
  if (Number.isNaN(d.getTime())) return "—";
  return d.toLocaleString("zh-CN", { year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit" });
}

// ── 单台设备：发通知 / 刷新数据 / 重启 ──────────────────────────────────────
const notifyVisible = ref(false);
const notifySending = ref(false);
const notifyTarget = ref<any>(null);
const notifyForm = reactive({
  message: "",
  duration: 10,
  emergency: false,
  topmost: false,
  speech: false,
});

function openNotify(row: any) {
  notifyTarget.value = row;
  notifyForm.message = "";
  notifyForm.duration = 10;
  notifyForm.emergency = false;
  notifyForm.topmost = false;
  notifyForm.speech = false;
  notifyVisible.value = true;
}

async function sendNotify() {
  if (!notifyTarget.value || !notifyForm.message.trim()) return;
  notifySending.value = true;
  try {
    const res: any = await $fetch("/api/v1/console/ci/grpc/notification", {
      method: "POST",
      headers: authHeaders(),
      body: {
        cuids: [notifyTarget.value.cuid],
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
    } else {
      ElMessage.warning(t("pages.classes.id.extra.sendFailed"));
    }
  } catch (e: any) {
    ElMessage.error(e?.data?.msg || t("pages.classes.id.extra.sendFailed"));
  } finally {
    notifySending.value = false;
  }
}

async function doDataUpdated(row: any) {
  try {
    await $fetch("/api/v1/console/ci/grpc/data-updated", {
      method: "POST",
      headers: authHeaders(),
      body: { cuids: [row.cuid] },
    });
    ElMessage.success(t("pages.classes.id.extra.dataUpdatedSent"));
  } catch (e: any) {
    ElMessage.error(e?.data?.msg || t("pages.classes.id.extra.sendFailed"));
  }
}

async function doRestart(row: any) {
  try {
    await ElMessageBox.confirm(
      t("pages.classes.id.extra.restartConfirm"),
      t("pages.classes.id.extra.pushRestart"),
      { type: "warning" },
    );
  } catch {
    return;
  }
  try {
    await $fetch("/api/v1/console/ci/grpc/restart", {
      method: "POST",
      headers: authHeaders(),
      body: { cuids: [row.cuid] },
    });
    ElMessage.success(t("pages.classes.id.extra.restartSent"));
  } catch (e: any) {
    ElMessage.error(e?.data?.msg || t("pages.classes.id.extra.sendFailed"));
  }
}

// ── 学校归属 ────────────────────────────────────────────────────────────────
const school = ref<any>(null);
function roleLabel(role: string) {
  if (role === "owner") return t("pages.schools.index.creator");
  if (role === "admin") return t("pages.schools.index.admin");
  return t("pages.schools.index.member");
}

async function loadSchool() {
  const sid = cls.value?.schoolId ? String(cls.value.schoolId) : "";
  if (!sid) {
    school.value = null;
    return;
  }
  try {
    const res: any = await $fetch("/api/v1/console/ci/schools", { headers: authHeaders() });
    const list: any[] = Array.isArray(res?.data) ? res.data : [];
    school.value = list.find((s) => String(s.id) === sid) || { id: sid, name: t("pages.classes.id.extra.ovSchool"), role: "" };
  } catch {
    school.value = { id: sid, name: t("pages.classes.id.extra.ovSchool"), role: "" };
  }
}

// 加入模式：serverless（静态清单）/ grpc（集控服务器）
const presetMode = ref<"serverless" | "grpc">("serverless");
const grpcAddress = ref("");

const presetText = computed(() =>
  cls.value ? buildPreset(cls.value, presetMode.value, grpcAddress.value) : ""
);

function copyPreset() {
  if (cls.value) doCopyPreset(cls.value, presetMode.value, grpcAddress.value);
}

function downloadPreset() {
  if (cls.value) doDownloadPreset(cls.value, presetMode.value, grpcAddress.value);
}

onMounted(async () => {
  grpcAddress.value = defaultGrpcAddress();
  const initial = grpcAddress.value;
  await fetchAll();
  loadDevices();
  loadSchool();
  fetchBootstrapUrl();
  await loadGrpcEndpoint();
  // 拿到服务端配置后再刷新一次，但不要覆盖用户已经手改过的值
  if (grpcAddress.value === initial) grpcAddress.value = defaultGrpcAddress();
});
</script>

<style scoped>
/* （2026-12-06 01:05）班级详情：标题区与页签 */
.cd-head {
  display: flex;
  align-items: center;
  gap: 10px;
  margin-bottom: 12px;
  flex-wrap: wrap;
}
.cd-actions {
  margin-left: auto;
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}
.cd-tabs :deep(.el-tabs__header) {
  margin-bottom: 14px;
}

.cd-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(240px, 1fr));
  gap: 12px;
}
.cd-card {
  padding: 14px 16px;
  border: 1px solid var(--el-border-color-lighter);
  border-radius: 12px;
  background: var(--el-fill-color-blank);
  display: flex;
  flex-direction: column;
  min-height: 124px;
}
.cd-card-title {
  font-size: 12px;
  color: var(--el-text-color-secondary);
  margin-bottom: 8px;
}
.cd-card-foot {
  margin-top: auto;
  padding-top: 8px;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  font-size: 12px;
}
.cd-big {
  font-size: 28px;
  font-weight: 600;
  line-height: 1.1;
  font-variant-numeric: tabular-nums;
}
.cd-big-sub {
  font-size: 15px;
  font-weight: 500;
  color: var(--el-text-color-secondary);
}

.cd-chips {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}
.cd-chip {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 3px 8px;
  border-radius: 8px;
  font-size: 12px;
  border: 1px solid transparent;
}
.cd-chip.is-ok {
  background: var(--el-color-success-light-9);
  color: var(--el-color-success);
  border-color: var(--el-color-success-light-7);
}
.cd-chip.is-miss {
  background: var(--el-fill-color-light);
  color: var(--el-text-color-secondary);
}
.cd-chip-v {
  font-style: normal;
  opacity: 0.75;
}
.cd-quick {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}
.cd-quick :deep(.el-button) {
  margin-left: 0;
  flex: 0 0 auto;
}
.cd-panel {
  max-width: 900px;
}
</style>
