import { poolDefinitions, trackers } from "./reserves.mjs";
const definedScore = (s) => s.startsWith("Custom: ") || s.startsWith("Pool: ");
import { maximumNames } from "./maximum.mjs";
import { hasInitiative } from "./initiative.mjs";
import { definitions } from "./custom.mjs";
import { parseChange, signed } from "./engine.mjs";
import { useModes, links, requirements, pointsRule } from "./lifecycle.mjs";
import { stats, walk, named } from "./attributes.mjs";
export const primary =
  '<select name="stat" aria-label="Attribute">' +
  [...stats, ...named]
    .map((n) => '<option value="' + n + '">' + n + "</option>")
    .join("") +
  "</select>";
export const second = `<input name="specific" hidden placeholder="Exact name or Weapon (Mode)" list="be-specific" aria-label="Name"><small class="be-damage-help" hidden></small><datalist id="be-specific"></datalist><datalist id="be-statlist"></datalist><input type="hidden" name="extraCount" value="0"><div class="be-modifiers"></div><button type="button" class="be-more">+ Add modifier</button>`;
export const advanced = `<div class="be-uses" hidden><label>Spend one on<select name="useMode">${Object.entries(
  useModes,
)
  .map(([k, v]) => '<option value="' + k + '">' + v + "</option>")
  .join(
    "",
  )}</select></label><label class="be-use-name" hidden>Roll label<input name="useName" maxlength="120" placeholder="e.g. Stealth or DX"></label><small class="be-use-help"></small></div>
<label class="be-link" hidden><span>Item name</span><input name="link" maxlength="120" list="be-items"></label>
<datalist id="be-items"></datalist>
<label class="be-caster" hidden>Caster<select name="caster"><option value="">Choose combatant</option></select></label>
<details class="be-advanced"><summary>Advanced</summary>
<label>Only while<select name="when"><option value="">Always</option>${Object.entries(
  requirements,
)
  .map(([k, label]) => '<option value="' + k + '">' + label + "</option>")
  .join("")}</select></label>
<label class="be-requirement" hidden><span></span><input name="requirement" maxlength="120" list="be-requirements"></label><datalist id="be-requirements"></datalist>
<small class="be-wait" hidden>Checked for each recipient. The timer continues while waiting.</small>
<label>Related changes<select name="cascade"><option value="yes">Automatic</option><option value="no">Listed changes only</option></select></label><label>Source<input name="source" maxlength="80" placeholder="Spell, potion, GM ruling…"></label>
<label>Stacking<select name="stack"><option value="refresh">Refresh</option><option value="replace">Replace</option><option value="highest">Highest only</option><option value="cumulative">Cumulative · shared timer</option><option value="independent">Independent timers</option><option value="exclusive">Mutually exclusive</option></select></label>
<label>Group<input name="group" maxlength="60" placeholder="Optional shared name"></label><small class="be-hint"></small></details>`;
export function primaryName(get) {
  const name = get("stat");
  return stats.includes(name) || definedScore(name)
    ? name
    : name + ": " + String(get("specific") || "").trim();
}
export function moreValues(get) {
  const extra = [];
  for (let i = 0; i < Number(get("extraCount")); i++) {
    const stat = String(get("extraStat" + i) || "").trim();
    const value = get(i === 0 ? "second" : "amount" + i);
    extra.push({ stat, change: parseChange(value, stat) });
  }
  return {
    extra,
    cascade: get("cascade") !== "no",
    stack: get("stack") || "refresh",
    useMode: get("useMode") || "manual",
    useName: get("useName") || "",
    when: get("when") || "",
    requirement: get("when") ? get("requirement") : "",
    link: get("link") || "",
    caster: get("caster") || "",
    source: get("source") || "",
    group: get("group") || "",
  };
}
export function editor(root, field, chosen) {
  const q = (s) => root.querySelector(".be-" + s);
  const box = q("modifiers");
  const defs = definitions(),
    pools = poolDefinitions();
  for (const d of pools)
    option(
      field("stat"),
      "Pool: " + d.id,
      "Maximum " + d.name + " (" + d.abbr + ")",
    );
  for (const d of defs)
    option(field("stat"), "Custom: " + d.id, d.name + " (" + d.abbr + ")");
  function rows() {
    return [...box.children].map((row) => ({
      stat: row.children[0].value,
      amount: row.children[1].value,
    }));
  }
  function populate(values) {
    box.replaceChildren();
    field("extraCount").value = String(values.length);
    values.forEach(({ stat, amount }, i) => {
      const row = root.ownerDocument.createElement("div");
      row.className = "be-toolbar";
      row.innerHTML =
        '<input name="extraStat' +
        i +
        '" aria-label="Modifier" list="be-statlist" required><input name="' +
        (i === 0 ? "second" : "amount" + i) +
        '" aria-label="Amount" maxlength="7" required><button type="button" aria-label="Remove modifier">×</button>';
      row.children[0].value = stat;
      row.children[1].value = amount;
      row.children[2].onclick = () =>
        populate(rows().filter((_, j) => j !== i));
      row.children[0].onfocus = () => row.children[0].select?.();
      box.append(row);
    });
  }
  q("more").onclick = () => {
    const list = rows();
    const used = new Set([field("stat").value, ...list.map((x) => x.stat)]);
    populate([
      ...list,
      { stat: stats.find((x) => !used.has(x)) || "", amount: "+1" },
    ]);
  };
  function choices() {
    const names = new Set(),
      all = new Set(stats);
    for (const p of pools) all.add("Pool: " + p.id);
    for (const { actor } of chosen())
      for (const [, t] of trackers(actor.system)) {
        const name = t.name.trim();
        all.add("Maximum tracker: " + name);
        if (field("stat").value === "Maximum tracker") names.add(name);
      }
    for (const d of defs) all.add("Custom: " + d.id);
    for (const { actor } of chosen())
      for (const row of Object.values(actor.system.hitlocations || {})) {
        if (!row?.where) continue;
        all.add("DR at location: " + row.where);
        if (field("stat").value === "DR at location") names.add(row.where);
      }
    for (const r of chosen())
      for (const [kind, key] of [
        ["Skill", "skills"],
        ["Spell", "spells"],
        ["Attack", "melee"],
        ["Attack", "ranged"],
      ]) {
        walk(r.actor.system[key], (row) => {
          if (!row.name) return;
          const label = row.name + (row.mode ? " (" + row.mode + ")" : "");
          all.add(kind + ": " + label);
          if (kind === "Attack") {
            for (const type of ["Damage", "Damage per die"]) {
              for (const target of new Set([row.name, label])) {
                all.add(type + ": " + target);
                if (field("stat").value === type) names.add(target);
              }
            }
            all.add("Arm ST: " + label);
            if (field("stat").value === "Arm ST") names.add(label);
          }
          if (kind === field("stat").value) names.add(label);
        });
      }
    for (const [id, set] of [
      ["be-specific", names],
      ["be-statlist", all],
    ]) {
      const el = root.querySelector("#" + id);
      el.replaceChildren();
      for (const name of set)
        option(
          el,
          name,
          defs.find((d) => "Custom: " + d.id === name)?.name ||
            pools.find((p) => "Pool: " + p.id === name)?.name ||
            name,
        );
    }
  }
  box.addEventListener("focusin", choices);
  field("specific").addEventListener("focus", choices);
  const caster = field("caster");
  function option(container, value, label) {
    const o = root.ownerDocument.createElement("option");
    o.value = value;
    o.textContent = label;
    container.append(o);
  }
  for (const t of globalThis.game?.combat?.turns || [])
    option(caster, t.id, t.name || t.actor?.name || t.id);
  function update() {
    const u = field("until").value;
    const type = field("stat").value;
    const hint = q("damage-help");
    hint.hidden = !/^(Damage|All attack damage|ST-based damage)/.test(type);
    hint.textContent = type.startsWith("ST-based")
      ? "Uses automatic or reviewed thrust and swing attacks. Fixed and unreviewed dice are skipped."
      : type.startsWith("All attack")
        ? "Includes fixed weapons and powers. Applies to attack entries only."
        : "Choose a weapon for all its modes or a single Weapon (Mode). Fixed attacks can be selected.";
    field("specific").hidden =
      stats.includes(field("stat").value) || definedScore(field("stat").value);
    field("specific").placeholder =
      type === "Maximum tracker"
        ? "Tracker name, e.g. ER (Magic)"
        : type === "DR at location"
          ? "Hit location, e.g. Torso"
          : field("stat").value === "Resist"
            ? "Threat, e.g. Poison"
            : field("stat").value === "Reaction with"
              ? "Audience, e.g. City watch"
              : "Exact name or Weapon (Mode)";
    field("length").hidden = field("length").disabled = ![
      "world",
      "real",
      "round",
      "uses",
    ].includes(u);
    field("length").setAttribute(
      "aria-label",
      u === "uses" ? "Number of uses" : "Length",
    );
    q("uses").hidden = u !== "uses";
    const mode = field("useMode").value;
    q("use-name").hidden = mode !== "named";
    q("use-help").textContent =
      mode === "manual"
        ? "Click Use 1 in the effects manager after each use."
        : "One use per matching chat card, even on failure. This controls expiry only. A GM must be online.";
    q("caster").hidden = !u.startsWith("caster");
    q("link").hidden = !links.includes(u);
    const condition = u === "condition";
    q("link").querySelector("span").textContent = condition
      ? "Condition ID"
      : "Item name";
    function suggest(list, u, condition) {
      list.replaceChildren();
      if (condition) {
        for (const x of globalThis.CONFIG?.statusEffects || [])
          option(list, x.id, game.i18n.localize(x.name || x.label || x.id));
      } else if (links.includes(u)) {
        const names = new Set();
        function visit(items) {
          for (const i of Object.values(items || {})) {
            if (i.name) names.add(i.name);
            visit(i.contains);
            visit(i.collapsed);
          }
        }
        for (const r of chosen()) visit(r.actor.system.equipment?.carried);
        for (const name of names) option(list, name, name);
      }
    }
    suggest(root.querySelector("#be-items"), u, condition);
    const w = field("when").value;
    q("requirement").hidden = q("wait").hidden = !w;
    const status = w === "condition" || w === "absent";
    q("requirement").querySelector("span").textContent = pointsRule(w)
      ? "Current points"
      : status
        ? "Condition ID"
        : "Item name";
    suggest(root.querySelector("#be-requirements"), w, status);
    q("hint").textContent =
      {
        refresh: "Refresh the same name and primary attribute.",
        replace: "Replace the same name or every member of the named group.",
        highest:
          "Use the largest absolute first modifier in the group. Ties favour the latest.",
        independent: "Each application has its own timer.",
        cumulative: "Add repeat applications and restart one shared timer.",
        exclusive: "Enter a group. Applying this removes its other members.",
      }[field("stack").value] || "";
    if (type === "ST" || type === "HT")
      q("hint").textContent +=
        " Use Add modifier to include Maximum " +
        (type === "ST" ? "HP" : "FP") +
        ".";
    if (
      maximumNames.includes(type) ||
      type.startsWith("Pool: ") ||
      type === "Maximum tracker"
    ) {
      hint.hidden = false;
      hint.textContent =
        "Changes only the maximum. Current points stay unchanged, even above the new limit.";
    }
    if (type === "Maximum VR") {
      hint.hidden = false;
      hint.textContent =
        "Requires Vitality Reserve 0.1.6-beta.1 and one linked reserve. Changes capacity only. Current VR and HP stay unchanged.";
    }
    if (type === "Maximum tracker")
      hint.textContent =
        "Choose a named tracker such as ER (Magic). Only its maximum changes. Thresholds and armour are excluded.";
    if (type.startsWith("DR ")) {
      hint.hidden = false;
      hint.textContent =
        "Applies in the damage dialog. Saved armour and sheet DR stay unchanged.";
    }
    const custom = defs.find((d) => field("stat").value === "Custom: " + d.id);
    if (custom && hasInitiative())
      q("hint").textContent +=
        " Initiative formula field — @beScores." + custom.id;
  }
  for (const k of ["stat", "stack", "until", "useMode"])
    field(k).addEventListener("change", update);
  field("link").addEventListener("focus", update);
  field("when").addEventListener("change", () => {
    field("requirement").value = "";
    update();
  });
  field("requirement").addEventListener("focus", update);
  populate([]);
  update();
  return (v) => {
    for (const k of [
      "link",
      "source",
      "group",
      "caster",
      "stack",
      "when",
      "requirement",
    ])
      field(k).value = v[k] || (k === "stack" ? "refresh" : "");
    field("useMode").value = v.useMode || "manual";
    field("useName").value = v.useName || "";
    if (v.when) q("advanced").open = true;
    const split = definedScore(v.stat) ? -1 : v.stat.indexOf(": ");
    if (
      definedScore(v.stat) &&
      !defs.some((d) => "Custom: " + d.id === v.stat) &&
      !pools.some((d) => "Pool: " + d.id === v.stat)
    )
      option(field("stat"), v.stat, "Unavailable - " + v.stat);
    field("stat").value = split < 0 ? v.stat : v.stat.slice(0, split);
    field("specific").value = split < 0 ? "" : v.stat.slice(split + 2);
    field("cascade").value = v.cascade === false ? "no" : "yes";
    populate(
      (v.extra || []).map((m) => ({ stat: m.stat, amount: signed(m.change) })),
    );
    update();
  };
}
