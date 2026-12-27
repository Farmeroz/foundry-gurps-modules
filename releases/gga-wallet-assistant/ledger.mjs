import { itemData, qty, fits, validate } from "./currencies.mjs";
export const ID = "gga-wallet-assistant";
export function check(ok, message) {
  if (!ok) throw Error(message);
}
export function amount(input) {
  const s = String(input).trim();
  check(
    /^\d+(?:\.\d{1,2})?$/.test(s),
    "Enter a positive dollar amount with up to two decimal places, or zero to set a balance.",
  );
  const [whole, part = ""] = s.split(".");
  return safe(Number(whole + part.padEnd(2, "0")));
}
function safe(n) {
  check(
    Number.isSafeInteger(n) && n >= 0 && n <= 1e14,
    "Amount outside wallet limits.",
  );
  return n;
}
export const fresh = () => ({
  version: 1,
  revision: 0,
  accounts: [{ name: "On hand", available: true, cents: 0 }],
  links: [],
  history: [],
});
export function read(actor) {
  check(actor?.isOwner, "Select a character you own.");
  const state = structuredClone(actor.getFlag(ID, "ledger") ?? fresh());
  check(state.version === 1, "Unsupported wallet version.");
  return state;
}
export function transact(state, op) {
  const next = structuredClone(state),
    a = next.accounts[op.index];
  check(a, "Choose an account.");
  const before = structuredClone(next.accounts);
  let label = op.action + " · " + a.name;
  if (op.action === "Undo") {
    const last = next.history[0];
    check(
      last?.before &&
        JSON.stringify(next.accounts) === JSON.stringify(last.after),
      "No reversible entry.",
    );
    next.accounts = structuredClone(last.before);
    label = "Reversed · " + last.label;
  } else if (op.action === "New") {
    const name = op.name.trim();
    check(
      name &&
        name.length <= 36 &&
        !next.accounts.some((b) => b.name.toLowerCase() === name.toLowerCase()),
      "Use a unique account name of up to 36 characters.",
    );
    check(next.accounts.length < 30, "Account limit reached.");
    next.accounts.push({ name, cents: 0, available: !!op.active });
    label = "Opened · " + name;
  } else if (op.action === "Access") {
    a.available = !a.available;
    label = (a.available ? "Available · " : "Stored · ") + a.name;
  } else {
    const n = amount(op.value);
    check(n > 0 || op.action === "Set", "Enter an amount above zero.");
    if (op.action === "Receive") a.cents = safe(a.cents + n);
    else if (op.action === "Set") a.cents = n;
    else {
      check(["Spend", "Transfer"].includes(op.action), "Unknown operation.");
      check(
        op.action !== "Spend" || a.available,
        "Stored funds are unavailable.",
      );
      check(a.cents >= n, "Insufficient funds in this account.");
      if (op.action === "Transfer") {
        const dest = next.accounts[op.dest];
        check(dest && dest !== a, "Select a different destination.");
        dest.cents = safe(dest.cents + n);
        label += " → " + dest.name;
      }
      a.cents -= n;
    }
    label += " · $" + (n / 100).toFixed(2);
  }
  next.history.unshift({
    label,
    time: Date.now(),
    ...(op.action === "Undo"
      ? {}
      : { before, after: structuredClone(next.accounts) }),
  });
  next.history = next.history.slice(0, 30);
  return next;
}
export function inventory(actor) {
  const items = [];
  function walk(tree, path, carried, parents = []) {
    for (const [key, item] of Object.entries(tree ?? {})) {
      const addr = path + "." + key,
        names = [...parents, item.name];
      if (item.uuid)
        items.push({
          uid: item.uuid,
          path: addr,
          carried,
          name: names.join(" / "),
          leaf: item.name,
          closed: Object.keys(item.collapsed ?? {}).length > 0,
          count: Number(item.count),
          weight: Number(item.weight || 0),
          cost: Number(item.cost || 0),
          itemid: item.itemid || "",
        });
      for (const sub of ["contains", "collapsed"])
        walk(item[sub], addr + "." + sub, carried, names);
    }
  }
  for (const section of ["carried", "other"])
    walk(
      actor.system.equipment?.[section],
      "system.equipment." + section,
      section === "carried",
    );
  return items;
}
export function resolve(items, link) {
  const matches = items.filter((e) => e.uid === link.uid);
  const item = matches[0];
  if (
    matches.length !== 1 ||
    (link.leaf ? item.leaf !== link.leaf : item.name !== link.name) ||
    item.cost !== link.cost ||
    item.weight !== link.weight ||
    !Number.isFinite(item.count) ||
    (link.unit ? !fits(item, link.unit) : !Number.isSafeInteger(item.count)) ||
    item.count < 0
  )
    return null;
  return item;
}
export function snapshot(actor, state = read(actor)) {
  const items = inventory(actor);
  const stacks = state.links.map((l) => resolve(items, l));
  let available = 0,
    total = 0,
    lbs = 0;
  for (const a of state.accounts) {
    total += a.cents;
    if (a.available) available += a.cents;
  }
  stacks.forEach((s, i) => {
    if (!s) return;
    const value = s.count * s.cost * 100;
    total += value;
    if (s.carried) {
      lbs += s.count * s.weight;
      if (state.links[i].available) available += value;
    }
  });
  return { available: available / 100, total: total / 100, lbs, stacks, items };
}
export const busy = new Set();
export function writer(actor) {
  const game = globalThis.game;
  if (!game?.users) return null;
  const owners = Array.from(game.users).filter(
    (u) => u.active && (u.isGM || actor.testUserPermission(u, "OWNER")),
  );
  const rank = (u) => (u.isGM ? 2 : u.character?.uuid === actor.uuid ? 0 : 1);
  return owners.sort(
    (a, b) => rank(a) - rank(b) || a.id.localeCompare(b.id),
  )[0];
}
export function permit(actor) {
  check(!read(actor).groupLock?.length, "Party settlement in progress.");
  check(actor.isOwner, "Wallet owner permission required.");
  const elected = writer(actor);
  if (globalThis.game?.users)
    check(
      elected && elected.id === game.user.id,
      "Wallet editor: " +
        (elected?.name ?? "unavailable") +
        ". Refresh after the editor changes.",
    );
}
export async function apply(actor, expected, op) {
  permit(actor);
  check(
    !expected.pendingTrade?.length,
    "Resolve the interrupted transaction first.",
  );
  check(!busy.has(actor.uuid), "Wallet update in progress.");
  busy.add(actor.uuid);
  try {
    let state = read(actor);
    const creation = op.action === "Create",
      countWrite = ["Count", "Restore"].includes(op.action);
    check(
      JSON.stringify(state) === JSON.stringify(expected),
      "Wallet changed. Refresh before editing.",
    );
    let items = inventory(actor);
    const unchanged = () =>
      check(
        JSON.stringify(read(actor)) === JSON.stringify(expected),
        "Wallet changed during equipment update. Refresh and review the equipment before retrying.",
      );
    if (op.unit) {
      const d = validate({ version: 1, units: [op.unit] }).units[0];
      check(
        JSON.stringify(d) === JSON.stringify(op.unit),
        "Review the denomination first.",
      );
    }
    if (op.action === "Create") {
      check(
        op.unit && typeof actor.addNewItemData === "function",
        "Select a denomination and a compatible GGA actor.",
      );
      const parent = op.parent;
      if (parent)
        check(
          items.filter((e) => e.uid === parent.uid).length === 1 &&
            items.some((e) => JSON.stringify(e) === JSON.stringify(parent)) &&
            !parent.closed &&
            !state.links.some((l) => l.uid === parent.uid),
          "Select a unique, expanded container and refresh.",
        );
      const carried = parent ? parent.carried : !!op.carried;
      const data = itemData(op.unit, op.value, parent, carried);
      const ids = new Set(actor.items.keys());
      try {
        await actor.addNewItemData(data);
        const added = inventory(actor);
        const matches = added.filter(
          (e) =>
            e.itemid &&
            !ids.has(e.itemid) &&
            actor.items.get(e.itemid) &&
            !items.some((old) => old.uid === e.uid),
        );
        const e = matches[0];
        check(
          matches.length === 1 &&
            e.leaf === data.name &&
            e.carried === carried &&
            e.count === Number(op.value) &&
            fits(e, op.unit) &&
            (!parent || e.path.startsWith(parent.path + ".contains.")),
          "Could not verify the new stack.",
        );
        unchanged();
        items = added;
        op = { ...op, action: "Link", original: e };
      } catch (err) {
        throw Error(
          err.message +
            " Check equipment before retrying. A stack may already exist.",
        );
      }
    }
    if (op.action === "Available") {
      const view = snapshot(actor, state);
      check(
        !view.stacks.includes(null) &&
          JSON.stringify(view.stacks) === JSON.stringify(op.stacks),
        "Equipment changed. Refresh and review the total.",
      );
      const account = state.accounts[op.index];
      check(account?.available, "Choose an available account.");
      const cents =
        account.cents + (amount(op.value) - amount(view.available.toFixed(2)));
      check(
        cents >= 0,
        "This would overdraw the chosen account. Adjust other balances or coin counts separately.",
      );
      if (cents === account.cents) return;
      op = {
        action: "Set",
        index: op.index,
        value: (safe(cents) / 100).toFixed(2),
      };
    }
    if (["Count", "Keep", "Restore"].includes(op.action)) {
      const link = state.links[op.index],
        e = resolve(items, link);
      check(
        e && JSON.stringify(e) === JSON.stringify(op.original),
        "Stack changed. Refresh and check the link.",
      );
      check(
        !e.itemid || actor.items?.get(e.itemid),
        "Missing embedded item. Repair the equipment link in GGA first.",
      );
      const changed = link.last !== undefined && link.last !== e.count;
      check(
        !changed || op.action !== "Count",
        "Review the external quantity change first.",
      );
      const n =
        op.action === "Keep"
          ? e.count
          : qty(
              op.action === "Restore" ? link.last : op.value,
              link.unit?.precision,
            );
      if (n !== e.count) await actor.updateEqtCount(e.path, n);
      check(
        resolve(inventory(actor), link)?.count === n,
        "Quantity could not be verified. Check equipment.",
      );
      unchanged();
      link.last = n;
      link.leaf = e.leaf;
      op = { action: "Recorded" };
    }
    if (op.action === "Link") {
      const e = resolve(items, { ...op.original, unit: op.unit });
      if (op.unit)
        check(
          e && fits(e, op.unit),
          "Check the stack. Its unit value, weight and quantity must match the denomination.",
        );
      check(
        e &&
          JSON.stringify(e) === JSON.stringify(op.original) &&
          !state.links.some((l) => l.uid === e.uid),
        "Refresh and select a unique, unlinked stack.",
      );
      check(
        Number.isFinite(e.cost) &&
          e.cost >= 0 &&
          Number.isFinite(e.weight) &&
          e.weight >= 0,
        "Invalid unit value or weight.",
      );
      state.links.push({
        uid: e.uid,
        leaf: e.leaf,
        last: e.count,
        ...(op.unit ? { unit: op.unit } : {}),
        name: e.name,
        cost: e.cost,
        weight: e.weight,
        available: true,
      });
    } else if (op.action === "Adopt") {
      const link = state.links[op.index];
      const e = resolve(items, link);
      check(
        e &&
          JSON.stringify(e) === JSON.stringify(op.original) &&
          op.unit &&
          fits(e, op.unit),
        "Refresh and check unit value, weight and precision first.",
      );
      link.unit = op.unit;
      link.leaf = e.leaf;
      link.last ??= e.count;
    } else if (op.action === "Unlink") state.links.splice(op.index, 1);
    else if (op.action === "Toggle")
      state.links[op.index].available = !state.links[op.index].available;
    else if (op.action !== "Recorded") state = transact(state, op);
    state.revision++;
    try {
      await actor.setFlag(ID, "ledger", state);
    } catch (err) {
      if (creation)
        throw Error(
          "Equipment created. Refresh and link the existing stack if needed. Do not create it again.",
        );
      if (countWrite)
        throw Error(
          "Check the updated equipment count. The wallet checkpoint could not be saved.",
        );
      throw err;
    }
  } finally {
    busy.delete(actor.uuid);
  }
}
