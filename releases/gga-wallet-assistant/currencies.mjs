function requireThat(ok, msg) {
  if (!ok) throw Error(msg);
}
function label(s, max, optional = false) {
  requireThat(
    typeof s === "string" &&
      s.length <= max &&
      !/[\x00-\x1f<>]/.test(s) &&
      (optional || s.trim()),
    "Check names, symbols and icons. Use short plain text.",
  );
  return s.trim();
}
export function rate(value) {
  const parts = String(value).trim().split("/");
  requireThat(
    parts.length <= 2 &&
      parts.every((p) => /^\d{1,10}(?:\.\d{1,9})?$/.test(p) && Number(p) > 0),
    "Enter a positive rate such as 0.25 or 1/4.",
  );
  const result = Number(parts[0]) / Number(parts[1] ?? 1);
  requireThat(result >= 1e-9 && result <= 1e9, "Rate outside supported range.");
  return result;
}
export function unit(d) {
  const cost = rate(d.rate);
  const n = Number(d.weight);
  requireThat(
    ["lb", "per lb", "per kg"].includes(d.basis) &&
      Number.isFinite(n) &&
      n >= 0 &&
      n <= 1e9,
    "Check weight and units.",
  );
  const weight =
    n === 0
      ? 0
      : d.basis === "lb"
        ? n
        : (d.basis === "per kg" ? 1 / 0.45359237 : 1) / n;
  requireThat(weight <= 1e9, "Invalid unit weight.");
  return { cost, weight };
}
export function validate(data) {
  requireThat(
    data?.version === 1 &&
      Array.isArray(data.units) &&
      data.units.length <= 100,
    "Expected a version 1 wallet catalogue with up to 100 denominations.",
  );
  const ids = new Set(),
    keys = new Set();
  return {
    version: 1,
    units: data.units.map((raw) => {
      requireThat(
        raw &&
          typeof raw.id === "string" &&
          /^[a-z0-9_-]{1,64}$/i.test(raw.id) &&
          !ids.has(raw.id),
        "Invalid or duplicate denomination ID.",
      );
      ids.add(raw.id);
      const d = {
        id: raw.id,
        system: label(raw.system, 40),
        name: label(raw.name, 40),
        symbol: label(raw.symbol, 12),
        icon: label(raw.icon ?? "", 8, true),
        precision: raw.precision,
        rate: label(raw.rate, 42),
        weight: raw.weight,
        basis: raw.basis,
      };
      requireThat(
        Number.isInteger(d.precision) &&
          d.precision >= 0 &&
          d.precision <= 6 &&
          typeof d.weight === "number",
        "Use 0–6 decimal places and a numeric weight.",
      );
      unit(d);
      for (const [k, v] of [
        ["name", d.name],
        ["symbol", d.symbol],
      ]) {
        const key = JSON.stringify([d.system, k, v]).toLowerCase();
        requireThat(
          !keys.has(key),
          "Use unique names and symbols within each currency.",
        );
        keys.add(key);
      }
      return d;
    }),
  };
}
export function diff(before, after) {
  const result = [];
  for (const old of before.units) {
    const d = after.units.find((r) => r.id === old.id);
    if (!d) result.push(["Remove", old, null]);
    else if (JSON.stringify(d) !== JSON.stringify(old))
      result.push(["Change", old, d]);
  }
  for (const d of after.units)
    if (!before.units.some((o) => o.id === d.id)) result.push(["Add", null, d]);
  return result;
}
export function qty(value, precision = 0) {
  const s = String(value).trim();
  requireThat(
    /^\d+(\.\d+)?$/.test(s) &&
      (s.split(".")[1]?.length ?? 0) <= precision &&
      Number(s) <= 1e9,
    "Enter a non-negative quantity up to one billion with at most " +
      precision +
      " decimal places.",
  );
  return Number(s);
}
export function titleOf(d) {
  return [d.icon, d.system, "·", d.name, "(" + d.symbol + ")"]
    .filter(Boolean)
    .join(" ");
}
export function fits(e, d) {
  const { cost, weight } = unit(d);
  const equal = (a, b) =>
    Math.abs(a - b) <= 1e-10 * Math.max(Math.abs(a), Math.abs(b));
  return (
    equal(e.cost, cost) &&
    equal(e.weight, weight) &&
    Number.isFinite(e.count) &&
    e.count >= 0 &&
    Number(e.count.toFixed(d.precision)) === e.count
  );
}
export function itemData(d, value, parent, carried) {
  const { cost, weight } = unit(d),
    count = qty(value, d.precision);
  const name = d.name + " (" + d.symbol + ")";
  const eqt = {
    name,
    count,
    cost,
    weight,
    costsum: cost * count,
    weightsum: weight * count,
    carried,
    equipped: carried,
    save: true,
    ignoreImportQty: true,
    parentuuid: parent?.uid ?? "",
    contains: {},
    collapsed: {},
    notes: "",
    uses: "",
    maxuses: "",
  };
  return {
    name,
    type: "equipment",
    img: "icons/svg/coins.svg",
    system: {
      eqt,
      carried,
      equipped: carried,
      modifierTags: "",
      itemModifiers: "",
      bonuses: "",
      ads: {},
      skills: {},
      spells: {},
      melee: {},
      ranged: {},
    },
  };
}
