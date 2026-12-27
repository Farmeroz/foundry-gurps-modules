import {
  clone,
  definition,
  nativeIds,
  validate,
  validateState,
  evaluate,
  match,
  expression,
} from "./core.mjs";

const standardGCS = new Set(
  "st dx iq ht hp fp will per fright_check vision hearing taste_smell touch basic_speed basic_move".split(
    " ",
  ),
);
const finite = (x) => typeof x === "number" && Number.isFinite(x);
const children = (node, name) =>
  [...(node?.children ?? [])].filter((x) => x.localName === name);
const child = (node, name) => children(node, name)[0];
const txt = (node, name) => child(node, name)?.textContent?.trim() ?? "";

// Read source metadata without executing expressions. Conversion is separately reviewed.
export function scanSource(text, Parser = globalThis.DOMParser) {
  if (text.length > 10_000_000)
    throw Error("Choose a character file under 10 MB.");
  const output = {
    format: "",
    name: "",
    attributes: [],
    skills: [],
    warnings: [],
  };
  if (text.trimStart().startsWith("{")) {
    const data = JSON.parse(text);
    if (
      !Array.isArray(data.settings?.attributes) ||
      !Array.isArray(data.attributes)
    )
      throw Error("This is not a supported GCS character file.");
    output.format = "gcs";
    output.name = data.profile?.name ?? "GCS character";
    for (const d of data.settings.attributes) {
      if (standardGCS.has(d.id) || String(d.type).includes("separator"))
        continue;
      const value = data.attributes.find((a) => a.attr_id === d.id)?.calc;
      if (!finite(value?.value)) {
        output.warnings.push(
          `${d.full_name || d.name || d.id}: no calculated value; skipped.`,
        );
        continue;
      }
      output.attributes.push({
        key: d.id,
        name: d.full_name || d.name || d.id,
        abbr: d.name || d.id.toUpperCase(),
        value: value.value,
        current: value.current,
        kind:
          d.type === "pool"
            ? "pool"
            : String(d.type).endsWith("_ref")
              ? "number"
              : "score",
        formula: String(d.base ?? d.attribute_base ?? ""),
        thresholds: d.thresholds ?? [],
        recommended: true,
      });
    }
    const walk = (rows, kind) => {
      for (const s of rows ?? []) {
        const key = String(s.difficulty ?? "").split("/")[0];
        if (
          output.attributes.some((a) => a.key === key) &&
          finite(s.calc?.level)
        )
          output.skills.push({
            id: s.id,
            name: s.name,
            specialization: s.specialization ?? "",
            kind,
            key,
            level: s.calc.level,
          });
        walk(s.children, kind);
      }
    };
    walk(data.skills, "skills");
    walk(data.spells, "spells");
  } else {
    if (/<!DOCTYPE|<!ENTITY/i.test(text))
      throw Error("XML document types and entities are not supported.");
    const doc = new Parser().parseFromString(text, "application/xml");
    if (
      doc.querySelector("parsererror") ||
      doc.documentElement.localName !== "gca5"
    )
      throw Error("Choose a native GCA 5 .gca5 file or a GCS .gcs file.");
    const character = child(doc.documentElement, "character"),
      traits = child(character, "traits");
    if (!traits) throw Error("GCA character has no traits.");
    output.format = "gca5";
    output.name = txt(character, "name");
    const standard = new Set([
      ...nativeIds.filter((x) => !["QN", "QP"].includes(x)),
      "Hit Points",
      "Fatigue Points",
      "Perception",
      "Basic Speed",
      "Basic Move",
      "Basic Lift",
      "Fright Check",
      "Taste/Smell",
    ]);
    for (const d of children(child(traits, "attributes"), "trait")) {
      const name = txt(d, "name"),
        symbol = txt(d, "symbol"),
        score = txt(d, "score");
      if (
        standard.has(name) ||
        standard.has(symbol) ||
        !/[A-Za-z]/.test(name) ||
        score === "" ||
        !Number.isFinite(Number(score))
      )
        continue;
      const special = name === "QN" || symbol === "QP";
      // Hidden internal calculations are not presented as playable attributes.
      if (
        !special &&
        (txt(d, "hide").toLowerCase() === "yes" ||
          txt(child(d, "ref"), "display").toLowerCase() !== "yes")
      )
        continue;
      output.attributes.push({
        key: name,
        name,
        abbr: symbol || name,
        value: Number(score),
        kind: special && symbol === "QP" ? "pool" : "score",
        formula: txt(child(d, "calcs"), "basevalue"),
        thresholds: [],
        recommended: special,
      });
    }
    for (const kind of ["skills", "spells"])
      for (const s of children(child(traits, kind), "trait")) {
        const key = txt(s, "stepoff") || txt(s, "type").split("/")[0];
        if (
          output.attributes.some((a) => a.key === key) &&
          txt(s, "level") !== "" &&
          Number.isFinite(Number(txt(s, "level")))
        )
          output.skills.push({
            id: "",
            name: txt(s, "name"),
            specialization: txt(s, "nameext"),
            kind,
            key,
            level: Number(txt(s, "level")),
          });
      }
    output.warnings.push(
      "GCA includes calculated statistics as attributes. Optional candidates start as Skip; review them individually. Native GCA formulas are not executed.",
    );
  }
  if (
    new Set(output.attributes.map((a) => a.key)).size !==
    output.attributes.length
  )
    throw Error("Duplicate source attribute identifiers.");
  return output;
}

export function sourceChoices(source, cfg, st) {
  return Object.fromEntries(
    source.attributes.map((a) => {
      const key = `${source.format}:${a.key}`;
      const saved = st.sourceMappings?.[key];
      const exact = cfg.definitions.filter((d) => d.sourceKey === key);
      return [
        a.key,
        saved && cfg.definitions.some((d) => d.id === saved)
          ? saved
          : exact.length === 1
            ? exact[0].id
            : a.recommended
              ? "create"
              : "",
      ];
    }),
  );
}

const gcsNative = {
  st: "ST",
  dx: "DX",
  iq: "IQ",
  ht: "HT",
  hp: "HP",
  fp: "FP",
  will: "Will",
  per: "Per",
  fright_check: "FrightCheck",
  vision: "Vision",
  hearing: "Hearing",
  taste_smell: "TasteSmell",
  touch: "Touch",
  basic_speed: "BasicSpeed",
  basic_move: "BasicMove",
};

// Translate only the arithmetic grammar supported by core; never evaluate source code.
export function convertGCSFormula(formula, mapping) {
  const translated = String(formula)
    .replace(/\bMath\.(floor|ceil|round|min|max|abs)\s*\(/g, "$1(")
    .replace(/\$([A-Za-z_][A-Za-z0-9_]*)/g, (_, key) => {
      const target = mapping[key] ?? gcsNative[key];
      if (!target) throw Error(`Parent ${key} is skipped or unavailable.`);
      return target;
    });
  const allowed = new Set([
    ...Object.values(gcsNative),
    ...Object.values(mapping),
  ]);
  expression(translated, (key) => {
    if (!allowed.has(key)) throw Error(`Unsupported reference: ${key}`);
    return 10;
  });
  return translated;
}

export function planSource(
  source,
  choices,
  cfg,
  st,
  native,
  records,
  modes = {},
  decisions = {},
) {
  const next = clone(cfg),
    state = clone(st),
    changes = [...source.warnings],
    targets = new Map(),
    used = new Set();
  state.sourceMappings ??= {};
  state.sourceHistory ??= {};
  const conflicts = [];
  const oldValues = evaluate(cfg, st, native);
  const desired = new Map();

  for (const a of source.attributes) {
    const choice = choices[a.key];
    if (!choice) continue;
    let d = next.definitions.find((d) => d.id === choice);
    if (choice === "create") {
      let abbr = a.abbr.replace(/[^A-Za-z0-9_]/g, "").slice(0, 16);
      if (!/^[A-Za-z]/.test(abbr)) abbr = `A${abbr}`;
      const taken = new Set(
        [...nativeIds, ...next.definitions.map((d) => d.abbr)].map((x) =>
          x.toUpperCase(),
        ),
      );
      const stem = abbr;
      let i = 1;
      while (taken.has(abbr.toUpperCase())) abbr = `${stem}${i++}`;
      d = {
        ...definition(),
        name: a.name,
        abbr,
        kind: a.kind,
        start:
          a.formula.trim() !== "" && Number.isFinite(Number(a.formula))
            ? Number(a.formula)
            : 0,
        step: 1,
        defaultEnabled: false,
        sourceKey: `${source.format}:${a.key}`,
        description: `Imported snapshot from ${source.format}. Source base: ${a.formula || "unspecified"}. Costs and dependencies require campaign review.${a.thresholds.length ? ` Source thresholds (not automated): ${JSON.stringify(a.thresholds)}` : ""}`,
      };
      next.definitions.push(d);
      changes.push(
        `Create ${d.name} (${d.abbr}), fixed imported value; costs unset.`,
      );
    }
    if (!d || d.kind !== a.kind)
      throw Error(`${a.name}: choose an attribute of the same kind.`);
    if (used.has(d.id))
      throw Error("Map each source attribute to a separate destination.");
    used.add(d.id);
    targets.set(a.key, d);
    state.sourceMappings[`${source.format}:${a.key}`] = d.id;
  }
  const conversion = [];
  const mapping = Object.fromEntries(
    [...targets].map(([key, d]) => [key, d.id]),
  );
  for (const a of source.attributes) {
    const d = targets.get(a.key);
    if (!d) continue;
    if (choices[a.key] !== "create" && modes[a.key] !== "convert") {
      conversion.push({
        key: a.key,
        mode: d.formula ? "existing formula" : "fixed value",
        detail: "Existing campaign definition retained.",
      });
      continue;
    }
    let translated,
      reason = "GCA formulas require manual setup.";
    if (source.format === "gcs") {
      try {
        translated = convertGCSFormula(a.formula, mapping);
      } catch (error) {
        reason = error.message;
      }
    }
    if (modes[a.key] === "live" || modes[a.key] === "convert") {
      if (!translated)
        throw Error(
          `${a.name}: ${reason} Choose Fixed value or Keep existing definition to continue.`,
        );
      d.formula = translated;
      d.parentMode = "effective";
      d.description = d.description
        .replace("Imported snapshot", "Imported live formula")
        .replace(
          "Costs and dependencies require campaign review.",
          "Costs require campaign review. Character adjustment preserves the source value at import.",
        );
      changes.push(
        `${d.name}: live formula ${a.formula}; follows effective parent values.`,
      );
    }
    conversion.push({
      key: a.key,
      supported: !!translated,
      mode: d.formula ? "live formula" : "fixed value",
      detail: translated ? a.formula : reason,
    });
  }
  for (const a of source.attributes) {
    const d = targets.get(a.key);
    if (!d) continue;
    const historyKey = `${source.format}:${a.key}`;
    const prior = st.sourceHistory?.[historyKey];
    const old = oldValues[d.id];
    const decision = decisions[a.key] ?? "local";
    const localChanged =
      old &&
      (prior || st.values[d.id]) &&
      (!prior || Math.abs(old.base - prior.appliedBase) > 1e-7);
    if (localChanged)
      conflicts.push({
        key: a.key,
        name: a.name,
        previous: prior?.sourceValue,
        local: old.base,
        incoming: a.value,
        decision,
      });
    const permanent =
      localChanged && decision !== "source" ? old.base : a.value;
    // Temporary modifiers and spent resources belong to the ongoing game.
    const modifier = old ? (st.values[d.id]?.modifier ?? 0) : 0;
    desired.set(d.id, permanent + modifier);
  }
  validate(next);
  // Resolve parents first, preserving exported totals without inventing purchase costs.
  const byId = new Map(
    next.definitions.flatMap((d) => [
      [d.id, d],
      [d.abbr, d],
    ]),
  );
  const incoming = new Map(
    source.attributes
      .filter((a) => targets.has(a.key))
      .map((a) => [targets.get(a.key).id, a]),
  );
  const calibrated = new Map(),
    visiting = new Set();
  function calibrate(d) {
    if (calibrated.has(d.id)) return calibrated.get(d.id);
    if (visiting.has(d.id))
      throw Error(
        "Circular dependency in imported formulas. Choose Fixed value for a candidate.",
      );
    visiting.add(d.id);
    const derived = d.formula
      ? expression(d.formula, (key) => {
          const parent =
            next.definitions.find((p) => p.nativeTarget === key) ??
            byId.get(key);
          if (parent) return calibrate(parent)[d.parentMode];
          if (!native[key]) throw Error(`No value available for ${key}.`);
          return native[key][d.parentMode];
        }).value
      : d.start;
    const a = incoming.get(d.id);
    let row = state.values[d.id] ?? {};
    if (a) {
      const adjustment =
        Math.round(
          (desired.get(d.id) - (st.values[d.id]?.modifier ?? 0) - derived) /
            d.step,
        ) * d.step;
      row = {
        enabled: true,
        adjustment,
        modifier: 0,
        ...(d.kind === "pool"
          ? finite(a.current) && !st.values[d.id]
            ? { current: a.current, poolMax: a.value }
            : {
                current: st.values[d.id]?.current,
                poolMax: st.values[d.id]?.poolMax,
              }
          : {}),
      };
      state.values[d.id] = row;
    }
    let base = derived + (row.adjustment ?? 0);
    if (d.round !== "none") base = Math[d.round](base / d.step) * d.step;
    const clamp = (value) =>
      Math.min(d.max ?? Infinity, Math.max(d.min ?? -Infinity, value));
    base = clamp(base);
    if (a) row.modifier = desired.get(d.id) - base;
    const value = { base, effective: clamp(base + (row.modifier ?? 0)) };
    visiting.delete(d.id);
    calibrated.set(d.id, value);
    return value;
  }
  next.definitions.forEach(calibrate);
  const final = evaluate(next, state, native);
  for (const a of source.attributes) {
    const d = targets.get(a.key);
    if (!d) continue;
    if (Math.abs(final[d.id].effective - desired.get(d.id)) > 1e-7)
      throw Error(
        `${a.name}: destination limits prevent preserving the source value.`,
      );
    if (d.kind === "pool") {
      state.values[d.id].current = final[d.id].current;
      state.values[d.id].poolMax = final[d.id].effective;
    }
    state.sourceHistory[`${source.format}:${a.key}`] = {
      sourceValue: a.value,
      appliedBase: a.value,
    };
    changes.push(
      `Set ${d.name} to ${final[d.id].effective}${d.kind === "pool" ? ` (current ${state.values[d.id].current})` : ""}.`,
    );
  }
  for (const s of source.skills) {
    const d = targets.get(s.key);
    if (!d || d.kind !== "score") continue;
    let r = match(records, { ...s, mode: "" }).record;
    if (!r && s.specialization)
      r = match(records, {
        ...s,
        id: "",
        name: `${s.name} (${s.specialization})`,
        specialization: "",
        mode: "",
      }).record;
    if (
      !r ||
      r.entry.otf ||
      d.replaces.length ||
      Number(r.entry.import ?? r.entry.level) !== s.level
    ) {
      changes.push(
        `${s.name}: not linked; ${!r ? "no unique matching skill" : r.entry.otf ? "skill uses a GGA formula" : d.replaces.length ? "destination restricts the original skill basis" : "imported level differs: GGA " + (r.entry.import ?? r.entry.level) + ", file " + s.level}. Review manually.`,
      );
      continue;
    }
    const existing = state.assignments.find(
      (a) => match(records, a.ref).record === r,
    );
    if (existing && !existing.sourceImport) {
      changes.push(`${s.name}: existing manual assignment retained.`);
      continue;
    }
    state.assignments = state.assignments.filter(
      (a) => match(records, a.ref).record !== r,
    );
    state.assignments.push({
      ref: clone(r.ref),
      target: d.id,
      source: d.id,
      anchor: source.attributes.find((a) => a.key === s.key).value,
      sourceImport: `${source.format}:${s.key}`,
    });
    changes.push(
      `Link ${s.name} to ${d.abbr}; exported basis is already included in skill level ${s.level}.`,
    );
  }
  validateState(state, next);
  return { config: next, state, changes, conversion, conflicts };
}

// Evaluate the shared change on supplied world and synthetic-token actors before writing.
export function definitionImpact(beforeConfig, afterConfig, characters) {
  const changed = beforeConfig.definitions
    .filter((d) => {
      const next = afterConfig.definitions.find((n) => n.id === d.id);
      return (
        next && (next.formula !== d.formula || next.parentMode !== d.parentMode)
      );
    })
    .map((d) => d.id);
  if (!changed.length) return { changed, characters: [] };
  const impacts = [];
  for (const c of characters) {
    let before, after;
    try {
      before = evaluate(beforeConfig, c.state, c.native);
      after = evaluate(afterConfig, c.nextState ?? c.state, c.native);
    } catch (error) {
      throw Error(
        `${c.name}: shared formula change cannot be applied: ${error.message}`,
      );
    }
    const differences = Object.values(after)
      .filter(
        (v) =>
          v.enabled &&
          before[v.id] &&
          (v.effective !== before[v.id].effective ||
            v.current !== before[v.id].current),
      )
      .map(
        (v) =>
          `${v.name}: ${before[v.id].effective} -> ${v.effective}${v.kind === "pool" ? `; current ${before[v.id].current} -> ${v.current}` : ""}`,
      );
    const uses = changed.filter(
      (id) => before[id]?.enabled || after[id]?.enabled,
    );
    if (uses.length || differences.length)
      impacts.push({ name: c.name, differences, uses });
  }
  return { changed, characters: impacts };
}

// Recalibrate in dependency order while retaining modifiers and pool expenditure.
export function preserveTotals(beforeConfig, afterConfig, st, native) {
  const before = evaluate(beforeConfig, st, native),
    next = clone(st);
  const visited = new Set();
  function visit(d) {
    if (visited.has(d.id)) return;
    visited.add(d.id);
    if (d.formula)
      expression(d.formula, (key) => {
        const parent = afterConfig.definitions.find(
          (p) => p.id === key || p.abbr === key || p.nativeTarget === key,
        );
        if (parent) visit(parent);
        return 10;
      });
    if (!before[d.id]) return;
    const now = evaluate(afterConfig, next, native)[d.id];
    const row = (next.values[d.id] ??= {});
    row.adjustment = (row.adjustment ?? 0) + before[d.id].base - now.base;
    if (d.kind === "pool") {
      row.current = before[d.id].current;
      row.poolMax = before[d.id].effective;
    }
  }
  validate(afterConfig);
  afterConfig.definitions.forEach(visit);
  const final = evaluate(afterConfig, next, native);
  for (const [id, value] of Object.entries(before)) {
    if (
      final[id] &&
      (Math.abs(final[id].effective - value.effective) > 1e-7 ||
        final[id].current !== value.current)
    )
      throw Error(
        `${value.name}: limits or rounding prevent preserving its total.`,
      );
  }
  return next;
}
