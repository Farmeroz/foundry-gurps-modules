import { reserveLine } from "./reserves.mjs";
import { mods } from "./lifecycle.mjs";
const statuses = { HP: "reeling", FP: "exhausted" };
export const maximumNames = Object.keys(statuses).map((k) => "Maximum " + k);
export function planMaximums(system, result) {
  const changes = result.effects.flatMap(mods);
  for (const key of Object.keys(statuses)) {
    const target = "Maximum " + key;
    const delta = changes.reduce(
      (n, m) => (m.stat === target ? n + m.change : n),
      0,
    );
    if (!delta) continue;
    const pool = system[key],
      before = Number(pool?.max);
    const valid =
      Number.isSafeInteger(before) &&
      before > 0 &&
      Number.isSafeInteger(before + delta);
    const problem = !valid
      ? target + " unavailable"
      : before + delta < 1
        ? target + " must remain at least 1"
        : null;
    if (problem) {
      (result.maximumErrors ??= []).push(problem);
      result.warnings.push(problem);
      if (!valid) continue;
    }
    // A supporting bonus can end before an existing penalty. Keep a usable maximum.
    const after = Math.max(1, before + delta);
    if (after === before) continue;
    result.edits.push([pool, "max", after]);
    (result.maximums ??= {})[key] = { before, after };
  }
}
export function currentPools(actor, effect) {
  return mods(effect)
    .flatMap((m) => {
      if (!maximumNames.includes(m.stat)) return reserveLine(actor, m.stat);
      const key = m.stat.slice(8),
        pool = actor.system?.[key];
      if (pool?.max == null) return [key + " unavailable"];
      return [
        key +
          " " +
          pool.value +
          " / " +
          pool.max +
          (Number(pool.value) > Number(pool.max) ? " (above maximum)" : ""),
      ];
    })
    .join(" · ");
}
export function originalPools(actor, previous) {
  const pools = {};
  for (const [key, { before, after }] of Object.entries(
    previous?.maximums || {},
  )) {
    const pool = actor.system[key];
    if (pool?.max === after) pools[key] = { ...pool, max: before };
  }
  return pools;
}

const pending = new WeakMap();
function automatic(actor) {
  const g = globalThis.game;
  if (!g?.user?.isGM || !g.users) return false;
  const leader =
    g.users.activeGM ??
    Array.from(g.users)
      .filter((u) => u.active && u.isGM)
      .sort((a, b) => a.id.localeCompare(b.id))[0];
  return (
    leader?.id === g.user.id &&
    !actor.pack &&
    (actor.isToken
      ? actor.token?.actor === actor
      : g.actors?.get?.(actor.id) === actor) &&
    g.settings.get("gurps", "automatic-onethird")
  );
}
// GGA handles current-value updates itself. Only reconcile crossings caused by
// changed maximums, after actor preparation has finished and only on one GM.
export function watchMaximums(actor, previous, next) {
  if (!previous?.maximums && !next?.maximums) return;
  if (!automatic(actor)) return;
  const keys = Object.keys(statuses).filter(
    (k) => previous?.maximums?.[k]?.after !== next?.maximums?.[k]?.after,
  );
  if (!keys.length) return;
  let job = pending.get(actor);
  if (!job) {
    job = new Map();
    pending.set(actor, job);
    queueMicrotask(async () => {
      try {
        for (const [key, before] of job) {
          job.delete(key);
          if (!automatic(actor)) break;
          const pool = actor.system[key];
          if (!pool || !Number.isFinite(Number(pool.value))) continue;
          const active = pool.value < pool.max / 3;
          const status = statuses[key];
          if (
            active === pool.value < before / 3 ||
            active === !!actor.system.conditions?.[status]
          )
            continue;
          await actor.toggleStatusEffect(status, { active });
        }
      } catch (err) {
        console.warn("Temporary HP/FP threshold update failed", err);
        globalThis.ui?.notifications?.warn(
          "Check Reeling and Exhaustion for the changed maximum.",
        );
      } finally {
        pending.delete(actor);
      }
    });
  }
  for (const k of keys) {
    if (job.has(k)) continue;
    const old = previous?.maximums?.[k]?.after ?? next?.maximums?.[k]?.before;
    if (old != null) job.set(k, old);
  }
}
