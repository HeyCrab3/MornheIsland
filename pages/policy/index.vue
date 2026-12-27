<template>
  <div>
    <div class="pol-head">
      <div>
        <h1 class="text-2xl font-semibold mb-1">{{ $t('composables.useciresource.policy') }}{{ $t('components.resourcelist.extra.librarySuffix') }}</h1>
        <p class="text-sm text-gray-500 dark:text-gray-400">{{ $t('pages.policy.index.extra.subtitle') }}</p>
      </div>
      <el-button type="primary" @click="openCreate">
        <el-icon class="mr-1"><Plus /></el-icon>{{ $t('pages.policy.index.extra.newPolicy') }}
      </el-button>
    </div>

    <div class="pol-bar">
      <el-radio-group v-model="filter" size="small">
        <el-radio-button value="all">{{ $t('pages.policy.index.extra.filterAll') }}</el-radio-button>
        <el-radio-button value="ci">{{ $t('pages.policy.index.extra.filterCi') }}</el-radio-button>
        <el-radio-button value="cw2">{{ $t('pages.policy.index.extra.filterCw2') }}</el-radio-button>
      </el-radio-group>
      <span class="pol-count">{{ $t('pages.policy.index.extra.count', { n: merged.length }) }}</span>
    </div>

    <div v-loading="loading" class="min-h-40">
      <div v-if="visible.length" class="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
        <el-card
          v-for="item in visible"
          :key="`${item.kind}-${item._id}`"
          shadow="hover"
          class="res-card cursor-pointer"
          @click="open(item)"
        >
          <div class="flex items-start gap-3">
            <div class="res-icon" :class="item.kind === 'cw2' ? 'is-cw2' : ''">
              <el-icon :size="20"><Lock v-if="item.kind === 'ci'" /><Platform v-else /></el-icon>
            </div>
            <div class="flex-1 min-w-0">
              <div class="flex items-center gap-1.5 min-w-0">
                <div class="font-semibold text-base truncate">{{ item.name }}</div>
                <el-tag size="small" :type="item.kind === 'cw2' ? 'warning' : 'info'" effect="plain" class="shrink-0">
                  {{ item.kind === 'cw2' ? $t('pages.policy.index.extra.tagCw2') : $t('pages.policy.index.extra.tagCi') }}
                </el-tag>
                <el-tag v-if="item.isSchoolLevel" size="small" type="success" effect="plain" class="shrink-0">
                  {{ $t('components.resourcelist.extra.schoolShared') }}
                </el-tag>
              </div>
              <div class="text-xs text-gray-400 mt-1">
                v{{ item.version }} · {{ $t('components.resourcelist.extra.updatedAt') }} {{ formatDate(item.updatedAt) }}
                <span v-if="item.isSchoolLevel && !item.editable" class="text-amber-500"> · {{ $t('components.resourcelist.extra.readOnly') }}</span>
              </div>
            </div>
          </div>

          <div class="mt-4 pt-3 border-t border-neutral-200 dark:border-neutral-700 flex items-center justify-end gap-1.5">
            <el-button size="small" text type="primary" @click.stop="open(item)">
              {{ item.editable === false ? $t('components.resourcelist.view') : $t('components.resourcelist.edit') }}
            </el-button>
            <template v-if="item.editable !== false">
              <el-button size="small" text @click.stop="rename(item)">
                {{ $t('components.resourcelist.extra.rename') }}
              </el-button>
              <el-popconfirm
                :title="$t('components.resourcelist.extra.deleteConfirm', { name: item.name })"
                @confirm="remove(item)"
              >
                <template #reference>
                  <el-button size="small" text type="danger" @click.stop>{{ $t('components.resourceeditor.delete') }}</el-button>
                </template>
              </el-popconfirm>
            </template>
          </div>
        </el-card>
      </div>

      <el-empty v-else :image-size="100" :description="$t('pages.policy.index.extra.empty')" />
    </div>

    <!-- 创建：先选类型再填名字。CI（ClassIsland）和 CW2 的策略不是一套语义，
         放同一个集合里 CI 客户端会读到看不懂的数据，所以底层仍是两个集合。 -->
    <ResponsiveDrawer v-model:open="createOpen" :title="$t('pages.policy.index.extra.newPolicy')">
      <el-form label-position="top">
        <el-form-item :label="$t('pages.policy.index.extra.typeLabel')">
          <el-radio-group v-model="createType" class="w-full">
            <el-radio value="ci" border class="pol-type">
              <div class="pol-type-name">{{ $t('pages.policy.index.extra.typeCi') }}</div>
              <div class="pol-type-hint">{{ $t('pages.policy.index.extra.typeCiHint') }}</div>
            </el-radio>
            <el-radio value="cw2" border class="pol-type">
              <div class="pol-type-name">{{ $t('pages.policy.index.extra.typeCw2') }}</div>
              <div class="pol-type-hint">{{ $t('pages.policy.index.extra.typeCw2Hint') }}</div>
            </el-radio>
          </el-radio-group>
        </el-form-item>
        <el-form-item :label="$t('pages.policy.index.extra.nameLabel')" required>
          <el-input
            v-model="createName"
            :placeholder="$t('pages.policy.index.extra.namePlaceholder')"
            @keyup.enter="doCreate"
          />
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="createOpen = false">{{ $t('reauth.cancel') }}</el-button>
        <el-button type="primary" :loading="creating" @click="doCreate()">
          {{ $t('components.resourceeditor.confirm') }}
        </el-button>
      </template>
    </ResponsiveDrawer>

    <ReauthDialog ref="reauthRef" />
  </div>
</template>

<script setup lang="ts">
import ResponsiveDrawer from "@/components/ui/ResponsiveDrawer.vue";
/** （2026-12-13 17:52）策略库合并页：ClassIsland 策略与 CW2 策略并列展示，创建时选类型 */
import { Plus, Lock, Platform } from "@element-plus/icons-vue";

const { t } = useI18n();
definePageMeta({ protected: true, title: "pageTitle.policy" });

const ci = useCiResource("policy", t("composables.useciresource.policy"));
const cw2 = useCiResource("cw2policy", t("pages.policy.index.extra.typeCw2"));

const loading = computed(() => ci.loading.value || cw2.loading.value);
const filter = ref<"all" | "ci" | "cw2">("all");

const merged = computed(() => [
  ...ci.items.value.map((x: any) => ({ ...x, kind: "ci" as const })),
  ...cw2.items.value.map((x: any) => ({ ...x, kind: "cw2" as const })),
]);

const visible = computed(() =>
  filter.value === "all" ? merged.value : merged.value.filter((x) => x.kind === filter.value),
);

function formatDate(v: any) {
  if (!v) return "-";
  try {
    return new Date(v).toLocaleString();
  } catch {
    return "-";
  }
}

function open(item: any) {
  navigateTo(`/${item.kind === "cw2" ? "cw2policy" : "policy"}/${item._id}`);
}

const createOpen = ref(false);
const creating = ref(false);
const createType = ref<"ci" | "cw2">("ci");
const createName = ref("");
const reauthRef = ref<any>(null);

function openCreate() {
  createType.value = filter.value === "cw2" ? "cw2" : "ci";
  createName.value = "";
  createOpen.value = true;
}

async function doCreate(retried = false) {
  const name = createName.value.trim();
  if (!name) {
    ElMessage.warning(t("pages.policy.index.extra.nameRequired"));
    return;
  }
  creating.value = true;
  try {
    const created =
      createType.value === "cw2"
        ? await cw2.createItem(name, { overrides: {}, locked_keys: [], schedule_readonly: true })
        : await ci.createItem(name, {});
    createOpen.value = false;
    ElMessage.success(t("pages.policy.index.extra.created"));
    if (created?._id) {
      navigateTo(`/${createType.value === "cw2" ? "cw2policy" : "policy"}/${created._id}`);
    } else {
      await refreshAll();
    }
  } catch (e: any) {
    if (e?.needReauth && !retried) {
      const pass = await reauthRef.value?.ask(t("pages.policy.index.extra.newPolicy"), t("reauth.title"));
      if (pass) return doCreate(true);
      return;
    }
    ElMessage.error(e?.data?.msg || t("pages.policy.index.extra.createFailed"));
  } finally {
    creating.value = false;
  }
}

async function refreshAll() {
  await Promise.all([ci.fetchList(), cw2.fetchList()]);
}

async function rename(item: any) {
  if (item.kind === "cw2") await cw2.renameItem(item._id, item.name);
  else await ci.renameItem(item._id, item.name);
}

async function remove(item: any, retried = false) {
  try {
    if (item.kind === "cw2") await cw2.removeItem(item._id);
    else await ci.removeItem(item._id);
  } catch (e: any) {
    if (e?.needReauth && !retried) {
      const pass = await reauthRef.value?.ask(
        t("pages.policy.index.extra.deleteReason", { name: item.name }),
        t("reauth.title"),
      );
      if (pass) return remove(item, true);
      return;
    }
    ElMessage.error(e?.msg || t("composables.useciresource.deleteFailed"));
  }
}

onMounted(refreshAll);
</script>

<style scoped>
.pol-head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 12px;
  margin-bottom: 16px;
}
.pol-bar {
  display: flex;
  align-items: center;
  gap: 12px;
  margin-bottom: 16px;
}
.pol-count {
  font-size: 12px;
  color: var(--el-text-color-secondary, #909399);
}
.res-card {
  border-radius: 12px;
}
.res-icon {
  width: 40px;
  height: 40px;
  border-radius: 10px;
  display: flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
  background: var(--mi-brand-light, #eef2ff);
  color: var(--mi-brand-deep, #3b5bdb);
}
.res-icon.is-cw2 {
  background: rgb(245 158 11 / 0.14);
  color: #b45309;
}
.pol-type {
  width: 100%;
  height: auto;
  margin: 0 0 10px;
  padding: 10px 12px;
  align-items: flex-start;
}
.pol-type :deep(.el-radio__label) {
  white-space: normal;
  line-height: 1.4;
}
.pol-type-name {
  font-weight: 600;
  font-size: 13px;
}
.pol-type-hint {
  font-size: 12px;
  color: var(--el-text-color-secondary, #909399);
}
</style>
