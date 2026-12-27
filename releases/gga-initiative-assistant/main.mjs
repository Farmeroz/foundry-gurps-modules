import {
  ID,
  baseExpression,
  formula,
  splitSetting,
  adjustment,
  requirePaths,
  usesBonuses,
  withBonuses,
} from "./rules.mjs";
import { quickStart, sceneEncounter } from "./encounter.mjs";

const get = (key) => game.settings.get(ID, key);
const put = (key, value) => game.settings.set(ID, key, value);
function worldKey() {
  const key = ["combat.initiative-formula", "initiative-formula"].find((k) =>
    game.settings.settings.has("gurps." + k),
  );
  if (!key)
    throw Error("This GGA version has no supported initiative setting.");
  return key;
}
const world = () => game.settings.get("gurps", worldKey());
const setWorld = (value) => game.settings.set("gurps", worldKey(), value);
const esc = (value) =>
  foundry.utils.escapeHTML(String(value ?? "")).replaceAll('"', "&quot;");
const opt = (value, label, selected) =>
  `<option value="${esc(value)}" ${value === selected ? "selected" : ""}>${esc(label)}</option>`;
const report = (error) => {
  console.error(ID, error);
  ui.notifications.error(error.message);
};
let panel,
  starting = false;

async function start(viewed) {
  if (!game.user.isGM || starting) return;
  starting = true;
  try {
    const scene = canvas.scene;
    if (!scene) throw Error("Open a scene and select the combatants.");
    const combat = sceneEncounter(scene, viewed ?? game.combat, game.combats);
    const result = await quickStart({
      scene,
      combat,
      tokens: canvas.tokens.controlled,
      expression: CONFIG.Combat.initiative.formula,
      create: (data) => CONFIG.Combat.documentClass.create(data),
    });
    ui.notifications.info(
      `Combat ready · ${result.added} added, ${result.rolled} rolled.`,
    );
  } catch (error) {
    report(error);
  } finally {
    starting = false;
  }
}

class InitiativePanel extends foundry.applications.api.ApplicationV2 {
  static DEFAULT_OPTIONS = {
    id: ID,
    window: { title: "Initiative Assistant", resizable: true },
    position: { width: 520, height: "auto" },
  };
  async _renderHTML() {
    this.original = world();
    const saved = get("profile");
    this.presets = get("presets");
    const known = ["custom", "sheet", ...this.presets.map((p) => p.id)];
    const d =
      saved.applied === this.original &&
      known.includes(saved.base) &&
      (["sheet", "custom"].includes(saved.base) ||
        this.presets.find((p) => p.id === saved.base)?.expression ===
          saved.expression)
        ? saved
        : { base: "custom", quick: false, carry: false };
    const current = canvas.tokens?.controlled?.[0]?.actor;
    this.actors = [
      ...new Map(
        [current, ...game.actors].filter(Boolean).map((a) => [a.uuid, a]),
      ).values(),
    ];
    const selected = this.presets.find((p) => p.id === d.base);
    return `<form class="gia-panel">
      <label>Base score<select name="base">${opt("custom", "Current / custom formula", d.base)}${opt("sheet", "Sheet Basic Speed", d.base)}${this.presets.map((p) => opt(p.id, p.name, d.base)).join("")}${opt("new", "Add base formula…", d.base)}</select></label>
      <div class="gia-builder"><label>Preset name<input name="presetName" maxlength="80" value="${esc(selected?.name)}"></label>
      <label>Base formula<input name="expression" spellcheck="false" value="${esc(selected?.expression)}"></label>
      <small>Use ST, DX, IQ, HT, Will, Per, or Basic Speed with arithmetic and parentheses. Foundry @paths also work.</small>
      <button type="submit" name="saveOnly">Save preset only</button></div>
      <details class="gia-custom"><summary>Edit current formula</summary><label>Complete initiative formula<textarea name="raw" rows="3" spellcheck="false">${esc(this.original)}</textarea></label></details>
      <label class="gia-preset">Turn-order modifiers<select name="mods">${opt("normal", "DX, then die roll", d.quick ? "quick" : "normal")}${opt("quick", "Quick Combat bonuses, then DX and die", d.quick ? "quick" : "normal")}</select></label>
      <label class="gia-carry"><input type="checkbox" name="carry" ${d.carry ? "checked" : ""}> Carry over sheet Basic Speed adjustments</label>
      <small class="gia-carry">Uses the difference between sheet Speed and standard (DX + HT) / 4. Choose Sheet Basic Speed for an already reformulated sheet.</small>
      <section><label>Preview for<select name="actor">${this.actors.map((a) => opt(a.uuid, a.name, current?.uuid)).join("")}</select></label><output aria-live="polite"></output></section>
      <details><summary>Formula and tracker options</summary><code></code><label><input type="checkbox" name="button" ${get("showStart") ? "checked" : ""}> Show Quick Start in the combat tracker</label>
      ${get("backup").raw != null ? '<button type="button" name="restore">Load original world formula</button>' : ""}</details>
      <footer><button type="button" name="cancel">Cancel</button><button type="submit" class="default">Apply to world</button></footer></form>`;
  }
  _replaceHTML(html, content) {
    content.innerHTML = html;
  }
  _onRender(context, options) {
    super._onRender(context, options);
    const f = this.element.querySelector("form.gia-panel");
    const fields = f.elements;
    const draft = () => ({
      base: fields.base.value,
      raw: fields.raw.value,
      expression: fields.expression.value.trim(),
      quick: fields.mods.value === "quick",
      carry: fields.carry.checked,
    });
    let revision = 0;
    const preview = async () => {
      const ticket = ++revision;
      const d = draft(),
        custom = d.base === "custom";
      for (const [selector, hide] of [
        [".gia-preset", custom],
        [".gia-builder", custom || d.base === "sheet"],
        [".gia-custom", !custom],
        [".gia-carry", custom || d.base === "sheet"],
      ])
        f.querySelectorAll(selector).forEach((el) => (el.hidden = hide));
      f.querySelector("code").textContent = "";
      const output = f.querySelector("output");
      try {
        const raw = formula(d);
        f.querySelector("code").textContent = raw;
        const { expression } = splitSetting(raw);
        const actor = this.actors.find((a) => a.uuid === fields.actor.value);
        if (!actor) {
          output.textContent = "Add an actor to preview this formula.";
          return;
        }
        const data = usesBonuses(expression)
          ? withBonuses(actor.getRollData(), actor)
          : actor.getRollData();
        requirePaths(expression, data);
        const evaluate = async (expr, maximize = false) => {
          const r = await new Roll(expr, data).evaluate(
            maximize ? { maximize: true } : { minimize: true },
          );
          if (!Number.isFinite(r.total))
            throw Error("The formula returned no finite score.");
          return r.total;
        };
        const lo = await evaluate(expression),
          hi = await evaluate(expression, true);
        const lines = [
          lo === hi
            ? "Score   " + lo
            : (custom ? "Low / high dice   " : "Score   ") +
              lo.toFixed(5) +
              " – " +
              hi.toFixed(5),
        ];
        if (!custom) {
          lines.push(
            "Base " + Number((await evaluate(baseExpression(d))).toFixed(5)),
          );
          if (d.carry && d.base !== "sheet")
            lines.push("Sheet adjustment " + (await evaluate(adjustment)));
          if (d.quick) {
            const b = data.additionalresources;
            lines.push(
              `ECS/ETS +${b.ecs} · Combat Reflexes +${b.crb} · Tactics +${b.tact}`,
            );
          }
          lines.push("Ties: DX " + data.attributes.DX.value + ", then 1d6");
        }
        if (ticket === revision) output.textContent = lines.join("\n");
      } catch (e) {
        if (ticket === revision) output.textContent = e.message;
      }
    };
    fields.base.addEventListener("change", () => {
      const preset = this.presets.find((p) => p.id === fields.base.value);
      fields.presetName.value = preset?.name ?? "";
      fields.expression.value = preset?.expression ?? "";
      preview();
    });
    f.addEventListener("input", preview);
    fields.cancel.onclick = () => this.close();
    if (fields.restore)
      fields.restore.onclick = () => {
        fields.base.value = "custom";
        fields.raw.value = get("backup").raw;
        preview();
      };
    f.onsubmit = async (e) => {
      e.preventDefault();
      const submit = f.querySelector("footer [type=submit]");
      const saveOnly = e.submitter === fields.saveOnly;
      if (submit.disabled || !game.user.isGM) return;
      submit.disabled = true;
      try {
        const d = draft(),
          raw = formula(d),
          { expression } = splitSetting(raw);
        if (!Roll.validate(expression))
          throw Error("Check the roll formula before applying it.");
        const actor = this.actors.find((a) => a.uuid === fields.actor.value);
        if (actor) {
          const data = usesBonuses(expression)
            ? withBonuses(actor.getRollData(), actor)
            : actor.getRollData();
          requirePaths(expression, data);
          const roll = await new Roll(expression, data).evaluate({
            minimize: true,
          });
          if (!Number.isFinite(roll.total))
            throw Error("The preview actor has no finite score.");
        }
        if (world() !== this.original)
          throw Error(
            "The world formula changed. Reopen the panel to use the latest version.",
          );
        if (d.base !== "sheet" && d.base !== "custom") {
          const existing = get("presets");
          if (JSON.stringify(this.presets) !== JSON.stringify(existing))
            throw Error(
              "The saved presets changed. Reopen the panel before saving.",
            );
          const name = fields.presetName.value.trim();
          if (!name) throw Error("Give this base formula a name.");
          if (
            existing.some(
              (p) =>
                p.id !== d.base && p.name.toLowerCase() === name.toLowerCase(),
            )
          )
            throw Error("A preset already has that name.");
          const id =
            d.base === "new" ? "user-" + foundry.utils.randomID() : d.base;
          const entry = { id, name, expression: d.expression };
          const updated =
            d.base === "new"
              ? [...existing, entry]
              : existing.map((p) => (p.id === id ? entry : p));
          await put("presets", updated);
          this.presets = updated;
          if (d.base === "new") {
            const option = document.createElement("option");
            option.value = id;
            option.textContent = name;
            fields.base.insertBefore(
              option,
              fields.base.querySelector('option[value="new"]'),
            );
          } else
            fields.base.querySelectorAll("option").forEach((o) => {
              if (o.value === id) o.textContent = name;
            });
          fields.base.value = id;
          d.base = id;
          if (saveOnly) {
            ui.notifications.info("Base formula saved.");
            return;
          }
        }
        if (get("backup").raw == null)
          await put("backup", { raw: this.original });
        if (raw !== this.original) await setWorld(raw);
        this.original = raw;
        await put("profile", { ...d, applied: raw });
        await put("showStart", fields.button.checked);
        ui.notifications.info("Initiative settings saved.");
        await this.close();
      } catch (error) {
        report(error);
      } finally {
        submit.disabled = false;
      }
    };
    preview();
  }
}
function open() {
  if (!game.user.isGM) return;
  panel ??= new InitiativePanel();
  if (panel.rendered) return panel.bringToFront();
  return panel.render({ force: true });
}
Hooks.once("init", () => {
  for (const k of ["profile", "backup"])
    game.settings.register(ID, k, {
      scope: "world",
      config: false,
      type: Object,
      default: {},
    });
  game.settings.register(ID, "presets", {
    scope: "world",
    config: false,
    type: Array,
    default: [],
  });
  game.settings.register(ID, "showStart", {
    scope: "world",
    config: false,
    type: Boolean,
    default: true,
    onChange: () => ui.combat?.render(),
  });
  game.settings.registerMenu(ID, "configure", {
    name: "Initiative Assistant",
    label: "Configure initiative",
    hint: "Choose turn order and preview it for an actor.",
    icon: "fas fa-list-ol",
    restricted: true,
    type: InitiativePanel,
  });
});
Hooks.once("ready", () => {
  libWrapper.register(
    ID,
    "CONFIG.Actor.documentClass.prototype.getRollData",
    function (wrapped, ...args) {
      const data = wrapped(...args),
        active = CONFIG.Combat.initiative.formula;
      if (!usesBonuses(active) || get("profile").applied !== world())
        return data;
      return withBonuses(data, this);
    },
    "WRAPPER",
  );
  game.modules.get(ID).api = { open, start: () => start() };
});
Hooks.on("renderCombatTracker", (app, html) => {
  const root = html instanceof HTMLElement ? html : html[0];
  if (!root || !game.user.isGM) return;
  root.querySelector(".gia-tools")?.remove();
  const bar = document.createElement("div");
  bar.className = "gia-tools";
  const add = (label, title, fn) => {
    const b = document.createElement("button");
    b.type = "button";
    b.textContent = label;
    b.title = title;
    b.addEventListener("click", fn);
    bar.append(b);
  };
  if (get("showStart"))
    add(
      app.viewed?.started ? "Add selected" : "Quick Start",
      "Add selected tokens, roll missing initiative, and start combat.",
      () => start(app.viewed),
    );
  add("Initiative…", "Configure turn order", open);
  const target = root.querySelector(
    ".combat-tracker-header, .combat-controls, .encounter-controls",
  );
  if (target) target.after(bar);
  else (root.querySelector(".window-content") ?? root).prepend(bar);
});
