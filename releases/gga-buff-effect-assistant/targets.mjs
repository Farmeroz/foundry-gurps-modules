import { mountCasting } from "./casting.mjs";
import { primaryName, editor, moreValues } from "./editor.mjs";
import { makeEffect, parseChange, signed } from "./engine.mjs";
import { badge, appearance } from "./markers.mjs";
import { ID } from "./adapter.mjs";
import { createShortcut } from "./shortcut.mjs";
export function catalogue(world, tokens) {
  const map = new Map();
  function add(actor, token) {
    if (
      !actor?.uuid ||
      !actor.system?.attributes?.ST ||
      actor.isOwner === false
    )
      return;
    const key = actor.uuid;
    const row = map.get(key) || {
      actor,
      key,
      aliases: [],
      tokens: [],
      world: false,
      folder: actor.folder?.name || "",
    };
    if (token) {
      row.aliases.push(token.name || actor.name);
      row.tokens.push(token);
    } else row.world = true;
    map.set(key, row);
  }
  for (const actor of world) add(actor);
  for (const t of tokens) add(t.actor, t);
  const labels = new Map();
  const list = [...map.values()]
    .map((row) => {
      const names = [...new Set([...row.aliases, row.actor.name])];
      const label = names.join(" / ");
      labels.set(label, (labels.get(label) || 0) + 1);
      const origin = row.world
        ? row.aliases.length
          ? "Linked"
          : "Actor"
        : "Unlinked token";
      return {
        ...row,
        label,
        origin,
        search: [label, row.folder, origin].join(" ").toLowerCase(),
      };
    })
    .sort((a, b) => a.label.localeCompare(b.label));
  return list.map((r) =>
    labels.get(r.label) > 1
      ? {
          ...r,
          label:
            r.label +
            " · " +
            (r.world
              ? "Actor"
              : r.key.split(".").at(-3)?.slice(-6) || r.key.slice(-6)) +
            " " +
            r.key.slice(-5),
        }
      : r,
  );
}
export const current = () =>
  catalogue(game.actors, globalThis.canvas?.scene?.tokens || []);
export const selected = () => [
  ...new Set(
    (globalThis.canvas?.tokens?.controlled || [])
      .map((t) => t.actor?.uuid)
      .filter(Boolean),
  ),
];
// Compare token UUIDs before deduplicating actors. Two linked copies can
// have different dispositions or be in different encounters.
export function groupContext(g = globalThis.game) {
  const targeted = new Set(),
    combat = new Set(),
    actors = new Set();
  for (const t of g?.user?.targets || []) {
    const uuid = (t.document ?? t).uuid;
    if (uuid) targeted.add(uuid);
  }
  for (const c of g?.combat?.combatants || []) {
    const uuid = c.token?.uuid;
    if (uuid) combat.add(uuid);
    else if (!c.tokenId && c.actor?.uuid) actors.add(c.actor.uuid);
  }
  return { targeted, combat, actors };
}
const dispositions = { friendly: 1, neutral: 0, hostile: -1 };
export function filter(
  rows,
  scope,
  query,
  group = "all",
  side = "all",
  ctx = groupContext(),
) {
  const words = query.trim().toLowerCase().split(/\s+/);
  return rows.filter((r) => {
    if (scope === "world" && !r.world) return false;
    if (group === "players" && !r.actor.hasPlayerOwner) return false;
    const actorMatch = group === "combat" && ctx.actors.has(r.key);
    const tokenFilter =
      group === "targeted" ||
      (group === "combat" && !actorMatch) ||
      side !== "all";
    if (!tokenFilter)
      return (
        (scope !== "scene" || r.aliases.length > 0) &&
        words.every((w) => r.search.includes(w))
      );
    return r.tokens.some((t) => {
      if (
        t.parent?.tokens?.get &&
        (t.parent.tokens.get(t.id) !== t || t.actor?.uuid !== r.key)
      )
        return false;
      if (group === "targeted" && !ctx.targeted.has(t.uuid)) return false;
      if (group === "combat" && !actorMatch && !ctx.combat.has(t.uuid))
        return false;
      if (
        side !== "all" &&
        (!Object.hasOwn(dispositions, side) ||
          t.disposition !== dispositions[side])
      )
        return false;
      const search = [t.name, r.actor.name, r.folder, r.origin]
        .join(" ")
        .toLowerCase();
      return words.every((w) => search.includes(w));
    });
  });
}
export function recall(rows, keys, preset, keep = false) {
  const wanted =
    !keep && preset.targets?.length
      ? preset.targets
      : keys.map((key) => ({ key }));
  const available = new Set(rows.map((r) => r.key));
  return {
    keys: [
      ...new Set(wanted.filter((t) => available.has(t.key)).map((t) => t.key)),
    ],
    missing: wanted.filter((t) => !available.has(t.key)),
  };
}
export function presetOf(name, values, rows, id) {
  name = name.trim();
  if (!name) throw Error("Give this preset a name.");
  makeEffect(
    values,
    { rounds: { test: 1 }, combat: "test", world: 0, real: 0 },
    id,
  );
  return {
    id,
    name,
    values,
    targets: rows.map(({ key, label }) => ({ key, label })),
  };
}
export const controls = `<div class="be-toolbar be-shortcuts"><select class="be-presets" aria-label="Saved presets"></select><button type="button" class="be-load">Load</button><button type="button" class="be-macro" title="Use the saved preset and add it to a free hotbar slot">Create macro</button><button type="button" class="be-delete" title="Delete preset" aria-label="Delete preset"><i class="fa-solid fa-trash"></i></button></div>
 <div class="be-toolbar"><b class="be-count">Targets</b><button type="button" class="be-add">Add selected</button><button type="button" class="be-clear">Clear</button></div>
 <div class="be-chips"></div>
 <div class="be-search"><input type="search" class="be-query" placeholder="Find by name or folder" aria-label="Find targets"><select class="be-scope" aria-label="Target source"><option value="all">All</option><option value="scene">Scene tokens</option><option value="world">World actors</option></select></div>
 <details class="be-groups"><summary>Group targeting</summary>
 <div class="be-group-controls">
 <select class="be-group" aria-label="Recipient group"><option value="all">Any group</option><option value="targeted">My targets</option><option value="combat">In combat</option><option value="players">Player-owned</option></select>
 <select class="be-side" aria-label="Token disposition"><option value="all">Any disposition</option><option value="friendly">Friendly</option><option value="neutral">Neutral</option><option value="hostile">Hostile</option></select>
 <button type="button" class="be-bulk" disabled>Add matches</button></div>
 <small class="be-group-help" role="status"></small></details>
 <div class="be-results"></div><small class="be-note" role="status"></small>`;
export const saveControls = `<details class="be-save-box"><summary>Save as preset</summary>
 <div class="be-toolbar"><input class="be-name" maxlength="70" placeholder="Preset name" aria-label="Preset name"><button type="button" class="be-store">Save preset</button></div>
 <label class="be-line"><input class="be-bind" type="checkbox" checked>Remember these targets</label>
 <small class="be-feedback" role="status"></small></details><div class="be-reviews"></div>`;
export function mount(root, rows, initial, renderActor, lock, roster = false) {
  const q = (s) => root.querySelector(".be-" + s);
  const index = new Map(rows.map((r) => [r.key, r]));
  const cache = new Map();
  let keys = new Set(initial.filter((k) => index.has(k)));
  let presets = game.settings.get(ID, "presets") || [];
  let saving = false;
  const chosen = () => [...keys].map((k) => index.get(k));
  const field = (k) => root.querySelector('[name="' + k + '"]');
  const loadEditor = editor(root, field, chosen);
  function preview() {
    const change = parseChange(field("change").value, field("stat").value);
    const e = { change, marker: field("marker").value };
    const valid =
      Number.isInteger(
        change * (field("stat").value === "Basic Speed" ? 4 : 1),
      ) &&
      change !== 0 &&
      Math.abs(change) <= 99;
    q("preview").innerHTML = valid
      ? badge(e) + signed(change) + " · " + appearance(e).label
      : field("stat").value === "Basic Speed"
        ? "Use 0.25 steps"
        : "Use a non-zero integer";
  }
  q("sign").onclick = () => {
    const n = parseChange(field("change").value, field("stat").value);
    field("change").value = signed(n ? -n : -1);
    preview();
  };
  field("change").addEventListener("input", preview);
  field("stat").addEventListener("change", preview);
  field("marker").addEventListener("change", preview);
  preview();
  const button = (parent, text, handler) => {
    const b = root.ownerDocument.createElement("button");
    b.type = "button";
    b.textContent = text;
    b.addEventListener("click", handler);
    parent.append(b);
    return b;
  };
  const description = (r) =>
    [r.label, r.origin, r.folder].filter(Boolean).join(" · ");
  function matches() {
    const expanded = q("groups").open;
    return filter(
      rows,
      q("scope").value || "all",
      q("query").value,
      expanded ? q("group").value || "all" : "all",
      expanded ? q("side").value || "all" : "all",
    ).filter((r) => !keys.has(r.key));
  }
  let shown = [];
  function results() {
    const target = q("results");
    target.replaceChildren();
    const list = matches();
    shown = list.map((r) => r.key);
    const narrowed =
      !!q("query").value.trim() ||
      [q("group"), q("side"), q("scope")].some(
        (el) => el.value && el.value !== "all",
      );
    q("bulk").disabled = !narrowed || !list.length;
    q("bulk").textContent = narrowed ? "Add " + list.length : "Add matches";
    q("group-help").textContent = narrowed
      ? "Review the added names before applying. Linked tokens share one actor."
      : "Choose a group, filter or search before adding everyone who matches.";
    if (
      keys.size &&
      !q("groups").open &&
      !q("query").value &&
      q("scope").value === "all" &&
      root.ownerDocument.activeElement !== q("query")
    )
      return;
    for (const r of list)
      button(target, "+ " + description(r), () => {
        keys.add(r.key);
        if (!q("groups").open) q("query").value = "";
        draw();
      });
    if (!list.length) target.textContent = "No other matching targets.";
  }
  function draw() {
    q("count").textContent = "Targets (" + keys.size + ")";
    q("chips").replaceChildren();
    q("reviews").replaceChildren();
    for (const r of chosen()) {
      const chip = button(q("chips"), r.label + " ×", () => {
        keys.delete(r.key);
        draw();
      });
      chip.title = description(r);
      if (!cache.has(r.key)) cache.set(r.key, renderActor(r, cache.size));
      q("reviews").append(cache.get(r.key).element);
    }
    q("clear").disabled = !keys.size;
    q("bind").disabled = !keys.size;
    lock(!keys.size || saving);
    results();
  }
  q("groups").addEventListener("toggle", results);
  for (const k of ["group", "side"]) q(k).addEventListener("change", results);
  q("bulk").onclick = () => {
    if (!q("groups").open || q("bulk").disabled) return;
    const live = matches().map((r) => r.key);
    if (JSON.stringify(live) !== JSON.stringify(shown)) {
      results();
      q("note").textContent = "Matches changed. Review the list and add again.";
      return;
    }
    for (const k of live) keys.add(k);
    q("note").textContent =
      "Added " + live.length + ". Check the targets above before applying.";
    draw();
  };
  q("query").addEventListener("input", results);
  q("query").addEventListener("focus", results);
  q("scope").addEventListener("change", results);
  root.addEventListener(
    "keydown",
    (e) => {
      if (e.key === "Enter" && [q("query"), q("name")].includes(e.target)) {
        e.preventDefault();
        e.stopPropagation();
        if (e.target === q("query"))
          q("results").querySelector("button")?.click();
      }
    },
    true,
  );
  q("clear").onclick = () => {
    keys.clear();
    q("note").textContent = "";
    draw();
  };
  q("add").onclick = () => {
    const found = selected().filter((k) => index.has(k));
    found.forEach((k) => keys.add(k));
    q("note").textContent = found.length
      ? ""
      : "Select tokens on this scene, then click Add selected.";
    draw();
  };
  function menu(id) {
    const select = q("presets");
    select.replaceChildren();
    for (const p of [{ id: "", name: "Choose a preset" }, ...presets]) {
      const o = root.ownerDocument.createElement("option");
      o.value = p.id;
      o.textContent =
        p.name +
        (p.targets?.length ? " · " + p.targets.length + " attached" : "");
      select.append(o);
    }
    select.value = id || "";
    select.onchange = () => {
      q("macro").disabled =
        q("load").disabled =
        q("delete").disabled =
          !select.value;
    };
    select.onchange();
  }
  const pick = () => presets.find((p) => p.id === q("presets").value);
  const drawLinks = mountCasting(root, rows, pick, (next) => {
    presets = next;
  });
  q("macro").onclick = async () => {
    if (!pick() || saving) return;
    q("macro").disabled = true;
    try {
      q("note").textContent = await createShortcut(pick().id);
    } catch (error) {
      q("note").textContent = error.message;
    } finally {
      q("macro").disabled = !pick();
    }
  };
  q("load").onclick = () => {
    const p = pick();
    if (!p) return;
    const { keys: next, missing } = recall(rows, [...keys], p, roster);
    keys = new Set(next);
    for (const [k, v] of Object.entries({ marker: "auto", ...p.values }))
      if (k !== "extra" && field(k === "name" ? "title" : k))
        field(k === "name" ? "title" : k).value =
          k === "change" ? signed(v) : String(v);
    loadEditor(p.values);
    preview();
    q("name").value = p.name;
    q("bind").checked = !roster && !!p.targets.length;
    q("note").textContent = missing.length
      ? "Unavailable here: " +
        missing.map((x) => x.label).join(", ") +
        ". Only displayed targets will receive the effect."
      : roster
        ? "Effect loaded. Roster targets kept."
        : p.targets.length
          ? "Attached targets loaded. Review before applying."
          : "Effect loaded. Current targets kept.";
    draw();
  };
  async function persist(deleting) {
    if (saving) return;
    saving = true;
    lock(true);
    try {
      const latest = game.settings.get(ID, "presets") || [];
      const name = q("name").value.trim() || field("title").value.trim();
      const old = deleting
        ? pick()
        : latest.find((p) => p.name.toLowerCase() === name.toLowerCase());
      if (deleting && !old) return;
      const p = deleting
        ? null
        : presetOf(
            name,
            {
              ...moreValues((k) => (field(k).disabled ? null : field(k).value)),
              name: field("title").value.trim(),
              stat: primaryName((k) => field(k).value),
              change: parseChange(field("change").value, field("stat").value),
              marker: field("marker").value,
              until: field("until").value,
              length: +field("length").value,
            },
            q("bind").checked ? chosen() : [],
            old?.id || foundry.utils.randomID(),
          );
      const keepTargets =
        p && roster && old?.targets?.length && !q("bind").checked;
      if (keepTargets) p.targets = old.targets;
      if (p?.values.until === "uses" && old?.spells?.length)
        throw Error("Unlink the spell before saving a use count.");
      if (p && old?.spells) p.spells = old.spells;
      if (
        old &&
        !(await foundry.applications.api.DialogV2.confirm({
          window: { title: deleting ? "Delete preset?" : "Replace preset?" },
          content:
            "<p>" +
            (deleting ? "Delete" : "Replace") +
            " &ldquo;" +
            old.name.replaceAll("&", "&amp;").replaceAll("<", "&lt;") +
            "&rdquo;" +
            (keepTargets
              ? "? Its saved targets will be kept."
              : " and its saved target list?") +
            " Linked spells will update immediately. Manual effects are unchanged.</p>",
          rejectClose: false,
        }))
      )
        return;
      if (
        JSON.stringify(game.settings.get(ID, "presets")) !==
        JSON.stringify(latest)
      )
        throw Error("Presets changed. Reopen the assistant.");
      const next = latest.filter((x) => x.id !== old?.id);
      if (p) next.push(p);
      next.sort((a, b) => a.name.localeCompare(b.name));
      await game.settings.set(ID, "presets", next);
      presets = next;
      menu(p?.id);
      drawLinks?.();
      q("feedback").textContent = p
        ? "Saved " + p.name + " with " + p.targets.length + " attached."
        : "";
      q("note").textContent = p
        ? old?.spells?.length
          ? "Preset saved. Linked spells updated."
          : "Preset saved. No effect applied."
        : "Preset deleted.";
    } catch (e) {
      q("feedback").textContent = q("note").textContent = e.message;
    } finally {
      saving = false;
      lock(!keys.size);
    }
  }
  q("store").onclick = () => persist(false);
  q("delete").onclick = () => persist(true);
  menu();
  if (roster) {
    q("bind").checked = false;
    q("bind").parentElement.lastChild.textContent =
      " Save roster targets with this preset (replaces any saved targets)";
    q("note").textContent =
      "Using GM Control Sheet targets. Loading a preset keeps this list.";
  }
  draw();
  const read = () => chosen().map((r) => cache.get(r.key));
  const hooks = globalThis.Hooks;
  const changed = () => {
    if (!q("groups").open) return;
    const next = matches();
    if (next.length !== shown.length || next.some((r, i) => r.key !== shown[i]))
      results();
  };
  const events = [
    "targetToken",
    "createCombatant",
    "deleteCombatant",
    "updateCombatant",
    "createCombat",
    "updateCombat",
    "deleteCombat",
    "deleteToken",
    "updateToken",
    "updateActor",
  ];
  if (hooks?.on && hooks?.off) {
    for (const event of events) hooks.on(event, changed);
    read.close = () => {
      for (const event of events) hooks.off(event, changed);
    };
  }
  return read;
}
