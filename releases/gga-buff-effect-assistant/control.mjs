import { clock } from "./adapter.mjs";
import { summary, timing } from "./lifecycle.mjs";
import { effectRows } from "./manager.mjs";

const moduleId = "gga-gm-control-sheet";
let activeSheet;
export async function recipients(sheet, id, catalogue) {
  if (!game.user.isGM) throw Error("GM only.");
  const rows = await sheet.targetRows(id);
  const keys = [...new Set(rows.map((r) => r.actor?.uuid))];
  const known = new Set(catalogue().map((r) => r.key));
  if (!keys.length || keys.some((key) => !key || !known.has(key)))
    throw Error(
      "A roster target is unavailable. Refresh the sheet and try again.",
    );
  return keys;
}

export function decorate(sheet, root, { catalogue, open, manage }) {
  if (
    !game.user.isGM ||
    !game.modules.get(moduleId)?.active ||
    typeof sheet.targetRows !== "function" ||
    !Array.isArray(sheet.rows) ||
    !root?.querySelector
  )
    return;
  const header = root.querySelector("#gcs-group-actions .gcs-action-title");
  if (!header) return;
  const doc = root.ownerDocument;
  const byId = new Map(sheet.rows.map((row) => [row.entry.id, row]));
  function button(parent, kind, label, id, run) {
    const b = doc.createElement("button");
    b.type = "button";
    b.className = "be-roster-" + kind;
    b.title = label;
    b.setAttribute("aria-label", label);
    b.onclick = async (event) => {
      event.preventDefault();
      event.stopPropagation();
      if (sheet.busy || b.disabled) return;
      b.disabled = true;
      try {
        const keys = await recipients(sheet, id, catalogue);
        await run(keys);
      } catch (error) {
        ui.notifications.warn(
          String(error.message)
            .replaceAll("&", "&amp;")
            .replaceAll("<", "&lt;"),
        );
      } finally {
        b.disabled = false;
      }
    };
    parent.append(b);
    return b;
  }
  root
    .querySelectorAll(".be-roster-group,.be-roster-tools")
    .forEach((el) => el.remove());
  const group = button(
    header,
    "group",
    "Apply a buff to the current group",
    null,
    open,
  );
  group.innerHTML =
    '<i class="fa-solid fa-wand-sparkles" aria-hidden="true"></i> Apply buff';
  const painted = [];
  for (const name of root.querySelectorAll(".gcs-character-name[data-id]")) {
    const id = name.dataset.id,
      row = byId.get(id);
    if (!row?.actor) continue;
    const holder = doc.createElement("div");
    holder.className = "be-roster-tools";
    name.closest(".gcs-identity").append(holder);
    const label = row.entry.name || row.actor.name;
    const wand = button(holder, "wand", "Apply a buff to " + label, id, open);
    wand.innerHTML =
      '<i class="fa-solid fa-wand-sparkles" aria-hidden="true"></i>';
    const count = button(
      holder,
      "count",
      "Manage effects for " + label,
      id,
      (keys) => manage(keys[0], label),
    );
    painted.push({ row, label, count });
  }
  activeSheet = { sheet, painted };
  paintRoster(false);
}
export function paintRoster(refresh = true) {
  if (!activeSheet) return;
  const { sheet, painted } = activeSheet,
    c = clock();
  let changed = false;
  for (const item of painted) {
    const { row, label, count } = item;
    const effects = effectRows([{ actor: row.actor, label }], c, true);
    const live = effects.filter((r) => r.status === "Active").length;
    const key = JSON.stringify(
      effects.map(({ e, status }) => [e.id, status, summary(e)]),
    );
    if (key !== item.last) {
      changed = true;
      item.last = key;
      count.hidden = !effects.length;
      count.textContent =
        live === effects.length ? String(live) : live + "/" + effects.length;
      count.setAttribute(
        "aria-label",
        "Manage effects for " +
          label +
          ", " +
          live +
          " of " +
          effects.length +
          " active",
      );
    }
    count.title = effects
      .map(({ e, status }) =>
        [e.name, summary(e), status, timing(e, c), e.source]
          .filter(Boolean)
          .join(" / "),
      )
      .join("\n");
  }
  if (refresh && changed) sheet.refresh?.();
}
export function installRoster(actions) {
  Hooks.on("renderGMControlSheet", (sheet, root) =>
    decorate(sheet, root, actions),
  );
  Hooks.on("closeGMControlSheet", (sheet) => {
    if (activeSheet?.sheet === sheet) activeSheet = null;
  });
}
