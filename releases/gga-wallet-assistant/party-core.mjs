import { ID, check, read, snapshot, busy } from "./ledger.mjs";
import { qty, titleOf } from "./currencies.mjs";
export const freshParty = () => ({
  revision: 0,
  members: [],
  funds: [],
  history: [],
  work: [],
  completed: [],
});
export const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
export const scale = (d) => 10 ** (d?.precision ?? 2);
export const caption = (d) => (d ? titleOf(d) : "GURPS $");
export const display = (n, d) =>
  d
    ? (n / scale(d)).toFixed(d.precision) + " " + d.symbol
    : "$" + (n / 100).toFixed(2);
export function units(value, d) {
  const n = Math.round(qty(value, d?.precision ?? 2) * scale(d));
  check(Number.isSafeInteger(n) && n > 0, "Enter a positive amount.");
  return n;
}
export function split(n, parts) {
  check(
    Number.isSafeInteger(n) &&
      n > 0 &&
      Array.isArray(parts) &&
      parts.length &&
      parts.length <= 60,
    "Choose recipients and a positive amount.",
  );
  check(
    new Set(parts.map((p) => p.id)).size === parts.length,
    "Choose each character once.",
  );
  check(
    parts.every(
      (p) =>
        typeof p.id === "string" &&
        Number.isInteger(p.weight) &&
        p.weight > 0 &&
        p.weight <= 100,
    ),
    "Shares must be whole numbers from 1 to 100.",
  );
  const total = parts.reduce((a, p) => a + p.weight, 0);
  const rows = parts.map((p) => ({
    ...p,
    n: Number((BigInt(n) * BigInt(p.weight)) / BigInt(total)),
  }));
  const remainder = n - rows.reduce((a, p) => a + p.n, 0);
  return { rows, remainder };
}
export function fund(book, d, n, label) {
  const next = structuredClone(book);
  let row = next.funds.find((f) => same(f.unit, d));
  if (!row) {
    row = { unit: d, n: 0 };
    next.funds.push(row);
  }
  row.n += n;
  check(
    Number.isSafeInteger(row.n) && row.n >= 0 && row.n <= 1e15,
    "Check the party balance.",
  );
  next.funds = next.funds.filter((f) => f.n);
  next.history = [{ time: Date.now(), label }, ...next.history].slice(0, 40);
  return next;
}
export function sources(actor) {
  const s = read(actor),
    v = snapshot(actor, s);
  return [
    ...s.accounts.flatMap((a, i) =>
      a.available
        ? [{ key: "a" + i, name: a.name, n: a.cents, unit: null }]
        : [],
    ),
    ...v.stacks.flatMap((e, i) => {
      const l = s.links[i];
      return l.unit &&
        l.available &&
        e?.carried &&
        (l.last === undefined || l.last === e.count)
        ? [
            {
              key: "c" + i,
              name: e.name,
              n: Math.round(e.count * scale(l.unit)),
              unit: l.unit,
            },
          ]
        : [];
    }),
  ];
}
// Store each character's private before/after values only on that actor.
export function prepare(actor, d, n, label, source = null, revision = null) {
  const s = read(actor);
  check(
    !s.pendingTrade?.length && !s.groupLock?.length && !busy.has(actor.uuid),
    "Finish the pending wallet action for " + actor.name + ".",
  );
  check(
    revision === null || s.revision === revision,
    "Wallet changed for " + actor.name + ". Start a fresh request.",
  );
  const item = sources(actor).find(
    (x) => (source === null || source === x.key) && same(x.unit, d),
  );
  check(
    item && (!d || item.key.startsWith("c")),
    actor.name +
      " needs an available " +
      caption(d) +
      " account or matching carried stack. Create one at zero first.",
  );
  const after = item.n + n;
  check(
    Number.isSafeInteger(n) &&
      n !== 0 &&
      Number.isSafeInteger(after) &&
      after >= 0 &&
      after <= (d ? 1e9 * scale(d) : 1e14),
    "Check funds or capacity for " + actor.name + ".",
  );
  const index = Number(item.key.slice(1));
  const stack = d ? snapshot(actor, s).stacks[index] : null;
  check(
    !stack?.itemid || actor.items?.get(stack.itemid),
    "Missing equipment item for " + actor.name + ".",
  );
  return {
    actor,
    s,
    part: { index, stack, from: item.n, to: after, unit: d, label },
  };
}
function verifyPart(actor, s, p) {
  if (!p.stack) {
    check(
      s.accounts[p.index]?.cents === p.from,
      "Account changed. Check " + actor.name + ".",
    );
    return;
  }
  const now = snapshot(actor, s).stacks[p.index];
  check(
    now &&
      same({ ...now, count: p.stack.count }, p.stack) &&
      [p.from, p.to].includes(Math.round(now.count * scale(p.unit))),
    "Check the original stack for " + actor.name + ".",
  );
  return now;
}
async function put(actor, expected, next, io) {
  io.guard();
  check(same(read(actor), expected), "Wallet changed for " + actor.name + ".");
  await actor.setFlag(ID, "ledger", next);
  check(
    same(read(actor), next),
    "Could not verify the wallet for " + actor.name + ".",
  );
}
async function quantity(actor, s, p, value, io) {
  io.guard();
  const now = verifyPart(actor, s, p);
  if (now && now.count !== value / scale(p.unit)) {
    await actor.updateEqtCount(now.path, value / scale(p.unit));
    check(
      same(read(actor), s) &&
        verifyPart(actor, s, p).count === value / scale(p.unit),
      "Could not verify the stack for " + actor.name + ".",
    );
  }
}
// The world commit decides recovery direction. Before it, roll back. After it, finish delivery.
export async function recover(io) {
  const book = io.get(),
    job = book.work[0];
  if (!job) return;
  for (const id of job.actors) {
    const a = io.actor(id);
    check(a, "Restore the missing party actor before recovery.");
    const s = read(a),
      p = s.groupLock?.[0];
    if (!p) {
      check(
        !job.committed || s.groupDone === job.id,
        "Missing settlement record for " + a.name + ".",
      );
      continue;
    }
    check(p.id === job.id, "Conflicting wallet action.");
    await quantity(a, s, p, job.committed ? p.to : p.from, io);
    const next = structuredClone(s);
    next.groupLock = [];
    if (job.committed) {
      if (p.stack) next.links[p.index].last = p.to / scale(p.unit);
      else next.accounts[p.index].cents = p.to;
      next.history.unshift({ time: Date.now(), label: p.label });
      next.history = next.history.slice(0, 30);
      next.groupDone = job.id;
      next.revision++;
    }
    await put(a, s, next, io);
  }
  await io.set(book, { ...book, work: [], revision: book.revision + 1 });
}
export async function settle(io, book, next, parts, id) {
  check(
    !book.work.length && !book.completed.includes(id),
    "Pending or already processed transaction.",
  );
  check(
    new Set(parts.map((x) => x.actor.id)).size === parts.length,
    "Duplicate recipient.",
  );
  const job = { id, actors: parts.map((x) => x.actor.id), committed: false };
  const staging = { ...book, revision: book.revision + 1, work: [job] };
  const done = {
    ...next,
    revision: book.revision + 2,
    work: [{ ...job, committed: true }],
    completed: [id, ...book.completed].slice(0, 200),
  };
  if (!parts.length) return io.set(book, { ...done, work: [] });
  try {
    await io.set(book, staging);
    const entries = [];
    for (const { actor, s, part } of parts) {
      const locked = { ...s, groupLock: [{ ...part, id }] };
      await put(actor, s, locked, io);
      entries.push({ actor, locked, part });
    }
    for (const { actor, locked, part } of entries) {
      check(same(read(actor), locked), "Wallet changed during settlement.");
      if (part.stack)
        check(
          verifyPart(actor, locked, part).count === part.stack.count,
          "Stack changed before settlement.",
        );
      await quantity(actor, locked, part, part.to, io);
    }
    for (const { actor, locked, part } of entries) {
      check(same(read(actor), locked), "Wallet changed before confirmation.");
      if (part.stack)
        check(
          verifyPart(actor, locked, part).count === part.to / scale(part.unit),
          "Stack changed before confirmation.",
        );
    }
    await io.set(staging, done);
    await recover(io);
  } catch (e) {
    if (io.get().work[0]?.id === id) {
      try {
        await recover(io);
      } catch {
        throw Error(
          "Party transaction interrupted. The active GM must use Recover in Party funds.",
        );
      }
    }
    if (!io.get().completed.includes(id)) throw e;
  }
}
