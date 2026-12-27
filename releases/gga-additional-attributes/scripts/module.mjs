import { ID, freshConfig, clone, match } from "./core.mjs";
import {
  config,
  state,
  view,
  skills,
  results,
  install,
  reprepare,
  rollAttribute,
  rollSkill,
} from "./adapter.mjs";
import { AttributesApp, esc } from "./ui.mjs";
import { backup, saveState, adjustPool, canEdit } from "./store.mjs";
import { registerLaunchers } from "./launchers.mjs";
import { sourceChoices } from "./source-import.mjs";
import {
  registerImportDetection,
  reviewCompletedImport,
} from "./import-detection.mjs";
let app;
const pendingSources = new Map();
function queueReview(actor, source) {
  pendingSources.set(actor.uuid, source);
  if (app?.dirty || app?.sourceFile) {
    ui.notifications.info(
      `Additional attributes found for ${actor.name}. Finish your current review, then open Attributes on that character.`,
    );
    return;
  }
  open({ actor, tab: "transfer" });
}
function attachPending(application, actor) {
  const source = pendingSources.get(actor?.uuid);
  if (!source) return;
  application.tab = "transfer";
  application.sourceFile = source;
  application.sourceMapping = sourceChoices(source, config(), state(actor));
  application.sourceModes = {};
  application.sourceDecisions = {};
  application.sourceSharedAcknowledged = false;
  pendingSources.delete(actor.uuid);
}
function show(application) {
  Promise.resolve(application.render({ force: true })).catch((error) => {
    console.error(`${ID}: panel failed to open`, error);
    ui.notifications.error(
      `Additional Attributes could not open: ${error.message}`,
    );
  });
  return application;
}
export function open({ actor = null, tab = null } = {}) {
  actor ??=
    globalThis.canvas?.tokens?.controlled?.[0]?.actor ??
    game.user.character ??
    globalThis.GURPS?.LastActor;
  if (actor && !actor.isOwner) actor = null;
  if (app?.rendered) {
    if (app.dirty) {
      app.bringToFront();
      ui.notifications.info("Apply or cancel your open draft first.");
      return app;
    }
    app.actor = actor;
    app.character = actor
      ? state(actor)
      : { values: {}, assignments: [], links: [] };
    if (tab) app.tab = tab;
    attachPending(app, actor);
    show(app);
    app.bringToFront();
    return app;
  }
  app = new AttributesApp({
    actor,
    tab:
      tab ?? (actor ? "character" : game.user.isGM ? "campaign" : "character"),
  });
  attachPending(app, actor);
  show(app);
  return app;
}
class SettingsMenu extends foundry.applications.api.ApplicationV2 {
  render() {
    return open({ tab: "campaign" });
  }
}
function refresh() {
  if (!game.ready) return;
  const all = new Set([
    ...game.actors,
    ...(canvas?.tokens?.placeables ?? []).map((t) => t.actor).filter(Boolean),
  ]);
  for (const actor of all) reprepare(actor);
  if (app?.rendered && !app.dirty) {
    app.draft = clone(config());
    if (app.actor) app.character = state(app.actor);
    app.render({ force: true });
  }
  Hooks.callAll(`${ID}.configurationChanged`, clone(config()));
}
Hooks.once("init", () => {
  game.settings.register(ID, "configuration", {
    scope: "world",
    config: false,
    type: Object,
    default: freshConfig(),
    onChange: refresh,
  });
  game.settings.register(ID, "playerEditing", {
    name: "Allow owners to edit additional attributes",
    hint: "Owners may change their character values and assignments. Campaign definitions remain GM-only.",
    scope: "world",
    config: true,
    type: Boolean,
    default: true,
  });
  game.settings.register(ID, "autoReviewGCS", {
    name: "Review additional attributes after GCS import",
    hint: "Opens a review after a successful supported GGA GCS import. No attribute changes are applied automatically.",
    scope: "client",
    config: true,
    type: Boolean,
    default: true,
  });
  game.settings.register(ID, "sheetSummary", {
    name: "Show additional attributes on character sheets",
    hint: "Adds a compact clickable summary to supported sheet roots.",
    scope: "client",
    config: true,
    type: Boolean,
    default: true,
  });
  game.settings.registerMenu(ID, "designer", {
    name: "Additional Attributes",
    label: "Open campaign designer",
    hint: "Create custom traits, derive secondary characteristics, and manage portable backups.",
    icon: "fas fa-diagram-project",
    type: SettingsMenu,
    restricted: true,
  });
  game.keybindings.register(ID, "open", {
    name: "Open Additional Attributes",
    editable: [],
    onDown: () => {
      open();
      return true;
    },
  });
});
Hooks.once("ready", async () => {
  if (game.system.id !== "gurps") return;
  game.modules.get(ID).api = {
    version: 2,
    temporaryModifiers: true,
    temporaryPools: true,
    adjustPool,
    reviewSource: (actor, text) =>
      reviewCompletedImport(actor, text, queueReview),
    getPools: (actor) =>
      clone(
        Object.values(view(actor)).filter(
          (v) => v.enabled && v.kind === "pool",
        ),
      ),
    open,
    getAttributes: (actor) => clone(view(actor)),
    getConfiguration: () => clone(config()),
    getCharacterState: state,
    saveCharacterState: saveState,
    resolveSkill: (actor, ref) => {
      const r = match(skills(actor), ref);
      return r.record
        ? {
            level: r.record.entry.level,
            relativelevel: r.record.entry.relativelevel,
            ref: r.record.ref,
          }
        : r;
    },
    listSkills: (actor) =>
      skills(actor).map((r) => ({
        ref: r.ref,
        level: r.entry.level,
        relativelevel: r.entry.relativelevel,
      })),
    rollAttribute,
    rollSkill,
    exportConfiguration: () => backup("campaign"),
  };
  try {
    install();
  } catch (e) {
    console.error(ID, e);
    ui.notifications.error(
      `Additional Attributes: ${e.message} The designer remains available.`,
    );
    return;
  }
  refresh();
  try {
    const { ActorImporter } =
      await import("/systems/gurps/module/actor/actor-importer.js");
    registerImportDetection(ActorImporter, queueReview);
  } catch (error) {
    console.warn(
      `${ID}: automatic GCS review unavailable; use manual source review.`,
      error,
    );
  }
});
registerLaunchers(open);
Hooks.on("getSceneControlButtons", (controls) => {
  if (controls.tokens?.tools)
    controls.tokens.tools[ID] = {
      name: ID,
      title: "Additional Attributes",
      icon: "fas fa-diagram-project",
      button: true,
      onClick: () => open(),
      onChange: () => open(),
      visible: true,
    };
});
function sheet(sheet, html) {
  // This panel has an actor too, but is not a character sheet.
  if (sheet instanceof AttributesApp) return;
  const actor = sheet.actor ?? sheet.document;
  if (!actor?.isOwner || !actor.system) return;
  const root = html instanceof HTMLElement ? html : html?.[0];
  if (!root || root.querySelector("[data-aa-sheet]")) return;
  // Modern Sheet themes its inner content independently of the window chrome.
  const modernContent = root
    .querySelector(".ms-header")
    ?.closest(".modern-sheet");
  const host = modernContent ?? root.querySelector(".window-content") ?? root;
  const container = document.createElement("div");
  container.dataset.aaSheet = "true";
  container.className = "aa-sheet-summary";
  container.setAttribute("role", "group");
  container.setAttribute("aria-label", "Additional attributes");
  const button = document.createElement("button");
  button.type = "button";
  button.className = "aa-sheet-open";
  button.textContent = "Attributes";
  button.title = "Open Additional Attributes";
  button.setAttribute("aria-label", "Open Additional Attributes");
  button.addEventListener("click", () => open({ actor, tab: "character" }));
  container.append(button);
  if (game.settings.get(ID, "sheetSummary"))
    for (const v of Object.values(
      results.get(actor)?.values ? view(actor) : {},
    ))
      if (v.enabled) {
        const b = document.createElement("button");
        b.type = "button";
        b.textContent =
          v.kind === "pool"
            ? `${v.abbr} ${v.current}/${v.effective}`
            : `${v.abbr} ${v.effective}`;
        b.title = v.name;
        b.addEventListener("click", (event) =>
          v.kind === "score"
            ? rollAttribute(actor, v.id, event)
            : open({ actor, tab: "character" }),
        );
        if (v.kind === "pool") {
          const group = document.createElement("span");
          group.className = "aa-sheet-pool";
          group.setAttribute("role", "group");
          group.setAttribute("aria-label", v.name);
          group.append(b);
          for (const [delta, label] of [
            [-1, "Spend 1"],
            [1, "Recover 1"],
          ]) {
            const control = document.createElement("button");
            control.type = "button";
            control.textContent = delta < 0 ? "−" : "+";
            control.title = `${label} ${v.name}`;
            control.setAttribute("aria-label", control.title);
            control.disabled = !canEdit(actor);
            control.addEventListener("click", async (event) => {
              event.preventDefault();
              event.stopPropagation();
              control.disabled = true;
              try {
                const value = await adjustPool(actor, v.id, delta);
                b.textContent = `${value.abbr} ${value.current}/${value.effective}`;
              } catch (error) {
                ui.notifications.error(error.message);
              } finally {
                control.disabled = !canEdit(actor);
              }
            });
            group.append(control);
          }
          container.append(group);
        } else container.append(b);
      }
  host.prepend(container);
}
Hooks.on("renderActorSheet", sheet);
Hooks.on("renderActorSheetV2", sheet);
Hooks.on("renderApplicationV2", (application, html) => {
  const actor = application.document ?? application.actor;
  if (actor?.documentName === "Actor") sheet(application, html);
});
Hooks.on("updateActor", (actor) => {
  if (app?.rendered && app.actor?.uuid === actor.uuid && !app.dirty) {
    app.character = state(actor);
    app.render({ force: true });
  }
  Hooks.callAll(`${ID}.changed`, actor);
});
Hooks.on("updateActorDelta", (delta) => {
  const actor = delta.parent?.actor;
  if (actor && app?.rendered && app.actor?.uuid === actor.uuid && !app.dirty) {
    app.actor = actor;
    app.character = state(actor);
    app.render({ force: true });
  }
});
