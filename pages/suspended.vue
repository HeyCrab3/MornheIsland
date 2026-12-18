<template>
  <!-- （2026-12-18 22:05）根节点改用 <main>，避免从 default 布局重定向过来水合时与根 <div> 碰撞丢样式 -->
  <main class="sp-page">
    <div class="sp-brand">
      <img src="https://coss.crabapi.cn/crabmtr/mmexport1782563887148.gif" alt="MornheIsland" class="sp-logo" />
      <span class="sp-brand-name">MornheIsland</span>
    </div>

    <div class="sp-card">
      <!-- 状态不明时不画任何结论，先给个骨架，避免「你被封了」闪一下又变 -->
      <template v-if="!loaded">
        <el-skeleton :rows="4" animated />
      </template>

      <template v-else>
        <div class="sp-head">
          <div class="sp-icon" :class="`is-${status}`">
            <el-icon :size="26">
              <CircleCheck v-if="status === 'active'" />
              <Lock v-else-if="status === 'frozen'" />
              <RemoveFilled v-else />
            </el-icon>
          </div>
          <div class="sp-head-text">
            <h1 class="sp-title">{{ title }}</h1>
            <p class="sp-sub">{{ subtitle }}</p>
          </div>
        </div>

        <dl class="sp-meta">
          <div class="sp-row">
            <dt>{{ $t("suspended.extra.metaAccount") }}</dt>
            <dd class="font-mono">{{ info.userName || info.userId || "-" }}</dd>
          </div>
          <div class="sp-row">
            <dt>{{ $t("suspended.extra.metaStatus") }}</dt>
            <dd>
              <el-tag :type="status === 'active' ? 'success' : status === 'frozen' ? 'warning' : 'danger'" effect="light">
                {{ info.statusLabel || status }}
              </el-tag>
            </dd>
          </div>
          <div class="sp-row">
            <dt>{{ $t("suspended.extra.metaReason") }}</dt>
            <dd class="sp-strong">{{ info.reason || $t("suspended.extra.reasonEmpty") }}</dd>
          </div>
          <div class="sp-row" v-if="info.at">
            <dt>{{ $t("suspended.extra.metaAt") }}</dt>
            <dd>{{ fmt(info.at) }}</dd>
          </div>
          <div class="sp-row" v-if="status !== 'active'">
            <dt>{{ $t("suspended.extra.metaExpires") }}</dt>
            <dd>{{ expiresText }}</dd>
          </div>
        </dl>

        <!-- 正常状态：只说明「你怎么到这儿来的」，并给一条回去的路 -->
        <div v-if="status === 'active'" class="sp-block">
          <p class="sp-note">{{ $t("suspended.normalBody") }}</p>
          <div class="sp-actions">
            <el-button type="primary" @click="goHome">{{ $t("suspended.extra.backHome") }}</el-button>
            <el-button @click="logout">{{ $t("suspended.extra.logout") }}</el-button>
          </div>
        </div>

        <!-- 被封 / 冻结：申诉区 -->
        <div v-else class="sp-block">
          <div v-if="info.isSubAccount" class="sp-hint">
            {{ $t("suspended.extra.subAccountHint") }}
          </div>

          <!-- 已有一条待处理 -->
          <div v-if="pending" class="sp-pending">
            <div class="sp-pending-head">
              <el-icon><Clock /></el-icon>
              <strong>{{ $t("suspended.extra.appealPending") }}</strong>
              <span class="sp-time">{{ fmt(pending.createdAt) }}</span>
            </div>
            <p class="sp-quote">{{ pending.message }}</p>
            <p class="sp-note">{{ $t("suspended.extra.appealPendingHint") }}</p>
          </div>

          <!-- 上一次的结论 -->
          <div v-else-if="lastAppeal" class="sp-result" :class="lastAppeal.state">
            <div class="sp-result-head">
              <el-tag :type="lastAppeal.state === 'approved' ? 'success' : 'info'" effect="light" size="small">
                {{ lastAppeal.state === "approved" ? $t("suspended.extra.appealApproved") : $t("suspended.extra.appealRejected") }}
              </el-tag>
              <span class="sp-time">{{ fmt(lastAppeal.handledAt) }}</span>
            </div>
            <p v-if="lastAppeal.reply" class="sp-quote">{{ lastAppeal.reply }}</p>
            <p v-else class="sp-note">{{ $t("suspended.extra.appealNoReply") }}</p>
          </div>

          <!-- 申诉表单：驳回之后仍可再提，所以不做「只此一次」的限制 -->
          <div class="sp-form">
            <label class="sp-label">{{ $t("suspended.extra.appealTitle") }}</label>
            <p class="sp-note">{{ $t("suspended.extra.appealHint") }}</p>
            <el-input
              v-model="message"
              type="textarea"
              :rows="5"
              maxlength="2000"
              show-word-limit
              :placeholder="$t('suspended.extra.appealPlaceholder')"
            />
            <label class="sp-label mt-3">{{ $t("suspended.extra.appealContact") }}</label>
            <el-input v-model="contact" maxlength="120" :placeholder="$t('suspended.extra.appealContactHint')" />
            <div class="sp-actions">
              <el-button type="primary" :loading="submitting" :disabled="message.trim().length < 10" @click="submitAppeal">
                {{ $t("suspended.extra.appealSubmit") }}
              </el-button>
              <el-button @click="reload">{{ $t("suspended.extra.recheck") }}</el-button>
              <el-button @click="logout">{{ $t("suspended.extra.logout") }}</el-button>
            </div>
          </div>
        </div>

        <div class="sp-foot">
          <span class="font-mono text-xs">{{ info.userId }}</span>
          <el-button link size="small" @click="copyId">{{ $t("suspended.extra.copyId") }}</el-button>
        </div>
      </template>
    </div>
  </main>
</template>

<script setup lang="ts">
/**
 * 账号受限说明页（2026-12-05 重做）。
 *
 * 老版本只能问一句 `/v1/user/auth`：封禁时那条路径也被拦，于是不管什么情况都
 * `location.href = '/login'` —— 被封的人被弹去登录页，登进去又被弹回来。
 *
 * 现在改成「问状态 → 说明 → 申诉」这条链，全部走 `/v1/user/status`：
 * 后端 `util/account_status.ts` 的 BANNED_ALLOW 放行了这条路径，所以封禁账号
 * 也能读到自己的处境。仍然用裸 axios 而不是 `~/util/api`：后者的拦截器会把
 * 95000001 再跳一次 /suspended，虽然带了路径守卫，但没必要绕这一圈。
 */
import axios from "axios";
import { CircleCheck, Clock, Lock, RemoveFilled } from "@element-plus/icons-vue";

definePageMeta({ layout: false, protected: true, title: "pageTitle.suspended" });

const { t } = useI18n();

interface AppealItem {
  _id: string;
  state: "pending" | "approved" | "rejected";
  message: string;
  contact?: string;
  reply?: string;
  createdAt?: string | null;
  handledAt?: string | null;
}

const loaded = ref(false);
const submitting = ref(false);
const message = ref("");
const contact = ref("");
const info = reactive<any>({
  userId: "",
  userName: "",
  isSubAccount: false,
  status: "active",
  statusLabel: "",
  reason: "",
  at: null,
  expiresAt: null,
  pendingAppeal: null,
  lastAppeal: null,
});
const pending = computed<AppealItem | null>(() => info.pendingAppeal || null);
const lastAppeal = computed<AppealItem | null>(() => info.lastAppeal || null);
const status = computed(() => String(info.status || "active"));

const title = computed(() =>
  status.value === "active"
    ? t("suspended.extra.activeTitle")
    : status.value === "frozen"
      ? t("suspended.extra.frozenTitle")
      : t("suspended.title"),
);

const subtitle = computed(() =>
  status.value === "active"
    ? t("suspended.extra.activeSubtitle")
    : status.value === "frozen"
      ? t("suspended.extra.frozenSubtitle")
      : t("suspended.extra.bannedSubtitle"),
);

function fmt(v: any): string {
  if (!v) return "-";
  const d = new Date(v);
  if (Number.isNaN(d.getTime())) return "-";
  return d.toLocaleString("zh-CN", { hour12: false });
}

/**
 * 到期时间：既给绝对时间也给剩余量。临时封禁（比如 7 天）用户最想知道的是
 * 「还有多久」，光给一个日期还要自己算。
 */
const expiresText = computed(() => {
  if (!info.expiresAt) return t("suspended.extra.expiresNever");
  const end = new Date(info.expiresAt).getTime();
  const left = end - Date.now();
  if (Number.isNaN(end)) return t("suspended.extra.expiresNever");
  if (left <= 0) return t("suspended.extra.expiresPast");
  const hours = Math.ceil(left / 3600000);
  const rel =
    hours <= 48
      ? t("suspended.extra.expiresInHours", { n: hours })
      : t("suspended.extra.expiresInDays", { n: Math.ceil(hours / 24) });
  return `${fmt(info.expiresAt)}（${rel}）`;
});

function authHeader() {
  const token = import.meta.client ? localStorage.getItem("token") : null;
  return token ? { Authorization: `Bearer ${token}` } : {};
}

async function reload() {
  try {
    const res = await axios.get("/api/v1/user/status", { headers: authHeader() });
    const body = res.data || {};
    if (body.code === 0 && body.data) {
      Object.assign(info, body.data);
    } else if (body.code === 401) {
      // 令牌真的没了（或被吊销）——这时留在本页没有任何意义
      navigateTo("/login");
      return;
    } else {
      ElMessage.error(body.msg || t("suspended.extra.loadFailed"));
    }
  } catch (e: any) {
    ElMessage.error(e?.response?.data?.msg || t("suspended.extra.loadFailed"));
  } finally {
    loaded.value = true;
  }
}

async function submitAppeal() {
  const text = message.value.trim();
  if (text.length < 10) {
    ElMessage.warning(t("suspended.extra.appealTooShort"));
    return;
  }
  submitting.value = true;
  try {
    const res = await axios.post(
      "/api/v1/user/appeal",
      { message: text, contact: contact.value.trim() },
      { headers: authHeader() },
    );
    const body = res.data || {};
    if (body.code === 0) {
      ElMessage.success(body.msg || t("suspended.extra.appealSent"));
      message.value = "";
      contact.value = "";
      await reload();
    } else {
      ElMessage.warning(body.msg || t("suspended.extra.submitFailed"));
    }
  } catch (e: any) {
    ElMessage.error(e?.response?.data?.msg || t("suspended.extra.submitFailed"));
  } finally {
    submitting.value = false;
  }
}

async function copyId() {
  try {
    await navigator.clipboard.writeText(String(info.userId || ""));
    ElMessage.success(t("suspended.extra.copied"));
  } catch {
    ElMessage.warning(t("suspended.extra.copyFailed"));
  }
}

function goHome() {
  navigateTo("/");
}

function logout() {
  ElMessageBox.confirm(t("suspended.extra.logoutConfirm"), t("suspended.extra.logout"), {
    confirmButtonText: t("suspended.extra.logout"),
    cancelButtonText: t("common.cancel"),
    type: "warning",
  })
    .then(() => {
      localStorage.removeItem("token");
      window.location.href = "/login";
    })
    .catch(() => null);
}

onMounted(reload);
</script>

<style scoped>
.sp-page {
  min-height: 100vh;
  display: flex;
  flex-direction: column;
  align-items: center;
  padding: 32px 20px 56px;
  background: var(--el-bg-color-page, #f6f7f9);
  gap: 22px;
}
.sp-brand {
  display: flex;
  align-items: center;
  gap: 10px;
}
.sp-logo {
  width: 34px;
  height: 34px;
  border-radius: 10px;
}
.sp-brand-name {
  font-size: 17px;
  font-weight: 600;
  letter-spacing: 0.2px;
}
.sp-card {
  width: 100%;
  max-width: 620px;
  background: var(--el-bg-color, #fff);
  border-radius: 18px;
  padding: 26px 26px 18px;
  box-shadow: 0 10px 30px rgb(15 23 42 / 0.06);
  border: 1px solid var(--el-border-color-lighter);
}
.sp-head {
  display: flex;
  gap: 14px;
  align-items: flex-start;
}
.sp-icon {
  width: 46px;
  height: 46px;
  flex: none;
  border-radius: 14px;
  display: grid;
  place-items: center;
  background: rgb(239 68 68 / 0.12);
  color: #dc2626;
}
.sp-icon.is-frozen {
  background: rgb(245 158 11 / 0.14);
  color: #d97706;
}
.sp-icon.is-active {
  background: rgb(16 185 129 / 0.14);
  color: #059669;
}
.sp-title {
  font-size: 20px;
  font-weight: 600;
  margin: 2px 0 4px;
}
.sp-sub {
  font-size: 13px;
  color: var(--el-text-color-secondary, #6b7280);
  line-height: 1.6;
}
.sp-meta {
  margin: 18px 0 0;
  border-top: 1px solid var(--el-border-color-lighter);
}
.sp-row {
  display: flex;
  gap: 16px;
  padding: 10px 0;
  border-bottom: 1px solid var(--el-border-color-lighter);
  font-size: 13px;
}
.sp-row dt {
  width: 92px;
  flex: none;
  color: var(--el-text-color-secondary, #6b7280);
}
.sp-row dd {
  margin: 0;
  color: var(--el-text-color-primary, #111827);
  word-break: break-word;
}
.sp-strong {
  font-weight: 600;
}
.sp-block {
  margin-top: 18px;
}
.sp-hint {
  font-size: 12.5px;
  color: #92400e;
  background: rgb(245 158 11 / 0.1);
  border-radius: 10px;
  padding: 10px 12px;
  margin-bottom: 14px;
  line-height: 1.6;
}
.sp-note {
  font-size: 12.5px;
  color: var(--el-text-color-secondary, #6b7280);
  line-height: 1.7;
  margin: 6px 0;
}
.sp-pending,
.sp-result {
  border-radius: 12px;
  padding: 14px;
  background: rgb(59 130 246 / 0.07);
  margin-bottom: 16px;
}
.sp-result.approved {
  background: rgb(16 185 129 / 0.08);
}
.sp-result.rejected {
  background: rgb(107 114 128 / 0.1);
}
.sp-pending-head,
.sp-result-head {
  display: flex;
  align-items: center;
  gap: 8px;
  font-size: 13px;
  color: var(--el-text-color-regular, #374151);
}
.sp-time {
  margin-left: auto;
  font-size: 12px;
  color: var(--el-text-color-placeholder, #9ca3af);
}
.sp-quote {
  margin: 10px 0 0;
  font-size: 13px;
  line-height: 1.7;
  color: var(--el-text-color-primary, #1f2937);
  white-space: pre-wrap;
  border-left: 3px solid var(--el-border-color);
  padding-left: 10px;
}
.sp-label {
  display: block;
  font-size: 13px;
  font-weight: 500;
  margin-bottom: 4px;
}
.sp-actions {
  display: flex;
  gap: 10px;
  flex-wrap: wrap;
  margin-top: 16px;
}
.sp-foot {
  margin-top: 18px;
  padding-top: 12px;
  border-top: 1px solid var(--el-border-color-lighter);
  display: flex;
  align-items: center;
  gap: 8px;
  color: var(--el-text-color-placeholder, #9ca3af);
}
.dark .sp-hint {
  color: #fbbf24;
  background: rgb(245 158 11 / 0.16);
}
.dark .sp-icon {
  background: rgb(239 68 68 / 0.2);
}
.dark .sp-icon.is-frozen {
  background: rgb(245 158 11 / 0.2);
}
.dark .sp-icon.is-active {
  background: rgb(16 185 129 / 0.2);
}
.dark .sp-pending,
.dark .sp-result {
  background: rgb(59 130 246 / 0.14);
}
.dark .sp-card {
  box-shadow: 0 10px 30px rgb(0 0 0 / 0.35);
}
.mt-3 {
  margin-top: 12px;
}
</style>
