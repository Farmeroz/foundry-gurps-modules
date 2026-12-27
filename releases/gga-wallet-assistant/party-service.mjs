import { ID, check, read } from "./ledger.mjs";
import {
  freshParty,
  units,
  display,
  caption,
  sources,
  split,
  prepare,
  fund,
  settle,
  recover,
  same,
} from "./party-core.mjs";
export const book = () =>
  structuredClone(game.settings.get(ID, "party") ?? freshParty());
export const approval = () => game.settings.get(ID, "approval") !== false;
export const gm = () =>
  game.users.activeGM ?? Array.from(game.users).find((u) => u.active && u.isGM);
export const lead = () => game.user.isGM && gm()?.id === game.user.id;
export const actor = (id) => game.actors.get(id);
export const owns = (u, a) =>
  !!(a && u && (u.isGM || a.testUserPermission(u, "OWNER")));
const users = () => Array.from(game.users);
const admins = () =>
  users()
    .filter((u) => u.isGM)
    .map((u) => u.id);
export const escapeText = (s) =>
  String(s)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
export const nameOf = (b, id) =>
  b.members.find((m) => m.id === id)?.name ?? "Removed character";
export function guard() {
  check(lead(), "Only the active GM may settle funds.");
}
const io = {
  actor,
  get: book,
  guard,
  async set(old, next) {
    guard();
    check(same(book(), old), "Party funds changed. Refresh before continuing.");
    await game.settings.set(ID, "party", next);
    check(same(book(), next), "Could not verify the party ledger.");
  },
};
let tail = Promise.resolve();
export function enqueue(fn) {
  const job = tail.then(fn);
  tail = job.catch(() => {});
  return job;
}
export function allocation(b, op) {
  const d = op.unit,
    n = units(op.value, d);
  const amount = display(n, d);
  const memo = String(op.note ?? "")
    .trim()
    .slice(0, 80);
  const label = (x) => x + (memo ? " · " + memo : "");
  if (op.action === "Add" || op.action === "Spend") {
    const summary = label(
      (op.action === "Add" ? "Add loot " : "Party expense ") + amount,
    );
    return {
      next: fund(b, d, op.action === "Add" ? n : -n, summary),
      parts: [],
      summary,
    };
  }
  if(['Collect','Wages'].includes(op.action)){
   const {rows}=split(n,op.parts)
   const collect=op.action==='Collect'
   const sum=rows.reduce((v,r)=>v+n*r.weight,0)
   check(Number.isSafeInteger(sum),'Reduce the total amount.')
   const summary=label((collect?'Collect to fund ':'Wages from fund ')+display(sum,d)+' · '+rows.map(r=>nameOf(b,r.id)+' '+display(n*r.weight,d)).join(', '))
   const parts=rows.map(r=>prepare(member(b,r.id),d,n*r.weight*(collect?-1:1),label((collect?'Contribution -':'Wages +')+display(n*r.weight,d))))
   return {next:fund(b,d,collect?sum:-sum,summary),summary,parts}
  }
  check(["Award", "Split"].includes(op.action), "Unknown distribution.");
  const { rows, remainder } = split(n, op.parts);
  check(
    rows.some((r) => r.n),
    "Amount too small to award any shares.",
  );
  const fresh = op.action === "Award";
  if (!fresh)
    check(
      b.funds.some((f) => same(f.unit, d) && f.n >= n),
      "Not enough in the party fund.",
    );
  const summary = label(
    (fresh ? "New loot " : "From fund ") +
      amount +
      " · " +
      rows.map((r) => nameOf(b, r.id) + " " + display(r.n, d)).join(", ") +
      " · Remainder " +
      display(remainder, d),
  );
  const parts = rows
    .filter((r) => r.n)
    .map((r) => {
      check(
        b.members.some((m) => m.id === r.id) && actor(r.id),
        "Review the party roster.",
      );
      return prepare(
        actor(r.id),
        d,
        r.n,
        label("Party share +" + display(r.n, d)),
      );
    });
  return {
    next: fund(b, d, fresh ? remainder : remainder - n, summary),
    parts,
    summary,
  };
}
export function execute(expected, op) {
  return enqueue(async () => {
    guard();
    const b = book();
    if (op.action === "Recover") return recover(io);
    check(
      same(b, expected) && !b.work.length,
      "Party ledger changed or busy. Refresh first.",
    );
    if (op.action === "Roster") {
      check(
        op.ids.length <= 60 && new Set(op.ids).size === op.ids.length,
        "Choose up to 60 distinct characters.",
      );
      const members = op.ids.map((id) => {
        const a = actor(id);
        check(a, "Character missing.");
        return { id, name: a.name };
      });
      return io.set(b, { ...b, members, revision: b.revision + 1 });
    }
    const { next, parts, summary } = allocation(b, op);
    if (op.expected)
      check(
        same(
          op.expected,
          parts.map(({ actor, s, part }) => [actor.id, s.revision, part]),
        ),
        "A recipient changed. Preview the distribution again.",
      );
    check(summary === op.summary, "Review the distribution again.");
    return settle(io, b, next, parts, foundry.utils.randomID());
  });
}
function whisper(ids, text, key, data) {
  const Chat = globalThis.ChatMessage ?? foundry.documents.ChatMessage;
  return Chat.create({
    whisper: [...new Set([...admins(), ...ids])],
    content: "<strong>Wallet</strong> · " + escapeText(text),
    flags: { [ID]: { [key]: data } },
  });
}
export async function send(command) {
  check(gm(), "An active GM session is required.");
  return whisper(
    [game.user.id],
    command.action +
      " request sent to the GM session. Open Party to check the result.",
    "request",
    command,
  );
}
export function offers() {
  const b = book();
  return Array.from(game.messages ?? []).flatMap((m) => {
    const o = m.getFlag?.(ID, "offer");
    if (
      !o ||
      !m.author?.isGM ||
      !b.tickets?.includes(m.id) ||
      b.completed.includes(m.id)
    )
      return [];
    if (
      !game.user.isGM &&
      o.sender !== game.user.id &&
      !owns(game.user, actor(o.to))
    )
      return [];
    return [{ ...o, id: m.id }];
  });
}
function member(b, id) {
  const a = actor(id);
  check(
    a && b.members.some((m) => m.id === id),
    "Choose a current party member.",
  );
  return a;
}
const approvers = (a) =>
  users()
    .filter((u) => owns(u, a))
    .map((u) => u.id);
export function canAccept(u, o) {
  const a = actor(o.to);
  if (!owns(u, a)) return false;
  if (!u.isGM) return u.id !== o.sender;
  return !users().some((p) => !p.isGM && p.id !== o.sender && owns(p, a));
}
async function resolveOffer(b, id, user, action) {
  const message = game.messages.get(id);
  const o = structuredClone(message?.getFlag(ID, "offer"));
  check(
    b.tickets?.includes(id) &&
      message?.author?.isGM &&
      o &&
      !b.completed.includes(id),
    "Offer is no longer pending.",
  );
  const close = async (status) => {
    await io.set(b, {
      ...b,
      tickets: b.tickets.filter((x) => x !== id),
      revision: b.revision + 1,
    });
    await message.update({
      content:
        "<strong>Wallet</strong> · " + escapeText(o.label + " · " + status),
    });
  };
  if (action === "Cancel") {
    check(user.id === o.sender || user.isGM, "Sender only.");
    return close("Cancelled");
  }
  if (action === "Decline") {
    check(user.isGM || owns(user, actor(o.to)), "Recipient only.");
    return close("Declined");
  }
  const from = member(b, o.from),
    to = member(b, o.to);
  check(
    owns(game.users.get(o.sender), from),
    "Sender ownership changed. Cancel the offer.",
  );
  if (action === "Accept") {
    check(!o.accepted && canAccept(user, o), "Recipient acceptance required.");
    check(user.id !== o.sender || user.isGM, "Another owner must accept.");
    o.accepted = user.id;
    if (o.approval || approval()) {
      await message.update({
        ["flags." + ID + ".offer.accepted"]: user.id,
        content:
          "<strong>Wallet</strong> · " +
          escapeText(o.label + " · Awaiting GM approval"),
      });
      return;
    }
  } else {
    check(
      action === "Approve" && user.isGM && o.accepted,
      "Only a GM may approve an accepted transfer.",
    );
    check(
      canAccept(game.users.get(o.accepted), o),
      "Recipient ownership changed. Cancel the offer.",
    );
  }
  const debit = prepare(from, o.unit, -o.n, o.label, o.source, o.revision);
  const credit = prepare(to, o.unit, o.n, o.label);
  const next = { ...b, tickets: b.tickets.filter((x) => x !== id) };
  await settle(io, b, next, [debit, credit], id);
  try {
    await message.update({
      content:
        "<strong>Wallet</strong> · " + escapeText(o.label + " · Completed"),
    });
    await whisper(
      [o.sender, ...approvers(to)],
      o.label + " · Completed",
      "receipt",
      id,
    );
  } catch {
    ui.notifications.warn(
      "Transfer completed. Check the account histories for the receipt.",
    );
  }
}
export async function processRequest(sender, command, id) {
  guard();
  const b = book(),
    user = game.users.get(sender);
  check(user && command && typeof id === "string", "Invalid wallet request.");
  check(!b.work.length, "GM recovery needed before continuing.");
  if (b.completed.includes(id)) return;
  const action = command.action;
  if (!["Send", "Deposit"].includes(action))
    return resolveOffer(b, command.offer, user, action);
  const from = member(b, command.from);
  check(owns(user, from), "Sender ownership required.");
  const item = sources(from).find((x) => x.key === command.source);
  check(
    item &&
      same(item.unit, command.unit) &&
      read(from).revision === command.revision,
    "Source changed. Refresh the wallet.",
  );
  const n = units(command.value, item.unit);
  check(n <= item.n, "Insufficient funds.");
  const label =
    from.name +
    " → " +
    (action === "Send" ? nameOf(b, command.to) : "Party fund") +
    " · " +
    display(n, item.unit) +
    (item.unit ? " (" + item.unit.system + ")" : "");
  const part = prepare(from, item.unit, -n, label, item.key, command.revision);
  if (action === "Deposit") {
    await settle(io, b, fund(b, item.unit, n, label), [part], id);
    return whisper([sender], label + " · Completed", "receipt", id);
  }
  const to = member(b, command.to);
  check(to.id !== from.id, "Choose another character.");
  check(
    (b.tickets ?? []).filter((k) => game.messages.get(k)).length < 100,
    "Clear older offers first.",
  );
  check(
    (b.tickets ?? []).every((k) => {
      const x = game.messages.get(k)?.getFlag(ID, "offer");
      return !x || x.from !== from.id || x.revision !== command.revision;
    }),
    "A transfer is already pending for this wallet. Cancel it first.",
  );
  const o = {
    sender,
    from: from.id,
    to: to.id,
    n,
    unit: item.unit,
    source: item.key,
    revision: part.s.revision,
    label,
    approval: approval(),
    accepted: null,
  };
  const message = await whisper(
    [sender, ...approvers(to)],
    label + " · Open Party to accept or decline.",
    "offer",
    o,
  );
  check(message?.id, "Could not create the offer.");
  await io.set(b, {
    ...b,
    revision: b.revision + 1,
    completed: [id, ...b.completed].slice(0, 200),
    tickets: [
      ...(b.tickets ?? []).filter((k) => game.messages.get(k)),
      message.id,
    ],
  });
}
export function receive(message, options, userId) {
  const cmd = message.getFlag?.(ID, "request");
  if (!cmd || !lead() || message.author?.id !== userId) return;
  const command = structuredClone(cmd);
  return enqueue(() => processRequest(userId, command, message.id)).catch((e) =>
    whisper([userId], e.message, "error", message.id),
  );
}
