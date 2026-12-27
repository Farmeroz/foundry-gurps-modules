import {
  ID,
  clone,
  definition,
  freshConfig,
  freshState,
  nativeIds,
  validate,
  evaluate,
  expression,
  parseBackup,
  match,
  basis,
} from "./core.mjs";
import {
  config,
  natives,
  state,
  view,
  skills,
  attacks,
  results,
  previewAssignments,
  rollAttribute,
  rollSkill,
  originalBasis,
} from "./adapter.mjs";
import {
  canEdit,
  saveConfig,
  saveState,
  hasUndo,
  undo,
  download,
  backup,
  importPreview,
  importData,
  applyImport,
} from "./store.mjs";
import {
  scanSource,
  sourceChoices,
  planSource,
  definitionImpact,
  convertGCSFormula,
  preserveTotals,
} from "./source-import.mjs";

export const esc = (x) =>
  String(x ?? "").replace(
    /[&<>"']/g,
    (c) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        c
      ],
  );
const options = (items, value) =>
  items
    .map(
      ([id, label]) =>
        `<option value="${esc(id)}" ${id === value ? "selected" : ""}>${esc(label)}</option>`,
    )
    .join("");
const btn = (action, label, cls = "", extra = "") =>
  `<button type="button" data-action="aa" data-act="${action}" class="${cls}" ${extra}>${label}</button>`;
const field = (label, key, value, type = "text", extra = "") =>
  `<label>${label}<input type="${type}" name="${key}" value="${esc(value)}" ${extra}></label>`;
const select = (label, key, items, value) =>
  `<label>${label}<select name="${key}">${options(items, value)}</select></label>`;
const empty = (title, copy) =>
  `<div class="aa-empty"><span class="aa-orbit">◇</span><h3>${title}</h3><p>${copy}</p></div>`;
const signed = (n) => (n >= 0 ? `+${n}` : String(n));
export function renderShell({
  tab = "campaign",
  gm = true,
  actorName = "",
  body = "",
  dirty = false,
  error = "",
}) {
  return `<div class="aa-shell"><header class="aa-hero"><div><span class="aa-eyebrow">GURPS 4e · CAMPAIGN TOOLKIT</span><h1>Additional Attributes</h1><p>Build the traits that make your world different.</p></div><span class="aa-version">PREVIEW 0.1</span></header><nav class="aa-tabs" aria-label="Attribute views">${gm ? btn("tab-campaign", '<i class="fas fa-diagram-project"></i> Campaign designer', tab === "campaign" ? "active" : "") : ""}${btn("tab-character", '<i class="fas fa-user"></i> Character', tab === "character" ? "active" : "")}${btn("tab-transfer", '<i class="fas fa-arrow-right-arrow-left"></i> Backup & transfer', tab === "transfer" ? "active" : "")}${btn("tab-help", '<i class="fas fa-circle-question"></i> Guide', tab === "help" ? "active" : "")}</nav><div class="aa-error" role="alert" ${error ? "" : "hidden"}>${esc(error)}</div><main class="aa-body">${body}</main><footer class="aa-footer"><span>${dirty ? "● Unsaved changes" : actorName ? esc(actorName) : "Campaign settings"} · <span class="aa-muted">GURPS 4e</span></span><div>${btn("undo", "Undo last change", "aa-subtle", hasUndo() ? "" : "disabled")}${dirty ? btn("cancel", "Cancel") + btn("apply", "Apply changes", "aa-primary") : ""}</div></footer></div>`;
}
const { ApplicationV2, HandlebarsApplicationMixin } = foundry.applications.api;
export class AttributesApp extends HandlebarsApplicationMixin(ApplicationV2) {
  static DEFAULT_OPTIONS = {
    id: ID,
    classes: ["aa-app"],
    tag: "section",
    actions: {
      aa: function (event, target) {
        return this.run(() => this.action(target.dataset.act, target, event));
      },
    },
    window: {
      title: "Additional Attributes",
      icon: "fas fa-diagram-project",
      resizable: true,
    },
    position: { width: 1060, height: 780 },
  };
  static PARTS = { main: { template: `modules/${ID}/templates/main.hbs` } };
  constructor(opts = {}) {
    super(opts);
    this.actor = opts.actor ?? null;
    this.tab = opts.tab ?? (game.user.isGM ? "campaign" : "character");
    this.draft = clone(config());
    this.character = this.actor ? state(this.actor) : freshState();
    this.selected = this.draft.definitions[0]?.id ?? "";
    this.dirty = false;
    this.error = "";
    this.filter = "";
    this.imported = null;
    this.mapping = {};
    this.importMode = "merge";
    this.busy = false;
  }
  async _prepareContext() {
    const key = `${this.tab}:${this.actor?.uuid ?? ""}:${this.selected}`;
    if (this.element && this._viewKey === key) {
      this._scroll = this.element.querySelector(".aa-body")?.scrollTop ?? 0;
      this._details = [...this.element.querySelectorAll("details")].map(
        (d) => d.open,
      );
    } else {
      this._scroll = 0;
      this._details = [];
    }
    this._viewKey = key;
    let body = "";
    try {
      body =
        this.tab === "campaign"
          ? this.campaign()
          : this.tab === "character"
            ? this.characterView()
            : this.tab === "transfer"
              ? this.transfer()
              : this.help();
    } catch (e) {
      this.error = e.message;
      body = empty(
        "Configuration needs attention",
        "Return to the campaign designer to correct the highlighted problem.",
      );
    }
    return {
      body: renderShell({
        tab: this.tab,
        gm: game.user.isGM,
        actorName: this.actor?.name,
        body,
        dirty: this.dirty,
        error: this.error,
      }),
    };
  }
  campaign() {
    const destination = this.returnTab ?? "character";
    const label =
      destination === "character"
        ? this.actor
          ? `Back to ${this.actor.name}`
          : "Back to Character"
        : destination === "transfer"
          ? "Back to Backup & transfer"
          : "Back to Guide";
    const navigation = `<div class="aa-box aa-return"><div class="aa-toolbar">${btn("back", `&larr; ${esc(label)}`, "aa-subtle")}</div>${this.returnPrompt ? `<div role="status"><p>You have unsaved definition changes. What would you like to do?</p><div class="aa-toolbar">${btn("back-save", "Save & go back", "aa-primary")}${btn("back-discard", "Discard changes & go back")}${btn("back-stay", "Keep editing", "aa-subtle")}</div></div>` : ""}</div>`;
    const d = this.draft.definitions.find((d) => d.id === this.selected);
    const cards = this.draft.definitions
      .map(
        (a, i) =>
          `<button type="button" class="aa-card ${a.id === this.selected ? "selected" : ""}" data-action="aa" data-act="select" data-id="${esc(a.id)}"><span class="aa-badge">${esc(a.abbr)}</span><span><strong>${esc(a.name)}</strong><small>${a.formula ? "↳ " + esc(a.formula) : "Independent · starts at " + a.start}</small></span><span class="aa-kind">${esc(a.kind)}</span></button>`,
      )
      .join("");
    return `${navigation}<div class="aa-layout"><aside class="aa-sidebar"><div class="aa-section-title"><h2>Campaign attributes</h2><span>${this.draft.definitions.length}</span></div>${cards}${btn("add", "＋ Add attribute", "aa-add")}${!this.draft.definitions.length ? btn("example", "Try Presence & Resolve", "aa-subtle") : ""}<p class="aa-hint">Select a card to configure it.  Derived traits update when their parents change.</p></aside><section class="aa-editor">${d ? this.editor(d) : empty("Your world. Your attributes.", "Create an independent attribute or derive a new characteristic from an existing one.")}</section></div>`;
  }
  editor(d) {
    const choices = [
      ["", "Independent"],
      ...nativeIds.map((x) => [x, x]),
      ...this.draft.definitions
        .filter((x) => x.id !== d.id)
        .map((x) => [x.id, x.name]),
    ];
    const simple = d.formula.match(
      /^([A-Za-z_][A-Za-z0-9_]*)\s*\*\s*(-?[\d.]+)\s*\+\s*(-?[\d.]+)$/,
    );
    return `<div class="aa-editor-head"><div><span class="aa-eyebrow">ATTRIBUTE DEFINITION</span><h2>${esc(d.name)}</h2></div><div>${btn("up", "↑", "aa-icon", 'aria-label="Move attribute up"')}${btn("down", "↓", "aa-icon", 'aria-label="Move attribute down"')}${btn("duplicate", "Duplicate", "aa-subtle")}${btn("remove", "Remove", "aa-danger")}</div></div><div class="aa-grid">${field("Name", "name", d.name)}${field("Abbreviation", "abbr", d.abbr)}${select(
      "Behaviour",
      "kind",
      [
        ["score", "Rollable score"],
        ["pool", "Resource pool"],
        ["number", "Numerical characteristic"],
      ],
      d.kind,
    )}${field("Starting value", "start", d.start, "number", 'step="any"')}</div><label>Description<textarea name="description" rows="2">${esc(d.description)}</textarea></label><div class="aa-box"><h3>Derivation</h3><div class="aa-grid three">${select("Parent", "parent", choices, simple?.[1] ?? (!d.formula ? "" : ""))}${field("Multiply by", "multiplier", simple?.[2] ?? 1, "number", 'step="any"')}${field("Then add", "offset", simple?.[3] ?? 0, "number", 'step="any"')}</div><div class="aa-grid">${select(
      "Follow parent’s",
      "parentMode",
      [
        ["base", "Base value"],
        ["effective", "Effective value (including modifiers)"],
      ],
      d.parentMode,
    )}${select(
      "Rounding to increment",
      "round",
      [
        ["none", "Keep exact value"],
        ["floor", "Round down"],
        ["ceil", "Round up"],
        ["round", "Nearest increment"],
      ],
      d.round,
    )}</div><details ${d.formula && !simple ? "open" : ""}><summary>Advanced formula</summary><label>Expression<input name="formula" value="${esc(d.formula)}" placeholder="(DX + HT) / 4"></label><p class="aa-hint">Use attribute abbreviations, + − * /, parentheses, min, max, floor, ceil, round, and abs.  References are saved as stable identifiers.</p></details><div class="aa-preview" data-preview>${this.formulaPreview(d)}</div></div><div class="aa-grid three">${field("Purchase increment", "step", d.step, "number", 'min="0.001" step="any"')}${field("Cost per increment above base", "cost", d.cost, "number", 'min="0" step="any"')}${field("Cost per increment below base", "costBelow", d.costBelow, "number", 'min="0" step="any"')}</div><div class="aa-grid">${field("Minimum (optional)", "min", d.min ?? "", "number", 'step="any"')}${field("Maximum (optional)", "max", d.max ?? "", "number", 'step="any"')}</div>${
      d.kind === "pool"
        ? select(
            "When the maximum changes",
            "poolPolicy",
            [
              ["spent", "Preserve amount spent"],
              ["current", "Preserve current amount"],
              ["percent", "Preserve percentage remaining"],
            ],
            d.poolPolicy,
          )
        : ""
    }<details><summary>Replacement rules & reference</summary><p class="aa-hint">Eligible original skill bases.  An empty list allows any basis.  Assignment is selected per character.</p><div class="aa-checks">${nativeIds.map((n) => `<label><input type="checkbox" name="replaces" value="${n}" ${d.replaces.includes(n) ? "checked" : ""}> ${n}</label>`).join("")}</div>${select(
      "Override an existing GGA score",
      "nativeTarget",
      [
        ["", "None"],
        ["Will", "Will"],
        ["Per", "Perception"],
        ["QN", "Existing Quintessence"],
      ],
      d.nativeTarget,
    )}<p class="aa-hint">Override changes the working score and affected skills.  The imported value is preserved.  HP, FP, movement, and damage derivation remain under GGA control in this prerelease.</p>${field("Rules reference / campaign note", "reference", d.reference)}<p class="aa-hint">Stable identifier: <code>${esc(d.id)}</code></p></details>`;
  }
  formulaPreview(d) {
    try {
      validate(this.draft);
      const ns = Object.fromEntries(
        nativeIds.map((n) => [n, { base: 10, effective: 10 }]),
      );
      const values = evaluate(this.draft, freshState(), ns);
      return `Example with existing attributes at 10: <strong>${values[d.id].base}</strong>`;
    } catch (e) {
      return `<span class="aa-warning">${esc(e.message)}</span>`;
    }
  }
  characterView() {
    const actors = [...game.actors].filter((a) => a.isOwner);
    if (this.actor && !actors.some((a) => a.uuid === this.actor.uuid))
      actors.unshift(this.actor);
    const setup = game.user.isGM
      ? `<section class="aa-box"><h2>Attribute definitions</h2><p>Create campaign attributes first, then set this character's values and skill assignments below.</p><div class="aa-toolbar">${btn("create-attribute", "Create attribute", "aa-primary")}${btn("create-secondary", "Create secondary attribute")}${btn("tab-transfer", "Import GCS / GCA")}${btn("tab-campaign", "Manage definitions", "aa-subtle")}</div></section>`
      : "";
    const chooser =
      setup +
      `<div class="aa-toolbar">${select("Character", "actor", [["", "Choose a character"], ...actors.map((a) => [a.uuid, a.name])], this.actor?.uuid ?? "")}<span class="aa-hint">${canEdit(this.actor) ? "Edit values, preview assignments, then Apply." : "Roll access follows actor ownership. Editing follows campaign permission."}</span></div>`;
    if (!this.actor)
      return (
        chooser +
        empty(
          "Choose a character",
          "Select a character above or open this panel from a token.",
        )
      );
    const editable = canEdit(this.actor),
      rows = skills(this.actor);
    let vals, preview;
    try {
      vals = view(this.actor, config(), this.character);
      preview = previewAssignments(this.actor, config(), this.character);
    } catch (error) {
      this.error =
        error.message +
        " Correct the draft below; calculated values show the saved configuration.";
      vals = view(this.actor);
      preview = previewAssignments(this.actor, config(), state(this.actor));
    }
    const cards = config()
      .definitions.map((d) => {
        const v = vals[d.id],
          s = this.character.values[d.id] ?? {};
        return `<article class="aa-stat ${v.enabled ? "" : "aa-disabled"}" data-value-id="${esc(d.id)}"><div class="aa-stat-top"><span class="aa-badge">${esc(d.abbr)}</span><label class="aa-enable"><input type="checkbox" name="enabled" ${v.enabled ? "checked" : ""} ${editable ? "" : "disabled"}> Active</label></div><h3>${esc(d.name)}</h3><p class="aa-hint">${d.formula ? "Live calculation" : "Fixed base"}${d.sourceKey ? " · imported" : ""}</p><div class="aa-score">${d.kind === "score" ? btn("roll-attribute", esc(v.effective), "", `data-id="${esc(d.id)}" title="Roll ${esc(d.name)}" ${this.dirty ? "disabled" : ""}`) : esc(v.effective)}${d.kind === "pool" ? `<small>maximum</small>` : ""}</div>${field("Temporary modifier", "modifier", s.modifier ?? 0, "number", `step="any" ${editable ? "" : "disabled"}`)}<details><summary>Permanent adjustment</summary>${field("Purchased adjustment", "adjustment", s.adjustment ?? 0, "number", `step="${d.step}" ${editable ? "" : "disabled"}`)}<p class="aa-hint">Added to the starting value or formula result. Imported adjustments preserve the file total and may include source bonuses.</p></details>${d.kind === "pool" ? field("Current amount", "current", v.current, "number", `step="any" ${editable ? "" : "disabled"}`) : ""}<details><summary>Calculation · ${signed(v.points)} points</summary><p>${esc(d.formula || d.start)} = ${v.derived}<br>Purchased ${signed(v.adjustment)} → base ${v.base}<br>Temporary ${signed(v.modifier)} → effective ${v.effective}</p><p>${esc(d.description)}</p><p>${esc(d.reference)}</p></details></article>`;
      })
      .join("");
    const targets = [
      ["", "Original basis"],
      ...config()
        .definitions.filter((d) => d.kind === "score" && vals[d.id].enabled)
        .map((d) => [d.id, `${d.name} (${d.abbr})`]),
      ...["ST", "DX", "IQ", "HT", "Will", "Per", "QN"].map((n) => [n, n]),
    ];
    const skillRows = rows
      .map((r, i) => {
        const assignment = this.character.assignments.find(
            (a) => match(rows, a.ref).record?.entry === r.entry,
          ),
          rule = config().defaults?.find(
            (a) => a.name === r.ref.name && a.kind === r.kind,
          );
        const selected = assignment ? assignment.target : (rule?.target ?? "");
        const newRecord = match(preview.records, r.ref).record;
        return `<tr data-skill-row="${i}" data-name="${esc(r.ref.name.toLowerCase())}"><td><input type="checkbox" data-pick="${i}" aria-label="Select ${esc(r.ref.name)}" ${editable ? "" : "disabled"}></td><td><strong>${esc(r.ref.name)}</strong><small>${r.kind === "spells" ? "Spell" : "Skill"} · ${esc(r.entry.relativelevel)}${r.entry.otf ? " · GGA formula" : ""}</small></td><td><select data-assignment="${i}" aria-label="Governing attribute for ${esc(r.ref.name)}" ${editable ? "" : "disabled"}>${options(targets, selected)}</select></td><td class="aa-numeric">${esc(r.entry.level)} <span>→</span> <b>${esc(newRecord?.entry.level ?? r.entry.level)}</b></td><td>${btn("roll-skill", '<i class="fas fa-dice"></i>', "aa-icon", `data-index="${i}" title="Roll skill" ${this.dirty ? "disabled" : ""}`)}</td><td><details><summary>Advanced basis</summary>${select("Imported basis", `source-${i}`, [["", "Read relative level"], ...targets.filter((x) => x[0])], assignment?.source ?? "")}${field("Imported basis value (optional)", `anchor-${i}`, assignment?.anchor ?? "", "number", 'step="any"')}<p class="aa-hint">Use only when the import already incorporates a custom attribute, or its original basis is missing.  Techniques/defaults require a verified basis.</p>${select(
          "One-off roll basis",
          `float-${i}`,
          targets.filter((x) => x[0]),
          selected || "IQ",
        )}${btn("float", "Float once", "aa-subtle", `data-index="${i}" ${this.dirty ? "disabled" : ""}`)}</details></td></tr>`;
      })
      .join("");
    const issues = preview.output.issues;
    return (
      chooser +
      `<div class="aa-stats">${cards || empty("No custom attributes yet", "The GM can create these in the campaign designer.")}</div>${issues.length ? `<details class="aa-box aa-warning" open><summary>${issues.length} item(s) need attention</summary><ul>${issues.map((x) => `<li>${esc(x)}</li>`).join("")}</ul>${this.unresolved(rows)}</details>` : ""}<section class="aa-box"><div class="aa-section-title"><h2>Skills & spells</h2><span>${rows.length}</span></div><div class="aa-toolbar"><input type="search" name="filter" value="${esc(this.filter)}" placeholder="Find a skill or spell…" aria-label="Find a skill or spell"><select name="bulkTarget" aria-label="Bulk assignment target">${options(targets, "")}</select>${btn("bulk", "Assign selected", "", editable ? "" : "disabled")}${game.user.isGM ? btn("default", "Use selected as campaign defaults", "aa-subtle") : ""}</div><div class="aa-table-wrap"><table><thead><tr><th><input type="checkbox" name="selectAll" aria-label="Select visible skills"></th><th>Skill / spell</th><th>Governing attribute</th><th>Now → preview</th><th>Roll</th><th>Advanced</th></tr></thead><tbody>${skillRows}</tbody></table></div></section>${this.linkView(rows, editable)}<p class="aa-hint">Point costs are shown for reference; they are not added to GGA’s imported character total.  Apply changes before rolling.</p>`
    );
  }
  unresolved(rows) {
    return this.character.assignments
      .map((a, i) =>
        match(rows, a.ref).record
          ? ""
          : `<div class="aa-toolbar"><span>${esc(a.ref.name)}</span><select data-rebind="${i}" aria-label="Rebind missing skill">${options([["", "Choose replacement"], ...rows.map((r, j) => [String(j), `${r.ref.name} (${r.kind})`])], "")}</select>${btn("drop-assignment", "Remove", "aa-danger", `data-index="${i}"`)}</div>`,
      )
      .join("");
  }
  linkView(rows, editable) {
    const list = attacks(this.actor);
    const unresolved = this.character.links
      .map((link, i) =>
        match(list, link.ref).record
          ? ""
          : `<p class="aa-warning">${esc(link.ref.name)} ${esc(link.ref.mode ?? "")} → ${esc(link.skill.name)}. Choose the correct row below and remove the old link. ${btn("remove-old-link", "Remove old link", "", `data-index="${i}" ${editable ? "" : "disabled"}`)}</p>`,
      )
      .join("");
    return `<details class="aa-box" ${unresolved ? "open" : ""}><summary>Linked attacks & defences</summary><p class="aa-hint">Map fixed imported attacks to their governing skill.  GGA formula attacks already follow their formula.  Existing Parry/Block offsets and suffixes are preserved.</p>${unresolved}${list
      .map((r, i) => {
        const matching = this.character.links.filter(
            (l) => match(list, l.ref).record?.entry === r.entry,
          ),
          link = matching.length === 1 ? matching[0] : null,
          linked = link ? match(rows, link.skill).record : null;
        return `<div class="aa-toolbar"><span>${esc(r.ref.name)} ${esc(r.ref.mode)}</span><select data-link="${i}" ${r.entry.otf || !editable ? "disabled" : ""} aria-label="Linked skill for ${esc(r.ref.name)}">${options([["", "No explicit link"], ...rows.map((s, j) => [String(j), s.ref.name])], linked ? String(rows.indexOf(linked)) : "")}</select>${r.entry.otf ? "<small>GGA formula</small>" : ""}</div>`;
      })
      .join("")}</details>`;
  }
  transfer() {
    const data = this.imported;
    let preview = "";
    if (data) {
      try {
        const p = importPreview(data, this.importMode, this.mapping);
        preview = `<ul class="aa-changes">${p.changes.map((s) => `<li>${esc(s)}</li>`).join("")}</ul>`;
      } catch (e) {
        preview = `<p class="aa-warning">${esc(e.message)}</p>`;
      }
    }
    return `<div class="aa-transfer">${this.sourceReview()}<section class="aa-box"><span class="aa-eyebrow">KEEP A COPY</span><h2>Export a portable backup</h2><p>Definitions and relationships travel with their stable identifiers.</p>${select(
      "Include",
      "exportScope",
      [
        ...(game.user.isGM
          ? [
              ["campaign", "Campaign configuration"],
              ["complete", "Complete module backup"],
            ]
          : []),
        ["character", "Selected character"],
      ],
      game.user.isGM ? "campaign" : "character",
    )}<label class="aa-check"><input type="checkbox" name="includeCurrent" checked> Include current resource amounts</label>${btn("export", '<i class="fas fa-download"></i> Export JSON', "aa-primary")}<p class="aa-hint">Character export uses the character selected in the Character tab.  Complete backup includes world actors and existing unlinked scene tokens.</p></section>${
      game.user.isGM
        ? `<section class="aa-box"><span class="aa-eyebrow">BRING IT WITH YOU</span><h2>Import & review</h2><label>Choose JSON file<input type="file" name="importFile" accept="application/json,.json"></label>${
            data
              ? `<p><strong>${esc(data.scope)}</strong> · ${data.config.definitions.length} definitions · ${data.characters.length} characters</p>${select(
                  "Definition conflicts",
                  "importMode",
                  [
                    ["merge", "Merge · incoming definitions win matching IDs"],
                    ["replace", "Replace campaign configuration"],
                  ],
                  this.importMode,
                )}${data.characters.map((c, i) => select(`Map ${esc(c.name)} to`, `mapping-${i}`, [["", "Skip this character"], ...[...game.actors].map((a) => [a.id, a.name])], this.mapping[i] ?? "")).join("")}${preview}<label class="aa-check"><input type="checkbox" name="preBackup" checked> Download a complete backup before importing</label>${btn("import", "Apply reviewed import", "aa-primary")}`
              : '<p class="aa-hint">Nothing changes until you review and apply.  Unmatched skill assignments are retained for manual rebinding.</p>'
          }</section>`
        : ""
    }</div>`;
  }
  sourcePlan() {
    if (!this.actor || !canEdit(this.actor))
      throw Error(
        "Select a character you can edit in the Character tab first.",
      );
    if (this.actor.isToken || !game.actors.get(this.actor.id))
      throw Error(
        "Select a world character for source import, rather than an unlinked token.",
      );
    const plan = planSource(
      this.sourceFile,
      this.sourceMapping,
      config(),
      state(this.actor),
      results.get(this.actor)?.original ?? natives(this.actor),
      skills(this.actor),
      this.sourceModes ?? {},
      this.sourceDecisions ?? {},
    );
    const affected = new Map([...game.actors].map((a) => [a.uuid, a]));
    for (const scene of game.scenes ?? [])
      for (const token of scene.tokens ?? []) {
        if (!token.actorLink && token.actor)
          affected.set(token.actor.uuid, token.actor);
      }
    plan.actorChanges = [{ actor: this.actor, state: plan.state }];
    const shared = config().definitions.some((d) => {
      const n = plan.config.definitions.find((n) => n.id === d.id);
      return n && (n.formula !== d.formula || n.parentMode !== d.parentMode);
    });
    if (shared && this.sourcePreserveTotals !== false)
      for (const a of affected.values()) {
        if (a.uuid === this.actor.uuid) continue;
        const nextState = preserveTotals(
          config(),
          plan.config,
          state(a),
          results.get(a)?.original ?? natives(a),
        );
        if (JSON.stringify(nextState) !== JSON.stringify(state(a)))
          plan.actorChanges.push({ actor: a, state: nextState });
      }
    plan.impact = definitionImpact(
      config(),
      plan.config,
      [...affected.values()].map((a) => ({
        name: a.isToken ? `${a.name} (unlinked token)` : a.name,
        state: state(a),
        nextState: plan.actorChanges.find((c) => c.actor.uuid === a.uuid)
          ?.state,
        native: results.get(a)?.original ?? natives(a),
      })),
    );
    return plan;
  }
  sourceReview() {
    if (!game.user.isGM) return "";
    const actors = [...game.actors].filter((a) => canEdit(a));
    const destination = select(
      "Destination character",
      "actor",
      [["", "Choose a character"], ...actors.map((a) => [a.uuid, a.name])],
      this.actor?.uuid ?? "",
    );
    let review = "",
      ready = false;
    if (this.sourceFile) {
      let plan, problem;
      try {
        plan = this.sourcePlan();
        ready = true;
      } catch (e) {
        problem = e.message;
      }
      let current = {};
      try {
        if (this.actor) current = view(this.actor);
      } catch {
        /* The plan displays the error. */
      }
      const cards = this.sourceFile.attributes
        .map((a, i) => {
          const choice = this.sourceMapping[a.key],
            conversion = plan?.conversion.find((c) => c.key === a.key);
          const before = current[choice]?.effective;
          let formulaHelp =
            conversion?.detail ??
            "Select a destination and review the plan below.";
          if (choice && this.sourceFile.format === "gcs") {
            try {
              convertGCSFormula(
                a.formula,
                Object.fromEntries(
                  this.sourceFile.attributes
                    .filter((x) => this.sourceMapping[x.key])
                    .map((x, index) => [
                      x.key,
                      this.sourceMapping[x.key] === "create"
                        ? `preview_${index}`
                        : this.sourceMapping[x.key],
                    ]),
                ),
              );
              formulaHelp = `Supported GCS formula: ${a.formula}. ${choice === "create" ? "" : "Conversion updates this shared campaign definition."}`;
            } catch (error) {
              formulaHelp = `Live conversion unavailable: ${error.message}`;
            }
          }
          return `<article class="aa-import-row"><div><h3>${esc(a.name)}</h3><p class="aa-import-value">${before == null ? "New" : esc(before)} &rarr; <strong>${esc(a.value)}</strong>${a.kind === "pool" ? " maximum" : ""}</p><span class="aa-hint">${choice ? esc(conversion?.mode ?? (["live", "convert"].includes(this.sourceModes?.[a.key]) ? "Live formula requested" : "Fixed value")) : "Skipped: existing data retained"}</span></div><div>${select(
            "Destination attribute",
            `sourceMapping-${i}`,
            [
              ["", "Skip"],
              ["create", "Create a new definition"],
              ...config()
                .definitions.filter((d) => d.kind === a.kind)
                .map((d) => [d.id, `${d.name} (${d.abbr})`]),
            ],
            choice,
          )}${
            choice && this.sourceFile.format === "gcs"
              ? select(
                  "How it updates",
                  `sourceMode-${i}`,
                  choice === "create"
                    ? [
                        ["fixed", "Fixed value from file"],
                        ["live", "Live formula from GCS"],
                      ]
                    : [
                        ["keep", "Keep existing definition"],
                        [
                          "convert",
                          "Convert existing definition to live formula",
                        ],
                      ],
                  this.sourceModes?.[a.key] ??
                    (choice === "create" ? "fixed" : "keep"),
                )
              : ""
          }<p class="aa-hint">${esc(formulaHelp)}</p><details><summary>Source formula and resource rules</summary><pre>${esc(a.formula || "No base expression")}${a.thresholds.length ? "\n" + esc(JSON.stringify(a.thresholds, null, 2)) : ""}</pre></details></div></article>`;
        })
        .join("");
      const attention =
        plan?.changes.filter((c) =>
          /not linked|retained|require|optional|unset/i.test(c),
        ) ?? [];
      const changes = plan?.changes.filter((c) => !attention.includes(c)) ?? [];
      const impact = plan?.impact;
      const sharedReview = impact?.changed.length
        ? `<div class="aa-box"><h3>Shared campaign change</h3><p>Converting ${impact.changed.length} existing definition(s) changes their calculation for every character using them. Review the totals below before applying. Preserve totals recalibrates other characters and their dependent attributes while retaining temporary modifiers and current resources.</p><label class="aa-check"><input type="checkbox" name="sourcePreserveTotals" ${this.sourcePreserveTotals !== false ? "checked" : ""}> Preserve existing totals for other characters</label><ul>${impact.characters.map((c) => `<li><strong>${esc(c.name)}</strong>: ${c.differences.length ? c.differences.map(esc).join("; ") : "uses this definition; current values unchanged, future calculation changes"}</li>`).join("")}</ul><p class="aa-hint">World actors and existing unlinked scene tokens were checked. Future characters also use the new formula. Skipped source entries keep their stored values, but can still change if they depend on a converted definition.</p><label class="aa-check"><input type="checkbox" name="sourceSharedAcknowledged" ${this.sourceSharedAcknowledged ? "checked" : ""}> I have reviewed the shared-definition changes</label></div>`
        : "";
      review = `<section aria-label="Review imported attributes"><h3>3. Review ${esc(this.sourceFile.name)}</h3><p>Destination: <strong>${esc(this.actor?.name || "Choose a character above")}</strong>. Changes apply only when you press the button below.</p>${cards || "<p>No additional attributes found in this file.</p>"}${
        plan?.conflicts?.length
          ? `<div class="aa-box"><h3>Keep local changes?</h3><p>Temporary modifiers and spent resources are retained. Choose the permanent value for each entry below.</p>${plan.conflicts
              .map((c) =>
                select(
                  `${c.name}: last file ${c.previous ?? "unknown"}; local ${c.local}; new file ${c.incoming}`,
                  `sourceDecision-${this.sourceFile.attributes.findIndex((a) => a.key === c.key)}`,
                  [
                    ["local", "Keep local value"],
                    ["source", "Use file value"],
                  ],
                  c.decision,
                ),
              )
              .join("")}</div>`
          : ""
      }${problem ? `<p class="aa-warning" role="alert">${esc(problem)}</p>` : ""}${attention.length ? `<div class="aa-box"><h3>Needs your attention (${attention.length})</h3><ul>${attention.map((c) => `<li>${esc(c)}</li>`).join("")}</ul><p class="aa-hint">Unlinked skills stay unchanged. Use the Character tab's advanced basis controls after importing if you need a verified manual link.</p></div>` : ""}<details><summary>Planned changes (${changes.length})</summary><ul>${changes.map((c) => `<li>${esc(c)}</li>`).join("")}</ul></details>${sharedReview}<h3>4. Apply to ${esc(this.actor?.name || "the selected character")}</h3><p class="aa-hint">A complete module JSON backup downloads first. Costs, native replacements, and resource threshold effects are not imported automatically. Mapped definitions change only when you explicitly choose conversion.</p>${btn("source-apply", "Back up & apply reviewed attributes", "aa-primary", ready && (!impact?.changed.length || this.sourceSharedAcknowledged) && Object.values(this.sourceMapping).some(Boolean) ? "" : "disabled")}</section>`;
    }
    return `<section class="aa-box aa-import"><span class="aa-eyebrow">GUIDED CHARACTER IMPORT</span><h2>Bring in additional attributes</h2>${this.sourceCompletion ? `<div class="aa-preview" role="status"><strong>${esc(this.sourceCompletion)}</strong><p>Check the character's values and skill links next.</p>${btn("tab-character", "View character")}</div>` : ""}<p>First import the whole character normally into GGA. Supported GCS imports open this review automatically. You can also choose an original GCS or native GCA 5 file here. Review again after reimporting.</p><div class="aa-import-steps"><section><h3>1. Choose the character</h3>${destination}</section><section><h3>2. Read the source file</h3><label>Character source<input type="file" name="sourceFile" accept=".gcs,.gca5" ${this.actor ? "" : "disabled"}></label></section></div><p class="aa-hint">Fixed values preserve the file's numbers. Live GCS formulas follow their parents and retain an adjustment to preserve the imported total. Mapped attributes offer Keep existing definition or Convert existing definition to live formula. Review the shared-character impact before converting.</p>${review}</section>`;
  }
  help() {
    return `<div class="aa-help"><span class="aa-eyebrow">A QUICK START</span><h2>Make it yours, in four steps.</h2><ol><li><strong>Create an attribute.</strong> Give it a name, abbreviation, starting value, and cost per purchase increment.</li><li><strong>Add its children.</strong> Choose a parent, multiplier, and offset.  Use an advanced formula for multiple parents.</li><li><strong>Set the character’s values.</strong> Purchased and temporary adjustments remain separate.  Resource pools retain their chosen depletion behaviour.</li><li><strong>Assign skills and spells.</strong> Select individual rows or a group, inspect the preview, and Apply.</li></ol><h3>What changes?</h3><p>Imported GGA data is retained.  Working skill levels and explicitly linked fixed attacks are adjusted during GGA preparation.  Unsupported or ambiguous assignments are reported rather than guessed.</p><h3>GURPS 4e references</h3><p>Basic Set, pp. B15–17: secondary characteristics.  B172: using skills with other attributes.  Power-Ups 9: Alternate Attributes: campaign design.  New attributes, permanent substitutions, and their pricing require campaign decisions.</p><h3>Prerelease boundaries</h3><p>Techniques and skill-to-skill defaults need a verified original basis; they are not rebuilt from character points.  Formula-driven skills remain under GGA control.  Explicit native overrides cover Will, Per, and existing QN.  Other native derived quantities retain their GGA rules.</p><h3>For other modules and sheets</h3><p>The module API exposes attributes, skill resolution, rolls, and panel access.  See API.md for examples and the change hook.</p></div>`;
  }
  async _onRender(context, options_) {
    await super._onRender(context, options_);
    this.element.querySelector(".aa-body").scrollTop = this._scroll ?? 0;
    this.element.querySelectorAll("details").forEach((d, i) => {
      if (this._details[i] != null) d.open = this._details[i];
    });
    const shell = this.element.querySelector(".aa-shell");
    // Handlebars parts can be replaced independently of the application frame.
    // Bind to the current part, and avoid duplicate handlers on retained parts.
    this._bindControls(shell);
    const search = this.element.querySelector('[name="filter"]');
    search?.addEventListener("input", () => {
      this.filter = search.value;
      this.filterRows();
    });
    this.filterRows();
  }
  _attachPartListeners(partId, html, options) {
    super._attachPartListeners?.(partId, html, options);
    this._bindControls(html);
  }
  _bindControls(root) {
    if (!root || this._boundParts?.has(root)) return;
    this._boundParts ??= new WeakSet();
    this._boundParts.add(root);
    // Preserve the button receiving focus while text fields commit on blur.
    root.addEventListener("change", (event) => {
      this._handledChanges ??= new WeakSet();
      if (this._handledChanges.has(event)) return;
      this._handledChanges.add(event);
      this.run(() => this.change(event.target));
    });
  }
  filterRows() {
    this.element
      .querySelectorAll("[data-skill-row]")
      .forEach(
        (r) => (r.hidden = !r.dataset.name.includes(this.filter.toLowerCase())),
      );
  }
  refreshDraftIndicators() {
    const footer = this.element.querySelector(".aa-footer");
    if (footer && this.dirty) {
      footer.querySelector("span").textContent = "Unsaved changes - GURPS 4e";
      if (!footer.querySelector('[data-act="apply"]'))
        footer
          .querySelector("div")
          .insertAdjacentHTML(
            "beforeend",
            btn("cancel", "Cancel") +
              btn("apply", "Apply changes", "aa-primary"),
          );
    }
    this.element
      .querySelectorAll(
        '[data-act="roll-attribute"], [data-act="roll-skill"], [data-act="float"]',
      )
      .forEach((b) => (b.disabled = this.dirty));
    if (this.tab === "campaign") {
      const d = this.draft.definitions.find((d) => d.id === this.selected),
        preview = this.element.querySelector("[data-preview]");
      if (d && preview) preview.innerHTML = this.formulaPreview(d);
      const formula = this.element.querySelector('[name="formula"]');
      if (d && formula) formula.value = d.formula;
    } else if (this.actor) {
      try {
        const p = previewAssignments(this.actor, config(), this.character);
        this.element.querySelectorAll("[data-skill-row]").forEach((row) => {
          const r = skills(this.actor)[Number(row.dataset.skillRow)],
            next = match(p.records, r.ref).record;
          row.querySelector(".aa-numeric b").textContent =
            next?.entry.level ?? r.entry.level;
        });
      } catch (error) {
        this.error = error.message;
        const box = this.element.querySelector(".aa-error");
        box.hidden = false;
        box.textContent = this.error;
      }
    }
  }
  async run(fn) {
    if (this.busy) return;
    this.busy = true;
    try {
      this.error = "";
      await fn();
    } catch (e) {
      this.error = e.message;
      const box = this.element.querySelector(".aa-error");
      if (box) {
        box.hidden = false;
        box.textContent = e.message;
      }
    } finally {
      this.busy = false;
    }
  }
  async switchTab(tab) {
    if (this.dirty) {
      this.error = "Apply or cancel your changes before switching views.";
      await this.render();
      return;
    }
    if (tab === "campaign" && this.tab !== "campaign")
      this.returnTab = this.tab;
    this.returnPrompt = false;
    this.tab = tab;
    this.draft = clone(config());
    if (this.actor) this.character = state(this.actor);
    await this.render();
  }
  assignment(index) {
    const rows = skills(this.actor),
      r = rows[index];
    let a = this.character.assignments.find(
      (a) => match(rows, a.ref).record?.entry === r.entry,
    );
    if (!a) {
      a = { ref: clone(r.ref), target: "" };
      this.character.assignments.push(a);
    }
    return a;
  }
  async change(el) {
    const key = el.name;
    if (key === "sourcePreserveTotals") {
      this.sourcePreserveTotals = el.checked;
      this.sourceSharedAcknowledged = false;
      return this.render();
    }
    if (key?.startsWith("sourceDecision-")) {
      this.sourceDecisions ??= {};
      this.sourceDecisions[
        this.sourceFile.attributes[Number(key.slice(15))].key
      ] = el.value;
      this.sourceSharedAcknowledged = false;
      return this.render();
    }
    if (key === "sourceSharedAcknowledged") {
      this.sourceSharedAcknowledged = el.checked;
      return this.render();
    }
    if (key?.startsWith("sourceMode-")) {
      this.sourceSharedAcknowledged = false;
      this.sourceModes ??= {};
      this.sourceModes[this.sourceFile.attributes[Number(key.slice(11))].key] =
        el.value;
      return this.render();
    }
    if (key === "sourceFile") {
      if (!game.user.isGM)
        throw Error("Only the GM can import source attributes.");
      if (this.dirty) throw Error("Apply or cancel your draft first.");
      const file = el.files?.[0];
      if (!file) return;
      if (file.size > 10_000_000)
        throw Error("Choose a character file under 10 MB.");
      this.sourceFile = null;
      this.sourceModes = {};
      this.sourceDecisions = {};
      this.sourceSharedAcknowledged = false;
      this.sourceCompletion = "";
      this.sourceFile = scanSource(await file.text());
      this.sourceMapping = sourceChoices(
        this.sourceFile,
        config(),
        this.actor ? state(this.actor) : freshState(),
      );
      return this.render();
    }
    if (key?.startsWith("sourceMapping-")) {
      this.sourceSharedAcknowledged = false;
      const sourceKey = this.sourceFile.attributes[Number(key.slice(14))].key;
      if (this.sourceModes) delete this.sourceModes[sourceKey];
      this.sourceMapping[
        this.sourceFile.attributes[Number(key.slice(14))].key
      ] = el.value;
      return this.render();
    }
    if (
      key === "filter" ||
      key?.startsWith("float-") ||
      key === "bulkTarget" ||
      key === "includeCurrent" ||
      key === "preBackup" ||
      key === "exportScope" ||
      el.dataset.pick != null
    )
      return;
    if (key === "actor") {
      this.sourceSharedAcknowledged = false;
      this.sourceModes = {};
      this.sourceDecisions = {};
      if (this.dirty)
        throw Error("Apply or cancel changes before switching characters.");
      this.sourceCompletion = "";
      this.actor = el.value ? await fromUuid(el.value) : null;
      if (this.sourceFile)
        this.sourceMapping = sourceChoices(
          this.sourceFile,
          config(),
          this.actor ? state(this.actor) : freshState(),
        );
      this.character = this.actor ? state(this.actor) : freshState();
      await this.render();
      return;
    }
    if (key === "selectAll") {
      this.element
        .querySelectorAll("[data-skill-row]:not([hidden]) [data-pick]")
        .forEach((e) => (e.checked = el.checked));
      return;
    }
    if (key === "importFile") {
      const file = el.files[0];
      if (!file) return;
      if (file.size > 5_000_000) throw Error("Choose a JSON file under 5 MB.");
      this.imported = parseBackup(await file.text());
      this.mapping = {};
      this.imported.characters.forEach((c, i) => {
        const exact = [...game.actors].filter((a) => a.uuid === c.sourceUuid);
        const named = [...game.actors].filter((a) => a.name === c.name);
        this.mapping[i] =
          (exact.length === 1 ? exact[0] : named.length === 1 ? named[0] : null)
            ?.id ?? "";
      });
      await this.render();
      return;
    }
    if (key === "importMode") {
      this.importMode = el.value;
      await this.render();
      return;
    }
    if (key?.startsWith("mapping-")) {
      this.mapping[key.slice(8)] = el.value;
      await this.render();
      return;
    }
    if (this.tab === "campaign" && game.user.isGM) {
      const d = this.draft.definitions.find((d) => d.id === this.selected);
      if (!d) return;
      if (["parent", "multiplier", "offset"].includes(key)) {
        const parent = this.element.querySelector('[name="parent"]').value,
          m = this.element.querySelector('[name="multiplier"]').value,
          o = this.element.querySelector('[name="offset"]').value;
        d.formula = parent ? `${parent} * ${m} + ${o}` : "";
      } else if (key === "replaces")
        d.replaces = [
          ...this.element.querySelectorAll('[name="replaces"]:checked'),
        ].map((e) => e.value);
      else if (["min", "max"].includes(key))
        d[key] = el.value === "" ? null : Number(el.value);
      else if (["start", "step", "cost", "costBelow"].includes(key))
        d[key] = el.value === "" ? "" : Number(el.value);
      else if (Object.hasOwn(d, key) && key !== "id") d[key] = el.value;
      else return;
      this.dirty = true;
      if (
        (el.tagName === "INPUT" && ["text", "number"].includes(el.type)) ||
        el.tagName === "TEXTAREA"
      )
        this.refreshDraftIndicators();
      else await this.render();
      return;
    }
    if (this.tab === "character") {
      if (!canEdit(this.actor)) {
        if (el.dataset.pick != null || key === "bulkTarget") return;
        throw Error("Character editing is not permitted.");
      }
      const card = el.closest("[data-value-id]");
      if (card) {
        const id = card.dataset.valueId,
          v = (this.character.values[id] ??= {});
        v[key] = key === "enabled" ? el.checked : Number(el.value);
        if (key === "current")
          v.poolMax = view(this.actor, config(), this.character)[
            id
          ].permanentMax;
        this.dirty = true;
        if (key === "enabled") await this.render();
        else this.refreshDraftIndicators();
        return;
      }
      if (el.dataset.assignment != null) {
        const index = Number(el.dataset.assignment),
          r = skills(this.actor)[index],
          d = config().definitions.find((d) => d.id === el.value),
          source = originalBasis(this.actor, r)?.attribute;
        if (
          d?.replaces.length &&
          !d.replaces.includes(source) &&
          !this.character.assignments.some(
            (a) => match(skills(this.actor), a.ref).record?.entry === r.entry,
          )
        )
          throw Error(`${d.name} does not allow replacing ${source}.`);
        this.assignment(index).target = el.value;
        this.dirty = true;
        await this.render();
        return;
      }
      if (key?.startsWith("source-") || key?.startsWith("anchor-")) {
        const [part, index] = key.split("-"),
          a = this.assignment(Number(index));
        if (part === "source") a.source = el.value;
        else if (el.value === "") delete a.anchor;
        else a.anchor = Number(el.value);
        this.dirty = true;
        await this.render();
        return;
      }
      if (el.dataset.rebind != null && el.value !== "") {
        this.character.assignments[Number(el.dataset.rebind)].ref = clone(
          skills(this.actor)[Number(el.value)].ref,
        );
        this.dirty = true;
        await this.render();
        return;
      }
      if (el.dataset.link != null) {
        const r = attacks(this.actor)[Number(el.dataset.link)];
        this.character.links = this.character.links.filter(
          (l) => match(attacks(this.actor), l.ref).record?.entry !== r.entry,
        );
        if (el.value !== "")
          this.character.links.push({
            ref: {
              ...clone(r.ref),
              ...(r.kind === "melee" &&
              attacks(this.actor).some(
                (a) =>
                  a.kind === "melee" &&
                  a.ref.name === r.ref.name &&
                  a.ref.mode.includes("†"),
              )
                ? { modeVersion: 2 }
                : {}),
            },
            skill: clone(skills(this.actor)[Number(el.value)].ref),
          });
        this.dirty = true;
        await this.render();
        return;
      }
    }
  }
  async action(action, button, event) {
    if (action === "remove-old-link") {
      if (!canEdit(this.actor))
        throw Error("Character editing is not permitted.");
      const i = Number(button.dataset.index),
        link = this.character.links[i];
      if (!link || match(attacks(this.actor), link.ref).record) return;
      this.character.links.splice(i, 1);
      this.dirty = true;
      return this.render();
    }
    if (["back", "back-save", "back-discard", "back-stay"].includes(action)) {
      if (action === "back-stay") {
        this.returnPrompt = false;
        return this.render();
      }
      if (action === "back" && this.dirty) {
        this.returnPrompt = true;
        return this.render();
      }
      if (action === "back-save") await this.action("apply");
      if (action === "back-discard") await this.action("cancel");
      this.error = "";
      return this.switchTab(this.returnTab ?? "character");
    }

    if (action === "source-apply") {
      if (!game.user.isGM)
        throw Error("Only the GM can import source attributes.");
      if (this.dirty) throw Error("Apply or cancel your draft first.");
      const plan = this.sourcePlan();
      if (plan.impact.changed.length && !this.sourceSharedAcknowledged)
        throw Error(
          "Review and acknowledge the shared-definition changes before applying.",
        );
      download(
        backup("complete"),
        "additional-attributes-before-source-import.json",
      );
      await applyImport(plan.config, plan.actorChanges);
      this.draft = clone(config());
      this.character = state(this.actor);
      this.sourceCompletion = `Import complete for ${this.actor.name}. ${Object.values(this.sourceMapping).filter(Boolean).length} attributes reviewed and applied. Undo last change restores this module import, including shared character changes; it does not undo the original GGA character import.`;
      this.sourceFile = null;
      this.tab = "transfer";
      return this.render();
    }
    if (action === "create-attribute" || action === "create-secondary") {
      if (!game.user.isGM)
        throw Error("Only the GM can edit campaign definitions.");
      if (this.dirty)
        throw Error(
          "Apply or cancel your changes before creating a definition.",
        );
      this.returnTab = this.tab;
      this.returnPrompt = false;
      this.draft = clone(config());
      const n = definition();
      n.name =
        action === "create-secondary"
          ? "New secondary attribute"
          : "New attribute";
      n.abbr = `NEW${this.draft.definitions.length + 1}`;
      if (action === "create-secondary") n.formula = "IQ * 1 + 0";
      this.draft.definitions.push(n);
      this.selected = n.id;
      this.tab = "campaign";
      this.dirty = true;
      return this.render();
    }
    if (action.startsWith("tab-")) return this.switchTab(action.slice(4));
    if (action === "cancel") {
      this.draft = clone(config());
      this.character = this.actor ? state(this.actor) : freshState();
      this.dirty = false;
      this.returnPrompt = false;
      return this.render();
    }
    if (action === "undo") {
      if (this.dirty) throw Error("Apply or cancel your draft first.");
      await undo();
      this.draft = clone(config());
      this.character = this.actor ? state(this.actor) : freshState();
      return this.render();
    }
    if (action === "apply") {
      if (this.tab === "campaign") {
        validate(this.draft);
        const aliases = new Map(
          this.draft.definitions.map((d) => [d.abbr, d.id]),
        );
        for (const d of this.draft.definitions)
          if (d.formula)
            d.formula = d.formula.replace(/\b[A-Za-z_][A-Za-z0-9_]*\b/g, (t) =>
              nativeIds.includes(t) ? t : (aliases.get(t) ?? t),
            );
        await saveConfig(this.draft);
      } else {
        await saveState(this.actor, this.character);
        this.character = state(this.actor);
      }
      this.dirty = false;
      this.returnPrompt = false;
      return this.render();
    }
    if (action === "select") {
      this.selected = button.dataset.id;
      return this.render();
    }
    if (
      ["add", "example", "duplicate", "remove", "up", "down"].includes(action)
    ) {
      if (!game.user.isGM)
        throw Error("Only the GM can edit campaign definitions.");
      const index = this.draft.definitions.findIndex(
          (d) => d.id === this.selected,
        ),
        d = this.draft.definitions[index];
      if (action === "add") {
        const n = definition();
        n.name = "New attribute";
        n.abbr = `NEW${this.draft.definitions.length + 1}`;
        this.draft.definitions.push(n);
        this.selected = n.id;
      }
      if (action === "example") {
        const p = {
            ...definition(),
            name: "Presence",
            abbr: "PRS",
            cost: 10,
            costBelow: 10,
          },
          r = {
            ...definition(),
            name: "Resolve",
            abbr: "RES",
            formula: `${p.id} * 1 + 0`,
            cost: 5,
            costBelow: 5,
          };
        this.draft.definitions.push(p, r);
        this.selected = p.id;
      }
      if (action === "duplicate" && d) {
        const n = {
          ...clone(d),
          id: definition().id,
          name: d.name + " copy",
          abbr: d.abbr + "2",
          nativeTarget: "",
        };
        this.draft.definitions.push(n);
        this.selected = n.id;
      }
      if (action === "remove" && d) {
        const next = clone(this.draft);
        next.definitions.splice(index, 1);
        validate(next);
        this.draft = next;
        this.selected = this.draft.definitions[0]?.id ?? "";
      }
      if (["up", "down"].includes(action) && d) {
        const next = index + (action === "up" ? -1 : 1);
        if (next >= 0 && next < this.draft.definitions.length)
          [this.draft.definitions[index], this.draft.definitions[next]] = [
            this.draft.definitions[next],
            d,
          ];
      }
      this.dirty = true;
      return this.render();
    }
    if (action === "roll-attribute")
      return rollAttribute(this.actor, button.dataset.id, event);
    if (action === "roll-skill")
      return rollSkill(
        this.actor,
        skills(this.actor)[Number(button.dataset.index)].ref,
        null,
        event,
      );
    if (action === "float") {
      const target = button
        .closest("tr")
        .querySelector(`[name="float-${button.dataset.index}"]`).value;
      return rollSkill(
        this.actor,
        skills(this.actor)[Number(button.dataset.index)].ref,
        target,
        event,
      );
    }
    if (action === "drop-assignment") {
      this.character.assignments.splice(Number(button.dataset.index), 1);
      this.dirty = true;
      return this.render();
    }
    if (action === "bulk" || action === "default") {
      if (!canEdit(this.actor))
        throw Error("Character editing is not permitted.");
      const target = this.element.querySelector('[name="bulkTarget"]').value,
        picked = [...this.element.querySelectorAll("[data-pick]:checked")].map(
          (e) => Number(e.dataset.pick),
        );
      if (!picked.length) throw Error("Select at least one skill or spell.");
      if (action === "default") {
        if (!game.user.isGM || !target || nativeIds.includes(target))
          throw Error("Choose a custom attribute for the campaign default.");
        if (this.dirty) throw Error("Apply or cancel character changes first.");
        const cfg = clone(config());
        for (const i of picked) {
          const r = skills(this.actor)[i];
          cfg.defaults = cfg.defaults.filter(
            (d) => !(d.kind === r.kind && d.name === r.ref.name),
          );
          cfg.defaults.push({ kind: r.kind, name: r.ref.name, target });
        }
        await saveConfig(cfg);
      } else {
        for (const i of picked) this.assignment(i).target = target;
        this.dirty = true;
      }
      return this.render();
    }
    if (action === "export") {
      const scope = this.element.querySelector('[name="exportScope"]').value,
        include = this.element.querySelector('[name="includeCurrent"]').checked;
      download(
        backup(scope, this.actor, include),
        `additional-attributes-${scope}.json`,
      );
      return;
    }
    if (action === "import") {
      if (this.element.querySelector('[name="preBackup"]').checked)
        download(
          backup("complete"),
          "additional-attributes-before-import.json",
        );
      await importData(this.imported, this.importMode, this.mapping);
      this.imported = null;
      this.draft = clone(config());
      this.character = this.actor ? state(this.actor) : freshState();
      return this.render();
    }
  }
  async close(options_) {
    if (
      this.dirty &&
      !(await foundry.applications.api.DialogV2.confirm({
        window: { title: "Discard changes?" },
        content: "<p>Discard the unsaved attribute changes?</p>",
      }))
    )
      return;
    return super.close(options_);
  }
}
