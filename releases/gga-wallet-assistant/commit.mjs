import { ID, busy, permit, read, snapshot, check } from "./ledger.mjs";
import { plan } from "./payments.mjs";
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
function guard(actor, s) {
  permit(actor);
  check(same(read(actor), s), "Wallet changed. Refresh and preview again.");
}
function verify(actor, s, change, count) {
  const e = snapshot(actor, s).stacks[change.index];
  check(
    e && same(e, { ...change.before, count }),
    "Stack changed. Check " + change.before.name + ".",
  );
  check(
    !e.itemid || actor.items?.get(e.itemid),
    "Missing embedded item. Check equipment.",
  );
  return e;
}
async function persist(actor, from, to) {
  guard(actor, from);
  await actor.setFlag(ID, "ledger", to);
  guard(actor, to);
}
export function reverse(s, v) {
  const last = s.receipts?.[0];
  check(
    last?.undo && s.revision === last.revision,
    "Only the latest unchanged transaction can be reversed.",
  );
  return {
    label: "Reverse · " + last.label,
    changes: last.changes.map((c) => {
      const e = v.stacks[c.index];
      check(
        same(e, { ...c.before, count: c.after }),
        "Equipment has changed since this transaction.",
      );
      return { index: c.index, before: e, after: c.before.count };
    }),
  };
}
async function rollback(actor, journal) {
  guard(actor, journal);
  const entry = journal.pendingTrade[0];
  // The interrupted write might have completed even if the call rejected.
  for (const c of [...entry.changes].reverse()) {
    guard(actor, journal);
    const e = snapshot(actor, journal).stacks[c.index];
    if (same(e, c.before)) continue;
    verify(actor, journal, c, c.after);
    await actor.updateEqtCount(c.before.path, c.before.count);
    verify(actor, journal, c, c.before.count);
  }
  for (const c of entry.changes) verify(actor, journal, c, c.before.count);
  await persist(actor, journal, { ...journal, pendingTrade: [] });
}
export async function commit(actor, expected, op, preview) {
  check(!busy.has(actor.uuid), "Wallet update in progress.");
  busy.add(actor.uuid);
  try {
    guard(actor, expected);
    if (op.action === "Recover") {
      check(expected.pendingTrade?.length, "Nothing to recover.");
      return await rollback(actor, expected);
    }
    check(
      !expected.pendingTrade?.length,
      "Recover the interrupted transaction first.",
    );
    const v = snapshot(actor, expected);
    const undo = op.action === "Reverse";
    const result = undo ? reverse(expected, v) : plan(expected, v, op);
    check(
      same(result, preview),
      "Payment preview changed. Refresh and preview again.",
    );
    const changes = result.changes
      .slice()
      .sort(
        (a, b) =>
          Number(a.after > a.before.count) - Number(b.after > b.before.count),
      );
    for (const c of changes) verify(actor, expected, c, c.before.count);
    const receipt = {
      ...result,
      changes,
      revision: expected.revision + 1,
      undo: !undo,
      time: Date.now(),
    };
    const journal = { ...expected, pendingTrade: [receipt] };
    await persist(actor, expected, journal);
    const next = structuredClone(expected);
    next.revision++;
    next.pendingTrade = [];
    next.receipts = [receipt, ...(expected.receipts ?? [])].slice(0, 15);
    try {
      for (const c of changes) {
        guard(actor, journal);
        const e = verify(actor, journal, c, c.before.count);
        await actor.updateEqtCount(e.path, c.after);
        verify(actor, journal, c, c.after);
        next.links[c.index].last = c.after;
      }
      for (const c of changes) verify(actor, journal, c, c.after);
      await persist(actor, journal, next);
    } catch (err) {
      if (same(read(actor), next)) return;
      try {
        await rollback(actor, journal);
      } catch {
        throw Error(
          "Interrupted transaction. Refresh and check recovery before making other changes.",
        );
      }
      throw Error(err.message + " Original counts restored.");
    }
  } finally {
    busy.delete(actor.uuid);
  }
}
