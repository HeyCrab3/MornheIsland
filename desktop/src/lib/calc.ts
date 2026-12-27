// （2026-12-25 23:12）看板「计算器」小组件的表达式求值器。
// 纯函数、不依赖 eval / Function：分词 + 递归下降解析，支持 + − × ÷、括号、小数与百分号，
// 乘除优先于加减，一元负号与 + 号也可用。错误码由调用方翻译成各语言的提示。

export interface CalcEvalResult {
  ok: boolean;
  value?: number;
  /** "div0" | "syntax" */
  error?: string;
}

type Tok =
  | { t: "num"; v: number }
  | { t: "op"; v: "+" | "-" | "×" | "÷" }
  | { t: "pct" }
  | { t: "(" }
  | { t: ")" };

const OP_ALIAS: Record<string, "+" | "-" | "×" | "÷"> = {
  "+": "+",
  "-": "-",
  "−": "-",
  "×": "×",
  "*": "×",
  "÷": "÷",
  "/": "÷",
};

function tokenize(src: string): Tok[] | string {
  const out: Tok[] = [];
  let i = 0;
  const n = src.length;
  while (i < n) {
    const ch = src[i];
    if (ch === " " || ch === "\u00a0") {
      i++;
      continue;
    }
    if (/[0-9.]/.test(ch)) {
      let j = i;
      while (j < n && /[0-9.]/.test(src[j])) j++;
      const s = src.slice(i, j);
      if (!/^(\d+\.?\d*|\.\d+)$/.test(s)) return "syntax";
      out.push({ t: "num", v: Number(s) });
      i = j;
      continue;
    }
    const op = OP_ALIAS[ch];
    if (op) {
      out.push({ t: "op", v: op });
      i++;
      continue;
    }
    if (ch === "(" || ch === ")") {
      out.push({ t: ch });
      i++;
      continue;
    }
    if (ch === "%") {
      out.push({ t: "pct" });
      i++;
      continue;
    }
    return "syntax";
  }
  return out;
}

/** 求值：返回数值或错误码（"div0" 除零 / "syntax" 语法错误 / 空串） */
export function evaluateExpression(src: string): CalcEvalResult {
  let toks: Tok[] | string;
  try {
    toks = tokenize(String(src ?? ""));
  } catch {
    return { ok: false, error: "syntax" };
  }
  if (typeof toks === "string") return { ok: false, error: toks };
  if (!toks.length) return { ok: false, error: "" };

  let p = 0;
  const peek = (): Tok | undefined => toks[p];

  function factor(): number {
    const tk = peek();
    if (!tk) throw new Error("syntax");
    if (tk.t === "op" && tk.v === "-") {
      p++;
      return -factor();
    }
    if (tk.t === "op" && tk.v === "+") {
      p++;
      return factor();
    }
    if (tk.t === "num") {
      p++;
      let v = tk.v;
      while (peek() && (peek() as Tok).t === "pct") {
        p++;
        v /= 100;
      }
      return v;
    }
    if (tk.t === "(") {
      p++;
      const v = expr();
      const cl = peek();
      if (!cl || cl.t !== ")") throw new Error("syntax");
      p++;
      return v;
    }
    throw new Error("syntax");
  }

  function term(): number {
    let v = factor();
    for (;;) {
      const tk = peek();
      if (tk && tk.t === "op" && (tk.v === "×" || tk.v === "÷")) {
        p++;
        const r = factor();
        if (tk.v === "÷") {
          if (r === 0) throw new Error("div0");
          v /= r;
        } else {
          v *= r;
        }
      } else break;
    }
    return v;
  }

  function expr(): number {
    let v = term();
    for (;;) {
      const tk = peek();
      if (tk && tk.t === "op" && (tk.v === "+" || tk.v === "-")) {
        p++;
        const r = term();
        v = tk.v === "+" ? v + r : v - r;
      } else break;
    }
    return v;
  }

  try {
    const v = expr();
    if (p < toks.length) return { ok: false, error: "syntax" };
    if (!Number.isFinite(v)) return { ok: false, error: "syntax" };
    return { ok: true, value: v };
  } catch (e) {
    const m = (e as Error).message;
    return { ok: false, error: m === "div0" ? "div0" : "syntax" };
  }
}

/** 结果格式化：压掉浮点尾巴（0.1+0.2 → 0.3），极大数用科学计数法 */
export function formatCalcNumber(v: number): string {
  if (!Number.isFinite(v)) return "—";
  const r = Math.abs(v) < 1e-12 ? 0 : v;
  const s = String(Number(r.toPrecision(12)));
  if (s.length > 16 || s.includes("e")) return String(Number(r.toPrecision(9)));
  return s;
}

export interface CalcState {
  /** 当前键入的表达式（显示在副行） */
  expr: string;
  /** 主显示（大号）：正在输入时与 expr 一致；按 = 后是结果 */
  disp: string;
  /** 刚按过 =：此时输入数字会重新开始，输入运算符则接在结果后面 */
  done: boolean;
  /** 结果行是否处于计算后的状态（用于副行显示 result 回显） */
  error?: string;
}

export function newCalcState(): CalcState {
  return { expr: "", disp: "0", done: false };
}

const OPS = ["+", "−", "×", "÷"] as const;

/** 计算器按键：key 是按钮值："0"–"9" "." "+" "−" "×" "÷" "(" ")" "%" "ac" "del" "=" */
export function calcPress(st: CalcState, key: string): CalcState {
  const s: CalcState = { expr: st.expr, disp: st.disp, done: st.done };
  delete s.error;
  const has = s.expr.length > 0;
  const last = has ? s.expr[s.expr.length - 1] : "";
  const isOp = (c: string) => (OPS as readonly string[]).includes(c);
  const digitLike = /[0-9.]/.test(key) && key.length === 1;

  if (key === "ac") {
    return { expr: "", disp: "0", done: false };
  }
  if (key === "del") {
    if (s.done) return { ...newCalcState() };
    const e = s.expr.slice(0, -1);
    return { expr: e, disp: e || "0", done: false };
  }
  if (key === "=") {
    if (!has) return s;
    const r = evaluateExpression(s.expr);
    if (!r.ok) return { expr: s.expr, disp: s.disp, done: false, error: r.error || "syntax" };
    const out = formatCalcNumber(r.value as number);
    return { expr: out, disp: out, done: true };
  }
  // 数字与小数点
  if (digitLike) {
    if (s.done) return { expr: key === "." ? "0." : key, disp: key === "." ? "0." : key, done: false };
    if (key === ".") {
      // 当前数字里已有小数点则忽略
      let i = s.expr.length - 1;
      while (i >= 0 && /[0-9.]/.test(s.expr[i])) {
        if (s.expr[i] === ".") return s;
        i--;
      }
      if (!has || isOp(last) || last === "(") {
        return { expr: s.expr + "0.", disp: s.expr + "0.", done: false };
      }
      return { expr: s.expr + ".", disp: s.expr + ".", done: false };
    }
    const e = s.expr + key;
    return { expr: e, disp: e, done: false };
  }
  if (isOp(key)) {
    // 刚算完：结果接着算
    if (s.done) return { expr: s.expr + key, disp: s.expr + key, done: false };
    if (!has) return key === "−" ? { expr: "−", disp: "−", done: false } : s;
    if (isOp(last)) return { expr: s.expr.slice(0, -1) + key, disp: s.expr.slice(0, -1) + key, done: false };
    if (last === "(") return s;
    if (last === ".") return { expr: s.expr.slice(0, -1) + key, disp: s.expr.slice(0, -1) + key, done: false };
    return { expr: s.expr + key, disp: s.expr + key, done: false };
  }
  if (key === "(") {
    if (s.done) return { expr: "(", disp: "(", done: false };
    if (has && (last === ")" || /[0-9.%]/.test(last))) return s;
    const e = s.expr + "(";
    return { expr: e, disp: e, done: false };
  }
  if (key === ")") {
    if (!has || s.done) return s;
    const open = (s.expr.match(/\(/g) || []).length;
    const close = (s.expr.match(/\)/g) || []).length;
    if (open <= close) return s;
    if (last === "(" || isOp(last)) return s;
    const e = s.expr + ")";
    return { expr: e, disp: e, done: false };
  }
  if (key === "%") {
    if (!has || s.done) return s;
    if (!/[0-9)]/.test(last)) return s;
    const e = s.expr + "%";
    return { expr: e, disp: e, done: false };
  }
  return s;
}

/** 「±」：把表达式末尾当前这个数字取反（没有数字时插入 −） */
export function calcToggleSign(st: CalcState): CalcState {
  if (st.done) {
    return st.expr.startsWith("-") ? { expr: st.expr.slice(1), disp: st.expr.slice(1), done: false } : { expr: "-" + st.expr, disp: "-" + st.expr, done: false };
  }
  const m = st.expr.match(/(\d+\.?\d*|\.\d+)$/);
  if (!m || m.index === undefined) return calcPress(st, "−");
  const head = st.expr.slice(0, m.index);
  const num = m[0];
  if (head.endsWith("-") || head.endsWith("−")) {
    const e = head.slice(0, -1) + num;
    return { expr: e, disp: e, done: false };
  }
  const e = head + "-" + num;
  return { expr: e, disp: e, done: false };
}
