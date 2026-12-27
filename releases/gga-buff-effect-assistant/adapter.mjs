import { watchMaximums } from "./maximum.mjs";
import { drWarnings } from "./dr.mjs";
import { combined } from "./casting.mjs";
export const viewOf = (a) => combined(a, stateOf(a));
import { movement } from "./attributes.mjs";
import { recheck } from "./lifting.mjs";
import { effective } from "./lifecycle.mjs";
import { plan } from "./engine.mjs";
export const ID = "gga-buff-effect-assistant";
export const stateOf = (a) => a.getFlag(ID, "state") || {};
export function clock() {
  const fights = Object.fromEntries(
    Array.from(game.combats || [], (b) => [
      b.id,
      {
        turn: b.turn,
        order: Array.from(b.turns || [], (t) => ({
          id: t.id,
          actor: t.actor?.uuid,
          name: t.name || t.actor?.name || "Combatant",
        })),
      },
    ]),
  );
  return {
    fights,
    world: game.time?.worldTime ?? 0,
    real: (game.time?.serverTime ?? Date.now()) / 1000,
    combat: game.combat?.id,
    rounds: Object.fromEntries(
      Array.from(game.combats || [], (c) => [c.id, c.round]),
    ),
  };
}
const changes = new WeakMap();
// Keep only weak references to synthetic actors we've actually prepared.
// Do not materialise every scene's token actors on each one-second tick.
const synthetic = new Map();
function snapshot(view, effects) {
  return effects.length
    ? JSON.stringify([
        effects,
        view.rules,
        view.base,
        view.liftBase,
        view.progression,
      ])
    : "";
}
export function restore(actor) {
  for (const [obj, key, old, value, absent] of changes.get(actor)?.undo || [])
    if (obj[key] === value) {
      if (absent) delete obj[key];
      else obj[key] = old;
    }
  changes.delete(actor);
}
export function derive(actor, c) {
  const view = viewOf(actor);
  const result = plan(actor.system, view, c, actor);
  if (actor.isToken && actor.uuid && actor.token && view.effects?.length)
    synthetic.set(actor.uuid, new WeakRef(actor));
  result.warnings.push(...drWarnings(actor.system, result.effects));
  const undo = [];
  changes.set(actor, {
    undo,
    ...result,
    snapshot: snapshot(view, result.effects),
  });
  try {
    for (const [obj, key, value] of result.edits) {
      undo.push([obj, key, obj[key], value]);
      obj[key] = value;
    }
    recheck(actor, result, undo);
    for (const k of ["parry", "block"]) {
      if (!result.edits.some(([, key]) => key === k) || !actor.getEquipped)
        continue;
      const field = "equipped" + k,
        old = actor.system[field],
        val = actor.getEquipped(k)[1];
      undo.push([
        actor.system,
        field,
        old,
        val,
        !Object.hasOwn(actor.system, field),
      ]);
      actor.system[field] = val;
    }
  } catch (e) {
    restore(actor);
    throw e;
  }
  return result;
}
export const report = (a) => changes.get(a);
export function install() {
  libWrapper.register(
    ID,
    "CONFIG.Actor.documentClass.prototype._calculateEncumbranceIssues",
    function (wrapped, ...args) {
      const list = viewOf(this).effects;
      if (!list?.length) return wrapped(...args);
      return movement(this, effective(list, clock(), this), wrapped, args);
    },
    "WRAPPER",
  );

  libWrapper.register(
    ID,
    "CONFIG.Actor.documentClass.prototype.calculateDerivedValues",
    function (wrapped, ...args) {
      const previous = report(this);
      restore(this);
      const result = wrapped(...args);
      try {
        if (viewOf(this).effects?.length) derive(this, clock());
        watchMaximums(this, previous, report(this));
      } catch (e) {
        console.error(ID, e);
      }
      return result;
    },
    "WRAPPER",
  );
}
export function refresh(a) {
  a.prepareData();
  a.render(false);
}
export function tick() {
  const c = clock();
  const actors = new Set([
    ...game.actors,
    ...(globalThis.canvas?.tokens?.placeables || []).map((t) => t.actor),
  ]);
  for (const [uuid, ref] of synthetic) {
    const a = ref.deref(),
      token = a?.token;
    if (
      !token ||
      token.actorLink ||
      token.parent?.tokens?.get(token.id) !== token ||
      token.actor !== a ||
      !report(a)
    ) {
      synthetic.delete(uuid);
      continue;
    }
    actors.add(a);
  }
  for (const a of actors) {
    if (!a) continue;
    const view = viewOf(a),
      effects = view.effects;
    if (!effects?.length) {
      if (report(a)?.effects?.length) refresh(a);
      continue;
    }
    const current = snapshot(view, effective(effects, c, a));
    if (current !== (report(a)?.snapshot ?? "")) refresh(a);
  }
}
