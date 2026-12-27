<template>
  <div>
    <div class="flex items-start justify-between mb-5 flex-wrap gap-3">
      <div>
        <h1 class="text-2xl font-semibold mb-1">{{ $t('pages.schools.index.extra.pageTitle') }}</h1>
        <p class="text-sm text-gray-500">
          {{ $t('pages.schools.index.extra.subtitle') }}
        </p>
      </div>
      <div class="flex items-center gap-2">
        <el-button type="primary" @click="createVisible = true">
          <el-icon class="mr-1"><Plus /></el-icon>{{ $t('pages.schools.index.createSchool') }}
        </el-button>
        <el-button :loading="loading" @click="load">{{ $t('pages.schools.index.extra.refresh') }}</el-button>
      </div>
    </div>

    <!-- （2026-12-06 00:28）学校管理重做：统计条 + 搜索 + 卡片上分开显示班级/设备/在线数 -->
    <div class="sc-stats">
      <div class="sc-stat">
        <div class="v">{{ schools.length }}</div>
        <div class="l">{{ $t('pages.schools.index.extra.statTotal') }}</div>
      </div>
      <div class="sc-stat">
        <div class="v">{{ ownedCount }}</div>
        <div class="l">{{ $t('pages.schools.index.extra.statOwned') }}</div>
      </div>
      <div class="sc-stat">
        <div class="v">{{ totalClasses }}</div>
        <div class="l">{{ $t('pages.schools.index.extra.statClasses') }}</div>
      </div>
      <div class="sc-stat is-ok">
        <div class="v">{{ onlineDevices }}<span class="sub">/{{ totalDevices }}</span></div>
        <div class="l">{{ $t('pages.schools.index.extra.statDevices') }}</div>
      </div>
    </div>

    <div class="sc-toolbar">
      <el-input
        v-model="keyword"
        :placeholder="$t('pages.schools.index.extra.searchPlaceholder')"
        clearable
        class="sc-search"
      >
        <template #prefix>
          <el-icon><Search /></el-icon>
        </template>
      </el-input>
      <span class="sc-count">
        {{ $t('pages.schools.index.extra.showing', { n: filtered.length, total: schools.length }) }}
      </span>
      <el-button :loading="loading" @click="load">{{ $t('pages.schools.index.extra.refresh') }}</el-button>
    </div>

    <el-collapse class="sc-notice">
      <el-collapse-item :title="$t('pages.schools.index.extra.howSchoolsWork')" name="how">
        <div class="text-xs leading-relaxed text-gray-500">
          {{ $t('pages.schools.index.extra.howBeforeCreate') }}<b>{{ $t('pages.schools.index.createSchool') }}</b>{{ $t('pages.schools.index.extra.howAfterCreate') }}
          {{ $t('pages.schools.index.extra.howBeforeCandidate') }}<b>{{ $t('pages.schools.index.extra.howCandidateBold') }}</b>{{ $t('pages.schools.index.extra.howAfterCandidate') }}
          <br />
          {{ $t('pages.schools.index.extra.howBeforeInvite') }}<b>{{ $t('pages.schools.index.extra.howInviteBold1') }}</b>{{ $t('pages.schools.index.extra.howMidInvite') }}<b>{{ $t('pages.schools.index.extra.howInviteBold2') }}</b>{{ $t('pages.schools.index.extra.howAfterInvite') }}
          {{ $t('pages.schools.index.extra.howNoOrgHint') }}
        </div>
      </el-collapse-item>
    </el-collapse>

    <div v-loading="loading" class="min-h-40">
      <div v-if="filtered.length" class="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
        <el-card
          v-for="s in filtered"
          :key="s.id"
          shadow="hover"
          class="school-card cursor-pointer"
          @click="openSchool(s.id)"
        >
          <div class="flex items-start gap-3">
            <div class="school-icon">
              <el-icon :size="20"><OfficeBuilding /></el-icon>
            </div>
            <div class="flex-1 min-w-0">
              <div class="flex items-center gap-1.5 min-w-0">
                <div class="font-semibold text-base truncate">{{ s.name }}</div>
                <el-tag size="small" :type="roleType(s.role)" effect="plain" class="shrink-0">
                  {{ roleLabel(s.role) }}
                </el-tag>
              </div>
              <div class="sc-metrics">
                <span class="sc-metric">
                  <b>{{ s.classCount }}</b> {{ $t('pages.schools.index.extra.metricClasses') }}
                </span>
                <span class="sc-metric">
                  <b>{{ s.deviceCount }}</b> {{ $t('pages.schools.index.extra.metricDevices') }}
                </span>
                <span class="sc-metric" :class="{ 'is-on': s.onlineDeviceCount > 0 }">
                  <b>{{ s.onlineDeviceCount }}</b> {{ $t('pages.schools.index.extra.metricOnline') }}
                </span>
              </div>
            </div>
            <el-icon class="sc-go"><ArrowRight /></el-icon>
          </div>
        </el-card>
      </div>

      <el-empty
        v-else-if="schools.length"
        :image-size="100"
        :description="$t('pages.schools.index.extra.noMatch')"
      />
      <el-empty v-else :image-size="100" :description="$t('pages.schools.index.noSchools')">
        <el-button type="primary" @click="createVisible = true">{{ $t('pages.schools.index.createSchool') }}</el-button>
        <el-button @click="navigateTo('/classes')">{{ $t('pages.schools.index.extra.goToClasses') }}</el-button>
      </el-empty>
    </div>

    <!-- 手动创建学校 -->
    <ResponsiveDrawer v-model:open="createVisible" :title="$t('pages.schools.index.createSchool')">
      <el-alert type="info" :closable="false" show-icon class="mb-3">
        {{ $t('pages.schools.index.extra.createHintBefore') }}<b>{{ $t('pages.schools.index.creator') }}</b>{{ $t('pages.schools.index.extra.createHintAfter') }}
      </el-alert>
      <el-input
        v-model="createName"
        maxlength="60"
        show-word-limit
        :placeholder="$t('pages.schools.index.schoolFullNameHint')"
        @keyup.enter="doCreate"
      />
      <div class="text-xs text-gray-400 mt-2">
        {{ $t('pages.schools.index.extra.createNameHint') }}
      </div>
      <template #footer>
        <el-button @click="createVisible = false">{{ $t('reauth.cancel') }}</el-button>
        <el-button type="primary" :loading="creating" :disabled="!createName.trim()" @click="doCreate">
          {{ $t('pages.subaccounts.create') }}
        </el-button>
      </template>
    </ResponsiveDrawer>
  </div>
</template>

<script setup lang="ts">
import ResponsiveDrawer from "@/components/ui/ResponsiveDrawer.vue";
import { OfficeBuilding, Plus, Search, ArrowRight } from "@element-plus/icons-vue";

const { t } = useI18n();
definePageMeta({ protected: true, title: "pageTitle.schools" });

const authHeaders = () => ({ Authorization: `Bearer ${localStorage.getItem("token")}` });

const loading = ref(false);
const schools = ref<any[]>([]);

// ── 手动创建 ──
const createVisible = ref(false);
const createName = ref("");
const creating = ref(false);

async function doCreate() {
  const name = createName.value.trim();
  if (!name) return;
  creating.value = true;
  try {
    const res: any = await $fetch("/api/v1/console/ci/schools", {
      method: "POST",
      headers: authHeaders(),
      body: { name },
    });
    ElMessage.success(t("pages.schools.index.extra.createdSchool", { name: res?.data?.schoolName }));
    createVisible.value = false;
    createName.value = "";
    navigateTo(`/schools/${res?.data?.schoolId}`);
  } catch (e: any) {
    const d = e?.data;
    if (d?.data?.alreadyMember && d?.data?.schoolId) {
      // 名字是我自己的学校 → 直接带过去，不算失败
      ElMessage.info(d.msg);
      createVisible.value = false;
      navigateTo(`/schools/${d.data.schoolId}`);
      return;
    }
    if (d?.data?.needInvite) {
      ElMessageBox.alert(d.msg, t("pages.schools.index.schoolAlreadyExists"), { type: "warning", confirmButtonText: t("composables.useciresource.gotIt") }).catch(() => {});
      return;
    }
    ElMessage.error(d?.msg || t("components.resourcelist.createFailed"));
  } finally {
    creating.value = false;
  }
}

function roleLabel(role: string) {
  return role === "owner" ? t("pages.schools.index.creator") : role === "admin" ? t("pages.schools.index.admin") : t("pages.schools.index.member");
}
function roleType(role: string) {
  return role === "owner" ? "warning" : role === "admin" ? "success" : "info";
}

async function load() {
  loading.value = true;
  try {
    const res: any = await $fetch("/api/v1/console/ci/schools", { headers: authHeaders() });
    schools.value = Array.isArray(res?.data) ? res.data : [];
  } catch (e: any) {
    ElMessage.error(e?.data?.msg || t("pages.schools.index.loadSchoolsFailed"));
  } finally {
    loading.value = false;
  }
}

function openSchool(id: string) {
  navigateTo(`/schools/${id}`);
}

// （2026-12-06 00:40）顶部统计与搜索：后端 /schools 每条已带 classCount / deviceCount / onlineDeviceCount
const keyword = ref("");
const ownedCount = computed(() => schools.value.filter((s: any) => s.role === "owner").length);
const totalClasses = computed(() =>
  schools.value.reduce((n: number, s: any) => n + (Number(s.classCount) || 0), 0),
);
const totalDevices = computed(() =>
  schools.value.reduce((n: number, s: any) => n + (Number(s.deviceCount) || 0), 0),
);
const onlineDevices = computed(() =>
  schools.value.reduce((n: number, s: any) => n + (Number(s.onlineDeviceCount) || 0), 0),
);
const filtered = computed(() => {
  const k = keyword.value.trim().toLowerCase();
  if (!k) return schools.value;
  return schools.value.filter((s: any) => String(s.name || "").toLowerCase().includes(k));
});

onMounted(load);
</script>

<style scoped>
.school-icon {
  width: 38px;
  height: 38px;
  border-radius: 10px;
  display: flex;
  align-items: center;
  justify-content: center;
  background: var(--el-fill-color-light);
  color: var(--el-color-primary);
  flex-shrink: 0;
}
/* （2026-12-06 00:42）学校列表重做：统计条 / 搜索栏 / 折叠说明 / 卡片指标 */
.sc-stats {
  display: flex;
  gap: 10px;
  margin-bottom: 12px;
  flex-wrap: wrap;
}
.sc-stat {
  flex: 1 1 150px;
  min-width: 140px;
  padding: 12px 14px;
  border-radius: 12px;
  border: 1px solid var(--el-border-color-lighter);
  background: var(--el-fill-color-blank);
}
.sc-stat .v {
  font-size: 24px;
  font-weight: 600;
  line-height: 1.2;
  font-variant-numeric: tabular-nums;
  color: var(--el-text-color-primary);
}
.sc-stat .v .sub {
  font-size: 14px;
  font-weight: 500;
  color: var(--el-text-color-secondary);
  margin-left: 2px;
}
.sc-stat .l {
  margin-top: 2px;
  font-size: 12px;
  color: var(--el-text-color-secondary);
}
.sc-stat.is-ok .v {
  color: var(--el-color-success);
}

.sc-toolbar {
  display: flex;
  align-items: center;
  gap: 10px;
  margin-bottom: 10px;
}
.sc-search {
  width: 240px;
}
.sc-count {
  font-size: 12px;
  color: var(--el-text-color-secondary);
  margin-left: auto;
}

.sc-notice {
  margin-bottom: 14px;
  border: none;
}
.sc-notice :deep(.el-collapse-item__header) {
  height: 34px;
  line-height: 34px;
  border-bottom: none;
  font-size: 12px;
  color: var(--el-text-color-secondary);
  background: transparent;
}
.sc-notice :deep(.el-collapse-item__wrap) {
  border-bottom: none;
  background: transparent;
}
.sc-notice :deep(.el-collapse-item__content) {
  padding-bottom: 4px;
}

.sc-metrics {
  display: flex;
  flex-wrap: wrap;
  gap: 6px 14px;
  margin-top: 6px;
  font-size: 12px;
  color: var(--el-text-color-secondary);
}
.sc-metric b {
  font-weight: 600;
  font-variant-numeric: tabular-nums;
  color: var(--el-text-color-primary);
  margin-right: 2px;
}
.sc-metric.is-on b {
  color: var(--el-color-success);
}

.sc-go {
  color: var(--el-text-color-placeholder);
  align-self: center;
  flex-shrink: 0;
  transition: transform 0.15s ease, color 0.15s ease;
}
.school-card:hover .sc-go {
  color: var(--el-color-primary);
  transform: translateX(2px);
}</style>
