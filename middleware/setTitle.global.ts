/**
 * 页面标题：`to.meta.title` 里放的是词条键（形如 `pageTitle.dashboard`），
 * 在中间件里用应用级 i18n 实例翻译 —— 放到 `definePageMeta` 里的 `t()` 会在
 * 宏提取后被搬到模块作用域，那时没有组件实例，`useI18n()` 会直接抛
 * MUST_BE_CALL_SETUP_TOP。这里既支持词条键，也兼容纯文本标题。
 */
export default defineNuxtRouteMiddleware((to) => {
  const i18n = useNuxtApp().$i18n as any

  const tr = (key: string, fallback: string): string => {
    try {
      const v = i18n?.t?.(key)
      return typeof v === "string" && v && v !== key ? v : fallback
    } catch {
      return fallback
    }
  }

  const siteName = tr("common.siteName", "MornheIsland 莫宁岛")
  const raw = to.meta.title as unknown

  let resolved = ""
  if (typeof raw === "function") {
    try {
      resolved = (raw as () => string)() || ""
    } catch {
      resolved = ""
    }
  } else if (typeof raw === "string") {
    resolved = raw.startsWith("pageTitle.") ? tr(raw, "") : raw
  }

  useHead({
    title: resolved ? `${resolved} | ${siteName}` : tr("common.defaultTitle", siteName),
  })
})
