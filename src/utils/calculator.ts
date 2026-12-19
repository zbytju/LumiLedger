/**
 * Safe recursive-descent arithmetic expression evaluator for the built-in ledger calculator.
 * Supports +, -, *, /, ×, ÷, unary minus, and parentheses without using eval().
 */
export function evaluateExpression(rawExpr: string): number | null {
  const s = rawExpr
    .replace(/×/g, '*')
    .replace(/÷/g, '/')
    .replace(/\s+/g, '');

  if (!s) return null;

  let pos = 0;

  const parseAddSub = (): number => {
    let lhs = parseMulDiv();
    while (pos < s.length && (s[pos] === '+' || s[pos] === '-')) {
      const op = s[pos++];
      if (pos >= s.length) break;
      const rhs = parseMulDiv();
      lhs = op === '+' ? lhs + rhs : lhs - rhs;
    }
    return lhs;
  };

  const parseMulDiv = (): number => {
    let lhs = parseUnary();
    while (pos < s.length && (s[pos] === '*' || s[pos] === '/')) {
      const op = s[pos++];
      if (pos >= s.length) break;
      const rhs = parseUnary();
      if (op === '*') lhs *= rhs;
      else lhs = rhs === 0 ? 0 : lhs / rhs;
    }
    return lhs;
  };

  const parseUnary = (): number => {
    if (pos < s.length && s[pos] === '-') {
      pos++;
      return -parseUnary();
    }
    if (pos < s.length && s[pos] === '+') {
      pos++;
      return parseUnary();
    }
    return parsePrimary();
  };

  const parsePrimary = (): number => {
    if (pos < s.length && s[pos] === '(') {
      pos++;
      const val = parseAddSub();
      if (pos < s.length && s[pos] === ')') pos++;
      return val;
    }
    const start = pos;
    let seenDot = false;
    while (pos < s.length) {
      const ch = s[pos];
      if (ch >= '0' && ch <= '9') pos++;
      else if (ch === '.' && !seenDot) {
        seenDot = true;
        pos++;
      } else {
        break;
      }
    }
    if (pos === start) return 0;
    const num = Number(s.slice(start, pos));
    return Number.isFinite(num) ? num : 0;
  };

  const result = parseAddSub();
  if (!Number.isFinite(result)) return null;
  return Math.round(result * 100) / 100;
}

export function formatMoney(amount: number, currency = '¥', hide = false): string {
  if (hide) return `${currency} ****`;
  const abs = Math.abs(amount);
  const formatted = abs.toLocaleString('zh-CN', {
    minimumFractionDigits: abs % 1 === 0 ? 0 : 2,
    maximumFractionDigits: 2,
  });
  return amount < 0 ? `-${currency}${formatted}` : `${currency}${formatted}`;
}
