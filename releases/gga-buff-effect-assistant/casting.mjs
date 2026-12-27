import { ID, clock, refresh, stateOf } from "./adapter.mjs";
import { makeEffect } from "./engine.mjs";
export const CA = "gga-casting-assistant";
const normal = (s) =>
  String(s ?? "")
    .trim()
    .toLowerCase();
export function castingAPI() {
  const mod = globalThis.game?.modules?.get?.(CA);
  return mod?.active && typeof mod.api?.getActiveEffects === "function"
    ? mod.api
    : null;
}
export function combined(a, state) {
  if (!castingAPI()) return state;
  const data = a.getFlag(ID, "casting");
  if (data?.recipient !== a.uuid || !data?.effects?.length) return state;
  return { ...state, effects: [...(state.effects || []), ...data.effects] };
}
const leader = () =>
  globalThis.game?.user?.isGM &&
  (
    game.users.activeGM ||
    Array.from(game.users)
      .filter((u) => u.active && u.isGM)
      .sort((a, b) => a.id.localeCompare(b.id))[0]
  )?.id === game.user.id;
const presets = () => game.settings.get(ID, "presets") || [];
const tracking = (a) => a.getFlag(CA, "tracking")?.effects || [];
const skipped = new Set();
let validate;
export async function reconcile(check = validate) {
  const api = castingAPI();
  if (!api || !leader()) return;
  const links = presets().flatMap((p) =>
    (p.spells || []).map((s) => ({ ...s, p })),
  );
  const actors = new Map();
  for (const a of game.actors) actors.set(a.uuid, a);
  for (const scene of game.scenes || [])
    for (const t of scene.tokens || []) {
      if (!t.actorLink && t.actor) actors.set(t.actor.uuid, t.actor);
    }
  // Use tracking only to narrow the candidates. The public API confirms every outcome.
  const candidates = new Map();
  for (const link of links) {
    const caster = actors.get(link.uuid);
    if (!caster) continue;
    for (const cast of tracking(caster)) {
      if (cast.status !== "active" || normal(cast.name) !== normal(link.name))
        continue;
      for (const t of cast.targets || []) {
        if (t.status !== "affected") continue;
        if (!candidates.has(t.actorUuid))
          candidates.set(t.actorUuid, new Map());
        candidates
          .get(t.actorUuid)
          .set(JSON.stringify([caster.uuid, cast.id]), {
            link,
            started: cast.startedAt || 0,
          });
      }
    }
  }
  const errors = [];
  for (const a of actors.values()) {
    try {
      const old = a.getFlag(ID, "casting");
      const prev = old?.recipient === a.uuid ? old.effects || [] : [];
      const possible = candidates.get(a.uuid);
      if (!prev.length && !possible) continue;
      let effects = [];
      if (possible && a.system?.attributes?.ST) {
        const rows = await api.getActiveEffects(a.uuid);
        for (const row of rows) {
          const key = JSON.stringify([row.casterUuid, row.id]);
          const hit = possible.get(key);
          if (
            !hit ||
            row.schema !== 2 ||
            row.actorUuid !== a.uuid ||
            row.state !== "active" ||
            row.received !== true ||
            row.targetStatus !== "affected" ||
            row.pending ||
            normal(row.name) !== normal(hit.link.name)
          )
            continue;
          if (
            row.endsAt !== null &&
            (!Number.isFinite(row.endsAt) || row.endsAt <= game.time.worldTime)
          )
            continue;
          possible.delete(key);
          const { link, started } = hit;
          const id =
            prev.find((e) => e.cast?.key === key)?.id ||
            foundry.utils.randomID();
          const e = makeEffect(
            {
              ...link.p.values,
              until: "manual",
              source: row.name + " / " + row.casterName,
            },
            clock(),
            id,
          );
          e.cast = { key, started, caster: row.casterUuid, id: row.id };
          if (row.endsAt !== null) {
            e.until = "world";
            e.end = row.endsAt;
          }
          effects.push(e);
        }
        effects.sort(
          (a, b) =>
            a.cast.started - b.cast.started ||
            a.cast.key.localeCompare(b.cast.key),
        );
      }
      if (check && effects.length) {
        try {
          check(a, stateOf(a), clock(), effects);
          skipped.delete(a.uuid);
        } catch (err) {
          effects = [];
          if (!skipped.has(a.uuid)) {
            skipped.add(a.uuid);
            console.warn(ID, err);
            ui.notifications.warn(
              "Linked spells skipped for " +
                String(a.name)
                  .replaceAll("&", "&amp;")
                  .replaceAll("<", "&lt;") +
                ". Check ST, Basic Lift, maximum HP and FP, custom attributes and resource names.",
            );
          }
        }
      } else skipped.delete(a.uuid);
      if (!leader()) return;
      if (JSON.stringify(prev) !== JSON.stringify(effects)) {
        await a.setFlag(ID, "casting", { recipient: a.uuid, effects });
        refresh(a);
      }
    } catch (error) {
      errors.push(error);
    }
  }
  if (errors.length) throw new AggregateError(errors, "Spell sync failed");
}
let busy = false,
  dirty = false,
  timer,
  cleared = false;
export function schedule() {
  if (
    !leader() ||
    !castingAPI() ||
    (cleared && !presets().some((p) => p.spells?.length))
  )
    return;
  dirty = true;
  if (busy || timer) return;
  timer = setTimeout(async () => {
    timer = null;
    busy = true;
    try {
      while (dirty) {
        dirty = false;
        const empty = !presets().some((p) => p.spells?.length);
        await reconcile();
        cleared = empty;
      }
    } catch (err) {
      console.error(ID, err);
      ui.notifications.warn(
        "Spell sync failed. Check linked effects in Casting Assistant.",
      );
    } finally {
      busy = false;
    }
  }, 80);
}
export function watchCasting(check) {
  validate = check;
  if (!game.user.isGM) return;
  for (const hook of [
    "createActor",
    "deleteActor",
    "createToken",
    "deleteToken",
    "deleteScene",

    "updateWorldTime",
    "canvasReady",
  ])
    Hooks.on(hook, schedule);
  // A different GM may have removed the last link while we were secondary.
  Hooks.on("userConnected", () => {
    cleared = false;
    schedule();
  });
  for (const hook of ["updateActor", "updateToken"])
    Hooks.on(hook, (doc, changes) => {
      if (
        skipped.has(doc.uuid) ||
        JSON.stringify(changes).includes(CA) ||
        changes.actorLink !== undefined ||
        changes.actorId !== undefined
      )
        schedule();
    });
  setTimeout(schedule, 0);
  setInterval(() => {
    schedule();
  }, 30000);
}
export function mountCasting(root, rows, pick, update) {
  if (!castingAPI()) return;
  const doc = root.ownerDocument,
    box = doc.createElement("details");
  box.innerHTML =
    '<summary>Link a preset to Casting Assistant</summary><small>Choose a saved preset above. Matching spells use their own affected targets and duration, including spells already running.</small><div class="be-toolbar"><select aria-label="Caster"></select><input aria-label="Tracked spell name" placeholder="Exact spell name"><button type="button">Link spell</button></div><div class="be-links"></div><small role="status"></small>';
  root.querySelector(".be-shortcuts").after(box);
  const select = box.querySelector("select"),
    input = box.querySelector("input"),
    note = box.querySelector("small[role]"),
    list = box.querySelector(".be-links");
  for (const r of [{ label: "Choose caster", key: "" }, ...rows]) {
    const o = doc.createElement("option");
    o.textContent = r.label;
    o.value = r.key;
    select.append(o);
  }
  input.onkeydown = (e) => {
    if (e.key === "Enter") {
      e.preventDefault();
      e.stopPropagation();
    }
  };
  function draw() {
    list.replaceChildren();
    for (const p of presets())
      for (const s of p.spells || []) {
        const b = doc.createElement("button");
        b.type = "button";
        b.textContent =
          "Unlink " + s.label + " / " + s.name + " from " + p.name;
        b.onclick = () => save(p, s, true);
        list.append(b);
      }
  }
  let writing = false;
  async function save(p, s, remove) {
    if (writing) return;
    writing = true;
    try {
      const all = presets(),
        current = all.find((x) => x.id === p?.id);
      if (!current || !s.uuid || !s.name)
        throw Error("Choose a preset, caster and spell name.");
      if (!remove && current.values?.until === "uses")
        throw Error(
          "Use a macro for consumable presets. Linked spells control their own duration.",
        );
      const same = (x) =>
        x.uuid === s.uuid && normal(x.name) === normal(s.name);
      if (!remove && all.some((x) => x.spells?.some(same)))
        throw Error("Unlink the existing spell first.");
      const next = all.map((x) =>
        x !== current
          ? x
          : {
              ...x,
              spells: remove
                ? (x.spells || []).filter((y) => !same(y))
                : [...(x.spells || []), s],
            },
      );
      await game.settings.set(ID, "presets", next);
      update(next);
      draw();
      note.textContent = remove
        ? "Spell unlinked."
        : "Spell linked to " + current.name + ".";
    } catch (err) {
      note.textContent = err.message;
    } finally {
      writing = false;
    }
  }
  box.querySelector("button").onclick = () =>
    save(pick(), {
      uuid: select.value,
      label: rows.find((r) => r.key === select.value)?.label,
      name: input.value.trim(),
    });
  box.ontoggle = draw;
  return draw;
}
