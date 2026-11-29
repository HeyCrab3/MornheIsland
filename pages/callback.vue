<template>
  <template v-if="!mfaVisible">
    <Spinner class="mx-auto" style="width: 16px" />
    <p class="text-center mt-4 text-sm text-neutral-600">{{ t('pages.callback.extra.loggingIn') }}</p>
  </template>

  <!-- 二步验证：SSO 已通过，还差一次动态码 -->
  <div v-else class="mfa-box">
    <MfaVerifyPanel
      v-model:code="mfaCode"
      :methods="mfaMethods"
      :submit-text="t('login.verifyAndLogin')"
      :loading="mfaLoading"
      :passkey-loading="passkeyLoading"
      :error="mfaError"
      @submit="submitMfa"
      @passkey="submitPasskey"
    >
      <p class="text-xs text-center mt-2">
        <a class="text-[var(--mi-brand)]" href="#" @click="$router.push('/login')"
          >{{ t('pages.callback.extra.backToLogin') }}</a
        >
      </p>
    </MfaVerifyPanel>
  </div>
</template>

<script setup lang="ts">
import api from "@/util/api";
import { Spinner } from "@/components/ui/spinner";

const router = useRouter();

/** 二步验证票据：SSO 通过后由后端签发，只能换一次登录令牌 */
const mfaVisible = ref(false);
const mfaTicket = ref("");
const mfaCode = ref("");
const mfaLoading = ref(false);
const mfaError = ref("");
/** 这个账号支持哪几种第二步：有通行密钥的人不该被迫去抄动态码 */
const mfaMethods = ref<{ totp: boolean; passkey: boolean }>({
  totp: true,
  passkey: false,
});
const passkeyLoading = ref(false);

/** 登录成功后的统一收尾：存令牌、拉用户、回跳 */
function finishLogin(token: string) {
  localStorage.setItem("token", token);
  useUserStore().fetchUserData();
  // 登录前被挡下来的目标（邀请链接等）在这里回跳，没有就回首页
  const target = (() => {
    try {
      const saved = localStorage.getItem("mi-login-redirect") || "";
      localStorage.removeItem("mi-login-redirect");
      // 只接受站内相对路径，避免开放重定向
      return saved.startsWith("/") && !saved.startsWith("//") ? saved : "/";
    } catch {
      return "/";
    }
  })();
  router.push(target);
}

const { t } = useI18n();

const login = async () => {
  try {
    // 静态部署下直接从 URL 读取 query，避免 Nuxt 路由 hydration 时 query 丢失
    const raw = new URLSearchParams(window.location.search);
    const code = raw.get("code") || undefined;
    const state = raw.get("state") || undefined;
    const loginChannel = raw.get("loginChannel") || undefined;

    if (!code || !state || !loginChannel) {
      ElMessageBox.alert(t('pages.callback.missingRequiredParams'), t('pages.callback.error'), { type: "error" }).then(() =>
        router.push("/login"),
      );
      return;
    }
    if (loginChannel !== "1" && loginChannel !== "2") {
      ElMessageBox.alert(t('pages.callback.invalidChannel', { channel: loginChannel }), t('pages.callback.error'), {
        type: "error",
      }).then(() => router.push("/login"));
      return;
    }
    // 处理登录
    const result: any = await api.post("/v1/user/sso/login", {
      code,
      state,
      loginChannel,
    });

    // 开了二步验证的账号，后端不直接发令牌，而是给一张 5 分钟的一次性票据
    if (result && typeof result === "object" && result.ticket) {
      mfaTicket.value = String(result.ticket);
      const m = result.methods || {};
      mfaMethods.value = { totp: m.totp !== false, passkey: !!m.passkey };
      mfaVisible.value = true;
      return;
    }

    const tokenValue = pickToken(result);
    if (tokenValue) {
      finishLogin(tokenValue);
    }
  } catch (e) {
    ElMessageBox.alert(t('pages.callback.loginFailedRetryWithColon') + e, t('pages.callback.error'), {
      type: "error",
    }).then(() => {
      router.push("/login");
    });
  }
};

async function submitMfa() {
  const code = mfaCode.value.trim();
  if (!code) return;
  mfaError.value = "";
  mfaLoading.value = true;
  try {
    const token: any = await api.post("/v1/user/security/mfa/login", {
      ticket: mfaTicket.value,
      code,
    });
    const tok = pickToken(token);
    if (tok) {
      finishLogin(tok);
    } else {
      mfaError.value = t('pages.callback.loginFailedRetry');
    }
  } catch (e: any) {
    // 票据过期 / 失败次数用尽 → 只能回登录页重来；验证码错 → 留在原地重试
    const msg = String(e?.message || "");
    if (msg.includes("票据") || msg.includes("重新登录")) {
      mfaError.value = msg;
      ElMessageBox.alert(t('pages.callback.ticketExpired'), t('pages.callback.ticket'), {
        type: "warning",
      }).then(() => router.push("/login"));
      return;
    }
    mfaError.value = msg || t('pages.callback.incorrectCaptcha');
    mfaCode.value = "";
  } finally {
    mfaLoading.value = false;
  }
}

/* ---------------- 通行密钥 ---------------- */

/**
 * 登录成功时后端有两种返回形态：SSO / 通行密钥给的是令牌字符串，
 * 子账户密码给的是 { token, user }。统一取一次，别把字符串当对象取 .token。
 */
function pickToken(res: any): string {
  if (typeof res === "string") return res;
  if (res && typeof res === "object" && typeof res.token === "string") return res.token;
  return "";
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
  mfaError.value = "";
  passkeyLoading.value = true;
  try {
    const opt: any = await api.post("/v1/public/webauthn/login-options", {
      ticket: mfaTicket.value,
    });
    const publicKey: PublicKeyCredentialRequestOptions = {
      ...opt,
      challenge: b64uToBuf(opt.challenge),
      allowCredentials: (opt.allowCredentials || []).map((c: any) => ({
        ...c,
        id: b64uToBuf(c.id),
      })),
    };
    const cred: any = await navigator.credentials.get({ publicKey });
    if (!cred) throw new Error(t('login.errors.noCredential'));
    const r = cred.response;

    const token: any = await api.post("/v1/public/webauthn/login", {
      ticket: mfaTicket.value,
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
    const tok = pickToken(token);
    if (tok) {
      finishLogin(tok);
    } else {
      mfaError.value = t('pages.callback.loginFailedRetry');
    }
  } catch (e: any) {
    if (e?.name === "NotAllowedError") {
      mfaError.value = t('login.errors.cancelled');
      return;
    }
    const msg = String(e?.message || e || "");
    mfaError.value = msg || t('login.errors.passkeyFailed');
    if (msg.includes("票据") || msg.includes("重新登录")) {
      ElMessageBox.alert(t('pages.callback.ticketExpired'), t('pages.callback.ticket'), {
        type: "warning",
      }).then(() => router.push("/login"));
    }
  } finally {
    passkeyLoading.value = false;
  }
}

// 打开页面就自动call方法
onMounted(() => {
  if (import.meta.client) login();
});

// 页面信息
definePageMeta({ layout: "login", title: "pageTitle.login" });
</script>
