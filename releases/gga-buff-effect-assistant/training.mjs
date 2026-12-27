// Compare the source calculation with the imported result. Never execute
// a character's expressions or infer training solely from the final dice.
export function convertAdds([dice, adds]) {
  if (adds < 4) return [dice, adds];
  const pairs = Math.floor(adds / 7),
    one = Number(adds % 7 >= 4);
  return [dice + pairs * 2 + one, adds - pairs * 7 - one * 4];
}
export function trainingMatch(base, parsed, flat, per) {
  if (
    !base ||
    !parsed ||
    !Number.isSafeInteger(flat) ||
    !Number.isInteger(per) ||
    per < 1 ||
    per > 99
  )
    return;
  const original = [base[0], base[1] + flat + base[0] * per];
  const same = (pair) => pair[0] === parsed[0] && pair[1] === parsed[1];
  if (same(original)) return { per, training: { flat, per, convert: false } };
  if (same(convertAdds(original)))
    return { per, training: { flat, per, convert: true } };
}
export function validTraining(rule, row, base) {
  const t = rule.training;
  if (!t) return base?.[0] === row.parsed[0];
  if (
    typeof t.convert !== "boolean" ||
    rule.reviewedDamage !== row.a.damage ||
    t.per !== rule.perDie
  )
    return false;
  return (
    trainingMatch(base, row.parsed, t.flat, t.per)?.training.convert ===
    t.convert
  );
}
const norm = (x) =>
  String(x ?? "")
    .toLowerCase()
    .trim();
export function gcsTraining(source) {
  const bonuses = [],
    skills = new Map();
  function visit(items, isSkill = false) {
    if (!Array.isArray(items)) return;
    for (const item of items) {
      if (item.disabled) continue;
      if (isSkill && item.calc?.level) {
        const key = norm(item.name);
        skills.set(key, skills.has(key) ? null : item.calc);
      }
      for (const f of item.features || []) {
        if (
          f.type === "weapon_bonus" &&
          f.per_die &&
          f.selection_type === "weapons_with_required_skill" &&
          f.name?.compare === "is"
        )
          bonuses.push(f);
      }
      visit(item.children, isSkill);
    }
  }
  visit(source.traits);
  visit(source.advantages);
  visit(source.skills, true);
  return (weapon, parsed, base) => {
    const defaults =
      weapon.defaults?.filter(
        (d) =>
          d.type === "skill" &&
          d.name &&
          !d.specialization &&
          Number(d.modifier || 0) === 0,
      ) || [];
    const matched = bonuses.filter((f) =>
      defaults.some((d) => norm(d.name) === norm(f.name.qualifier)),
    );
    if (!matched.length) return null;
    if (matched.length !== 1) return false;
    const f = matched[0],
      skill = skills.get(norm(f.name.qualifier));
    if (
      !skill ||
      skill.level !== weapon.calc.level ||
      f.per_level ||
      Object.keys(f).some(
        (k) =>
          ![
            "name",
            "level",
            "type",
            "selection_type",
            "amount",
            "per_die",
          ].includes(k),
      )
    )
      return false;
    const rel = /^DX([+-]\d+)?$/i.exec(skill.rsl || "");
    if (
      f.level &&
      (!Number.isInteger(f.level.qualifier ?? 0) ||
        !rel ||
        f.level.compare !== "at_least" ||
        Number(rel[1] || 0) < Number(f.level.qualifier || 0))
    )
      return false;
    const flat = String(weapon.damage.base ?? "0");
    if (!/^[+-]?\d+$/.test(flat) || weapon.damage.modifier_per_die)
      return false;
    return trainingMatch(base, parsed, Number(flat), f.amount) || false;
  };
}
