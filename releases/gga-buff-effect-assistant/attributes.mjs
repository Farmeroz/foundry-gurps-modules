import { maximumNames } from "./maximum.mjs";
import { mods } from "./lifecycle.mjs";
export const stats = [
  "ST",
  "Striking ST",
  "Lifting ST",
  "Basic Lift",
  "DX",
  "IQ",
  "HT",
  ...maximumNames,
  "Maximum VR",
  "Will",
  "Per",
  "Basic Speed",
  "Basic Move",
  "Dodge",
  "Parry",
  "Block",
  "All defences",
  "Fright Check",
  "Reaction",
  "Resistance",
  "DR (all locations)",
  "All skills",
  ...["ST", "DX", "IQ", "HT", "Will", "Per"].map((k) => k + "-based skills"),
  "All spells",
  "Melee attacks",
  "Ranged attacks",
  "ST-based damage",
  "ST-based damage per die",
  "All attack damage",
  "All attack damage per die",
];
export const named = [
  "Skill",
  "Spell",
  "Attack",
  "DR at location",
  "Maximum tracker",
  "Damage",
  "Damage per die",
  "Arm ST",
  "Reaction with",
  "Resist",
];
export const validStat = (s) =>
  stats.includes(s) ||
  /^(?:Custom|Pool): [A-Za-z_][A-Za-z0-9_]{0,63}$/.test(s) ||
  (typeof s === "string" &&
    named.some(
      (n) =>
        s.startsWith(n + ": ") &&
        s.slice(n.length + 2).trim().length > 0 &&
        s.length <= 150,
    ));
export const validChange = (s, n) =>
  Number.isFinite(n) &&
  n !== 0 &&
  Math.abs(n) <= 99 &&
  Number.isInteger(n * (s === "Basic Speed" ? 4 : 1));
export function walk(list, fn) {
  for (const row of Object.values(list || {})) {
    if (!row || typeof row !== "object") continue;
    fn(row);
    walk(row.contains, fn);
    walk(row.collapsed, fn);
  }
}
export function deltas(effects, system) {
  const direct = new Map(),
    related = new Map();
  for (const e of effects)
    for (const m of mods(e)) {
      direct.set(m.stat, (direct.get(m.stat) || 0) + m.change);
      if (e.cascade !== false)
        related.set(m.stat, (related.get(m.stat) || 0) + m.change);
    }
  const d = (k) => direct.get(k) || 0,
    r = (k) => related.get(k) || 0;
  const speed = Number(system.basicspeed?.value);
  const inherited = (r("DX") + r("HT")) / 4;
  const step = Number.isFinite(speed)
    ? Math.floor(speed + inherited + r("Basic Speed")) - Math.floor(speed)
    : 0;
  return {
    direct,
    d,
    r,
    speed: d("Basic Speed") + inherited,
    move: d("Basic Move") + step,
    dodge: d("Dodge") + d("All defences") + step,
  };
}
const numeric = (v) =>
  v != null && String(v).trim() !== "" && Number.isFinite(Number(v));
const norm = (s) =>
  String(s || "")
    .trim()
    .toLowerCase();
function basis(row) {
  const match = /^(ST|DX|IQ|HT|Will|Per)(?=[\s+\-−/]|$)/i.exec(
    String(row.relativelevel || row.difficulty || "").trim(),
  );
  return match?.[1].toUpperCase();
}
// GURPS 4e B15-17, B374-376. Apply differences to preserve imported bonuses.
export function secondary(
  system,
  effects,
  edits,
  warnings,
  bindings = new Map(),
) {
  const { d, r, direct, speed, move, dodge } = deltas(effects, system);
  const add = (o, k, n, required = "") => {
    if (!n) return;
    if (numeric(o?.[k])) edits.push([o, k, Number(o[k]) + n]);
    else if (required) warnings.push(required + " missing");
  };
  const base = {
    ST: r("ST"),
    DX: r("DX"),
    IQ: r("IQ"),
    HT: r("HT"),
    WILL: r("Will") + r("IQ"),
    PER: r("Per") + r("IQ"),
  };
  for (const key of ["DX", "IQ", "HT", "WILL", "PER"]) {
    const name = key === "WILL" ? "Will" : key === "PER" ? "Per" : key;
    add(
      system.attributes?.[key],
      "value",
      d(name) + (["WILL", "PER"].includes(key) ? r("IQ") : 0),
      name,
    );
  }
  add(system, "frightcheck", base.WILL + d("Fright Check"));
  for (const k of ["vision", "hearing", "tastesmell", "touch"])
    add(system, k, base.PER);
  add(system.basicspeed, "value", speed, "Basic Speed");
  add(system.basicmove, "value", move, "Basic Move");
  if (!system.encumbrance?.["00000"]) {
    add(system, "currentdodge", dodge);
    add(system, "currentmove", move);
  }
  const targets = [...direct.keys()].filter(
    (k) =>
      !stats.includes(k) &&
      !/^(Maximum tracker|Pool|DR at location|Arm ST|Reaction with|Resist|Custom|Damage|Damage per die): /.test(
        k,
      ),
  );
  const found = new Set();
  function namedBonus(kind, row, related = false) {
    let bonus = 0;
    for (const key of targets) {
      if (!key.startsWith(kind + ": ")) continue;
      const target = norm(key.slice(kind.length + 2));
      if (
        target === norm(row.name) ||
        (row.mode && target === norm(row.name + " (" + row.mode + ")"))
      ) {
        found.add(key);
        bonus += related ? r(key) : d(key);
      }
    }
    return bonus;
  }
  const skillDeltas = new Map();
  for (const [kind, list] of [
    ["Skill", system.skills],
    ["Spell", system.spells],
  ]) {
    walk(list, (row) => {
      if (!numeric(row.level)) return;
      const k = basis(row);
      const group =
        kind === "Skill" && k
          ? (k === "WILL" ? "Will" : k === "PER" ? "Per" : k) + "-based skills"
          : null;
      const delta =
        (base[k] || 0) +
        (group ? d(group) : 0) +
        d("All " + kind.toLowerCase() + "s") +
        namedBonus(kind, row);
      if (kind === "Skill") {
        const name = norm(row.name);
        const related =
          (base[k] || 0) +
          (group ? r(group) : 0) +
          r("All skills") +
          namedBonus(kind, row, true);
        skillDeltas.set(name, skillDeltas.has(name) ? null : related);
      }
      add(row, "level", delta);
      if (!k && Object.values(base).some(Boolean))
        warnings.push((row.name || kind) + " (no attribute basis)");
    });
  }
  for (const [kind, list] of [
    ["Melee attacks", system.melee],
    ["Ranged attacks", system.ranged],
  ]) {
    walk(list, (row) => {
      const link = bindings.get(row);
      const linked = link ? skillDeltas.get(norm(link)) : undefined;
      if (link && linked == null)
        warnings.push(row.name + " (missing or ambiguous skill: " + link + ")");
      const skill = linked ?? base[basis(row) || "DX"] ?? 0;
      add(row, "level", skill + d(kind) + namedBonus("Attack", row));
      if (kind !== "Melee attacks") return;
      const shift = skill + r(kind) + namedBonus("Attack", row, true);
      const step = numeric(row.level)
        ? Math.floor((Number(row.level) + shift) / 2) -
          Math.floor(Number(row.level) / 2)
        : 0;
      for (const key of ["parry", "block"]) {
        const match = /^(\d+)(.*)$/.exec(String(row[key] ?? ""));
        const change =
          step + d("All defences") + d(key === "parry" ? "Parry" : "Block");
        if (match && change && +match[1] > 0) {
          const value = Number(match[1]) + change;
          edits.push([
            row,
            key,
            typeof row[key] === "number" ? value : String(value) + match[2],
          ]);
        }
      }
    });
  }
  for (const key of targets)
    if (!found.has(key)) warnings.push(key + " (no match)");
}
// Let GGA apply posture, manoeuvre, exhaustion and encumbrance in its own order.
export function movement(actor, effects, wrapped, args) {
  const s = actor.system,
    zero = s.encumbrance?.["00000"];
  if (!zero) return wrapped(...args);
  const { move, dodge } = deltas(effects, s);
  const undo = [];
  function change(o, k, n) {
    if (!n || !numeric(o?.[k])) return;
    undo.push([o, k, o[k]]);
    o[k] = Number(o[k]) + n;
  }
  try {
    change(zero, "move", move);
    change(zero, "dodge", dodge);
    if (move) change(actor.getCurrentMoveMode?.(), "basic", move);
    return wrapped(...args);
  } finally {
    for (const [o, k, v] of undo) o[k] = v;
  }
}
