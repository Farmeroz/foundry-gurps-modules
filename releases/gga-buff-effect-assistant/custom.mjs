import { originalPools } from "./maximum.mjs";
import { viewOf, clock, report } from "./adapter.mjs";
import { effective, mods } from "./lifecycle.mjs";
import { deltas } from "./attributes.mjs";
const ID = "gga-additional-attributes";
const custom = (s) => s?.startsWith("Custom: ");
export function definitions() {
  const mod = globalThis.game?.modules?.get?.(ID);
  if (!mod?.active || !mod.api?.temporaryModifiers) return [];
  return mod.api
    .getConfiguration()
    .definitions.filter((d) => !d.nativeTarget && d.kind !== "pool");
}
export function validateCustom(actor, e) {
  const requested = mods(e).filter((m) => custom(m.stat));
  if (!requested.length) return;
  const defs = definitions();
  if (!defs.length)
    throw Error(
      "Enable Additional Attributes with temporary modifier support and define a custom score.",
    );
  const values = game.modules.get(ID).api.getAttributes(actor);
  for (const m of requested) {
    const def = defs.find((d) => d.id === m.stat.slice(8));
    if (!def || !values[def.id]?.enabled)
      throw Error(
        (def?.name || m.stat) + " is unavailable for " + actor.name + ".",
      );
  }
}
export function supply(actor, out) {
  if (typeof actor?.getFlag !== "function") return;
  const effects = effective(viewOf(actor).effects || [], clock(), actor);
  if (!effects.length) return;
  const { r, speed, move, dodge } = deltas(
    effects.filter((e) => e.cascade !== false),
    actor.system,
  );
  const original = originalPools(actor, report(actor));
  for (const k of ["HP", "FP"]) {
    const max = Number((original[k] ?? actor.system[k])?.max),
      delta = r("Maximum " + k);
    if (delta && Number.isSafeInteger(max) && max > 0)
      out.native.set(k, Math.max(1 - max, delta));
  }
  const iq = r("IQ"),
    per = r("Per") + iq,
    will = r("Will") + iq;
  for (const [k, n] of Object.entries({
    ST: r("ST"),
    DX: r("DX"),
    HT: r("HT"),
    IQ: iq,
    Will: will,
    Per: per,
    WILL: will,
    PER: per,
    BasicSpeed: speed,
    BasicMove: move,
    Dodge: dodge,
    FrightCheck: will + r("Fright Check"),
    Vision: per,
    Hearing: per,
    TasteSmell: per,
    Touch: per,
  }))
    if (n) out.native.set(k, n);
  for (const e of effects)
    for (const m of mods(e)) {
      if (m.stat.startsWith("Pool: ") && out.pools) {
        const id = m.stat.slice(6);
        out.pools.set(id, (out.pools.get(id) || 0) + m.change);
        continue;
      }
      if (!custom(m.stat)) continue;
      const map = e.cascade === false ? out.direct : out.related,
        id = m.stat.slice(8);
      map.set(id, (map.get(id) || 0) + m.change);
    }
}
export function installCustom() {
  Hooks.on(ID + ".temporaryModifiers", supply);
}
