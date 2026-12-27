import { mods } from "./lifecycle.mjs";
const norm = (x) =>
  String(x ?? "")
    .trim()
    .toLowerCase();
const prefix = "Maximum tracker: ";
const api = () => {
  const m = globalThis.game?.modules?.get?.("gga-additional-attributes");
  return m?.active && m.api?.temporaryPools ? m.api : null;
};
export const poolDefinitions = () =>
  api()
    ?.getConfiguration()
    .definitions.filter((d) => d.kind === "pool" && !d.nativeTarget) ?? [];
export function trackers(system, allowEmpty = false) {
  const rows = Object.entries(system?.additionalresources?.tracker ?? {});
  return rows.filter(
    ([, t]) =>
      t &&
      norm(t.name) &&
      t.gvr?.kind !== "vitality" &&
      !t.gla &&
      !t.isDamageTracker &&
      (t.gcaResource?.kind
        ? t.gcaResource.kind === "pool"
        : !/threshold|tally|calamity/i.test(t.name)) &&
      t.max != null &&
      t.max !== "" &&
      Number.isFinite(Number(t.max)) &&
      (allowEmpty || Number(t.max) > 0) &&
      Number.isFinite(Number(t.value)) &&
      rows.filter(([, x]) => norm(x?.name) === norm(t.name)).length === 1,
  );
}
const VR = "Maximum VR";
function linked(system) {
  const mod = globalThis.game?.modules?.get?.("gga-vitality-reserve");
  if (
    !mod?.active ||
    !mod.api?.temporaryMaximum ||
    globalThis.game.settings?.get?.(
      mod.id || "gga-vitality-reserve",
      "enabled",
    ) === false
  )
    return;
  const rows = Object.entries(
    system?.additionalresources?.tracker ?? {},
  ).filter(([, t]) => t?.gvr?.kind === "vitality");
  if (rows.length !== 1) return;
  const [slot, t] = rows[0];
  if (
    !/^\d+$/.test(slot) ||
    t.isDamageTracker ||
    t.gla ||
    ![t.max, t.value].every(
      (x) =>
        (typeof x === "number" || (typeof x === "string" && x.trim())) &&
        Number.isSafeInteger(Number(x)) &&
        Number(x) >= 0,
    )
  )
    return;
  return rows[0];
}
// Older presets may already refer to a linked tracker by its name.
function resolveStat(system, stat) {
  if (!stat.startsWith(prefix)) return stat;
  const name = norm(stat.slice(prefix.length));
  const rows = Object.values(system?.additionalresources?.tracker ?? {}).filter(
    (t) => name && norm(t?.name) === name,
  );
  return rows.length === 1 && rows[0].gvr?.kind === "vitality"
    ? VR
    : prefix + name;
}
function lookup(actor, stat) {
  if (resolveStat(actor.system, stat) === VR) return linked(actor.system)?.[1];
  if (stat.startsWith("Pool: ")) {
    const id = stat.slice(6);
    const value = api()
      ?.getPools(actor)
      ?.find((p) => p.id === id && p.enabled);
    if (value)
      return { name: value.name, value: value.current, max: value.effective };
  } else if (stat.startsWith(prefix))
    return trackers(actor.system, true).find(
      ([, t]) => norm(t.name) === norm(stat.slice(prefix.length)),
    )?.[1];
}
export function reserveLine(actor, stat) {
  if (stat !== VR && !stat.startsWith(prefix) && !stat.startsWith("Pool: "))
    return [];
  const p = lookup(actor, stat);
  if (!p) return [stat + " unavailable"];
  return [
    p.name +
      " " +
      p.value +
      " / " +
      p.max +
      (Number(p.value) > Number(p.max) ? " (above maximum)" : ""),
  ];
}
export function planReserves(system, result, actor) {
  const sums = new Map();
  for (const m of result.effects.flatMap(mods)) {
    const key = resolveStat(system, m.stat);
    if (key === VR || key.startsWith(prefix) || key.startsWith("Pool: "))
      sums.set(key, (sums.get(key) || 0) + m.change);
  }
  function issue(msg) {
    (result.maximumErrors ??= []).push(msg);
    result.warnings.push(msg);
  }
  for (const [key, n] of sums) {
    if (!n) continue;
    if (key.startsWith("Pool: ")) {
      const id = key.slice(6);
      const p =
        actor &&
        api()
          ?.getPools(actor)
          .find((p) => p.id === id && p.enabled);
      if (!p)
        issue(
          key +
            " unavailable. Check Additional Attributes rc.15 and the actor's pool.",
        );
      else if (p.permanentMax + n < 0)
        issue(p.name + " maximum cannot be negative");
      else {
        const d = poolDefinitions().find((d) => d.id === id);
        if (
          d &&
          (p.permanentMax + n < (d.min ?? 0) ||
            p.permanentMax + n > (d.max ?? Infinity))
        )
          result.warnings.push(p.name + " limited by its pool definition");
      }
      continue;
    }
    const match =
      key === VR
        ? linked(system)
        : trackers(system).find(
            ([, t]) => norm(t.name) === key.slice(prefix.length),
          );
    if (!match) {
      issue(
        key === VR
          ? "Maximum VR needs Vitality Reserve 0.1.6-beta.1 enabled and one valid linked reserve."
          : key + " missing, ambiguous or unsupported",
      );
      continue;
    }
    const [slot, t] = match,
      min = Math.max(0, Number(t.min) || 0),
      raw = Number(t.max) + n;
    if (key === VR && !Number.isSafeInteger(raw)) {
      issue("Invalid VR maximum");
      continue;
    }
    if (raw < min) issue(t.name + " maximum must be at least " + min);
    const after = Math.max(min, raw);
    result.edits.push([t, "max", after]);
    (result.trackerChanges ??= []).push({
      slot,
      vitality: key === VR,
      name: t.name,
      before: t.max,
      after,
    });
  }
}
export function originalTrackers(system, previous) {
  if (!previous?.trackerChanges?.length) return {};
  const tracker = { ...system.additionalresources?.tracker };
  for (const { slot, before, after, name } of previous.trackerChanges) {
    const t = tracker[slot];
    if (t?.max === after && t.name === name)
      tracker[slot] = { ...t, max: before };
  }
  return { additionalresources: { ...system.additionalresources, tracker } };
}
// GGA can submit an entire tracker on edit or renumbering. Ignore echoes of
// the derived limit while leaving ordinary value and explicit max edits alone.
export function protectTrackerWrites(changes, previous) {
  if (!previous?.trackerChanges?.length) return;
  function visit(obj, path = "") {
    if (!obj || typeof obj !== "object") return;
    for (const [k, v] of Object.entries(obj)) {
      const p = path ? path + "." + k : k;
      if (
        /^system\.additionalresources\.tracker\.(?:[^.]+\.)?\d+$/.test(p) &&
        v?.name
      ) {
        const rec = previous.trackerChanges.find(
          (r) =>
            (r.vitality
              ? v.gvr?.kind === "vitality"
              : norm(r.name) === norm(v.name)) && Number(v.max) === r.after,
        );
        if (rec) obj[k] = { ...v, max: rec.before };
      } else if (
        "system.additionalresources.tracker".startsWith(p) ||
        /^system\.additionalresources\.tracker\.[^.]+$/.test(p)
      )
        visit(v, p);
    }
  }
  visit(changes);
}
