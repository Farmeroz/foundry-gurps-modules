import { ID, clock, stateOf, viewOf, refresh, report } from "./adapter.mjs";
import { effective, manage } from "./lifecycle.mjs";

const normal = (s) =>
  String(s ?? "")
    .trim()
    .replace(/\s+/g, " ")
    .toLowerCase();
export function rollEvent(message, doc = globalThis.document) {
  const roll = message.rolls?.[0];
  if (!roll || message.flags?.["gga-roll-clarity"]?.receipt) return;
  const transfer = message.flags?.gurps?.transfer;
  if (transfer?.type === "damageItem") {
    const rows = transfer.payload;
    if (
      Array.isArray(rows) &&
      rows.length &&
      rows.every(
        (r) =>
          r?.attacker === message.speaker.actor && Number.isFinite(r.damage),
      )
    )
      return { kind: "damage" };
    return;
  }
  if (!doc || !message.content?.includes("roll-message")) return;
  // Read only GGA's original target and check name from an inert template.
  const template = doc.createElement("template");
  template.innerHTML = message.content;
  const cards = template.content.querySelectorAll(
    ".roll-message.gga-chat-message",
  );
  if (cards.length !== 1) return;
  const heading = cards[0].querySelector(":scope > .prefix > .roll-result");
  const suffix = heading?.nextSibling;
  if (
    suffix?.nodeType !== 3 ||
    !/^\s*\([1-9]\d*\)\s*$/.test(suffix.textContent)
  )
    return;
  const flavor =
    roll.dice?.[0]?.options?.flavor ||
    /^3d6\[([^\]]+)\]/i.exec(roll.formula || "")?.[1];
  return {
    kind: "check",
    names: [flavor, heading.textContent].map(normal).filter(Boolean),
  };
}
export function qualifies(e, event) {
  if (e.until !== "uses" || !event) return false;
  if (event.kind === "damage") return e.useMode === "damage";
  return (
    event.kind === "check" &&
    (e.useMode === "check" ||
      (e.useMode === "named" && event.names.includes(normal(e.useName))))
  );
}

const pending = new WeakMap();
export function withActor(actor, work) {
  const before = pending.get(actor) ?? Promise.resolve();
  const job = before.catch(() => {}).then(work);
  pending.set(actor, job);
  return job.finally(() => {
    if (pending.get(actor) === job) pending.delete(actor);
  });
}
function leader() {
  const g = game;
  return (
    g.user.isGM &&
    (
      g.users.activeGM ??
      Array.from(g.users)
        .filter((u) => u.active && u.isGM)
        .sort((a, b) => a.id.localeCompare(b.id))[0]
    )?.id === g.user.id
  );
}
const seen = new Set();
export async function countRoll(message, userId, doc) {
  if (
    !leader() ||
    !message.id ||
    seen.has(message.id) ||
    !message.rolls?.length
  )
    return;
  const { actor: id, scene, token } = message.speaker || {};
  if (!id) return;
  const actor = token
    ? game.scenes.get(scene)?.tokens.get(token)?.actor
    : game.actors.get(id);
  const user = game.users.get(userId);
  if (
    !actor ||
    actor.id !== id ||
    !user ||
    (!user.isGM && !actor.testUserPermission(user, "OWNER")) ||
    report(actor)?.outOfRange
  )
    return;
  const c = clock();
  const effects = viewOf(actor).effects || [];
  if (!effects.some((e) => e.until === "uses" && e.useMode !== "manual"))
    return;
  const event = rollEvent(message, doc);
  if (!event) return;
  const ids = new Set(
    effective(effects, c, actor)
      .filter((e) => !e.cast && qualifies(e, event))
      .map((e) => e.id),
  );
  if (!ids.size) return;
  seen.add(message.id);
  if (seen.size > 2048) seen.delete(seen.values().next().value);
  // Snapshot eligible IDs at card creation. Re-read balances after earlier writes.
  return withActor(actor, async () => {
    if (!leader()) return;
    const old = stateOf(actor);
    let changed = false;
    const next = (old.effects || []).flatMap((e) => {
      if (
        !ids.has(e.id) ||
        e.paused ||
        e.until !== "uses" ||
        e.lastUse === message.id
      )
        return [e];
      const left = manage(e, "spend", c);
      changed = true;
      return left ? [{ ...left, lastUse: message.id }] : [];
    });
    if (changed) {
      await actor.setFlag(ID, "state", { ...old, effects: next });
      refresh(actor);
    }
  });
}
export function installUses() {
  Hooks.on("createChatMessage", (message, options, userId) => {
    countRoll(message, userId).catch((error) => {
      console.error(ID, error);
      ui.notifications.warn(
        "Could not confirm an effect use. Check the effects manager.",
      );
    });
  });
}
