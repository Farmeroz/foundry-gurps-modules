import { validate, titleOf, diff } from "./currencies.mjs";
import { ID } from "./ledger.mjs";
export const catalogue = () =>
  validate(game.settings?.get(ID, "currencies") ?? { version: 1, units: [] });
const esc = (x) =>
  String(x)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
const button = (act, label) =>
  `<button type="button" data-currency="${act}">${label}</button>`;
const describe = (d) =>
  esc(
    titleOf(d) +
      " · $" +
      d.rate +
      " · " +
      d.weight +
      " " +
      d.basis +
      " · " +
      d.precision +
      " decimal places",
  );
export class Setup extends foundry.applications.api.ApplicationV2 {
  #origin;
  #ask;
  #saving = false;
  #leaving = false;
  openFrom(wallet) {
    this.#origin = wallet;
    return this.render({ force: true });
  }
  async close(options = {}) {
    if (this.#saving || (!this.#leaving && this.#ask?.())) return;
    const result = await super.close(options);
    const wallet = this.#origin;
    if (wallet?.rendered) {
      if (wallet.minimized) await wallet.maximize?.();
      wallet.bringToFront?.();
      wallet.element?.querySelector('[data-wallet="Setup"]')?.focus();
    }
    return result;
  }
  static DEFAULT_OPTIONS = {
    classes: ["gwa"],
    window: {
      title: "Wallet · Campaign currencies",
      icon: "fa-solid fa-coins",
      resizable: true,
    },
    position: { width: 600, height: 620 },
  };
  async _renderHTML() {
    if (!game.user.isGM) throw Error("GM access required.");
    const original = catalogue();
    let draft = structuredClone(original),
      editing = null,
      preview = null;
    const root = document.createElement("div");
    root.className = "gwa-body";
    this.#leaving = false;
    root.innerHTML = `<div class="gwa-nav">
    <div class="line">${button("back", this.#origin ? "← Back to wallet" : "Done")}<strong>Campaign currencies</strong></div>
    <div class="gwa-discard" role="alert" hidden>
    <p>Discard unsaved currency changes?</p>
    <div class="line">${button("stay", "Keep editing")}${button("discard", "Discard changes")}</div>
    </div></div>
 <small>Use the same currency name to group denominations. Add each to the draft, then review and save the full list.</small>
 <div class="gwa-list"></div>
 <div class="gwa-grid">
 <label>Currency<input name="system" maxlength="40" placeholder="Currency name"></label>
 <label>Denomination<input name="name" maxlength="40" placeholder="Unit name"></label>
 <label>Symbol<input name="symbol" maxlength="12"></label>
 <label>Icon (optional)<input name="icon" maxlength="8" placeholder="Text or emoji"></label>
 <label>GURPS $ each<input name="rate" value="1" placeholder="1 or 1/12"></label>
 <label>Quantity decimal places<input type="number" min="0" max="6" name="precision" value="0"></label>
 <label>Weight or units<input name="weight" value="0"></label>
 <label>Measure<select name="basis"><option value="lb">lb per unit</option><option value="per lb">Units per lb</option><option value="per kg">Units per kg</option></select></label>
 </div>
 <div class="line">${button("add", "Add to draft")}${button("reset", "Clear fields")}</div>
 <details><summary>Import or export JSON</summary>
 <small>Import replaces the draft. Review the changes before saving.</small>
 <input type="file" accept=".json,application/json" aria-label="Currency JSON">
 ${button("export", "Export draft")}</details>
 <div class="gwa-changes" aria-live="polite"></div>
 <div class="line">${button("preview", "Review changes")}${button("save", "Save world currencies")}</div>`;
    const q = (s) => root.querySelector(s),
      f = (n) => q('[name="' + n + '"]');
    const fields = [
      "system",
      "name",
      "symbol",
      "icon",
      "rate",
      "precision",
      "weight",
      "basis",
    ];
    const save = q("[data-currency=save]"),
      changes = q(".gwa-changes");
    const fingerprint = () =>
      JSON.stringify(fields.map((k) => f(k).value ?? ""));
    let baseline = fingerprint();
    const prompt = q(".gwa-discard");
    const dirty = () => baseline !== fingerprint();
    this.#ask = () => {
      if (!dirty() && !diff(original, draft).length) return false;
      prompt.hidden = false;
      q("[data-currency=stay]").focus();
      return true;
    };
    function invalidate() {
      prompt.hidden = true;
      preview = null;
      save.disabled = true;
      changes.textContent = "";
    }
    function load(d) {
      editing = d?.id ?? null;
      for (const k of fields)
        f(k).value =
          d?.[k] ??
          {
            system: f("system").value,
            rate: 1,
            precision: 0,
            weight: 0,
            basis: "lb",
          }[k] ??
          "";
      q("[data-currency=add]").textContent = d
        ? "Update draft"
        : "Add to draft";
      baseline = fingerprint();
      invalidate();
    }
    function draw() {
      invalidate();
      q(".gwa-list").innerHTML =
        draft.units
          .map(
            (d, i) =>
              `<div class="line"><span>${describe(d)}</span>${button("edit" + i, "Edit")}${button("remove" + i, "Remove")}</div>`,
          )
          .join("") || "<small>No custom denominations yet.</small>";
    }
    draw();
    q(".gwa-grid").oninput = () => {
      invalidate();
    };
    q("[type=file]").onchange = async (event) => {
      const file = event.target.files?.[0];
      if (!file) return;
      try {
        if (file.size > 150000) throw Error("Choose a catalogue under 150 KB.");
        draft = validate(JSON.parse(await file.text()));
        load(null);
        draw();
        review();
      } catch (e) {
        ui.notifications.warn(e.message);
      } finally {
        event.target.value = "";
      }
    };
    function review() {
      const rows = diff(original, draft);
      changes.innerHTML =
        "<strong>" +
        rows.length +
        " changes</strong><small>Existing stacks retain their saved terms. Review changed links in each wallet.</small>" +
        rows
          .map(
            ([a, b, c]) =>
              `<p>${a} · ${[b, c].filter(Boolean).map(describe).join(" → ")}</p>`,
          )
          .join("");
      preview = JSON.stringify(draft);
      save.disabled = !rows.length;
    }
    root.onclick = async (event) => {
      const action = event.target.closest("[data-currency]")?.dataset.currency;
      if (!action) return;
      try {
        if (this.#saving) return;
        if (action === "back") return await this.close();
        if (action === "stay") {
          prompt.hidden = true;
          q("[data-currency=back]").focus();
          return;
        }
        if (action === "discard") {
          this.#leaving = true;
          return await this.close();
        }
        if (!game.user.isGM) throw Error("GM access required.");
        if (action === "reset") return load(null);
        if (action === "add") {
          const d = Object.fromEntries(
            fields.map((k) => [k, f(k).value.trim()]),
          );
          if (!d.precision || !d.weight)
            throw Error("Use zero for whole units or weightless currency.");
          d.weight = Number(d.weight);
          d.precision = Number(d.precision);
          d.id = editing ?? foundry.utils.randomID();
          const units = editing
            ? draft.units.map((x) => (x.id === editing ? d : x))
            : [...draft.units, d];
          draft = validate({ version: 1, units });
          load(null);
          draw();
          return;
        }
        if (dirty())
          throw Error(
            "Add the edited fields to the draft or clear them first.",
          );
        if (action.startsWith("edit"))
          return load(draft.units[Number(action.slice(4))]);
        if (action.startsWith("remove")) {
          draft.units.splice(Number(action.slice(6)), 1);
          load(null);
          draw();
          return;
        }
        if (action === "preview") return review();
        if (action === "export") {
          const a = document.createElement("a");
          a.download = "wallet-currencies.json";
          a.href = URL.createObjectURL(
            new Blob([JSON.stringify(draft, null, 2)], {
              type: "application/json",
            }),
          );
          a.click();
          setTimeout(() => URL.revokeObjectURL(a.href), 10000);
          return;
        }
        if (action === "save") {
          if (
            preview !== JSON.stringify(draft) ||
            JSON.stringify(original) !== JSON.stringify(catalogue())
          )
            throw Error(
              "Review the current draft. If settings changed, reopen setup.",
            );
          save.disabled = true;
          this.#saving = true;
          try {
            await game.settings.set(ID, "currencies", validate(draft));
          } catch (e) {
            save.disabled = false;
            throw e;
          } finally {
            this.#saving = false;
          }
          this.#leaving = true;
          ui.notifications.info("Campaign currencies saved.");
          await this.close();
        }
      } catch (e) {
        ui.notifications.warn(e.message);
      }
    };
    return root;
  }
  _replaceHTML(result, content) {
    content.replaceChildren(result);
  }
}
