//（2026-12-19 02:55）board-core：天气图标与预警滚动纯函数（从 pages/board.vue 抽出）。
// 零依赖；预警滚动时长 = 总字数 / 速度，轨道放两份内容位移 -50%，所以「字/秒」就是真实阅读速度。

/** 和风天气图标代码 → emoji */
export function weatherEmoji(code: string | number): string {
  const n = Number(code);
  if (!n) return "🌡";
  if (n >= 100 && n <= 103) return "☀️";
  if (n === 104) return "⛅";
  if (n >= 150 && n <= 153) return "🌙";
  if (n >= 300 && n <= 399) return "🌧";
  if (n >= 400 && n <= 499) return "❄️";
  if (n >= 500 && n <= 515) return "🌫";
  return "🌤";
}

/** 有效预警项（必须有标题） */
export function warningItems(weather: any): any[] {
  const list = weather?.warnings;
  return Array.isArray(list) ? list.filter((w: any) => w?.title) : [];
}

/** 无缝滚动用的两份拷贝 */
export function warningLoop<T>(items: T[]): T[] {
  return [...items, ...items];
}

/** 预警文案总字数（标题 + 正文） */
export function warningTotalChars(items: any[]): number {
  return (items || []).reduce((n: number, w: any) => n + String(w?.title || "").length + String(w?.text || "").length, 0);
}

/**
 * 滚动时长（秒）= 总字数 / 速度，最小 24 秒。
 * 速度非法时回退 4 字/秒。
 */
export function warningScrollSeconds(items: any[], speed: number | string | null | undefined): number {
  const s = Math.max(1, Number(speed) || 4);
  return Math.max(24, Math.round(warningTotalChars(items) / s));
}
