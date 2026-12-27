import {
  ID,
  clone,
  freshConfig,
  freshState,
  evaluate,
  flatten,
  match,
  basis,
  effectiveAssignments,
  nativeIds,
} from "./core.mjs";

export const config = () =>
  game.settings.get(ID, "configuration") ?? freshConfig();
export const state = (actor) => {
  const raw = actor?.getFlag(ID, "state");
  return raw
    ? clone(typeof raw === "string" ? JSON.parse(raw) : raw)
    : freshState();
};
const snapshots = new WeakMap();
export const results = new WeakMap();
export function natives(actor) {
  const s = actor.system,
    out = {};
  for (const [key, a] of Object.entries(s.attributes ?? {}))
    if (a && typeof a === "object")
      out[key] = {
        base: Number(a.import ?? a.value),
        effective: Number(a.value ?? a.import),
      };
  for (const key of ["HP", "FP", "QP"])
    if (s[key])
      out[key] = {
        base: Number(s[key].max),
        effective: Number(s[key].max),
        current: Number(s[key].value),
      };
  for (const [key, path] of [
    ["BasicSpeed", "basicspeed"],
    ["BasicMove", "basicmove"],
  ])
    if (s[path])
      out[key] = {
        base: Number(s[path].value),
        effective: Number(s[path].value),
      };
  for (const [key, path] of [
    ["FrightCheck", "frightcheck"],
    ["Vision", "vision"],
    ["Hearing", "hearing"],
    ["TasteSmell", "tastesmell"],
    ["Touch", "touch"],
  ])
    if (s[path] != null)
      out[key] = { base: Number(s[path]), effective: Number(s[path]) };
  if (s.dodge)
    out.Dodge = {
      base: Number(s.dodge.value),
      effective: Number(s.dodge.value),
    };
  const lift = String(s.liftingmoving?.basiclift ?? "").match(
    /^\s*(\d+(?:\.\d+)?)\s*(?:lbs?\.?|kg)?\s*$/i,
  );
  if (lift)
    out.BasicLift = { base: Number(lift[1]), effective: Number(lift[1]) };
  return out;
}
export const skills = (actor) =>
  ["skills", "spells"].flatMap((k) => flatten(actor.system[k], k));
export const attacks = (actor) =>
  ["melee", "ranged"].flatMap((k) => flatten(actor.system[k], k));
export function originalBasis(actor, record) {
  const saved = (snapshots.get(actor) ?? []).find(
    (s) => s.object === record.entry && s.key === "relativelevel",
  );
  return basis(saved ? saved.before : record.entry.relativelevel);
}
export function restore(actor) {
  const saved = snapshots.get(actor);
  if (!saved) return;
  for (const item of saved)
    if (item.object[item.key] === item.after)
      item.object[item.key] = item.before;
  snapshots.delete(actor);
}
function put(actor, object, key, value) {
  const saved = snapshots.get(actor) ?? [];
  saved.push({ object, key, before: object[key], after: value });
  snapshots.set(actor, saved);
  object[key] = value;
}
function working(actor, cfg, st, native, includeDirect) {
  const out = {
    pools: new Map(),
    native: new Map(),
    related: new Map(),
    direct: new Map(),
  };
  if (typeof actor?.getFlag === "function")
    globalThis.Hooks?.callAll?.(ID + ".temporaryModifiers", actor, out);
  const base = evaluate(cfg, st, native);
  for (const d of cfg.definitions) {
    const p = base[d.id];
    if (p.kind !== "pool") continue;
    p.permanentMax = p.effective;
    const row = st.values[d.id];
    if (
      row?.temporaryOverflow === true &&
      row.poolMax === p.permanentMax &&
      row.current > p.permanentMax
    )
      p.current = row.current;
    const n = out.pools.get(d.id);
    if (!p.enabled || !Number.isSafeInteger(n) || !n) continue;
    p.effective = Math.max(
      0,
      d.min ?? 0,
      Math.min(d.max ?? Infinity, p.permanentMax + n),
    );
    p.temporaryMax = p.effective - p.permanentMax;
  }
  if (
    !out.native.size &&
    !out.related.size &&
    (!includeDirect || !out.direct.size)
  )
    return base;
  const inputs = clone(native),
    draft = clone(st);
  for (const [key, n] of out.native)
    if (Object.hasOwn(inputs, key) && Number.isFinite(n))
      inputs[key].effective += n;
  const eligible = (d) =>
    !d.nativeTarget && d.kind !== "pool" && base[d.id].enabled;
  for (const d of cfg.definitions.filter(eligible)) {
    const n = out.related.get(d.id);
    if (!Number.isFinite(n) || !n) continue;
    const row = (draft.values[d.id] ??= {});
    row.modifier = Number(row.modifier ?? 0) + n;
  }
  let work;
  try {
    work = evaluate(cfg, draft, inputs, base);
  } catch (err) {
    console.warn(
      ID,
      "Temporary sources produced an invalid formula. Using normal scores.",
      err,
    );
    return base;
  }
  if (includeDirect)
    for (const d of cfg.definitions.filter(eligible)) {
      const n = out.direct.get(d.id);
      if (!Number.isFinite(n) || !n) continue;
      const v = work[d.id];
      v.modifier = Number(v.modifier) + n;
      v.effective = Math.min(
        d.max ?? Infinity,
        Math.max(d.min ?? -Infinity, v.base + v.modifier),
      );
    }
  return work;
}
export function apply(actor, cfg = config(), st = state(actor)) {
  const original = natives(actor),
    values = working(actor, cfg, st, original, false),
    records = skills(actor),
    issues = [],
    changed = new Map();
  const lookup = (key) =>
    values[key] ??
    Object.values(values).find((v) => v.abbr === key) ??
    values[cfg.definitions.find((d) => d.nativeTarget === key)?.id] ??
    original[key];
  const override = new Map();
  for (const d of cfg.definitions) {
    const v = values[d.id];
    if (!d.nativeTarget || !v.enabled) continue;
    override.set(d.nativeTarget, v);
    if (actor.system.attributes?.[d.nativeTarget])
      put(actor, actor.system.attributes[d.nativeTarget], "value", v.effective);
    else if (
      ["HP", "FP"].includes(d.nativeTarget) &&
      actor.system[d.nativeTarget]
    ) {
      const pool = actor.system[d.nativeTarget];
      // Native resource current stays under GGA ownership; changing maximum never heals.
      put(actor, pool, "max", v.effective);
    }
  }
  for (const a of st.assignments) {
    const m = match(records, a.ref);
    if (!m.record)
      issues.push(`${a.ref.name}: ${m.reason}. Rebind in the character panel.`);
  }
  const assignments = effectiveAssignments(cfg, st, records);
  for (const r of records) {
    const a = assignments.get(r),
      parsed = basis(r.entry.relativelevel);
    const rawSource = a?.source || parsed?.attribute;
    const source =
      nativeIds.find((n) => n.toUpperCase() === rawSource?.toUpperCase()) ??
      rawSource;
    const targetDef = cfg.definitions.find((d) => d.id === a?.target);
    if (targetDef?.replaces.length && !targetDef.replaces.includes(source)) {
      issues.push(`${r.ref.name}: ${targetDef.name} cannot replace ${source}.`);
      continue;
    }
    const target = a?.target ? lookup(a.target) : override.get(source);
    if (!target || target.enabled === false) {
      if (a?.target)
        issues.push(`${r.ref.name}: target is unavailable or disabled.`);
      continue;
    }
    if (r.entry.otf) {
      issues.push(
        `${r.ref.name}: formula-driven skill; use its GGA formula instead of reassignment.`,
      );
      continue;
    }
    const old = original[source] ?? lookup(source);
    const anchor = a?.anchor ?? old?.effective;
    if (!Number.isFinite(anchor) || !Number.isFinite(Number(r.entry.level))) {
      issues.push(
        `${r.ref.name}: set its original attribute and imported basis value.`,
      );
      continue;
    }
    const before = Number(r.entry.level),
      delta = target.effective - anchor,
      after = before + delta;
    put(actor, r.entry, "level", after);
    if (parsed)
      put(
        actor,
        r.entry,
        "relativelevel",
        `${target.abbr ?? a?.target ?? source}${parsed.relative < 0 ? "" : "+"}${parsed.relative}`,
      );
    changed.set(r, {
      before,
      after,
      delta,
      source,
      target: a?.target ?? source,
      sourceBonus: old ? old.effective - old.base : 0,
    });
  }
  const available = attacks(actor);
  const resolved = st.links.map((link) => match(available, link.ref));
  for (const [index, link] of st.links.entries()) {
    const attack = resolved[index],
      skill = match(records, link.skill);
    if (
      attack.record &&
      resolved.some((a, i) => i !== index && a.record === attack.record)
    ) {
      issues.push(
        `${link.ref.name}: multiple links now match this attack. Reselect the linked skill.`,
      );
      continue;
    }
    if (!attack.record || !skill.record) {
      issues.push(
        `${link.ref.name}: linked attack or skill ${attack.reason ?? skill.reason}.`,
      );
      continue;
    }
    const e = attack.record.entry,
      c = changed.get(skill.record);
    if (!c || e.otf) continue; // GGA resolves OTF attacks itself, using adjusted skills.
    const before = Number(e.level),
      delta =
        c.delta +
        c.sourceBonus -
        ((original.DX?.effective ?? 0) - (original.DX?.base ?? 0));
    if (!Number.isFinite(before)) continue;
    const after = before + delta;
    put(actor, e, "level", after);
    for (const key of ["parry", "block"]) {
      const m = String(e[key] ?? "").match(/^(\d+)(.*)$/);
      if (!m) continue;
      put(
        actor,
        e,
        key,
        `${Number(m[1]) + Math.floor(after / 2) - Math.floor(before / 2)}${m[2]}`,
      );
    }
  }
  const output = { values, issues, changed, original };
  results.set(actor, output);
  return output;
}
export function view(actor, cfg = config(), st = state(actor)) {
  const old = results.get(actor);
  return working(actor, cfg, st, old?.original ?? natives(actor), true);
}
export function previewAssignments(actor, cfg, st) {
  const fake = { system: clone(actor.system) };
  // Work from pre-module values when previewing an already adjusted actor.
  for (const r of skills(fake)) {
    const real = match(skills(actor), r.ref).record;
    const previous = real ? results.get(actor)?.changed.get(real) : null;
    // Records are reconstructed each time; match by entry identity below.
    const entryChange =
      [...(results.get(actor)?.changed ?? [])].find(
        ([rec]) => rec.entry === real?.entry,
      )?.[1] ?? previous;
    if (entryChange) r.entry.level = entryChange.before;
    const saved = (snapshots.get(actor) ?? []).find(
      (s) => s.object === real?.entry && s.key === "relativelevel",
    );
    if (saved) r.entry.relativelevel = saved.before;
  }
  const original = results.get(actor)?.original;
  if (original)
    for (const [key, n] of Object.entries(original))
      if (fake.system.attributes?.[key])
        fake.system.attributes[key].value = n.effective;
  const output = apply(fake, cfg, st);
  return { output, records: skills(fake) };
}
export function reprepare(actor) {
  actor.prepareData();
  actor.render(false);
}
export function install() {
  if (!globalThis.libWrapper)
    throw Error("Enable libWrapper to integrate Additional Attributes.");
  const proto = CONFIG.Actor.documentClass.prototype;
  if (
    typeof proto._applyItemBonuses !== "function" ||
    typeof proto.calculateDerivedValues !== "function"
  )
    throw Error("This GGA version needs an updated attribute adapter.");
  libWrapper.register(
    ID,
    "CONFIG.Actor.documentClass.prototype.calculateDerivedValues",
    function (wrapped, ...args) {
      restore(this);
      return wrapped(...args);
    },
    "WRAPPER",
  );
  libWrapper.register(
    ID,
    "CONFIG.Actor.documentClass.prototype._applyItemBonuses",
    function (wrapped, ...args) {
      const ret = wrapped(...args);
      try {
        apply(this);
      } catch (error) {
        restore(this);
        results.set(this, {
          values: {},
          issues: [error.message],
          changed: new Map(),
        });
        console.error(ID, error);
      }
      return ret;
    },
    "WRAPPER",
  );
}
export function rollAttribute(actor, id, event = {}) {
  if (!actor?.isOwner) throw Error("You do not own this character.");
  const v = view(actor)[id];
  if (!v?.enabled || v.kind !== "score")
    throw Error("Choose an enabled rollable attribute.");
  return GURPS.performAction(
    {
      type: "attribute",
      target: v.effective,
      attrkey: v.abbr,
      name: v.name,
      desc: `${v.name}: base ${v.base}, modifier ${v.modifier >= 0 ? "+" : ""}${v.modifier}`,
    },
    actor,
    event,
  );
}
export function rollSkill(actor, ref, target, event = {}) {
  if (!actor?.isOwner) throw Error("You do not own this character.");
  const r = match(skills(actor), ref).record;
  if (!r) throw Error("Skill is missing or ambiguous.");
  if (
    skills(actor).filter((s) => s.kind === ref.kind && s.ref.name === ref.name)
      .length !== 1
  )
    throw Error(
      "This skill name is duplicated. Give each rollable entry a distinct name in GGA.",
    );
  const action = {
    type: "skill-spell",
    name: r.entry.name,
    isSkillOnly: ref.kind === "skills",
    isSpellOnly: ref.kind === "spells",
  };
  if (target) {
    const p = basis(r.entry.relativelevel),
      v = view(actor)[target] ?? natives(actor)[target];
    if (!p || !v || v.enabled === false)
      throw Error("Cannot float this skill: no relative level or target.");
    actor.system.additionalAttributes ??= {};
    actor.system.additionalAttributes[target] = { effective: v.effective };
    action.floatingAttribute = `additionalAttributes.${target}.effective`;
    action.desc = `Based on ${v.name ?? target}`;
  }
  return GURPS.performAction(action, actor, event);
}
