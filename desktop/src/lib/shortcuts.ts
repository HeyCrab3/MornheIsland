// （2026-12-25 22:50）捷径（快捷启动器）数据结构：本地保存，支持启动应用 / 打开文件或文件夹 / 打开链接。
// 只保存在本机（local-settings.json 的 shortcuts 字段），不随集控下发。
export type ShortcutKind = "app" | "file" | "folder" | "url";

export interface BoardShortcut {
  id: string;
  name: string;
  kind: ShortcutKind;
  /** 应用/文件/文件夹的本地路径，或 http(s) 链接 */
  target: string;
  /** 仅 app：启动参数（空格分隔，可留空） */
  args?: string;
  /** （2026-12-26 20:20）图标：PNG/ICO/SVG 的 data URL（系统图标或网页 favicon）；空则显示字母磁贴 */
  icon?: string;
}

/** （2026-12-26 20:20）从开始菜单 / 桌面枚举出来的可选应用（由 Rust 侧 shortcuts::list_shortcut_apps 返回） */
export interface ShortcutApp {
  name: string;
  target: string;
  args: string;
  kind: ShortcutKind;
  icon: string;
  /** startmenu-user | startmenu-all | desktop-user | desktop-all */
  source: string;
}

/** 只收 data:image/ 的图标，且限制体积，避免把 local-settings.json 撑爆 */
export function sanitizeIcon(raw: unknown): string {
  if (typeof raw !== "string") return "";
  const s = raw.trim();
  if (!s.startsWith("data:image/") || s.length > 400_000) return "";
  return s;
}

const KIND_SET = new Set<string>(["app", "file", "folder", "url"]);

/** 内置几个「肯定存在」的系统工具，开箱即用；用户可以随意增删改 */
export function defaultShortcuts(): BoardShortcut[] {
  return [
    { id: "sc-notepad", name: "记事本", kind: "app", target: "C:\\Windows\\System32\\notepad.exe" },
    { id: "sc-paint", name: "画图", kind: "app", target: "C:\\Windows\\System32\\mspaint.exe" },
    { id: "sc-explorer", name: "文件资源管理器", kind: "app", target: "C:\\Windows\\explorer.exe" },
    { id: "sc-calc", name: "计算器", kind: "app", target: "C:\\Windows\\System32\\calc.exe" },
  ];
}

export function newShortcutId(): string {
  return "sc-" + Date.now().toString(36) + "-" + Math.random().toString(36).slice(2, 7);
}

/** 把 local-settings 里的任意值归一成可用的捷径列表；没有配置过时给默认列表 */
export function normalizeShortcuts(raw: unknown): BoardShortcut[] {
  if (!raw || typeof raw !== "object") return defaultShortcuts();
  const items = (raw as { items?: unknown }).items;
  if (!Array.isArray(items)) return defaultShortcuts();
  const out: BoardShortcut[] = [];
  for (const r of items.slice(0, 60)) {
    if (!r || typeof r !== "object") continue;
    const o = r as Record<string, unknown>;
    const kind = KIND_SET.has(String(o.kind)) ? (String(o.kind) as ShortcutKind) : "app";
    const target = typeof o.target === "string" ? o.target.trim().slice(0, 500) : "";
    if (!target) continue;
    out.push({
      id: typeof o.id === "string" && o.id ? o.id : newShortcutId(),
      name: (typeof o.name === "string" && o.name.trim() ? o.name.trim() : guessName(target)).slice(0, 60),
      kind,
      target,
      args: typeof o.args === "string" ? o.args.slice(0, 300) : "",
      icon: sanitizeIcon(o.icon),
    });
  }
  return out;
}

export function guessName(target: string): string {
  const t = target.trim();
  if (/^https?:\/\//i.test(t)) {
    try {
      return new URL(t).hostname || t.slice(0, 40);
    } catch {
      return t.slice(0, 40);
    }
  }
  const parts = t.split(/[\\/]/).filter(Boolean);
  const leaf = parts.length ? parts[parts.length - 1] : t;
  return leaf.replace(/\.(exe|lnk|bat|cmd|url)$/i, "") || leaf;
}

/** 磁贴图标上的字：优先看链接/路径/名称的第一个「像样」字符 */
export function tileGlyph(s: BoardShortcut): string {
  const n = (s.name || "").trim();
  if (n) return Array.from(n)[0].toUpperCase();
  return "?";
}

/** 不同类别给不同底色（类 Launchpad 的彩色磁贴） */
export function tileHue(id: string): number {
  let h = 0;
  for (let i = 0; i < id.length; i++) h = (h * 31 + id.charCodeAt(i)) % 360;
  return h;
}
