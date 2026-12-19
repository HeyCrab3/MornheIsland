<template>
  <div>
    <!-- （2026-12-19 02:25）P1.5：控制台「看板」单页：设备与配对 / 配置下发 / 素材库 -->
    <div class="flex items-start justify-between flex-wrap gap-3 mb-5">
      <div class="flex items-start gap-3">
        <!-- （2026-12-19 07:56）看板官方 Logo（来源：I:\Downloads\莫宁岛看板Logo (1).svg） -->
        <img src="/boards-logo.png" alt="莫宁岛看板" draggable="false" class="w-12 h-12 rounded-xl shrink-0 mt-0.5" />
        <div>
          <h1 class="text-2xl font-semibold mb-1">{{ $t('pages.boards.extra.title') }}</h1>
          <p class="text-sm text-gray-500 max-w-2xl">{{ $t('pages.boards.extra.desc') }}</p>
        </div>
      </div>
      <div class="flex items-center gap-2 flex-wrap">
        <el-select v-model="classId" filterable class="!w-64" @change="onClassChange">
          <el-option v-for="c in classes" :key="c.id" :label="c.name || c.id" :value="c.id" />
        </el-select>
        <el-button :loading="loading" :disabled="!classId" @click="refreshAll">
          <el-icon class="mr-1"><Refresh /></el-icon>{{ $t('pages.boards.extra.refresh') }}
        </el-button>
      </div>
    </div>

    <el-empty v-if="!classId && !loading" :description="$t('pages.boards.extra.noClass')" />

    <div v-else v-loading="loading">
      <el-tabs v-model="tab" @tab-change="onTabChange">
        <!-- ───────────── 设备与配对 ───────────── -->
        <el-tab-pane :label="$t('pages.boards.extra.tabDevices')" name="devices">
          <el-row :gutter="14">
            <el-col :xs="24" :lg="10">
              <el-card shadow="never" class="board-panel">
                <template #header>
                  <div class="flex items-center justify-between">
                    <span class="font-medium">{{ $t('pages.boards.extra.pairingTitle') }}</span>
                  </div>
                </template>
                <p class="text-sm text-gray-500 mb-3">{{ $t('pages.boards.extra.pairingDesc') }}</p>
                <div class="flex items-center gap-2 mb-3">
                  <el-input v-model="pairNote" maxlength="60" :placeholder="$t('pages.boards.extra.pairingNotePh')" />
                  <el-button type="primary" :loading="generating" @click="generateCode">{{ $t('pages.boards.extra.pairingGenerate') }}</el-button>
                </div>
                <div v-if="pairingCode" class="pair-box">
                  <div class="pair-code">{{ pairingCode }}</div>
                  <div class="text-xs text-gray-500 mt-1">
                    <template v-if="pairingLeft > 0">{{ $t('pages.boards.extra.pairingExpiresIn', { s: pairingLeft }) }}</template>
                    <template v-else>{{ $t('pages.boards.extra.pairingExpired') }}</template>
                  </div>
                  <div class="flex items-center justify-center gap-2 mt-2">
                    <el-button size="small" @click="copyText(pairingCode)">{{ $t('pages.boards.extra.pairingCopy') }}</el-button>
                    <el-button size="small" link type="primary" @click="generateCode">{{ $t('pages.boards.extra.pairingRegenerate') }}</el-button>
                  </div>
                </div>
                <el-alert type="warning" :closable="false" show-icon class="mt-3">
                  <template #title>{{ $t('pages.boards.extra.pairingTipTitle') }}</template>
                  {{ $t('pages.boards.extra.pairingTipBody') }}
                </el-alert>
              </el-card>
            </el-col>
            <el-col :xs="24" :lg="14">
              <el-card shadow="never" class="board-panel">
                <template #header>
                  <div class="flex items-center justify-between flex-wrap gap-2">
                    <span class="font-medium">{{ $t('pages.boards.extra.deviceList') }}</span>
                    <span class="text-xs text-gray-400">
                      {{ $t('pages.boards.extra.statsLine', { total: classDevices.length, online: onlineCount, stale: staleCount }) }}
                    </span>
                  </div>
                </template>
                <el-empty v-if="!classDevices.length" :description="$t('pages.boards.extra.deviceEmpty')" :image-size="70" />
                <el-table v-else :data="classDevices" size="small">
                  <el-table-column :label="$t('pages.boards.extra.colName')" min-width="150">
                    <template #default="{ row }">
                      <div class="font-medium">{{ row.name || '—' }}</div>
                      <div class="text-xs text-gray-400 font-mono truncate">{{ row.boardDeviceId }}</div>
                    </template>
                  </el-table-column>
                  <el-table-column :label="$t('pages.boards.extra.colStatus')" width="150">
                    <template #default="{ row }">
                      <el-tag v-if="row.revoked" size="small" type="danger" effect="plain">{{ $t('pages.boards.extra.stRevoked') }}</el-tag>
                      <el-tag v-else-if="row.disabled" size="small" type="warning" effect="plain">{{ $t('pages.boards.extra.stDisabled') }}</el-tag>
                      <el-tag v-else-if="row.online" size="small" type="success" effect="plain">{{ $t('pages.boards.extra.stOnline') }}</el-tag>
                      <el-tag v-else size="small" type="info" effect="plain">{{ $t('pages.boards.extra.stOffline') }}</el-tag>
                      <el-tag v-if="!row.revoked && row.configStale" size="small" type="warning" effect="plain" class="ml-1">{{ $t('pages.boards.extra.stStale') }}</el-tag>
                    </template>
                  </el-table-column>
                  <el-table-column :label="$t('pages.boards.extra.colConfig')" width="110">
                    <template #default="{ row }">
                      <span class="text-xs font-mono">r{{ row.appliedConfigRevision }} / r{{ row.configRevision }}</span>
                    </template>
                  </el-table-column>
                  <el-table-column :label="$t('pages.boards.extra.colLastSeen')" width="150">
                    <template #default="{ row }">
                      <span class="text-xs">{{ fmtTime(row.lastSeen) }}</span>
                    </template>
                  </el-table-column>
                  <el-table-column :label="$t('pages.boards.extra.colActions')" width="230" fixed="right">
                    <template #default="{ row }">
                      <el-button size="small" link type="primary" :disabled="row.revoked" @click="openMove(row)">{{ $t('pages.boards.extra.moveClass') }}</el-button>
                      <el-button size="small" link type="primary" :disabled="row.revoked" @click="renameDevice(row)">{{ $t('pages.boards.extra.rename') }}</el-button>
                      <el-button v-if="!row.revoked" size="small" link :type="row.disabled ? 'success' : 'warning'" @click="toggleDisable(row)">
                        {{ row.disabled ? $t('pages.boards.extra.enable') : $t('pages.boards.extra.disable') }}
                      </el-button>
                      <el-button size="small" link type="danger" :disabled="row.revoked" @click="revokeDevice(row)">{{ $t('pages.boards.extra.revoke') }}</el-button>
                    </template>
                  </el-table-column>
                </el-table>
                <p class="text-xs text-gray-400 mt-2">{{ $t('pages.boards.extra.deviceHint') }}</p>
              </el-card>
            </el-col>
          </el-row>
        </el-tab-pane>

        <!-- ───────────── 配置下发 ───────────── -->
        <el-tab-pane :label="$t('pages.boards.extra.tabConfig')" name="config">
          <el-card shadow="never" class="board-panel">
            <template #header>
              <div class="flex items-center justify-between flex-wrap gap-2">
                <span class="font-medium">{{ $t('pages.boards.extra.configTitle') }}</span>
                <span v-if="cfg" class="text-xs text-gray-400">
                  {{ $t('pages.boards.extra.revisionLabel', { rev: cfg.revision }) }} · {{ $t('pages.boards.extra.updatedAt', { at: fmtTime(cfg.updatedAt) }) }}
                </span>
              </div>
            </template>

            <el-alert type="info" :closable="false" show-icon class="mb-4">
              <template #title>{{ $t('pages.boards.extra.configDescTitle') }}</template>
              {{ $t('pages.boards.extra.configDesc') }}
            </el-alert>

            <div class="flex items-center gap-2 flex-wrap mb-3">
              <el-radio-group v-model="scope" size="small" @change="applyDraftForScope">
                <el-radio-button value="class">{{ $t('pages.boards.extra.scopeClass') }}</el-radio-button>
                <el-radio-button value="account" :disabled="!cfg?.can?.editAccount">{{ $t('pages.boards.extra.scopeAccount') }}</el-radio-button>
                <el-radio-button value="device" :disabled="!cfg?.can?.editDevice">{{ $t('pages.boards.extra.scopeDevice') }}</el-radio-button>
                <el-radio-button value="school" :disabled="!hasSchool">{{ $t('pages.boards.extra.scopeSchool') }}</el-radio-button>
              </el-radio-group>
              <el-select v-if="scope === 'device'" v-model="deviceId" size="small" class="!w-56" :placeholder="$t('pages.boards.extra.pickDevice')" @change="onDevicePick">
                <el-option v-for="d in activeDevices" :key="d.boardDeviceId" :label="d.name || d.boardDeviceId" :value="d.boardDeviceId" />
              </el-select>
              <el-select v-if="scope === 'school'" v-model="schoolPickId" size="small" class="!w-56" placeholder="学校" @change="loadSchoolCfg">
                <el-option v-for="s in schoolOptions" :key="s.id || s._id" :label="s.name" :value="s.id || s._id" />
              </el-select>
              <span class="text-xs text-gray-400" v-if="scope === 'account'">{{ $t('pages.boards.extra.scopeAccountHint') }}</span>
              <span class="text-xs text-gray-400" v-if="scope === 'school'">{{ $t('pages.boards.extra.scopeSchoolHint') }}</span>
            </div>

            <el-alert v-if="scope === 'school' && schoolCfg && !schoolCfg.canEdit" type="warning" :closable="false" show-icon class="mb-3">
              {{ $t('pages.boards.extra.schoolReadonly') }}
            </el-alert>
            <el-alert v-if="locked.length" type="warning" :closable="false" show-icon class="mb-3">
              <template #title>{{ $t('pages.boards.extra.lockedBannerTitle') }}</template>
              {{ $t('pages.boards.extra.lockedBannerBody') }} <code>{{ locked.join('、') }}</code>
            </el-alert>

            <el-form label-width="150px" label-position="left" class="board-form" v-if="cfg">
              <el-divider content-position="left">{{ $t('pages.boards.extra.groupLook') }}</el-divider>
              <el-form-item :label="$t('pages.boards.extra.fTheme')">
                <el-radio-group v-model="draft.theme" :disabled="isLocked('theme')">
                  <el-radio-button value="light">{{ $t('pages.boards.extra.themeLight') }}</el-radio-button>
                  <el-radio-button value="dark">{{ $t('pages.boards.extra.themeDark') }}</el-radio-button>
                </el-radio-group>
                <el-checkbox v-if="scope === 'school'" v-model="lockDraft.theme" class="ml-3">{{ $t('pages.boards.extra.lockThis') }}</el-checkbox>
              </el-form-item>
              <el-form-item :label="$t('pages.boards.extra.fScale')">
                <el-input-number v-model="draft.scale" :min="60" :max="200" :step="5" :disabled="isLocked('scale')" />
                <el-checkbox v-if="scope === 'school'" v-model="lockDraft.scale" class="ml-3">{{ $t('pages.boards.extra.lockThis') }}</el-checkbox>
              </el-form-item>
              <el-form-item :label="$t('pages.boards.extra.fBgType')">
                <el-radio-group v-model="draft.bgType" :disabled="isLocked('bgType')">
                  <el-radio-button value="gradient">{{ $t('pages.boards.extra.bgGradient') }}</el-radio-button>
                  <el-radio-button value="image">{{ $t('pages.boards.extra.bgImage') }}</el-radio-button>
                  <!-- （2026-12-19 19:20）新版桌面看板支持「必应每日一图」背景 -->
                  <el-radio-button value="bing">{{ $t('pages.boards.extra.bgBing') }}</el-radio-button>
                </el-radio-group>
                <span v-if="scope === 'school'" class="ml-3 text-xs text-gray-400">{{ $t('pages.boards.extra.bgPairLockHint') }}</span>
              </el-form-item>
              <el-form-item v-if="draft.bgType !== 'bing'" :label="$t('pages.boards.extra.fBgValue')">
                <el-input v-model="draft.bgValue" :disabled="isLocked('bgType') || isLocked('bgValue')" :placeholder="$t('pages.boards.extra.bgValuePh')" />
              </el-form-item>
              <el-form-item v-if="draft.bgType === 'image'" :label="$t('pages.boards.extra.fBgCredit')">
                <el-input v-model="draft.bgCredit" maxlength="200" :disabled="isLocked('bgCredit')" :placeholder="$t('pages.boards.extra.fBgCreditPh')" />
              </el-form-item>
              <el-form-item :label="$t('pages.boards.extra.fTextShadow')">
                <el-select v-model="draft.textShadow" class="!w-48" :disabled="isLocked('textShadow')">
                  <el-option label="auto" value="auto" />
                  <el-option label="dark" value="dark" />
                  <el-option label="light" value="light" />
                  <el-option label="none" value="none" />
                </el-select>
              </el-form-item>

              <el-divider content-position="left">{{ $t('pages.boards.extra.groupContent') }}</el-divider>
              <el-form-item :label="$t('pages.boards.extra.fShowClock')"><el-switch v-model="draft.showClock" :disabled="isLocked('showClock')" /></el-form-item>
              <el-form-item :label="$t('pages.boards.extra.fShowSeconds')"><el-switch v-model="draft.showSeconds" :disabled="isLocked('showSeconds')" /></el-form-item>
              <el-form-item :label="$t('pages.boards.extra.fShowDate')"><el-switch v-model="draft.showDate" :disabled="isLocked('showDate')" /></el-form-item>
              <el-form-item :label="$t('pages.boards.extra.fShowSubject')"><el-switch v-model="draft.showSubject" :disabled="isLocked('showSubject')" /></el-form-item>
              <el-form-item :label="$t('pages.boards.extra.fShowWeather')"><el-switch v-model="draft.showWeather" :disabled="isLocked('showWeather')" /></el-form-item>
              <el-form-item :label="$t('pages.boards.extra.fShowTimetable')"><el-switch v-model="draft.showTimetable" :disabled="isLocked('showTimetable')" /></el-form-item>
              <el-form-item :label="$t('pages.boards.extra.fShowQuote')"><el-switch v-model="draft.showQuote" :disabled="isLocked('showQuote')" /></el-form-item>
              <el-form-item :label="$t('pages.boards.extra.fShowVersion')"><el-switch v-model="draft.showVersion" :disabled="isLocked('showVersion')" /></el-form-item>
              <el-form-item :label="$t('pages.boards.extra.fShowNotice')"><el-switch v-model="draft.showNotice" :disabled="isLocked('showNotice')" /></el-form-item>
              <el-form-item :label="$t('pages.boards.extra.fShowHints')"><el-switch v-model="draft.showHints" :disabled="isLocked('showHints')" /></el-form-item>
              <el-form-item :label="$t('pages.boards.extra.fWarningSpeed')">
                <el-input-number v-model="draft.warningSpeed" :min="2" :max="12" :disabled="isLocked('warningSpeed')" />
              </el-form-item>
              <el-form-item :label="$t('pages.boards.extra.fTermStart')">
                <el-input v-model="draft.termStart" class="!w-48" placeholder="YYYY-MM-DD" :disabled="isLocked('termStart')" />
              </el-form-item>
              <el-form-item :label="$t('pages.boards.extra.fWeatherLocation')">
                <el-input v-model="draft.weatherLocation" class="!w-48" :disabled="isLocked('weatherLocation')" />
                <el-input v-model="draft.weatherLocationName" class="!w-48 ml-2" :placeholder="$t('pages.boards.extra.fWeatherLocationName')" :disabled="isLocked('weatherLocationName')" />
              </el-form-item>
              <el-form-item :label="$t('pages.boards.extra.fNotice')">
                <el-input v-model="draft.notice" type="textarea" :rows="4" :disabled="isLocked('notice')" />
              </el-form-item>

              <el-divider content-position="left">{{ $t('pages.boards.extra.groupLayout') }}</el-divider>
              <div v-for="lk in layoutKeys" :key="lk" class="flex items-center gap-2 mb-2 flex-wrap">
                <span class="w-24 text-sm">{{ layoutLabel(lk) }}</span>
                <span class="text-xs text-gray-400">x</span>
                <el-input-number v-model="draft.layout[lk].x" :min="0" :max="100" size="small" :disabled="isLocked('layout.' + lk)" />
                <span class="text-xs text-gray-400">y</span>
                <el-input-number v-model="draft.layout[lk].y" :min="0" :max="100" size="small" :disabled="isLocked('layout.' + lk)" />
                <el-checkbox v-if="scope === 'school'" v-model="lockDraft['layout.' + lk]">{{ $t('pages.boards.extra.lockThis') }}</el-checkbox>
              </div>

              <el-divider content-position="left">{{ $t('pages.boards.extra.groupPresentation') }}</el-divider>
              <el-form-item :label="$t('pages.boards.extra.fSound')"><el-switch v-model="draft.presentation.sound" :disabled="isLocked('presentation.sound')" /></el-form-item>
              <el-form-item :label="$t('pages.boards.extra.fVolume')">
                <el-input-number v-model="draft.presentation.volume" :min="0" :max="1" :step="0.1" :precision="1" :disabled="isLocked('presentation.volume')" />
              </el-form-item>
              <el-form-item :label="$t('pages.boards.extra.fSpeak')"><el-switch v-model="draft.presentation.speak" :disabled="isLocked('presentation.speak')" /></el-form-item>

              <el-form-item>
                <el-button type="primary" :loading="saving" :disabled="scope === 'school' && schoolCfg && !schoolCfg.canEdit" @click="saveConfig">{{ $t('pages.boards.extra.saveConfig') }}</el-button>
                <el-button :loading="saving" @click="resetLayer">{{ $t('pages.boards.extra.resetLayer') }}</el-button>
                <el-button link type="primary" @click="loadConfig()">{{ $t('pages.boards.extra.reload') }}</el-button>
              </el-form-item>
            </el-form>

            <el-alert v-if="cfg" type="success" :closable="false" show-icon class="mt-2">
              <template #title>{{ $t('pages.boards.extra.effectiveTitle') }}</template>
              <div class="flex flex-wrap gap-x-4 gap-y-1 text-xs font-mono">
                <span v-for="(v, k) in cfg.sources" :key="k">{{ k }} = {{ shortVal(cfg.values[k]) }} <em class="not-italic text-gray-400">({{ v }})</em></span>
              </div>
            </el-alert>
          </el-card>
        </el-tab-pane>

        <!-- ───────────── 素材库 ───────────── -->
        <el-tab-pane :label="$t('pages.boards.extra.tabAssets')" name="assets">
          <el-card shadow="never" class="board-panel">
            <template #header>
              <div class="flex items-center justify-between flex-wrap gap-2">
                <span class="font-medium">{{ $t('pages.boards.extra.assetsTitle') }}</span>
                <div class="flex items-center gap-2">
                  <input ref="fileInput" type="file" accept="image/*" class="hidden" @change="onUploadFile" />
                  <el-button type="primary" :loading="uploading" @click="pickFile">{{ $t('pages.boards.extra.upload') }}</el-button>
                  <el-button :loading="assetsLoading" @click="loadAssets">{{ $t('pages.boards.extra.refresh') }}</el-button>
                </div>
              </div>
            </template>
            <p class="text-sm text-gray-500 mb-3">{{ $t('pages.boards.extra.assetsDesc') }}</p>
            <el-empty v-if="!assets.length" :description="$t('pages.boards.extra.assetEmpty')" :image-size="70" />
            <div v-else class="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-4 gap-3">
              <div v-for="a in assets" :key="a.id" class="asset-card">
                <img :src="a.url" :alt="a.id" class="asset-img" />
                <div class="text-xs font-mono truncate mt-1" :title="a.id">{{ a.id.slice(0, 16) }}…</div>
                <div class="text-xs text-gray-400">{{ fmtSize(a.size) }} · {{ a.mime }}</div>
                <div class="flex items-center gap-2 mt-1">
                  <el-button size="small" link type="primary" @click="useAsset(a)">{{ $t('pages.boards.extra.useAsset') }}</el-button>
                  <el-button size="small" link type="primary" @click="copyText(assetFullUrl(a))">{{ $t('pages.boards.extra.copyUrl') }}</el-button>
                  <el-button size="small" link type="danger" @click="deleteAsset(a)">{{ $t('pages.boards.extra.deleteAsset') }}</el-button>
                </div>
              </div>
            </div>
          </el-card>
        </el-tab-pane>
      </el-tabs>
    </div>

    <!-- 改班对话框 -->
    <el-dialog v-model="moveDialog" :title="$t('pages.boards.extra.moveClassTitle')" width="420px">
      <p class="text-sm text-gray-500 mb-2">{{ moveTarget?.name }} →</p>
      <el-select v-model="moveToClassId" filterable class="!w-full">
        <el-option v-for="c in classes" :key="c.id" :label="c.name || c.id" :value="c.id" :disabled="c.id === moveTarget?.classId" />
      </el-select>
      <template #footer>
        <el-button @click="moveDialog = false">{{ $t('pages.boards.extra.cancel') }}</el-button>
        <el-button type="primary" :loading="moving" :disabled="!moveToClassId" @click="doMoveClass">{{ $t('pages.boards.extra.confirm') }}</el-button>
      </template>
    </el-dialog>
  </div>
</template>

<script setup lang="ts">
import { Refresh } from "@element-plus/icons-vue";

const { t } = useI18n();
definePageMeta({ protected: true, title: "pageTitle.boards" });

const authHeaders = () => ({ Authorization: `Bearer ${localStorage.getItem("token")}` });

const loading = ref(false);
const tab = ref("devices");
const classes = ref<any[]>([]);
const devices = ref<any[]>([]);
const schools = ref<any[]>([]);
const classId = ref("");

// ── 配对 ──
const generating = ref(false);
const pairNote = ref("");
const pairingCode = ref("");
const pairExpiresAt = ref(0);
const pairingLeft = ref(0);
let pairTimer: any = null;

// ── 设备 ──
const moveDialog = ref(false);
const moveTarget = ref<any>(null);
const moveToClassId = ref("");
const moving = ref(false);

// ── 配置 ──
const cfg = ref<any>(null);
const scope = ref("class");
const deviceId = ref("");
const draft = ref<any>({});
const schoolCfg = ref<any>(null);
const schoolPickId = ref("");
const saving = ref(false);

// ── 素材 ──
const assets = ref<any[]>([]);
const assetsLoading = ref(false);
const uploading = ref(false);
const fileInput = ref<HTMLInputElement | null>(null);

const layoutKeys = ["clock", "subject", "weather", "notice"];

function layoutLabel(k: string): string {
  const map: Record<string, string> = {
    clock: t("pages.boards.extra.layout.clock"),
    subject: t("pages.boards.extra.layout.subject"),
    weather: t("pages.boards.extra.layout.weather"),
    notice: t("pages.boards.extra.layout.notice"),
  };
  return map[k] || k;
}

const classDevices = computed(() => devices.value.filter((d: any) => d.classId === classId.value));
const activeDevices = computed(() => classDevices.value.filter((d: any) => !d.revoked));
const onlineCount = computed(() => classDevices.value.filter((d: any) => d.online).length);
const staleCount = computed(() => classDevices.value.filter((d: any) => d.configStale && !d.revoked).length);
const hasSchool = computed(() => !!cfg.value?.schoolId);
const schoolOptions = computed(() => {
  const list = (schools.value || []).slice();
  if (cfg.value?.schoolId && !list.some((s: any) => (s.id || s._id) === cfg.value.schoolId)) {
    list.push({ id: cfg.value.schoolId, name: cfg.value.schoolName || cfg.value.schoolId });
  }
  return list;
});
const locked = computed<string[]>(() => {
  if (scope.value === "school") return [];
  return cfg.value?.lockedKeys || [];
});
const lockDraft = reactive<Record<string, boolean>>({});

function fmtTime(t: any): string {
  if (!t) return "—";
  const d = new Date(t);
  if (Number.isNaN(d.getTime())) return "—";
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getMonth() + 1}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`;
}
function fmtSize(n: number): string {
  if (!n) return "0 B";
  if (n < 1024) return n + " B";
  if (n < 1024 * 1024) return (n / 1024).toFixed(1) + " KB";
  return (n / 1024 / 1024).toFixed(2) + " MB";
}
function shortVal(v: any): string {
  if (v === undefined) return "undefined";
  if (v === null) return "null";
  const s = typeof v === "object" ? JSON.stringify(v) : String(v);
  return s.length > 26 ? s.slice(0, 26) + "…" : s;
}
function isLocked(path: string): boolean {
  return scope.value !== "school" && locked.value.includes(path);
}
function clone<T>(x: T): T {
  return JSON.parse(JSON.stringify(x ?? null));
}

async function copyText(text: string) {
  try {
    await navigator.clipboard.writeText(text);
    ElMessage.success(t("pages.boards.extra.copied"));
  } catch {
    ElMessage.warning(text);
  }
}

// ─── 数据加载 ───
async function fetchDevices() {
  const res: any = await $fetch("/api/v1/console/board/devices", { headers: authHeaders() });
  const d = res?.data || {};
  classes.value = d.classes || [];
  devices.value = d.devices || [];
  schools.value = d.schools || [];
}

async function refreshAll() {
  if (!classId.value) return;
  loading.value = true;
  try {
    await fetchDevices();
    await loadConfig();
    if (tab.value === "assets") await loadAssets();
  } catch (e: any) {
    ElMessage.error(e?.data?.msg || t("pages.boards.extra.loadFailed"));
  } finally {
    loading.value = false;
  }
}

function onClassChange() {
  pairingCode.value = "";
  cfg.value = null;
  schoolCfg.value = null;
  deviceId.value = "";
  assets.value = [];
  refreshAll();
}

function onTabChange(name: any) {
  if (name === "config") void loadConfig();
  if (name === "assets") void loadAssets();
}

// ─── 配对 ───
function tickPair() {
  pairingLeft.value = pairingCode.value ? Math.max(0, Math.ceil((pairExpiresAt.value - Date.now()) / 1000)) : 0;
}
async function generateCode() {
  if (!classId.value) return;
  generating.value = true;
  try {
    const res: any = await $fetch("/api/v1/console/board/pairing-codes", {
      method: "POST",
      headers: authHeaders(),
      body: { classId: classId.value, note: pairNote.value || undefined },
    });
    const d = res?.data || {};
    pairingCode.value = d.code || "";
    pairExpiresAt.value = d.expiresAt ? new Date(d.expiresAt).getTime() : Date.now() + 300000;
    tickPair();
    if (pairTimer) clearInterval(pairTimer);
    pairTimer = setInterval(tickPair, 1000);
  } catch (e: any) {
    ElMessage.error(e?.data?.msg || t("pages.boards.extra.pairingFailed"));
  } finally {
    generating.value = false;
  }
}

// ─── 设备操作 ───
async function renameDevice(row: any) {
  try {
    const { value } = await ElMessageBox.prompt(t("pages.boards.extra.renamePrompt"), t("pages.boards.extra.rename"), {
      inputValue: row.name || "",
      confirmButtonText: t("pages.boards.extra.confirm"),
      cancelButtonText: t("pages.boards.extra.cancel"),
    });
    await $fetch(`/api/v1/console/board/devices/${encodeURIComponent(row.boardDeviceId)}/rename`, {
      method: "POST",
      headers: authHeaders(),
      body: { name: String(value || "").trim() },
    });
    ElMessage.success(t("pages.boards.extra.actionOk"));
    await fetchDevices();
    await loadConfig();
  } catch (e: any) {
    if (e === "cancel" || e === "close") return;
    ElMessage.error(e?.data?.msg || t("pages.boards.extra.actionFailed"));
  }
}

async function toggleDisable(row: any) {
  try {
    await ElMessageBox.confirm(row.disabled ? t("pages.boards.extra.enableConfirm") : t("pages.boards.extra.disableConfirm"), t("pages.boards.extra.confirm"), {
      confirmButtonText: t("pages.boards.extra.confirm"),
      cancelButtonText: t("pages.boards.extra.cancel"),
      type: "warning",
    });
  } catch {
    return;
  }
  try {
    await $fetch(`/api/v1/console/board/devices/${encodeURIComponent(row.boardDeviceId)}/disable`, {
      method: "POST",
      headers: authHeaders(),
      body: { disabled: !row.disabled },
    });
    ElMessage.success(t("pages.boards.extra.actionOk"));
    await refreshAll();
  } catch (e: any) {
    ElMessage.error(e?.data?.msg || t("pages.boards.extra.actionFailed"));
  }
}

function openMove(row: any) {
  moveTarget.value = row;
  moveToClassId.value = "";
  moveDialog.value = true;
}
async function doMoveClass() {
  if (!moveTarget.value || !moveToClassId.value) return;
  moving.value = true;
  try {
    await $fetch(`/api/v1/console/board/devices/${encodeURIComponent(moveTarget.value.boardDeviceId)}/class`, {
      method: "POST",
      headers: authHeaders(),
      body: { classId: moveToClassId.value },
    });
    moveDialog.value = false;
    ElMessage.success(t("pages.boards.extra.actionOk"));
    await refreshAll();
  } catch (e: any) {
    ElMessage.error(e?.data?.msg || t("pages.boards.extra.actionFailed"));
  } finally {
    moving.value = false;
  }
}

async function revokeDevice(row: any) {
  try {
    await ElMessageBox.confirm(t("pages.boards.extra.revokeConfirmText"), t("pages.boards.extra.revoke"), {
      confirmButtonText: t("pages.boards.extra.confirm"),
      cancelButtonText: t("pages.boards.extra.cancel"),
      type: "warning",
    });
  } catch {
    return;
  }
  try {
    await $fetch(`/api/v1/console/board/devices/${encodeURIComponent(row.boardDeviceId)}/revoke`, {
      method: "POST",
      headers: authHeaders(),
      body: {},
    });
    ElMessage.success(t("pages.boards.extra.actionOk"));
    await refreshAll();
  } catch (e: any) {
    ElMessage.error(e?.data?.msg || t("pages.boards.extra.actionFailed"));
  }
}

// ─── 配置 ───
function normalizeDraft(values: any, defaults: any) {
  const d = clone(values || {});
  const out: any = { ...(defaults || {}), ...d };
  out.layout = { ...((defaults || {}).layout || {}) };
  for (const k of layoutKeys) {
    out.layout[k] = { ...((defaults || {}).layout?.[k] || { x: 50, y: 50 }), ...(d.layout?.[k] || {}) };
  }
  out.presentation = { ...((defaults || {}).presentation || {}), ...(d.presentation || {}) };
  return out;
}

async function loadConfig(keepScope = true) {
  if (!classId.value) return;
  try {
    let url = `/api/v1/console/board/config?classId=${encodeURIComponent(classId.value)}`;
    if (deviceId.value) url += `&deviceBoardDeviceId=${encodeURIComponent(deviceId.value)}`;
    const res: any = await $fetch(url, { headers: authHeaders() });
    cfg.value = res?.data || null;
    if (cfg.value && !deviceId.value) {
      const first = activeDevices.value[0]?.boardDeviceId;
      if (first) deviceId.value = first;
    }
    if (!keepScope) scope.value = "class";
    applyDraftForScope();
  } catch (e: any) {
    ElMessage.error(e?.data?.msg || t("pages.boards.extra.loadFailed"));
  }
}

function applyDraftForScope() {
  if (!cfg.value) return;
  if (scope.value === "school") {
    if (!schoolPickId.value) schoolPickId.value = cfg.value.schoolId || "";
    void loadSchoolCfg();
    return;
  }
  const layer = cfg.value.layers?.[scope.value];
  draft.value = normalizeDraft(layer?.values || {}, cfg.value.defaults);
  syncLocksFromCfg();
}

function syncLocksFromCfg() {
  for (const key of Object.keys(lockDraft)) delete lockDraft[key];
  if (scope.value === "school" && schoolCfg.value) {
    for (const k of schoolCfg.value.layer?.lockedKeys || []) lockDraft[k] = true;
  }
}

async function loadSchoolCfg() {
  if (!schoolPickId.value) return;
  try {
    const res: any = await $fetch(`/api/v1/console/board/config?schoolId=${encodeURIComponent(schoolPickId.value)}`, { headers: authHeaders() });
    schoolCfg.value = res?.data || null;
    if (schoolCfg.value) {
      draft.value = normalizeDraft(schoolCfg.value.layer?.values || {}, schoolCfg.value.defaults);
      for (const key of Object.keys(lockDraft)) delete lockDraft[key];
      for (const k of schoolCfg.value.layer?.lockedKeys || []) lockDraft[k] = true;
    }
  } catch (e: any) {
    ElMessage.error(e?.data?.msg || t("pages.boards.extra.loadFailed"));
  }
}

async function onDevicePick() {
  if (deviceId.value) await loadConfig();
}

function lockedKeysForSave(): string[] {
  if (scope.value !== "school") return [];
  const out = new Set<string>();
  for (const [k, v] of Object.entries(lockDraft)) if (v) out.add(k);
  if (out.has("bgType") || out.has("bgValue")) {
    out.add("bgType");
    out.add("bgValue");
  }
  return [...out];
}

async function saveConfig() {
  if (!cfg.value) return;
  saving.value = true;
  try {
    let res: any;
    if (scope.value === "class") {
      res = await $fetch("/api/v1/console/board/config/class", {
        method: "PUT",
        headers: authHeaders(),
        body: { classId: classId.value, values: draft.value, expectedRevision: cfg.value.revision },
      });
    } else if (scope.value === "account") {
      res = await $fetch("/api/v1/console/board/config/account", {
        method: "PUT",
        headers: authHeaders(),
        body: { classId: classId.value, values: draft.value },
      });
    } else if (scope.value === "device") {
      if (!deviceId.value) {
        ElMessage.warning(t("pages.boards.extra.pickDevice"));
        return;
      }
      res = await $fetch("/api/v1/console/board/config/device", {
        method: "PUT",
        headers: authHeaders(),
        body: { boardDeviceId: deviceId.value, values: draft.value, expectedRevision: cfg.value.revision },
      });
    } else {
      if (!schoolPickId.value) return;
      const lk = lockedKeysForSave();
      res = await $fetch("/api/v1/console/board/config/school", {
        method: "PUT",
        headers: authHeaders(),
        body: { schoolId: schoolPickId.value, values: draft.value, lockedKeys: lk },
      });
    }
    const ignored = res?.data?.ignoredLockedKeys || [];
    if (ignored.length) ElMessage.warning(t("pages.boards.extra.ignoredLocked", { keys: ignored.join("、") }));
    ElMessage.success(t("pages.boards.extra.saved"));
    await fetchDevices();
    if (scope.value === "school") await loadSchoolCfg();
    await loadConfig();
  } catch (e: any) {
    ElMessage.error(e?.data?.msg || t("pages.boards.extra.saveFailed"));
    if (e?.statusCode === 409 || e?.data?.code === 409) await loadConfig();
  } finally {
    saving.value = false;
  }
}

async function resetLayer() {
  try {
    await ElMessageBox.confirm(t("pages.boards.extra.resetConfirm"), t("pages.boards.extra.resetLayer"), {
      confirmButtonText: t("pages.boards.extra.confirm"),
      cancelButtonText: t("pages.boards.extra.cancel"),
      type: "warning",
    });
  } catch {
    return;
  }
  saving.value = true;
  try {
    if (scope.value === "class") {
      await $fetch("/api/v1/console/board/config/class", { method: "PUT", headers: authHeaders(), body: { classId: classId.value, values: {}, expectedRevision: cfg.value.revision } });
    } else if (scope.value === "account") {
      await $fetch("/api/v1/console/board/config/account", { method: "PUT", headers: authHeaders(), body: { classId: classId.value, values: {} } });
    } else if (scope.value === "device") {
      await $fetch("/api/v1/console/board/config/device", { method: "PUT", headers: authHeaders(), body: { boardDeviceId: deviceId.value, values: {}, expectedRevision: cfg.value.revision } });
    } else if (schoolPickId.value) {
      await $fetch("/api/v1/console/board/config/school", { method: "PUT", headers: authHeaders(), body: { schoolId: schoolPickId.value, values: {}, lockedKeys: [] } });
      await loadSchoolCfg();
    }
    ElMessage.success(t("pages.boards.extra.saved"));
    await fetchDevices();
    await loadConfig();
  } catch (e: any) {
    ElMessage.error(e?.data?.msg || t("pages.boards.extra.saveFailed"));
  } finally {
    saving.value = false;
  }
}

// ─── 素材 ───
async function loadAssets() {
  if (!classId.value) return;
  assetsLoading.value = true;
  try {
    const res: any = await $fetch("/api/v1/console/board/assets", { headers: authHeaders() });
    assets.value = res?.data?.assets || [];
  } catch (e: any) {
    ElMessage.error(e?.data?.msg || t("pages.boards.extra.loadFailed"));
  } finally {
    assetsLoading.value = false;
  }
}

function pickFile() {
  fileInput.value?.click();
}

function readAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const fr = new FileReader();
    fr.onload = () => resolve(String(fr.result || ""));
    fr.onerror = () => reject(new Error("read_failed"));
    fr.readAsDataURL(file);
  });
}

async function onUploadFile(ev: Event) {
  const input = ev.target as HTMLInputElement;
  const file = input.files?.[0];
  input.value = "";
  if (!file) return;
  if (file.size > 8 * 1024 * 1024) {
    ElMessage.error(t("pages.boards.extra.uploadTooLarge"));
    return;
  }
  uploading.value = true;
  try {
    const dataUrl = await readAsDataUrl(file);
    const dataBase64 = dataUrl.includes(",") ? dataUrl.split(",")[1] : dataUrl;
    const res: any = await $fetch("/api/v1/console/board/assets", {
      method: "POST",
      headers: authHeaders(),
      body: { classId: classId.value, dataBase64, mime: file.type || "image/png", filename: file.name },
    });
    ElMessage.success(res?.data?.deduped ? t("pages.boards.extra.uploadedDedup") : t("pages.boards.extra.uploaded"));
    await loadAssets();
  } catch (e: any) {
    ElMessage.error(e?.data?.msg || t("pages.boards.extra.uploadFailed"));
  } finally {
    uploading.value = false;
  }
}

function assetFullUrl(a: any): string {
  return `${window.location.origin}${a.url || "/api/v1/board/assets/" + a.id}`;
}

function useAsset(a: any) {
  tab.value = "config";
  scope.value = "class";
  applyDraftForScope();
  draft.value.bgType = "image";
  draft.value.bgValue = a.url;
  ElMessage.success(t("pages.boards.extra.useAssetHint"));
}

async function deleteAsset(a: any) {
  try {
    await ElMessageBox.confirm(t("pages.boards.extra.deleteAssetConfirm"), t("pages.boards.extra.deleteAsset"), {
      confirmButtonText: t("pages.boards.extra.confirm"),
      cancelButtonText: t("pages.boards.extra.cancel"),
      type: "warning",
    });
  } catch {
    return;
  }
  try {
    await $fetch(`/api/v1/console/board/assets/${encodeURIComponent(a.id)}?classId=${encodeURIComponent(classId.value)}`, {
      method: "DELETE",
      headers: authHeaders(),
    });
    ElMessage.success(t("pages.boards.extra.actionOk"));
    await loadAssets();
  } catch (e: any) {
    ElMessage.error(e?.data?.msg || t("pages.boards.extra.deleteFailed"));
  }
}

onMounted(async () => {
  loading.value = true;
  try {
    await fetchDevices();
    const wanted = String(useRoute().query.classId || "");
    if (wanted && classes.value.some((c: any) => c.id === wanted)) classId.value = wanted;
    if (!classId.value && classes.value.length) classId.value = classes.value[0].id;
    if (classId.value) {
      await loadConfig();
    }
  } catch (e: any) {
    ElMessage.error(e?.data?.msg || t("pages.boards.extra.loadFailed"));
  } finally {
    loading.value = false;
  }
});

onBeforeUnmount(() => {
  if (pairTimer) clearInterval(pairTimer);
});
</script>

<style scoped>
.board-panel {
  border-radius: 12px;
  margin-bottom: 14px;
}
.pair-box {
  border: 1px dashed var(--el-border-color);
  border-radius: 10px;
  padding: 14px 10px;
  text-align: center;
  background: var(--el-fill-color-light);
}
.pair-code {
  font-size: 34px;
  font-weight: 700;
  letter-spacing: 6px;
  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  line-height: 1.2;
}
.board-form :deep(.el-form-item) {
  margin-bottom: 12px;
}
.asset-card {
  border: 1px solid var(--el-border-color-lighter);
  border-radius: 10px;
  padding: 8px;
  background: var(--el-fill-color-light);
}
.asset-img {
  width: 100%;
  height: 120px;
  object-fit: cover;
  border-radius: 6px;
  background: #222;
}
</style>
