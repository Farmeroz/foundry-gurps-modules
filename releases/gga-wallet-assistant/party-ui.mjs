import { ID, check, read } from "./ledger.mjs";
import { catalogue } from "./setup.mjs";
import {
  sources,
  display,
  caption,
  same,
  units,
  freshParty,
} from "./party-core.mjs";
import {
  book,
  approval,
  actor,
  gm,
  lead,
  offers,
  owns,
  canAccept,
  escapeText as esc,
  allocation,
  execute,
  send,
  receive,
} from "./party-service.mjs";
let panel;
function badge(b) {
  if (!game.users || !game.messages || !game.settings?.get) return;
  const n = offers().filter((o) =>
    o.accepted ? game.user.isGM : canAccept(game.user, o),
  ).length;
  b.textContent = n ? "Party (" + n + ")" : "Party";
}
export function partyBadge(root) {
  for (const b of root.querySelectorAll(
    ".gwa-party-open, .gwa [data-wallet=Party], [data-wallet=Party]",
  ))
    badge(b);
}
const btn = (action, text, key = "") =>
  `<button type="button" data-fund="${action}" data-key="${esc(key)}">${text}</button>`;
const opt = (id, label, selected = false) =>
  `<option value="${esc(id)}" ${selected ? "selected" : ""}>${esc(label)}</option>`;
const character = (a) => (a?.isToken ? null : a?.id);
const memberLabel = (a) => a.name + " · " + a.id.slice(-4);
function inbox() {
  return offers()
    .map((o) => {
      const sender = o.sender === game.user.id;
      const accept = !o.accepted && canAccept(game.user, o);
      return `<div class="stack"><strong>${esc(o.label)}</strong><small>${o.accepted ? "Recipient accepted · awaiting GM approval" : o.approval || approval() ? "Recipient acceptance and GM approval required" : "Awaiting recipient acceptance"}</small>
 <div class="line">${accept ? btn("Accept", "Accept", o.id) : ""}${game.user.isGM && o.accepted ? btn("Approve", "Approve", o.id) : ""}${sender ? btn("Cancel", "Cancel offer", o.id) : ""}${!sender || game.user.isGM ? btn("Decline", "Decline", o.id) : ""}</div></div>`;
    })
    .join("");
}
class Party extends foundry.applications.api.ApplicationV2 {
  static DEFAULT_OPTIONS = {
    classes: ["gwa"],
    window: {
      title: "Wallet · Party funds",
      icon: "fa-solid fa-people-group",
      resizable: true,
    },
    position: { width: 570, height: 665 },
  };
  async _renderHTML() {
    const b = book(),
      admin = lead(),
      root = document.createElement("div");
    const mine = b.members.filter((m) => owns(game.user, actor(m.id)));
    if (!mine.some((x) => x.id === this.source)) this.source = mine[0]?.id;
    const a = this.source ? actor(this.source) : null,
      options = a ? sources(a) : [],
      rev = a ? read(a).revision : null;
    const selected = this.selected ?? b.members.map((x) => x.id);
    const definitions = catalogue().units;
    const assets = [null, ...definitions];
    for (const f of b.funds)
      if (!assets.some((d) => same(d, f.unit))) assets.push(f.unit);
    const inboxHTML = inbox();
    const roster = admin
      ? Array.from(game.actors)
          .filter((x) => !x.isToken)
          .sort((x, y) => x.name.localeCompare(y.name))
      : [];
    root.className = "gwa-body gwa-party";
    root.innerHTML = `<div class="line">${btn("Back", this.origin ? "← Back" : "Done")}<strong>Party funds</strong>${btn("Refresh", "Refresh")}</div>
 <div class="gwa-balance">${b.funds.map((f) => `<div class="line"><span>${esc(caption(f.unit))}</span><b>${esc(display(f.n, f.unit))}</b></div>`).join("") || "No shared funds yet."}</div>
 <small>${!gm() ? "An active GM session is needed." : approval() ? "Player transfers require acceptance and GM approval." : "Player transfers settle on acceptance."} Party funds and the roster are visible to the world.</small>
 ${admin ? '<details><summary>Transfer rules</summary><label><input name="approval" type="checkbox" ' + (approval() ? "checked" : "") + "> Require GM approval after acceptance</label>" + btn("Rule", "Save transfer rule") + "</details>" : ""}
 ${b.work.length ? `<p role="alert">Party settlement in progress. If interrupted, the active GM can ${b.work[0].committed ? "finish delivery" : "restore original balances"}.</p>${admin ? btn("Recover", "Recover") : ""}` : ""}
 ${inboxHTML ? "<h3>Transfer requests</h3>" + inboxHTML : ""}
 ${
   mine.length
     ? `<details ${admin ? "" : "open"}><summary>Send money or contribute</summary>
 <label>Character<select name="who">${mine.map((m) => opt(m.id, memberLabel(m), m.id === this.source)).join("")}</select></label>
 <label>From<select name="src">${options.map((x, i) => opt(i, x.name + " · " + display(x.n, x.unit))).join("")}</select></label>
 <label>To<select name="target"><option value="">Select destination…</option><option value="deposit">Party fund</option>${b.members
   .filter((m) => m.id !== this.source)
   .map((m) => opt(m.id, memberLabel(m)))
   .join("")}</select></label>
 <div class="line"><input name="give" placeholder="Dollars or source units" aria-label="Transfer amount" inputmode="decimal">${btn("Offer", "Review transfer")}</div>
 <small>Transfers use the first available dollar account or first matching carried stack. Contributions go directly into the shared fund.</small></details>`
     : "<small>GM setup is required for a character to join this party.</small>"
 }
 ${
   admin
     ? `<details ${b.members.length ? "" : "open"}><summary>Party roster · ${b.members.length}</summary>
 <small>Choose world characters. Names and fund history are shared with the world. Removing a character leaves their wallet intact.</small>
 <input name="filter" placeholder="Find a character" aria-label="Filter roster">
 ${this.selected ? btn("RosterSelection", "Use Control Sheet selection") : ""}
 <div class="gwa-scroll">${roster.map((x) => `<label><input type="checkbox" data-member="${esc(x.id)}" ${b.members.some((m) => m.id === x.id) ? "checked" : ""}>${esc(memberLabel(x))}</label>`).join("")}</div>
 ${btn("Roster", "Save roster")}</details>
 <details ${b.members.length ? "open" : ""}><summary>Loot and expenses</summary>
 <label>Action<select name="kind"><option value="Award">Split new loot</option><option value="Split">Distribute from fund</option><option value="Collect">Collect contributions by share</option><option value="Wages">Pay wages from fund per share</option><option value="Add">Add to fund</option><option value="Spend">Pay party expense</option></select></label>
 <label>Currency<select name="asset">${assets.map((d, i) => opt(i, caption(d) + (i > 0 && i > definitions.length ? " · saved terms" : ""))).join("")}</select></label>
 <div class="line"><input name="value" placeholder="Amount or units" aria-label="Amount or units" inputmode="decimal"><input name="note" placeholder="Note (optional)" maxlength="80" aria-label="Party note"></div>
 <div class="gwa-shares"><small>Equal shares by default. Adjust shares or untick anyone sitting out.</small>
 ${this.selected ? btn("Selection", "Use Control Sheet selection") : ""}
 <div class="gwa-scroll">${b.members.map((m, i) => `<div class="line"><label><input data-share="${i}" type="checkbox" ${selected.includes(m.id) ? "checked" : ""}>${esc(memberLabel(m))}</label><input name="weight${i}" aria-label="Shares for ${esc(m.name)}" type="number" value="1" min="1" max="100"></div>`).join("")}</div></div>
 ${btn("Preview", "Preview")}</details>`
     : ""
 }
 <div class="gwa-review" aria-live="polite"></div>
 <details><summary>Party history · ${b.history.length}</summary>${b.history.map((r) => `<p>${esc(r.label)}<small>${esc(new Date(r.time).toLocaleString())}</small></p>`).join("")}</details>`;
    const q = (s) => root.querySelector(s),
      f = (n) => q('[name="' + n + '"]'),
      review = q(".gwa-review");
    let pending = null;
    function clear() {
      pending = null;
      review.textContent = "";
    }
    function show(label, action) {
      pending = action;
      review.innerHTML = `<p>${esc(label)}</p><div class="line">${btn("Clear", "Cancel")}${btn("Confirm", "Confirm")}</div>`;
      review.scrollIntoView?.({ block: "nearest" });
    }
    root.oninput = (event) => {
      clear();
      if (event.target === f("filter"))
        root
          .querySelectorAll("[data-member]")
          .forEach(
            (x) =>
              (x.parentElement.hidden = !x.parentElement.textContent
                .toLowerCase()
                .includes(event.target.value.toLowerCase())),
          );
    };
    root.onchange = (event) => {
      clear();
      if (event.target === f("who")) {
        this.source = f("who").value;
        this.render({ force: true });
      }
      if (event.target === f("kind"))
        q(".gwa-shares").hidden = ["Add", "Spend"].includes(f("kind").value);
    };
    root.onclick = async (event) => {
      const button = event.target.closest("[data-fund]");
      if (!button || this.running) return;
      this.running = true;
      try {
        const action = button.dataset.fund;
        if (action === "Back") return await this.close();
        if (action === "Refresh") return await this.render({ force: true });
        if (action === "Rule" && lead()) {
          await game.settings.set(ID, "approval", f("approval").checked);
          return await this.render({ force: true });
        }
        if (action === "Clear") return clear();
        if (action === "Selection" || action === "RosterSelection") {
          clear();
          root
            .querySelectorAll(
              action === "Selection" ? "[data-share]" : "[data-member]",
            )
            .forEach(
              (x) =>
                (x.checked = selected.includes(
                  x.dataset.member ?? b.members[Number(x.dataset.share)].id,
                )),
            );
          return;
        }
        if (action === "Offer") {
          const item = options[Number(f("src").value)],
            to = f("target").value;
          check(item && to, "Choose a source and destination.");
          const value = f("give").value.trim();
          const n = units(value, item.unit);
          check(n <= item.n, "Insufficient funds.");
          const op = {
            action: to === "deposit" ? "Deposit" : "Send",
            source: item.key,
            from: a.id,
            to,
            value,
            unit: item.unit,
            revision: rev,
          };
          return show(
            a.name +
              " → " +
              (to === "deposit"
                ? "Party fund"
                : b.members.find((m) => m.id === to).name) +
              " · " +
              display(n, item.unit) +
              " from " +
              item.name,
            () => send(op),
          );
        }
        if (action === "Preview") {
          const parts = Array.from(root.querySelectorAll("[data-share]"))
            .filter((x) => x.checked)
            .map((x) => ({
              id: b.members[Number(x.dataset.share)].id,
              weight: Number(f("weight" + x.dataset.share).value),
            }));
          const op = {
            action: f("kind").value,
            unit: assets[Number(f("asset").value)],
            value: f("value").value,
            parts,
            note: f("note").value,
          };
          const { summary, parts: credits } = allocation(b, op);
          op.summary = summary;
          op.expected = credits.map(({ actor, s, part }) => [
            actor.id,
            s.revision,
            part,
          ]);
          const lines = credits.map(
            ({ actor, s, part }) =>
              actor.name +
              " → " +
              (part.stack?.name ?? s.accounts[part.index].name),
          );
          return show([summary, ...lines].join("\n"), () => execute(b, op));
        }
        if (action === "Confirm") {
          check(pending, "Review the transaction first.");
          const run = pending;
          clear();
          await run();
        } else if (action === "Roster")
          await execute(b, {
            action,
            ids: Array.from(root.querySelectorAll("[data-member]"))
              .filter((x) => x.checked)
              .map((x) => x.dataset.member),
          });
        else if (action === "Recover") await execute(b, { action });
        else await send({ action, offer: button.dataset.key });
        await this.render({ force: true });
      } catch (e) {
        ui.notifications.warn(e.message);
      } finally {
        this.running = false;
      }
    };
    return root;
  }
  _replaceHTML(result, content) {
    content.replaceChildren(result);
  }
  _onClose(options) {
    if (panel === this) panel = null;
    this.origin?.bringToFront?.();
    super._onClose(options);
  }
}
export function openParty(origin = null, a = null, rows = null) {
  if (!panel) panel = new Party();
  panel.origin = origin;
  panel.source = character(a);
  panel.selected = rows
    ? Array.from(new Set(rows.map((r) => character(r.actor)).filter(Boolean)))
    : null;
  panel.render({ force: true });
  if (panel.rendered) panel.bringToFront?.();
  return panel;
}
export function partyButton(app, element) {
  const tools = element.querySelector(".gcs-tools");
  if (!tools || tools.querySelector(".gwa-party-open")) return;
  const b = document.createElement("button");
  b.type = "button";
  b.className = "gwa-party-open";
  b.title = "Party funds · selected rows or visible PCs";
  b.textContent = "Party";
  badge(b);
  b.onclick = (e) => {
    e.preventDefault();
    e.stopPropagation();
    const chosen = app.rows.filter((r) => app.selection?.has(r.entry.id));
    openParty(
      app,
      null,
      chosen.length
        ? chosen
        : (app.visibleRows?.() ?? app.rows).filter(
            (r) => r.entry.group === "pc",
          ),
    );
  };
  tools.append(b);
}
export function installParty() {
  game.keybindings.register(ID, "party", {
    name: "Open Party funds",
    editable: [],
    onDown: () => {
      openParty();
      return true;
    },
  });
  const refresh = () => {
    Hooks.callAll?.("gga-wallet-assistant.changed");partyBadge(document);
    if (!panel?.rendered || panel.running) return;
    if (panel.element.contains(document.activeElement)) {
      const b = panel.element.querySelector("[data-fund=Refresh]");
      if (b) b.textContent = "Refresh · changed";
    } else panel.render({ force: true });
  };
  game.settings?.register(ID, "party", {
    scope: "world",
    config: false,
    type: Object,
    default: freshParty(),
    onChange: refresh,
  });
  game.settings?.register(ID, "approval", {
    scope: "world",
    config: true,
    type: Boolean,
    name: "Require GM approval for player transfers",
    hint: "Recipients always accept. When enabled, a GM must also approve. An active GM session processes both modes.",
    default: true,
    onChange: refresh,
  });
  Hooks.on("createChatMessage", (m, opt, id) => {
    if (m.getFlag?.(ID, "request")) receive(m, opt, id);
    if (m.getFlag?.(ID, "offer") || m.getFlag?.(ID, "receipt")) refresh();
  });
  Hooks.on("updateChatMessage", (m) => {
    if (m.getFlag?.(ID, "offer")) refresh();
  });
  Hooks.on("deleteChatMessage", (m) => {
    if (m.getFlag?.(ID, "offer")) refresh();
  });
  Hooks.on("userConnected", refresh);
}
