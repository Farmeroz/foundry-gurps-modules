import { ID, viewOf, report, clock } from "./adapter.mjs";
import { effective, mods } from "./lifecycle.mjs";
const norm = (s) =>
  String(s ?? "")
    .trim()
    .toLowerCase();
const prefix = "DR at location: ";
const all = "DR (all locations)";
export function adjustments(actor) {
  if (!actor?.getFlag || report(actor)?.outOfRange) return [];
  const effects = viewOf(actor).effects;
  if (!effects?.length) return [];
  return effective(effects, clock(), actor)
    .flatMap(mods)
    .filter((m) => m.stat === all || m.stat.startsWith(prefix));
}
function at(list, where) {
  const name = norm(where);
  return list.reduce(
    (sum, m) =>
      sum +
      (m.stat === all || norm(m.stat.slice(prefix.length)) === name
        ? m.change
        : 0),
    0,
  );
}
export const drModifier = (actor, where) => at(adjustments(actor), where);
export function drWarnings(system, effects) {
  const changes = effects
    .flatMap(mods)
    .filter((m) => m.stat === all || m.stat.startsWith(prefix));
  if (!changes.length) return [];
  const names = Object.values(system.hitlocations || {})
    .map((r) => norm(r?.where))
    .filter(Boolean);
  const warnings = changes
    .filter(
      (m) =>
        !names.length ||
        (m.stat !== all && !names.includes(norm(m.stat.slice(prefix.length)))),
    )
    .map((m) => m.stat + " (no matching hit location)");
  const la = globalThis.game?.modules?.get?.("gurps-layered-armour");
  if (la?.active && !la.api?.temporaryDR)
    warnings.push("Layered locations need the Layered Armour 0.4.2 test build");
  return warnings;
}
// GGA may save system.hitlocations when equipment changes. Adjust only its read-only damage entries.
export function adjustedEntries(actor, entries) {
  const changes = adjustments(actor);
  if (!changes.length) return entries;
  return entries.map((entry) => {
    const delta = at(changes, entry.where);
    if (!delta) return entry;
    const adjust = (n) => Math.max(0, Number(n) + delta);
    const copy = Object.assign(
      Object.create(Object.getPrototypeOf(entry)),
      entry,
    );
    copy._dr = adjust(entry._dr);
    if (entry.split)
      copy.split = Object.fromEntries(
        Object.entries(entry.split).map(([k, n]) => [
          k,
          n == null || n === "" ? n : adjust(n),
        ]),
      );
    // Native getDR uses a truthy test, so a split reduced to zero needs explicit handling.
    Object.defineProperty(copy, "getDR", {
      value(type) {
        const v = type && this.split?.[type];
        return type && Number.isFinite(v) ? v : this._dr;
      },
    });
    return copy;
  });
}
export function installDR() {
  libWrapper.register(
    ID,
    "CONFIG.Actor.documentClass.prototype.hitLocationsWithDR",
    function (wrapped, ...args) {
      const entries = wrapped(...args);
      try {
        return adjustedEntries(this, entries);
      } catch (error) {
        console.warn(ID, error);
        return entries;
      }
    },
    "WRAPPER",
  );
}
