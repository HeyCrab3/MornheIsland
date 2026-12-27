<template>
  <div class="dev-page">
    <div class="dev-head">
      <div>
        <h1 class="dev-title">{{ t("pages.developer.title") }}</h1>
        <p class="dev-sub">{{ t("pages.developer.subtitle") }}</p>
      </div>
      <el-button :icon="Refresh" :loading="loading" @click="fetchTokens">{{ t("pages.developer.refresh") }}</el-button>
    </div>

    <!-- MCP：给外部 AI 客户端用的接入口。放在最上面，因为这是这一页存在的主要理由。 -->
    <el-card shadow="never" class="dev-card">
      <template #header>
        <div class="card-head">
          <span class="card-title">MCP</span>
          <el-tag size="small" type="success" effect="plain">{{ t("pages.developer.beta") }}</el-tag>
        </div>
      </template>

      <p class="dev-note">{{ t("pages.developer.mcpNote") }}</p>

      <div class="endpoint-box" data-tour="dev-endpoint">
        <span class="endpoint-label">{{ t("pages.developer.endpoint") }}</span>
        <code class="endpoint-value">{{ mcpUrl }}</code>
        <el-button size="small" :icon="CopyDocument" @click="copy(mcpUrl, t('pages.developer.copiedEndpoint'))">
          {{ t("pages.developer.copy") }}
        </el-button>
      </div>

      <el-tabs v-model="clientTab" class="dev-tabs">
        <el-tab-pane v-for="c in clients" :key="c.key" :label="c.label" :name="c.key">
          <p class="dev-hint">{{ c.hint }}</p>
          <pre class="code-block">{{ snippetOf(c) }}</pre>
          <div class="code-actions">
            <el-button size="small" :icon="CopyDocument" @click="copy(snippetOf(c), t('pages.developer.copiedSnippet'))">
              {{ t("pages.developer.copyConfig") }}
            </el-button>
          </div>
        </el-tab-pane>
      </el-tabs>

      <el-collapse class="dev-collapse" data-tour="dev-scope">
        <el-collapse-item :title="t('pages.developer.scopeTitle')" name="scope">
          <ul class="dev-list">
            <li>{{ t("pages.developer.scopeRead") }}</li>
            <li>{{ t("pages.developer.scopeWrite") }}</li>
            <li class="is-muted">{{ t("pages.developer.scopeBlocked") }}</li>
          </ul>
        </el-collapse-item>
        <el-collapse-item :title="t('pages.developer.faqTitle')" name="faq">
          <ul class="dev-list">
            <li>{{ t("pages.developer.faqToken") }}</li>
            <li>{{ t("pages.developer.faqBanned") }}</li>
            <li>{{ t("pages.developer.faqSub") }}</li>
          </ul>
        </el-collapse-item>
      </el-collapse>
    </el-card>

    <!-- 令牌管理 -->
    <el-card shadow="never" class="dev-card" data-tour="dev-tokens">
      <template #header>
        <div class="card-head">
          <span class="card-title">{{ t("pages.developer.tokens") }}</span>
          <span class="card-count">{{ tokens.length }} / {{ max }}</span>
          <el-button type="primary" size="small" :icon="Plus" class="card-action" @click="openCreate">
            {{ t("pages.developer.createToken") }}
          </el-button>
        </div>
      </template>

      <el-empty v-if="!loading && !tokens.length" :description="t('pages.developer.empty')" :image-size="80" />

      <el-table v-else v-loading="loading" :data="tokens" style="width: 100%">
        <el-table-column :label="t('pages.developer.colName')" min-width="150">
          <template #default="{ row }">
            <div class="tok-name">{{ row.name }}</div>
            <code class="tok-prefix">{{ row.prefix }}…</code>
          </template>
        </el-table-column>
        <el-table-column :label="t('pages.developer.colScope')" width="110">
          <template #default="{ row }">
            <el-tag size="small" :type="row.scopes?.includes('write') ? 'warning' : 'info'" effect="plain">
              {{ row.scopes?.includes("write") ? t("pages.developer.scopeWriteShort") : t("pages.developer.scopeReadShort") }}
            </el-tag>
          </template>
        </el-table-column>
        <el-table-column :label="t('pages.developer.colCreated')" width="150">
          <template #default="{ row }">{{ fmt(row.createdAt) }}</template>
        </el-table-column>
        <el-table-column :label="t('pages.developer.colLastUsed')" min-width="170">
          <template #default="{ row }">
            <template v-if="row.lastUsedAt">
              <div>{{ fmt(row.lastUsedAt) }}</div>
              <div class="tok-ip">{{ row.lastUsedIp || "—" }}</div>
            </template>
            <span v-else class="is-muted">{{ t("pages.developer.neverUsed") }}</span>
          </template>
        </el-table-column>
        <el-table-column :label="t('pages.developer.colStatus')" width="120">
          <template #default="{ row }">
            <el-tag size="small" :type="statusType(row)">{{ statusLabel(row) }}</el-tag>
            <div v-if="row.expiresAt && !row.revoked" class="tok-ip">{{ fmt(row.expiresAt) }}</div>
          </template>
        </el-table-column>
        <el-table-column :label="t('pages.developer.colActions')" width="110" align="right">
          <template #default="{ row }">
            <el-button v-if="!row.revoked" link type="danger" @click="revoke(row)">
              {{ t("pages.developer.revoke") }}
            </el-button>
            <span v-else class="is-muted">{{ t("pages.developer.revoked") }}</span>
          </template>
        </el-table-column>
      </el-table>
    </el-card>

    <!-- 新建令牌 -->
    <el-dialog v-model="showCreate" :title="t('pages.developer.createTitle')" width="480px">
      <el-form label-position="top">
        <el-form-item :label="t('pages.developer.name')">
          <el-input v-model="form.name" :placeholder="t('pages.developer.namePlaceholder')" maxlength="40" />
        </el-form-item>
        <el-form-item :label="t('pages.developer.scope')">
          <el-radio-group v-model="form.scope">
            <el-radio value="read">{{ t("pages.developer.scopeReadOption") }}</el-radio>
            <el-radio value="write">{{ t("pages.developer.scopeWriteOption") }}</el-radio>
          </el-radio-group>
          <p class="form-hint">{{ t("pages.developer.scopeHint") }}</p>
        </el-form-item>
        <el-form-item :label="t('pages.developer.expiry')">
          <el-select v-model="form.days" style="width: 100%">
            <el-option :label="t('pages.developer.expiry30')" :value="30" />
            <el-option :label="t('pages.developer.expiry90')" :value="90" />
            <el-option :label="t('pages.developer.expiry365')" :value="365" />
            <el-option :label="t('pages.developer.expiryNever')" :value="0" />
          </el-select>
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="showCreate = false">{{ t("pages.developer.cancel") }}</el-button>
        <el-button type="primary" :loading="creating" @click="createToken()">{{ t("pages.developer.create") }}</el-button>
      </template>
    </el-dialog>

    <!-- 明文只出现这一次 -->
    <ResponsiveDrawer v-model:open="showCreated" :title="t('pages.developer.createdTitle')" panelClass="sm:max-w-xl" :dismissible="false">
      <el-alert type="warning" :closable="false" show-icon :title="t('pages.developer.createdWarning')" class="mb-3" />
      <div class="token-box">
        <code class="token-text">{{ createdToken }}</code>
        <el-button size="small" :icon="CopyDocument" @click="copy(createdToken, t('pages.developer.copiedToken'))">
          {{ t("pages.developer.copy") }}
        </el-button>
      </div>
      <p class="dev-hint">{{ t("pages.developer.createdHint") }}</p>
      <template #footer>
        <el-button type="primary" @click="showCreated = false">{{ t("pages.developer.savedIt") }}</el-button>
      </template>
    </ResponsiveDrawer>

    <ReauthDialog ref="reauthRef" />
  </div>
</template>

<script setup lang="ts">
import ResponsiveDrawer from "@/components/ui/ResponsiveDrawer.vue";
import { CopyDocument, Plus, Refresh } from "@element-plus/icons-vue";

const { t } = useI18n();

definePageMeta({ protected: true, title: "pageTitle.developer" });

const authHeaders = () => ({ Authorization: `Bearer ${localStorage.getItem("token")}` });

const loading = ref(false);
const creating = ref(false);
const tokens = ref<any[]>([]);
const max = ref(20);

const showCreate = ref(false);
const showCreated = ref(false);
const createdToken = ref("");

const form = reactive({ name: "", scope: "read", days: 90 });

const mcpUrl = computed(() => {
  if (import.meta.client) return `${window.location.origin}/api/v1/mcp`;
  return "https://mornheisland.heycrab.xyz/api/v1/mcp";
});

/** 三种客户端：桌面版与 Cursor 用 JSON 配置，Claude Code 用命令行 */
const clients = computed(() => [
  {
    key: "desktop",
    label: "Claude Desktop",
    hint: t("pages.developer.clientDesktopHint"),
    json: true,
  },
  {
    key: "cursor",
    label: "Cursor",
    hint: t("pages.developer.clientCursorHint"),
    json: true,
  },
  {
    key: "cli",
    label: "Claude Code",
    hint: t("pages.developer.clientCliHint"),
    json: false,
  },
]);

const clientTab = ref("desktop");

function snippetOf(c: any) {
  const token = createdToken.value || "mi_你的令牌";
  if (!c.json) {
    return `claude mcp add --transport http mornheisland \\\n  ${mcpUrl.value} \\\n  --header "Authorization: Bearer ${token}"`;
  }
  return JSON.stringify(
    {
      mcpServers: {
        mornheisland: {
          type: "http",
          url: mcpUrl.value,
          headers: { Authorization: `Bearer ${token}` },
        },
      },
    },
    null,
    2,
  );
}

function fmt(v: any) {
  if (!v) return "—";
  const d = new Date(v);
  if (Number.isNaN(d.getTime())) return "—";
  return d.toLocaleString("zh-CN", { hour12: false }).slice(0, 16);
}

function statusLabel(row: any) {
  if (row.revoked) return t("pages.developer.statusRevoked");
  if (row.expired) return t("pages.developer.statusExpired");
  return t("pages.developer.statusActive");
}

function statusType(row: any) {
  if (row.revoked) return "info";
  if (row.expired) return "warning";
  return "success";
}

async function copy(text: string, okMsg: string) {
  try {
    await navigator.clipboard.writeText(text);
    ElMessage.success(okMsg);
  } catch {
    // 剪贴板被浏览器拦（非 https 或没给权限）时退化到 textarea + execCommand
    const el = document.createElement("textarea");
    el.value = text;
    el.style.position = "fixed";
    el.style.opacity = "0";
    document.body.appendChild(el);
    el.select();
    const ok = document.execCommand("copy");
    document.body.removeChild(el);
    if (ok) ElMessage.success(okMsg);
    else ElMessage.error(t("pages.developer.copyFailed"));
  }
}

const reauthRef = ref<any>(null);
async function askReauth(reason: string) {
  const ok = await reauthRef.value?.ask(reason, t("reauth.title"));
  return ok === true;
}

async function fetchTokens() {
  loading.value = true;
  try {
    const r: any = await $fetch("/api/v1/console/pat", { headers: authHeaders() });
    tokens.value = r?.data?.tokens || [];
    max.value = r?.data?.max || 20;
  } catch (e: any) {
    ElMessage.error(e?.data?.msg || t("pages.developer.loadFailed"));
  } finally {
    loading.value = false;
  }
}

function openCreate() {
  form.name = "";
  form.scope = "read";
  form.days = 90;
  showCreate.value = true;
}

async function createToken(retried = false) {
  if (creating.value) return;
  creating.value = true;
  try {
    const r: any = await $fetch("/api/v1/console/pat", {
      method: "POST",
      headers: authHeaders(),
      body: {
        name: form.name,
        scopes: [form.scope],
        expiresInDays: form.days || undefined,
      },
    });
    if (r?.code !== 0) throw { data: r };
    createdToken.value = r.data.token;
    showCreate.value = false;
    showCreated.value = true;
    await fetchTokens();
  } catch (e: any) {
    const msg = e?.data?.msg || "";
    if (e?.data?.needReauth && !retried) {
      creating.value = false;
      const ok = await askReauth(t("pages.developer.reauthCreate"));
      if (ok) return createToken(true);
      return;
    }
    ElMessage.error(msg || t("pages.developer.createFailed"));
  } finally {
    creating.value = false;
  }
}

async function revoke(row: any, retried = false) {
  if (row.revoked) return;
  try {
    await ElMessageBox.confirm(
      t("pages.developer.revokeConfirm", { name: row.name }),
      t("pages.developer.revokeTitle"),
      { type: "warning", confirmButtonText: t("pages.developer.revoke"), cancelButtonText: t("pages.developer.cancel") },
    );
  } catch {
    return;
  }
  try {
    const r: any = await $fetch(`/api/v1/console/pat/${row._id}`, { method: "DELETE", headers: authHeaders() });
    if (r?.code !== 0) throw { data: r };
    ElMessage.success(t("pages.developer.revoked"));
    await fetchTokens();
  } catch (e: any) {
    if (e?.data?.needReauth && !retried) {
      const ok = await askReauth(t("pages.developer.reauthRevoke"));
      if (ok) return revoke(row, true);
      return;
    }
    ElMessage.error(e?.data?.msg || t("pages.developer.revokeFailed"));
  }
}

onMounted(fetchTokens);
</script>

<style scoped>
.dev-page {
  display: flex;
  flex-direction: column;
  gap: 16px;
}

.dev-head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 12px;
}

.dev-title {
  font-size: 20px;
  font-weight: 600;
  margin: 0 0 4px;
}

.dev-sub {
  margin: 0;
  font-size: 13px;
  color: var(--el-text-color-secondary);
}

.dev-card :deep(.el-card__header) {
  padding: 12px 16px;
}

.card-head {
  display: flex;
  align-items: center;
  gap: 8px;
}

.card-title {
  font-weight: 600;
}

.card-count {
  font-size: 12px;
  color: var(--el-text-color-secondary);
  font-variant-numeric: tabular-nums;
}

.card-action {
  margin-left: auto;
}

.dev-note,
.dev-hint {
  font-size: 13px;
  color: var(--el-text-color-regular);
  margin: 0 0 10px;
}

.dev-hint {
  color: var(--el-text-color-secondary);
  font-size: 12px;
}

.endpoint-box {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 8px 10px;
  border-radius: 10px;
  background: var(--el-fill-color-light);
  margin-bottom: 12px;
  flex-wrap: wrap;
}

.endpoint-label {
  font-size: 12px;
  color: var(--el-text-color-secondary);
}

.endpoint-value {
  font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
  font-size: 12px;
  word-break: break-all;
}

.code-block {
  margin: 0;
  padding: 12px 14px;
  border-radius: 10px;
  background: #1f2430;
  color: #e6e6e6;
  font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
  font-size: 12px;
  line-height: 1.6;
  overflow-x: auto;
  white-space: pre;
}

.code-actions {
  margin-top: 8px;
}

.dev-collapse {
  margin-top: 8px;
  border-top: none;
}

.dev-list {
  margin: 0;
  padding-left: 18px;
  font-size: 13px;
  line-height: 1.9;
  color: var(--el-text-color-regular);
}

.dev-list .is-muted {
  color: var(--el-text-color-secondary);
}

.tok-name {
  font-weight: 500;
}

.tok-prefix,
.tok-ip {
  font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
  font-size: 11px;
  color: var(--el-text-color-secondary);
}

.is-muted {
  color: var(--el-text-color-secondary);
  font-size: 12px;
}

.form-hint {
  margin: 4px 0 0;
  font-size: 12px;
  color: var(--el-text-color-secondary);
  line-height: 1.6;
}

.mb-3 {
  margin-bottom: 12px;
}

.token-box {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 10px 12px;
  border-radius: 10px;
  background: var(--el-fill-color-light);
  margin-bottom: 10px;
}

.token-text {
  font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
  font-size: 13px;
  word-break: break-all;
}
</style>
