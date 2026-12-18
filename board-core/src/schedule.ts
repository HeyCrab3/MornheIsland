//（2026-12-19 02:50）board-core：从 pages/board.vue 抽出的纯课表逻辑（周次 / 当天课表 / 考试叠加 / 当前-下一节 / 进度）。
// 零依赖、不碰 DOM 与 i18n，网页看板与桌面端共用；文字标签由调用方传入。
// 行为与抽取前 board.vue 完全一致，见 tests/schedule.test.mjs。

export type ClockTime = string; // "HH:MM"

export interface BoardEntryLike {
  start: ClockTime;
  end: ClockTime;
  type?: string;
  name?: string;
  subject?: string;
  teacher?: string | null;
  isExam?: boolean;
  [k: string]: any;
}

export interface BoardDayLike {
  weekDays?: number[];
  weekDiv?: number | null;
  weeks?: number[];
  entries?: BoardEntryLike[];
  [k: string]: any;
}

export interface BoardPayloadLike {
  days?: BoardDayLike[];
  [k: string]: any;
}

/** 两位补零 */
export function pad2(n: number): string {
  return String(n).padStart(2, "0");
}

/** 本地日期 YYYY-MM-DD（不能用 toISOString，那是 UTC，东八区会错一天） */
export function ymd(d: Date): string {
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
}

/**
 * 学期第几周（从 1 开始）。未设置 / 非法 / 还没开学 → null。
 * 开学当天是第 1 周，每 7 天 +1。
 */
export function currentWeek(termStart: string | null | undefined, now: Date): number | null {
  if (!termStart) return null;
  const start = new Date(`${termStart}T00:00:00`);
  if (Number.isNaN(start.getTime())) return null;
  const today = new Date(now);
  today.setHours(0, 0, 0, 0);
  const days = Math.floor((today.getTime() - start.getTime()) / 86400000);
  if (days < 0) return null;
  return Math.floor(days / 7) + 1;
}

/** "HH:MM" → 自 0 点起的分钟数（非法片段按 0） */
export function toMin(t: string): number {
  const [h, m] = String(t).split(":").map(Number);
  return (h || 0) * 60 + (m || 0);
}

/**
 * 某天（dow 0=周日）应显示的课表条目。
 * 规则：
 *  - 周次匹配：优先 weekDiv（0=每周 / 1=单周 / 2=双周）按周次奇偶过滤；
 *    只有旧数据没有 weekDiv 时才回退到 weeks 数组；
 *  - 同一时间段的条目只保留第一条（跨天合并去重）；
 *  - 按开始时间升序。
 */
export function todayEntries(board: BoardPayloadLike | null | undefined, dow: number, week: number | null): BoardEntryLike[] {
  if (!board?.days) return [];
  const out: BoardEntryLike[] = [];
  const seen = new Set<string>();
  for (const day of board.days) {
    if (!(day.weekDays || []).includes(dow)) continue;
    if (week != null) {
      const div = Number(day.weekDiv ?? 0);
      if (div === 1 && week % 2 === 0) continue;
      if (div === 2 && week % 2 === 1) continue;
      if (day.weekDiv == null && Array.isArray(day.weeks) && !day.weeks.includes(week)) continue;
    }
    for (const e of day.entries || []) {
      const key = `${e.start}-${e.end}`;
      if (seen.has(key)) continue;
      seen.add(key);
      out.push(e);
    }
  }
  return out.sort((a, b) => String(a.start).localeCompare(String(b.start)));
}

/** 账号级考试安排 → 当天考试条目（isExam，type="exam"），按开始时间排序 */
export function examsForDay(serverExams: any[], today: string, examName: string): BoardEntryLike[] {
  return (serverExams || [])
    .filter((e: any) => e && e.date === today && e.subject && e.start && e.end && e.end > e.start)
    .map((e: any) => ({
      name: examName,
      type: "exam",
      start: e.start,
      end: e.end,
      subject: e.subject,
      teacher: null,
      isExam: true,
    }))
    .sort((a: any, b: any) => a.start.localeCompare(b.start));
}

function overlaps(a: any, b: any): boolean {
  // 半开区间 aStart < bEnd && bStart < aEnd
  return a.start < b.end && b.start < a.end;
}

/**
 * 生效课表 = 标准课表中「不与任何考试重叠」的时段 + 全部考试时段，按时间排序。
 * 重叠的时段以考试课表为准（标准课表那条整条丢掉）。
 */
export function effectiveEntries(std: BoardEntryLike[], exams: BoardEntryLike[]): BoardEntryLike[] {
  if (!exams?.length) return std;
  const kept = (std || []).filter((s) => !exams.some((e) => overlaps(s, e)));
  return [...kept, ...exams].sort((a, b) => String(a.start).localeCompare(String(b.start)));
}

/** 当前正在上的那一节（start <= hhmm < end），没有则 null */
export function currentEntry(entries: BoardEntryLike[], hhmm: string): BoardEntryLike | null {
  return entries.find((e) => e.start <= hhmm && hhmm < e.end) || null;
}

/** 下一节（start > hhmm 的第一条），没有则 null */
export function nextEntry(entries: BoardEntryLike[], hhmm: string): BoardEntryLike | null {
  return entries.find((e) => e.start > hhmm) || null;
}

/** 当前节进度 0..1（同一 hhmm 下） */
export function entryProgress(entry: BoardEntryLike | null, hhmm: string): number {
  if (!entry) return 0;
  const s = toMin(entry.start);
  const en = toMin(entry.end);
  return Math.max(0, Math.min(1, (toMin(hhmm) - s) / Math.max(1, en - s)));
}

/**
 * 当前节剩余分钟数（与抽取前 board.vue 的算法一致）：
 * end - now(hhmm) - (秒数>0 ? 1 : 0) + 1，最小 0。
 * 例：08:00–08:45，08:15:00 → 31；08:15:30 → 30。
 */
export function remainingMinutes(entry: BoardEntryLike | null, hhmm: string, seconds: number): number {
  if (!entry) return 0;
  return Math.max(0, toMin(entry.end) - toMin(hhmm) - (seconds > 0 ? 1 : 0) + 1);
}

export type EntryKind = "exam" | "class" | "break" | "activity" | "rest";

/** 条目类别：考试 > 上课 > 课间 > 活动 > 休息 */
export function entryKind(e: BoardEntryLike | null | undefined): EntryKind {
  if (!e) return "rest";
  if (e.isExam || e.type === "exam") return "exam";
  if (e.type === "class") return "class";
  if (e.type === "break") return "break";
  if (e.type === "activity") return "activity";
  return "rest";
}

/** 当前条目的主文字（考试科目 / 课程名 / 课间午休名） */
export function currentMainText(
  e: BoardEntryLike | null,
  labels: { exam: string; classPeriod: string; break: string; activity: string; rest: string },
): string {
  if (!e) return "";
  if (e.isExam) return e.subject || labels.exam;
  if (e.type === "class") return e.subject || e.name || labels.classPeriod;
  return e.name || (e.type === "break" ? labels.break : e.type === "activity" ? labels.activity : labels.rest);
}

/** 下一节的主文字 */
export function nextMainText(
  e: BoardEntryLike | null,
  labels: { exam: string; classPeriod: string; break: string; nextClass: string },
): string {
  if (!e) return "";
  if (e.isExam) return e.subject || labels.exam;
  if (e.type === "class") return e.subject || e.name || labels.classPeriod;
  return e.name || (e.type === "break" ? labels.break : labels.nextClass);
}

/** 推算「周次 → 是否单/双周」，供测试与调试用（1 单 2 双，0 每周） */
export function weekDivMatches(weekDiv: number | null | undefined, week: number | null): boolean {
  if (week == null) return true;
  const div = Number(weekDiv ?? 0);
  if (div === 1) return week % 2 === 1;
  if (div === 2) return week % 2 === 0;
  return true;
}
