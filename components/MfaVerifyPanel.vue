<template>
  <div class="mfa-panel">
    <div class="text-center">
      <div class="mfa-icon">
        <el-icon :size="30"><Key /></el-icon>
      </div>
      <h3 class="text-base font-semibold mt-2">{{ titleText }}</h3>
      <p v-if="hintText" class="text-xs text-neutral-500 mt-1">{{ hintText }}</p>
    </div>

    <template v-if="methods.totp">
      <el-input
        v-model="code"
        class="mt-4"
        size="large"
        maxlength="12"
        :placeholder="t('login.codePlaceholder')"
        autocomplete="one-time-code"
        :disabled="loading"
        @keyup.enter="emit('submit')"
      >
        <template #prefix>
          <el-icon><Key /></el-icon>
        </template>
      </el-input>

      <el-button
        type="primary"
        class="w-full mt-3"
        size="large"
        :loading="loading"
        :disabled="!code.trim()"
        @click="emit('submit')"
      >
        {{ submitText || t('login.verify') }}
      </el-button>

      <p v-if="error" class="text-xs text-red-500 mt-2 text-center">
        {{ error }}
      </p>

      <p class="text-xs text-neutral-400 mt-4 text-center leading-relaxed">
        {{ t('login.recoveryHint') }}
      </p>
    </template>

    <!-- 只绑了通行密钥、没开动态码时，上面整块都不出现，这里直接顶上来 -->
    <template v-if="methods.passkey">
      <div v-if="methods.totp" class="mfa-or"><span>{{ t('login.or') }}</span></div>
      <p
        v-else-if="error"
        class="text-xs text-red-500 mt-3 text-center"
      >
        {{ error }}
      </p>
      <el-button
        class="w-full"
        :class="methods.totp ? '' : 'mt-4'"
        size="large"
        :loading="passkeyLoading"
        @click="emit('passkey')"
      >
        <el-icon class="mr-1"><Key /></el-icon>{{ passkeyText || t('login.passkey') }}
      </el-button>
      <p class="text-xs text-neutral-400 mt-2 text-center">
        {{ t('login.passkeyHint') }}
      </p>
    </template>

    <slot />
  </div>
</template>

<script setup lang="ts">
import { Key } from "@element-plus/icons-vue";

/**
 * 两步验证码 / 通行密钥的**唯一**外观实现。
 *
 * 登录页、SSO 回调页、敏感操作复核弹窗全部走这里 —— 三处样式不一致会让用户
 * 怀疑「是不是跳到假站了」，所以这个判断只允许有一处实现。
 * 图标与「或者」分割线的样式在 assets/styles/mfa.css（全局，不随组件按需加载）。
 */
const props = withDefaults(
  defineProps<{
    methods: { totp: boolean; passkey: boolean };
    title?: string;
    hint?: string;
    submitText?: string;
    passkeyText?: string;
    loading?: boolean;
    passkeyLoading?: boolean;
    error?: string;
  }>(),
  {
    loading: false,
    passkeyLoading: false,
    error: "",
  },
);

const { t } = useI18n();
const titleText = computed(() => props.title || t('login.mfaTitle'));
const hintText = computed(() => props.hint || t('login.mfaDesc'));

const emit = defineEmits<{ (e: "submit"): void; (e: "passkey"): void }>();

const code = defineModel<string>("code", { default: "" });
</script>
