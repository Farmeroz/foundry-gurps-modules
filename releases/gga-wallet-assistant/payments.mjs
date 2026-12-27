import { qty } from "./currencies.mjs";
function requireIt(ok, msg) {
  if (!ok) throw Error(msg);
}
function gcd(a, b) {
  while (b) [a, b] = [b, a % b];
  return a;
}
function fraction(value) {
  const decimal = (s) => {
    requireIt(
      /^\d{1,16}(\.\d{1,15})?$/.test(s),
      "Enter a positive decimal or fraction.",
    );
    const [a, b = ""] = s.split(".");
    return [BigInt(a + b), 10n ** BigInt(b.length)];
  };
  const p = String(value).trim().split("/");
  requireIt(p.length <= 2, "Use one fraction.");
  const [n, d] = decimal(p[0]),
    [a, b] = decimal(p[1] ?? "1");
  requireIt(a > 0n, "Cannot divide by zero.");
  const g = gcd(n * b, d * a);
  return [(n * b) / g, (d * a) / g];
}
// Input supports absolute amounts and signed relative adjustments. No code evaluation.
export function arithmetic(input, current = 0, precision = 2) {
  const s = String(input).trim().replaceAll(" ", "");
  requireIt(
    s.length <= 64 && /^[+-]?\d+(\.\d+)?([*]\d+(\.\d+)?)*$/.test(s),
    "Enter a number, +5, -2, or +3*10.",
  );
  const scale = 10n ** BigInt(precision);
  let n = scale,
    d = 1n;
  for (const term of s.replace(/^[+-]/, "").split("*")) {
    const [a, b] = fraction(term);
    n *= a;
    d *= b;
  }
  requireIt(n % d === 0n, "Too many decimal places.");
  const delta = n / d;
  const result = /^[+-]/.test(s)
    ? BigInt(Math.round(current * Number(scale))) +
      (s[0] === "-" ? -delta : delta)
    : delta;
  requireIt(
    result >= 0n && result <= 1000000000000000n,
    "Result outside wallet limits.",
  );
  return precision
    ? result / scale + "." + String(result % scale).padStart(precision, "0")
    : String(result);
}
export function ready(s, v, i) {
  const e = v.stacks[i],
    l = s.links[i];
  return !!(
    e &&
    l &&
    e.cost > 0 &&
    (l.last === undefined || l.last === e.count)
  );
}
function row(s, v, i) {
  requireIt(ready(s, v, i), "Review the selected equipment before continuing.");
  const e = v.stacks[i],
    l = s.links[i],
    d = l.unit;
  const [n, b] = fraction(d?.rate ?? e.cost);
  const scale = 10 ** (d?.precision ?? 0);
  const count = Math.round(e.count * scale);
  requireIt(
    e.count <= 1e9 && Number.isSafeInteger(count) && count / scale === e.count,
    "Unsupported quantity.",
  );
  return {
    i,
    e,
    l,
    d,
    n,
    b: b * BigInt(scale),
    scale,
    count: BigInt(count),
    cap: BigInt(scale) * 1000000000n,
  };
}
const min = (a, b) => (a < b ? a : b);
const max = (a, b) => (a > b ? a : b);
const floor = (n, d) => (n >= 0n ? n / d : -((-n + d - 1n) / d));
// Signed tender counts. Negative quantities represent returned change.
// Search high values first. Bounds and suffix gcd skip impossible branches.
function solve(rows, target, kind) {
  const abstract = kind === "Abstract",
    change = kind === "Standard";
  const lows = rows.map((r) => (change ? r.count - r.cap : 0n));
  const highs = rows.map((r) => (abstract ? r.cap : r.count));
  const end = rows.length,
    g = [...Array(end + 1).fill(0n)],
    low = g.slice(),
    high = g.slice();
  for (let i = end - 1; i >= 0; i--) {
    const w = rows[i].w;
    g[i] = gcd(w, g[i + 1]);
    low[i] = low[i + 1] + w * lows[i];
    high[i] = high[i + 1] + w * highs[i];
  }
  let budget = 75000,
    best = null,
    score = null;
  const path = [];
  function visit(i, left, paid) {
    if (--budget < 0) return;
    if (i === end) {
      if (left === 0n && (score === null || paid < score)) {
        best = path.slice();
        score = paid;
      }
      return;
    }
    if (
      left < low[i] ||
      left > high[i] ||
      left % g[i] ||
      (score !== null && paid + max(left, 0n) >= score)
    )
      return;
    const w = rows[i].w;
    let hi = min(highs[i], floor(left - low[i + 1], w)),
      lo = max(lows[i], -floor(high[i + 1] - left, w));
    if (hi < lo) return;
    const pivot = min(hi, max(lo, floor(left, w)));
    for (let k = 0n; pivot - k >= lo || pivot + k <= hi; k++) {
      if (--budget < 0) return;
      for (const x of k ? [pivot + k, pivot - k] : [pivot]) {
        if (x < lo || x > hi) continue;
        path[i] = x;
        visit(i + 1, left - x * w, paid + max(0n, x * w));
        if (best && (!change || score === target)) return;
      }
    }
  }
  visit(0, target, 0n);
  requireIt(
    best || budget >= 0,
    "Too many combinations. Select fewer denominations or a smaller amount.",
  );
  return best;
}
export function plan(s, v, op) {
  const { action } = op;
  let rows, delta;
  if (action === "Pay") {
    requireIt(
      ["Strict", "Standard", "Abstract"].includes(op.mode),
      "Select a payment mode.",
    );
    const [n, b] = fraction(op.value);
    requireIt(
      n > 0n && n <= 1000000000000n * b,
      "Enter a positive price within wallet limits.",
    );
    requireIt(
      op.indices.length > 0 &&
        op.indices.length <= 24 &&
        new Set(op.indices).size === op.indices.length,
      "Choose 1–24 distinct stacks.",
    );
    rows = op.indices.map((i) => row(s, v, i));
    requireIt(
      rows.every(
        (r) =>
          r.e.carried &&
          r.l.available &&
          r.d &&
          r.d.system === rows[0].d.system,
      ),
      "Choose available, carried denominations from one currency.",
    );
    const common = rows.reduce((a, r) => (a / gcd(a, r.b)) * r.b, b);
    for (const r of rows) r.w = r.n * (common / r.b);
    rows.sort((a, b) => (a.w === b.w ? 0 : a.w > b.w ? -1 : 1));
    const price = n * (common / b),
      total = rows.reduce((a, r) => a + r.count * r.w, 0n);
    requireIt(total >= price, "Insufficient funds in the selected stacks.");
    const abstract = op.mode === "Abstract";
    const result = abstract
      ? solve(rows, total - price, "Abstract")
      : (solve(rows, price, "Strict") ??
        (op.mode === "Standard" ? solve(rows, price, "Standard") : null));
    requireIt(
      result,
      "Cannot make this amount exactly. Check the selected stacks and change options.",
    );
    delta = result.map((x, i) => (abstract ? x - rows[i].count : -x));
    requireIt(
      rows.reduce((a, r, i) => a + delta[i] * r.w, price) === 0n,
      "Payment does not balance.",
    );
  } else {
    requireIt(
      ["Exchange", "Transfer"].includes(action) && op.from !== op.to,
      "Choose two different stacks.",
    );
    const a = row(s, v, op.from),
      b = row(s, v, op.to);
    rows = [a, b];
    if (action === "Transfer") {
      requireIt(
        (!a.d &&
          !b.d &&
          a.e.cost === b.e.cost &&
          a.e.weight === b.e.weight &&
          a.e.leaf === b.e.leaf) ||
          (a.d &&
            a.d.id === b.d?.id &&
            a.e.cost === b.e.cost &&
            a.e.weight === b.e.weight),
        "Transfer requires matching denominations and unit weights.",
      );
    } else
      requireIt(
        a.e.carried && a.l.available && b.e.carried && b.l.available,
        "Exchange requires two available carried stacks.",
      );
    const count = BigInt(Math.round(qty(op.value, a.d?.precision) * a.scale));
    requireIt(count > 0n && count <= a.count, "Check the source quantity.");
    const give = count * a.n * b.b,
      divisor = b.n * a.b;
    requireIt(
      give % divisor === 0n,
      "This exchange would round the received quantity. Choose a different amount.",
    );
    delta = [-count, give / divisor];
  }
  const changes = rows.flatMap((r, i) => {
    const next = r.count + delta[i];
    requireIt(next >= 0n && next <= r.cap, "Result outside equipment limits.");
    return delta[i]
      ? [{ index: r.i, before: r.e, after: Number(next) / r.scale }]
      : [];
  });
  requireIt(changes.length, "No quantities would change.");
  return {
    label: action === "Pay" ? op.mode + " payment · $" + op.value : action,
    changes,
  };
}
export function summary(changes) {
  let give = 0,
    receive = 0,
    weight = 0;
  for (const { before: e, after } of changes) {
    const delta = after - e.count;
    if (delta < 0) give -= delta * e.cost;
    else receive += delta * e.cost;
    if (e.carried) weight += delta * e.weight;
  }
  return { give, receive, weight, net: give - receive };
}
