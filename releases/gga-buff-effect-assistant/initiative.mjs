import { ID, report } from "./adapter.mjs";
const initiative = "gga-initiative-assistant";
const attributes = "gga-additional-attributes";
export const hasInitiative = () =>
  !!globalThis.game?.modules?.get?.(initiative)?.active;

// Copy only fields still at their pre-effect values. Respect later roll-data overrides.
export function initiativeData(actor, data) {
  if (!data || !actor.system) return data;
  let next = data;
  for (const [obj, key, before, after] of report(actor)?.undo || []) {
    if (key !== "value" || obj.value !== after || before === after) continue;
    if (obj === actor.system.basicspeed && data.basicspeed?.value === before) {
      next = { ...next, basicspeed: { ...data.basicspeed, value: after } };
      continue;
    }
    const name = Object.keys(actor.system.attributes || {}).find(
      (k) => actor.system.attributes[k] === obj,
    );
    if (name && data.attributes?.[name]?.value === before) {
      next = {
        ...next,
        attributes: {
          ...next.attributes,
          [name]: { ...data.attributes[name], value: after },
        },
      };
    }
  }
  const mod = game.modules.get(attributes);
  if (
    !mod?.active ||
    !mod.api?.temporaryModifiers ||
    !mod.api?.getAttributes ||
    "beScores" in next
  )
    return next;
  // Read when consumed, so ordinary actor data requests need no extra formula evaluation.
  let scores;
  return {
    ...next,
    get beScores() {
      if (scores) return scores;
      scores = {};
      try {
        for (const [id, v] of Object.entries(mod.api.getAttributes(actor))) {
          if (
            v.enabled &&
            ["score", "number"].includes(v.kind) &&
            Number.isFinite(v.effective) &&
            /^[A-Za-z_][A-Za-z0-9_]*$/.test(id) &&
            !Object.hasOwn(Object.prototype, id)
          )
            scores[id] = v.effective;
        }
      } catch (error) {
        console.warn(ID, "Custom initiative scores unavailable", error);
      }
      return scores;
    },
  };
}
export function installInitiative() {
  if (!hasInitiative()) return;
  libWrapper.register(
    ID,
    "CONFIG.Actor.documentClass.prototype.getRollData",
    function (wrapped, ...args) {
      const data = wrapped(...args);
      try {
        return initiativeData(this, data);
      } catch (error) {
        console.warn(ID, error);
        return data;
      }
    },
    "WRAPPER",
  );
}
