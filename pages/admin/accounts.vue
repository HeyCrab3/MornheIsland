<template>
  <div>
    <div class="flex items-start justify-between mb-5 flex-wrap gap-3">
      <div>
        <h1 class="text-2xl font-semibold mb-1">账号管理</h1>
        <p class="text-sm text-gray-500">
          冻结 = 只读（还能看、能导出）；封禁 = 强制跳到 /suspended，什么都做不了。
        </p>
      </div>
      <el-button :loading="loading" @click="load">刷新</el-button>
    </div>

    <el-alert v-if="!isAdmin" type="warning" :closable="false" show-icon class="mb-4 max-w-4xl">
      <template #title>没有管理员权限</template>
      这个页面只对 JWT 里带 <code>admin: true</code> 的账号开放。
    </el-alert>

    <template v-else>
      <div class="flex flex-wrap items-center gap-3 mb-4">
        <el-card shadow="never" class="stat" @click="filterByStatus('')">
          <div class="stat-num">{{ counts.total }}</div>
          <div class="stat-label">账号总数</div>
        </el-card>
        <el-card shadow="never" class="stat" @click="filterByStatus('active')">
          <div class="stat-num">{{ counts.active }}</div>
          <div class="stat-label">正常</div>
        </el-card>
        <el-card shadow="never" class="stat" @click="filterByStatus('frozen')">
          <div class="stat-num text-amber-500">{{ counts.frozen }}</div>
          <div class="stat-label">冻结（只读）</div>
        </el-card>
        <el-card shadow="never" class="stat" @click="filterByStatus('banned')">
          <div class="stat-num text-red-500">{{ counts.banned }}</div>
          <div class="stat-label">封禁</div>
        </el-card>
      </div>

      <div class="flex flex-wrap items-center gap-2 mb-3">
        <el-input
          v-model="q"
          placeholder="搜索账号名 / 子账户名 / 账号 ID"
          clearable
          class="!w-72"
          @keyup.enter="search"
          @clear="search"
        >
          <template #append>
            <el-button @click="search">搜索</el-button>
          </template>
        </el-input>
        <el-radio-group v-model="statusFilter" size="small" @change="search">
          <el-radio-button value="">全部</el-radio-button>
          <el-radio-button value="active">正常</el-radio-button>
          <el-radio-button value="frozen">冻结</el-radio-button>
          <el-radio-button value="banned">封禁</el-radio-button>
        </el-radio-group>
      </div>

      <el-card v-loading="loading" shadow="never">
        <el-table :data="rows" size="small" style="width: 100%" empty-text="没有匹配的账号">
          <el-table-column label="账号" min-width="230">
            <template #default="{ row }">
              <div class="flex items-center gap-2 flex-wrap">
                <span class="font-medium">{{ row.userName || "(未命名)" }}</span>
                <el-tag v-if="row.admin" size="small" type="danger" effect="plain">管理员</el-tag>
                <el-tag v-if="row.isSubAccount" size="small" effect="plain">子账户</el-tag>
                <el-tag v-if="row.isDelegate" size="small" effect="plain" type="info">代登录</el-tag>
              </div>
              <div class="text-xs text-gray-400 font-mono mt-0.5">{{ row._id }}</div>
            </template>
          </el-table-column>

          <el-table-column label="状态" width="110">
            <template #default="{ row }">
              <el-tag :type="statusType(row.status)" effect="plain" size="small">{{ row.statusLabel }}</el-tag>
            </template>
          </el-table-column>

          <el-table-column label="两步验证" width="140">
            <template #default="{ row }">
              <div v-if="row.mfaEnabled" class="text-xs flex flex-wrap gap-1">
                <el-tag v-if="row.totpEnabled" size="small" type="success" effect="plain">动态码</el-tag>
                <el-tag v-if="row.passkeyCount > 0" size="small" type="success" effect="plain">
                  钥匙 {{ row.passkeyCount }}
                </el-tag>
              </div>
              <span v-else class="text-xs text-gray-400">未开启</span>
            </template>
          </el-table-column>

          <el-table-column label="原因 / 到期" min-width="180">
            <template #default="{ row }">
              <div v-if="row.status !== 'active'" class="text-xs">
                <div class="text-gray-600 dark:text-gray-300">{{ row.statusReason || "（未填写）" }}</div>
                <div class="text-gray-400 mt-0.5">
                  {{ row.statusExpiresAt ? "到期：" + fmt(row.statusExpiresAt) : "永久" }}
                </div>
              </div>
              <span v-else class="text-xs text-gray-400">—</span>
            </template>
          </el-table-column>

          <el-table-column label="最近登录" width="150">
            <template #default="{ row }">
              <span class="text-xs text-gray-500">{{ row.lastLoginAt ? fmt(row.lastLoginAt) : "从未" }}</span>
            </template>
          </el-table-column>

          <el-table-column label="操作" width="250" align="right">
            <template #default="{ row }">
              <el-button size="small" text type="primary" @click="openDetail(row)">详情</el-button>
              <el-button v-if="row.status !== 'frozen'" size="small" text type="warning" @click="openStatus(row, 'frozen')">
                冻结
              </el-button>
              <el-button v-if="row.status !== 'banned'" size="small" text type="danger" @click="openStatus(row, 'banned')">
                封禁
              </el-button>
              <el-button v-if="row.status !== 'active'" size="small" text type="success" @click="openStatus(row, 'active')">
                恢复
              </el-button>
            </template>
          </el-table-column>
        </el-table>

        <div class="flex justify-end mt-4">
          <el-pagination
            v-model:current-page="page"
            v-model:page-size="limit"
            :page-sizes="[10, 20, 50, 100]"
            :total="total"
            background
            layout="total, sizes, prev, pager, next, jumper"
            @current-change="load"
            @size-change="onSizeChange"
          />
        </div>
      </el-card>
    </template>

    <!-- 改状态 -->
    <el-dialog v-model="dialog" :title="dialogTitle" width="440px" append-to-body>
      <div class="text-sm mb-3">
        目标账号：<span class="font-medium">{{ target?.userName }}</span>
      </div>
      <template v-if="pendingStatus !== 'active'">
        <div class="text-xs text-gray-500 mb-2">
          {{ pendingStatus === "frozen"
            ? "冻结后账号进入只读：能浏览、能导出，所有写操作会被拦下。"
            : "封禁后账号会被强制送到 /suspended，无法使用任何功能。" }}
        </div>
        <el-input
          v-model="reason"
          type="textarea"
          :rows="3"
          maxlength="200"
          show-word-limit
          placeholder="填写原因（会展示给用户，也是事后追责的依据）"
        />
        <div class="flex items-center gap-2 mt-3">
          <span class="text-xs text-gray-500">期限</span>
          <el-select v-model="expiresInHours" size="small" class="!w-32">
            <el-option :value="0" label="永久" />
            <el-option :value="24" label="24 小时" />
            <el-option :value="168" label="7 天" />
            <el-option :value="720" label="30 天" />
          </el-select>
        </div>
      </template>
      <div v-else class="text-sm text-gray-600 dark:text-gray-300">
        恢复正常后，该账号立即可以正常使用全部功能。
      </div>
      <template #footer>
        <el-button @click="dialog = false">取消</el-button>
        <el-button :type="pendingStatus === 'banned' ? 'danger' : 'primary'" :loading="saving" @click="submit">
          确定
        </el-button>
      </template>
    </el-dialog>

    <!-- 详情 -->
    <el-drawer v-model="drawer" title="账号详情" size="620px" append-to-body>
      <div v-loading="detailLoading" class="space-y-4">
        <template v-if="detail">
          <div class="flex items-center gap-2 flex-wrap">
            <span class="text-lg font-semibold">{{ detail.account.userName }}</span>
            <el-tag :type="statusType(detail.account.status)" effect="plain" size="small">
              {{ detail.account.statusLabel }}
            </el-tag>
            <el-tag v-if="detail.account.admin" size="small" type="danger" effect="plain">管理员</el-tag>
            <el-tag v-if="detail.account.isSubAccount" size="small" effect="plain">子账户</el-tag>
            <el-tag v-if="detail.account.isDelegate" size="small" effect="plain" type="info">代登录</el-tag>
          </div>
          <div class="text-xs text-gray-400 font-mono">{{ detail.account._id }}</div>

          <div v-if="detail.account.status !== 'active'" class="text-sm rounded-lg p-3 bg-amber-50 dark:bg-amber-950/30">
            <div>{{ detail.account.statusReason || "（未填写原因）" }}</div>
            <div class="text-xs text-gray-500 mt-1">
              {{ detail.account.statusExpiresAt ? "到期：" + fmt(detail.account.statusExpiresAt) : "永久" }}
            </div>
          </div>

          <div>
            <div class="text-xs text-gray-500 mb-2">影响面</div>
            <div class="grid grid-cols-3 gap-2">
              <div v-for="a in assetCards" :key="a.label" class="rounded-lg border border-neutral-200 dark:border-neutral-800 px-3 py-2">
                <div class="text-lg font-semibold tabular-nums">{{ a.value }}</div>
                <div class="text-xs text-gray-500">{{ a.label }}</div>
              </div>
            </div>
          </div>

          <div>
            <div class="text-xs text-gray-500 mb-2">两步验证</div>
            <div class="text-sm space-y-1">
              <div>动态码：{{ detail.account.totpEnabled ? "已开启" : "未开启" }}</div>
              <div>通行密钥：{{ detail.account.passkeyCount }} 把</div>
              <div class="text-xs text-gray-500">恢复码剩余：{{ detail.recoveryCodesLeft }} 枚</div>
            </div>
            <div v-if="detail.passkeys.length" class="mt-2 space-y-1">
              <div
                v-for="p in detail.passkeys"
                :key="p._id"
                class="text-xs flex items-center justify-between border-b border-neutral-100 dark:border-neutral-800 pb-1"
              >
                <span>{{ p.name }}</span>
                <span class="text-gray-400">最近使用 {{ p.lastUsedAt ? fmt(p.lastUsedAt) : "从未" }}</span>
              </div>
            </div>
            <div class="mt-3 flex gap-2 flex-wrap">
              <el-button size="small" type="warning" plain @click="resetMfa">重置两步验证</el-button>
              <el-button size="small" plain @click="forceLogout">强制下线</el-button>
            </div>
            <div class="text-xs text-gray-400 mt-1">
              重置会清掉动态码与全部通行密钥，并让所有会话立刻失效，用于手机丢失等场景。
            </div>
          </div>

          <div>
            <div class="text-xs text-gray-500 mb-2 flex items-center justify-between">
              <span>登录 / 操作记录</span>
              <el-select v-model="logEvent" size="small" clearable placeholder="全部事件" class="!w-40" @change="loadLogs(1)">
                <el-option v-for="e in EVENT_OPTIONS" :key="e.value" :value="e.value" :label="e.label" />
              </el-select>
            </div>
            <el-table :data="logs" size="small" empty-text="没有记录">
              <el-table-column label="时间" width="140">
                <template #default="{ row }">
                  <span class="text-xs">{{ fmt(row.at) }}</span>
                </template>
              </el-table-column>
              <el-table-column label="事件" width="100">
                <template #default="{ row }">
                  <span class="text-xs">{{ eventLabel(row.event) }}</span>
                </template>
              </el-table-column>
              <el-table-column label="结果" width="60">
                <template #default="{ row }">
                  <el-tag :type="row.success ? 'success' : 'danger'" size="small" effect="plain">
                    {{ row.success ? "成功" : "失败" }}
                  </el-tag>
                </template>
              </el-table-column>
              <el-table-column label="IP" width="120">
                <template #default="{ row }">
                  <span class="text-xs font-mono">{{ row.ip || "—" }}</span>
                  <el-tag v-if="row.newIp" size="small" type="warning" effect="plain" class="ml-1">新</el-tag>
                </template>
              </el-table-column>
              <el-table-column label="说明" min-width="140">
                <template #default="{ row }">
                  <span class="text-xs text-gray-500">{{ row.detail || "—" }}</span>
                </template>
              </el-table-column>
            </el-table>
            <div class="flex justify-end mt-2">
              <el-pagination
                v-model:current-page="logPage"
                :page-size="10"
                :total="logTotal"
                small
                background
                layout="prev, pager, next"
                @current-change="loadLogs"
              />
            </div>
          </div>
        </template>
      </div>
    </el-drawer>

    <ReauthDialog ref="reauthRef" />
  </div>
</template>

<script setup lang="ts">
import api from "@/util/api";

const { t } = useI18n();
definePageMeta({ protected: true, title: "pageTitle.adminAccounts" });

const userStore = useUserStore();
const isAdmin = computed(() => userStore.isAdmin);

const loading = ref(false);
const saving = ref(false);
const rows = ref<any[]>([]);
const counts = reactive({ total: 0, active: 0, frozen: 0, banned: 0 });
const q = ref("");
const statusFilter = ref("");
const page = ref(1);
const limit = ref(20);
const total = ref(0);

const dialog = ref(false);
const target = ref<any>(null);
const pendingStatus = ref<"active" | "frozen" | "banned">("frozen");
const reason = ref("");
const expiresInHours = ref(0);

const drawer = ref(false);
const detailLoading = ref(false);
const detail = ref<any>(null);
const logs = ref<any[]>([]);
const logPage = ref(1);
const logTotal = ref(0);
const logEvent = ref("");

const reauthRef = ref<any>(null);

/**
 * 敏感操作统一入口：后端返回 needReauth 就先弹复核，通过后原样重试一次。
 *
 * 注意不能在这里 try/catch 吞掉错误 —— 拦截器已经把「令牌过期」之类的
 * 提示弹过了，再弹一次会变成两条。
 */
async function withReauth<T>(reason: string, fn: () => Promise<T>): Promise<T> {
  try {
    return await fn();
  } catch (e: any) {
    if (!e?.needReauth) throw e;
    const ok = await reauthRef.value?.ask(reason, "需要重新验证");
    if (!ok) throw e;
    return await fn();
  }
}

const EVENT_OPTIONS = [
  { value: "login", label: "登录成功" },
  { value: "login_fail", label: "登录失败" },
  { value: "logout", label: "退出登录" },
  { value: "reauth", label: "敏感操作复核" },
  { value: "reauth_fail", label: "复核失败" },
  { value: "token_revoke", label: "令牌吊销" },
  { value: "sensitive", label: "敏感操作" },
  { value: "mfa_enable", label: "开启两步验证" },
  { value: "mfa_disable", label: "关闭两步验证" },
  { value: "mfa_fail", label: "动态码错误" },
];

const dialogTitle = computed(() => {
  if (pendingStatus.value === "active") return "恢复正常";
  return pendingStatus.value === "frozen" ? "冻结账号（只读）" : "封禁账号";
});

const assetCards = computed(() => {
  const a = detail.value?.assets || {};
  return [
    { label: "班级", value: a.classes ?? 0 },
    { label: "课表", value: a.classplans ?? 0 },
    { label: "时间表", value: a.timelayouts ?? 0 },
    { label: "科目", value: a.subjects ?? 0 },
    { label: "策略", value: a.policies ?? 0 },
    { label: "设备", value: a.devices ?? 0 },
  ];
});

function statusType(s: string) {
  return s === "banned" ? "danger" : s === "frozen" ? "warning" : "success";
}

function eventLabel(e: string) {
  return EVENT_OPTIONS.find((x) => x.value === e)?.label || e;
}

function fmt(v: any) {
  if (!v) return "—";
  const d = new Date(v);
  if (Number.isNaN(d.getTime())) return "—";
  return d.toLocaleString("zh-CN", { hour12: false });
}

async function load() {
  if (!isAdmin.value) return;
  loading.value = true;
  try {
    const res: any = await api.get("/v1/console/admin/accounts", {
      params: { q: q.value, status: statusFilter.value, page: page.value, limit: limit.value },
    });
    rows.value = res?.accounts || [];
    total.value = res?.total || 0;
    if (res?.page && res.page !== page.value) page.value = res.page;
    Object.assign(counts, res?.counts || { total: 0, active: 0, frozen: 0, banned: 0 });
  } catch {
    rows.value = [];
    total.value = 0;
  } finally {
    loading.value = false;
  }
}

function search() {
  page.value = 1;
  load();
}

function onSizeChange() {
  page.value = 1;
  load();
}

function filterByStatus(s: string) {
  statusFilter.value = s;
  search();
}

function openStatus(row: any, status: "active" | "frozen" | "banned") {
  target.value = row;
  pendingStatus.value = status;
  reason.value = row.statusReason || "";
  expiresInHours.value = 0;
  dialog.value = true;
}

async function submit() {
  if (!target.value) return;
  if (pendingStatus.value !== "active" && !reason.value.trim()) {
    ElMessage.warning("请填写原因");
    return;
  }
  saving.value = true;
  try {
    const res: any = await withReauth(
      "冻结或封禁会直接影响对方能否继续使用账号，请先验证是你本人。",
      () =>
        api.post(`/v1/console/admin/accounts/${target.value._id}/status`, {
          status: pendingStatus.value,
          reason: reason.value.trim(),
          expiresInHours: expiresInHours.value || undefined,
        })
    );
    ElMessage.success(res?.msg || "已更新");
    dialog.value = false;
    load();
  } catch {
    /* 拦截器已提示 */
  } finally {
    saving.value = false;
  }
}

async function openDetail(row: any) {
  drawer.value = true;
  detail.value = null;
  logs.value = [];
  logEvent.value = "";
  logPage.value = 1;
  detailLoading.value = true;
  try {
    const [d, l]: any[] = await Promise.all([
      api.get(`/v1/console/admin/accounts/${row._id}`),
      api.get(`/v1/console/admin/accounts/${row._id}/logs`, { params: { page: 1, limit: 10 } }),
    ]);
    detail.value = d;
    logs.value = l?.logs || [];
    logTotal.value = l?.total || 0;
    logPage.value = l?.page || 1;
  } catch {
    ElMessage.error("加载详情失败");
  } finally {
    detailLoading.value = false;
  }
}

async function loadLogs(p = 1) {
  if (!detail.value) return;
  const id = detail.value.account._id;
  const l: any = await api.get(`/v1/console/admin/accounts/${id}/logs`, {
    params: { page: p, limit: 10, event: logEvent.value },
  });
  logs.value = l?.logs || [];
  logTotal.value = l?.total || 0;
  logPage.value = l?.page || 1;
}

async function resetMfa() {
  const name = detail.value?.account?.userName;
  try {
    await ElMessageBox.confirm(
      `将会清掉「${name}」的动态码与全部通行密钥，并让它所有已登录的设备立刻下线。\n\n请确认你已经用其他方式核验了对方身份（否则任何人都能冒充别人让你重置）。`,
      "重置两步验证",
      { type: "warning", confirmButtonText: "确认重置", cancelButtonText: "取消" }
    );
  } catch {
    return;
  }
  try {
    const { value } = await ElMessageBox.prompt("填写原因（会写进审计日志）", "重置两步验证", {
      inputPlaceholder: "例如：用户反馈手机丢失，已通过班主任核实",
      inputValidator: (v: string) => (v && v.trim() ? true : "请填写原因"),
    });
    const res: any = await withReauth(
      "重置两步验证会把对方账号的安全等级降回去，请先验证是你本人。",
      () =>
        api.post(`/v1/console/admin/accounts/${detail.value.account._id}/reset-mfa`, {
          reason: value.trim(),
        })
    );
    ElMessage.success(res?.msg || "已重置");
    openDetail({ _id: detail.value.account._id });
    load();
  } catch {
    /* 取消或请求失败 */
  }
}

async function forceLogout() {
  try {
    await ElMessageBox.confirm("该账号的所有会话会立刻失效，需要重新登录。", "强制下线", { type: "warning" });
  } catch {
    return;
  }
  try {
    const res: any = await withReauth(
      "强制下线会打断对方正在进行的操作，请先验证是你本人。",
      () => api.post(`/v1/console/admin/accounts/${detail.value.account._id}/logout`, {})
    );
    ElMessage.success(res?.msg || "已强制下线");
  } catch {
    /* 拦截器已提示 */
  }
}

onMounted(load);
</script>

<style scoped>
.stat {
  width: 150px;
  border-radius: 14px;
  cursor: pointer;
  transition: transform 0.15s ease;
}
.stat:hover {
  transform: translateY(-2px);
}
.stat :deep(.el-card__body) {
  padding: 14px 18px;
}
.stat-num {
  font-size: 24px;
  font-weight: 600;
  font-variant-numeric: tabular-nums;
  line-height: 1.2;
}
.stat-label {
  font-size: 12px;
  opacity: 0.6;
  margin-top: 2px;
}
</style>
