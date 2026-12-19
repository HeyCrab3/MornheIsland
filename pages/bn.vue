<!-- （2026-12-19 20:40）看板扫码通知发送页：手机扫看板上的二维码打开 /bn?k=<通道 key>。
     公开页面（不再要求老师登录莫宁岛）。发送认证二选一：
       · 管理二级密码 —— 电教委员在看板「定制看板 → 绑定与通知」设置，老师输入即可发送；
       · 当前集控绑定的莫宁岛账号 —— 浏览器里已登录该班主人 / 被委托账号时免密码直发。
     支持紧急 / 置顶，显示时长默认 10 秒（3–120 秒）；醒目提示「二维码请勿外传」。 -->
<template>
  <div class="bn-page">
    <div class="bn-wrap">
      <div class="bn-brand">
        <img src="/boards-logo.png" alt="" class="bn-logo" />
        <div class="bn-brand-text">
          <div class="bn-brand-name">莫宁岛看板</div>
          <div class="bn-brand-sub">MornheIsland Board</div>
        </div>
        <el-button class="bn-back" text @click="goConsole">{{ $t('pages.bn.back') }}</el-button>
      </div>

      <div v-if="loading" class="bn-card bn-loading">
        <el-icon class="is-loading" :size="22"><Loading /></el-icon>
        <span>{{ $t('pages.bn.loading') }}</span>
      </div>

      <div v-else-if="fatal" class="bn-card bn-errcard">
        <el-result icon="warning" :title="$t('pages.bn.invalidTitle')" :sub-title="fatal">
          <template #extra>
            <el-button type="primary" @click="load">{{ $t('pages.bn.reload') }}</el-button>
            <el-button @click="goConsole">{{ $t('pages.bn.back') }}</el-button>
          </template>
        </el-result>
      </div>

      <template v-else-if="info">
        <div class="bn-card">
          <div class="bn-board-head">
            <div class="bn-board-title">
              <span class="bn-board-name">{{ info.name || $t('pages.bn.boardDefault') }}</span>
              <span class="bn-online" :class="{ off: !info.online }">
                <i class="bn-dot" />{{ info.online ? $t('pages.bn.online') : $t('pages.bn.offline') }}
              </span>
            </div>
            <div class="bn-board-class">
              <template v-if="info.bound || info.className || info.classCode">
                {{ info.className || $t('pages.bn.unbound') }}<template v-if="info.classCode"> · {{ info.classCode }}</template>
              </template>
              <template v-else>{{ $t('pages.bn.standalone') }}</template>
            </div>
          </div>
          <el-alert v-if="!info.online" type="info" :closable="false" show-icon :title="$t('pages.bn.offlineHint')" class="!mb-1" />
        </div>

        <div v-if="sent" class="bn-card bn-sent">
          <el-result icon="success" :title="$t('pages.bn.sentTitle')" :sub-title="$t('pages.bn.sentBody')">
            <template #extra>
              <el-button type="primary" @click="again">{{ $t('pages.bn.sendMore') }}</el-button>
              <el-button @click="goConsole">{{ $t('pages.bn.back') }}</el-button>
            </template>
          </el-result>
        </div>

        <!-- （2026-12-19 20:40）未通过认证：先输管理二级密码，或提示让电教委员设置 -->
        <div v-else-if="!canSend" class="bn-card bn-gate">
          <template v-if="!info.hasPin">
            <div class="bn-gate-title">{{ $t('pages.bn.noPinTitle') }}</div>
            <div class="bn-gate-hint">{{ $t('pages.bn.noPinHint') }}</div>
            <el-button type="primary" size="large" class="bn-send" @click="goLogin">{{ $t('pages.bn.loginWithAccount') }}</el-button>
          </template>
          <template v-else>
            <div class="bn-gate-title">{{ $t('pages.bn.gateTitle') }}</div>
            <div class="bn-gate-hint">{{ $t('pages.bn.gateHint') }}</div>
            <el-input
              v-model="pinInput"
              size="large"
              class="bn-pin-input"
              :maxlength="12"
              show-password
              autocomplete="off"
              :placeholder="$t('pages.bn.gatePh')"
              @keydown.enter.prevent="verifyPin"
            />
            <div v-if="gateErr" class="bn-gate-err">{{ gateErr }}</div>
            <el-button type="primary" size="large" class="bn-send" :loading="verifying" :disabled="!pinInput.trim()" @click="verifyPin">
              {{ verifying ? $t('pages.bn.gateVerifying') : $t('pages.bn.gateBtn') }}
            </el-button>
            <div class="bn-gate-alt">
              <span>{{ $t('pages.bn.orAccount') }}</span>
              <el-button link type="primary" @click="goLogin">{{ $t('pages.bn.loginWithAccount') }}</el-button>
            </div>
          </template>
          <div v-if="info.account && !info.account.authorized" class="bn-account-note">
            {{ $t('pages.bn.accountNotAuthorized', { name: info.account.userName }) }}
          </div>
          <div v-if="!info.hasPin && info.account && !info.account.authorized" class="bn-account-note">
            {{ $t('pages.bn.accountNotAuthorized', { name: info.account.userName }) }}
          </div>
        </div>

        <div v-else class="bn-card">
          <div class="bn-verified">
            {{ accountAuthorized ? $t('pages.bn.accountOk', { name: info.account?.userName || '' }) : $t('pages.bn.pinUnlocked') }}
          </div>
          <el-form label-position="top" @submit.prevent="send">
            <el-form-item :label="$t('pages.bn.fTitle')" required>
              <el-input
                v-model="title"
                :maxlength="60"
                show-word-limit
                size="large"
                :placeholder="$t('pages.bn.fTitlePh')"
                @keydown.enter.prevent="send"
              />
            </el-form-item>
            <el-form-item :label="$t('pages.bn.fBody')">
              <el-input
                v-model="body"
                type="textarea"
                :rows="5"
                :maxlength="600"
                show-word-limit
                :placeholder="$t('pages.bn.fBodyPh')"
              />
            </el-form-item>

            <div class="bn-opts">
              <div class="bn-opt">
                <div>
                  <div class="bn-opt-t">{{ $t('pages.bn.fUrgent') }}</div>
                  <div class="bn-opt-s">{{ $t('pages.bn.fUrgentHint') }}</div>
                </div>
                <el-switch v-model="urgent" />
              </div>
              <div class="bn-opt">
                <div>
                  <div class="bn-opt-t">{{ $t('pages.bn.fPinned') }}</div>
                  <div class="bn-opt-s">{{ $t('pages.bn.fPinnedHint') }}</div>
                </div>
                <el-switch v-model="pinned" />
              </div>
              <div class="bn-opt bn-opt--dur">
                <div>
                  <div class="bn-opt-t">{{ $t('pages.bn.fDuration') }}</div>
                  <div class="bn-opt-s">{{ $t('pages.bn.fDurationHint') }}</div>
                </div>
                <div class="bn-dur">
                  <el-input-number v-model="duration" :min="3" :max="120" :step="1" :disabled="pinned" controls-position="right" />
                  <span class="bn-dur-unit">{{ $t('pages.bn.fDurationUnit') }}</span>
                </div>
              </div>
            </div>

            <el-button type="primary" size="large" class="bn-send" :loading="sending" :disabled="!title.trim()" @click="send">
              {{ sending ? $t('pages.bn.sending') : $t('pages.bn.send') }}
            </el-button>
          </el-form>
        </div>

        <div class="bn-warn">
          <el-icon><WarningFilled /></el-icon>
          <span>{{ $t('pages.bn.warn') }}</span>
        </div>
      </template>
    </div>
  </div>
</template>

<script setup lang="ts">
import { Loading, WarningFilled } from "@element-plus/icons-vue";

// （2026-12-19 20:40）不再 protected：老师扫码打开就能看到页面（输管理二级密码即可发送）；
// 若浏览器里正好登录着绑定这个班级的莫宁岛账号，则自动免密码。
definePageMeta({ layout: false, title: "pageTitle.bn" });

const { t } = useI18n();
const route = useRoute();

const key = computed(() => String(route.query.k || "").trim());
const loading = ref(true);
const fatal = ref("");
const info = ref<any>(null);
const sending = ref(false);
const sent = ref(false);

// 认证状态：管理二级密码（pin，页面内存里）或绑定账号（info.account.authorized）
const pin = ref("");
const pinInput = ref("");
const unlocked = ref(false);
const verifying = ref(false);
const gateErr = ref("");

const title = ref("");
const body = ref("");
const urgent = ref(false);
const pinned = ref(false);
const duration = ref(10);

const accountAuthorized = computed(() => !!(info.value && info.value.account && info.value.account.authorized));
const canSend = computed(() => accountAuthorized.value || unlocked.value);

function authedHeaders(): Record<string, string> {
  const h: Record<string, string> = {};
  try {
    const tk = localStorage.getItem("token") || "";
    if (tk) h.Authorization = `Bearer ${tk}`;
  } catch {
    /* 隐私模式等：忽略 */
  }
  return h;
}

function errBody(e: any): any {
  return (e && (e.data || e.response?._data)) || {};
}

async function load(): Promise<void> {
  loading.value = true;
  fatal.value = "";
  info.value = null;
  if (!/^[A-Za-z0-9_-]{16,64}$/.test(key.value)) {
    fatal.value = t("pages.bn.invalidHint");
    loading.value = false;
    return;
  }
  try {
    const res: any = await $fetch("/api/v1/public/board-notify/info", {
      headers: authedHeaders(),
      query: { key: key.value },
    });
    if (res && res.code === 0 && res.data) {
      info.value = res.data;
    } else {
      fatal.value = (res && res.msg) || t("pages.bn.invalidHint");
    }
  } catch (e: any) {
    const d = errBody(e);
    if (e?.statusCode === 404 || e?.status === 404 || d.error === "channel_not_found") {
      fatal.value = d.msg || t("pages.bn.invalidHint");
    } else {
      fatal.value = d.msg || t("pages.bn.errNet");
    }
  } finally {
    loading.value = false;
  }
}

async function refreshInfo(): Promise<void> {
  try {
    const res: any = await $fetch("/api/v1/public/board-notify/info", {
      headers: authedHeaders(),
      query: { key: key.value },
    });
    if (res && res.code === 0 && res.data) info.value = res.data;
  } catch {
    /* ignore */
  }
}

/** 校验管理二级密码：通过后解锁发送表单 */
async function verifyPin(): Promise<void> {
  if (verifying.value) return;
  gateErr.value = "";
  const p = pinInput.value.trim();
  if (!p) {
    gateErr.value = t("pages.bn.gateErrEmpty");
    return;
  }
  verifying.value = true;
  try {
    await $fetch("/api/v1/public/board-notify/verify", {
      method: "POST",
      body: { key: key.value, pin: p },
    });
    pin.value = p;
    unlocked.value = true;
    pinInput.value = "";
  } catch (e: any) {
    const d = errBody(e);
    if (d.error === "pin_locked") {
      gateErr.value = t("pages.bn.gateLocked");
    } else if (d.error === "pin_incorrect") {
      gateErr.value = t("pages.bn.gateErrWrong");
    } else if (d.error === "pin_not_set") {
      // 密码刚被看板端清除了：刷新信息，切到「未设置管理二级密码」提示
      await refreshInfo();
    } else if (d.error === "pin_required") {
      gateErr.value = t("pages.bn.gateErrEmpty");
    } else {
      gateErr.value = d.msg || t("pages.bn.errNet");
    }
  } finally {
    verifying.value = false;
  }
}

async function send(): Promise<void> {
  if (sending.value) return;
  if (!title.value.trim()) {
    ElMessage.warning(t("pages.bn.errTitle"));
    return;
  }
  sending.value = true;
  try {
    const payload: Record<string, unknown> = {
      key: key.value,
      title: title.value.trim(),
      body: body.value.trim(),
      urgent: urgent.value,
      pinned: pinned.value,
      duration: pinned.value ? 10 : duration.value,
    };
    // 已用绑定账号免密码时不用带 pin；否则带上已通过校验的管理二级密码
    if (!accountAuthorized.value) payload.pin = pin.value;
    const res: any = await $fetch("/api/v1/public/board-notify/send", {
      method: "POST",
      headers: authedHeaders(),
      body: payload,
    });
    if (res && res.code === 0) {
      sent.value = true;
      // 看板可能刚刚不在线，稍后刷新一次在线状态
      setTimeout(() => void refreshInfo(), 2500);
    } else {
      ElMessage.error(t("pages.bn.errSend", { msg: (res && res.msg) || "" }));
    }
  } catch (e: any) {
    const d = errBody(e);
    if (d.error === "pin_incorrect" || d.error === "pin_not_set" || d.error === "pin_required") {
      // 密码在发送前被改了 / 被清了：退回到密码输入
      unlocked.value = false;
      pin.value = "";
      gateErr.value = d.error === "pin_incorrect" ? t("pages.bn.gateErrWrong") : d.msg || "";
      if (d.error === "pin_not_set") await refreshInfo();
    } else if (d.error === "pin_locked") {
      unlocked.value = false;
      pin.value = "";
      gateErr.value = t("pages.bn.gateLocked");
    } else if (d.error === "auth_required") {
      // 登录状态失效 / 账号无权限：刷新信息回到密码输入
      await refreshInfo();
      ElMessage.error(d.msg || t("pages.bn.loginRequired"));
    } else if (e?.status === 429 || e?.statusCode === 429 || d.error === "too_many_requests") {
      ElMessage.error(d.msg || t("pages.bn.errRate"));
    } else {
      ElMessage.error(t("pages.bn.errSend", { msg: d.msg || t("pages.bn.errNet") }));
    }
  } finally {
    sending.value = false;
  }
}

function again(): void {
  sent.value = false;
  title.value = "";
  body.value = "";
  urgent.value = false;
  pinned.value = false;
  duration.value = 10;
}

function goLogin(): void {
  // 登录后回到本页（登录页会把 redirect 回填）
  navigateTo(`/login?redirect=${encodeURIComponent(route.fullPath)}`);
}

function goConsole(): void {
  navigateTo("/boards");
}

onMounted(() => {
  void load();
});
</script>

<style scoped>
.bn-page {
  min-height: 100vh;
  padding: 28px 16px 48px;
  background:
    radial-gradient(1200px 600px at 20% -10%, rgba(232, 89, 12, 0.1), transparent 60%),
    radial-gradient(1000px 700px at 110% 20%, rgba(43, 163, 107, 0.1), transparent 60%),
    #f7f5f0;
  box-sizing: border-box;
}
.bn-wrap {
  max-width: 560px;
  margin: 0 auto;
  display: flex;
  flex-direction: column;
  gap: 14px;
}
.bn-brand {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 2px 4px;
}
.bn-logo {
  width: 40px;
  height: 40px;
  border-radius: 10px;
  box-shadow: 0 4px 14px rgba(0, 0, 0, 0.12);
}
.bn-brand-text {
  line-height: 1.25;
  flex: 1;
}
.bn-brand-name {
  font-size: 16px;
  font-weight: 700;
  color: #1b1a17;
}
.bn-brand-sub {
  font-size: 11px;
  letter-spacing: 0.16em;
  color: #8c8577;
}
.bn-back {
  flex: none;
}
.bn-card {
  background: rgba(255, 255, 255, 0.86);
  border: 1px solid rgba(27, 26, 23, 0.08);
  border-radius: 18px;
  box-shadow: 0 10px 30px rgba(27, 26, 23, 0.06);
  padding: 18px 18px 20px;
  backdrop-filter: blur(10px);
}
.bn-loading {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 10px;
  color: #6f6a5f;
  min-height: 120px;
}
.bn-errcard {
  padding: 8px 8px 14px;
}
.bn-board-head {
  display: flex;
  flex-direction: column;
  gap: 6px;
}
.bn-board-title {
  display: flex;
  align-items: center;
  gap: 10px;
  flex-wrap: wrap;
}
.bn-board-name {
  font-size: 18px;
  font-weight: 700;
  color: #1b1a17;
}
.bn-online {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  font-size: 12px;
  font-weight: 600;
  color: #1f8a56;
  background: rgba(43, 163, 107, 0.12);
  padding: 2px 9px;
  border-radius: 999px;
}
.bn-online.off {
  color: #8a6a2a;
  background: rgba(224, 162, 46, 0.16);
}
.bn-dot {
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: currentColor;
  display: inline-block;
}
.bn-board-class {
  font-size: 13px;
  color: #6f6a5f;
}
/* （2026-12-19 20:40）管理二级密码闸门 */
.bn-gate-title {
  font-size: 19px;
  font-weight: 700;
  color: #1b1a17;
  margin-bottom: 6px;
}
.bn-gate-hint {
  font-size: 13.5px;
  line-height: 1.65;
  color: #6f6a5f;
  margin-bottom: 14px;
}
.bn-pin-input {
  margin-bottom: 10px;
}
.bn-pin-input :deep(.el-input__inner) {
  letter-spacing: 0.14em;
}
.bn-gate-err {
  font-size: 13px;
  color: #c0392b;
  margin: 2px 0 10px;
  line-height: 1.5;
}
.bn-gate-alt {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 2px;
  margin-top: 12px;
  font-size: 12.5px;
  color: #8c8577;
}
.bn-account-note {
  margin-top: 12px;
  font-size: 12.5px;
  line-height: 1.6;
  color: #8a6a2a;
  background: rgba(224, 162, 46, 0.12);
  border-radius: 10px;
  padding: 8px 12px;
}
.bn-verified {
  font-size: 12.5px;
  line-height: 1.5;
  color: #1f8a56;
  background: rgba(43, 163, 107, 0.1);
  border-radius: 10px;
  padding: 8px 12px;
  margin-bottom: 14px;
}
.bn-opts {
  display: flex;
  flex-direction: column;
  gap: 10px;
  margin: 4px 0 16px;
}
.bn-opt {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 10px 12px;
  border-radius: 12px;
  background: rgba(27, 26, 23, 0.03);
}
.bn-opt-t {
  font-size: 14px;
  font-weight: 600;
  color: #1b1a17;
}
.bn-opt-s {
  font-size: 12px;
  color: #8c8577;
  margin-top: 2px;
  line-height: 1.5;
}
.bn-dur {
  display: flex;
  align-items: center;
  gap: 6px;
  flex: none;
}
.bn-dur-unit {
  font-size: 12px;
  color: #8c8577;
}
.bn-send {
  width: 100%;
  height: 44px;
  border-radius: 12px;
  font-weight: 600;
}
.bn-warn {
  display: flex;
  align-items: flex-start;
  gap: 7px;
  padding: 10px 14px;
  font-size: 12.5px;
  line-height: 1.6;
  color: #9a5b12;
  background: rgba(232, 89, 12, 0.08);
  border: 1px solid rgba(232, 89, 12, 0.16);
  border-radius: 12px;
}
.bn-warn .el-icon {
  flex: none;
  margin-top: 2px;
  font-size: 15px;
}
</style>
