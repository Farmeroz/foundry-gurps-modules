// Numeric data only. Never evaluate pasted formulas or extrapolate missing ST.
export class ProgressionError extends Error {}
function pair(value, line) {
  const m = /^([1-9]\d{0,2})d(?:6)?([+-]\d{1,3})?$/i.exec(value);
  if (!m)
    throw new ProgressionError(
      "Damage table line " + line + " needs dice such as 1d-2 or 2d.",
    );
  return [Number(m[1]), Number(m[2] || 0)];
}
export function parseTable(text) {
  const table = new Map();
  if (!text?.trim()) return table;
  for (const [i, raw] of text.split(/\r?\n/).entries()) {
    const line = raw.trim().replace(/[−–]/g, "-");
    if (!line) continue;
    const cells = line.includes(",")
      ? line.split(",").map((x) => x.trim())
      : line.split(/\s+/);
    if (!table.size && /^st (thr|thrust) (sw|swing)$/i.test(cells.join(" ")))
      continue;
    const st = Number(cells[0]);
    if (cells.length !== 3 || !/^\d{1,3}$/.test(cells[0]) || st < 1 || st > 100)
      throw new ProgressionError(
        "Damage table line " + (i + 1) + " needs ST (1-100), thrust and swing.",
      );
    if (table.has(st))
      throw new ProgressionError("Damage table repeats ST " + st + ".");
    table.set(st, { thr: pair(cells[1], i + 1), sw: pair(cells[2], i + 1) });
  }
  if (!table.size)
    throw new ProgressionError(
      "Add damage rows or clear the table for standard damage.",
    );
  return table;
}
export function tableDamage(table, st, basis) {
  const row = table.get(st);
  if (!row)
    throw new ProgressionError("Damage table needs a row for ST " + st + ".");
  return row[basis];
}
export function checkBase(table, system, base) {
  const st = Number(
    base || system.attributes?.ST?.import || system.attributes?.ST?.value,
  );
  for (const [key, basis] of [
    ["thrust", "thr"],
    ["swing", "sw"],
  ]) {
    const expected = tableDamage(table, st, basis);
    const m = /^(\d*)d(?:6)?([+-]\d+)?$/i.exec(
      String(system[key] ?? "")
        .trim()
        .replace(/[−–]/g, "-"),
    );
    if (
      !m ||
      Number(m[1] || 1) !== expected[0] ||
      Number(m[2] || 0) !== expected[1]
    )
      throw new ProgressionError(
        "Damage table ST " +
          st +
          " must match the sheet's original " +
          key +
          " (" +
          String(system[key] || "missing") +
          ").",
      );
  }
  return st;
}
export function previewTable(root, system, slot) {
  const input = root.querySelector('[name="progression' + slot + '"]');
  if (!input) return;
  const base = root.querySelector('[name="base' + slot + '"]'),
    hint = root.querySelector(".be-table-hint");
  function update() {
    try {
      const title = input.closest("details")?.querySelector("summary");
      if (title)
        title.textContent =
          "Damage progression - " +
          (input.value.trim() ? "Custom" : "Standard");
      const table = parseTable(input.value);
      if (!table.size) {
        hint.textContent = "Standard GURPS 4e damage.";
        return;
      }
      const st = checkBase(table, system, base.value);
      const keys = [...table.keys()];
      const plus = table.get(st + 4);
      const show = ([d, n]) => d + "d" + (n > 0 ? "+" + n : n || "");
      hint.textContent =
        table.size +
        " rows, ST " +
        Math.min(...keys) +
        " to " +
        Math.max(...keys) +
        ". Base ST " +
        st +
        " matches. " +
        (plus
          ? "+4 ST gives " +
            show(plus.thr) +
            " thrust and " +
            show(plus.sw) +
            " swing."
          : "No +4 ST row.");
    } catch (error) {
      hint.textContent = error.message;
    }
  }
  input.addEventListener("input", update);
  base.addEventListener("input", update);
  update();
}
