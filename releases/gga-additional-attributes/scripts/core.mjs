export const ID = "gga-additional-attributes";
export const VERSION = 1;
export const clone = (x) => JSON.parse(JSON.stringify(x));
export const nativeIds = [
  "ST",
  "DX",
  "IQ",
  "HT",
  "Will",
  "Per",
  "QN",
  "HP",
  "FP",
  "QP",
  "BasicSpeed",
  "BasicMove",
  "BasicLift",
  "Dodge",
  "FrightCheck",
  "Vision",
  "Hearing",
  "TasteSmell",
  "Touch",
];
export const freshState = () => ({ values: {}, assignments: [], links: [] });
export const freshConfig = () => ({ definitions: [], defaults: [] });
export const number = (v, label = "Value") => {
  if (
    v === "" ||
    v == null ||
    typeof v === "boolean" ||
    !Number.isFinite(Number(v))
  )
    throw Error(`${label} must be a finite number.`);
  return Number(v);
};
export function definition(
  id = "attr_" + Math.random().toString(36).slice(2, 10),
) {
  return {
    id,
    name: "New attribute",
    abbr: "NEW",
    description: "",
    reference: "",
    kind: "score",
    start: 10,
    formula: "",
    parentMode: "base",
    step: 1,
    round: "none",
    min: null,
    max: null,
    cost: 0,
    costBelow: 0,
    replaces: [],
    nativeTarget: "",
    poolPolicy: "spent",
  };
}

// A deliberately small arithmetic grammar.  No eval, property access, or code execution.
export function expression(source, resolve = () => 10) {
  const text = String(source).trim();
  if (!text || text.length > 500)
    throw Error("Enter a formula of at most 500 characters.");
  const tokens =
    text.match(/(?:\d+(?:\.\d*)?|\.\d+)|[A-Za-z_][A-Za-z0-9_]*|[()+\-*/%,]/g) ??
    [];
  if (tokens.join("") !== text.replace(/\s/g, ""))
    throw Error("Formula contains unsupported characters.");
  let i = 0;
  const deps = new Set();
  const functions = {
    floor: Math.floor,
    ceil: Math.ceil,
    round: Math.round,
    min: Math.min,
    max: Math.max,
    abs: Math.abs,
  };
  function atom() {
    const t = tokens[i++];
    if (t === "+" || t === "-") return (t === "-" ? -1 : 1) * atom();
    if (t === "(") {
      const n = sum();
      if (tokens[i++] !== ")") throw Error("Missing closing parenthesis.");
      return n;
    }
    if (/^(?:\d|\.)/.test(t ?? "")) return Number(t);
    if (/^[A-Za-z_]/.test(t ?? "")) {
      if (tokens[i] === "(") {
        if (!Object.hasOwn(functions, t)) throw Error(`Unknown function: ${t}`);
        i++;
        const args = [sum()];
        while (tokens[i] === ",") {
          i++;
          args.push(sum());
        }
        if (tokens[i++] !== ")") throw Error("Missing closing parenthesis.");
        if (!["min", "max"].includes(t) && args.length !== 1)
          throw Error(`${t} needs one argument.`);
        return functions[t](...args);
      }
      deps.add(t);
      return number(resolve(t), t);
    }
    throw Error("Expected a number, attribute, or parenthesis.");
  }
  function product() {
    let n = atom();
    while (["*", "/", "%"].includes(tokens[i])) {
      const op = tokens[i++],
        r = atom();
      n = op === "*" ? n * r : op === "/" ? n / r : n % r;
    }
    return n;
  }
  function sum() {
    let n = product();
    while (["+", "-"].includes(tokens[i])) {
      const op = tokens[i++],
        r = product();
      n = op === "+" ? n + r : n - r;
    }
    return n;
  }
  const value = sum();
  if (i !== tokens.length) throw Error("Unexpected text in formula.");
  if (!Number.isFinite(value))
    throw Error(
      "Formula produced an invalid value (possibly division by zero).",
    );
  return { value, dependencies: [...deps] };
}
export function validate(config) {
  if (
    !config ||
    !Array.isArray(config.definitions) ||
    config.definitions.length > 100
  )
    throw Error("Configuration needs up to 100 definitions.");
  const ids = new Set(),
    abbreviations = new Set(),
    targets = new Set();
  for (const d of config.definitions) {
    if (
      !/^[A-Za-z_][A-Za-z0-9_]{0,63}$/.test(d.id) ||
      Object.hasOwn(Object.prototype, d.id) ||
      ["min", "max", "floor", "ceil", "round", "abs"].includes(d.id) ||
      nativeIds.includes(d.id) ||
      ids.has(d.id)
    )
      throw Error(`Invalid or duplicate identifier: ${d.id}`);
    ids.add(d.id);
    if (d.defaultEnabled != null && typeof d.defaultEnabled !== "boolean")
      throw Error("Default enabled must be true or false.");
    if (
      !d.name?.trim() ||
      d.name.length > 120 ||
      /[<>\[\]]/.test(d.name) ||
      !/^[A-Za-z][A-Za-z0-9_]{0,19}$/.test(d.abbr)
    )
      throw Error(
        "Give each attribute a plain-text name and a short alphanumeric abbreviation.",
      );
    const abbr = d.abbr.toUpperCase();
    if (
      abbreviations.has(abbr) ||
      (nativeIds.some((n) => n.toUpperCase() === abbr) &&
        d.nativeTarget?.toUpperCase() !== abbr)
    )
      throw Error(`Duplicate or reserved abbreviation: ${d.abbr}`);
    abbreviations.add(abbr);
    if (
      !["score", "pool", "number"].includes(d.kind) ||
      !["base", "effective"].includes(d.parentMode) ||
      !["none", "floor", "ceil", "round"].includes(d.round) ||
      !["spent", "current", "percent"].includes(d.poolPolicy)
    )
      throw Error(`Invalid options for ${d.name}.`);
    for (const k of ["start", "step", "cost", "costBelow"])
      number(d[k], `${d.name}: ${k}`);
    if (d.step <= 0 || d.cost < 0 || d.costBelow < 0)
      throw Error("Increments must be positive and costs cannot be negative.");
    for (const k of ["min", "max"]) if (d[k] != null) number(d[k], k);
    if (d.min != null && d.max != null && d.min > d.max)
      throw Error("Minimum exceeds maximum.");
    if (
      !Array.isArray(d.replaces) ||
      d.replaces.some((x) => !nativeIds.includes(x))
    )
      throw Error("Unknown replacement attribute.");
    if (d.nativeTarget) {
      if (
        !["Will", "Per", "QN"].includes(d.nativeTarget) ||
        targets.has(d.nativeTarget)
      )
        throw Error(
          "Native overrides support one definition per Will, Per, or QN.",
        );
      if (d.kind !== "score")
        throw Error("Native score overrides must be rollable scores.");
      targets.add(d.nativeTarget);
    }
  }
  const aliases = new Map(
    config.definitions.flatMap((d) => [
      [d.id, d],
      [d.abbr, d],
    ]),
  );
  const visiting = new Set(),
    done = new Set();
  function visit(d) {
    if (visiting.has(d.id))
      throw Error(`Circular dependency involving ${d.name}.`);
    if (done.has(d.id)) return;
    visiting.add(d.id);
    if (d.formula)
      for (const dep of expression(d.formula, () => 11).dependencies) {
        // Native identifiers can be redirected; include those edges in cycle checking.
        const parent =
          config.definitions.find((p) => p.nativeTarget === dep) ??
          aliases.get(dep);
        if (parent) visit(parent);
        else if (!nativeIds.includes(dep))
          throw Error(`Unknown parent: ${dep}`);
      }
    visiting.delete(d.id);
    done.add(d.id);
  }
  config.definitions.forEach(visit);
  if (!Array.isArray(config.defaults ?? []))
    throw Error("Default assignments must be a list.");
  for (const rule of config.defaults ?? [])
    if (
      !rule.name ||
      !["skills", "spells"].includes(rule.kind) ||
      !config.definitions.some(
        (d) => d.id === rule.target && d.kind === "score",
      )
    )
      throw Error("Invalid default skill assignment.");
  return config;
}
export function validateState(state, config) {
  if (
    !state ||
    !state.values ||
    !Array.isArray(state.assignments) ||
    !Array.isArray(state.links)
  )
    throw Error("Invalid character configuration.");
  const valid = new Set([...nativeIds, ...config.definitions.map((d) => d.id)]);
  for (const [id, v] of Object.entries(state.values)) {
    const d = config.definitions.find((d) => d.id === id);
    if (!d) throw Error(`Unknown character attribute: ${id}`);
    for (const k of ["adjustment", "modifier"]) number(v[k] ?? 0, k);
    if (v.enabled != null && typeof v.enabled !== "boolean")
      throw Error("Enabled must be true or false.");
    if (
      Math.abs(
        (v.adjustment ?? 0) / d.step - Math.round((v.adjustment ?? 0) / d.step),
      ) > 1e-7
    )
      throw Error(`${d.name} adjustments must use increments of ${d.step}.`);
    if (v.current != null) number(v.current, "Current pool");
    if (v.poolMax != null) number(v.poolMax, "Previous pool maximum");
  }
  for (const a of state.assignments) {
    if (
      !a.ref ||
      !["skills", "spells"].includes(a.ref.kind) ||
      !a.ref.name ||
      (a.target && !valid.has(a.target))
    )
      throw Error("Invalid skill assignment.");
    if (
      a.target &&
      config.definitions.some((d) => d.id === a.target && d.kind !== "score")
    )
      throw Error("Skills must use a rollable attribute.");
    if (a.source && !valid.has(a.source))
      throw Error("Unknown original skill basis.");
    if (a.anchor != null) number(a.anchor, "Imported basis value");
  }
  for (const l of state.links)
    if (
      !l.ref ||
      !["melee", "ranged"].includes(l.ref.kind) ||
      !l.skill ||
      !["skills", "spells"].includes(l.skill.kind)
    )
      throw Error("Invalid attack link.");
  return state;
}
export function poolCurrent(current, oldMax, newMax, policy = "spent") {
  if (current == null) return newMax;
  if (oldMax == null || oldMax === newMax) return Math.min(current, newMax);
  if (policy === "current") return Math.min(current, newMax);
  if (policy === "percent")
    return Math.min(newMax, oldMax > 0 ? (current / oldMax) * newMax : current);
  return Math.min(newMax, newMax - (oldMax - current));
}
export function evaluate(config, state, natives, baseline) {
  validate(config);
  validateState(state, config);
  const result = {},
    visiting = new Set(),
    aliases = new Map(
      config.definitions.flatMap((d) => [
        [d.id, d],
        [d.abbr, d],
      ]),
    );
  function calc(d) {
    if (result[d.id]) return result[d.id];
    if (
      baseline &&
      (d.kind === "pool" || d.nativeTarget || !baseline[d.id].enabled)
    )
      return (result[d.id] = baseline[d.id]);
    if (visiting.has(d.id)) throw Error("Circular dependency.");
    visiting.add(d.id);
    const s = state.values[d.id] ?? {},
      enabled = s.enabled ?? d.defaultEnabled ?? true;
    const derived = d.formula
      ? expression(d.formula, (key) => {
          const parent =
            config.definitions.find((p) => p.nativeTarget === key) ??
            aliases.get(key);
          if (parent) {
            const p = calc(parent);
            if (!p.enabled && enabled)
              throw Error(`${d.name} depends on disabled ${parent.name}.`);
            return p[d.parentMode];
          }
          if (!natives[key]) throw Error(`No value available for ${key}.`);
          return natives[key][d.parentMode];
        }).value
      : number(d.start);
    let base = derived + number(s.adjustment ?? 0);
    if (d.round !== "none") base = Math[d.round](base / d.step) * d.step;
    const clamp = (v) =>
      Math.min(d.max ?? Infinity, Math.max(d.min ?? -Infinity, v));
    base = clamp(base);
    const effective = clamp(base + number(s.modifier ?? 0));
    const points =
      ((s.adjustment ?? 0) / d.step) *
      ((s.adjustment ?? 0) >= 0 ? d.cost : d.costBelow);
    const v = {
      id: d.id,
      abbr: d.abbr,
      name: d.name,
      kind: d.kind,
      derived,
      base,
      effective,
      enabled,
      points,
      adjustment: s.adjustment ?? 0,
      modifier: s.modifier ?? 0,
    };
    if (d.kind === "pool")
      v.current = poolCurrent(s.current, s.poolMax, effective, d.poolPolicy);
    visiting.delete(d.id);
    return (result[d.id] = v);
  }
  config.definitions.forEach(calc);
  return result;
}
export function flatten(tree, kind, prefix = "") {
  const out = [];
  for (const [k, e] of Object.entries(tree ?? {})) {
    if (!e || typeof e !== "object") continue;
    const path = prefix ? `${prefix}.${k}` : k;
    out.push({
      entry: e,
      path,
      kind,
      ref: {
        kind,
        id: e.uuid || e.itemid || "",
        name: String(e.name ?? ""),
        mode: String(e.mode ?? ""),
        specialization: String(e.specialization ?? ""),
      },
    });
    for (const key of ["contains", "collapsed"])
      out.push(...flatten(e[key], kind, `${path}.${key}`));
  }
  return out;
}
export function match(records, ref) {
  if (!ref) return { record: null, reason: "Missing reference" };
  const compatible = records.filter((r) => r.kind === ref.kind);
  let matches = ref.id ? compatible.filter((r) => r.ref.id === ref.id) : [];
  if (!matches.length && ref.kind === "melee") {
    const mode = String(ref.mode ?? "");
    const same = compatible.filter(
      (r) =>
        r.ref.name === ref.name &&
        r.ref.specialization === (ref.specialization ?? ""),
    );
    const exact = same.filter((r) => r.ref.mode === mode);
    const base = mode.replace(/ \[.+\]$/s, "");
    const legacy = ref.modeVersion !== 2 && !base.endsWith("†");
    // In 0.18.28 GCS usage notes moved off the label and † distinguishes
    // two-handed modes. Never choose a split usage by its array position.
    const alternatives = same.filter((r) => {
      const value = r.ref.mode;
      if (legacy && value === base + "†") return true;
      if (mode !== base) return !exact.length && value === base;
      return (
        !exact.length &&
        value !== mode &&
        value.endsWith("]") &&
        (value.startsWith(base + " [") ||
          (legacy && value.startsWith(base + "† [")))
      );
    });
    matches = [...exact, ...alternatives];
  }
  if (!matches.length)
    matches = compatible.filter(
      (r) =>
        r.ref.name === ref.name &&
        r.ref.mode === (ref.mode ?? "") &&
        r.ref.specialization === (ref.specialization ?? ""),
    );
  return matches.length === 1
    ? { record: matches[0] }
    : {
        record: null,
        reason: matches.length ? "Ambiguous match" : "Not found",
      };
}
export function basis(text) {
  const m = String(text ?? "")
    .trim()
    .match(/^([A-Za-z_][A-Za-z0-9_]*?)(?:\s*([+-])\s*(\d+(?:\.\d+)?))?$/);
  return m
    ? {
        attribute: m[1],
        relative: m[2] ? Number(m[3]) * (m[2] === "-" ? -1 : 1) : 0,
      }
    : null;
}
export function effectiveAssignments(config, state, records) {
  const explicit = new Map();
  for (const a of state.assignments) {
    const m = match(records, a.ref);
    if (m.record) explicit.set(m.record, a);
  }
  for (const r of records)
    if (!explicit.has(r)) {
      const rule = (config.defaults ?? []).find(
        (x) => x.kind === r.kind && x.name === r.ref.name,
      );
      if (rule) explicit.set(r, { ref: r.ref, target: rule.target });
    }
  return explicit;
}
export function envelope(config, characters = [], scope = "campaign") {
  return {
    format: ID,
    schemaVersion: VERSION,
    exportedAt: new Date().toISOString(),
    ruleset: "GURPS 4e",
    scope,
    config: clone(config),
    characters: clone(characters),
  };
}
export function parseBackup(text) {
  if (text.length > 5_000_000) throw Error("Backup exceeds the 5 MB limit.");
  const data = JSON.parse(text, (key, value) => {
    if (["__proto__", "prototype", "constructor"].includes(key))
      throw Error("Unsafe JSON key.");
    return value;
  });
  if (
    data.format !== ID ||
    data.schemaVersion !== VERSION ||
    !["campaign", "character", "complete"].includes(data.scope)
  )
    throw Error("Unsupported backup format or version.");
  validate(data.config);
  if (!Array.isArray(data.characters) || data.characters.length > 10000)
    throw Error("Invalid character list.");
  data.characters.forEach((c) => {
    if (typeof c.name !== "string") throw Error("Character needs a name.");
    validateState(c.state, data.config);
  });
  return data;
}
export function mergeConfig(current, incoming, mode = "merge") {
  if (mode === "replace") return clone(validate(incoming));
  const defs = new Map(current.definitions.map((d) => [d.id, d]));
  incoming.definitions.forEach((d) => defs.set(d.id, d));
  const defaults = new Map(
    (current.defaults ?? []).map((d) => [`${d.kind}:${d.name}`, d]),
  );
  (incoming.defaults ?? []).forEach((d) =>
    defaults.set(`${d.kind}:${d.name}`, d),
  );
  return clone(
    validate({
      definitions: [...defs.values()],
      defaults: [...defaults.values()],
    }),
  );
}
