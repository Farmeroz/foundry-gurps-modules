import { ID, clock, viewOf } from "./adapter.mjs";
import { effective, summary } from "./lifecycle.mjs";

export const labels = {
  good: "Beneficial",
  bad: "Harmful",
  neutral: "Neutral",
  none: "Hidden",
};
export function appearance(e) {
  const kind = Object.hasOwn(labels, e.marker)
    ? e.marker
    : e.change < 0
      ? "bad"
      : "good";
  return {
    kind,
    label: labels[kind],
    img: kind === "none" ? null : "modules/" + ID + "/icons/" + kind + ".svg",
  };
}
export function badge(e) {
  const { label, img } = appearance(e);
  return img
    ? '<img class="be-icon" src="' +
        img +
        '" alt="' +
        label +
        '" title="' +
        label +
        '">'
    : "";
}
export function descriptions(a, c) {
  return effective(viewOf(a).effects || [], c, a).flatMap((e) => {
    const { img, label } = appearance(e);
    if (!img) return [];
    return [
      {
        _id: e.id,
        name: e.name + " · " + summary(e) + " (" + label + ")",
        img,
        changes: [],
        statuses: [],
        flags: { [ID]: { visual: true } },
      },
    ];
  });
}
// Client-side display only. Never embed these in the actor or add status IDs.
const visuals = new WeakMap();
export function displayEffects(actor, c, Effect) {
  const data = descriptions(actor, c);
  if (!data.length) {
    visuals.delete(actor);
    return [];
  }
  const key = JSON.stringify(data);
  const old = visuals.get(actor);
  if (old?.key === key) return old.list;
  const list = data.map((d) => new Effect(d, { parent: actor }));
  visuals.set(actor, { key, list });
  return list;
}
const seen = new WeakMap();
export function redraw() {
  const c = clock();
  for (const token of globalThis.canvas?.tokens?.placeables || []) {
    if (!token.actor || token.destroyed || !token.drawEffects) continue;
    const next = JSON.stringify(descriptions(token.actor, c));
    const prev = seen.get(token);
    if (next === prev) continue;
    seen.set(token, next);
    if (prev === undefined && next === "[]") continue;
    Promise.resolve(token.drawEffects()).catch((error) =>
      console.warn(ID, error),
    );
  }
}
export function installMarkers() {
  let warned = false;
  libWrapper.register(
    ID,
    "CONFIG.Actor.documentClass.prototype.temporaryEffects",
    function (wrapped, ...args) {
      const native = wrapped(...args);
      try {
        if (!viewOf(this).effects?.length) return native;
        const extra = displayEffects(
          this,
          clock(),
          CONFIG.ActiveEffect.documentClass,
        );
        return extra.length ? [...native, ...extra] : native;
      } catch (error) {
        if (!warned) console.warn(ID, "Could not display effect icons", error);
        warned = true;
        return native;
      }
    },
    "WRAPPER",
  );
}
