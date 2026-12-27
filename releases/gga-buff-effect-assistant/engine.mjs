import { validTraining, convertAdds } from "./training.mjs";
import {
  parseTable,
  tableDamage,
  checkBase,
  ProgressionError,
} from "./progression.mjs";
import { planReserves } from "./reserves.mjs";
import { planMaximums, maximumNames } from "./maximum.mjs";
import { validStat, validChange, secondary } from "./attributes.mjs";
import { lifting } from "./lifting.mjs";
import {
  effective as liveEffects,
  mods,
  turns,
  links,
  policies,
  useModes,
  requirements,
  registeredStatus,
  pointsRule,
} from "./lifecycle.mjs";
export { active } from "./lifecycle.mjs";
// Standard GURPS 4e progression (B16), Striking ST (B88), maximum ST (B270).
export function damage(s, b) {
  if (!Number.isInteger(s) || s < 1 || s > 100) return null;
  const sw = b === "sw";
  if (s < (sw ? 10 : 19)) return [1, Math.floor((s - 1) / 2) - (sw ? 5 : 6)];
  if (sw && s < 28) return [1 + Math.floor((s - 9) / 4), ((s - 9) % 4) - 1];
  const n = sw
    ? s + 9 - Math.max(0, Math.floor((s - 40) / 5)) + Number(s >= 60)
    : s - 11 - Number(s > 50) - Math.max(0, Math.floor((s - 75) / 5));
  return [1 + Math.floor(n / 8), Math.floor((n % 8) / 2) - 1];
}
export const signed = (n) => (n > 0 ? "+" + n : String(n));
export const fmt = ([d, a]) => d + "d" + (a ? signed(a) : "");
function dice(s) {
  const m = /^(\d*)d(?:6)?([+-]\d+)?(?=$|\s|\(|!)/i.exec(
    String(s).trim().replace(/[−–]/g, "-"),
  );
  return m && [+m[1] || 1, +(m[2] || 0), s.trim().slice(m[0].length)];
}
export function attacks(system) {
  const rows = [];
  function visit(list, kind) {
    for (const a of Object.values(list || {})) {
      if (!a || typeof a !== "object") continue;
      if (a.damage) {
        const key = JSON.stringify([
          kind,
          a.name,
          a.mode || "",
          a.uuid || a.itemid || "",
        ]);
        const formula =
          /^(thr(?:ust)?|sw(?:ing)?)([+-]\d+)?(?=$|\s|\(|!)/i.exec(a.damage);
        rows.push({
          a,
          key,
          kind,
          formula,
          parsed: dice(String(a.damage)),
          min: Number(/^\s*(\d+)/.exec(a.st || "")?.[1] || 0),
        });
      }
      visit(a.contains, kind);
      visit(a.collapsed, kind);
    }
  }
  for (const kind of ["melee", "ranged"]) visit(system[kind], kind);
  for (const r of rows)
    r.duplicate = rows.some((other) => other !== r && r.key === other.key);
  return rows;
}
export function parseChange(value, stat) {
  const raw = String(value ?? "")
    .trim()
    .replace(/^[−–]/, "-");
  return /^[+-]?(?:\d+|\d*\.\d+)$/.test(raw) &&
    (stat === "Basic Speed" || Number.isInteger(Number(raw)))
    ? Number(raw)
    : NaN;
}
export function makeEffect(
  {
    name,
    stat,
    change,
    until,
    length,
    useMode = "manual",
    useName = "",
    marker = "auto",
    cascade = true,
    extra = [],
    stack = "refresh",
    group = "",
    source = "",
    link = "",
    when = "",
    requirement = "",
    caster = "",
  },
  c,
  id,
) {
  name = String(name || "").trim();
  if (!name || !validStat(stat) || !validChange(stat, change))
    throw Error(
      "Give the effect a name and a non-zero change up to 99. Only Basic Speed allows quarter points.",
    );
  if (
    ![
      "manual",
      "uses",
      "round",
      "world",
      "real",
      "combat",
      ...turns,
      ...links,
    ].includes(until)
  )
    throw Error("Unknown duration.");
  if (!policies.includes(stack)) throw Error("Choose a stacking rule.");
  if (
    !Array.isArray(extra) ||
    new Set([stat, ...extra.map((x) => x.stat)]).size !== extra.length + 1 ||
    extra.some((x) => !validStat(x.stat) || !validChange(x.stat, x.change))
  )
    throw Error("Choose distinct modifiers with valid non-zero amounts.");
  group = group.trim();
  link = link.trim();
  if (stack === "exclusive" && !group)
    throw Error("Enter a group for mutually exclusive effects.");
  const e = {
    name,
    stat,
    change,
    until,
    id,
    marker,
    cascade,
    stack,
    group,
    source: source.trim(),
    extra,
  };
  if (when) {
    if (!Object.hasOwn(requirements, when))
      throw Error("Choose a valid requirement.");
    const value = String(requirement ?? "").trim();
    if (!value || value.length > 120)
      throw Error("Enter the requirement under Advanced.");
    if (
      pointsRule(when) &&
      (!/^[+-]?\d+$/.test(value) || !Number.isSafeInteger(Number(value)))
    )
      throw Error("Enter a whole number of HP or FP.");
    if (when === "absent" && !registeredStatus(value))
      throw Error("Choose a listed condition ID for Condition absent.");
    e.when = when;
    e.requirement = pointsRule(when) ? String(Number(value)) : value;
  }
  if (
    ((until === "condition" && /^(reeling|exhausted)$/i.test(link)) ||
      (["condition", "absent"].includes(when) &&
        /^(reeling|exhausted)$/i.test(e.requirement))) &&
    mods(e).some((m) => maximumNames.includes(m.stat))
  )
    throw Error(
      "Choose a different duration or requirement. A maximum cannot depend on Reeling or Exhaustion.",
    );
  if (links.includes(until)) {
    if (!link) throw Error("Enter an item name or condition ID.");
    return { ...e, link };
  }
  if (until === "combat" || turns.includes(until)) {
    if (!c.rounds[c.combat]) throw Error("Start combat first.");
    if (until.startsWith("caster") && !caster)
      throw Error("Choose the caster in this combat.");
    return { ...e, combat: c.combat, caster };
  }
  if (until === "manual") return e;
  if (!Number.isInteger(length) || length < 1 || length > 99999)
    throw Error("Choose a positive whole duration.");
  if (until === "uses") {
    if (!Object.hasOwn(useModes, useMode))
      throw Error("Choose what counts as a use.");
    const label = String(useName ?? "").trim();
    if (useMode === "named" && (!label || label.length > 120))
      throw Error("Enter the exact roll label.");
    return {
      ...e,
      uses: length,
      useMode,
      useName: useMode === "named" ? label : "",
    };
  }
  if (until === "round") {
    if (!c.rounds[c.combat])
      throw Error("Start combat first or choose another duration.");
    e.combat = c.combat;
    e.end = c.rounds[e.combat] + length;
  } else e.end = c[until] + 60 * length;
  return e;
}
function basePlan(system, state, clock, actor, lookup) {
  const effects = liveEffects(state.effects || [], clock, actor);
  const warnings = [],
    edits = [];
  const result = { edits, warnings, effects };
  if (!effects.length) return result;
  const bindings = new Map();
  if (state.rules?.some((rule) => rule.skill)) {
    for (const row of attacks(system)) {
      const skill = state.rules.find((rule) => rule.key === row.key)?.skill;
      if (skill && !row.duplicate) bindings.set(row.a, skill);
    }
  }
  lifting(system, state, result);
  if (result.outOfRange) return result;
  const arms = effects
    .flatMap(mods)
    .filter((m) => m.stat.startsWith("Arm ST: "));
  const matched = new Set();
  const st = Number(system.attributes?.ST?.value);
  const normal = effects
    .flatMap(mods)
    .reduce((n, e) => n + (e.stat === "ST" ? e.change : 0), 0);
  const total = effects.reduce(
    (n, e) =>
      n +
      mods(e).reduce(
        (v, m) =>
          v +
          (m.stat === "Striking ST" || (m.stat === "ST" && e.cascade !== false)
            ? m.change
            : 0),
        0,
      ),
    0,
  );
  if (!normal && !total && !arms.length) {
    secondary(system, effects, edits, warnings, bindings);
    return result;
  }
  const imported = Number(system.attributes?.ST?.import || st);
  const base = Number(state.base || imported);
  const next = st + normal;
  const effective = base + (total || arms.length ? st - imported : 0) + total;
  if (!damage(next) || !damage(effective) || !damage(base)) {
    edits.length = 0;
    delete result.lift;
    result.outOfRange = true;
    warnings.push("Outside ST 1–100. No changes applied.");
    return result;
  }
  secondary(system, effects, edits, warnings, bindings);
  if (normal) edits.push([system.attributes.ST, "value", next]);
  if (base === effective && !arms.length) return result;
  const beforeDamage = edits.length;
  try {
    for (const [field, b] of [
      ["thrust", "thr"],
      ["swing", "sw"],
    ]) {
      const parsed = dice(system[field] || "");
      const expected = lookup(base, b);
      if (!parsed || parsed[2] || fmt(parsed) !== fmt(expected)) {
        warnings.push(
          "Check base damage ST or progression. Damage left unchanged.",
        );
        return result;
      }
    }
    if (base !== effective)
      edits.push(
        [system, "thrust", fmt(lookup(effective, "thr"))],
        [system, "swing", fmt(lookup(effective, "sw"))],
      );
    for (const r of attacks(system)) {
      const { a, key, formula, parsed, min } = r;
      const rule = state.rules?.find((x) => x.key === key);
      const label = [a.name, a.mode].filter(Boolean).join(" ");
      const names = [a.name, a.mode && a.name + " (" + a.mode + ")"]
        .filter(Boolean)
        .map((x) => x.trim().toLowerCase());
      const local = arms.filter((m) =>
        names.includes(m.stat.slice(8).trim().toLowerCase()),
      );
      if (!local.length && base === effective) continue;
      const armST = effective + local.reduce((n, m) => n + m.change, 0);
      if (r.duplicate) {
        warnings.push(label + " (duplicate)");
        continue;
      }
      if (rule?.basis === "fixed" && !formula) continue;
      const b = formula ? (/^t/i.test(formula[1]) ? "thr" : "sw") : rule?.basis;
      if (!["thr", "sw"].includes(b) || (!formula && !parsed)) {
        warnings.push(label);
        continue;
      }
      const cap = min ? min * 3 : 100;
      if (!damage(armST, b)) {
        result.outOfRange = true;
        edits.length = 0;
        delete result.lift;
        warnings.push(label + " outside ST 1–100");
        return result;
      }
      const [d, a0] = lookup(Math.min(base, cap), b);
      const [nd, a1] = lookup(Math.min(armST, cap), b);
      if (
        !formula &&
        (!validTraining(rule, r, [d, a0]) ||
          rule.suffix !== parsed[2] ||
          (rule.minimum != null && rule.minimum !== min))
      ) {
        warnings.push(label + " (review damage)");
        continue;
      }
      const add = formula ? Number(formula[2] || 0) : parsed[1] - a0;
      const training = !formula && rule?.training;
      const nextDice = training
        ? [nd, a1 + training.flat + nd * training.per]
        : [nd, a1 + add + (nd - d) * (rule?.perDie || 0)];
      local.forEach((m) => matched.add(m));
      const suffix = formula ? a.damage.slice(formula[0].length) : parsed[2];
      edits.push([
        a,
        "damage",
        fmt(training?.convert ? convertAdds(nextDice) : nextDice) + suffix,
      ]);
    }
    for (const m of arms)
      if (!matched.has(m)) warnings.push(m.stat + " (no eligible attack)");
  } catch (err) {
    if (!(err instanceof ProgressionError)) throw err;
    edits.length = beforeDamage;
    result.progressionError = err.message;
    warnings.push(err.message + " ST damage left unchanged.");
  }
  return result;
}

// Only simple single damage expressions. Preserve the divisor, minimum and type.
const simpleTail =
  /^(?:\((?:\d+(?:\.\d+)?|\.\d+)\))?!?(?:\s+[a-z]+[-+]{0,2})?\s*$/i;
const norm = (s) =>
  String(s ?? "")
    .trim()
    .toLowerCase();
function directTarget(m) {
  const match =
    /^(Damage|ST-based damage|All attack damage)( per die)?(?:: (.+))?$/.exec(
      m.stat,
    );
  if (!match || (match[1] === "Damage" ? !match[3] : !!match[3])) return [];
  return [
    {
      ...m,
      st: match[1] === "ST-based damage",
      name: norm(match[3]),
      perDie: !!match[2],
    },
  ];
}
function confirmed(row, state, system, lookup) {
  if (row.formula) return true;
  const rule = state.rules?.find((r) => r.key === row.key);
  if (
    !["thr", "sw"].includes(rule?.basis) ||
    !row.parsed ||
    rule.suffix !== row.parsed[2] ||
    (rule.minimum != null && rule.minimum !== row.min)
  )
    return false;
  const base = Number(
    state.base || system.attributes?.ST?.import || system.attributes?.ST?.value,
  );
  return validTraining(
    rule,
    row,
    lookup(Math.min(base, row.min ? row.min * 3 : 100), rule.basis),
  );
}
function damageParts(row, edit, system) {
  if (edit) return dice(edit[2]);
  if (!row.formula) return row.parsed;
  const [head, basis, add] = row.formula;
  const base = dice(system[/^t/i.test(basis) ? "thrust" : "swing"] || "");
  if (!base || base[2]) return null;
  return [base[0], base[1] + Number(add || 0), row.a.damage.slice(head.length)];
}
export function plan(system, state, clock, actor) {
  let table;
  const lookup = (st, basis) => {
    if (!state.progression) return damage(st, basis);
    if (!table) {
      const parsed = parseTable(state.progression);
      checkBase(parsed, system, state.base);
      table = parsed;
    }
    return tableDamage(table, st, basis);
  };
  const result = basePlan(system, state, clock, actor, lookup);
  if (result.outOfRange) return result;
  planMaximums(system, result);
  planReserves(system, result, actor);
  const changes = result.effects.flatMap(mods).flatMap(directTarget);
  if (!changes.length) return result;
  const matched = new Set();
  // Update the ST calculation's pending edit in place. One write means one undo.
  const pending = new Map(
    result.edits.filter(([, k]) => k === "damage").map((e) => [e[0], e]),
  );
  const rows = attacks(system);
  const eligible = new Set(),
    formulaBases = new Map();
  const needsST = changes.some((m) => m.st);
  if (!result.progressionError) {
    try {
      for (const row of rows) {
        if (row.duplicate) continue;
        if (needsST && confirmed(row, state, system, lookup)) eligible.add(row);
        if (!state.progression || !row.formula || pending.has(row.a)) continue;
        const name = norm(row.a.name),
          mode = norm(row.a.name + " (" + row.a.mode + ")");
        if (!changes.some((m) => !m.name || m.name === name || m.name === mode))
          continue;
        const st = Number(
          state.base ||
            system.attributes?.ST?.import ||
            system.attributes?.ST?.value,
        );
        const [head, basis, add] = row.formula;
        const [d, a] = lookup(
          Math.min(st, row.min ? row.min * 3 : 100),
          /^t/i.test(basis) ? "thr" : "sw",
        );
        formulaBases.set(row, [
          d,
          a + Number(add || 0),
          row.a.damage.slice(head.length),
        ]);
      }
    } catch (error) {
      if (!(error instanceof ProgressionError)) throw error;
      eligible.clear();
      result.progressionError = error.message;
      result.warnings.push(error.message);
    }
  }
  for (const row of rows) {
    const { a } = row;
    const label = a.mode ? a.name + " (" + a.mode + ")" : a.name;
    if (result.progressionError && row.formula) continue;
    const hits = changes.filter(
      (m) =>
        (!m.name || m.name === norm(a.name) || m.name === norm(label)) &&
        (!m.st || eligible.has(row)),
    );
    if (!hits.length) continue;
    const edit = pending.get(a);
    const parts = formulaBases.get(row) ?? damageParts(row, edit, system);
    if (
      row.duplicate ||
      !parts ||
      !simpleTail.test(parts[2]) ||
      !Number.isSafeInteger(parts[0]) ||
      /^0+d/i.test(String(a.damage).trim())
    ) {
      result.warnings.push(
        label + (row.duplicate ? " (duplicate)" : " (unsupported damage)"),
      );
      continue;
    }
    const [count, adds, tail] = parts;
    const delta = hits.reduce(
      (n, m) => n + m.change * (m.perDie ? count : 1),
      0,
    );
    if (!Number.isSafeInteger(adds + delta)) {
      result.warnings.push(label + " (check damage)");
      continue;
    }
    hits.forEach((m) => matched.add(m));
    if (!delta) continue;
    const value = fmt([count, adds + delta]) + tail;
    if (edit) edit[2] = value;
    else result.edits.push([a, "damage", value]);
  }
  for (const m of changes)
    if (!matched.has(m)) result.warnings.push(m.stat + " (no eligible attack)");
  return result;
}
