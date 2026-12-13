<template>
  <div v-loading="loading">
    <el-alert
      v-if="viewOnly"
      type="info"
      :closable="false"
      show-icon
      class="mb-4"
      :title="$t('components.classplaneditor.sharedPlanReadOnlyNotice')"
    />
    <el-alert
      v-else-if="mobile"
      type="info"
      :closable="false"
      show-icon
      class="mb-4"
      :title="$t('components.classplaneditor.mobileReadOnlyNotice')"
    />

    <div v-if="!mobile" class="mb-4 flex items-center gap-4 flex-wrap">
      <span class="text-sm font-medium">{{ $t('components.classplaneditor.extra.timeLayoutLabel') }}</span>
      <el-select
        v-model="selectedTimelayoutId"
        :placeholder="$t('components.classplaneditor.required')"
        :disabled="viewOnly"
        @change="onTimelayoutChange"
        class="w-48"
      >
        <el-option v-for="t in timelayouts" :key="t._id" :label="t.name" :value="t._id" />
      </el-select>
      <span class="text-sm font-medium ml-4">{{ $t('components.classplaneditor.extra.subjectsLabel') }}</span>
      <el-select
        v-model="selectedSubjectsId"
        :placeholder="$t('components.classplaneditor.required')"
        :disabled="viewOnly"
        @change="onSubjectsChange"
        class="w-48"
      >
        <el-option v-for="s in subjectsList" :key="s._id" :label="s.name" :value="s._id" />
      </el-select>
    </div>

    <!-- 周次轮换：每周 / 单周 / 双周 -->
    <div v-if="!mobile" class="mb-4 flex items-center gap-3 flex-wrap">
      <span class="text-sm font-medium">{{ $t('components.classplaneditor.extra.weekLabel') }}</span>
      <el-radio-group v-model="activeWeekDiv" @change="forceRender++">
        <el-radio-button v-for="t in WEEK_TABS" :key="t.value" :value="t.value">
          {{ t.label }}
        </el-radio-button>
      </el-radio-group>
      <el-dropdown v-if="!viewOnly" @command="copyWeekTo">
        <el-button size="small" text type="primary">
          {{ $t('components.classplaneditor.extra.copyWeekTo') }}<el-icon class="ml-1"><ArrowDown /></el-icon>
        </el-button>
        <template #dropdown>
          <el-dropdown-menu>
            <el-dropdown-item v-for="opt in otherWeeks" :key="opt.value" :command="opt.value">
              {{ opt.label }}
            </el-dropdown-item>
          </el-dropdown-menu>
        </template>
      </el-dropdown>
      <span class="text-xs text-gray-400">{{ $t('components.classplaneditor.extra.weekRuleHint') }}</span>
    </div>

    <el-alert type="info" :closable="false" show-icon class="mb-3">
      <template #title>{{ $t('components.classplaneditor.extra.rulesTitle') }}</template>
      {{ $t('components.classplaneditor.extra.ruleA') }}<b>{{ $t('components.classplaneditor.extra.ruleEnabled') }}</b>{{ $t('components.classplaneditor.extra.ruleB') }}
      <b>{{ $t('components.classplaneditor.extra.ruleAfterSchool') }}</b>{{ $t('components.classplaneditor.extra.ruleC') }}
    </el-alert>

    <template v-if="sections.length > 0 && subjectPool.length > 0">
      <div v-if="!mobile" class="mb-3 flex items-center gap-2 flex-wrap">
        <span class="text-sm text-gray-500">{{ $t('components.classplaneditor.extra.classDaysLabel') }}</span>
        <el-checkbox-group
          v-model="activeDays"
          size="small"
          :disabled="viewOnly"
          :options="DAYS"
          @change="forceRender++"
        />
      </div>

      <!-- （2026-12-12 18:30）每天（含单双周）可以各用一套作息：
           周一到周四常规、周五下午大课间不同、周六没早自习、周日只有晚自习，
           都在这里给对应那天换一套即可；不改就跟随第一套。 -->
      <div v-if="!mobile" class="sched-pick mb-3">
        <div class="sched-pick-head">
          <span class="sched-pick-title">{{ $t('components.classplaneditor.extra.dayScheduleLabel') }}</span>
          <span class="sched-pick-tip">{{ $t('components.classplaneditor.extra.dayScheduleFollow') }}</span>
        </div>
        <div class="sched-pick-grid">
          <label v-for="d in activeDays" :key="d" class="sched-pick-item">
            <span class="sched-pick-day">{{ DAYS.find((x) => x.value === d)?.label }}</span>
            <el-select
              :model-value="sectionUuidOf(activeWeekDiv, d)"
              size="small"
              class="sched-pick-select"
              :disabled="viewOnly"
              @update:model-value="(v: any) => setDaySection(d, String(v || ''))"
            >
            <el-option
              v-for="(s, si) in sections"
              :key="s.uuid"
              :label="s.name || $t('components.timelayouteditor.extra.sectionDefaultName', { n: si + 1 })"
              :value="s.uuid"
            />
            </el-select>
          </label>
        </div>
      </div>
      <div v-if="usesMixedSections" class="mb-2 text-xs text-amber-500">
        {{ $t('components.classplaneditor.extra.dayScheduleHint') }}
      </div>

      <div class="flex gap-4">
        <div v-if="!mobile" class="w-32 shrink-0">
          <div class="text-sm font-medium mb-2">{{ $t('composables.useciresource.subject') }}</div>
          <div class="space-y-1">
            <div
              v-for="s in subjectPool"
              :key="s.uuid"
              class="subject-chip"
              :class="{ picked: s.name === pickedSubject }"
              @click="pickedSubject = pickedSubject === s.name ? '' : s.name"
            >
              {{ s.name }}
            </div>
          </div>
          <div class="text-xs text-gray-400 mt-2 leading-relaxed">
            {{ $t('components.classplaneditor.extra.pickHint') }}
          </div>
        </div>

        <div class="flex-1 overflow-x-auto" :key="forceRender">
          <table class="border-collapse w-full">
            <thead>
              <tr>
                <th class="th-cell w-24">{{ $t('components.classplaneditor.extra.periodColumn') }}</th>
                <th v-for="d in activeDays" :key="d" class="th-cell min-w-32">
                  {{ DAYS.find((x) => x.value === d)?.label }}
                </th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="tpi in rowCount" :key="tpi - 1">
                <td class="border p-2 text-xs text-gray-500 bg-gray-50 dark:bg-gray-600 align-top">
                  <div class="font-medium">{{ rowTime(tpi - 1).name || $t('components.classplaneditor.extra.periodLabel', { index: tpi }) }}</div>
                  <div class="text-gray-400">{{ rowTime(tpi - 1).start }}-{{ rowTime(tpi - 1).end }}</div>
                </td>
                <td
                  v-for="d in activeDays"
                  :key="d"
                  class="border p-1 align-top"
                  :class="{ 'border-t-2 border-t-amber-400': isAfterSchoolStart(d, tpi - 1) }"
                >
                  <div v-if="tpi - 1 < slotsOf(d).length"
                    class="cell"
                    :class="{
                      filled: isEnabled(d, tpi - 1),
                      'has-sub': !!getCellSubject(d, tpi - 1),
                      hover: pickedSubject && !viewOnly,
                    }"
                    @click="setCell(d, tpi - 1)"
                  >
                    <span class="cell-subject">
                      {{ getCellSubjectName(d, tpi - 1) || (isEnabled(d, tpi - 1) ? $t('components.classplaneditor.emptyClass') : "—") }}
                    </span>
                    <el-checkbox
                      :model-value="isEnabled(d, tpi - 1)"
                      size="small"
                      :disabled="mobile || viewOnly"
                      class="cell-check"
                      @click.stop
                      @change="(v: any) => setEnabled(d, tpi - 1, !!v)"
                    />
                  </div>
                  <div v-else class="text-center text-xs text-gray-300 py-1">/</div>
                  <div v-if="isAfterSchoolStart(d, tpi - 1)" class="text-[10px] text-amber-500 text-center">
                    {{ $t('components.classplaneditor.extra.dismissal') }}
                  </div>
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>

      <div class="mt-3 text-xs text-gray-400">
        {{ $t('components.classplaneditor.extra.dismissalLineA') }}{{ weekLabel(activeWeekDiv) }}{{ $t('components.classplaneditor.extra.dismissalLineB') }}
        <span class="text-gray-500">
          {{ activeDays.map((d) => DAYS.find((x) => x.value === d)?.label + $t('components.classplaneditor.extra.periodLabel', { index: lastEnabled(d) + 1 })).join(" · ") }}
        </span>
      </div>

      <el-button
        v-if="!mobile && !viewOnly"
        type="primary"
        :loading="saving"
        class="mt-4"
        @click="doSave"
      >
        {{ $t('components.classplaneditor.extra.savePlan') }}
      </el-button>
    </template>

    <el-empty v-else :description="!sections.length ? $t('components.classplaneditor.selectTimeLayoutFirst') : $t('components.classplaneditor.selectSubjectsFirst')" />
  </div>
</template>

<script setup lang="ts">
import { generateUUID } from "@/util/uuid";
import { ArrowDown } from "@element-plus/icons-vue";
import isMobile from "@/util/is-mobile";

interface SubEntry {
  uuid: string;
  name: string;
}
interface TimePoint {
  Start: string;
  End: string;
  TimePointName: string;
  defaultSubject?: string;
}

const props = defineProps<{ modelValue: any; viewOnly?: boolean }>();
const emit = defineEmits<{ save: [data: any] }>();
const { t } = useI18n();
const saving = ref(false);
const loading = ref(false);
const forceRender = ref(0);

/** ClassIsland 里 Guid.Empty 的字符串形态：空课时/空引用都要写它，不能写 null */
const EMPTY_GUID = "00000000-0000-0000-0000-000000000000";

const DAYS = computed(() => [
  { value: "Monday", label: t('components.classplaneditor.monday'), weekDay: 1 },
  { value: "Tuesday", label: t('components.classplaneditor.tuesday'), weekDay: 2 },
  { value: "Wednesday", label: t('components.classplaneditor.wednesday'), weekDay: 3 },
  { value: "Thursday", label: t('components.classplaneditor.thursday'), weekDay: 4 },
  { value: "Friday", label: t('components.classplaneditor.friday'), weekDay: 5 },
  { value: "Saturday", label: t('components.classplaneditor.saturday'), weekDay: 6 },
  { value: "Sunday", label: t('components.classplaneditor.sunday'), weekDay: 0 },
]);

const WEEK_TABS = computed(() => [
  { value: 0, label: t('components.classplaneditor.everyWeek') },
  { value: 1, label: t('components.classplaneditor.oddWeek') },
  { value: 2, label: t('components.classplaneditor.evenWeek') },
] as const);

const activeDays = ref(["Monday", "Tuesday", "Wednesday", "Thursday", "Friday"]);
const timelayouts = ref<any[]>([]);
const subjectsList = ref<any[]>([]);
const selectedTimelayoutId = ref("");
const selectedSubjectsId = ref("");
/**
 * （2026-12-12 18:30）一个时间表资源里可以有多套作息（data 是 { uuid: {Name, Layouts} }）。
 * 每套的 slots 是「上课时段」（TimeType===0）—— 课表的 Classes[] 就是按这些槽位排的。
 */
const sections = ref<{ uuid: string; name: string; slots: TimePoint[] }[]>([]);
/** daySection[周次][星期] = 那天用哪一套作息；空串表示跟随第一套 */
const daySection = reactive<Record<0 | 1 | 2, Record<string, string>>>({ 0: {}, 1: {}, 2: {} });
/** 加载时的作息选择，用来判断「只改了作息、没动课表」也算改动 */
const origSection = reactive<Record<0 | 1 | 2, Record<string, string>>>({ 0: {}, 1: {}, 2: {} });
const primaryUuid = computed(() => sections.value[0]?.uuid || "");
const subjectPool = ref<SubEntry[]>([]);
const pickedSubject = ref("");
const mobile = ref(false);
const activeWeekDiv = ref<0 | 1 | 2>(0);

/** grids[weekDiv][day][节次] = 科目 uuid */
const grids = reactive<Record<0 | 1 | 2, Record<string, (string | null)[]>>>({ 0: {}, 1: {}, 2: {} });
/** enabledFlag[weekDiv][day][节次] = 启用（独立于有没有科目） */
const enabledFlag = reactive<Record<0 | 1 | 2, Record<string, boolean[]>>>({ 0: {}, 1: {}, 2: {} });
const existingUuids = reactive<Record<0 | 1 | 2, Record<string, string>>>({ 0: {}, 1: {}, 2: {} });

const otherWeeks = computed(() => WEEK_TABS.value.filter((t) => t.value !== activeWeekDiv.value));

/** 某周次某天用的那套作息 */
function sectionFor(div: 0 | 1 | 2, dayKey: string) {
  const uuid = daySection[div]?.[dayKey] || primaryUuid.value;
  return sections.value.find((s) => s.uuid === uuid) || sections.value[0] || null;
}

function sectionUuidOf(div: 0 | 1 | 2, dayKey: string): string {
  const uuid = daySection[div]?.[dayKey] || "";
  // 存的 uuid 可能指向已被删掉的那套作息（比如在时间表库里删过），退回第一套
  if (uuid && sections.value.some((s) => s.uuid === uuid)) return uuid;
  return primaryUuid.value;
}

/** 当前周次下某天的上课时段列表（行数按各天自己的作息算） */
function slotsOf(dayKey: string): TimePoint[] {
  return sectionFor(activeWeekDiv.value, dayKey)?.slots || [];
}

/** 表格行数 = 各天里最长的那套作息 */
const rowCount = computed(() =>
  activeDays.value.reduce((max, d) => Math.max(max, slotsOf(d).length), 0),
);

/** 行标题：优先取第一个有这一节的天的名字与时间 */
function rowTime(tpi: number): { name: string; start: string; end: string } {
  for (const d of activeDays.value) {
    const s = slotsOf(d)[tpi];
    if (s) return { name: s.TimePointName || "", start: s.Start, end: s.End };
  }
  return { name: "", start: "", end: "" };
}

function setDaySection(dayKey: string, uuid: string) {
  if (!daySection[activeWeekDiv.value]) daySection[activeWeekDiv.value] = {};
  daySection[activeWeekDiv.value][dayKey] = uuid;
  forceRender.value++;
}

/** 当前周次里是否有天换了别的作息（换作息后节次对应关系会变，提醒核对） */
const usesMixedSections = computed(() =>
  activeDays.value.some((d) => {
    const u = daySection[activeWeekDiv.value]?.[d] || "";
    return !!u && u !== primaryUuid.value;
  }),
);

function weekLabel(v: number): string {
  return WEEK_TABS.value.find((tab) => tab.value === v)?.label ?? "";
}

function authHeaders() {
  return { Authorization: `Bearer ${localStorage.getItem("token")}` };
}

function resetAll() {
  grids[0] = {};
  grids[1] = {};
  grids[2] = {};
  enabledFlag[0] = {};
  enabledFlag[1] = {};
  enabledFlag[2] = {};
  existingUuids[0] = {};
  existingUuids[1] = {};
  existingUuids[2] = {};
}

async function fetchResources() {
  loading.value = true;
  try {
    const [tlRes, sjRes] = await Promise.all([
      $fetch("/api/v1/console/ci/timelayout/list", { headers: authHeaders() }),
      $fetch("/api/v1/console/ci/subjects/list", { headers: authHeaders() }),
    ]);
    timelayouts.value = (tlRes as any).data || [];
    subjectsList.value = (sjRes as any).data || [];

    loadModel();
  } finally {
    loading.value = false;
  }
}

// 恢复历史/快照时父组件会替换 modelValue，同步重建本地工作副本。
function loadModel() {
  resetAll();
  activeDays.value = [];
  selectedTimelayoutId.value = "";
  selectedSubjectsId.value = "";
  sections.value = [];
  daySection[0] = {};
  daySection[1] = {};
  daySection[2] = {};
  origSection[0] = {};
  origSection[1] = {};
  origSection[2] = {};
  subjectPool.value = [];
  pickedSubject.value = "";
  activeWeekDiv.value = 0;
  if (props.modelValue) {
    selectedTimelayoutId.value = props.modelValue.timelayoutId || "";
    selectedSubjectsId.value = props.modelValue.subjectsId || "";

    const entries = Object.entries(props.modelValue.classPlans || props.modelValue || {});
    for (const [uuid, entry] of entries as [string, any][]) {
      if (!entry?.TimeRule || !entry?.Classes) continue;
      const dayKey = DAYS.value.find((d) => d.weekDay === entry.TimeRule.WeekDay)?.value;
      if (!dayKey) continue;
      if (!activeDays.value.includes(dayKey)) activeDays.value.push(dayKey);

      const wd = entry.TimeRule.WeekCountDiv as number;
      const div: 0 | 1 | 2 = wd === 1 || wd === 2 ? wd : 0;
      existingUuids[div][dayKey] = uuid;
      // 这一天用哪套作息：ClassIsland 就存在 plan.TimeLayoutId 里
      const tlid = String(entry.TimeLayoutId ?? "");
      if (tlid) {
        daySection[div][dayKey] = tlid;
        origSection[div][dayKey] = tlid;
      }
      if (!grids[div][dayKey]) grids[div][dayKey] = [];
      if (!enabledFlag[div][dayKey]) enabledFlag[div][dayKey] = [];
      entry.Classes.forEach((cls: any, i: number) => {
        grids[div][dayKey][i] = cls?.SubjectId || null;
        // 真实数据里 IsEnabled 与「有没有科目」一直是等价的，但语义上要分开读：
        // 显式 false 就是没启用；没写这个字段的老数据按"有科目即启用"兜底。
        enabledFlag[div][dayKey][i] =
          cls?.IsEnabled === undefined ? !!cls?.SubjectId : cls.IsEnabled === true;
      });
    }

    if (props.modelValue.timelayoutId) {
      const tl = timelayouts.value.find((t: any) => t._id === props.modelValue.timelayoutId);
      if (tl?.data) loadSections(tl.data);
    }
    if (props.modelValue.subjectsId) onSubjectsChange();
  }
  forceRender.value++;
}

watch(() => props.modelValue, loadModel);

/** 把时间表资源的全部作息段解析成「名称 + 上课时段列表」 */
function loadSections(data: any) {
  sections.value = Object.entries(data || {}).map(([uuid, layout]: [string, any]) => ({
    uuid,
    name: String(layout?.Name || ""),
    slots: ((layout?.Layouts || layout?.TimePoints || []) as any[])
      .filter((tp: any) => tp?.TimeType === 0 || tp?.TimeType === undefined)
      .map((tp: any) => ({
        Start: tp.StartTime || tp.Start || "",
        End: tp.EndTime || tp.End || "",
        TimePointName: tp.TimePointName || "",
        defaultSubject: tp.defaultSubject || "",
      })),
  }));
}

function onTimelayoutChange() {
  const tl = timelayouts.value.find((t: any) => t._id === selectedTimelayoutId.value);
  // 换了时间表资源，旧的 section uuid 全部失效，回到「跟随第一套」
  daySection[0] = {};
  daySection[1] = {};
  daySection[2] = {};
  if (tl?.data) loadSections(tl.data);
  forceRender.value++;
}

function onSubjectsChange() {
  subjectPool.value = [];
  const sub = subjectsList.value.find((s: any) => s._id === selectedSubjectsId.value);
  if (!sub?.data) return;
  Object.entries(sub.data).forEach(([uuid, s]: [string, any]) => {
    if (s?.Name) subjectPool.value.push({ uuid, name: s.Name });
  });
}

function getCellSubject(dayKey: string, tpi: number): string | null {
  return grids[activeWeekDiv.value]?.[dayKey]?.[tpi] || null;
}

function getCellSubjectName(dayKey: string, tpi: number): string {
  const uuid = getCellSubject(dayKey, tpi);
  if (!uuid) return "";
  return subjectPool.value.find((s) => s.uuid === uuid)?.name || "";
}

function isEnabled(dayKey: string, tpi: number): boolean {
  return !!enabledFlag[activeWeekDiv.value]?.[dayKey]?.[tpi];
}

function setEnabled(dayKey: string, tpi: number, v: boolean) {
  const div = activeWeekDiv.value;
  if (!enabledFlag[div][dayKey]) enabledFlag[div][dayKey] = [];
  enabledFlag[div][dayKey][tpi] = v;
}

function setCell(dayKey: string, tpi: number) {
  if (mobile.value || props.viewOnly) return;
  const grid = grids[activeWeekDiv.value];
  if (!grid[dayKey]) grid[dayKey] = [];

  if (!pickedSubject.value) {
    // 没选科目 → 清空这一格（同时取消启用）
    grid[dayKey][tpi] = null;
    setEnabled(dayKey, tpi, false);
    return;
  }
  const sub = subjectPool.value.find((s) => s.name === pickedSubject.value);
  if (!sub) return;
  grid[dayKey][tpi] = sub.uuid;
  // 填科目时自动勾上启用 —— 符合直觉，也少一步操作
  setEnabled(dayKey, tpi, true);
}

/** 该周该天最后一个启用的课时下标（-1 表示一节都没启用） */
function lastEnabled(dayKey: string): number {
  const flags = enabledFlag[activeWeekDiv.value]?.[dayKey] || [];
  const n = slotsOf(dayKey).length;
  let last = -1;
  for (let i = 0; i < n; i++) if (flags[i]) last = i;
  return last;
}

/** 这一格是不是"放学线的第一格"（用来画分隔线和标签） */
function isAfterSchoolStart(dayKey: string, tpi: number): boolean {
  const last = lastEnabled(dayKey);
  if (last < 0) return tpi === 0 && !mobile.value;
  return tpi === last + 1 && last + 1 < slotsOf(dayKey).length;
}

function isDayTouched(div: 0 | 1 | 2, dayKey: string): boolean {
  const flags = enabledFlag[div]?.[dayKey] || [];
  const g = grids[div]?.[dayKey] || [];
  return flags.some(Boolean) || g.some((x) => x != null && x !== "");
}

function copyWeekTo(dst: number) {
  const src = activeWeekDiv.value;
  const target = dst as 0 | 1 | 2;
  for (const d of activeDays.value) {
    grids[target][d] = [...(grids[src]?.[d] || [])];
    enabledFlag[target][d] = [...(enabledFlag[src]?.[d] || [])];
    // 作息选择也要一起复制，否则复制过去的天会用回第一套
    if (!daySection[target]) daySection[target] = {};
    daySection[target][d] = daySection[src]?.[d] || "";
  }
  existingUuids[target] = {};
  ElMessage.success(t('components.classplaneditor.extra.weekCopied', { from: weekLabel(src), to: weekLabel(target) }));
  forceRender.value++;
}

function doSave() {
  if (!selectedTimelayoutId.value) return ElMessage.warning(t('components.classplaneditor.selectTimeLayoutFirst'));
  if (!selectedSubjectsId.value) return ElMessage.warning(t('components.classplaneditor.selectSubjectsFirst'));
  if (!activeDays.value.length) return ElMessage.warning(t('components.classplaneditor.selectAtLeastOneDay'));

  const classPlans: Record<string, any> = {};
  if (!sections.value.length) return ElMessage.warning(t('components.classplaneditor.noAvailableTimePoints'));

  for (const d of activeDays.value) {
    const dayInfo = DAYS.value.find((x) => x.value === d)!;
    for (const div of [0, 1, 2] as const) {
      // 只改了「这天用哪套作息」也必须落库，否则周六没早自习这类调整会丢
      const sectionChanged =
        (daySection[div]?.[d] || primaryUuid.value) !== (origSection[div]?.[d] || primaryUuid.value);
      if (!isDayTouched(div, d) && !sectionChanged) continue;

      const uuid = existingUuids[div][d] || generateUUID();
      existingUuids[div][d] = uuid;
      const g = grids[div][d] || [];
      const flags = enabledFlag[div][d] || [];
      // （2026-12-12 18:40）这一天用的是哪套作息，就按那套的上课时段数写 Classes，
      // 并把 plan.TimeLayoutId 指到那一段 —— 客户端据此在同一天套不同作息。
      const slots = slotsOf(d);
      const sectionUuid = sectionUuidOf(div, d);
      if (!sectionUuid) return ElMessage.warning(t('components.classplaneditor.noAvailableTimePoints'));

      // 最后一个启用课时之后一律按未启用写（放学语义）
      let lastOn = -1;
      for (let i = 0; i < slots.length; i++) if (flags[i]) lastOn = i;

      const prev = props.modelValue?.classPlans?.[uuid] || props.modelValue?.[uuid] || {};
      const classes = [];
      for (let i = 0; i < slots.length; i++) {
        const on = i <= lastOn && !!flags[i];
        // ⚠ 空课时必须写 Guid.Empty 字符串，不能写 null。
        // 客户端的 SubjectId 是非空 Guid，且转换器在遇到 null 时直接抛异常，
        // 会让整个档案反序列化失败（课表直接炸）。这是线上踩过的真实事故。
        const previousClass = prev.Classes?.[i] || {};
        classes.push({
          ...previousClass,
          SubjectId: g[i] || EMPTY_GUID,
          IsChangedClass: previousClass.IsChangedClass ?? false,
          // 明确写入启用位，而不是靠"有没有科目"推断
          IsEnabled: on,
          AttachedObjects: previousClass.AttachedObjects ?? {},
          IsActive: previousClass.IsActive ?? false,
        });
      }

      // 保留原有条目的其它字段（叠课信息等），别重建
      classPlans[uuid] = {
        ...prev,
        TimeLayoutId: sectionUuid,
        // 保留 TimeRule 的其它字段（RestrictsEnableRange / RangeStart / RangeEnd …），
        // 只覆盖我们真正编辑的这几项。以前整体重建，ClassIsland 导入的
        // 生效范围设置会被一次保存抹掉。
        TimeRule: {
          ...(prev.TimeRule || {}),
          WeekDay: dayInfo.weekDay,
          WeekCountDiv: div,
          WeekCountDivTotal: prev.TimeRule?.WeekCountDivTotal ?? 2,
          IsActive: prev.TimeRule?.IsActive ?? false,
        },
        Classes: classes,
        Name: `${dayInfo.label}·${weekLabel(div)}`,
        IsOverlay: prev.IsOverlay ?? false,
        OverlaySourceId: prev.OverlaySourceId ?? null,
        OverlaySetupTime: prev.OverlaySetupTime ?? new Date().toISOString(),
        IsEnabled: prev.IsEnabled ?? true,
        AssociatedGroup: prev.AssociatedGroup ?? "00000000-0000-0000-0000-000000000000",
        AttachedObjects: prev.AttachedObjects ?? {},
        IsActive: prev.IsActive ?? false,
      };
    }
  }

  if (Object.keys(classPlans).length === 0) {
    return ElMessage.warning(t('components.classplaneditor.planEmptyHint'));
  }

  const data: any = { classPlans, timelayoutId: selectedTimelayoutId.value, subjectsId: selectedSubjectsId.value };
  emit("save", data);
}

onMounted(() => {
  mobile.value = !!isMobile();
  fetchResources();
});
</script>

<style scoped>
.subject-chip {
  border: 1px solid #e5e7eb;
  border-radius: 6px;
  padding: 6px 10px;
  font-size: 13px;
  cursor: pointer;
  user-select: none;
  transition: all 0.15s;
}
.subject-chip:hover {
  border-color: var(--mi-brand);
}
.subject-chip.picked {
  border-color: var(--mi-brand);
  background: var(--mi-brand-light);
  font-weight: 600;
}
.th-cell {
  border: 1px solid var(--el-border-color);
  padding: 8px;
  background: var(--el-fill-color-light);
  font-size: 13px;
}
.cell {
  min-height: 34px;
  padding: 2px 4px 2px 8px;
  border: 1px dashed var(--el-border-color);
  border-radius: 4px;
  display: flex;
  align-items: center;
  gap: 4px;
  font-size: 13px;
  color: var(--el-text-color-placeholder);
  cursor: pointer;
  transition: all 0.15s;
}
.cell-subject {
  flex: 1;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.cell-check {
  flex-shrink: 0;
  margin-right: 0;
}
.cell.filled {
  color: var(--el-text-color-primary);
  background: var(--el-color-primary-light-9);
  border-color: var(--el-color-primary-light-5);
  border-style: solid;
}
.cell.has-sub {
  font-weight: 500;
}
.cell.hover:hover {
  border-color: var(--mi-brand);
  background: var(--mi-brand-light);
}

/* （2026-12-12 18:45）作息分配：每天一个下拉。
   原先横排 7 个 w-32，窄屏会被挤成一条一条、星期标签竖排，所以改成网格。 */
.sched-pick {
  border: 1px solid var(--el-border-color-lighter);
  border-radius: 10px;
  padding: 10px 12px;
  background: var(--el-fill-color-blank);
}
.sched-pick-head {
  display: flex;
  align-items: baseline;
  gap: 8px;
  margin-bottom: 8px;
  flex-wrap: wrap;
}
.sched-pick-title {
  font-size: 13px;
  font-weight: 600;
  color: var(--el-text-color-regular);
}
.sched-pick-tip {
  font-size: 12px;
  color: var(--el-text-color-secondary);
}
.sched-pick-grid {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 8px 12px;
}
@media (max-width: 1280px) {
  .sched-pick-grid {
    grid-template-columns: repeat(3, minmax(0, 1fr));
  }
}
@media (max-width: 960px) {
  .sched-pick-grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}
.sched-pick-item {
  display: flex;
  align-items: center;
  gap: 8px;
  min-width: 0;
}
.sched-pick-day {
  flex: 0 0 auto;
  width: 34px;
  text-align: right;
  font-size: 12px;
  color: var(--el-text-color-secondary);
  white-space: nowrap;
}
.sched-pick-select {
  flex: 1 1 auto;
  min-width: 0;
}
.sched-pick-select :deep(.el-select__wrapper) {
  min-height: 28px;
}
</style>
