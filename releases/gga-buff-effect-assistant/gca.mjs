import { trainingMatch } from "./training.mjs";
import { checkBase } from "./progression.mjs";
import { attacks, damage } from "./engine.mjs";
const clean = (s) =>
  String(s ?? "")
    .trim()
    .replace(/\s+/g, " ")
    .toLowerCase();
const field = (n, k) =>
  Array.from(n.children)
    .find((x) => x.localName === k)
    ?.textContent.trim() || "";
function training(mode, trait, dx, row, formula, base) {
  const score = Number(field(mode, "charskillscore"));
  const mods = Array.from(
    trait.querySelectorAll(":scope > modifiers > modifier"),
  );
  const wm = mods.filter(
    (m) =>
      field(m, "shortname") === "Weapon Master Damage Bonus" ||
      field(m, "name") === "_Advantage: Weapon Master Damage Bonus",
  );
  if (wm.length) {
    row.requiresTraining = true;
    if (
      !dx ||
      !Number.isInteger(score) ||
      wm.length !== 1 ||
      !row.basis ||
      row.basis === "fixed" ||
      score <= dx ||
      field(wm[0], "level") !== "1"
    )
      return;
    const gives = clean(field(wm[0], "gives"));
    if (
      !gives.includes("charskillscore") ||
      !gives.includes(
        "owner::base" + (row.basis === "sw" ? "sw" : "th") + "dice",
      ) ||
      !gives.includes("owner::damage")
    )
      return;
    const other = mods.filter((m) => m !== wm[0]);
    if (
      other.length > 1 ||
      other.some((m) => field(m, "name") !== "Low-Tech Weapon Quality: Fine")
    )
      return;
    const fine =
      other.length && ["cut", "imp"].includes(clean(field(mode, "chardamtype")))
        ? 1
        : 0;
    row.training = {
      per: score === dx + 1 ? 1 : 2,
      flat: Number(formula.slice(row.basis.length) || 0) + fine,
    };
    return;
  }
  if (!dx || !Number.isInteger(score)) return;
  const name = row.mode;
  if (
    !["punch", "kick", "bite"].includes(name) ||
    base !== "st:" + name ||
    !["brawling", name].includes(row.name)
  )
    return;
  const stat = "st:" + name;
  const skill = row.name === "brawling" ? "me::level" : '"sk:brawling::level"';
  if (
    !formula.includes(
      "@if(" + skill + ">st:dx+1then@basethdice(" + stat + ")else0)",
    ) ||
    !formula.startsWith(name === "kick" ? "thr+@if(" : "thr-1+@if(")
  )
    return;
  if (
    !field(mode, "charskillused").toLowerCase().includes("sk:brawling") ||
    score <= dx + 1
  )
    return;
  row.basis = "thr";
  row.requiresTraining = true;
  row.training = { flat: name === "kick" ? 0 : -1, per: 1 };
}
function identify(mode, trait, dx) {
  const raw = clean(field(mode, "damage"));
  const formula = raw.replace(/\s/g, "");
  const type = field(mode, "chardamtype");
  const calc = field(mode, "chardamage");
  if (!type || !calc) return;
  const melee = field(mode, "charreach") || field(mode, "reach");
  const ranged =
    field(mode, "rangemax") ||
    field(mode, "rangehalfdam") ||
    field(mode, "rof") ||
    field(mode, "acc");
  if (Boolean(melee) === Boolean(ranged)) return;
  const name = field(trait, "name"),
    ext = field(trait, "nameext");
  if (!name) return;
  const row = {
    kind: melee ? "melee" : "ranged",
    name: clean(ext ? name + " (" + ext + ")" : name),
    mode: clean(field(mode, "name")),
    value: clean(calc + " " + type),
    effective: Number(field(mode, "chareffectivest")),
  };
  const base = clean(field(mode, "damagebasedon"));
  const simple = /^(thr|sw)(?:[+-]\d+)?$/.exec(formula);
  if (
    /^@(?:thr|sw)\(me::weaponst\)(?:[+-]\d+)?$/.test(formula) ||
    /^\d+d(?:6)?(?:[+-]\d+)?$/.test(formula)
  )
    row.basis = "fixed";
  else if (
    simple &&
    (!base || ["st:st", "st:striking st", "st:damage base"].includes(base)) &&
    !field(trait, "weaponst") &&
    !field(mode, "weaponst")
  )
    row.basis = simple[1];
  if (!field(trait, "weaponst") && !field(mode, "weaponst"))
    training(mode, trait, dx, row, formula, base);
  return row;
}
export function gcaSuggestions(
  system,
  text,
  base,
  Parser = globalThis.DOMParser,
  table,
) {
  if (table?.size) checkBase(table, system, base);
  if (!Parser || /<!DOCTYPE|<!ENTITY/i.test(text))
    throw Error("Unsupported XML");
  const doc = new Parser().parseFromString(text, "application/xml");
  if (
    doc.documentElement?.localName !== "gca5" ||
    doc.querySelector("parsererror") ||
    doc.querySelectorAll("gca5 > character").length !== 1
  )
    throw Error("Expected a GCA5 character");
  const dxs = Array.from(
    doc.querySelectorAll("character > traits > attributes > trait"),
  ).filter((t) => field(t, "name") === "DX");
  const dx = dxs.length === 1 ? Number(field(dxs[0], "score")) : 0;
  const modes = Array.from(
    doc.querySelectorAll(
      "character > traits > * > trait > attackmodes > attackmode",
    ),
    (m) => identify(m, m.parentNode.parentNode, dx),
  ).filter(Boolean);
  const rows = attacks(system);
  const result = [];
  for (const [index, r] of rows.entries()) {
    if (!r.parsed || r.duplicate) continue;
    const matches = (t) =>
      t.kind === r.kind &&
      clean(t.a.name) === clean(r.a.name) &&
      clean(t.a.mode) === clean(r.a.mode);
    if (rows.filter(matches).length !== 1) continue;
    const candidates = modes.filter(
      (m) =>
        m.kind === r.kind &&
        m.name === clean(r.a.name) &&
        m.mode === clean(r.a.mode),
    );
    if (candidates.length !== 1) continue;
    const m = candidates[0];
    if (!m.basis || m.value !== clean(r.a.damage)) continue;
    if (m.basis !== "fixed") {
      const st = Number(
        base || system.attributes?.ST?.import || system.attributes?.ST?.value,
      );
      const capped = Math.min(st, r.min ? 3 * r.min : 100);
      if (m.effective !== st) continue;
      const expected = table?.size
        ? table.get(capped)?.[m.basis]
        : damage(capped, m.basis);
      if (m.requiresTraining) {
        const trained =
          m.training &&
          trainingMatch(expected, r.parsed, m.training.flat, m.training.per);
        if (trained) result.push({ index, basis: m.basis, ...trained });
        continue;
      }
      if (expected?.[0] !== r.parsed[0]) continue;
    }
    result.push({ index, basis: m.basis, per: 0 });
  }
  return result;
}
