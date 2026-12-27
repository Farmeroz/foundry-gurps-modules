# GGA Additional Attributes | 0.1.1 (Beta)

[Foundry installation manifest](https://raw.githubusercontent.com/Farmeroz/foundry-gurps-modules/main/releases/gga-additional-attributes/module.json)

**Public beta for GURPS 4e.** Back up your world first. In Foundry Setup, open **Add-on Modules**, choose **Install Module** and paste the [manifest URL](https://raw.githubusercontent.com/Farmeroz/foundry-gurps-modules/main/releases/gga-additional-attributes/module.json) into **Manifest URL**. Enable libWrapper and the module in Manage Modules.

Use [Buff & Effect Assistant](https://github.com/Farmeroz/foundry-gurps-modules/tree/main/releases/gga-buff-effect-assistant) on Foundry v14 and GGA 0.18.28 for the optional integration. 

## Buff & Effect Assistant

This update supports temporary custom scores and pool limits. The assistant is optional for ordinary use.

For a GGA tracker, choose **Maximum tracker** in the wand, then choose the exact tracker name, such as ER (Magic). In an extra row use **Maximum tracker: ER (Magic)**. Casting Assistant reads the same tracker. Names ignore case and surrounding spaces. Each actor needs one uniquely named tracker with a positive starting maximum. Reordering trackers is fine. After renaming one, update its presets. Armour and shield condition trackers, damage trackers and threshold tallies are excluded.

For an Additional Attributes pool, install the rc.15 companion. Choose **Maximum** followed by the pool name and abbreviation in the wand. Presets use the definition ID and survive renames. Pool definition limits still apply. A temporarily larger pool starts with its existing points, even when the permanent resizing policy preserves the percentage or number spent.

Choose a signed whole number. A temporary change to capacity never fills or drains the reserve. The effects manager shows the current points and limit. If a bonus ends while points exceed the normal maximum, those points remain. Additional Attributes lets you spend them down without losing the difference. GGA's native tracker buttons can clamp an over-limit balance on the next edit when maximum enforcement is on. Check the balance before using those buttons. Pause temporary effects before editing a permanent tracker limit or reimporting a character.

**Live check** — Start with ER (Magic) at 7/10. Apply +4 to its maximum and check for 7/14 in GGA and Casting Assistant. Spend 3 points. End the effect and check for 4/10. Repeat on a custom pool and test a penalty. Confirm that an unrelated tally stays unchanged.

## Campaign setup

Create custom attributes and derived secondary characteristics for **GURPS 4e Game Aid**. Configure a campaign visually, give individual characters their own values and skill assignments, and transport the configuration as JSON.


## Install this prerelease

1. Close the Foundry world.
2. Extract the runtime ZIP into your Foundry user-data `Data/modules` directory. The resulting path must be `Data/modules/gga-additional-attributes/module.json`.
3. Start the world and enable **libWrapper** and **GGA Additional Attributes** in Manage Modules.
4. Open **Configure Settings → GGA Additional Attributes → Open campaign designer**, use the token control, or enter `/attributes` in chat.


You can also right-click an owned character in the **Actors sidebar → Additional Attributes**, or right-click its canvas token and click the **Additional Attributes** icon in the token HUD. Upgrade by replacing the existing module folder while the world is closed, then reload the browser. Existing configuration is retained.

## Campaign designer

Create independent attributes or child characteristics. Each has a stable identifier, display name, abbreviation, behaviour, cost, and permitted purchase increment. Choose **Rollable score**, **Resource pool**, or **Numerical characteristic**.

The guided derivation controls select a parent, multiplier, and offset. The advanced formula field supports multiple parents, arithmetic, parentheses, and `min`, `max`, `floor`, `ceil`, `round`, and `abs`. It cannot run JavaScript. References to custom abbreviations are converted to stable identifiers on Apply. Renaming a saved attribute therefore preserves its children.

Existing numerical parents include ST, DX, IQ, HT, Will, Per, QN, HP, FP, QP, Basic Speed, Basic Move, Basic Lift, Dodge, Fright Check, and senses where GGA supplies them. Use the names offered by the parent dropdown in formulas. Basic Lift retains the units of the GGA field. Thrust/swing dice expressions and individual weapon defences are not numeric parent attributes.

Choose whether a child follows its parent's **base** or **effective** value. Purchased adjustments and temporary modifiers remain separate. Enabled children require enabled parents. Circular dependencies and unknown parents are rejected.

The Presence/Resolve example is illustrative campaign content, including its prices. It is not a published GURPS template.

## Character panel

Select a character, set purchased adjustments and temporary modifiers, and preview skill/spell assignments. Apply commits the draft; Cancel discards it. Undo restores the last successful edit in this session where doing so would keep the configuration valid.

For ordinary skills the adjustment is the difference between the new and original governing attributes. Native item bonuses to the former attribute are removed from the reassignment calculation; independent skill bonuses remain. Imported skill levels are retained. Each preparation starts from GGA's original working values, preventing repeated adjustments.

Select several skills to assign them together. GMs can save exact skill/spell names as campaign defaults. An explicit character selection of **Original basis** opts out of a campaign default. A definition's allowed replacement list restricts its eligible original bases; an empty list permits any base.

The advanced Basis controls specify an original attribute and, if necessary, its value used by the import. Use them for custom imports or verified defaults. The separate **One-off roll basis** selector floats a roll without changing its permanent assignment. Rolls go through GGA and retain its modifier bucket and roll visibility behaviour.

Resource pools offer three policies when their maximum changes: preserve amount spent, preserve current amount, or preserve percentage remaining. Current amounts may go below zero. No recovery, expenditure, or threshold rules are imposed automatically. Point costs are displayed separately and are **not added to the imported GGA character total**.

## Sheet and combat integration

Supported actor-sheet roots receive a compact button and optional score summary. Working skill levels are adjusted at the actor level, so other sheets can read them. The independent panel remains available through `/attributes` if a sheet does not expose a compatible render hook. See API.md for custom sheets and modules.

Map fixed imported attacks explicitly to their skills. The module adjusts their working levels and preserves existing Parry/Block offsets and suffixes. Formula-driven attacks remain under GGA's calculation and consume the adjusted skill level. Do not infer links solely from similarly named attacks.

Native overrides are deliberately explicit: this prerelease can override the working **Will, Per, or existing QN** score. This does not replace the derivations of their native children (such as Fright Check or senses). Create/configure the desired child separately. HP/FP maxima, movement, damage, and the other native derived mechanisms remain under GGA control. They can still serve as parents of new characteristics.

## Backups and transport

- **Campaign configuration:** definitions, derivations, pricing, display order, and default assignments.
- **Selected character:** those definitions plus the selected character's module values, assignments, and attack links. Current resource amounts are optional.
- **Complete module backup:** campaign configuration and all world actors and existing unlinked scene tokens' module data. During restore, map each entry explicitly to a destination world actor; restoring a synthetic token to itself is currently available through session import undo.

Import is GM-only. Review definition changes and choose Merge or Replace. Merge retains unrelated definitions and incoming definitions win matching identifiers. Replace removes definitions absent from the file. Map each imported character to a destination or skip it. Character imports replace that destination's module data; they do not replace the actor itself.

Stable skill IDs are matched first; exact name, kind, mode, and specialisation provide the portable fallback. Ambiguous or missing entries remain unresolved and are listed for explicit rebinding. Nothing is silently matched to the first similarly named skill. In-use definitions cannot be removed unless the resulting character configuration remains valid.

The import view offers a complete backup before writing. The entire planned configuration is validated first. If a write fails, the importer attempts to restore the pre-import configuration and actor data. Retain the downloaded backup for recovery after a disconnected session or interrupted server.

## Boundaries to test

- Formula-driven skills are reported and left to their GGA formulas.
- Techniques and skill-to-skill defaults are not reconstructed from points. Provide a verified attribute basis/anchor or leave them unchanged.
- Distinct skill entries with identical names can be assigned separately by ID, but panel rolls require distinct names to avoid GGA's name-based roll lookup choosing another entry.
- Custom abbreviations are available through the panel/API; this release does not extend GGA's textual OTF parser to recognise arbitrary new `[ATTRIBUTE]` tokens.
- General Active Effect authoring, automatic resource costs/recovery, and character-builder point recalculation are outside this release.
- UI controls have automated DOM coverage. Visual review on live Foundry sheets and compatibility with the other Farmeroz modules remain in the acceptance checklist.

## GURPS 4e references

**Basic Set, pp. B15–17:** secondary characteristics. **B172:** using skills with other attributes. **Power-Ups 9: Alternate Attributes:** campaign design. New attributes, permanent substitutions, and their prices are campaign choices; this module does not assert they are universally RAW.

GURPS is a trademark of Steve Jackson Games. This unofficial game aid is not endorsed by Steve Jackson Games.

## Development

Install development dependencies with `npm install`, then `npm test`. `node tools/serve-preview.mjs` opens the standalone UI harness at `http://127.0.0.1:8766`. It uses sample actors and is not a substitute for live Foundry testing. `npm run build` creates an installable ZIP that also includes the source, tests, and development tools. Tests include excerpts of GGA's MIT-licensed actor methods, with attribution in `tests/fixtures`.

### Creating attributes from a character

As GM, open Additional Attributes from the character. Above the character selector, use **Create attribute** or **Create secondary attribute**. This opens a new campaign definition directly. Enter its name and abbreviation; for secondary attributes, choose the **Parent** and derivation. Click **Apply changes**, then **Character** to set values and reassign skills. **Manage definitions** opens existing campaign definitions. Players can edit permitted character values, but campaign creation is GM-only.

## GCS and GCA source review (rc.7)

1. Import the character normally into GGA. For GCA, use the usual GGA-compatible export for that step.
2. Open Additional Attributes and select the destination world actor in **Character**.
3. Open **Backup & transfer**, then choose the original `.gcs` or native `.gca5` file under **Review additional attributes**.
4. Review each candidate: create a definition, map to an existing definition of the same kind, or skip. Inspect the change list and any unlinked skills.
5. Choose **Back up & apply reviewed attributes**. A complete module JSON backup downloads before changes are saved.

Supported GGA GCS imports now open a source review after the importer reports success (GM only). No changes apply until reviewed. If a draft or review is already open, finish it and open Attributes on the imported character to retrieve the queued review. The per-client automatic-review setting can be disabled. If the adapter is unavailable, use manual source review. GCA source review remains manual. It does not import the whole character or accept arbitrary GCA XML exports. Source mappings are retained in module backups. Skip leaves existing module data unchanged.

New definitions default to fixed-value snapshots. In rc.9, choose **Live formula from GCS** for a new definition, or **Convert existing definition to live formula** for a mapped one, to convert supported arithmetic and parent references. Unsupported formulas, missing parents, or cycles block that live choice; choose **Fixed value from file** or correct the mapping. Mapped definitions default to **Keep existing definition**. In rc.10, **Convert existing definition to live formula** changes the shared definition after an impact review. They are enabled only for the destination character. Source formula text and pool thresholds are retained in the description. Costs, native replacements, and threshold effects require campaign decisions. Converted formulas use effective parent values and a character adjustment that preserves the source total at import. This adjustment may include source bonuses, not just purchased levels. Set up child formulas there when live derivation is desired. Imported GCS reference-only attributes are numerical characteristics, not roll buttons. Native QN and QP abbreviations remain reserved; separate imported candidates receive available abbreviations (normally QN1/QP1) and do not silently override native values.

Skills link only when a unique ID/name match and the original imported level agree with the source. Existing manual assignments remain intact. Unmatched, formula-driven, or incompatible links are reported. The exported custom-attribute value is used as the anchor: the initial level stays unchanged and subsequent attribute changes apply their difference. Techniques, defaults and inferred attribute replacements are not reconstructed. Review links after external skill edits or reimports.

An explicitly exported pool current value wins. If the source lacks one, existing depletion follows the destination pool policy; a newly created pool starts full. Mapping updates that character's module value and modifiers. Campaign definition costs and formulas are retained when mapping existing definitions. New definitions have zero costs until reviewed.

Automated coverage includes source parsing, GCA namespaces, reimport identity, pool depletion, non-compounding skill adjustments, source-level mismatch handling, and rendered review controls. These are automated checks, not a live Foundry acceptance test.

### Guided review in rc.9

Use **Import GCS / GCA** on the Character tab, or open Backup & transfer. Select the destination directly in step 1, read the source in step 2, review each mapping and fixed/live choice in step 3, then apply in step 4. An import-complete message provides a View character button. Skipped entries retain existing data; unlinked skill warnings identify the specific reason. Fixed-value imports remain the default.

Supported GCS formulas include `$attribute` references, arithmetic, parentheses, and `floor`, `ceil`, `round`, `min`, `max`, and `abs`, including their `Math.` spellings. Referenced custom parents must be mapped or created in the same review. No JavaScript evaluation is used. Source threshold rules and GCA formulas remain descriptive only. After converting a child, change a parent temporarily and verify the intended derived behaviour in your world.

Character cards label live calculations and fixed bases. Temporary modifiers remain visible; purchased adjustments are under **Permanent adjustment**. The existing calculation disclosure explains the result. Point costs still do not update GGA's imported total.

### Existing-definition conversion in rc.10

For every mapped GCS attribute, **How it updates** is now visible. Keep existing definition is the default. Choose **Convert existing definition to live formula** to reuse the same ID, costs, mappings, and character references. A supported-formula message or specific conversion limitation appears beside the control.

The shared-change review lists active users of the changed definitions and changes to attribute and resource values, including dependent attributes. World actors and existing unlinked scene-token actors are evaluated. The destination follows the chosen file/local values. **Preserve existing totals for other characters** is enabled by default; it recalibrates other actors and dependent attributes while retaining temporary modifiers and current resources. Turn it off to retain their adjustments instead. Linked skills can then change. Future characters use the revised definition. Invalid calculations on another actor block the conversion. Review and tick the acknowledgement before applying; changing the mapping, mode, file, or destination clears it. A module backup is downloaded as before (including existing unlinked scene tokens).

Keeping a definition does not skip the destination character's imported value update. Choose Skip to leave that entry's stored values unchanged; dependent values may still respond to another converted definition. Reverting a shared formula through a campaign backup also changes its behaviour for token actors.

### Safer reimports and everyday controls in rc.11

Source history records the last file value per attribute. When a permanent local value differs, review shows the previous file value, current local value and incoming value, with **Keep local value** selected. **Use file value** replaces the permanent value. Existing temporary modifiers and pool expenditure are retained; a new pool can take its initial current amount from the file. Older imported records without history are explicitly shown as unknown and reviewed conservatively. Imported history travels with JSON backups.

**Undo last change** reverses a successful module import, including campaign changes and affected world/token character flags. It is session-only (up to ten operations), refuses to overwrite subsequent changes to affected data, and does not undo the original GGA character import. Keep the downloaded JSON backup for recovery after reloading. Failed writes attempt to restore the previous configuration and touched actors; incomplete recovery is reported.

Sheet pools display **current / maximum**, with labelled **Spend 1** and **Recover 1** buttons. Recovery caps at maximum; spending may go below zero. Controls use the host sheet's styling and native keyboard button behaviour. No automatic recovery timers or threshold penalties are imposed.

API version 2 adds `getPools`, `adjustPool`, and `reviewSource`, retaining version 1 methods. See API.md. Pool operations are queued per actor on one client; simultaneous writes from multiple clients are not a distributed transaction. Coordinate resource editing during play.

Automatic GCS review uses the GGA `ActorImporter.importActorFromGCS` method via libWrapper, checked against upstream source on 18 October 2026. Future GGA importer changes may require adapter updates. This is an integration check, not a claim of live browser verification.

### Returning from the designer

Manage definitions, Create attribute, and Create secondary attribute show a **Back to [character]** button above the designer. With unsaved edits, choose **Save & go back**, **Discard changes & go back**, or **Keep editing**. Invalid definitions remain open with the error shown, so you can correct them without losing the draft. The selected character is retained.
