import { clock, viewOf, report } from "./adapter.mjs";
import { effective, mods } from "./lifecycle.mjs";
import { signed } from "./engine.mjs";

const esc = (x) =>
  String(x ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
const norm = (x) =>
  String(x ?? "")
    .trim()
    .toLowerCase();
const kinds = { Reaction: "Reaction with: ", Resistance: "Resist: " };
export function entries(actor, kind, c = clock()) {
  if (!Object.hasOwn(kinds, kind) || report(actor)?.outOfRange) return [];
  const list = effective(viewOf(actor).effects || [], c, actor);
  return list.flatMap((e) =>
    mods(e)
      .filter((m) => m.stat === kind || m.stat.startsWith(kinds[kind]))
      .map((m) => ({
        name: e.name,
        scope: m.stat === kind ? "" : m.stat.slice(kinds[kind].length).trim(),
        change: m.change,
      })),
  );
}
export function bonus(actor, kind, scopes = [], c = clock()) {
  const keys = new Set(scopes.map(norm));
  const matching = entries(actor, kind, c).filter(
    (x) => !x.scope || keys.has(norm(x.scope)),
  );
  return { matching, total: matching.reduce((n, x) => n + x.change, 0) };
}
export function scores(actor) {
  const choices = [];
  for (const key of ["HT", "WILL", "IQ", "DX", "ST", "PER"]) {
    const v = Number(actor.system.attributes?.[key]?.value);
    if (Number.isFinite(v) && v > 0)
      choices.push({
        key,
        name: { WILL: "Will", PER: "Per" }[key] || key,
        value: v,
      });
  }
  const api = globalThis.game?.modules?.get?.("gga-additional-attributes")?.api;
  if (api?.getAttributes) {
    try {
      for (const [id, v] of Object.entries(api.getAttributes(actor) || {})) {
        if (
          v.enabled &&
          v.kind === "score" &&
          Number.isInteger(v.effective) &&
          v.effective > 0
        )
          choices.push({
            key: "custom/" + id,
            name: v.name,
            value: v.effective,
          });
      }
    } catch (error) {
      console.warn("Custom resistance scores unavailable", error);
    }
  }
  return choices;
}
// Recognise only deliberately labelled native checks. Never change the actor or modifier bucket.
export function contextual(data, kind, scopes) {
  const { actor, action } = data;
  if (
    !actor ||
    !action ||
    action.buffHandled ||
    action.costs ||
    action.next ||
    action.accumulate
  )
    return data;
  const reaction = kind === "Reaction";
  if (action.type !== (reaction ? "roll" : "attribute")) return data;
  if (reaction && !/^3d(?:6)?(?:[+-]\d+)?$/i.test(action.formula || ""))
    return data;
  if (!scopes) {
    const m = (
      reaction
        ? /^reaction(?:\s*:\s*(.+))?$/i
        : /^(?:resist|resistance)(?:\s*:\s*(.+))?$/i
    ).exec(String(action.desc || "").trim());
    if (!m) return data;
    scopes = m[1] ? [m[1]] : [];
  }
  const { total } = bonus(actor, kind, scopes);
  if (!total) return data;
  const next = { ...action, buffHandled: true };
  if (reaction) {
    const amount = Number(action.formula.match(/[+-]\d+$/)?.[0] || 0) + total;
    next.formula = next.displayformula = "3d6" + (amount ? signed(amount) : "");
  } else {
    if (
      action.melee ||
      (!["ST", "DX", "IQ", "HT", "WILL", "PER"].includes(
        String(action.attrkey || "").toUpperCase(),
      ) &&
        !action.buffScore)
    )
      return data;
    const base =
      Number(action.target) ||
      Number(
        actor.system.attributes?.[String(action.attrkey).toUpperCase()]?.value,
      );
    if (!base) return data;
    next.target = base + total;
    if (next.target <= 0)
      throw Error(
        "Effective resistance is zero or less. Review the modifiers.",
      );
  }
  next.desc = (action.desc || kind) + " (effects " + signed(total) + ")";
  return { ...data, action: next };
}
export function installChecks() {
  // GGA 0.18.28 checks the attribute function's AsyncFunction identity.
  // Adjust single checks before its chooser; leave the native handler untouched.
  for (const [path, kind] of [
    ["GURPS.modules.OtfModule.findBestActionInChain", "Resistance"],
    ["GURPS.actionFuncs.roll", "Reaction"],
  ]) {
    libWrapper.register(
      "gga-buff-effect-assistant",
      path,
      function (wrapped, data, ...rest) {
        let input;
        try {
          input = contextual(data, kind);
        } catch (error) {
          ui.notifications.warn(esc(error.message));
          return kind === "Resistance" ? null : false;
        }
        return wrapped(input, ...rest);
      },
      "MIXED",
    );
  }
}
function permitted(actor, kind) {
  if (!actor || !(game.user.isGM || actor.isOwner))
    throw Error("Choose an owned actor.");
  if (kind === "Reaction" && !game.user.isGM)
    throw Error("Reaction rolls are for the GM.");
  if (!Object.hasOwn(kinds, kind)) throw Error("Unknown check.");
}
export function sheetReactions(actor) {
  return Object.entries(actor.system.reactions || {}).flatMap(([key, row]) => {
    const raw = String(row?.modifier ?? "")
      .trim()
      .replace(/^[−–]/, "-");
    if (
      !/^[+-]?[0-9]+$/.test(raw) ||
      !Number.isSafeInteger(Number(raw)) ||
      !Number(raw)
    )
      return [];
    return [
      {
        key,
        name: String(row.situation || "Sheet reaction"),
        change: Number(raw),
      },
    ];
  });
}
export async function roll(
  actor,
  kind,
  { attribute = "HT", scopes = [], modifier = 0, sheet = [] } = {},
) {
  permitted(actor, kind);
  if (!Number.isInteger(modifier) || Math.abs(modifier) > 99)
    throw Error("Use a whole modifier from −99 to +99.");
  const match = bonus(actor, kind, scopes);
  const labels = [
    ...new Set(match.matching.map((m) => m.scope).filter(Boolean)),
  ];
  const desc =
    kind +
    (labels.length
      ? " · " +
        labels.map((x) => x.replace(/[^\p{L}\p{N} .'-]/gu, "")).join(", ")
      : "");
  let action;
  if (kind === "Reaction") {
    const rows = sheetReactions(actor);
    if (
      sheet.some(
        (x) =>
          !rows.some(
            (r) =>
              r.key === x.key && r.name === x.name && r.change === x.change,
          ),
      )
    )
      throw Error("Sheet reactions changed. Reopen the roll.");
    const added = rows
      .filter((r) => sheet.some((x) => x.key === r.key))
      .reduce((n, r) => n + r.change, 0);
    const n = modifier + added;
    const formula = "3d6" + (n ? signed(n) : "");
    action = {
      type: "roll",
      formula,
      displayformula: formula,
      desc: desc + (added ? " (sheet " + signed(added) + ")" : ""),
    };
  } else {
    const score = scores(actor).find((x) => x.key === attribute);
    if (!score) throw Error("That score is no longer available.");
    action = {
      type: "attribute",
      name: esc(score.name) + " resistance",
      attrkey: score.key,
      target: score.value + modifier,
      buffScore: true,
      desc,
      overridetxt: esc(score.name) + " resistance",
    };
    if (action.target <= 0) throw Error("Review the resistance target.");
  }
  const input = contextual({ actor, action }, kind, scopes);
  return GURPS.performAction({ ...input.action, buffHandled: true }, actor, {
    shiftKey: false,
    ctrlKey: false,
    altKey: false,
    metaKey: false,
  });
}
export async function promptCheck(actor, kind) {
  permitted(actor, kind);
  const list = entries(actor, kind);
  const choices = kind === "Resistance" ? scores(actor) : [];
  const native = kind === "Reaction" ? sheetReactions(actor) : [];
  const optional = native
    .map(
      (r, i) =>
        '<label class="be-line"><input type="checkbox" name="sheet" value="' +
        i +
        '">' +
        esc(r.name) +
        " " +
        signed(r.change) +
        "</label>",
    )
    .join("");
  const contexts = [
    ...new Map(
      list.filter((x) => x.scope).map((x) => [norm(x.scope), x.scope]),
    ).values(),
  ];
  const fields = contexts
    .map(
      (name, i) =>
        '<label class="be-line"><input type="checkbox" name="scope" value="' +
        i +
        '">' +
        esc(name) +
        "</label>",
    )
    .join("");
  const content =
    '<div class="be-panel"><b>' +
    esc(actor.name) +
    "</b>" +
    (choices.length
      ? '<select name="score" aria-label="Resistance score">' +
        choices
          .map(
            (x, i) =>
              '<option value="' +
              i +
              '">' +
              esc(x.name) +
              " (" +
              x.value +
              ")</option>",
          )
          .join("") +
        "</select>"
      : "") +
    (fields
      ? "<small>Tick all applicable circumstances.</small>" + fields
      : "") +
    (optional
      ? "<details><summary>Sheet reactions (" +
        native.length +
        ")</summary><small>Leave unticked if already in the modifier bucket.</small>" +
        optional +
        "</details>"
      : "") +
    '<label class="be-line">Other modifier<input type="number" min="-99" max="99" name="other" value="0"></label><div class="be-check-preview"></div><small>Before GGA bucket modifiers. Include each bonus once.</small></div>';
  function values(form) {
    const f = new FormData(form);
    return {
      attribute: choices[+f.get("score")]?.key,
      scopes: f.getAll("scope").map((i) => contexts[+i]),
      modifier: +f.get("other"),
      sheet: f.getAll("sheet").map((i) => native[+i]),
    };
  }
  const result = await foundry.applications.api.DialogV2.wait({
    window: { title: kind + " roll" },
    position: { width: 410 },
    content,
    rejectClose: false,
    render: (_, dialog) => {
      const root = dialog.element.querySelector(".be-panel");
      function preview() {
        const v = values(
          root.closest("form") ||
            dialog.form ||
            dialog.element.querySelector("form"),
        );
        const { matching, total } = bonus(actor, kind, v.scopes);
        const n =
          total + v.modifier + v.sheet.reduce((n, r) => n + r.change, 0);
        const target =
          kind === "Reaction"
            ? "3d6" + (n ? signed(n) : "")
            : "Target " +
              ((choices.find((x) => x.key === v.attribute)?.value || 0) + n);
        root.querySelector(".be-check-preview").innerHTML =
          [...matching, ...v.sheet]
            .map(
              (m) =>
                "<small>" + esc(m.name) + " " + signed(m.change) + "</small>",
            )
            .join("") +
          "<strong>" +
          target +
          "</strong>";
      }
      root.addEventListener("input", preview);
      root.addEventListener("change", preview);
      preview();
    },
    buttons: [
      { action: "cancel", label: "Cancel", callback: () => null },
      {
        action: "roll",
        label: "Roll",
        default: true,
        callback: (_, b, d) =>
          values(b.form || d.form || d.element.querySelector("form")),
      },
    ],
  });
  if (result) return roll(actor, kind, result);
}
