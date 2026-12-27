// （2026-12-25 23:45）本地课表的 CSES（ClassIsland 课程表编辑器）YAML 导入。
// 解析规则与后端 router/console/ci/import_ces.ts 保持一致（极简行解析，不引入 YAML 依赖）：
//   subjects: - name / simplified_name / teacher / room
//   schedules: - name / enable_day (1=周一 … 7=周日) / weeks (all | odd | even | 单 | 双)
//              classes: - subject / start_time / end_time
// 本地课表（LocalBoardConfig.timetable）只按星期存放，不支持单双周轮换：
// 「单/双」周的 schedule 会被跳过并在结果里计数告知用户。

export interface CsesSubject {
  name: string;
  simplified_name?: string;
  teacher?: string;
  room?: string;
}

export interface CsesClass {
  subject: string;
  start_time?: string;
  end_time?: string;
}

export interface CsesSchedule {
  name?: string;
  enable_day?: number;
  weeks?: string;
  classes: CsesClass[];
}

export interface CsesParsed {
  subjects: CsesSubject[];
  schedules: CsesSchedule[];
}

function unquote(v: string): string {
  const s = v.trim();
  if ((s.startsWith('"') && s.endsWith('"')) || (s.startsWith("'") && s.endsWith("'"))) return s.slice(1, -1);
  return s;
}

function splitKV(trimmed: string): [string, string] {
  const i = trimmed.indexOf(":");
  if (i < 0) return [trimmed, ""];
  return [trimmed.slice(0, i).trim(), unquote(trimmed.slice(i + 1))];
}

/** 解析 CSES YAML（与后端同一套状态机，容忍 2/4/6 缩进差异） */
export function parseCsesYaml(text: string): CsesParsed {
  const src = String(text ?? "").replace(/\r\n?/g, "\n");
  const lines = src.split("\n");
  const result: CsesParsed = { subjects: [], schedules: [] };
  let section: "subjects" | "schedules" | null = null;
  let currentSchedule: CsesSchedule | null = null;
  let currentSubject: CsesSubject | null = null;
  let currentClass: CsesClass | null = null;

  for (const line of lines) {
    const indent = line.search(/\S/);
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;

    // 段声明（顶格）
    if (indent === 0 && !trimmed.startsWith("-")) {
      if (trimmed.startsWith("version:")) continue;
      if (trimmed === "subjects:") { section = "subjects"; continue; }
      if (trimmed === "schedules:") { section = "schedules"; continue; }
      continue;
    }
    const rel = indent;

    if (section === "subjects") {
      if (trimmed.startsWith("- name:") && (rel === 0 || rel === 2)) {
        currentSubject = { name: unquote(trimmed.slice(7)) };
        result.subjects.push(currentSubject);
        continue;
      }
      if (currentSubject && (rel === 2 || rel === 4)) {
        const [k, v] = splitKV(trimmed);
        if (k === "simplified_name") currentSubject.simplified_name = v;
        if (k === "teacher") currentSubject.teacher = v;
        if (k === "room") currentSubject.room = v;
      }
      continue;
    }

    if (section === "schedules") {
      if (trimmed.startsWith("- name:") && (rel === 0 || rel === 2)) {
        currentSchedule = { name: unquote(trimmed.slice(7)), classes: [] };
        result.schedules.push(currentSchedule);
        currentClass = null;
        continue;
      }
      if (trimmed === "classes:" && (rel === 2 || rel === 4)) continue;
      if (trimmed.startsWith("- subject:") && (rel === 2 || rel === 4 || rel === 6)) {
        if (!currentSchedule) continue;
        currentClass = { subject: unquote(trimmed.slice(10)) };
        currentSchedule.classes.push(currentClass);
        continue;
      }
      if (currentClass && (rel === 4 || rel === 6 || rel === 8)) {
        const [k, v] = splitKV(trimmed);
        if (k === "start_time") currentClass.start_time = v;
        if (k === "end_time") currentClass.end_time = v;
        continue;
      }
      if (currentSchedule && (rel === 2 || rel === 4)) {
        const [k, v] = splitKV(trimmed);
        if (k === "enable_day") currentSchedule.enable_day = parseInt(v, 10) || 0;
        if (k === "weeks") currentSchedule.weeks = v;
      }
    }
  }
  return result;
}

export interface LocalTimetableRow {
  subject: string;
  start: string;
  end: string;
}

export interface CsesImportResult {
  ok: boolean;
  /** "empty" | "noparse" | "nodata" */
  error?: string;
  /** JS getDay() 键（"0" 周日 … "6" 周六）→ 当天课程（按开始时间排序） */
  timetable?: Record<string, LocalTimetableRow[]>;
  /** 导入的课程条数 */
  count?: number;
  /** 因「单/双周」被跳过的 schedule 数量 */
  skipped?: number;
  /** 没有可用时间 / 科目的课堂条数 */
  bad?: number;
}

function normHm(s: string | undefined): string {
  const m = String(s ?? "").trim().match(/^(\d{1,2}):(\d{2})$/);
  if (!m) return "";
  const h = Number(m[1]);
  const mi = Number(m[2]);
  if (h > 23 || mi > 59) return "";
  return `${String(h).padStart(2, "0")}:${m[2]}`;
}

/**
 * CSES YAML → 本地课表（按星期）。
 * CSES `enable_day`: 1=周一 … 7=周日；本地键沿用 JS getDay(): 0=周日 … 6=周六。
 */
export function csesToLocalTimetable(text: string): CsesImportResult {
  if (!String(text ?? "").trim()) return { ok: false, error: "empty" };
  const parsed = parseCsesYaml(text);
  if (!parsed.schedules.length) return { ok: false, error: "noparse" };

  const timetable: Record<string, LocalTimetableRow[]> = {};
  let count = 0;
  let skipped = 0;
  let bad = 0;

  for (const sched of parsed.schedules) {
    const wk = String(sched.weeks ?? "").trim().toLowerCase();
    if (wk === "odd" || wk === "even" || wk === "单" || wk === "双") {
      skipped++;
      continue;
    }
    const d = Number(sched.enable_day) || 0;
    if (d < 1 || d > 7) {
      skipped++;
      continue;
    }
    const key = String(d === 7 ? 0 : d);
    const rows = timetable[key] || [];
    for (const c of sched.classes || []) {
      const subject = String(c.subject ?? "").trim();
      const start = normHm(c.start_time);
      const end = normHm(c.end_time);
      if (!subject || !start || !end || end <= start) {
        bad++;
        continue;
      }
      // 同一开始时间以最后一条为准（CSES 的「调课/覆盖」通常排在后面）
      const idx = rows.findIndex((r) => r.start === start);
      const row = { subject, start, end };
      if (idx >= 0) rows[idx] = row;
      else rows.push(row);
      count++;
    }
    timetable[key] = rows;
  }

  for (const k of Object.keys(timetable)) timetable[k].sort((a, b) => a.start.localeCompare(b.start));
  if (!count) return { ok: false, error: "nodata", skipped, bad };
  return { ok: true, timetable, count, skipped, bad };
}
