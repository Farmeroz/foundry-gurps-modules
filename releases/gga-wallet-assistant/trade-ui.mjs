import { plan, ready, summary } from "./payments.mjs";
import { commit, reverse } from "./commit.mjs";
import { writer, ID, check } from "./ledger.mjs";
export const mode = () => game.settings?.get(ID, "paymentMode") ?? "Standard";
const descriptions = {
  Strict: "Exact tender only. No change.",
  Standard:
    "Use exact tender when possible. Confirm the seller can make any change shown.",
  Abstract: "Redistribute the remaining value among the selected stacks.",
};
export function trades(root, app, actor, s, v, esc, money) {
  const section = root.querySelector(".gwa-trades");
  const editor = writer(actor);
  if (editor && editor.id !== game.user.id) {
    root
      .querySelectorAll(
        "button[data-wallet]:not([data-wallet=Party]):not([data-wallet=Setup]):not([data-wallet=Refresh])",
      )
      .forEach((b) => (b.disabled = true));
    section.innerHTML =
      "<small>View only · " +
      esc(editor.name) +
      " is editing this wallet.</small>";
    return;
  }
  const indices = s.links.map((_, i) => i).filter((i) => ready(s, v, i));
  const spendable = indices.filter(
    (i) => s.links[i].unit && s.links[i].available && v.stacks[i].carried,
  );
  const systems = [...new Set(spendable.map((i) => s.links[i].unit.system))];
  const name = (i) => esc(v.stacks[i].name) + " × " + v.stacks[i].count;
  const button = (act, text) =>
    `<button type="button" data-trade="${act}">${text}</button>`;
  const list = (changes) =>
    changes
      .map(
        (c) =>
          `<div class="line"><span>${esc(c.before.name)}</span><b>${c.before.count} → ${c.after}</b></div>`,
      )
      .join("");
  const interrupted = s.pendingTrade?.[0];
  if (interrupted) {
    root
      .querySelectorAll("button[data-wallet]:not([data-wallet=Refresh])")
      .forEach((b) => (b.disabled = true));
    section.innerHTML =
      "<strong>Interrupted transaction</strong><p>Planned changes are shown below. Restore returns stacks to the left-hand quantities. Check equipment first.</p>" +
      list(interrupted.changes) +
      button("Recover", "Restore original counts");
  } else {
    const receipts = s.receipts ?? [];
    if (!s.links.length && !receipts.length) return;
    section.innerHTML = `<details><summary>Pay, exchange or move coins</summary>
 ${
   indices.length
     ? `<div class="line"><select name="operation" aria-label="Transaction"><option value="Pay">Pay</option><option value="Exchange">Exchange</option><option value="Transfer">Transfer</option></select>
 <input name="price" aria-label="Price or source quantity" placeholder="Price in GURPS $" inputmode="decimal"></div>
 <div class="gwa-fields"></div>
 <div class="line">${button("Preview", "Preview")}</div>`
     : "<small>Link a stack with a positive value and resolve any quantity changes.</small>"
 }
 </details>
 ${
   receipts.length
     ? `<details><summary>Physical transactions · ${receipts.length}</summary>
 ${receipts[0].undo && receipts[0].revision === s.revision ? button("Reverse", "Preview reversal") : ""}
 ${receipts.map((r) => `<details><summary>${esc(r.label)} · ${esc(new Date(r.time).toLocaleString())}</summary>${list(r.changes)}</details>`).join("")}</details>`
     : ""
 }
 <div class="gwa-review" aria-live="polite"></div>`;
  }
  const field = (n) => section.querySelector('[name="' + n + '"]');
  const review = section.querySelector(".gwa-review");
  let draft, shown;
  const clear = () => {
    draft = null;
    shown = null;
    if (review) review.innerHTML = "";
  };
  function choices() {
    const system = systems[Number(field("system").value ?? 0)];
    section.querySelector(".gwa-stacks").innerHTML = spendable
      .filter((i) => s.links[i].unit.system === system)
      .map(
        (i) =>
          `<label><input type="checkbox" data-stack="${i}" checked> ${name(i)} · $${esc(s.links[i].unit.rate)} each</label>`,
      )
      .join("");
  }
  function fields() {
    const action = field("operation").value ?? "Pay";
    const box = section.querySelector(".gwa-fields");
    field("price").placeholder =
      action === "Pay" ? "Price in GURPS $" : "Quantity to give";
    field("price").value = "";
    if (action === "Pay") {
      box.innerHTML =
        `<small>${esc(mode())} · ${esc(descriptions[mode()] ?? "")}</small>` +
        (systems.length
          ? `<select aria-label="Currency" name="system">${systems.map((x, i) => `<option value="${i}">${esc(x)}</option>`).join("")}</select><small>Use these stacks for tender and change</small><div class="gwa-stacks"></div>`
          : "<small>Assign a denomination to an available carried stack first.</small>");
      if (systems.length) choices();
    } else {
      const options = indices
        .filter(
          (i) =>
            action === "Transfer" ||
            (s.links[i].available && v.stacks[i].carried),
        )
        .map(
          (i) =>
            `<option value="${i}">${v.stacks[i].carried ? "Carried" : "Other"} · ${name(i)}</option>`,
        )
        .join("");
      box.innerHTML = `<small>${action === "Exchange" ? "Exchange available units at equal GURPS $ value." : "Move units between matching stacks on this character."}</small><label>From<select name="from">${options}</select></label><label>To<select name="to"><option value="">Choose destination…</option>${options}</select></label>`;
    }
  }
  if (field("operation")) fields();
  section.oninput = clear;
  section.onchange = (event) => {
    clear();
    if (event.target === field("operation")) fields();
    else if (event.target === field("system")) choices();
  };
  section.onclick = async (event) => {
    const command = event.target.closest("[data-trade]")?.dataset.trade;
    if (!command || app.pending) return;
    try {
      if (command === "Cancel") return clear();
      if (command === "Recover" || command === "Confirm") {
        app.pending = true;
        try {
          if (command === "Recover")
            await commit(actor, s, { action: "Recover" });
          else {
            check(draft && shown, "Preview again.");
            if (draft.action === "Pay")
              check(
                draft.mode === mode(),
                "The payment mode changed. Preview again.",
              );
            await commit(actor, s, draft, shown);
          }
        } finally {
          await app.render({ force: true });
        }
        return;
      }
      clear();
      if (command === "Reverse") {
        draft = { action: "Reverse" };
        shown = reverse(s, v);
      } else {
        const action = field("operation").value ?? "Pay";
        const value = field("price").value.trim();
        if (action === "Pay")
          draft = {
            action,
            value,
            mode: mode(),
            indices: Array.from(section.querySelectorAll("[data-stack]"))
              .filter((x) => x.checked)
              .map((x) => Number(x.dataset.stack)),
          };
        else {
          check(
            field("from").value && field("to").value,
            "Choose both stacks.",
          );
          draft = {
            action,
            value,
            from: Number(field("from").value),
            to: Number(field("to").value),
          };
        }
        shown = plan(s, v, draft);
      }
      const { give, receive, net, weight } = summary(shown.changes);
      const cost = (x) =>
        Math.abs(x) < 1e-12
          ? money(0)
          : Math.abs(x * 100 - Math.round(x * 100)) < 1e-9
            ? money(x)
            : "$" + Number(x.toPrecision(10));
      review.innerHTML = `<strong>${esc(shown.label)}</strong>${list(shown.changes)}
 <small>Give ${cost(give)} · Receive ${cost(receive)} · Net cost ${cost(net)}<br>Carried weight ${+v.lbs.toFixed(6)} → ${+(v.lbs + weight).toFixed(6)} lb</small>
 <div class="line">${button("Cancel", "Cancel")}${button("Confirm", "Confirm changes")}</div>`;
      review.scrollIntoView?.({ block: "nearest" });
    } catch (e) {
      ui.notifications.warn(e.message);
    } finally {
      app.pending = false;
    }
  };
}
