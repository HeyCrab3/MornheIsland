<template>
  <div>
    <!-- （2026-12-26 17:50）换课 / 当日调课：按日期覆盖某一天的课表（CI 式：换科目 或 两节对调） -->
    <div class="flex items-start justify-between mb-5 flex-wrap gap-3">
      <div>
        <h1 class="text-2xl font-semibold mb-1">{{ $t('pages.swap.extra.title') }}</h1>
        <p class="text-sm text-gray-500">{{ $t('pages.swap.extra.desc') }}</p>
      </div>
    </div>

    <el-alert type="info" :closable="false" show-icon class="mb-4 max-w-4xl">
      <template #title>{{ $t('pages.swap.extra.modelTitle') }}</template>
      <span>{{ $t('pages.swap.extra.modelBody') }}</span>
    </el-alert>

    <el-card class="max-w-4xl mb-4" shadow="never">
      <div class="flex flex-wrap items-center gap-3">
        <el-select
          v-model="classId"
          :placeholder="$t('pages.swap.extra.pickClass')"
          style="width: 230px"
          :loading="loadingClasses"
          filterable
          @change="onPickClass"
        >
          <el-option
            v-for="c in classes"
            :key="c._id"
            :label="(c.name || '—') + (c.identity ? ' · ' + c.identity : '')"
            :value="c._id"
          />
        </el-select>
        <el-date-picker
          v-model="date"
          type="date"
          value-format="YYYY-MM-DD"
          :placeholder="$t('pages.swap.extra.pickDate')"
          :disabled-date="disabledDate"
          :clearable="false"
          style="width: 165px"
          @change="loadDay"
        />
        <el-button-group>
          <el-button @click="pickQuick(0)">{{ $t('pages.swap.extra.today') }}</el-button>
          <el-button @click="pickQuick(1)">{{ $t('pages.swap.extra.tomorrow') }}</el-button>
        </el-button-group>
        <span v-if="weekLabel" class="text-sm text-gray-500">{{ weekLabel }}</span>
        <el-tag v-if="hasOverride" type="warning" effect="plain" size="small">{{ $t('pages.swap.extra.adjusted') }}</el-tag>
      </div>
    </el-card>

    <el-card v-loading="loading" class="max-w-4xl" shadow="never">
      <template #header>
        <div class="flex items-center justify-between flex-wrap gap-2">
          <div class="font-medium">
            <span>{{ dayTitle }}</span>
            <span v-if="dirty" class="text-xs ml-2" style="color: var(--el-color-warning)">{{ $t('pages.swap.extra.unsaved') }}</span>
          </div>
          <div class="flex gap-2">
            <el-button size="small" :disabled="!hasOverride || saving || loading" @click="restore">
              {{ $t('pages.swap.extra.restore') }}
            </el-button>
            <el-button type="primary" size="small" :loading="saving" :disabled="!dirty || loading" @click="save">
              {{ $t('pages.swap.extra.save') }}
            </el-button>
          </div>
        </div>
      </template>

      <el-alert
        v-if="!classes.length && !loadingClasses"
        type="info"
        :closable="false"
        show-icon
        :title="$t('pages.swap.extra.noClass')"
      />
      <el-alert
        v-else-if="scheduleError"
        type="warning"
        :closable="false"
        show-icon
        class="mb-3"
        :title="$t('pages.swap.extra.noSchedule')"
      />
      <el-empty
        v-else-if="!entries.length && !loading && classId"
        :description="$t('pages.swap.extra.noEntries')"
        :image-size="64"
      />
      <template v-else>
        <el-table :data="entries" size="small" class="w-full">
          <el-table-column :label="$t('pages.swap.extra.colTime')" width="130">
            <template #default="{ row }">{{ row.start }} – {{ row.end }}</template>
          </el-table-column>
          <el-table-column :label="$t('pages.swap.extra.colPeriod')" width="110">
            <template #default="{ row }">
              <span v-if="row.name">{{ row.name }}</span>
              <el-tag v-else-if="row.type === 'break'" size="small" type="info" effect="plain">
                {{ $t('pages.swap.extra.breakTag') }}
              </el-tag>
              <span v-else class="text-gray-400">—</span>
            </template>
          </el-table-column>
          <el-table-column :label="$t('pages.swap.extra.colSubject')" min-width="140">
            <template #default="{ row }">
              <span v-if="row.type === 'break'" class="text-gray-400">{{ row.subject || '—' }}</span>
              <span v-else class="font-medium">{{ row.subject || '—' }}</span>
            </template>
          </el-table-column>
          <el-table-column :label="$t('pages.swap.extra.colActions')" width="210" align="right">
            <template #default="{ row, $index }">
              <template v-if="row.type !== 'break'">
                <el-button size="small" link type="primary" @click="openReplace($index)">
                  {{ $t('pages.swap.extra.replace') }}
                </el-button>
                <el-button
                  size="small"
                  link
                  type="primary"
                  :disabled="classIndexes.length < 2"
                  @click="openSwap($index)"
                >
                  {{ $t('pages.swap.extra.swapBtn') }}
                </el-button>
              </template>
              <span v-else class="text-xs text-gray-400">{{ $t('pages.swap.extra.onlyClassEditable') }}</span>
            </template>
          </el-table-column>
        </el-table>
        <p class="text-xs text-gray-400 mt-3">{{ $t('pages.swap.extra.footNote') }}</p>
      </template>
    </el-card>

    <!-- 换科目 -->
    <el-dialog v-model="replaceOpen" :title="replaceTitle" width="440px" append-to-body>
      <p class="text-sm text-gray-500 mb-3">{{ replaceHint }}</p>
      <el-select
        v-model="replaceSubject"
        filterable
        allow-create
        default-first-option
        :placeholder="$t('pages.swap.extra.pickSubject')"
        style="width: 100%"
      >
        <el-option v-for="s in subjectOptions" :key="s" :label="s" :value="s" />
      </el-select>
      <template #footer>
        <el-button @click="replaceOpen = false">{{ $t('pages.swap.extra.cancel') }}</el-button>
        <el-button type="primary" @click="applyReplace">{{ $t('pages.swap.extra.confirm') }}</el-button>
      </template>
    </el-dialog>

    <!-- 两节对调 -->
    <el-dialog v-model="swapOpen" :title="swapTitle" width="460px" append-to-body>
      <p class="text-sm text-gray-500 mb-3">{{ swapHint }}</p>
      <el-select v-model="swapTarget" :placeholder="$t('pages.swap.extra.pickTarget')" style="width: 100%">
        <el-option
          v-for="o in swapOptions"
          :key="o.index"
          :label="`${o.start}–${o.end} ${o.name || ''} · ${o.subject || '—'}`"
          :value="o.index"
        />
      </el-select>
      <template #footer>
        <el-button @click="swapOpen = false">{{ $t('pages.swap.extra.cancel') }}</el-button>
        <el-button type="primary" @click="applySwap">{{ $t('pages.swap.extra.confirm') }}</el-button>
      </template>
    </el-dialog>
  </div>
</template>

<script setup lang="ts">
definePageMeta({ title: "pageTitle.swap" });

interface SwapEntry {
  start: string;
  end: string;
  subject: string;
  name?: string | null;
  teacher?: string | null;
  type?: string;
}

const { t } = useI18n();
const route = useRoute();
// 与其它控制台页面一致：token 存在 localStorage（页面只在客户端调用）
const authHeaders = () => ({ Authorization: `Bearer ${localStorage.getItem("token")}` });

const classes = ref<any[]>([]);
const loadingClasses = ref(false);
const classId = ref("");
const date = ref("");
const loading = ref(false);
const saving = ref(false);
const hasOverride = ref(false);
const scheduleError = ref<string | null>(null);
const termStart = ref("");
const week = ref<number | null>(null);
const entries = ref<SwapEntry[]>([]);
const baseEntries = ref<SwapEntry[]>([]);
const dirty = ref(false);

function pad2(n: number) {
  return String(n).padStart(2, "0");
}
function ymdLocal(d: Date) {
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
}
const todayStr = ymdLocal(new Date());

function disabledDate(d: Date) {
  return ymdLocal(d) < todayStr;
}

const weekLabel = computed(() => {
  if (week.value && week.value > 0) {
    const base = t("pages.swap.extra.weekN", { n: week.value });
    return `${base} · ${week.value % 2 === 1 ? t("pages.swap.extra.oddWeek") : t("pages.swap.extra.evenWeek")}`;
  }
  if (!termStart.value) return t("pages.swap.extra.noTermStart");
  return "";
});

const dayTitle = computed(() => {
  if (!date.value) return "";
  try {
    const d = new Date(`${date.value}T00:00:00`);
    const wd = new Intl.DateTimeFormat("zh-CN", { month: "long", day: "numeric", weekday: "long" }).format(d);
    return wd === date.value ? date.value : `${wd}（${date.value}）`;
  } catch {
    return date.value;
  }
});

const classIndexes = computed(() => entries.value.map((e, i) => (e.type === "break" ? -1 : i)).filter((i) => i >= 0));

const subjectOptions = computed(() => {
  const set = new Set<string>();
  for (const e of entries.value) if (e.subject && e.type !== "break") set.add(e.subject);
  return [...set];
});

async function fetchClasses() {
  loadingClasses.value = true;
  try {
    const res: any = await $fetch("/api/v1/console/ci/class/list", { headers: authHeaders() });
    classes.value = Array.isArray(res?.data) ? res.data : [];
    if (!classId.value) {
      const q = String(route.query.classId || "");
      let pick = classes.value.find((c: any) => String(c._id) === q);
      // 默认挑一个「有课表可换」的班（有课程表 + 时间表），避免一进来就是空表
      if (!pick) pick = classes.value.find((c: any) => c.classplanId && c.timelayoutId) || classes.value[0];
      classId.value = pick ? String(pick._id) : "";
    }
  } catch (e: any) {
    ElMessage.error(e?.data?.msg || t("pages.swap.extra.loadFailed"));
  } finally {
    loadingClasses.value = false;
  }
}

async function loadDay() {
  if (!classId.value || !date.value) return;
  loading.value = true;
  try {
    const res: any = await $fetch("/api/v1/console/ci/swap", {
      headers: authHeaders(),
      query: { classId: classId.value, date: date.value },
    });
    const d = res?.data || {};
    entries.value = Array.isArray(d.entries) ? d.entries.map((e: any) => ({ ...e })) : [];
    baseEntries.value = Array.isArray(d.baseEntries) ? d.baseEntries : [];
    hasOverride.value = !!d.hasOverride;
    scheduleError.value = d.scheduleError || null;
    termStart.value = d.termStart || "";
    week.value = typeof d.week === "number" ? d.week : null;
    dirty.value = false;
  } catch (e: any) {
    ElMessage.error(e?.data?.msg || t("pages.swap.extra.loadFailed"));
  } finally {
    loading.value = false;
  }
}

function onPickClass() {
  dirty.value = false;
  void loadDay();
}

function pickQuick(offset: number) {
  const d = new Date();
  d.setDate(d.getDate() + offset);
  date.value = ymdLocal(d);
  void loadDay();
}

// ── 换科目 ──
// （2026-12-26 17:20）弹窗里的「第 N 节 / 时间 / 当前科目」在打开时快照：
// 原来用索引临时算，一来把课间的行也算进了序号（第2节显示成第3节），二来弹窗开着切班级会变成空。
function ordinalOf(i: number) {
  return entries.value.slice(0, i).filter((e) => e.type !== "break").length + 1;
}
const replaceOpen = ref(false);
const replaceIdx = ref<number>(-1);
const replaceSubject = ref("");
const replaceSnap = ref({ n: 1, time: "", subject: "" });
const replaceTitle = computed(() =>
  t("pages.swap.extra.replaceTitle", { n: replaceSnap.value.n, time: replaceSnap.value.time }),
);
const replaceHint = computed(() => t("pages.swap.extra.replaceHint", { subject: replaceSnap.value.subject || "—" }));
function openReplace(i: number) {
  const e = entries.value[i];
  replaceIdx.value = i;
  replaceSnap.value = { n: ordinalOf(i), time: e ? `${e.start}–${e.end}` : "", subject: e?.subject || "" };
  replaceSubject.value = e?.subject || "";
  replaceOpen.value = true;
}
function applyReplace() {
  const i = replaceIdx.value;
  const s = String(replaceSubject.value || "").trim();
  if (i < 0 || !entries.value[i]) return;
  if (!s) {
    ElMessage.warning(t("pages.swap.extra.emptySubject"));
    return;
  }
  if (s.length > 40) {
    ElMessage.warning(t("pages.swap.extra.subjectTooLong"));
    return;
  }
  entries.value[i].subject = s;
  dirty.value = true;
  replaceOpen.value = false;
}

// ── 两节对调 ──
const swapOpen = ref(false);
const swapIdx = ref<number>(-1);
const swapTarget = ref<number | null>(null);
const swapSnap = ref({ n: 1, time: "", subject: "" });
const swapHint = computed(() => t("pages.swap.extra.swapHint", { n: swapSnap.value.n, subject: swapSnap.value.subject || "—" }));
const swapTitle = computed(() => t("pages.swap.extra.swapTitle", { n: swapSnap.value.n, time: swapSnap.value.time }));
const swapOptions = computed(() =>
  entries.value
    .map((e, index) => ({ index, start: e.start, end: e.end, name: e.name || "", subject: e.subject || "", type: e.type }))
    .filter((o) => o.index !== swapIdx.value && o.type !== "break"),
);
function openSwap(i: number) {
  const e = entries.value[i];
  swapIdx.value = i;
  swapSnap.value = { n: ordinalOf(i), time: e ? `${e.start}–${e.end}` : "", subject: e?.subject || "" };
  swapTarget.value = null;
  swapOpen.value = true;
}
function applySwap() {
  const a = swapIdx.value;
  const b = swapTarget.value;
  if (a < 0 || b == null || !entries.value[a] || !entries.value[b]) return;
  const ea = entries.value[a];
  const eb = entries.value[b];
  const sub = ea.subject;
  ea.subject = eb.subject;
  eb.subject = sub;
  const tch = ea.teacher;
  ea.teacher = eb.teacher;
  eb.teacher = tch;
  dirty.value = true;
  swapOpen.value = false;
}

// ── 保存 / 恢复 ──
async function save() {
  if (!classId.value || !date.value) return;
  saving.value = true;
  try {
    await $fetch("/api/v1/console/ci/swap", {
      method: "PUT",
      headers: authHeaders(),
      body: {
        classId: classId.value,
        date: date.value,
        entries: entries.value.map((e) => ({
          start: e.start,
          end: e.end,
          subject: e.subject || "",
          name: e.name ?? null,
          teacher: e.teacher ?? null,
          type: e.type || "class",
        })),
      },
    });
    ElMessage.success(t("pages.swap.extra.saved"));
    await loadDay();
  } catch (e: any) {
    ElMessage.error(e?.data?.msg || t("pages.swap.extra.saveFailed"));
  } finally {
    saving.value = false;
  }
}

async function restore() {
  try {
    await ElMessageBox.confirm(t("pages.swap.extra.restoreConfirmBody", { date: date.value }), t("pages.swap.extra.restoreConfirm"), {
      type: "warning",
      confirmButtonText: t("pages.swap.extra.confirm"),
      cancelButtonText: t("pages.swap.extra.cancel"),
    });
  } catch {
    return;
  }
  saving.value = true;
  try {
    await $fetch("/api/v1/console/ci/swap", {
      method: "DELETE",
      headers: authHeaders(),
      query: { classId: classId.value, date: date.value },
    });
    ElMessage.success(t("pages.swap.extra.restored"));
    await loadDay();
  } catch (e: any) {
    ElMessage.error(e?.data?.msg || t("pages.swap.extra.saveFailed"));
  } finally {
    saving.value = false;
  }
}

onMounted(async () => {
  // 支持 ?classId=&date= 直链（例如从班级详情跳过来，或调试指定某天）
  const qd = String(route.query.date || "");
  date.value = /^\d{4}-\d{2}-\d{2}$/.test(qd) ? qd : todayStr;
  await fetchClasses();
  await loadDay();
});
</script>
