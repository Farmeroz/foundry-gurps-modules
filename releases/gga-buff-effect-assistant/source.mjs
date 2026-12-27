import { previewTable, parseTable, ProgressionError } from "./progression.mjs";
import { gcaSuggestions } from "./gca.mjs";
import { gcsTraining } from "./training.mjs";
import { attacks, damage } from "./engine.mjs";
// Read only the attack metadata. Do not store or transmit character files.
export function suggestions(system, source, base, table) {
  const training = gcsTraining(source);
  const candidates = [];
  function visit(items) {
    if (!Array.isArray(items)) return;
    for (const item of items) {
      if (item.disabled) continue;
      for (const w of item.weapons || []) {
        candidates.push({
          name: item.name || item.description,
          mode: w.usage || "",
          damage: w.calc?.damage,
          kind:
            w.type === "melee_weapon" || w.id?.startsWith("w")
              ? "melee"
              : "ranged",
          data: w.damage,
          weapon: w,
        });
      }
      visit(item.children);
    }
  }
  for (const group of ["traits", "advantages", "skills", "spells", "equipment"])
    visit(source[group]);
  const results = [];
  const rows = attacks(system);
  rows.forEach((r, index) => {
    if (
      !r.parsed ||
      r.duplicate ||
      rows.some(
        (x) =>
          x !== r &&
          x.kind === r.kind &&
          x.a.name === r.a.name &&
          x.a.mode === r.a.mode,
      )
    )
      return;
    const matches = candidates.filter(
      (w) =>
        w.kind === r.kind &&
        w.name === r.a.name &&
        w.mode === String(r.a.mode || "").replace(/†$/, "") &&
        w.damage === r.a.damage,
    );
    if (matches.length !== 1) return;
    const d = matches[0].data;
    if (
      !["thr", "sw"].includes(d?.st) ||
      d.leveled ||
      d.base_leveled ||
      Number(d.st_mul ?? 1) !== 1
    )
      return;
    const st = Math.min(
      Number(
        base || system.attributes?.ST?.import || system.attributes?.ST?.value,
      ),
      r.min ? 3 * r.min : 100,
    );
    const expected = table?.size ? table.get(st)?.[d.st] : damage(st, d.st);
    const trained = training(matches[0].weapon, r.parsed, expected);
    if (trained === false) return;
    if (trained) {
      results.push({ index, basis: d.st, ...trained });
      return;
    }
    const per = Number(d.modifier_per_die || 0);
    if (Number.isInteger(per)) results.push({ index, basis: d.st, per });
  });
  return results;
}
// Offer a changed identifier only when both sides have one unique matching
// mode and the GM previously reviewed exactly this damage and minimum ST.
export function priorMatches(system, state) {
  const rows = attacks(system);
  const prior = state.rules || [];
  const result = [];
  for (const [index, row] of rows.entries()) {
    if (row.duplicate || !row.parsed || prior.some((p) => p.key === row.key))
      continue;
    const key = JSON.parse(row.key).slice(0, 3);
    const same = (k) => {
      try {
        const parts = JSON.parse(k);
        return key.every((v, i) => v === parts[i]);
      } catch {
        return false;
      }
    };
    if (rows.filter((x) => same(x.key)).length !== 1) continue;
    const candidates = prior.filter((p) => same(p.key));
    if (candidates.length !== 1) continue;
    const p = candidates[0];
    if (
      !["thr", "sw", "fixed"].includes(p.basis) ||
      p.reviewedDamage !== row.a.damage ||
      p.minimum !== row.min
    )
      continue;
    result.push({
      index,
      basis: p.basis,
      per: p.perDie || 0,
      ...(p.training ? { training: p.training } : {}),
    });
  }
  return result;
}
export function attachPicker(root, system, slot = 0, state = {}) {
  previewTable(root, system, slot);
  const picker = root.querySelector(".be-file");
  if (!picker) return;
  const status = root.querySelector(".be-status");
  for (const field of root.querySelectorAll(
    'input[name^="training' + slot + '-"]',
  )) {
    const index = field.name.split("-")[1];
    const clear = () => {
      field.value = "";
      field.parentElement.querySelector(".be-proof").textContent = "";
    };
    root
      .querySelector('[name="b' + slot + "-" + index + '"]')
      ?.addEventListener("change", clear);
    root
      .querySelector('[name="p' + slot + "-" + index + '"]')
      ?.addEventListener("input", clear);
  }
  function suggest(matches, label) {
    let n = 0;
    for (const { index, basis, per, training } of matches) {
      const select = root.querySelector('[name="b' + slot + "-" + index + '"]');
      if (!select || select.value) continue;
      const bonus = root.querySelector('[name="p' + slot + "-" + index + '"]');
      if (!bonus || Number(bonus.value)) continue;
      const evidence = root.querySelector(
        '[name="training' + slot + "-" + index + '"]',
      );
      if (training) {
        if (!evidence) continue;
        evidence.value = JSON.stringify({ ...training, basis });
        evidence.parentElement.querySelector(".be-proof").textContent =
          training.convert
            ? "Training included, adds converted"
            : "Training included";
      }
      select.value = basis;
      bonus.value = per;
      n++;
    }
    status.textContent =
      label +
      " - " +
      n +
      " suggested. Check basis and existing per-die bonuses before saving.";
  }
  const previous = root.querySelector(".be-prior");
  if (previous) {
    const prior = priorMatches(system, state);
    previous.hidden = !prior.length;
    previous.onclick = () => suggest(prior, "Previous review");
  }
  let request = 0;
  picker.addEventListener("change", async () => {
    const current = ++request,
      file = picker.files[0];
    if (!file) return;
    try {
      const text = (await file.text()).replace(/^\uFEFF/, "");
      if (current !== request) return;
      {
        const base = root.querySelector('[name="base' + slot + '"]')?.value;
        const table = parseTable(
          root.querySelector('[name="progression' + slot + '"]')?.value,
        );
        if (text.trimStart().startsWith("<"))
          suggest(gcaSuggestions(system, text, base, undefined, table), "GCA5");
        else suggest(suggestions(system, JSON.parse(text), base, table), "GCS");
      }
    } catch (error) {
      if (error instanceof ProgressionError) {
        status.textContent = error.message;
        return;
      }
      if (current === request)
        status.textContent =
          "Unable to read this file. Choose a native .gca5 or .gcs character.";
    }
  });
}
