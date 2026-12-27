import { clock, report, viewOf } from "./adapter.mjs";
import { effective, summary } from "./lifecycle.mjs";
const RC = "gga-roll-clarity";
const snapshots = new WeakMap();
function speaker(message) {
  if (
    !game.modules.get(RC)?.active ||
    message.visible !== true ||
    message.isContentVisible !== true ||
    message.flags?.[RC]?.receipt ||
    !message.rolls?.length
  )
    return;
  const user = game.user;
  const ids = Array.from(message.whisper || [], (u) =>
    typeof u === "string" ? u : u.id,
  );
  if (message.blind && (!user.isGM || !ids.includes(user.id))) return;
  if (
    ids.length &&
    !ids.includes(user.id) &&
    (message.author?.id ?? message.author) !== user.id
  )
    return;
  const { scene, token, actor } = message.speaker || {};
  if (!actor) return;
  const a = token
    ? game.scenes.get(scene)?.tokens.get(token)?.actor
    : game.actors.get(actor);
  if (!a?.uuid || a.id !== actor || (!user.isGM && !a.isOwner)) return;
  return a;
}
// Keep effect names off the network and never reconstruct an old roll from current data.
export function capture(message) {
  if (snapshots.has(message)) return;
  const a = speaker(message);
  if (!a) return;
  const state = report(a);
  if (state?.outOfRange) return;
  const effects = effective(viewOf(a).effects || [], clock(), a);
  if (!effects.length) return;
  const changes = [];
  if (state && JSON.stringify(state.effects) === JSON.stringify(effects)) {
    for (const [obj, k, before, after] of state.undo) {
      if (obj[k] !== after || before === after) continue;
      const name =
        k === "max" && obj === a.system.HP
          ? "Maximum HP"
          : k === "max" && obj === a.system.FP
            ? "Maximum FP"
            : k === "value"
              ? Object.entries(a.system.attributes || {}).find(
                  ([, v]) => v === obj,
                )?.[0]
              : obj === a.system && ["thrust", "swing"].includes(k)
                ? k
                : null;
      if (name) changes.push(name + " " + before + " → " + after);
    }
  }
  snapshots.set(message, {
    uuid: a.uuid,
    lines: effects.map((e) => e.name + " · " + summary(e)),
    changes,
  });
}
export function display(message, html) {
  html.querySelectorAll(".be-roll-context").forEach((el) => el.remove());
  const snap = snapshots.get(message);
  if (!snap || speaker(message)?.uuid !== snap.uuid) return;
  const body = html.querySelector(".message-content");
  if (!body) return;
  const doc = html.ownerDocument,
    box = doc.createElement("details");
  box.className = "be-roll-context";
  function add(tag, line) {
    const el = doc.createElement(tag);
    el.textContent = line;
    box.append(el);
  }
  add("summary", "Effects at roll time (" + snap.lines.length + ")");
  for (const line of snap.lines) add("div", line);
  if (snap.changes.length) add("div", snap.changes.join(", "));
  add("small", "Active on the speaker. Only relevant modifiers apply.");
  body.append(box);
}
export function installClarity() {
  if (!game.modules.get(RC)?.active) return;
  Hooks.on("createChatMessage", capture);
  Hooks.on("renderChatMessageHTML", display);
}
