import { titleOf, unit, fits } from "./currencies.mjs";
export function physical(s, v, units, btn, esc, money, gm) {
  const opts = units
    .map(
      (d, i) => `<option value="${i}">${esc(titleOf(d))} · $${d.rate}</option>`,
    )
    .join("");
  const free = v.items
    .map((e, i) =>
      s.links.some((l) => l.uid === e.uid) ||
      v.items.filter((x) => x.uid === e.uid).length !== 1
        ? null
        : { e, i },
    )
    .filter(Boolean);
  const choices = free
    .map(
      ({ e, i }) =>
        `<option value="${i}">${e.carried ? "Carried" : "Other"} · ${esc(e.name)} × ${e.count} · $${e.cost}</option>`,
    )
    .join("");
  const containers = free
    .filter((x) => !x.e.closed)
    .map(
      ({ e, i }) =>
        `<option value="${i}">${e.carried ? "Carried" : "Other"} · ${esc(e.name)}</option>`,
    )
    .join("");
  const stacks = s.links
    .map((l, i) => {
      const e = v.stacks[i],
        d = l.unit;
      const head = `<strong>${esc(e?.name ?? l.name)}</strong>${d ? `<small>${esc(titleOf(d))}</small>` : ""}`;
      if (!e)
        return `<div class="stack">${head}<div class="line">Missing, changed or duplicate stack. Review equipment before relinking.${btn("Unlink", "Unlink", i)}</div></div>`;
      const changed = l.last !== undefined && l.last !== e.count;
      const latest = units.find((x) => x.id === d?.id);
      const revision = d && JSON.stringify(latest) !== JSON.stringify(d);
      const available = units
        .map((x, j) =>
          fits(e, x) && JSON.stringify(x) !== JSON.stringify(d)
            ? `<option value="${j}">${esc(titleOf(x))}</option>`
            : "",
        )
        .join("");
      return `<div class="stack">${head}
 <small>${e.carried ? (l.available ? "Carried" : "Carried · stored") : "Other equipment"} · $${d?.rate ?? e.cost} each · ${+e.weight.toPrecision(7)} lb each · ${money(e.count * e.cost)}</small>
 ${revision ? '<p role="alert">Campaign definition changed or removed. Keeping the saved value and weight. Relink after any equipment edits.</p>' : ""}
 ${
   changed
     ? `<small>Outside edit. Restore overwrites GGA.</small><div class="line"> ${btn("Keep", "Keep " + e.count, i)}${btn("Restore", "Restore " + l.last, i)}</div>`
     : `<div class="line"><input name="qty${i}" aria-label="Quantity" inputmode="decimal" value="${e.count}">${btn("Count", "Set count", i)}${e.carried ? btn("Toggle", l.available ? "Mark stored" : "Make available", i) : ""}${btn("Unlink", "Unlink", i)}</div>`
 }
 ${available ? `<details><summary>Assign matching denomination</summary><div class="line"><select name="adopt${i}">${available}</select>${btn("Adopt", "Assign", i)}</div></details>` : ""}
 </div>`;
    })
    .join("");
  return `<div class="line"><h3>Physical currency</h3>${gm ? btn("Setup", "Currencies…") : ""}</div>
 ${stacks}
 ${
   units.length
     ? `<details ${stacks ? "" : "open"}><summary>Create currency stack</summary>
 <select name="unit" aria-label="Denomination">${opts}</select>
 <small class="gwa-preview"></small>
 <div class="line"><select name="location" aria-label="Location"><option value="carried">Carried</option><option value="other">Other equipment</option>${containers ? `<optgroup label="Inside equipment">${containers}</optgroup>` : ""}</select>
 <input name="initial" placeholder="Quantity" title="Initial quantity" value="1" aria-label="Initial quantity" inputmode="decimal">${btn("Create", "Create")}</div></details>`
     : ""
 }
 <details ${stacks || units.length ? "" : "open"}><summary>Link existing equipment</summary>
 <small>Link a currency stack once. Unlinking leaves equipment intact.</small>
 ${
   choices
     ? `${opts ? `<select name="match" aria-label="Matching denomination"><option value="">Use equipment values</option>${opts}</select>` : ""}
 <div class="line"><select name="stack" aria-label="Equipment"><option value="">Select a stack…</option>${choices}</select>${btn("Link")}</div>`
     : "<small>No eligible unlinked stacks.</small>"
 }</details>`;
}
export function preview(root, field, units) {
  if (!units.length) return;
  const update = () => {
    const d = units[Number(field("unit").value ?? 0)],
      { cost, weight } = unit(d),
      n = Number(field("initial").value);
    root.querySelector(".gwa-preview").textContent =
      "Each $" +
      d.rate +
      " · " +
      Number(weight.toPrecision(7)) +
      " lb" +
      (Number.isFinite(n) && n >= 0
        ? "   |   Total $" +
          (n * cost).toFixed(2) +
          " · " +
          Number((n * weight).toPrecision(7)) +
          " lb"
        : "");
  };
  field("unit").onchange = field("initial").oninput = update;
  update();
}
