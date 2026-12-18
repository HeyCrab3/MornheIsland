// （2026-12-19 05:08）桌面端轻量 i18n：直接复用主站 i18n/locales 的 desktop.* 词条（单一词条来源）。
import zhCN from "../../i18n/locales/zh-CN.json";
import zhTW from "../../i18n/locales/zh-TW.json";
import en from "../../i18n/locales/en.json";

export type Lang = "zh-CN" | "zh-TW" | "en";

export const LANGS: { value: Lang; label: string }[] = [
  { value: "zh-CN", label: "简体中文" },
  { value: "zh-TW", label: "繁體中文" },
  { value: "en", label: "English" },
];

const dicts: Record<Lang, any> = { "zh-CN": zhCN, "zh-TW": zhTW, en };

/** 只接受已知语言代码 */
export function normalizeLang(v: unknown): Lang | null {
  const s = String(v ?? "").trim();
  return s === "zh-CN" || s === "zh-TW" || s === "en" ? s : null;
}

/** 首次启动时按系统语言选默认语言 */
export function detectLang(): Lang {
  const nav = (typeof navigator !== "undefined" && (navigator.language || "")) || "zh-CN";
  if (/^zh-(tw|hk|mo)/i.test(nav)) return "zh-TW";
  if (/^zh/i.test(nav)) return "zh-CN";
  if (/^en/i.test(nav)) return "en";
  return "zh-CN";
}

function lookup(lang: Lang, path: string): unknown {
  let node: any = dicts[lang];
  for (const seg of path.split(".")) {
    if (node == null) return undefined;
    node = node[seg];
  }
  return node;
}

/**
 * 翻译：key 可写 "desktop.pair.title" 或相对 "pair.title"（自动补 desktop. 前缀）。
 * 缺词条时依次回退 zh-CN → 原 key；支持 {name} 占位符。
 */
export function translate(lang: Lang, key: string, params?: Record<string, unknown>): string {
  const full = key.startsWith("desktop.") ? key : `desktop.${key}`;
  let v = lookup(lang, full);
  if (typeof v !== "string") v = lookup("zh-CN", full);
  let s = typeof v === "string" ? v : key;
  if (params) {
    for (const k of Object.keys(params)) s = s.split(`{${k}}`).join(String(params[k] ?? ""));
  }
  return s;
}

export type TFn = (key: string, params?: Record<string, unknown>) => string;

export function createT(lang: Lang): TFn {
  return (key, params) => translate(lang, key, params);
}
