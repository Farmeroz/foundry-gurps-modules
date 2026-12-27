import {
  ID,
  clone,
  validate,
  validateState,
  freshState,
  envelope,
  mergeConfig,
  match,
} from "./core.mjs";
import { config, state, skills, view, reprepare } from "./adapter.mjs";
export const canEdit = (actor) =>
  !!actor?.isOwner &&
  (game.user.isGM || game.settings.get(ID, "playerEditing"));
const undoEntries = [];
export const hasUndo = () => undoEntries.length > 0;
function remember(entry) {
  undoEntries.push(entry);
  if (undoEntries.length > 10) undoEntries.shift();
}
export async function saveConfig(next, { rememberUndo = true } = {}) {
  if (!game.user.isGM)
    throw Error("Only the GM can change campaign definitions.");
  validate(next);
  // Prevent invalidating live character records accidentally.
  for (const actor of game.actors) validateState(state(actor), next);
  const before = clone(config());
  await game.settings.set(ID, "configuration", clone(next));
  if (rememberUndo) remember({ type: "campaign", before });
}
export async function saveState(actor, next, { rememberUndo = true } = {}) {
  if (!canEdit(actor))
    throw Error(
      "Character editing is disabled or this character is not yours.",
    );
  validateState(next, config());
  const before = state(actor);
  // Keep pools continuous when the definition/value changes.
  const now = view(actor, config(), next);
  for (const [id, v] of Object.entries(now))
    if (v.kind === "pool") {
      const row = (next.values[id] ??= {});
      if (row.current == null) row.current = v.current;
      else if (row.current === state(actor).values[id]?.current)
        row.current = v.current;
      row.poolMax = v.permanentMax ?? v.effective;
      if (
        row.current > row.poolMax &&
        (v.temporaryMax > 0 || row.temporaryOverflow)
      )
        row.temporaryOverflow = true;
      else delete row.temporaryOverflow;
    }
  await actor.setFlag(ID, "state", JSON.stringify(next));
  reprepare(actor);
  if (rememberUndo) remember({ type: "character", actor, before });
  Hooks.callAll(`${ID}.changed`, actor);
}
export async function undo() {
  const last = undoEntries.at(-1);
  if (!last) return;
  if (last.type === "import") {
    if (!game.user.isGM) throw Error("Only the GM can undo an import.");
    if (
      JSON.stringify(config()) !== JSON.stringify(last.after) ||
      last.characters.some(
        (c) => JSON.stringify(state(c.actor)) !== JSON.stringify(c.after),
      )
    )
      throw Error(
        "Changes were made after this import. Export a backup and review them before restoring an older backup.",
      );
    await applyImport(
      last.before,
      last.characters.map((c) => ({ actor: c.actor, state: c.before })),
      { rememberUndo: false },
    );
  } else if (last.type === "campaign")
    await saveConfig(last.before, { rememberUndo: false });
  else await saveState(last.actor, last.before, { rememberUndo: false });
  undoEntries.pop();
}
export function download(data, name) {
  const blob = new Blob([JSON.stringify(data, null, 2)], {
      type: "application/json",
    }),
    url = URL.createObjectURL(blob),
    a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.target = "_self";
  a.hidden = true;
  // Keep delegated external-link handlers from opening a blob in another browser.
  // Preserve the browser's default download action: do not preventDefault here.
  a.addEventListener("click", (event) => event.stopPropagation());
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
export function backup(
  scope = "campaign",
  actor = null,
  includeCurrent = true,
) {
  if (scope !== "character" && !game.user.isGM)
    throw Error("Campaign and complete exports require the GM.");
  const actors =
    scope === "complete" ? allActors() : scope === "character" ? [actor] : [];
  const characters = actors.map((a) => {
    if (!a?.isOwner) throw Error("You do not own this character.");
    const s = state(a);
    if (!includeCurrent)
      for (const v of Object.values(s.values)) {
        delete v.current;
        delete v.poolMax;
        delete v.temporaryOverflow;
      }
    return { name: a.name, sourceUuid: a.uuid, state: s };
  });
  return envelope(config(), characters, scope);
}
export function importPreview(data, mode, mapping) {
  const next = mergeConfig(config(), data.config, mode),
    changes = [];
  for (const d of data.config.definitions) {
    const old = config().definitions.find((x) => x.id === d.id);
    changes.push(`${old ? "Update" : "Add"} ${d.name} (${d.abbr})`);
  }
  if (mode === "replace")
    for (const d of config().definitions)
      if (!next.definitions.some((n) => n.id === d.id))
        changes.push(`Remove ${d.name}`);
  const used = new Set();
  data.characters.forEach((c, i) => {
    const a = game.actors.get(mapping[i]);
    if (!a) {
      changes.push(`Skip character: ${c.name}`);
      return;
    }
    if (used.has(a.id))
      throw Error("Each destination character may be selected only once.");
    used.add(a.id);
    validateState(c.state, next);
    for (const assignment of c.state.assignments) {
      const m = match(skills(a), assignment.ref);
      if (!m.record)
        changes.push(
          `${a.name} / ${assignment.ref.name}: ${m.reason}; retained for manual rebinding.`,
        );
    }
    changes.push(`Replace module data: ${c.name} → ${a.name}`);
  });
  return { config: next, changes };
}
export async function importData(data, mode, mapping) {
  if (!game.user.isGM) throw Error("Only the GM can import configurations.");
  const preview = importPreview(data, mode, mapping);
  // Validate the final state of every actor before the first write.
  for (const a of game.actors) {
    const index = data.characters.findIndex((_, i) => mapping[i] === a.id);
    validateState(
      index < 0 ? state(a) : data.characters[index].state,
      preview.config,
    );
  }
  await applyImport(
    preview.config,
    data.characters.flatMap((c, i) => {
      const actor = game.actors.get(mapping[i]);
      return actor ? [{ actor, state: c.state }] : [];
    }),
  );
  return preview;
}

export function allActors() {
  const actors = new Map([...game.actors].map((a) => [a.uuid, a]));
  for (const scene of game.scenes ?? [])
    for (const token of scene.tokens ?? [])
      if (!token.actorLink && token.actor)
        actors.set(token.actor.uuid, token.actor);
  return [...actors.values()];
}

export async function applyImport(
  nextConfig,
  changes,
  { rememberUndo = true } = {},
) {
  if (!game.user.isGM) throw Error("Only the GM can import configurations.");
  validate(nextConfig);
  const unique = new Set(changes.map((c) => c.actor.uuid));
  if (unique.size !== changes.length)
    throw Error("Duplicate destination character.");
  for (const actor of allActors())
    validateState(
      changes.find((c) => c.actor.uuid === actor.uuid)?.state ?? state(actor),
      nextConfig,
    );
  for (const c of changes) {
    if (!canEdit(c.actor)) throw Error(`Cannot edit ${c.actor.name}.`);
    validateState(c.state, nextConfig);
  }
  const before = clone(config()),
    characters = changes.map((c) => ({
      actor: c.actor,
      before: state(c.actor),
      after: clone(c.state),
    }));
  const written = [];
  try {
    await game.settings.set(ID, "configuration", clone(nextConfig));
    for (const c of characters) {
      written.push(c);
      await c.actor.setFlag(ID, "state", JSON.stringify(c.after));
    }
  } catch (error) {
    const failures = [];
    try {
      await game.settings.set(ID, "configuration", before);
    } catch (e) {
      failures.push(e.message);
    }
    for (const c of written)
      try {
        await c.actor.setFlag(ID, "state", JSON.stringify(c.before));
      } catch (e) {
        failures.push(`${c.actor.name}: ${e.message}`);
      }
    for (const a of allActors()) reprepare(a);
    throw Error(
      `${error.message}${failures.length ? ` Recovery incomplete: ${failures.join("; ")}. Restore your backup.` : " Changes rolled back."}`,
    );
  }
  for (const a of allActors()) reprepare(a);
  if (rememberUndo)
    remember({ type: "import", before, after: clone(nextConfig), characters });
  Hooks.callAll(
    `${ID}.imported`,
    characters.map((c) => c.actor),
  );
}

const poolQueues = new WeakMap();
export function adjustPool(actor, id, delta) {
  const previous = poolQueues.get(actor) ?? Promise.resolve();
  const operation = previous
    .catch(() => {})
    .then(async () => {
      if (!Number.isFinite(delta))
        throw Error("Resource change must be a finite number.");
      if (!canEdit(actor)) throw Error("You cannot edit this character.");
      const value = view(actor)[id];
      if (!value?.enabled || value.kind !== "pool")
        throw Error("Choose an active resource pool.");
      const next = state(actor),
        row = (next.values[id] ??= {});
      row.current =
        delta <= 0
          ? value.current + delta
          : Math.max(
              value.current,
              Math.min(value.effective, value.current + delta),
            );
      row.poolMax = value.permanentMax ?? value.effective;
      await saveState(actor, next);
      return clone(view(actor)[id]);
    });
  poolQueues.set(actor, operation);
  return operation;
}
