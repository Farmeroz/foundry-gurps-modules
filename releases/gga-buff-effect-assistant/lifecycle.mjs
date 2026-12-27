export const useModes = {
  manual: "GM marks use",
  check: "Any GGA check",
  named: "Named GGA check",
  damage: "Any GGA damage roll",
};
export const turns = ["start", "end", "casterStart", "casterEnd"];
export const links = ["equipped", "carried", "condition"];
export const policies = [
  "refresh",
  "replace",
  "highest",
  "cumulative",
  "independent",
  "exclusive",
];
export const mods = (e) => [e, ...(e.extra || [])];
function label(stat) {
  const pool = stat.startsWith("Pool: ");
  if (!pool && !stat.startsWith("Custom: ")) return stat;
  const api = globalThis.game?.modules?.get?.("gga-additional-attributes")?.api;
  return (
    (pool ? "Maximum " : "") +
    (api
      ?.getConfiguration?.()
      .definitions.find((d) => d.id === stat.slice(pool ? 6 : 8))?.name ?? stat)
  );
}
export const summary = (e) =>
  mods(e)
    .map((x) => label(x.stat) + " " + (x.change > 0 ? "+" : "") + x.change)
    .join(", ");
export const standard = (e) => ["world", "real", "round"].includes(e.until);
export const key = (e) =>
  e.group?.trim().toLowerCase() || JSON.stringify([e.name, e.stat]);
const norm = (s) =>
  String(s || "")
    .trim()
    .toLowerCase();
export function linked(e, a) {
  if (!a) return false;
  if (e.until === "condition")
    return Array.from(a.statuses || []).some((x) => norm(x) === norm(e.link));
  function has(list) {
    return Object.values(list || {}).some(
      (i) =>
        i &&
        ((norm(i.name) === norm(e.link) &&
          Number(i.count ?? 1) > 0 &&
          (e.until === "carried" || i.equipped === true || i.equipped === 1)) ||
          has(i.contains) ||
          has(i.collapsed)),
    );
  }
  return has(a.system?.equipment?.carried);
}
export function bind(e, c, a) {
  if (!turns.includes(e.until)) return e;
  const fight = c.fights?.[e.combat];
  const caster = e.until.startsWith("caster");
  const matches =
    fight?.order.filter((t) =>
      caster ? t.id === e.caster : t.actor === a?.uuid,
    ) || [];
  if (matches.length !== 1 || fight.turn == null)
    throw Error(
      "Select a unique combatant in the active encounter for " +
        (caster ? "the caster" : a?.name || "the recipient") +
        ".",
    );
  const index = fight.order.indexOf(matches[0]);
  return {
    ...e,
    turnId: matches[0].id,
    turnName: matches[0].name,
    due: c.rounds[e.combat] + Number(index <= fight.turn),
  };
}
export function retained(e, c) {
  if (e.until === "uses") return Number.isSafeInteger(e.uses) && e.uses > 0;
  if (links.includes(e.until) || e.until === "manual") return true;
  if (["world", "real"].includes(e.until))
    return e.paused || e.end > c[e.until];
  const n = c.rounds[e.combat];
  if (!n) return false;
  if (e.until === "combat") return true;
  if (e.until === "round") return e.paused || n < e.end;
  if (!turns.includes(e.until)) return false;
  const fight = c.fights?.[e.combat],
    index = fight?.order.findIndex((t) => t.id === e.turnId) ?? -1;
  if (index < 0) return false;
  return (
    n < e.due ||
    (n === e.due &&
      (fight.turn < index ||
        (e.until.toLowerCase().endsWith("end") && fight.turn === index)))
  );
}
export const requirements = {
  condition: "Condition present",
  absent: "Condition absent",
  equipped: "Item equipped",
  carried: "Item carried",
  hpLow: "HP at or below",
  hpHigh: "HP at or above",
  fpLow: "FP at or below",
  fpHigh: "FP at or above",
};
export const pointsRule = (when) => /^(hp|fp)(Low|High)$/.test(when);
export function registeredStatus(id) {
  const list = globalThis.CONFIG?.statusEffects;
  return !list?.length || list.some((x) => norm(x.id) === norm(id));
}
export function requirementMet(e, a) {
  const { when, requirement } = e;
  if (!when) return true;
  if (!a || !Object.hasOwn(requirements, when) || !requirement) return false;
  if (pointsRule(when)) {
    const value = a.system?.[when.slice(0, 2).toUpperCase()]?.value;
    if (
      value == null ||
      String(value).trim() === "" ||
      !Number.isFinite(Number(value))
    )
      return false;
    return when.endsWith("Low")
      ? Number(value) <= Number(requirement)
      : Number(value) >= Number(requirement);
  }
  if (when === "absent" && (!a.statuses || !registeredStatus(requirement)))
    return false;
  const match = linked(
    { until: when === "absent" ? "condition" : when, link: requirement },
    a,
  );
  return when === "absent" ? !match : match;
}
export function active(e, c, a) {
  return (
    !e.paused &&
    retained(e, c) &&
    requirementMet(e, a) &&
    (!links.includes(e.until) || linked(e, a))
  );
}
export function effective(list, c, a) {
  const winners = new Map(),
    enabled = list.filter((e) => active(e, c, a));
  let live = enabled.filter((e) => !e.cast);
  for (const e of enabled.filter((e) => e.cast)) {
    if (e.stack === "cumulative") live.push(e);
    else live = merge({ effects: live }, e, c, [], a);
  }
  for (const e of live)
    if (e.stack === "highest") {
      const prev = winners.get(key(e));
      if (!prev || Math.abs(e.change) >= Math.abs(prev.change))
        winners.set(key(e), e);
    }
  return live.filter((e) => e.stack !== "highest" || winners.get(key(e)) === e);
}
export function merge(old, incoming, c, remove = [], actor) {
  let list = (old.effects || []).filter(
    (x) => retained(x, c) && !remove.includes(x.id),
  );
  if (!incoming) return list;
  let e = bind(incoming, c, actor);
  const same = (x) => x.name === e.name && x.stat === e.stat;
  const sameRule = (x) =>
    ((x.until !== "uses" && e.until !== "uses") ||
      (x.until === e.until &&
        x.useMode === e.useMode &&
        norm(x.useName) === norm(e.useName))) &&
    (x.when || "") === (e.when || "") &&
    (!e.when || norm(x.requirement) === norm(e.requirement)) &&
    (!e.when ||
      (!links.includes(x.until) && !links.includes(e.until)) ||
      (x.until === e.until && norm(x.link) === norm(e.link)));
  const group = (x) => key(x) === key(e);
  switch (e.stack || "refresh") {
    case "independent":
      break;
    case "highest":
      list = list.filter(
        (x) => !(same(x) && sameRule(x) && group(x) && x.change === e.change),
      );
      break;
    case "exclusive":
      list = list.filter((x) => !group(x));
      break;
    case "replace":
      list = list.filter((x) => !(e.group ? group(x) : x.name === e.name));
      break;
    case "cumulative": {
      const prior = list.filter(
        (x) =>
          same(x) &&
          sameRule(x) &&
          group(x) &&
          x.stack === "cumulative" &&
          !x.paused,
      );
      if (prior.length) {
        const sum = new Map();
        for (const m of [...prior, e].flatMap(mods))
          sum.set(m.stat, (sum.get(m.stat) || 0) + m.change);
        const extra = [...sum]
          .filter(([stat, n]) => stat !== e.stat && n)
          .map(([stat, change]) => ({ stat, change }));
        e = { ...e, change: sum.get(e.stat), extra };
        list = list.filter((x) => !prior.includes(x));
        if (!e.change && !extra.length) return list;
      }
      break;
    }
    default:
      list = list.filter((x) => !same(x));
  }
  return [...list, e];
}
export function timing(e, c) {
  const duration = durationText(e, c);
  return e.when
    ? duration + " / " + requirements[e.when] + " " + e.requirement
    : duration;
}
function durationText(e, c) {
  const u = e.until;
  if (u === "uses")
    return (
      e.uses +
      " use" +
      (e.uses === 1 ? "" : "s") +
      " left / " +
      (e.useMode === "named" ? e.useName : useModes[e.useMode])
    );
  if (u === "manual") return e.cast ? "Until spell ends" : "Until removed";
  if (u === "combat") return "Until combat ends";
  if (links.includes(u)) return u + " · " + e.link;
  if (turns.includes(u))
    return (
      (u.toLowerCase().endsWith("end") ? "End" : "Start") +
      " of " +
      e.turnName +
      "’s turn · round " +
      e.due
    );
  const left = e.paused
    ? e.remaining
    : e.end - (u === "round" ? c.rounds[e.combat] : c[u]);
  if (u === "round") return left + " round" + (left === 1 ? "" : "s");
  const s = Math.max(0, Math.ceil(left));
  return (
    Math.floor(s / 60) +
    "m " +
    (s % 60) +
    "s " +
    (u === "world" ? "game" : "real")
  );
}
export function manage(e, action, c) {
  if (action === "remove") return null;
  if (!retained(e, c)) throw Error("This effect has expired.");
  const next = { ...e },
    unit = e.until === "round" ? 1 : 60;
  if (action === "spend" && e.until === "uses" && !e.paused)
    return e.uses === 1 ? null : { ...e, uses: e.uses - 1 };
  if (action === "extend" && standard(e)) {
    if (e.paused) next.remaining += unit;
    else next.end += unit;
  } else if (action === "pause" && !e.paused) {
    next.paused = true;
    if (standard(e))
      next.remaining =
        e.end - (e.until === "round" ? c.rounds[e.combat] : c[e.until]);
  } else if (action === "resume" && e.paused) {
    delete next.paused;
    if (standard(e)) {
      next.end =
        e.remaining + (e.until === "round" ? c.rounds[e.combat] : c[e.until]);
      delete next.remaining;
    }
  } else throw Error("Effect changed. Check the current controls.");
  return next;
}
