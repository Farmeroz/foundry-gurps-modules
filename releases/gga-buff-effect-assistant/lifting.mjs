// GURPS 4e B15, B17, B65 and B353. Keep the sheet's weight notation.
import { mods } from "./lifecycle.mjs";
export function basicLift(st) {
  const pounds = (st * st) / 5;
  return pounds >= 10 ? Math.round(pounds) : pounds;
}
const factors = {
  basiclift: 1,
  onehandedlift: 2,
  twohandedlift: 8,
  shove: 12,
  runningshove: 24,
  carryonback: 15,
  shiftslightly: 50,
};
const limits = [1, 2, 3, 6, 10];
function parse(raw) {
  const m =
    /^\s*(\d+(?:,\d{3})*(?:\.\d+)?)(\s*(?:lbs?\.?|pounds?|kg|kgs|kilograms?)?)\s*$/i.exec(
      String(raw),
    );
  if (!m) return null;
  const suffix = m[2],
    value = Number(m[1].replaceAll(",", ""));
  return {
    value,
    unit: !suffix.trim() ? "" : /k/i.test(suffix) ? "kg" : "lb",
    format: (n) =>
      typeof raw === "number" ? n : String(+n.toFixed(4)) + suffix,
  };
}
const close = (a, b) => Math.abs(a - b) < 0.00001;
export function lifting(s, state, result) {
  let strength = 0,
    flat = 0;
  for (const e of result.effects)
    for (const m of mods(e)) {
      if (m.stat === "Lifting ST" || (m.stat === "ST" && e.cascade !== false))
        strength += m.change;
      if (m.stat === "Basic Lift") flat += m.change;
    }
  if (!strength && !flat) return;
  const lm = s.liftingmoving,
    enc = Object.values(s.encumbrance || {});
  const src = parse(lm?.basiclift ?? s.basiclift ?? enc[0]?.weight);
  const warn = (msg) => result.warnings.push("Basic Lift: " + msg);
  if (!src?.value) {
    if (
      lm ||
      enc.length ||
      result.effects
        .flatMap(mods)
        .some((m) => ["Basic Lift", "Lifting ST"].includes(m.stat))
    )
      warn("missing or unsupported units");
    return;
  }
  const st = Number(s.attributes.ST.value),
    imported = Number(s.attributes.ST.import || st);
  const base = Number(state.liftBase || imported);
  const unit = src.unit || parse(enc[0]?.weight)?.unit || "lb";
  const divisor = unit === "kg" ? 2 : 1;
  const current = base + st - imported + strength;
  if (
    strength &&
    (!Number.isInteger(current) || current < 1 || current > 100)
  ) {
    result.outOfRange = true;
    warn("lifting ST outside 1–100");
    return;
  }
  if (strength && !close(src.value, basicLift(base) / divisor)) {
    warn("check Base lifting ST or custom progression");
    return;
  }
  const value = (strength ? basicLift(current) / divisor : src.value) + flat;
  if (value <= 0) {
    result.outOfRange = true;
    warn("lift must stay positive");
    return;
  }
  const edits = [];
  function adjust(obj, k, multiplier) {
    const p = parse(obj?.[k]);
    if (
      !p ||
      (p.unit && p.unit !== unit) ||
      !close(p.value, src.value * multiplier)
    )
      return false;
    edits.push([obj, k, p.format(value * multiplier)]);
    return true;
  }
  for (const [k, f] of Object.entries(factors)) {
    if (lm?.[k] != null && lm[k] !== "" && !adjust(lm, k, f))
      warn(k + " unchanged (custom value)");
  }
  if (s.basiclift != null) adjust(s, "basiclift", 1);
  const bands = [];
  for (const [i, row] of enc.entries()) {
    const n = Number(row.level ?? i);
    if (
      !Number.isInteger(n) ||
      n < 0 ||
      n > 4 ||
      bands.includes(n) ||
      !adjust(row, "weight", limits[n])
    ) {
      warn("nonstandard load limits, lifting values unchanged");
      return;
    }
    bands.push(n);
  }
  result.edits.push(...edits);
  result.lift = { value, unit, thresholds: bands.length === 5 };
  if (enc.length && bands.length !== 5) warn("incomplete encumbrance table");
}
// Use the native weight already summed by GGA, including the world's equipment settings.
export function recheck(actor, result, undo) {
  if (!result.lift?.thresholds || typeof actor.checkEncumbance !== "function")
    return;
  const s = actor.system,
    weight = s.eqtsummary?.eqtlbs;
  if (weight == null || !Number.isFinite(Number(weight))) return;
  if (!globalThis.game?.settings?.get("gurps", "automatic-encumbrance")) return;
  const fields = Object.values(s.encumbrance).map((row) => [row, "current"]);
  for (const key of ["currentmove", "currentdodge", "currentsprint"])
    fields.push([s, key]);
  const before = fields.map(([obj, k]) => [
    obj,
    k,
    obj[k],
    !Object.hasOwn(obj, k),
  ]);
  try {
    actor.checkEncumbance(Number(weight));
  } finally {
    for (const [obj, k, v, absent] of before)
      if (v !== obj[k] || absent !== !Object.hasOwn(obj, k))
        undo.push([obj, k, v, obj[k], absent]);
  }
  if (Number(weight) > result.lift.value * 10)
    result.warnings.push("Above Extra-Heavy. Check movement manually.");
}
