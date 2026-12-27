import { parseTable, checkBase } from "./progression.mjs";
import { originalTrackers, protectTrackerWrites } from "./reserves.mjs";
import { originalPools } from "./maximum.mjs";
import { installDR, drModifier } from "./dr.mjs";
import { installInitiative } from "./initiative.mjs";
import { installCustom, validateCustom } from "./custom.mjs";
import { installUses, withActor } from "./uses.mjs";
import { installClarity } from "./clarity.mjs";
import { installRoster, paintRoster } from "./control.mjs";
import { schedule, watchCasting, combined } from "./casting.mjs";
import { manager } from "./manager.mjs";
import { installChecks, roll, bonus } from "./checks.mjs";
import { walk } from "./attributes.mjs";
const showEffects = () => manager(validateRange);
import {
  primaryName,
  primary,
  second,
  advanced,
  moreValues,
} from "./editor.mjs";
import {
  merge as effectList,
  timing as duration,
  summary,
  retained,
} from "./lifecycle.mjs";
import { attachPicker, priorMatches } from "./source.mjs";
import { savedPreset } from "./shortcut.mjs";
import { recall } from "./targets.mjs";
import {
  current,
  selected,
  mount,
  controls,
  saveControls,
} from "./targets.mjs";
import { attacks, makeEffect, parseChange, plan } from "./engine.mjs";
import { badge, installMarkers, redraw } from "./markers.mjs";
import {
  ID,
  stateOf,
  viewOf,
  clock,
  refresh,
  report,
  install,
  tick,
} from "./adapter.mjs";
const esc = (s) =>
  String(s ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
const options = (pairs, value) =>
  pairs
    .map(
      ([k, v]) =>
        `<option value="${k}" ${k === value ? "selected" : ""}>${v}</option>`,
    )
    .join("");
const baseline = (a) => a._source?.system || a.toObject().system;
export function panel(actors, c, offset = 0) {
  const single = actors.length === 1;
  const list = actors
    .map((a, i) => {
      i += offset;
      const state = stateOf(a);
      const effects = (state.effects || []).filter((e) => retained(e, c));
      const rows = effects
        .map(
          (e) =>
            `<label class="be-line"><input type="checkbox" name="end-${i}" value="${esc(e.id)}"> ${badge(e)} ${esc(e.name)} · ${esc(summary(e))} · ${esc(duration(e, c))}</label>`,
        )
        .join("");
      const system = baseline(a);
      const skillNames = new Set();
      walk(system.skills, (row) => {
        if (row.name) skillNames.add(row.name);
      });
      const skillOptions = [...skillNames]
        .sort()
        .map((name) => '<option value="' + esc(name) + '"></option>')
        .join("");
      const links = attacks(system)
        .map((row, j) => {
          if (row.duplicate) return "";
          const value =
            state.rules?.find((rule) => rule.key === row.key)?.skill || "";
          return `<label class="be-binding"><span>${esc(row.a.name)} ${esc(row.a.mode)}</span><input list="be-skills-${i}" name="skill${i}-${j}" value="${esc(value)}" placeholder="GGA default"></label>`;
        })
        .join("");
      const priorCount = single ? priorMatches(system, state).length : 0;
      let staleCount = 0;
      const attacksHtml = attacks(system)
        .map((r, j) => {
          const saved = state.rules?.find((x) => x.key === r.key);
          const stale =
            saved &&
            ["thr", "sw"].includes(saved.basis) &&
            r.parsed &&
            ((saved.training && saved.reviewedDamage !== r.a.damage) ||
              saved.suffix !== r.parsed[2] ||
              (saved.minimum != null && saved.minimum !== r.min));
          if (stale) staleCount++;
          const rule = stale ? null : saved;
          const proof = rule?.training
            ? JSON.stringify({ ...rule.training, basis: rule.basis })
            : "";
          const status = r.duplicate
            ? "Duplicate – skipped"
            : r.formula
              ? "Automatic"
              : !r.parsed
                ? "Unsupported"
                : "";
          return `<div class="be-attack"><span>${esc(r.a.name)} ${esc(r.a.mode)}<small>${stale ? "Recheck after import - " : ""}${r.kind} · ${esc(r.a.damage)}</small><small class="be-proof">${proof ? (rule.training.convert ? "Training included, adds converted" : "Training included") : ""}</small><input type="hidden" name="training${i}-${j}" value="${esc(proof)}"></span>${
            status
              ? "<span>" + status + "</span>"
              : `<select aria-label="Damage basis" name="b${i}-${j}">${options(
                  [
                    ["", "Review"],
                    ["thr", "Thrust"],
                    ["sw", "Swing"],
                    ["fixed", "Fixed"],
                  ],
                  rule?.basis,
                )}</select>`
          }<input aria-label="Bonus per die" title="Existing bonus per die" type="number" min="-99" max="99" name="p${i}-${j}" value="${esc(rule?.perDie || 0)}"></div>`;
        })
        .join("");
      return `<section><strong>${esc(a.name)}</strong> · ST ${esc(a.system.attributes.ST.value)} · thr ${esc(a.system.thrust)} · sw ${esc(a.system.swing)}
    ${rows ? "<small>Tick effects to end them, then choose Save changes.</small>" + rows : ""}
    <details><summary>Lift and encumbrance</summary>
    <label class="be-line">Base lifting ST <input type="number" min="1" max="100" name="liftBase${i}" placeholder="${esc(system.attributes.ST.import)}" value="${esc(state.liftBase || "")}"></label>
    <small>Leave blank for normal ST. Include permanent Lifting ST here if the imported Basic Lift already uses it. Direct Basic Lift changes use the sheet’s weight unit.</small>
    <div>Basic Lift ${esc(a.system.liftingmoving?.basiclift ?? a.system.basiclift ?? "—")} · Move ${esc(a.system.currentmove ?? "—")} · Dodge ${esc(a.system.currentdodge ?? "—")}</div></details>
    ${links ? `<details><summary>Link skills to attacks</summary><small>Choose the skill used for each mode. A linked attack follows the skill once, including its attribute. Leave blank for GGA’s usual attack basis.</small><datalist id="be-skills-${i}">${skillOptions}</datalist>${links}</details>` : ""}
    <details class="be-attack-review" ${single && (!state.rules || priorCount || staleCount) && attacksHtml ? "open" : ""}><summary>Review attacks${priorCount ? " (" + priorCount + " previous matches)" : ""}${staleCount ? " (" + staleCount + " to recheck)" : ""}</summary>
    ${single ? '<label>Suggest from GCS or GCA5 (optional)<input class="be-file" type="file" accept=".gcs,.json,.gca5"></label><button type="button" class="be-prior" hidden>Suggest from previous review</button><small class="be-status" role="status">Read locally. No character import.</small>' : ""}
    <label class="be-line">Base damage ST <input type="number" min="1" max="100" name="base${i}" placeholder="${esc(system.attributes.ST.import)}" value="${esc(state.base || "")}"></label>
    <small>Leave blank for imported ST. Use Fixed for guns, rated bows and fixed powers. Review excludes imported dice from ST changes. Direct damage can still target them.</small>
    <details class="be-table"><summary>Damage progression - ${state.progression ? "Custom" : "Standard"}</summary>
    <small>Optional for this actor. Paste ST, thrust and swing, one row per score. Include the original damage ST, buffed scores and weapon caps. Clear to restore standard damage.</small>
    <textarea name="progression${i}" aria-label="Damage table" rows="5" spellcheck="false" placeholder="ST   Thr   Sw&#10;10   1d-2  1d&#10;11   1d-1  1d+1">${esc(state.progression)}</textarea><small class="be-table-hint" role="status"></small></details>
    <div class="be-attack"><b>Attack</b><b>Basis</b><b title="Existing bonus already included in damage">Per die</b></div>${attacksHtml}</details></section>`;
    })
    .join("");
  return `<div class="be-panel"><label>Effect name<input name="title" maxlength="70" value="Strength"></label>
  <div class="be-toolbar">${primary}<button type="button" class="be-sign" title="Reverse the sign">± Change sign</button><input aria-label="Change" type="text" name="change" maxlength="7" value="+4" required></div>
${second}<div class="be-line"><select name="marker" aria-label="Token icon"><option value="auto">Token icon · Automatic</option><option value="good">Green up · Beneficial</option><option value="bad">Red down · Harmful</option><option value="neutral">Blue diamond · Neutral</option><option value="none">No token icon</option></select><span class="be-preview" role="status"></span></div>
  <div class="be-grid"><select aria-label="Duration" name="until">${options([
    ["world", "Game minutes"],
    ["round", "Combat rounds"],
    ["real", "Real minutes"],
    ["manual", "Until removed"],
    ["uses", "Number of uses"],
    ["combat", "Until combat ends"],
    ["start", "Start of recipient’s next turn"],
    ["end", "End of recipient’s next turn"],
    ["casterStart", "Start of caster’s next turn"],
    ["casterEnd", "End of caster’s next turn"],
    ["carried", "While carried"],
    ["equipped", "While equipped"],
    ["condition", "While condition applies"],
  ])}</select><input aria-label="Length" type="number" name="length" min="1" max="99999" value="5"></div>
${advanced}<small>Save changes saves actor settings and ends ticked effects.</small>${list}</div>`;
}
export function updated(old, system, f, i, e, c, actor) {
  const effects = effectList(old, e, c, f.getAll("end-" + i), actor);
  const progression = String(f.get("progression" + i) ?? old.progression ?? "")
    .trim()
    .replace(/\r\n?/g, "\n");
  const base = Number(f.get("base" + i)) || 0;
  if (progression && (progression !== old.progression || base !== old.base)) {
    try {
      checkBase(parseTable(progression), system, base);
    } catch (error) {
      throw Error((actor?.name || "Actor") + " - " + error.message);
    }
  }
  const rules = [];
  attacks(system).forEach((r, j) => {
    const basis = f.get("b" + i + "-" + j);
    const perDie = Number(f.get("p" + i + "-" + j));
    if (!Number.isInteger(perDie) || Math.abs(perDie) > 99)
      throw Error("Check the per-die bonus.");
    const evidence = f.get("training" + i + "-" + j);
    let training;
    if (evidence && basis && basis !== "fixed") {
      const t = JSON.parse(evidence);
      if (
        t.basis === basis &&
        t.per === perDie &&
        Number.isSafeInteger(t.flat) &&
        typeof t.convert === "boolean"
      )
        training = { flat: t.flat, per: t.per, convert: t.convert };
    }
    const skill = String(f.get("skill" + i + "-" + j) || "").trim();
    if (!r.duplicate && (basis || r.formula || skill))
      rules.push({
        key: r.key,
        skill,
        basis: basis || (r.formula ? "auto" : ""),
        perDie,
        ...(training ? { training } : {}),
        suffix: r.parsed?.[2] || "",
        reviewedDamage: r.a.damage,
        minimum: r.min,
      });
  });
  return {
    rules,
    effects,
    base,
    progression,
    liftBase: Number(f.get("liftBase" + i)) || 0,
  };
}
export function validateRange(actor, state, c, projected) {
  for (const effect of projected || []) validateCustom(actor, effect);
  const system = actor.system;
  const st = system.attributes.ST;
  const prior = report(actor)?.undo.find(
    ([obj, key]) => obj === st && key === "value",
  );
  const original = {
    ...system,
    ...originalPools(actor, report(actor)),
    ...originalTrackers(system, report(actor)),
    attributes: { ST: { ...st, value: prior?.[2] ?? st.value } },
  };
  if (report(actor)?.edits.length) {
    const source = baseline(actor);
    for (const key of [
      "liftingmoving",
      "basiclift",
      "encumbrance",
      "melee",
      "ranged",
      "thrust",
      "swing",
    ])
      if (source[key] != null) original[key] = source[key];
  }
  const planned = plan(
    original,
    projected
      ? { ...state, effects: [...(state.effects || []), ...projected] }
      : combined(actor, state),
    c,
    actor,
  );
  if (planned.progressionError)
    throw Error(
      actor.name + " - " + planned.progressionError + " No changes saved.",
    );
  if (planned.maximumErrors?.length)
    throw Error(
      actor.name +
        " - " +
        planned.maximumErrors.join(", ") +
        ". No effect applied.",
    );
  if (planned.outOfRange)
    throw Error(
      actor.name +
        " needs positive Basic Lift and applicable ST scores from 1 to 100. No effect applied.",
    );
}
let busy = false;
let running = false;
export async function applyPreset(id) {
  if (running) return false;
  running = true;
  const completed = [];
  try {
    const preset = savedPreset(id);
    const rows = current();
    const { keys, missing } = recall(rows, selected(), preset);
    if (missing.length)
      throw Error(
        "Unavailable targets: " +
          missing.map((t) => t.label || t.key).join(", ") +
          ". No effect applied.",
      );
    if (!keys.length)
      throw Error("Select one or more tokens for " + preset.name + ".");
    const c = clock();
    const e = makeEffect(preset.values, c, foundry.utils.randomID());
    for (const key of keys) {
      const { actor } = rows.find((r) => r.key === key);
      const old = stateOf(actor);
      validateCustom(actor, e);
      validateRange(
        actor,
        { ...old, effects: effectList(old, e, c, [], actor) },
        c,
      );
    }
    const issues = [];
    for (const key of keys) {
      const { actor, label } = rows.find((r) => r.key === key);
      await withActor(actor, async () => {
        const old = stateOf(actor);
        const next = { ...old, effects: effectList(old, e, c, [], actor) };
        validateRange(actor, next, c);
        await actor.setFlag(ID, "state", next);
      });
      completed.push(label);
      refresh(actor);
      const warnings = report(actor)?.warnings || [];
      if (warnings.length)
        issues.push(label + " – " + warnings.slice(0, 3).join(", "));
    }
    const notice =
      preset.name + " (" + summary(e) + ") - " + completed.join(", ");
    if (issues.length)
      ui.notifications.warn(esc(notice + ". Review: " + issues.join(" / ")));
    else ui.notifications.info(esc(notice));
    return true;
  } catch (error) {
    ui.notifications.warn(
      esc(
        error.message +
          (completed.length
            ? " Already saved for " + completed.join(", ") + "."
            : ""),
      ),
    );
    return false;
  } finally {
    running = false;
  }
}
export async function open(targetKeys) {
  if (!game.user.isGM) return;
  if (busy)
    return ui.notifications.info("Close the current buff dialogue first.");
  busy = true;
  let selection;
  try {
    const signature = (a) => {
      const system = baseline(a);
      return JSON.stringify([
        stateOf(a),
        system.attributes?.ST,
        system.thrust,
        system.swing,
        attacks(system).map((r) => [r.key, r.a.damage, r.min]),
      ]);
    };
    const content = document.createElement("div");
    content.innerHTML = panel([], clock());
    const root = content.querySelector(".be-panel");
    root.insertAdjacentHTML("afterbegin", controls);
    root.insertAdjacentHTML("beforeend", saveControls);
    const initial = targetKeys ?? selected();
    const callback = (_event, button, dialog) =>
      new FormData(
        button.form || dialog.form || dialog.element.querySelector("form"),
      );
    const input = await foundry.applications.api.DialogV2.wait({
      window: {
        title: targetKeys
          ? "Buff & Effect Assistant - GM roster"
          : "Buff & Effect Assistant",
      },
      position: { width: 550 },
      modal: false,
      content,
      render: (_event, dialog) => {
        if (selection) return;
        selection = mount(
          dialog.element.querySelector(".be-panel"),
          current(),
          initial,
          (r, i) => {
            const a = r.actor;
            const box = document.createElement("div");
            box.innerHTML = panel([a], clock(), i);
            const element = box.querySelector("section");
            if (initial.length > 1 || i > 0)
              element.querySelector(".be-attack-review").open = false;
            element.querySelector("strong").textContent = r.label;
            attachPicker(element, baseline(a), i, stateOf(a));
            return { element, i, key: r.key, before: signature(a) };
          },
          (locked) => {
            for (const b of dialog.element.querySelectorAll(
              'button[data-action="apply"],button[data-action="save"],footer button[type="submit"]',
            ))
              b.disabled = locked;
            dialog.setPosition?.({ height: "auto" });
          },
          !!targetKeys,
        );
      },
      buttons: [
        {
          action: "save",
          label: "Save changes",
          callback: (...args) => ({ f: callback(...args) }),
        },
        {
          action: "apply",
          label: "Apply effect",
          default: true,
          callback: (...args) => ({ f: callback(...args), apply: true }),
        },
      ],
      rejectClose: false,
    });
    if (!input) return;
    const entries = selection();
    if (!entries.length)
      return ui.notifications.warn("Add a target before applying an effect.");
    const live = new Map(current().map((r) => [r.key, r.actor]));
    const actors = entries.map(({ key, before }) => {
      const actor = live.get(key);
      if (!actor || signature(actor) !== before)
        throw Error("A target changed or is unavailable. Reopen to review.");
      return actor;
    });
    const { f, apply } = input,
      c = clock();
    const e = apply
      ? makeEffect(
          {
            ...moreValues((k) => f.get(k)),
            name: f.get("title"),
            stat: primaryName((k) => f.get(k)),
            change: parseChange(f.get("change"), f.get("stat")),
            marker: f.get("marker") || "auto",
            length: +f.get("length"),
            until: f.get("until"),
          },
          c,
          foundry.utils.randomID(),
        )
      : null;
    const states = actors.map((a, i) =>
      updated(stateOf(a), baseline(a), f, entries[i].i, e, c, a),
    );
    actors.forEach((a, i) => {
      if (
        !e &&
        (!states[i].progression ||
          (states[i].progression === stateOf(a).progression &&
            states[i].base === stateOf(a).base))
      )
        return;
      if (e) validateCustom(a, e);
      validateRange(a, states[i], c);
    });
    for (const [i, a] of actors.entries()) {
      await withActor(a, async () => {
        if (signature(a) !== entries[i].before)
          throw Error(a.name + " changed. Reopen to review.");
        await a.setFlag(ID, "state", states[i]);
      });
      refresh(a);
      const warnings = report(a)?.warnings || [];
      if (warnings.length)
        ui.notifications.warn(
          esc(a.name) +
            " · " +
            esc(warnings.slice(0, 4).join(", ")) +
            " · Check effect details.",
        );
      else
        ui.notifications.info(
          esc(
            a.name +
              " - " +
              (e ? e.name + " (" + summary(e) + ")" : "Changes saved"),
          ),
        );
    }
  } catch (error) {
    ui.notifications.error(esc(error.message));
    console.error(ID, error);
  } finally {
    selection?.close?.();
    busy = false;
  }
}
Hooks.once("init", () => {
  game.settings.register(ID, "presets", {
    name: "Buff presets",
    onChange: schedule,
    type: Array,
    scope: "world",
    config: false,
    default: [],
    restricted: true,
  });
  installCustom();
  Hooks.on("preUpdateActor", (actor, changes) =>
    protectTrackerWrites(changes, report(actor)),
  );
  installRoster({
    catalogue: current,
    open,
    manage: (uuid, label) => manager(validateRange, uuid, label),
  });
  game.modules.get(ID).api = {
    drModifier,
    hasTemporaryVR: (actor) =>
      !!report(actor)?.trackerChanges?.some((r) => r.vitality),
    open: () => open(),
    applyPreset,
    showEffects,
    rollCheck: roll,
    checkBonus: bonus,
  };
});
Hooks.on("getSceneControlButtons", (controls) => {
  if (controls.tokens)
    controls.tokens.tools[ID + "-effects"] = {
      name: ID + "-effects",
      title: game.user.isGM ? "Active Effects Manager" : "My effects",
      icon: "fa-solid fa-list-check",
      order: 100,
      button: true,
      visible: true,
      onChange: showEffects,
      onClick: showEffects,
    };
  if (game.user.isGM && controls.tokens)
    controls.tokens.tools[ID] = {
      name: ID,
      title: "Buff & Effect Assistant",
      icon: "fa-solid fa-wand-sparkles",
      order: 99,
      button: true,
      visible: true,
      onChange: () => open(),
      onClick: () => open(),
    };
});
Hooks.once("ready", () => {
  installClarity();
  installUses();
  try {
    installDR();
  } catch (error) {
    console.error(ID, error);
    ui.notifications.warn("Temporary sheet DR integration unavailable.");
  }
  install();
  try {
    installInitiative();
  } catch (error) {
    console.warn(ID, error);
    ui.notifications.warn(
      "Buff integration with Initiative Assistant is unavailable.",
    );
  }
  watchCasting(validateRange);
  try {
    installChecks();
  } catch (error) {
    console.warn(ID, error);
    ui.notifications.warn(
      "Use the effects checklist for reaction and resistance rolls. Labelled roll integration unavailable.",
    );
  }
  try {
    installMarkers();
  } catch (error) {
    console.warn(ID, error);
    ui.notifications.warn("Buff token icons unavailable. Effects still work.");
  }
  const sync = () => {
    tick();
    redraw();
    paintRoster();
  };
  for (const actor of game.actors)
    if (viewOf(actor).effects?.length) refresh(actor);
  for (const hook of [
    "updateWorldTime",
    "updateCombat",
    "deleteCombat",
    "canvasReady",
  ])
    Hooks.on(hook, sync);
  setInterval(sync, 1000);
  sync();
});
