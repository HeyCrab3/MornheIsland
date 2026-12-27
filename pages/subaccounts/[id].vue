<template>
  <div>
    <!-- （2026-12-06 01:30）子账户详情：单个子身份的权限、班级与凭据管理 -->
    <div class="sd-head">
      <el-button circle text @click="navigateTo('/subaccounts')">
        <el-icon><ArrowLeft /></el-icon>
      </el-button>
      <div class="min-w-0">
        <div class="flex items-center gap-2 min-w-0 flex-wrap">
          <h1 class="text-xl font-semibold truncate">{{ row?.name || $t('pages.subaccounts.detail.title') }}</h1>
          <el-tag v-if="row" :type="statusType(row.status)" size="small" effect="plain">
            {{ statusLabel(row.status) }}
          </el-tag>
          <el-tag v-if="row?.mfaEnabled" size="small" type="success" effect="plain">
            {{ $t('pages.subaccounts.detail.mfaOn') }}
          </el-tag>
        </div>
        <div class="text-xs text-gray-400 mt-0.5 font-mono">{{ row?.login || '—' }}</div>
      </div>
      <div class="sd-actions">
        <el-button size="small" :loading="loading" @click="load">
          <el-icon class="mr-1"><Refresh /></el-icon>{{ $t('pages.classes.index.extra.refresh') }}
        </el-button>
        <el-button v-if="row" size="small" @click="copyLogin">
          <el-icon class="mr-1"><CopyDocument /></el-icon>{{ $t('pages.subaccounts.extra.loginName') }}
        </el-button>
        <el-button v-if="row" size="small" type="primary" plain @click="openEdit">
          {{ $t('pages.subaccounts.extra.editPermissions') }}
        </el-button>
      </div>
    </div>

    <el-empty v-if="loaded && !row" :description="$t('pages.subaccounts.detail.notFound')">
      <div class="text-xs text-gray-400 max-w-md mx-auto leading-relaxed">
        {{ $t('pages.subaccounts.detail.notFoundHint') }}
      </div>
      <el-button class="mt-3" size="small" @click="navigateTo('/subaccounts')">
        {{ $t('pages.subaccounts.detail.goBack') }}
      </el-button>
    </el-empty>

    <template v-else-if="row">
      <div class="sd-grid">
        <el-card shadow="never" class="sd-card">
          <template #header>
            <span class="font-medium">{{ $t('pages.subaccounts.detail.infoTitle') }}</span>
          </template>
          <el-descriptions :column="1" size="small" border>
            <el-descriptions-item :label="$t('pages.subaccounts.detail.displayName')">
              {{ row.name }}
            </el-descriptions-item>
            <el-descriptions-item :label="$t('pages.subaccounts.extra.loginName')">
              <span class="font-mono text-xs">{{ row.login }}</span>
            </el-descriptions-item>
            <el-descriptions-item :label="$t('pages.subaccounts.detail.status')">
              <el-tag :type="statusType(row.status)" size="small" effect="plain">{{ statusLabel(row.status) }}</el-tag>
            </el-descriptions-item>
            <el-descriptions-item :label="$t('pages.subaccounts.expires')">
              {{ row.expiresAt ? fmt(row.expiresAt) : $t('pages.subaccounts.detail.neverExpires') }}
            </el-descriptions-item>
            <el-descriptions-item :label="$t('pages.subaccounts.lastLogin')">
              {{ row.lastLoginAt ? fmt(row.lastLoginAt) : $t('pages.subaccounts.detail.neverLoggedIn') }}
            </el-descriptions-item>
            <el-descriptions-item :label="$t('pages.subaccounts.detail.createdAt')">
              {{ fmt(row.createdAt) }}
            </el-descriptions-item>
            <el-descriptions-item :label="$t('pages.subaccounts.detail.mfa')">
              {{ row.mfaEnabled
                ? $t('pages.subaccounts.detail.mfaOnDetail', { totp: row.totpEnabled ? $t('pages.subaccounts.detail.mfaTotp') : '—', n: row.passkeyCount || 0 })
                : $t('pages.subaccounts.detail.mfaOff') }}
            </el-descriptions-item>
          </el-descriptions>
        </el-card>

        <el-card shadow="never" class="sd-card">
          <template #header>
            <div class="flex items-center justify-between">
              <span class="font-medium">{{ $t('pages.subaccounts.detail.actions') }}</span>
            </div>
          </template>
          <div class="sd-btns">
            <el-button :disabled="row.status === 'revoked'" @click="doResetPassword()">
              <el-icon class="mr-1"><Key /></el-icon>{{ $t('pages.subaccounts.resetPassword') }}
            </el-button>
            <el-button v-if="row.status === 'disabled'" type="success" plain @click="doEnable()">
              <el-icon class="mr-1"><Unlock /></el-icon>{{ $t('pages.subaccounts.extra.enable') }}
            </el-button>
            <el-button v-else type="warning" plain :disabled="row.status === 'revoked'" @click="doDisable()">
              <el-icon class="mr-1"><Lock /></el-icon>{{ $t('pages.subaccounts.extra.disable') }}
            </el-button>
            <el-button type="danger" plain @click="doDelete()">
              <el-icon class="mr-1"><Delete /></el-icon>{{ $t('pages.subaccounts.deleteSubaccount') }}
            </el-button>
          </div>
          <p class="text-xs text-gray-400 mt-3 leading-relaxed">
            {{ $t('pages.subaccounts.detail.actionsHint') }}
          </p>
        </el-card>
      </div>

      <el-card shadow="never" class="sd-card mt-4">
        <template #header>
          <div class="flex items-center justify-between">
            <span class="font-medium">
              {{ $t('pages.subaccounts.detail.capsTitle') }}
              <span class="text-xs text-gray-400 ml-1">({{ row.caps?.length || 0 }})</span>
            </span>
          </div>
        </template>
        <div v-if="row.caps?.length" class="flex flex-wrap gap-2">
          <el-tag v-for="c in row.caps" :key="c" size="small" effect="plain">{{ capLabel(c) }}</el-tag>
        </div>
        <div v-else class="text-xs text-gray-400">{{ $t('pages.subaccounts.detail.noCaps') }}</div>
        <p class="text-xs text-gray-400 mt-2">{{ $t('pages.subaccounts.extra.capsHint') }}</p>
      </el-card>

      <el-card shadow="never" class="sd-card mt-4">
        <template #header>
          <div class="flex items-center justify-between">
            <span class="font-medium">
              {{ $t('pages.subaccounts.manageableClasses') }}
              <span class="text-xs text-gray-400 ml-1">({{ row.classes?.length || 0 }})</span>
            </span>
          </div>
        </template>
        <el-table :data="row.classes || []" size="small" :empty-text="$t('pages.subaccounts.detail.noClasses')">
          <el-table-column :label="$t('pages.classes.index.className')" min-width="200">
            <template #default="{ row: c }">
              <NuxtLink :to="`/classes/${c._id}`" class="text-blue-500 hover:underline">{{ c.name }}</NuxtLink>
            </template>
          </el-table-column>
          <el-table-column :label="$t('pages.classes.id.classIdentity')" width="200">
            <template #default="{ row: c }">
              <span class="font-mono text-xs">{{ c.identity || '—' }}</span>
            </template>
          </el-table-column>
        </el-table>
      </el-card>
    </template>

    <!-- 编辑权限范围 -->
    <el-dialog v-model="showForm" :title="$t('pages.subaccounts.extra.editPermissionsTitle')" width="620px">
      <el-form label-position="top">
        <el-form-item :label="$t('pages.subaccounts.whichClassesCanManage')">
          <el-select v-model="form.classIds" multiple filterable :placeholder="$t('pages.grants.selectClasses')" class="w-full">
            <el-option v-for="c in myClasses" :key="c._id" :label="c.name" :value="c._id" />
          </el-select>
        </el-form-item>
        <el-form-item :label="$t('pages.subaccounts.permissions')">
          <el-checkbox-group v-model="form.caps">
            <el-checkbox v-for="c in caps" :key="c.key" :value="c.key">{{ c.label }}</el-checkbox>
          </el-checkbox-group>
          <p class="text-xs text-gray-400 mt-1">{{ $t('pages.subaccounts.extra.capsHint') }}</p>
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="showForm = false">{{ $t('reauth.cancel') }}</el-button>
        <el-button type="primary" :loading="saving" @click="doSave()">{{ $t('pages.subaccounts.save') }}</el-button>
      </template>
    </el-dialog>

    <!-- 一次性凭据 -->
    <ResponsiveDrawer v-model:open="showCreated" :title="$t('pages.subaccounts.resetPassword')" panelClass="sm:max-w-xl">
      <div class="rounded-xl bg-gray-50 dark:bg-gray-800 p-4 mb-3 space-y-2">
        <div class="flex items-center justify-between">
          <span class="text-xs text-gray-500">{{ $t('pages.subaccounts.extra.loginName') }}</span>
          <span class="font-mono text-sm select-all">{{ createdLogin }}</span>
        </div>
        <div class="flex items-center justify-between">
          <span class="text-xs text-gray-500">{{ $t('login.passwordPlaceholder') }}</span>
          <span class="font-mono text-sm select-all">{{ createdPassword }}</span>
        </div>
      </div>
      <el-alert
        type="warning"
        :closable="false"
        :title="$t('pages.subaccounts.doNotSharePassword')"
        :description="$t('pages.subaccounts.subaccountAuditHint')"
      />
      <template #footer>
        <el-button @click="copyCreated">{{ $t('pages.subaccounts.extra.copy') }}</el-button>
        <el-button type="primary" @click="showCreated = false">{{ $t('composables.useciresource.gotIt') }}</el-button>
      </template>
    </ResponsiveDrawer>

    <ReauthDialog ref="reauthRef" />
  </div>
</template>

<script setup lang="ts">
import ResponsiveDrawer from "@/components/ui/ResponsiveDrawer.vue";
import { ArrowLeft, CopyDocument, Delete, Key, Lock, Refresh, Unlock } from "@element-plus/icons-vue";

const { t } = useI18n();
definePageMeta({ protected: true, title: "pageTitle.subaccountDetail" });

const route = useRoute();
const id = computed(() => String(route.params.id || ""));

const authHeaders = () => ({ Authorization: `Bearer ${localStorage.getItem("token")}` });

const loading = ref(false);
const loaded = ref(false);
const saving = ref(false);
const row = ref<any>(null);
const myClasses = ref<any[]>([]);
const caps = ref<{ key: string; label: string }[]>([]);

const STATUS_TYPES: Record<string, any> = {
  active: "success",
  disabled: "info",
  expired: "warning",
  revoked: "danger",
};
function statusLabel(s: string) {
  const map: Record<string, string> = {
    active: t("pages.subaccounts.active"),
    disabled: t("components.notifyqrdialog.disabled"),
    expired: t("pages.schools.id.expired"),
    revoked: t("components.cw2centralpanel.revoked"),
  };
  return map[s] || s;
}
const statusType = (s: string) => STATUS_TYPES[s] || "info";
const capLabel = (k: string) => caps.value.find((c) => c.key === k)?.label || k;

function fmt(v: any) {
  if (!v) return "—";
  const d = new Date(v);
  if (Number.isNaN(d.getTime())) return "—";
  return d.toLocaleString("zh-CN", { hour12: false }).slice(0, 16);
}

const reauthRef = ref<any>(null);
async function reauthViaMfa(): Promise<boolean> {
  const ok = await reauthRef.value?.ask(t("pages.subaccounts.verifyRequired"), t("reauth.title"));
  return ok === true;
}
function handleError(e: any) {
  ElMessage.error(e?.data?.msg || t("pages.devices.operationFailed"));
}

async function fetchCaps() {
  try {
    const r: any = await $fetch("/api/v1/console/ci/subaccounts/caps", { headers: authHeaders() });
    caps.value = (r?.data || []).map((c: any) => ({ key: c.id, label: c.label }));
  } catch {
    caps.value = [];
  }
}

async function fetchClasses() {
  try {
    const r: any = await $fetch("/api/v1/console/ci/class/list", { headers: authHeaders() });
    const d = r?.data;
    myClasses.value = Array.isArray(d) ? d : d?.list || [];
  } catch {
    myClasses.value = [];
  }
}

async function load() {
  loading.value = true;
  try {
    const r: any = await $fetch("/api/v1/console/ci/subaccounts", { headers: authHeaders() });
    const list: any[] = r?.data?.list || [];
    row.value = list.find((x) => String(x._id) === id.value) || null;
  } catch (e: any) {
    row.value = null;
    handleError(e);
  } finally {
    loading.value = false;
    loaded.value = true;
  }
}

function openEdit() {
  form.classIds = (row.value?.classes || []).map((c: any) => c._id);
  form.caps = [...(row.value?.caps || [])];
  showForm.value = true;
}

const showForm = ref(false);
const form = reactive({ classIds: [] as string[], caps: ["view"] as string[] });

async function doSave(retried = false) {
  if (!form.classIds.length) {
    ElMessage.warning(t("pages.grants.selectAClassFirst"));
    return;
  }
  saving.value = true;
  try {
    await $fetch(`/api/v1/console/ci/subaccounts/${id.value}`, {
      method: "PATCH",
      headers: authHeaders(),
      body: { classIds: form.classIds, caps: form.caps },
    });
    ElMessage.success(t("pages.subaccounts.updated"));
    showForm.value = false;
    await load();
  } catch (e: any) {
    if (!retried && e?.data?.needReauth && (await reauthViaMfa())) {
      saving.value = false;
      return doSave(true);
    }
    handleError(e);
  } finally {
    saving.value = false;
  }
}

// ── 凭据与状态 ──────────────────────────────────────────────────────────────
const showCreated = ref(false);
const createdLogin = ref("");
const createdPassword = ref("");

async function doResetPassword(retried = false) {
  try {
    await ElMessageBox.confirm(
      t("pages.subaccounts.extra.resetConfirmHint", { name: row.value?.name || "" }),
      t("pages.subaccounts.resetPassword"),
      { confirmButtonText: t("components.notifyqrdialog.reset"), cancelButtonText: t("reauth.cancel"), type: "warning" },
    );
  } catch { return; }
  try {
    const res: any = await $fetch(`/api/v1/console/ci/subaccounts/${id.value}/password`, {
      method: "POST", headers: authHeaders(),
    });
    createdLogin.value = row.value?.login || "";
    createdPassword.value = res?.data?.password || "";
    showCreated.value = true;
    await load();
  } catch (e: any) {
    if (!retried && e?.data?.needReauth && (await reauthViaMfa())) return doResetPassword(true);
    handleError(e);
  }
}

async function doDisable() {
  try {
    await $fetch(`/api/v1/console/ci/subaccounts/${id.value}/disable`, { method: "POST", headers: authHeaders() });
    ElMessage.success(t("pages.subaccounts.disabledSessionsOffline"));
    await load();
  } catch (e: any) {
    if (e?.data?.needReauth && (await reauthViaMfa())) return doDisable();
    handleError(e);
  }
}

async function doEnable() {
  try {
    await $fetch(`/api/v1/console/ci/subaccounts/${id.value}/enable`, { method: "POST", headers: authHeaders() });
    ElMessage.success(t("pages.subaccounts.enabled"));
    await load();
  } catch (e: any) {
    handleError(e);
  }
}

async function doDelete(retried = false) {
  try {
    await ElMessageBox.confirm(
      t("pages.subaccounts.extra.deleteConfirmHint", { name: row.value?.name || "" }),
      t("pages.subaccounts.deleteSubaccount"),
      { confirmButtonText: t("components.resourceeditor.delete"), cancelButtonText: t("reauth.cancel"), type: "error" },
    );
  } catch { return; }
  try {
    await $fetch(`/api/v1/console/ci/subaccounts/${id.value}`, { method: "DELETE", headers: authHeaders() });
    ElMessage.success(t("components.resourceeditor.deleted"));
    navigateTo("/subaccounts");
  } catch (e: any) {
    if (!retried && e?.data?.needReauth && (await reauthViaMfa())) return doDelete(true);
    handleError(e);
  }
}

function copyLogin() {
  if (!row.value?.login) return;
  navigator.clipboard.writeText(row.value.login).then(
    () => ElMessage.success(t("components.resourceeditor.copied")),
    () => ElMessage.error(t("components.cw2centralpanel.copyFailed")),
  );
}

async function copyCreated() {
  const text = t("pages.subaccounts.extra.copyText", {
    login: createdLogin.value,
    password: createdPassword.value,
    url: `${location.origin}/login`,
  });
  try {
    await navigator.clipboard.writeText(text);
    ElMessage.success(t("components.resourceeditor.copied"));
  } catch {
    ElMessageBox.alert(text.replace(/\n/g, "<br/>"), t("pages.subaccounts.copyInfoBelow"), {
      dangerouslyUseHTMLString: true,
    });
  }
}

onMounted(async () => {
  await Promise.all([fetchCaps(), fetchClasses()]);
  await load();
});
</script>

<style scoped>
.sd-head {
  display: flex;
  align-items: center;
  gap: 10px;
  margin-bottom: 12px;
  flex-wrap: wrap;
}
.sd-actions {
  margin-left: auto;
  display: flex;
  gap: 8px;
  flex-wrap: wrap;
}
.sd-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(300px, 1fr));
  gap: 12px;
}
.sd-card {
  min-width: 0;
}
.sd-btns {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}
.sd-btns :deep(.el-button) {
  margin-left: 0;
}
</style>
