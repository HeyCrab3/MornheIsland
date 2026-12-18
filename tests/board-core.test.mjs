//（2026-12-19 03:20）board-core 纯函数单测（P1.3）。
// 运行：cd board-core && npm test   或   node --test tests/board-core.test.mjs
// 用 Node 24 的 stripTypeScriptTypes 直接执行 src/*.ts 源码（与仓库现有测试同风格），不依赖任何构建产物。
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { stripTypeScriptTypes } from 'node:module';
import assert from 'node:assert/strict';
import test from 'node:test';

const srcDir = path.resolve(import.meta.dirname, '..', 'board-core', 'src');

function loadCore() {
  let combined = '';
  for (const name of ['schedule', 'weather', 'envelope']) {
    let code = fs.readFileSync(path.join(srcDir, `${name}.ts`), 'utf8');
    // 去掉模块语法（单文件合并后无需 import/export）
    code = code.replace(/^import\s[\s\S]*?from\s+["'][^"']+["'];?\s*$/gm, '');
    code = code.replace(/^export\s+(?=function|const|let|var|class|async)/gm, '');
    code = code.replace(/^export\s+type\s+/gm, 'type ').replace(/^export\s+interface\s+/gm, 'interface ');
    combined += '\n' + code;
  }
  // 用 new Function 在同一 realm 里执行（vm 跨 realm 的 Object 原型不同，deepStrictEqual 会误报）
  const factory = new Function(
    `${stripTypeScriptTypes(combined)}\nreturn { pad2, ymd, currentWeek, toMin, todayEntries, examsForDay, effectiveEntries, currentEntry, nextEntry, entryProgress, remainingMinutes, entryKind, currentMainText, nextMainText, weekDivMatches, weatherEmoji, warningItems, warningLoop, warningTotalChars, warningScrollSeconds, BOARD_CACHE_SCHEMA_VERSION, makeEnvelope, isClockTime, validateSchedulePayload, validateExamsPayload, validateConfigPayload, validateWeatherPayload, parseEnvelope, parseFirstValid };`,
  );
  return factory();
}
const C = loadCore();

// ---------- schedule ----------
test('ymd / pad2 use local date, not UTC', () => {
  assert.equal(C.pad2(7), '07');
  assert.equal(C.ymd(new Date(2026, 0, 5, 23, 30)), '2026-01-05');
  assert.equal(C.ymd(new Date(2026, 11, 31, 0, 5)), '2026-12-31');
});

test('currentWeek: before termStart → null, day 1 → week 1, +7 days → week 2', () => {
  assert.equal(C.currentWeek(null, new Date(2026, 8, 1)), null);
  assert.equal(C.currentWeek('not-a-date', new Date(2026, 8, 1)), null);
  assert.equal(C.currentWeek('2026-09-01', new Date(2026, 7, 31, 23, 59)), null);
  assert.equal(C.currentWeek('2026-09-01', new Date(2026, 8, 1, 0, 0)), 1);
  assert.equal(C.currentWeek('2026-09-01', new Date(2026, 8, 7, 23, 59)), 1);
  assert.equal(C.currentWeek('2026-09-01', new Date(2026, 8, 8, 0, 0)), 2);
  assert.equal(C.currentWeek('2026-09-01', new Date(2026, 8, 22)), 4);
});

test('toMin parses HH:MM', () => {
  assert.equal(C.toMin('08:00'), 480);
  assert.equal(C.toMin('08:45'), 525);
  assert.equal(C.toMin('23:59'), 1439);
});

const mkDay = (weekDays, weekDiv, weeks, entries) => ({ weekDays, weekDiv, weeks, entries });
const e = (start, end, type = 'class', subject = '', name = '') => ({ start, end, type, subject, name });

test('todayEntries: weekday match + weekDiv parity (odd/even) + fallback to weeks[] + dedupe + sort', () => {
  const board = {
    days: [
      mkDay([1, 3], 0, undefined, [e('08:00', '08:45', 'class', '数学'), e('09:00', '09:45', 'class', '语文')]),
      mkDay([1], 1, undefined, [e('08:00', '08:45', 'class', '数学'), e('10:00', '10:45', 'class', '物理')]), // odd week only
      mkDay([1], 2, undefined, [e('08:00', '08:45', 'class', '数学'), e('11:00', '11:45', 'class', '化学')]), // even week only
      mkDay([1], null, [2, 4], [e('13:00', '13:45', 'class', '历史')]), // legacy weeks[]
      mkDay([2], 0, undefined, [e('08:00', '08:45', 'class', '数学')]), // wrong weekday
    ],
  };
  // week 1（单周）：odd div 命中，even div 跳过；legacy weeks 不含 1 跳过；重复的 08:00 去重
  const w1 = C.todayEntries(board, 1, 1);
  assert.deepEqual(w1.map((x) => x.subject), ['数学', '语文', '物理']);
  // week 2（双周）：even div 命中
  const w2 = C.todayEntries(board, 1, 2);
  assert.deepEqual(w2.map((x) => x.subject), ['数学', '语文', '化学', '历史']);
  // week 4：legacy 命中；无 weekDiv 时回退 weeks
  const w4 = C.todayEntries(board, 1, 4);
  assert.deepEqual(w4.map((x) => x.subject), ['数学', '语文', '化学', '历史']);
  // 无周次信息：不做周次过滤，只去重 + 排序
  const wNull = C.todayEntries(board, 1, null);
  assert.deepEqual(wNull.map((x) => x.subject), ['数学', '语文', '物理', '化学', '历史']);
  assert.deepEqual(C.todayEntries(null, 1, 1), []);
  assert.deepEqual(C.todayEntries({}, 1, 1), []);
});

test('examsForDay: filters by date and validity, marks isExam, sorts by start', () => {
  const exams = [
    { date: '2026-06-07', start: '10:30', end: '12:00', subject: '物理' },
    { date: '2026-06-07', start: '08:00', end: '09:30', subject: '语文' },
    { date: '2026-06-08', start: '08:00', end: '09:30', subject: '数学' },
    { date: '2026-06-07', start: '14:00', end: '13:00', subject: '坏数据' },
    { date: '2026-06-07', start: '15:00', end: '16:00', subject: '' },
  ];
  const out = C.examsForDay(exams, '2026-06-07', '考试');
  assert.deepEqual(out.map((x) => x.subject), ['语文', '物理']);
  assert.equal(out[0].isExam, true);
  assert.equal(out[0].type, 'exam');
  assert.equal(out[0].name, '考试');
  assert.equal(out[0].teacher, null);
  assert.deepEqual(C.examsForDay(null, '2026-06-07', '考试'), []);
});

test('effectiveEntries: exam overrides overlapping standard slots; others kept and sorted', () => {
  const std = [
    e('07:30', '08:00', 'class', '早读'),
    e('08:00', '09:30', 'class', '数学'), // 与语文考试完全重叠 → 丢
    e('10:30', '12:00', 'class', '物理'), // 与物理考试完全相同 → 丢
    e('14:00', '15:00', 'class', '班会'), // 不重叠 → 保留
    e('15:30', '16:30', 'activity', '社团'),
  ];
  const exams = C.examsForDay(
    [
      { date: '2026-06-07', start: '08:00', end: '09:30', subject: '语文' },
      { date: '2026-06-07', start: '10:00', end: '11:30', subject: '物理' }, // 部分重叠（10:30–11:30）→ std 整条丢
    ],
    '2026-06-07',
    '考试',
  );
  const eff = C.effectiveEntries(std, exams);
  assert.deepEqual(eff.map((x) => `${x.subject}:${x.start}-${x.end}`), [
    '早读:07:30-08:00',
    '语文:08:00-09:30',
    '物理:10:00-11:30',
    '班会:14:00-15:00',
    '社团:15:30-16:30',
  ]);
  // 不修改入参
  assert.equal(std.length, 5);
  // 无考试原样返回
  const same = C.effectiveEntries(std, []);
  assert.equal(same, std);
});

test('currentEntry / nextEntry / entryProgress / remainingMinutes', () => {
  const entries = [e('08:00', '08:45', 'class', '数学'), e('08:55', '09:40', 'class', '语文'), e('09:40', '10:10', 'break', '', '大课间')];
  assert.equal(C.currentEntry(entries, '07:59'), null);
  assert.equal(C.currentEntry(entries, '08:00').subject, '数学');
  assert.equal(C.currentEntry(entries, '08:44').subject, '数学');
  assert.equal(C.currentEntry(entries, '08:45'), null); // 结束边界不含
  assert.equal(C.currentEntry(entries, '09:00').subject, '语文');

  assert.equal(C.nextEntry(entries, '07:00').subject, '数学');
  assert.equal(C.nextEntry(entries, '08:00').subject, '语文'); // 正在上的不算下一节
  assert.equal(C.nextEntry(entries, '09:35').name, '大课间');
  assert.equal(C.nextEntry(entries, '09:40'), null); // 大课间已开始
  assert.equal(C.nextEntry(entries, '10:10'), null);

  const cur = C.currentEntry(entries, '08:15');
  assert.equal(C.entryProgress(cur, '08:00'), 0);
  assert.ok(Math.abs(C.entryProgress(cur, '08:15') - 15 / 45) < 1e-9); // 08:15 → 15/45
  assert.equal(C.entryProgress(cur, '08:45'), 1);
  assert.equal(C.entryProgress(null, '08:15'), 0);

  // 剩余分钟：08:00–08:45 的 08:15:00 → 31；08:15:30 → 30
  assert.equal(C.remainingMinutes(cur, '08:15', 0), 31);
  assert.equal(C.remainingMinutes(cur, '08:15', 30), 30);
  assert.equal(C.remainingMinutes(cur, '08:44', 0), 2);
  assert.equal(C.remainingMinutes(cur, '08:46', 0), 0); // 不为负
  assert.equal(C.remainingMinutes(null, '08:15', 0), 0);
});

test('entryKind / currentMainText / nextMainText', () => {
  assert.equal(C.entryKind(null), 'rest');
  assert.equal(C.entryKind({ type: 'exam', isExam: true, subject: '语文' }), 'exam');
  assert.equal(C.entryKind(e('08:00', '08:45', 'class', '数学')), 'class');
  assert.equal(C.entryKind(e('09:40', '10:10', 'break', '', '大课间')), 'break');
  assert.equal(C.entryKind(e('15:30', '16:30', 'activity', '', '社团')), 'activity');
  assert.equal(C.entryKind(e('00:00', '00:01', 'rest')), 'rest');

  const labels = { exam: '考试', classPeriod: '上课', break: '课间', activity: '活动', rest: '休息', nextClass: '下节' };
  const exam = C.examsForDay([{ date: '2026-06-07', start: '08:00', end: '09:30', subject: '语文' }], '2026-06-07', '考试')[0];
  assert.equal(C.currentMainText(exam, labels), '语文');
  assert.equal(C.currentMainText(e('08:00', '08:45', 'class', '数学'), labels), '数学');
  assert.equal(C.currentMainText(e('08:00', '08:45', 'class', '', '第2节'), labels), '第2节');
  assert.equal(C.currentMainText(e('08:00', '08:45', 'class'), labels), '上课');
  assert.equal(C.currentMainText(e('09:40', '10:10', 'break', '', '大课间'), labels), '大课间');
  assert.equal(C.currentMainText(e('09:40', '10:10', 'break'), labels), '课间');
  assert.equal(C.currentMainText(e('15:30', '16:30', 'activity'), labels), '活动');
  assert.equal(C.currentMainText(e('00:00', '00:01', 'rest'), labels), '休息');
  assert.equal(C.currentMainText(null, labels), '');

  assert.equal(C.nextMainText(exam, labels), '语文');
  assert.equal(C.nextMainText(e('08:00', '08:45', 'class', '数学'), labels), '数学');
  assert.equal(C.nextMainText(e('08:00', '08:45', 'class'), labels), '上课');
  assert.equal(C.nextMainText(e('09:40', '10:10', 'break', '', '大课间'), labels), '大课间');
  assert.equal(C.nextMainText(e('09:40', '10:10', 'break'), labels), '课间');
  assert.equal(C.nextMainText(e('00:00', '00:01', 'rest'), labels), '下节');
  assert.equal(C.nextMainText(null, labels), '');
});

test('weekDivMatches', () => {
  assert.equal(C.weekDivMatches(0, 1), true);
  assert.equal(C.weekDivMatches(1, 1), true);
  assert.equal(C.weekDivMatches(1, 2), false);
  assert.equal(C.weekDivMatches(2, 1), false);
  assert.equal(C.weekDivMatches(2, 2), true);
  assert.equal(C.weekDivMatches(1, null), true);
  assert.equal(C.weekDivMatches(undefined, 3), true);
});

// ---------- weather ----------
test('weatherEmoji covers QWeather code ranges', () => {
  assert.equal(C.weatherEmoji(100), '☀️');
  assert.equal(C.weatherEmoji('104'), '⛅');
  assert.equal(C.weatherEmoji(151), '🌙');
  assert.equal(C.weatherEmoji(305), '🌧');
  assert.equal(C.weatherEmoji(410), '❄️');
  assert.equal(C.weatherEmoji(502), '🌫');
  assert.equal(C.weatherEmoji(999), '🌤');
  assert.equal(C.weatherEmoji(0), '🌡');
  assert.equal(C.weatherEmoji(''), '🌡');
});

test('warningItems / warningLoop / warningTotalChars / warningScrollSeconds', () => {
  const w = { warnings: [{ title: '大风', text: '阵风 7 级' }, { title: '', text: '无标题' }, { text: '无标题2' }, { title: '寒潮', text: '降温 8 度' }] };
  const items = C.warningItems(w);
  assert.equal(items.length, 2);
  assert.deepEqual(C.warningItems(null), []);
  assert.deepEqual(C.warningItems({ warnings: 'x' }), []);
  assert.deepEqual(C.warningLoop(['a', 'b']), ['a', 'b', 'a', 'b']);
  assert.equal(C.warningTotalChars(items), (2 + 6) + (2 + 6)); // 大风(2)+阵风 7 级(6) + 寒潮(2)+降温 8 度(6)
  // 速度默认 4 字/秒；总字数 17 → 4.25 → 5 秒，但最小 24 秒
  assert.equal(C.warningScrollSeconds(items, 4), 24);
  // 长文案：总字数 1 个字，速度 10 → 1 秒 → 仍最小 24
  assert.equal(C.warningScrollSeconds([{ title: 'x', text: '' }], 10), 24);
  // 长文案：100 字，速度 2 → 50 秒
  const long = [{ title: '标'.repeat(50), text: '文'.repeat(50) }];
  assert.equal(C.warningScrollSeconds(long, 2), 50);
  // 非法速度回退 4 字/秒：100 字 → 25 秒
  assert.equal(C.warningScrollSeconds(long, 0), 25);
  assert.equal(C.warningScrollSeconds(long, 'abc'), 25);
  assert.equal(C.warningScrollSeconds([], 4), 24);
});

// ---------- envelope ----------
test('makeEnvelope fills defaults and normalizes ISO times', () => {
  const env = C.makeEnvelope('schedule', { days: [] }, { revision: 'v1', hash: 'abc', serverUpdatedAt: '2026-12-17T09:00:00+08:00' });
  assert.equal(env.schemaVersion, 1);
  assert.equal(env.kind, 'schedule');
  assert.equal(env.revision, 'v1');
  assert.equal(env.hash, 'abc');
  assert.equal(env.serverUpdatedAt, '2026-12-17T01:00:00.000Z');
  assert.ok(!Number.isNaN(Date.parse(env.fetchedAt)));
  const env2 = C.makeEnvelope('config', { theme: 'dark' }, { revision: 12, fetchedAt: new Date('2026-12-18T13:20:00Z') });
  assert.equal(env2.fetchedAt, '2026-12-18T13:20:00.000Z');
  assert.equal(env2.serverUpdatedAt, null);
  assert.equal(env2.revision, 12);
});

test('validateSchedulePayload accepts a well-formed BoardData and rejects malformed data', () => {
  const data = {
    identity: 'cls',
    className: '高一 1 班',
    days: [{ weekDays: [1], weekDiv: 0, entries: [{ name: '数学', type: 'class', start: '08:00', end: '08:45', subject: '数学' }, { name: '大课间', type: 'break', start: '09:40', end: '10:10' }] }],
  };
  assert.equal(C.validateSchedulePayload(data), null);
  assert.equal(C.validateSchedulePayload({ ...data, days: [{ weekDays: [1], entries: [] }] }), null);
  assert.match(C.validateSchedulePayload(null), /not an object/);
  assert.match(C.validateSchedulePayload({ days: 'x' }), /days/);
  assert.match(C.validateSchedulePayload({ days: [{}] }), /entries/);
  assert.match(C.validateSchedulePayload({ days: [{ entries: [{ start: '8:70', end: '09:00' }] }] }), /invalid time/);
  assert.match(C.validateSchedulePayload({ days: [{ entries: [{ start: '09:00', end: '08:00' }] }] }), /start >= end/);
  assert.match(C.validateSchedulePayload({ days: [{ entries: [{ start: '08:00', end: '08:45', name: 5 }] }] }), /name/);
});

test('validateExamsPayload / validateConfigPayload / validateWeatherPayload', () => {
  assert.equal(C.validateExamsPayload({ version: 'v1', entries: [{ date: '2026-06-07', start: '08:00', end: '09:30', subject: '语文' }] }), null);
  assert.match(C.validateExamsPayload({ entries: [{ date: '2026/06/07', start: '08:00', end: '09:30' }] }), /date/);
  assert.match(C.validateExamsPayload({ entries: [{ date: '2026-06-07', start: '09:30', end: '08:00' }] }), /start >= end/);
  assert.match(C.validateExamsPayload({ entries: 'x' }), /entries/);

  // （2026-12-19 08:26）scale 是百分比整数 60–200（与网页看板滑块/后端校验一致），不是 0.3–3 的倍率
  assert.equal(C.validateConfigPayload({ theme: 'dark', scale: 120, bgType: 'image', bgValue: '/api/v1/board/assets/abc', layout: { clock: { x: 10, y: 20 } } }), null);
  assert.equal(C.validateConfigPayload({ scale: 100 }), null);
  assert.equal(C.validateConfigPayload({ scale: 60 }), null);
  assert.equal(C.validateConfigPayload({ scale: 200 }), null);
  assert.match(C.validateConfigPayload({ scale: 1.2 }), /scale/);
  assert.match(C.validateConfigPayload({ scale: 59 }), /scale/);
  assert.match(C.validateConfigPayload({ scale: 201 }), /scale/);
  assert.match(C.validateConfigPayload({ bgValue: 'data:image/png;base64,xx' }), /data URL/);
  assert.match(C.validateConfigPayload({ bgType: 'video' }), /bgType/);
  assert.match(C.validateConfigPayload({ theme: 'blue' }), /theme/);
  assert.match(C.validateConfigPayload({ scale: 5 }), /scale/);
  assert.match(C.validateConfigPayload({ termStart: '2026/09/01' }), /termStart/);
  assert.match(C.validateConfigPayload({ layout: { clock: { x: 'a', y: 1 } } }), /layout.clock/);

  assert.equal(C.validateWeatherPayload({ now: { temp: '4' }, warnings: [] }), null);
  assert.match(C.validateWeatherPayload({ warnings: {} }), /warnings/);
  assert.match(C.validateWeatherPayload(null), /not an object/);
});

test('parseEnvelope: valid schedule passes; round-trip survives JSON', () => {
  const payload = { identity: 'c1', className: '测试班', days: [{ weekDays: [1], entries: [{ name: '数学', type: 'class', start: '08:00', end: '08:45' }] }] };
  const env = C.makeEnvelope('schedule', payload, { revision: '2026-12-18T10:00:00.000Z', hash: 'sha256:abc' });
  const r = C.parseEnvelope('schedule', JSON.stringify(env));
  assert.equal(r.ok, true);
  assert.deepEqual(r.envelope.payload, payload);
  assert.equal(r.envelope.revision, '2026-12-18T10:00:00.000Z');
  // 直接传对象也可以
  assert.equal(C.parseEnvelope('schedule', env).ok, true);
});

test('parseEnvelope rejects corrupt / unknown / mismatched / invalid caches', () => {
  const good = C.makeEnvelope('config', { theme: 'dark', scale: 1 });
  const raw = JSON.stringify(good);
  assert.deepEqual(C.parseEnvelope('config', raw.slice(0, raw.length - 5)), { ok: false, reason: 'not_json' });
  assert.equal(C.parseEnvelope('config', 'null').reason, 'not_object');
  assert.equal(C.parseEnvelope('config', '[]').reason, 'not_object');
  assert.equal(C.parseEnvelope('schedule', raw).reason, 'kind_mismatch');
  assert.equal(C.parseEnvelope('config', JSON.stringify({ ...good, schemaVersion: 2 })).reason, 'bad_schema');
  assert.equal(C.parseEnvelope('config', JSON.stringify({ ...good, schemaVersion: '1' })).reason, 'bad_schema');
  assert.equal(C.parseEnvelope('config', JSON.stringify({ ...good, fetchedAt: 'not-a-date' })).reason, 'bad_meta');
  assert.equal(C.parseEnvelope('config', JSON.stringify({ ...good, serverUpdatedAt: 'nope' })).reason, 'bad_meta');
  assert.equal(C.parseEnvelope('config', JSON.stringify({ ...good, revision: true })).reason, 'bad_meta');
  assert.equal(C.parseEnvelope('config', JSON.stringify({ ...good, payload: null })).reason, 'not_object_payload');
  const badPayload = C.parseEnvelope('config', JSON.stringify({ ...good, payload: { theme: 'neon' } }));
  assert.equal(badPayload.ok, false);
  assert.equal(badPayload.reason, 'invalid_payload');
  assert.match(badPayload.detail, /theme/);
  // 没有 payload 字段
  const noPayload = { ...good };
  delete noPayload.payload;
  assert.equal(C.parseEnvelope('config', JSON.stringify(noPayload)).reason, 'not_object_payload');
});

test('parseFirstValid: falls back to .bak when the primary cache is corrupt', () => {
  const env = C.makeEnvelope('schedule', { days: [{ weekDays: [1], entries: [{ name: 'x', start: '08:00', end: '08:45' }] }] });
  const raw = JSON.stringify(env);
  const trunc = raw.slice(0, 30);
  const picked = C.parseFirstValid('schedule', [trunc, raw]);
  assert.equal(picked && picked.payload.days.length, 1);
  assert.equal(C.parseFirstValid('schedule', [trunc, null, undefined, '{}']), null);
  assert.equal(C.parseFirstValid('schedule', [raw.slice(0, 40), raw.slice(10, 60), '']), null);
});
