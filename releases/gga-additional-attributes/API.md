# Integration API – version 1

Access the API after Foundry's `ready` hook:

```js
const api = game.modules.get("gga-additional-attributes")?.api;
if (api) {
  api.open({ actor, tab: "character" });
  const attributes = api.getAttributes(actor);
  // Keyed by stable identifier; each result includes enabled, name, abbr,
  // kind, derived, base, effective, adjustment, modifier, points,
  // and current for resource pools.
  const skills = api.listSkills(actor);
  const resolved = api.resolveSkill(actor, skills[0].ref);
  await api.rollAttribute(actor, "your_stable_identifier");
  await api.rollSkill(actor, skills[0].ref); // ordinary GGA roll
  await api.rollSkill(actor, skills[0].ref, "your_stable_identifier"); // float once
}
```

`getConfiguration()` and `getCharacterState(actor)` return copies. `saveCharacterState(actor, state)` validates and saves a complete character state, enforcing ownership and the GM's player-edit setting. `exportConfiguration()` returns a portable campaign JSON object (GM only).

Listen for changes:

```js
Hooks.on("gga-additional-attributes.changed", (actor) => {
  // Re-read module values; do not write to derived system fields.
});
Hooks.on("gga-additional-attributes.configurationChanged", (configuration) => {
  // Campaign definitions changed.
});
```

The API may not exist if the GGA adapter could not initialise. Check it before offering controls. The v0.1 adapter wraps GGA's `calculateDerivedValues` and `_applyItemBonuses` using libWrapper; an upstream change to those internals requires review. It restores its previous working-value edits before each preparation and applies new values before GGA recalculates item features.

Actor state is stored as a version-1 JSON string under `flags.gga-additional-attributes.state`, allowing atomic replacement without Foundry recursively retaining removed keys. Use the public API to read/write it. Backups carry `format`, `schemaVersion`, `ruleset`, `scope`, `config`, and `characters`. Do not use actor IDs as cross-world identifiers; the importer explicitly maps destinations.

The module never promises arbitrary sheet templates support its summary strip. A custom sheet can render the returned values directly. Do not apply the difference to a skill returned by `listSkills` or `resolveSkill`: it is already the effective working level.

## Resource and import integration (v2)

```js
const pools = api.getPools(actor); // enabled resource pools, copied
await api.adjustPool(actor, pools[0].id, -2); // spend two
await api.adjustPool(actor, pools[0].id, +1); // recover one, capped at maximum
api.reviewSource(actor, originalGcsText); // GM: queue/open review, never auto-apply
```

`adjustPool` returns the updated attribute result and enforces ownership and player-edit permission. Negative current values are allowed. Operations queue per actor within this client; simultaneous changes from different clients can race. Use stable IDs rather than abbreviations. Existing methods remain compatible. `reviewSource` returns false when no additional attributes are found or access is unavailable; malformed/unsupported sources throw.

`gga-additional-attributes.imported` receives an array of changed actors after a module import or its undo completes. Re-read values at that point. The configuration-change hook can occur before actor flags finish updating; do not treat it as the completion of an import.

## Temporary modifiers (rc.14)

The API now advertises temporaryModifiers. The synchronous gga-additional-attributes.temporaryModifiers hook receives the actor and three maps on its second argument. Supply finite numeric changes keyed by definition ID in related (before dependent scores and skill reassignment) or direct (display and direct rolls only). The native map holds changes to effective native inputs. No maps or derived changes are written to character state. Pools and native replacements use the original evaluation. If a temporary change makes a formula invalid, normal scores are used and the console records the error.

## Temporary pool limits (rc.15)

The API advertises temporaryPools. The temporaryModifiers hook accepts a pools map keyed by stable ID. Each value is a signed integer delta. Pool results expose permanentMax, effective and current. A nonzero request also returns temporaryMax, the applied delta after limits. Only permanentMax is used for the saved poolMax. An optional temporaryOverflow marker preserves earned excess points until spent or permanently resized.
