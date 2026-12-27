# GGA – Buff & Effect Assistant | 0.1.1 (Beta)

[Foundry installation manifest](https://raw.githubusercontent.com/Farmeroz/foundry-gurps-modules/main/releases/gga-buff-effect-assistant/module.json)

**Public beta for GURPS 4e.** Back up your world first. In Foundry Setup, open **Add-on Modules**, choose **Install Module** and paste the [manifest URL](https://raw.githubusercontent.com/Farmeroz/foundry-gurps-modules/main/releases/gga-buff-effect-assistant/module.json) into **Manifest URL**. Enable libWrapper and the module in Manage Modules.

Requires **Foundry v14, GGA 0.18.28 and libWrapper**. Open the wand in Token Controls. Players can check **My effects** and roll from the sheet as usual.

[Download the four-page beta guide](https://raw.githubusercontent.com/Farmeroz/foundry-gurps-modules/main/releases/gga-buff-effect-assistant/GGA-Buff-Effect-Assistant-Beta-1-Guide.pdf) | [Catalogue and install links](https://github.com/Farmeroz/foundry-gurps-modules#public-betas) | [Report an issue](https://github.com/Farmeroz/foundry-gurps-modules/issues)

## Optional companions

The first three builds were updated for this beta. The other four work at their existing versions. Choose only the integrations you use. Keep a GM connected for spell synchronisation and automatic use counting.

| Companion | Version | Interaction |
| --- | --- | --- |
| [Additional Attributes](https://github.com/Farmeroz/foundry-gurps-modules/tree/main/releases/gga-additional-attributes) | 0.1.1 (Beta) | Custom scores, derived values, linked skills and temporary custom pool limits. |
| [Layered Armour](https://github.com/Farmeroz/foundry-gurps-modules/tree/main/releases/gurps-layered-armour) | 0.4.2-beta.1 | Temporary DR on profile-managed locations in Apply Damage. |
| [Vitality Reserve](https://github.com/Farmeroz/foundry-gurps-modules/tree/main/releases/gga-vitality-reserve) | 0.1.6-beta.1 | Temporary VR limits with spending above the restored limit. |
| Casting Assistant | 0.7.3 | Link presets to tracked spells. Affected recipients follow spell maintenance. |
| GM Control Sheet | 0.5.1 | Open the wand from a row or group and inspect running effects. |
| Roll Clarity | 0.2.0 | Show active effects on visible rolls for owners and GMs. |
| Initiative Assistant | 0.1.0-beta.3 | New rolls can use adjusted Basic Speed or configured score fields. |

## GM quick start

1. With Foundry closed, extract the folder into your user data folder under Data/modules. Check that Data/modules/gga-buff-effect-assistant/module.json exists. Use Foundry v14, GGA 0.18.28 and libWrapper. Enable both modules in the test world.
2. Open with or without selected tokens. In Token Controls choose the wand, Buff & Effect Assistant. A script macro can also call `game.modules.get("gga-buff-effect-assistant").api.open()`.
3. Open **Review attacks**. In each target’s review, you can choose its original .gcs or .gca5 file. This reads locally and only suggests exact matches for unassigned entries. Assign any remaining attacks directly. Nothing is uploaded.
4. Choose **Thrust** for a standard punch, **Swing** for a swinging sword, and **Fixed** for a gun, fixed power or rated bow. For a strength-based Innate Attack select the actual basis. Existing explicit thr and sw expressions are automatic. Leave uncertain entries on **Review**. Duplicate or incompatible entries stay unchanged. Recheck after imports and equipment changes.
5. Leave **Base damage ST** blank unless the imported damage includes permanent Striking ST. In that case enter the total ST used for the imported thrust and swing. **Per die** is an existing bonus already included in that attack, such as +2 per die. Enter 2, not the total bonus. Leave zero for ordinary attacks.
6. Choose **Save changes** to save only the review, or **Apply effect** to save and grant the displayed change. Select several tokens to apply the same effect together. Tokens sharing a linked actor count once. Each review has its own file picker.
7. Reopen the wand, tick effects and choose **Save changes** to end them. By default the same name and primary attribute refresh an effect. Different names stack. Use negative whole numbers for penalties.

**Timers.** Game minutes advance with Foundry world time. Real minutes continue during pauses and downtime. Combat rounds count round transitions in the active encounter, regardless of the target's turn. Deleting the encounter ends those effects. Until removed has no timer. Expired entries are ignored and pruned on the next save. Rewinding world time or combat before that save can reactivate them.

## Players

Roll from the current sheet as usual. ST changes the ST score and supported damage. Striking ST changes damage only. Use fresh sheet rolls or dynamic attack links. A macro or old chat link containing literal dice will still roll those dice. Check with the GM if a weapon is missing its bonus.

## Acceptance test

Try ST 10, thrust 1d−2 and swing 1d. Set a punch to Thrust, a sword cut to Swing, and a fixed power to Fixed. Give +4 ST for one round.

| Entry | Before | Active | After |
|---|---|---|---|
| ST | 10 | 14 | 10 |
| Thrust | 1d−2 | 1d | 1d−2 |
| Swing | 1d | 2d | 1d |
| Punch | 1d−3 cr | 1d−1 cr | 1d−3 cr |
| Sword cut | 1d+1 cut | 2d+1 cut | 1d+1 cut |
| Fixed power | 1d+1 cut | 1d+1 cut | 1d+1 cut |

Repeat with Striking ST. The ST score should stay 10. Check the GM and player screens, ordinary sheet clicks, dynamic chat and hotbar rolls, a reload, linked and unlinked tokens, and removal in different orders. Check that editing equipment and reimporting on a test copy leave permanent data intact after expiry.

## Boundaries

The standard progression covers ST 1–100. See GURPS 4e Basic Set pp. 16, 88, 270. The engine compares imported damage against the selected progression and leaves damage alone on a mismatch. It uses three times a leading numeric minimum ST as a cap. Check unusual weapon limits manually. Existing GGA item ST bonuses also enter the damage calculation during an active effect. Avoid representing one buff twice.

Only simple dice plus adds and ordinary explicit thr/sw expressions are covered. Complex formulae, extra dice, variable weapon ratings, automatic arm identification, unrecognised training combinations and non-dice progressions need further work. Matching both dice values cannot prove a progression is standard. Set an alternate table explicitly for actors using a house rule. ST changes leave HP, FP, weapon range and fixed damage alone.

The module saves actor flags and temporarily adjusts prepared GGA values. It does not issue updates to permanent combat statistics. Other modules and sheet editors may write prepared data back. Test on copies before real play. Disable the module and reload to stop its calculations.

## Keeping effects in sync across clients

Editing a linked spell from +4 ST to +2 ST now refreshes the affected actor even if the effect keeps its ID and the usual refresh is missed. Unlinked tokens can also lose expired bonuses while the GM is viewing another scene. When the active GM changes, the incoming GM rechecks linked spells.

Seven new automated checks use simulated clients and services. For multiplayer testing, repeat these cases in a spare world with a GM and player, then hand over to a second GM during a limited-use effect.

## Recognising training already included in damage

Open **Review attacks**, set the base damage ST and any house-rule table, then choose the original GCS or GCA5 file. Look for **Training included** under the attack and check **Per die** before saving. This number is already in the imported damage. Adding it to the effect would count it twice. Temporary skill bonuses do not change the training level.

For an attack you have already reviewed, the picker respects your existing choice. To request a new suggestion, set the basis back to **Review** and the per-die value to **0** before selecting the file. Changing a suggested basis or per-die value by hand clears the automatic training calculation. If the imported damage changes later, review that row again.

- GCS supports the weapon's own modifier per die and a separate, unambiguous required-skill weapon bonus when the skill level and damage agree. Conditional, specialised or overlapping bonuses may require manual review.
- GCA5 supports selected Brawling formulas and the attached Weapon Master damage modifier with simple thrust or swing, including the recognised Fine quality modifier. It checks DX, the attack's recorded skill score and the calculated damage. The Weapon Master advantage by itself cannot identify the affected attacks.
- **Training included, adds converted** means the original damage matches the conversion of +7 to two dice and +4 to one die. The assistant rebuilds damage from the new base dice, flat adds and training, then repeats that conversion. If the original does not demonstrate conversion, the result stays in dice plus adds.

**Live check** — On a copy of a character with ST 17, swing 3d-1, a swing attack with two flat adds and an existing +2 per die, check the imported 5d against the original file. Apply +4 ST. Expect 6d+2, then 5d on expiry. Check a rated bow or fixed power alongside it. Verify the result against a copy recalculated in the character editor. Arbitrary expressions, extra damage packets and unsupported quality combinations still need review.

## House rules for thrust and swing

Standard GURPS 4e damage remains the default (Basic Set, p. 16). For an actor using another progression, open **Review attacks > Damage progression**. If the character has permanent Striking ST, set **Base damage ST** first. Paste the character's damage table and check the preview. Choose **Save changes**. To restore the standard calculation, clear the table and save. This setting belongs to the actor. Presets and macros use each recipient's table.

Use three columns in the order ST, thrust, swing. Paste from a spreadsheet or use spaces or commas. The heading is optional. Use ST 1 to 100 and simple six-sided dice with integer adds. Include every ST you expect to use, including penalties, combined bonuses, Arm ST and weapon limits. GURPS 4e's usual limit of three times minimum ST still applies (Basic Set, p. 270). Enter a damage table before asking for GCA5 suggestions.

**Example house rule for testing** — Try this on a copy with ST 10, thrust 1d-2 and swing 1d. These sample rows cover a +4 effect and a weapon capped at ST 12.

    ST  Thr    Sw
    10  1d-2   1d
    12  2d-2   2d
    14  2d     3d+1

With +4 ST, expect thrust 2d and swing 3d+1. A reviewed swing attack that normally does 1d+1 cut should do 3d+2 cut. With minimum ST 4 the same attack caps at 2d+1 cut. A fixed power stays unchanged. End the effect to recover the sheet values.

The base row must match both original damage values. Missing scores are never estimated. A missing required row blocks application before the group is changed. If a condition, expiry or reimport exposes a gap later, check the GM effects manager. The ST score can still change while the assistant leaves the affected ST damage calculation alone. Supply the missing row and save. A custom table changes damage only. It does not alter lifting rules or permanently rewrite the imported character.

## GCA5 and reimport review

In **Review attacks**, choose the original **.gca5** character or **.gcs** file. The assistant reads it locally. No character file is stored in the world. For GCA5, set **Base damage ST** first if permanent Striking ST changes the score. Check the suggested rows, then choose **Save changes** or **Apply effect**.

A native GCA5 file retains the attack formula as well as its calculated damage. The Foundry export alone can contain only the calculated result. Suggestions require a unique matching attack kind, name, mode and damage. A simple thrust or swing formula must also agree with the effective ST and expected base dice. Simple fixed dice and recognised weapon-ST formulas are marked Fixed. Check rated bows, unusual powers and natural attacks. Conditional formulas, converted dice, ambiguous entries and unusual bases can stay on Review. Check the training suggestions and enter any remaining bonuses manually. The assistant never runs formulas from a file.

**After a reimport** check the Review attacks heading. When only the identifier changed, **Suggest from previous review** can restore the basis and per-die value for a unique match with identical damage and minimum ST. Click it before saving changes. It leaves existing choices alone. Review linked skills separately. This recovery needs a review saved with attack identity information. Older mappings still work when their keys match. A changed damage suffix or recorded minimum ST on a mapped thrust or swing attack prompts a fresh review.

**Quick check** — Give a character +4 ST with a thrust weapon, a swing weapon and a rated crossbow. Check that the first two follow ST and the crossbow stays fixed. End the bonus, reimport a copy, check the mappings and repeat.

## Group targeting

Open the wand and expand **Group targeting**. The number on **Add** counts new recipients. Click it to add them to the review list. Click a name above the search box to remove it. Only **Apply effect** grants the effect.

- **My targets** follows the tokens you target in Foundry while the wand is open. **Add selected** still adds controlled tokens separately.
- **In combat** finds participants in the active encounter. Token combatants must have a matching token on this scene. An actor-only combatant can also match a world actor.
- **Player-owned** includes characters with a player owner even when the player is offline or the actor has no token. This can include allies, pets and other actors players own.
- **Friendly**, **Neutral** and **Hostile** use the scene token's disposition. Combine them with a group, the name or folder search, and the existing source list. Actors without a scene token have no disposition here.

For a rallying cry, start with **Clear** if anyone is already listed. Choose **In combat** and **Friendly**, check the matches and click **Add**. Each linked character gets one effect even if several tokens qualify. All linked copies share that effect. Unlinked tokens keep separate effects. A hostile copy and a friendly copy cannot satisfy separate parts of the same filter.

Changing filters or clearing Foundry targets leaves the names already added in place. Collapsing Group targeting turns off its filters. A preset with **Remember these targets** stores the reviewed recipients. Running its macro later uses those same identities, even if the combat or disposition has changed. Reopen the wand after switching scenes or adding new actors or tokens.

See [the scope review](REVIEW.md) for remaining work and live checks.

## Consumable effects

Choose **Number of uses** under Duration, enter a positive whole number and choose **Spend one on**. Each recipient has a separate balance. The GM and player can see the remaining uses in the effects manager. The last use ends the whole effect, including any extra modifiers. This tracks effect uses only. Inventory quantities stay unchanged.

- **GM marks use** is the default. After resolving the action, click **Use 1** in the effects manager. Choose this for unusual rolls, once-per-hit effects or actions with several steps.
- **Any GGA check** counts a completed roll against a target number, including a failed attempt.
- **Named GGA check** matches the exact check heading or dice label, ignoring capitalisation and extra spaces. Include any mode that appears in the label. Check the first roll in the manager if your sheet uses custom labels.
- **Any GGA damage roll** counts one GGA damage chat card, even if the card contains several hits. An attack check and its damage roll are separate. Choose damage if the bonus must last through damage.

The modifier determines what changes. The trigger determines when to spend a use. For example, choose **Skill**, enter **Stealth**, set **+2**, choose **Number of uses** and enter **2**. Choose **Named GGA check** and enter **Stealth**. Save it as a preset or macro. Roll DX, then Stealth twice. Expect the balance to stay at two, drop to one, then disappear along with the bonus. An ST modifier with the same trigger would affect ST normally until the second Stealth check.

Automatic counting needs a connected GM. It uses new GGA chat cards from the actor's owner or a GM. Cancelling a roll, opening an old card or rolling plain dice spends nothing. Unrecognised cards, missing speakers and unresolved tokens need the GM's **Use 1** button. Wait for the counter to update before rolling again, especially after the final use. Already open roll dialogues may retain earlier values.

Only active effects spend uses. Waiting, suspended and suppressed effects keep their balances. All active matching effects spend together. Refresh resets the count. Cumulative modifiers with matching triggers share a fresh count. Independent effects keep separate balances. Casting Assistant controls its linked spells' duration, so use a separate preset or macro for consumables.

## Conditional effects

Set the duration as usual. Under **Advanced > Only while**, choose one requirement for all modifiers on this effect. **Always** keeps the usual behaviour. Each recipient is checked separately, including recipients of a saved preset, hotbar macro or linked Casting Assistant spell.

- **Condition present** or **Condition absent** uses a Foundry status ID. Pick from the suggestions. Absence requires a recognised ID when Foundry supplies its status list. Maximum HP or FP cannot depend on Reeling or Exhaustion.
- **Item carried** or **Item equipped** uses the exact item name, ignoring case. A matching copy with positive quantity in a carried container counts.
- **HP** or **FP** compares current points to a whole number, including zero or a negative value. Both comparisons include equality. These are GM-selected thresholds.

Try **Last stand** with ST +2 for five rounds, only while HP is at or below 3. At 4 HP the GM sees **Waiting**. At 3 HP the bonus and icon appear. Heal back to 4 HP and both disappear. Drop to 3 again before expiry and the bonus returns. The timer runs throughout. Use Suspend to pause a standard timer. A linked spell follows the caster's timing.

The existing duration can add a second requirement. For example, choose **While equipped** for a sword and **Only while** for a status. Refresh still replaces the same name and primary stat. Choose Independent for separate timers. Cumulative applications with different requirements stay separate. Highest only compares currently eligible effects. Recheck the manager after a requirement changes because range checks at application cover currently eligible effects.

## Maximum VR

Install the **GGA Vitality Reserve 0.1.6-beta.1** companion for this option. Enable it and link one remaining-points tracker per actor in VR setup. Choose **Maximum VR** in the wand or add it as another modifier. It follows the link across renames and tracker moves. Older named presets still work while the name remains unique and unchanged. Replace those rows with Maximum VR before renaming.

At 7/10 VR a +4 effect gives 7/14. Recover 6 VR and let it expire to get 13/10. Apply 5 injury through VR and expect 8/10 with HP unchanged. A penalty can also leave VR above the limit. Use VR operations to spend the excess. Recovery waits until there is room. Native GGA tracker buttons may clamp the balance. Pause effects before editing or unlinking a reserve. Check any pre-existing excess balances before play, as the companion now accepts them.

The companion is optional for all other effects. Linked VR is excluded from ordinary tracker choices. The public 0.1.5 companion rejects over-limit balances, so the wand blocks VR changes with that version.

## Energy Reserves and custom pool maximums

For a GGA tracker, choose **Maximum tracker** in the wand, then choose the exact tracker name, such as ER (Magic). In an extra row use **Maximum tracker: ER (Magic)**. Casting Assistant reads the same tracker. Names ignore case and surrounding spaces. Each actor needs one uniquely named tracker with a positive starting maximum. Reordering trackers is fine. After renaming one, update its presets. Armour and shield condition trackers, damage trackers and threshold tallies are excluded.

For an Additional Attributes pool, install the rc.15 companion. Choose **Maximum** followed by the pool name and abbreviation in the wand. Presets use the definition ID and survive renames. Pool definition limits still apply. A temporarily larger pool starts with its existing points, even when the permanent resizing policy preserves the percentage or number spent.

Choose a signed whole number. A temporary change to capacity never fills or drains the reserve. The effects manager shows the current points and limit. If a bonus ends while points exceed the normal maximum, those points remain. Additional Attributes lets you spend them down without losing the difference. GGA's native tracker buttons can clamp an over-limit balance on the next edit when maximum enforcement is on. Check the balance before using those buttons. Pause temporary effects before editing a permanent tracker limit or reimporting a character.

**Live check** — Start with ER (Magic) at 7/10. Apply +4 to its maximum and check for 7/14 in GGA and Casting Assistant. Spend 3 points. End the effect and check for 4/10. Repeat on a custom pool and test a penalty. Confirm that an unrelated tally stays unchanged.

## Temporary maximum HP and FP

Select **Maximum HP** or **Maximum FP** in the wand and enter a signed whole number. To change ST and maximum HP together, choose ST and use **+ Add modifier** for Maximum HP. The same works for HT and Maximum FP. Existing ST and HT presets keep their original behaviour.

Only the maximum changes. For example, a character on 9/10 HP who gains Maximum HP +4 is now on 9/14. After 3 injury that becomes 6/14. When the effect ends the character is on 6/10. Recovery and fatigue expenditure also carry through. If current points exceed a reduced maximum, they stay there. The effects manager flags this while the effect is listed. Normal GGA controls still govern subsequent spending or recovery.

An application that would put an active maximum below 1 is rejected before saving. If a supporting bonus ends before a penalty, the temporary maximum stops at 1. This floor and the treatment of excess points are module conventions. The normal GGA damage calculator uses the effective HP maximum for major wounds and shock. In Additional Attributes rc.15, scores using effective HP or FP follow automatic changes. Base formulas and custom resource pools keep their original values.

With GGA's automatic one-third setting enabled, the active GM reconciles Reeling and Exhaustion when a maximum change moves a character across the threshold. Keep a GM connected. If the effect expires offline, check these statuses on your return. When automatic tracking is disabled, the GM controls both statuses. To avoid feedback loops, choose a different duration from Reeling or Exhaustion for a maximum modifier. See GURPS 4e Basic Set pp. 419–420 and 426 for injury and fatigue.

**Live check** — On a test actor with HP 4/10 and FP 7/10, apply Maximum HP +4 and Maximum FP +2 for one minute of game time. Confirm 4/14 and 7/12. With automatic tracking on, check Reeling. Spend 2 FP, then advance time to expiry. Expect 4/10 and 5/10 with Reeling cleared. Repeat on an unlinked token.

## Temporary DR

Choose **DR at location** in the wand and select an exact hit location from the character, such as Torso or Left Arm. Use **+ Add modifier** for more locations, for example **DR at location: Right Arm**. Choose **DR (all locations)** for whole-body protection. Matching ignores case. Check each actor's body plan when applying to a group.

The Apply Damage Dialog uses temporary DR. The original armour values on the sheet stay unchanged. Combined penalties stop at zero. Split DR changes by the same amount for each damage type. Manual DR overrides remain under GM control. Reopen an already open damage dialog after changing a buff to refresh its preview.

**Layered Armour** users need the 0.4.2-beta.1 companion for locations managed by a profile. Other locations use GGA's native calculation. A net bonus acts as a rigid, non-ablative outer layer without Hardened. A net penalty reduces the outermost remaining protection first, then works inwards. These are module conventions. Changes apply before armour divisors and the existing chinks option. Large-area calculations use adjusted locations. No saved layer or tracker changes on application or expiry. Resolving actual injury can still wear down armour. See GURPS 4e Basic Set, pp. 379 and 400, for DR and large-area injury.

**Live check** — On an actor with torso DR 4 and arm DR 1, apply +2 DR to Torso. Expect 6 and 1 in a new damage dialog. With a layer profile covering Torso at DR 6, expect 8 and 1. Let the effect expire and check the torso returns to 4 or 6 respectively. Try a penalty larger than the location's DR and check for zero before armour divisors.

## Direct attack damage

In the wand, give the effect a name, choose one of the following modifiers and enter a signed whole number. Each has a **per die** version. Use **Attack** for a change to the roll to hit.

| Modifier | Which attacks change |
| --- | --- |
| Damage | Choose a name such as Sword for every mode, or Sword (Cut) for one mode. Includes a fixed attack if named. |
| ST-based damage | Explicit thrust or swing expressions and matching attacks marked Thrust or Swing under Review attacks. Leaves Fixed and unreviewed dice alone. |
| All attack damage | Every supported melee and ranged attack, including guns, rated bows and fixed Innate Attacks. |

Use **+ Add modifier** to combine effects, for example **ST +4** and **Damage per die: Sword (Cut) +1**. The module applies the flat change once and the per-die change once per final damage die, after any ST recalculation. The **Per die** field under Review attacks remains for bonuses already built into imported damage. Keep temporary bonuses in the wand.

**Live check** — On a standard ST 10 actor, mark a 1d+1 cut sword as Swing and an identical fixed power as Fixed. Apply +4 ST and +1 per die to the sword's cutting mode. Expect 2d+3 cut on the sword and 1d+1 cut on the power. Check the sheet and a named attack damage roll. End the effect and check the original values. See GURPS 4e Basic Set, pp. 16 and 270 for ST damage and weapon ST limits.

Direct modifiers change attack entries. Bare thrust, swing, unrelated dice rolls and previously posted chat cards keep their own values. Use ordinary dice plus adds or explicit thr/sw expressions. Simple armour divisors, minimum markers and damage types are retained. Check warnings for unsupported or duplicate entries. An exact name can affect several matching weapons. Recheck names and modes after import.

## Initiative Assistant

With Initiative Assistant 0.1.0-beta.3 enabled, new rolls and Quick Start use current Basic Speed and attribute values. A DX or HT change normally affects Basic Speed. **Listed changes only** keeps Speed unchanged, although DX can still break a tie. A direct Basic Speed change can use quarter points. Quick Combat trait bonuses still come from Initiative Assistant.

Existing tracker scores stay put when effects start or expire. Use the tracker's reroll controls for a deliberate change. Choose a game-time, real-time, or indefinite effect before starting combat, since round durations require an encounter already underway. The integration leaves your world formula alone.

**Optional custom scores** require Additional Attributes rc.15. Select a custom score in the wand and expand **Advanced** to see its formula field. For example, a definition with ID wit is available as `@beScores.wit`. Enter that field in an Initiative Assistant base formula, then preview an actor. Use only scores enabled for everyone using the formula. Quick Start stops on a missing field. Resource pools are excluded. Restore a standard world formula before disabling any module that supplies a field.

**Live check** — With Sheet Basic Speed selected, apply +2 DX and +0.25 Basic Speed to one actor. Check that the preview's Speed component rises by 0.75. Start combat, let the effect expire, and check that the tracker score holds. Reroll to use the restored Speed. The DX tie-break and die roll can change the final digits.

For GURPS 4e Basic Speed and turn sequence see Basic Set, pp. 17 and 363. Custom initiative formulas and Quick Combat bonuses are campaign options.

## Additional Attributes

For custom modifiers install the Additional Attributes 0.1.1 (Beta) companion alongside this build. Earlier versions still provide resistance choices. The ordinary wand works without the companion.

Choose a custom score or number by name and abbreviation at the end of the attribute list. For additional rows choose the Custom entry from the suggestions. The preset remembers the definition ID through name changes. A disabled or missing target score stops a new manual application before any recipients are changed.

Automatic changes flow through formulas that use the effective parent, reassigned skills and their linked attacks. A formula based on the parent's base score ignores that parent's temporary modifier. **Listed changes only** skips those dependencies. Pools and native replacements are excluded. Keep using the regular controls for native attributes. Formula errors fall back to normal scores with a console warning.

**Live check** — Set Presence to 12. Create Command as Presence + 2 with effective parent selected. Reassign an IQ-based skill to Presence. Apply +3 Presence for one minute of game time. Check Presence 15 and Command 17, roll the skill, then advance time. Both scores and the skill should return to their starting values. Try a penalty and a reloaded preset.

## Roll Clarity

With Roll Clarity 0.2.0 enabled, expand **Effects at roll time** beneath a new roll to see the speaker's active modifiers. The panel also shows changes to attributes, basic thrust, and swing when the assistant has matching calculations. A fixed attack can still show the actor's ST bonus in this list. The panel describes the actor and cannot tell you which effects a particular attack used. It adds nothing to the modifier bucket or roll.

The viewer must be a GM or own the actor and have permission to see the roll content. Blind confirmations carry no effect details. Each connected viewer takes a local snapshot when the chat message arrives. A simultaneous effect change can affect that snapshot. Nothing is saved to chat. After reloading, older cards have no panel.

**Live check** — Give a character +4 ST and make a public roll. Expand the panel, end the effect, and check that the old card still shows the original change. Try a blind roll as the player. Check the addressed GM sees the panel and the player's confirmation contains no extra details.

## GM Control Sheet

With GM Control Sheet 0.5.1 enabled, open the sheet with **Alt+G**. Click the wand beside a character for one recipient. For a group, choose **Apply to** and click **Apply buff** in Group actions. Review the targets and changes in the wand before applying. The sheet's group roll modifiers remain separate.

**Visible characters** follows your filters. **Selected characters** includes checked rows across both rosters. All PCs or NPCs can include hidden rows. Multiple linked tokens for the same actor count once. Unlinked tokens remain independent. If the scene roster changes, review the refreshed list and try again.

Loading a preset from this window keeps the current roster targets. The normal wand and hotbar still use saved targets. When saving over a preset from the roster, tick **Save roster targets** only if you want to replace its saved targets.

Hover over the number beside the wand for effect details and time remaining. A fraction such as 1/2 means one of two effects is active. Click the number to manage that character's effects. Casting Assistant retains control over spell maintenance.

**Live check** — Select two actors, load a preset saved for someone else, and check the target chips. Apply +4 ST for one minute of game time. Check the ST column, hover over the count, suspend and resume one character's buff, then advance time and check both characters return to baseline. Try an unlinked token and a character without a token.

## Casting Assistant

Casting Assistant 0.7.3 is optional. Keep a GM connected for synchronisation.

1. Save a preset in the wand, for example **Might** with **ST +4**. Review the recipient's attack mappings as usual. The standard ST damage progression is on p. B16.
2. Choose that saved preset at the top. Open **Link a preset to Casting Assistant**, choose the caster, enter the exact tracked spell name and click **Link spell**. No token selection is required. Names ignore case and surrounding spaces. Use distinct names for different strengths from the same caster.
3. Track the spell in Casting Assistant. Try two recipients, mark one affected and one resisted. Only the affected character should gain ST. Pending outcomes wait for confirmation. Include the caster as an affected recipient for a self-buff.
4. Check the affected character's sheet, rolls and icon. The GM checklist offers **Open in Casting Assistant**. Let maintenance fall due, then maintain the spell. The bonus should lapse and return once. End the spell to remove it.

A link covers existing and future matching casts. Casting Assistant controls recipients, duration and maintenance. It handles any costs. The preset supplies its modifiers, stacking and icon. Its saved targets and timer still work for manual use and macros. Avoid also applying the preset by hand. If Casting Assistant already supplies a marker, choose Hidden here to avoid two icons.

Changing or deleting a linked preset updates running spells. Use **Unlink** to stop automation without ending the spell. Manual effects remain saved and can resume when a superseding spell ends. Cumulative casts keep separate timers. Review, due and expired spells confer no bonuses. The module reads tracking records to locate potential recipients and checks each outcome through Casting Assistant's public API. The active GM stores a separate copy of the modifiers on each affected actor. A timed copy expires locally even offline from the GM. Other changes, including ending an indefinite spell, need the GM to sync. Disabling Casting Assistant hides its copies.

If a linked total exceeds supported ST or Basic Lift limits, the GM gets a warning and linked changes for that recipient are skipped. Check the actor's values and mappings. The integration still needs a live multiplayer test.

## Reaction and resistance

Choose a modifier in the wand. Use **Reaction** for a general reaction modifier or **Reaction with** and a short audience name such as Merchants. Use **Resistance** for all explicit resistance rolls or **Resist** and a threat such as Poison. For extra rows, type **Reaction with: Merchants** or **Resist: Poison**. The wording of these names is yours. Matching ignores case and trims outer spaces. There is no automatic classification of related threats.

After applying the effect, open the checklist. **Roll resistance** appears for owners and GMs. Choose the resisting score and tick any applicable threats. HT is the initial choice. Enabled rollable scores from Additional Attributes appear when its API is available. This reads their current values without changing the other module. Pools are excluded.

**Roll reaction** appears for the GM. Apply the effect to the character whose reaction modifiers are being considered. Choose any applicable audiences. The optional Sheet reactions section lists numeric entries on that actor. Tick only relevant entries that have not already been put in the GGA modifier bucket. The preview shows the basic 3d6 expression or resistance target before bucket adjustments. Chat visibility follows your usual GGA settings. The GM interprets reactions and resolves contests.

**Quick test.** Apply Resistance +1 and Resist: Poison +3 to a character with HT 12. With an empty bucket, an ordinary HT check remains 12. A resistance check defaults to 13 and becomes 16 with Poison selected. Try an additional -2 for a final target of 14. End the effect and check the original HT. Then give Reaction -1 and Reaction with: Merchants +4. Expect 3d6-1 generally or 3d6+3 with Merchants ticked.

**GGA links.** The assistant recognises single attribute actions with a description of Resist or Resistance, optionally followed by a colon and one exact threat. Try [HT+0 Resist: Poison] or [Will+0 Resistance]. For simple rolls try [3d6 Reaction] or [3d6 Reaction: Merchants]. These shortcuts depend on GGA parsing them as attribute or ordinary roll actions with the description intact. Use the checklist if another parser treats a link as damage. Do not add the effect to the bucket as well. Unlabelled HT and Will checks, damage, chained actions, cost directives and ordinary dice rolls do not receive these contextual bonuses. The checklist always uses the live effect list, including stacking, suspension and expiry.

GURPS 4e references include Basic Set pp. 241, 348 and 494-495. This tool applies modifiers to the roll. It does not decide whether a spell takes effect or how an NPC responds.

### Macro calls

For a Foundry script macro with an owned actor in scope, use the following calls separately. The first inspects the current bonus. The second rolls immediately.

```js
const api = game.modules.get("gga-buff-effect-assistant").api
console.log(api.checkBonus(actor, "Resistance", ["Poison"]))
await api.rollCheck(actor, "Resistance", {attribute: "HT", scopes: ["Poison"], modifier: -2})
```

## Lift and attack links

**Lifting ST** changes carrying and lifting capacity. **ST** changes both lifting and damage with automatic dependencies. **Striking ST** changes damage alone. A flat **Basic Lift** change is added after calculating lift, in the sheet's weight unit. Use it for a fixed increase in capacity.

Open **Lift and encumbrance** if the actor already has permanent Lifting ST. Enter the total lifting score used to generate the imported Basic Lift, then choose **Save changes**. Leave it blank for ordinary ST. The separate Base damage ST field still applies only to damage.

The module uses the standard GURPS 4e progression, rounding Basic Lift from 10 lb upwards. It recognises pounds and the GURPS game conversion of 2 lb per kg. A sheet without unit labels is treated as pounds. Check custom units or progressions before play. If the imported lift or weight bands disagree with the standard calculation, the assistant warns and leaves those calculations alone. A direct Basic Lift adjustment can still be used with standard bands. It cannot lower capacity to zero.

The five load limits follow the changed lift. With automatic encumbrance enabled, GGA selects a level from its existing carried weight, respecting the world's equipped-only setting. With manual encumbrance the selected level stays in place. Loads above Extra-Heavy need GM adjudication. Check Basic Set pp. 15, 17, 65 and 353.

**Arm ST** applies temporary damage ST to the named attack or mode. Choose the attack under Arm ST, or add a row such as **Arm ST: Sword (Cut)**. Select the appropriate thrust or swing basis in Review attacks. A bare weapon name covers all eligible modes. Fixed attacks stay fixed. This is a targeted damage adjustment. It does not determine handedness, calculate mixed-arm lifts, or change minimum-ST penalties. See Basic Set pp. 40 and 270.

**Link skills to attacks** lets the GM enter the exact skill behind each mode. Save once for each actor. The attack retains its imported level and receives changes from the linked skill, including its attribute, once. A missing or ambiguous link raises a warning and uses the normal attack basis. Avoid adding a separate attack bonus for the same benefit. A skill group such as **DX-based skills** covers skills with that recorded basis, including nested entries, and their linked attacks. It leaves spells and unlinked attacks alone. Listed changes only prevents propagation to linked attacks.

### Quick test

1. Use an ordinary ST 10 actor carrying 35 lb. In automatic mode, apply Lifting ST +4. Basic Lift should rise from 20 to 39 lb. Light becomes None. Check Move and Dodge, then end the effect. Thrust and swing should stay unchanged throughout.
2. Repeat in manual mode. The limits change, but the selected row stays put.
3. Link one sword mode to Broadsword and save. Grant Skill: Broadsword +2. Check that only linked modes gain two levels and an ordinary numeric Parry increases by one. End it and check restoration.
4. Grant Arm ST +4 to a single reviewed swing mode. Check the other mode and any fixed Innate Attack.

## Attribute and defence checks

1. Choose a copy of an actor with DX-based skills and a melee attack. Note DX, Basic Speed, the attack level and Parry. Apply DX +1. Check that a DX-based skill rises by one and Basic Speed by 0.25. With an ordinary weapon at skill 13, Parry should rise by one. Starting at 14, Parry should stay the same.
2. End the effect in the checklist. Confirm the original scores on the sheet and in chat.
3. Create a preset called Berserker's Draught. Give it ST +4, then use **Add modifier** three times to add HT +2, Will -2 and Dodge -1. Check the attack review before applying. Save it and try the macro twice with Refresh selected. Only one dose should be active.
4. On an actor with Basic Speed 5.75, HT +2 brings Basic Speed to 6.25. Under ordinary conditions, the resulting +1 Dodge offsets the listed -1 Dodge. Basic Move rises by one. Try **Advanced > Related changes > Listed changes only** to suppress automatic dependencies for the entire effect. In this mode ST affects its score alone. Use Striking ST explicitly for damage.

## Choosing modifiers

Select a primary change from the list. Use the suggestions on each additional row or type its exact label. Remove an extra row with the cross. All changes share one duration, icon and stacking rule. Basic Speed accepts quarter points. Other changes require whole numbers.

| Change | Automatic consequences |
|---|---|
| DX or HT | Matching skills and spells, plus a quarter point of Basic Speed per point. Attacks follow DX unless a different basis is recorded. |
| IQ | Will, Per, matching skills and spells, sense rolls and Fright Check. |
| Will or Per | Matching skills and spells. Will affects Fright Check. Per affects vision, hearing, taste/smell and touch. |
| Basic Speed | Changes to its whole-number part affect Basic Move and Dodge. GGA handles existing encumbrance, posture, manoeuvres and fatigue. |
| Basic Move or Dodge | Adjusts the input to GGA's current movement or defence calculation. |
| Melee attacks or Attack | Changes eligible numeric Parry and Block by the difference between the old and new halved levels, rounded down. |
| All defences | Dodge, Parry and Block, preserving unavailable entries. |

For one **Skill**, **Spell** or **Attack**, select the category then choose the exact name. In extra rows use labels such as **Skill: Stealth**, **Spell: Fireball** or **Attack: Broadsword (Swing)**. Name matching ignores case. Omitting a weapon mode selects all its modes. A named skill also adjusts attack modes explicitly linked to it when automatic dependencies are enabled. A GGA attack does not consistently record which skill generated it. A skill or spell without a recognisable attribute basis is skipped for attribute propagation. Direct modifiers remain available. Special defence progressions and unusual attack bases require individual review.

GURPS 4e references include Basic Set pp. 14-17, 343, 358-360 and 374-376. These controls implement standard dependencies with a GM override. Presets are campaign choices.

## Running effects at the table

**GM** – Open the wand and choose **Add modifier** to include both ST and Striking ST. For example, ST +2 and Striking ST +2 on a character with ST 10 give ST 12 for general rolls and ST 14 for damage. They share one timer and marker. Automatic colour follows the first modifier. Choose Neutral for mixed effects if preferred. Source is an optional description, such as a spell or item name.

**Players** – Open **My effects** under Token Controls (checklist icon). Search your owned actors by name or effect. This read-only list shows active changes and remaining time. Continue rolling from the sheet. Hiding a token icon does not hide the effect from an owner.

**Active Effects Manager** – GMs use the same checklist to see world actors and unlinked scene tokens. Search by actor, effect or source. Extend by one round or one minute per click. Suspend freezes minute and round counters. Combat and turn boundaries still expire while suspended. Resume restores an eligible effect. End removes it immediately. Waiting means an item or status is absent. Suppressed means another effect won Highest only. Do not include secret GM information in the source.

### Timing

- Start and end refer to the next occurrence of the chosen turn. Applying during that turn targets its occurrence next round. The recipient must have one matching combatant. For caster timing, choose a combatant in this encounter. Reselect and resave when changing encounters.
- While carried or equipped matches an exact item name ignoring case in the actor’s carried equipment, including nested items. Any matching copy qualifies. While condition applies matches a Foundry status ID. Choose from the suggestions where available. Removing the item or status stops the bonus. Restoring it reactivates the saved link. End the link to remove it permanently.
- The manager updates about once a second. Changing scenes, editing initiative order and multi-client play still need live verification. Each actor is updated separately. The group range check applies to currently eligible effects. Check the manager after equipment or condition changes.

### Advanced stacking

| Setting | Reapplication |
|---|---|
| Refresh | Same name and first attribute restart together. |
| Replace | Remove the same name across attributes, or replace all effects in the specified group. |
| Highest only | The largest absolute first modifier among Highest only entries in the group wins. The entire effect wins together. Latest wins ties. A weaker entry can return when the stronger one ends. |
| Cumulative | Add matching cumulative changes together and restart one shared timer. |
| Independent | Each application contributes separately with its own timer. |
| Mutually exclusive | Remove existing members of the required group. |

Use the same group and policy for related presets. With no group, Highest only compares the same name and primary attribute. A second click on a macro uses the saved policy. Only Refresh is the default.

## Penalties and token icons

Type a signed whole number such as -4 or click **Change sign** to reverse the current value. The preview shows the actual change and its intended meaning. Zero is invalid. New applications check the group first and stop if anyone would fall outside the supported ST or damage ST range of 1 to 100.

**Automatic** uses a green up arrow for positive numbers and a red down arrow for negative numbers. Choose either arrow explicitly, a neutral blue diamond, or **No token icon**. These choices affect display only. Use No token icon when the marker would give something away. It does not conceal the underlying change on a character sheet.

The assistant supplies temporary visual markers alongside native effects. They carry no conditions or stat modifiers. End effects through the assistant. The display follows expiry on each connected client, normally within a second. Earlier presets and effects default to Automatic. New shortcuts use the chosen artwork at creation. Existing shortcuts retain their original hotbar artwork and read current preset settings when clicked.

For a quick check, apply ST -4 to an ST 10 copy with a mapped punch. Expect ST 6, thrust 1d-4, swing 1d-3 and punch 1d-5 cr (GURPS 4e Basic Set, p. 16). Check the red down arrow on the GM and player views, then try the blue diamond with the same penalty. Check expiry with a native condition present. The native condition should remain.

## One-click GM macros

Choose a saved preset and click **Create macro**. The shortcut uses the saved version. Save any edits to the preset first. Creating it does not apply an effect. The module uses a free slot on the current hotbar page, leaving occupied slots alone. If the page is full, drag the macro from the Macro Directory. Creating the same shortcut again reuses the original unmodified macro.

Click the shortcut to apply immediately. Attached targets take priority over selected tokens. If any attached target is missing, the macro stops before applying to anyone. Open the assistant to review the list. For a generic preset, select tokens on the canvas first. A round-based duration requires an active combat.

The shortcut reads the current saved preset each time. Replacing that preset can change both the effect and its targets. Reapplying the same effect name and attribute refreshes it. Deleting the preset leaves an inactive shortcut, even if you later create another preset with the same name. Remove obsolete shortcuts in Foundry. Only GMs can run them. The module must remain enabled.

## Targets and presets

Open the wand without a selection. Search by name or folder, then choose a result. Filter to **Scene tokens** or **World actors** to narrow the list. World actors can receive effects without a token on the scene. **Add selected** adds the tokens currently selected on the canvas. The window can stay open as you select them. Click a target chip to remove it, or **Clear** to start again. Removing a target here leaves its active effects alone.

A linked token and its actor share one entry. Unlinked tokens are independent. Choose the unlinked token to change that instance alone, or the world actor to change the original. The list is built when the window opens. Reopen after a scene change or adding new actors.

**Save as preset** stores all listed modifiers, related change settings and duration for this world. Give it a descriptive preset name such as “Might – front rank”. Keep **Remember these targets** ticked to attach the current group. Untick it or save with no targets for a reusable effect. Saving a preset does not apply it or save attack edits. Use **Save changes** for those. Reuse a preset name to replace it after confirmation. The bin deletes a saved definition without ending active effects.

Choose a preset and click **Load**. Attached targets replace the current list. A generic preset keeps your selection. Check the displayed names before choosing **Apply effect**. Missing targets are listed and skipped. Unlinked tokens must be on the current scene and are never substituted by name. Duration starts when applied. You can save a round-based preset outside combat. Start combat before applying it.

Use the beta manifest for future updates.

