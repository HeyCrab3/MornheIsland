//（2026-12-19 03:10）board-core：本地缓存信封与数据校验（§8.1 / §8.2 / §7.4）。
// 只做「纯」的部分：构造信封、解析并校验。真正的原子写盘（tmp → fsync → rename + .bak）在桌面端 Rust / 网页端调用方。

import { toMin } from "./schedule";

/** 客户端缓存结构版本；不认识的更大版本 → 视为无缓存 */
export const BOARD_CACHE_SCHEMA_VERSION = 1;

export type BoardCacheKind = "config" | "schedule" | "exams" | "weather";

export interface BoardCacheEnvelope<T = unknown> {
  schemaVersion: number;
  kind: BoardCacheKind;
  /** 本机收到并写入的时间（UTC ISO） */
  fetchedAt: string;
  /** 服务端内容更新时间（若已知） */
  serverUpdatedAt: string | null;
  /** config: 整数 revision；schedule/exams: 字符串 version；weather: null */
  revision: number | string | null;
  hash: string | null;
  payload: T;
}

export interface EnvelopeMeta {
  fetchedAt?: string | Date;
  serverUpdatedAt?: string | Date | null;
  revision?: number | string | null;
  hash?: string | null;
  schemaVersion?: number;
}

function toIso(v: string | Date | null | undefined): string | null {
  if (v == null || v === "") return null;
  const d = v instanceof Date ? v : new Date(v);
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
}

/** 构造一个信封；fetchedAt 默认当前时间 */
export function makeEnvelope<T>(kind: BoardCacheKind, payload: T, meta: EnvelopeMeta = {}): BoardCacheEnvelope<T> {
  return {
    schemaVersion: meta.schemaVersion ?? BOARD_CACHE_SCHEMA_VERSION,
    kind,
    fetchedAt: toIso(meta.fetchedAt ?? new Date()) || new Date().toISOString(),
    serverUpdatedAt: toIso(meta.serverUpdatedAt ?? null),
    revision: meta.revision ?? null,
    hash: meta.hash ?? null,
    payload,
  };
}

const TIME_RE = /^([01]?\d|2[0-3]):[0-5]\d$/;

/** 校验 "HH:MM"（允许一位小时） */
export function isClockTime(v: unknown): v is string {
  return typeof v === "string" && TIME_RE.test(v);
}

/** 校验课表 payload（= board.json 的 BoardData 结构）。返回 null 表示通过，否则返回原因 */
export function validateSchedulePayload(p: any): string | null {
  if (!p || typeof p !== "object") return "schedule payload is not an object";
  if (!Array.isArray(p.days)) return "schedule.days is not an array";
  if (p.days.length > 31) return "schedule.days too many";
  for (let i = 0; i < p.days.length; i++) {
    const d = p.days[i];
    if (!d || typeof d !== "object") return `days[${i}] is not an object`;
    if (d.weekDays != null && !Array.isArray(d.weekDays)) return `days[${i}].weekDays is not an array`;
    if (!Array.isArray(d.entries)) return `days[${i}].entries is not an array`;
    if (d.entries.length > 80) return `days[${i}].entries too many`;
    for (let j = 0; j < d.entries.length; j++) {
      const e = d.entries[j];
      if (!e || typeof e !== "object") return `days[${i}].entries[${j}] is not an object`;
      if (!isClockTime(e.start) || !isClockTime(e.end)) return `days[${i}].entries[${j}] has invalid time`;
      if (toMin(e.start) >= toMin(e.end)) return `days[${i}].entries[${j}] start >= end`;
      if (e.name != null && typeof e.name !== "string") return `days[${i}].entries[${j}].name is not a string`;
    }
  }
  return null;
}

/** 校验考试条目 payload（entries[]） */
export function validateExamsPayload(p: any): string | null {
  if (!p || typeof p !== "object") return "exams payload is not an object";
  if (!Array.isArray(p.entries)) return "exams.entries is not an array";
  if (p.entries.length > 1000) return "exams.entries too many";
  for (let i = 0; i < p.entries.length; i++) {
    const e = p.entries[i];
    if (!e || typeof e !== "object") return `exams.entries[${i}] is not an object`;
    if (typeof e.date !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(e.date)) return `exams.entries[${i}].date is invalid`;
    if (!isClockTime(e.start) || !isClockTime(e.end)) return `exams.entries[${i}] has invalid time`;
    if (toMin(e.start) >= toMin(e.end)) return `exams.entries[${i}] start >= end`;
  }
  return null;
}

// （2026-12-19 19:40）新版桌面看板支持「必应每日一图」背景
const BG_TYPES = ["gradient", "image", "bing"];
const THEMES = ["light", "dark"];
const SHADOWS = ["auto", "dark", "light", "none"];

/** 校验配置 values（BoardConfig 子集；宽松：未知键忽略，但已知键类型必须对） */
export function validateConfigPayload(p: any): string | null {
  if (!p || typeof p !== "object") return "config values is not an object";
  if (p.bgType != null && !BG_TYPES.includes(p.bgType)) return "config.bgType invalid";
  if (p.bgValue != null) {
    if (typeof p.bgValue !== "string") return "config.bgValue is not a string";
    if (p.bgValue.startsWith("data:")) return "config.bgValue must not be a data URL";
    if (p.bgValue.length > 2048) return "config.bgValue too long";
  }
  if (p.theme != null && !THEMES.includes(p.theme)) return "config.theme invalid";
  if (p.textShadow != null && !SHADOWS.includes(p.textShadow)) return "config.textShadow invalid";
  // （2026-12-19 08:26）scale 与网页看板 / 后端 board_config.ts 一致：百分比整数 60–200（默认 100）。
  // 旧校验按 0.3–3 的倍率写，导致真实配置包（scale=100）被整体拒绝、桌面端静默回落默认值。
  if (p.scale != null && (!Number.isInteger(p.scale) || p.scale < 60 || p.scale > 200)) return "config.scale out of range";
  if (p.warningSpeed != null && (typeof p.warningSpeed !== "number" || p.warningSpeed <= 0)) return "config.warningSpeed invalid";
  if (p.termStart != null && p.termStart !== "" && (typeof p.termStart !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(p.termStart))) return "config.termStart invalid";
  if (p.layout != null) {
    if (typeof p.layout !== "object") return "config.layout is not an object";
    for (const k of Object.keys(p.layout)) {
      const v = p.layout[k];
      if (v != null && (typeof v !== "object" || typeof v.x !== "number" || typeof v.y !== "number")) return `config.layout.${k} invalid`;
    }
  }
  return null;
}

/** 校验天气 payload（只要求是对象；字段缺失时可渲染占位） */
export function validateWeatherPayload(p: any): string | null {
  if (!p || typeof p !== "object") return "weather payload is not an object";
  if (p.warnings != null && !Array.isArray(p.warnings)) return "weather.warnings is not an array";
  return null;
}

const VALIDATORS: Record<BoardCacheKind, (p: any) => string | null> = {
  schedule: validateSchedulePayload,
  exams: validateExamsPayload,
  config: validateConfigPayload,
  weather: validateWeatherPayload,
};

export type ParseResult<T = unknown> =
  | { ok: true; envelope: BoardCacheEnvelope<T> }
  | { ok: false; reason: "not_json" | "not_object" | "bad_schema" | "kind_mismatch" | "not_object_payload" | "invalid_payload" | "bad_meta"; detail?: string };

/**
 * 解析并校验缓存文件内容。
 *  - schemaVersion 大于当前认知 → bad_schema（视为无缓存）；
 *  - kind 不符 → kind_mismatch；
 *  - 结构/时间/载荷非法 → invalid_payload。
 * 只要返回 ok:false，调用方应回退到 .bak 或当作无缓存，绝不能把坏数据再写回去。
 */
export function parseEnvelope<T = unknown>(kind: BoardCacheKind, raw: string | object): ParseResult<T> {
  let obj: any = raw;
  if (typeof raw === "string") {
    try {
      obj = JSON.parse(raw);
    } catch {
      return { ok: false, reason: "not_json" };
    }
  }
  if (!obj || typeof obj !== "object" || Array.isArray(obj)) return { ok: false, reason: "not_object" };
  if (typeof obj.schemaVersion !== "number" || obj.schemaVersion < 1 || obj.schemaVersion > BOARD_CACHE_SCHEMA_VERSION) {
    return { ok: false, reason: "bad_schema" };
  }
  if (obj.kind !== kind) return { ok: false, reason: "kind_mismatch" };
  if (typeof obj.fetchedAt !== "string" || Number.isNaN(Date.parse(obj.fetchedAt))) return { ok: false, reason: "bad_meta", detail: "fetchedAt" };
  if (obj.serverUpdatedAt != null && (typeof obj.serverUpdatedAt !== "string" || Number.isNaN(Date.parse(obj.serverUpdatedAt)))) {
    return { ok: false, reason: "bad_meta", detail: "serverUpdatedAt" };
  }
  if (obj.revision != null && !(typeof obj.revision === "number" || typeof obj.revision === "string")) return { ok: false, reason: "bad_meta", detail: "revision" };
  if (!("payload" in obj) || obj.payload == null || typeof obj.payload !== "object") return { ok: false, reason: "not_object_payload" };
  const bad = VALIDATORS[kind](obj.payload);
  if (bad) return { ok: false, reason: "invalid_payload", detail: bad };
  return { ok: true, envelope: obj as BoardCacheEnvelope<T> };
}

/**
 * 读取一串候选原文（target → .bak），返回第一条能通过校验的信封。
 * 用来做「target 损坏就回退 .bak，仍失败就当无缓存」的降级。
 */
export function parseFirstValid<T = unknown>(kind: BoardCacheKind, raws: (string | null | undefined)[]): BoardCacheEnvelope<T> | null {
  for (const raw of raws || []) {
    if (!raw) continue;
    const r = parseEnvelope<T>(kind, raw);
    if (r.ok) return r.envelope;
  }
  return null;
}
