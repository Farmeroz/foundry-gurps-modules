export const ID = "gga-initiative-assistant";
const attr = (name) => "@attributes." + name + ".value";
const dx = attr("DX"),
  ht = attr("HT");
const speed = "@basicspeed.value";
const aliases = new Map(
  ["ST", "DX", "IQ", "HT", "WILL", "PER"].map((k) => [k, attr(k)]),
);
aliases.set("BASIC SPEED", speed);
aliases.set("SPEED", speed);
export function baseExpression(draft) {
  if (draft.base === "sheet") return speed;
  const input = draft.expression?.trim();
  if (!input) throw Error("Enter a base formula.");
  return input.replace(
    /@[\w.]+|\bBasic\s+Speed\b|\b[A-Za-z_][\w]*\b/gi,
    (word) => {
      if (word.startsWith("@")) return word;
      const replacement = aliases.get(word.toUpperCase().replace(/\s+/g, " "));
      if (!replacement)
        throw Error(
          "Unknown attribute: " +
            word +
            ". Use an attribute name or a Foundry @path.",
        );
      return replacement;
    },
  );
}
export const adjustment = `${speed} - (${dx} + ${ht}) / 4`;
export const ties = dx + " / 10000 + 1d6 / 100000";
export const bonusTerms = ["ecs", "crb", "tact"]
  .map((k) => "@additionalresources." + k)
  .join(" + ");
export function splitSetting(raw) {
  const match = /^([^:]+?)(?::(\d))?$/.exec(raw);
  if (!match || !match[1].trim())
    throw Error(
      "Enter a roll formula. An optional :0 to :9 sets display precision.",
    );
  return { expression: match[1], decimals: Number(match[2] ?? 5) };
}
export function formula(draft) {
  if (draft.base === "custom") return draft.raw;
  const terms = ["(" + baseExpression(draft) + ")"];
  if (draft.carry && draft.base !== "sheet") terms.push("(" + adjustment + ")");
  if (draft.quick) terms.push(bonusTerms);
  terms.push(ties);
  return terms.join(" + ") + ":5";
}
export function bonuses(actor, api) {
  const has = (trait) => Boolean(api.findAdDisad(actor, trait));
  return {
    ecs: has("Enhanced Combat Sense") || has("Enhanced Time Sense") ? 10 : 0,
    crb: has("Combat Reflexes") ? 1 : 0,
    tact: api.findSkillSpell(actor, "Tactics", true, false) ? 1 : 0,
  };
}
export const usesBonuses = (expression) =>
  /@additionalresources\.(ecs|crb|tact)\b/.test(expression);
export function withBonuses(data, actor) {
  return {
    ...data,
    additionalresources: {
      ...data.additionalresources,
      ...bonuses(actor, GURPS),
    },
  };
}
export function requirePaths(expression, data) {
  for (const [, path] of expression.matchAll(/@([\w.]+)/g)) {
    const value = path.split(".").reduce((obj, key) => obj?.[key], data);
    if (value == null || value === "")
      throw Error("Missing roll data: @" + path);
  }
}
