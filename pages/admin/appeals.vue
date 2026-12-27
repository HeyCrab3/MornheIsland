<template>
  <div>
    <div class="flex items-start justify-between mb-5 flex-wrap gap-3">
      <div>
        <h1 class="text-2xl font-semibold mb-1">{{ $t("pages.admin.appeals.title") }}</h1>
        <p class="text-sm text-gray-500">{{ $t("pages.admin.appeals.subtitle") }}</p>
      </div>
      <el-button :loading="loading" @click="load">{{ $t("pages.admin.appeals.refresh") }}</el-button>
    </div>

    <el-alert v-if="!isAdmin" type="warning" :closable="false" show-icon class="mb-4 max-w-4xl">
      <template #title>{{ $t("pages.admin.appeals.noPermission") }}</template>
      {{ $t("pages.admin.appeals.noPermissionHint") }}
    </el-alert>

    <template v-else>
      <div class="flex flex-wrap gap-3 mb-4">
        <el-card shadow="never" class="stat" :class="{ 'is-on': state === 'pending' }" @click="switchState('pending')">
          <div class="stat-num text-amber-500">{{ counts.pending }}</div>
          <div class="stat-label">{{ $t("pages.admin.appeals.statPending") }}</div>
        </el-card>
        <el-card shadow="never" class="stat" :class="{ 'is-on': state === 'approved' }" @click="switchState('approved')">
          <div class="stat-num text-emerald-500">{{ counts.approved }}</div>
          <div class="stat-label">{{ $t("pages.admin.appeals.statApproved") }}</div>
        </el-card>
        <el-card shadow="never" class="stat" :class="{ 'is-on': state === 'rejected' }" @click="switchState('rejected')">
          <div class="stat-num">{{ counts.rejected }}</div>
          <div class="stat-label">{{ $t("pages.admin.appeals.statRejected") }}</div>
        </el-card>
        <el-card shadow="never" class="stat" :class="{ 'is-on': state === 'all' }" @click="switchState('all')">
          <div class="stat-num">{{ counts.all }}</div>
          <div class="stat-label">{{ $t("pages.admin.appeals.statAll") }}</div>
        </el-card>
      </div>

      <el-card v-loading="loading" shadow="never">
        <el-table :data="rows" size="small" style="width: 100%" :empty-text="$t('pages.admin.appeals.empty')">
          <el-table-column :label="$t('pages.admin.appeals.colAccount')" min-width="160">
            <template #default="{ row }">
              <div class="flex flex-col">
                <span class="font-medium">{{ row.userName || row.userId }}</span>
                <span class="text-xs text-gray-400 font-mono">{{ row.userId }}</span>
              </div>
            </template>
          </el-table-column>

          <el-table-column :label="$t('pages.admin.appeals.colStatus')" width="140">
            <template #default="{ row }">
              <el-tag
                size="small"
                :type="row.current?.status === 'active' ? 'success' : row.current?.status === 'frozen' ? 'warning' : 'danger'"
                effect="light"
              >
                {{ row.current?.statusLabel || row.statusLabelAtAppeal }}
              </el-tag>
            </template>
          </el-table-column>

          <el-table-column :label="$t('pages.admin.appeals.colMessage')" min-width="320">
            <template #default="{ row }">
              <div class="ap-msg">{{ row.message }}</div>
              <div v-if="row.contact" class="ap-contact">{{ $t("pages.admin.appeals.contact") }}{{ row.contact }}</div>
            </template>
          </el-table-column>

          <el-table-column :label="$t('pages.admin.appeals.colState')" width="110">
            <template #default="{ row }">
              <el-tag
                size="small"
                :type="row.state === 'pending' ? 'warning' : row.state === 'approved' ? 'success' : 'info'"
                effect="plain"
              >
                {{ stateLabel(row.state) }}
              </el-tag>
            </template>
          </el-table-column>

          <el-table-column :label="$t('pages.admin.appeals.colTime')" width="150">
            <template #default="{ row }">
              <span class="text-xs text-gray-500">{{ fmt(row.createdAt) }}</span>
            </template>
          </el-table-column>

          <el-table-column :label="$t('pages.admin.appeals.colActions')" width="170" fixed="right">
            <template #default="{ row }">
              <el-button v-if="row.state === 'pending'" size="small" type="primary" link @click="openHandle(row)">
                {{ $t("pages.admin.appeals.handle") }}
              </el-button>
              <el-button v-else size="small" link @click="openHandle(row)">
                {{ $t("pages.admin.appeals.view") }}
              </el-button>
            </template>
          </el-table-column>
        </el-table>

        <div class="flex justify-end mt-3">
          <el-pagination
            v-model:current-page="page"
            :page-size="pageSize"
            :total="total"
            layout="total, prev, pager, next"
            background
            @current-change="load"
          />
        </div>
      </el-card>
    </template>

    <ResponsiveDrawer v-model:open="dialogVisible" :title="$t('pages.admin.appeals.dialogTitle')" panelClass="sm:max-w-2xl">
      <template v-if="target">
        <div class="ap-detail">
          <div class="ap-detail-row">
            <span class="ap-k">{{ $t("pages.admin.appeals.colAccount") }}</span>
            <span>{{ target.userName || target.userId }}</span>
          </div>
          <div class="ap-detail-row">
            <span class="ap-k">{{ $t("pages.admin.appeals.appealStatus") }}</span>
            <span>{{ target.statusLabelAtAppeal }}</span>
          </div>
          <div class="ap-detail-row" v-if="target.statusReasonAtAppeal">
            <span class="ap-k">{{ $t("pages.admin.appeals.appealReason") }}</span>
            <span>{{ target.statusReasonAtAppeal }}</span>
          </div>
          <div class="ap-detail-row" v-if="target.contact">
            <span class="ap-k">{{ $t("pages.admin.appeals.contact") }}</span>
            <span>{{ target.contact }}</span>
          </div>
          <div class="ap-detail-row">
            <span class="ap-k">{{ $t("pages.admin.appeals.colTime") }}</span>
            <span>{{ fmt(target.createdAt) }}</span>
          </div>
        </div>

        <div class="ap-quote">{{ target.message }}</div>

        <template v-if="target.state === 'pending'">
          <div class="mt-4">
            <div class="text-sm mb-1">{{ $t("pages.admin.appeals.replyLabel") }}</div>
            <el-input
              v-model="reply"
              type="textarea"
              :rows="3"
              maxlength="1000"
              show-word-limit
              :placeholder="$t('pages.admin.appeals.replyPlaceholder')"
            />
          </div>
          <el-alert type="info" :closable="false" show-icon class="mt-3" :title="$t('pages.admin.appeals.approveHint')" />
        </template>
        <template v-else>
          <el-alert
            class="mt-3"
            :type="target.state === 'approved' ? 'success' : 'info'"
            :closable="false"
            show-icon
            :title="stateLabel(target.state)"
          />
          <p v-if="target.reply" class="ap-quote mt-3">{{ target.reply }}</p>
          <p class="text-xs text-gray-500 mt-2">
            {{ $t("pages.admin.appeals.handledBy") }}{{ target.handledByName || "-" }} · {{ fmt(target.handledAt) }}
          </p>
        </template>
      </template>

      <template #footer>
        <el-button @click="dialogVisible = false">{{ $t("pages.admin.appeals.close") }}</el-button>
        <template v-if="target && target.state === 'pending'">
          <el-button :loading="handling === 'reject'" @click="doHandle('reject')">
            {{ $t("pages.admin.appeals.reject") }}
          </el-button>
          <el-button type="primary" :loading="handling === 'approve'" @click="doHandle('approve')">
            {{ $t("pages.admin.appeals.approve") }}
          </el-button>
        </template>
      </template>
    </ResponsiveDrawer>

    <ReauthDialog ref="reauthRef" />
  </div>
</template>

<script setup lang="ts">
import ResponsiveDrawer from "@/components/ui/ResponsiveDrawer.vue";
/**
 * 管理端：账号申诉处理（2026-12-05）。
 *
 * 与 `pages/admin/accounts.vue` 同一套习惯：`api` 已经解包到 `data`、
 * 处置动作包一层 `withReauth`（后端对 handle 做了 checkReauth）。
 *
 * 「批准」会真的把账号恢复为 active —— 这是不可撤销的（想再封一次要去账号管理），
 * 所以按钮用 primary 且文案写「批准并恢复」，确认框再问一遍。
 */
import api from "@/util/api";
import { useUserStore } from "@/stores/user";

definePageMeta({ protected: true, title: "pageTitle.adminAppeals" });

const { t } = useI18n();
const userStore = useUserStore();
const isAdmin = computed(() => userStore.isAdmin);

const rows = ref<any[]>([]);
const counts = reactive({ pending: 0, approved: 0, rejected: 0, all: 0 });
const total = ref(0);
const page = ref(1);
const pageSize = ref(20);
const state = ref<"pending" | "approved" | "rejected" | "all">("pending");
const loading = ref(false);

const dialogVisible = ref(false);
const target = ref<any>(null);
const reply = ref("");
const handling = ref<"" | "approve" | "reject">("");
const reauthRef = ref<any>(null);

function fmt(v: any): string {
  if (!v) return "-";
  const d = new Date(v);
  return Number.isNaN(d.getTime()) ? "-" : d.toLocaleString("zh-CN", { hour12: false });
}

function stateLabel(s: string) {
  if (s === "pending") return t("pages.admin.appeals.statePending");
  if (s === "approved") return t("pages.admin.appeals.stateApproved");
  return t("pages.admin.appeals.stateRejected");
}

async function load() {
  if (!isAdmin.value) return;
  loading.value = true;
  try {
    const res: any = await api.get("/v1/console/admin/appeals", {
      params: { state: state.value, page: page.value, pageSize: pageSize.value },
    });
    rows.value = res?.appeals || [];
    total.value = res?.total || 0;
    Object.assign(counts, res?.counts || { pending: 0, approved: 0, rejected: 0, all: 0 });
  } catch {
    rows.value = [];
    total.value = 0;
  } finally {
    loading.value = false;
  }
}

function switchState(s: typeof state.value) {
  state.value = s;
  page.value = 1;
  load();
}

function openHandle(row: any) {
  target.value = row;
  reply.value = row.reply || "";
  dialogVisible.value = true;
}

/** 敏感操作：needReauth 时弹复核框，通过后重试一次（与账号管理页同款） */
async function withReauth<T>(reason: string, fn: () => Promise<T>): Promise<T> {
  try {
    return await fn();
  } catch (e: any) {
    if (!e?.needReauth) throw e;
    const ok = await reauthRef.value?.ask(reason, t("pages.admin.appeals.reauthTitle"));
    if (!ok) throw e;
    return await fn();
  }
}

async function doHandle(action: "approve" | "reject") {
  const row = target.value;
  if (!row) return;
  if (action === "approve") {
    try {
      await ElMessageBox.confirm(
        t("pages.admin.appeals.approveConfirm", { name: row.userName || row.userId }),
        t("pages.admin.appeals.approve"),
        { type: "warning", confirmButtonText: t("pages.admin.appeals.approve"), cancelButtonText: t("common.cancel") },
      );
    } catch {
      return;
    }
  }
  handling.value = action;
  try {
    const res: any = await withReauth(t("pages.admin.appeals.reauthHint"), () =>
      api.post(`/v1/console/admin/appeals/${row._id}/handle`, { action, reply: reply.value.trim() }),
    );
    ElMessage.success(res?.restored === false && action === "approve" ? t("pages.admin.appeals.restoreFailed") : (res?.msg || t("pages.admin.appeals.done")));
    dialogVisible.value = false;
    await load();
  } catch (e: any) {
    if (!e?.needReauth) ElMessage.error(e?.msg || e?.message || t("pages.admin.appeals.failed"));
  } finally {
    handling.value = "";
  }
}

onMounted(load);
</script>

<style scoped>
.stat {
  min-width: 132px;
  cursor: pointer;
  transition: transform 0.12s ease, border-color 0.12s ease;
}
.stat:hover {
  transform: translateY(-1px);
}
.stat.is-on {
  border-color: var(--el-color-primary);
}
.stat-num {
  font-size: 22px;
  font-weight: 600;
  font-variant-numeric: tabular-nums;
}
.stat-label {
  font-size: 12px;
  color: var(--el-text-color-secondary, #6b7280);
}
.ap-msg {
  white-space: pre-wrap;
  line-height: 1.6;
  max-height: 72px;
  overflow: hidden;
}
.ap-contact {
  font-size: 12px;
  color: var(--el-text-color-placeholder, #9ca3af);
  margin-top: 4px;
}
.ap-detail {
  display: flex;
  flex-direction: column;
  gap: 6px;
  font-size: 13px;
  margin-bottom: 12px;
}
.ap-detail-row {
  display: flex;
  gap: 10px;
}
.ap-k {
  width: 76px;
  flex: none;
  color: var(--el-text-color-secondary, #6b7280);
}
.ap-quote {
  white-space: pre-wrap;
  line-height: 1.75;
  font-size: 13px;
  background: var(--el-fill-color-light, rgb(15 23 42 / 0.04));
  border-left: 3px solid var(--el-border-color, rgb(15 23 42 / 0.15));
  border-radius: 8px;
  padding: 10px 12px;
}
</style>
