import { ID, requirePaths, usesBonuses, withBonuses } from "./rules.mjs";

export function sceneEncounter(scene, viewed, combats) {
  const same = (combat) => combat?.scene?.id === scene.id;
  if (same(viewed)) return viewed;
  return combats.find((combat) => combat.active && same(combat));
}

export async function quickStart({
  scene,
  combat,
  tokens,
  expression,
  create,
}) {
  const selected = tokens.filter(
    (t) => t.actor && t.document.parent?.id === scene?.id,
  );
  if (!scene || !selected.length)
    throw Error("Select at least one token with an actor on this scene.");
  const find = (token) =>
    combat?.combatants.find(
      (c) => c.tokenId === token.id && (!c.sceneId || c.sceneId === scene.id),
    );
  const pending = [];
  const additions = [];
  // Validate and roll the whole selection before changing the encounter.
  for (const token of selected) {
    const existing = find(token);
    if (!existing)
      additions.push({
        tokenId: token.id,
        actorId: token.actor.id,
        sceneId: scene.id,
        hidden: token.document.hidden,
      });
    if (
      existing?.initiative != null &&
      (existing.initiative >= 0 ||
        existing.getFlag(ID, "rolled") === existing.initiative)
    )
      continue;
    const actor = token.actor;
    let data = actor.getRollData();
    if (usesBonuses(expression)) data = withBonuses(data, actor);
    try {
      requirePaths(expression, data);
      const roll = await new Roll(expression, data).evaluate();
      if (!Number.isFinite(roll.total))
        throw Error("The formula returned no finite score.");
      pending.push({ token, total: roll.total });
    } catch (error) {
      throw Error(token.name + " — " + error.message);
    }
  }
  combat ??= await create({ scene: scene.id, active: true });
  const currentId = combat.started ? combat.combatant?.id : null;
  if (additions.length)
    await combat.createEmbeddedDocuments("Combatant", additions);
  const updates = pending.flatMap(({ token, total }) => {
    const c = find(token);
    if (!c) throw Error("Could not add " + token.name + " to the encounter.");
    // Some systems initialise initiative during creation.
    if (c.initiative != null && c.initiative >= 0) return [];
    return [
      { _id: c.id, initiative: total, ["flags." + ID + ".rolled"]: total },
    ];
  });
  if (updates.length)
    await combat.updateEmbeddedDocuments("Combatant", updates);
  if (currentId && combat.combatant?.id !== currentId) {
    const turn = combat.turns.findIndex((c) => c.id === currentId);
    if (turn >= 0) await combat.update({ turn }, { turnEvents: false });
  }
  if (!combat.active) await combat.activate();
  if (!(combat.round > 0)) await combat.startCombat();
  return { added: additions.length, rolled: updates.length };
}
