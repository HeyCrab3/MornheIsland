<template>
  <el-dialog
    v-model="visible"
    :title="title"
    width="420px"
    align-center
    append-to-body
    modal-class="reauth-overlay"
    :close-on-click-modal="false"
    :show-close="phase !== 'checking'"
    class="reauth-dialog"
    @closed="onClosed"
  >
    <p v-if="reason" class="reauth-reason">{{ reason }}</p>

    <!-- 第一步永远是「我在查你有什么验证方式」，别让用户先看到一个可能是错的输入框 -->
    <div v-if="phase === 'checking'" class="reauth-checking">
      <el-icon class="is-loading" :size="20"><Loading /></el-icon>
      <span>{{ t("reauth.loading") }}</span>
    </div>

    <el-alert
      v-else-if="phase === 'unavailable'"
      type="warning"
      :closable="false"
      show-icon
    >
      <template #title>{{ t("reauth.warningTitle") }}</template>
      {{ t("reauth.warningBody") }}
    </el-alert>

    <MfaVerifyPanel
      v-else
      v-model:code="code"
      :methods="methods"
      :title="t('reauth.title')"
      :hint="t('reauth.defaultReason')"
      :submit-text="t('reauth.verify')"
      :loading="submitting"
      :passkey-loading="passkeyLoading"
      :error="error"
      @submit="submitCode"
      @passkey="submitPasskey"
    />

    <template #footer>
      <el-button @click="cancel">{{ t("reauth.cancel") }}</el-button>
    </template>
  </el-dialog>
</template>

<script setup lang="ts">
import { Loading } from "@element-plus/icons-vue";
import api from "@/util/api";

const { t } = useI18n();

/**
 * 敏感操作的「再验证」弹窗。
 *
 * 为什么不用 ElMessageBox.prompt：
 * 1. 它只支持一种验证方式（动态码），绑了通行密钥的人用不了；
 * 2. 它是 MessageBox，从 el-dialog 里弹出时层级会被父级遮罩盖住。
 * 这里用 el-dialog + append-to-body + 显式高 z-index，保证浮在最上层。
 *
 * 外观统一走 MfaVerifyPanel（与登录页、回调页同一份实现）。
 */

const emit = defineEmits<{ (e: "verified"): void }>();

type Phase = "checking" | "ready" | "unavailable";

const visible = ref(false);
const phase = ref<Phase>("checking");
const submitting = ref(false);
const passkeyLoading = ref(false);
const code = ref("");
const error = ref("");
const reason = ref("");
const title = ref(t("reauth.title"));
const methods = reactive({ totp: false, passkey: false });

let resolver: ((ok: boolean) => void) | null = null;

/** 打开弹窗并等待结果；true 表示身份已复核通过 */
async function ask(text?: string, heading?: string): Promise<boolean> {
  reason.value = text || t("reauth.defaultReason");
  title.value = heading || t("reauth.title");
  code.value = "";
  error.value = "";
  methods.totp = false;
  methods.passkey = false;
  phase.value = "checking";

  // 上一次还没关闭就再问一次：先把旧的当作取消
  finish(false);
  visible.value = true;

  try {
    const ov: any = await api.get("/v1/user/security/overview");
    // mfaEnabled 是「任一方式可用」的并联总开关，具体有没有动态码要看 totpEnabled：
    // 只绑了通行密钥的账号不该出现一个永远填不对的动态码输入框。
    methods.totp = !!ov?.totpEnabled;
    methods.passkey = Number(ov?.passkeyCount || 0) > 0;
  } catch (e: any) {
    methods.totp = false;
    methods.passkey = false;
  }

  phase.value = methods.totp || methods.passkey ? "ready" : "unavailable";

  return await new Promise<boolean>((resolve) => {
    resolver = resolve;
  });
}

function finish(ok: boolean) {
  const r = resolver;
  resolver = null;
  if (r) r(ok);
}

function onClosed() {
  // 点右上角 × 或遮罩以外关闭
  finish(false);
}

function cancel() {
  visible.value = false;
  finish(false);
}

function done() {
  visible.value = false;
  emit("verified");
  finish(true);
}

async function submitCode() {
  if (!methods.totp || submitting.value) return;
  const value = code.value.trim();
  if (!value) return;
  submitting.value = true;
  error.value = "";
  try {
    await api.post("/v1/user/security/mfa/verify", { code: value });
  } catch (e: any) {
    error.value = e?.data?.msg || e?.message || t("reauth.errors.verifyFailed");
    submitting.value = false;
    return;
  }
  submitting.value = false;
  done();
}

function bufToB64u(buf: ArrayBuffer): string {
  const bytes = new Uint8Array(buf);
  let bin = "";
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function b64uToBuf(s: string): Uint8Array {
  const pad = s.length % 4 === 0 ? "" : "=".repeat(4 - (s.length % 4));
  const b64 = (s + pad).replace(/-/g, "+").replace(/_/g, "/");
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

async function submitPasskey() {
  if (!methods.passkey || passkeyLoading.value) return;
  passkeyLoading.value = true;
  error.value = "";
  try {
    const opt: any = await api.post("/v1/user/security/webauthn/auth-options", {});
    const publicKey: PublicKeyCredentialRequestOptions = {
      ...opt,
      challenge: b64uToBuf(opt.challenge),
      allowCredentials: (opt.allowCredentials || []).map((c: any) => ({
        ...c,
        id: b64uToBuf(c.id),
      })),
    } as PublicKeyCredentialRequestOptions;
    const cred: any = await navigator.credentials.get({ publicKey });
    if (!cred) {
      error.value = t("reauth.errors.noPasskeyResponse");
      passkeyLoading.value = false;
      return;
    }
    const r = cred.response;
    await api.post("/v1/user/security/webauthn/verify", {
      challenge: opt.challenge,
      credential: {
        id: cred.id,
        type: cred.type,
        response: {
          authenticatorData: bufToB64u(r.authenticatorData),
          clientDataJSON: bufToB64u(r.clientDataJSON),
          signature: bufToB64u(r.signature),
        },
      },
    });
  } catch (e: any) {
    error.value = e?.data?.msg || e?.message || t("reauth.errors.passkeyFailed");
    passkeyLoading.value = false;
    return;
  }
  passkeyLoading.value = false;
  done();
}

defineExpose({ ask });
</script>

<style>
/* 必须是全局样式：弹窗 append-to-body 后挂在 body 上，scoped 选择器够不到遮罩层。
   层级要比页面上任何 el-dialog（默认从 2000 起递增）都高，否则会被表单弹窗盖住。 */
.el-overlay.reauth-overlay {
  z-index: 3200 !important;
}
.el-overlay.reauth-overlay .el-overlay-dialog {
  z-index: 3200;
}
</style>

<style scoped>
.reauth-reason {
  margin: 0 0 14px;
  font-size: 13px;
  line-height: 1.7;
  color: var(--el-text-color-regular);
}
.reauth-checking {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 8px;
  padding: 26px 0;
  font-size: 13px;
  color: var(--el-text-color-secondary);
}
</style>
