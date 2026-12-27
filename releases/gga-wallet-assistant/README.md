# GGA – Wallet Assistant 0.1.1 (Beta)

[Foundry installation manifest](https://raw.githubusercontent.com/Farmeroz/foundry-gurps-modules/main/releases/gga-wallet-assistant/module.json)

## Public beta

Use Collect or Wages for a fixed amount per share. Review the total and individual amounts before confirming. GM Control Sheet 0.5.2 offers optional available funds, total holdings, coin weight, and pending transfer columns.

The active GM opens Party and saves a roster of world characters. Use the Party button in a wallet, the GM Control Sheet toolbar, a configurable shortcut, or a Script macro.

```js
game.modules.get("gga-wallet-assistant").api.openParty()
```

- Shared funds support dollars and defined denominations. Members can contribute. The active GM records expenses and awards. The world can see the roster, shared balances and party history. Keep secret actors and confidential notes out of the party.
- Split new loot credits characters directly. Distribute from fund uses an existing balance. Set shares between 1 and 100. The smaller indivisible remainders stay in the fund. A payout to one member works by selecting only that member.
- Party transfers use the first available dollar account or first matching available carried stack. Create matching physical stacks at zero before settlement. Shared holdings have no carrier. Unlinked scene actors continue to have personal wallets but do not participate in party transfers.
- Open Party > Transfer rules or Configure Settings > Wallet Assistant. Approval defaults on. A player recipient must accept in both modes. Offers reserve nothing. Cancel and reissue after a wallet change. Check Party and the incoming request count on the Party button.
- One active GM session coordinates requests through Foundry whispers. Keep the GM connected and retain chat requests until settled. Clearing chat removes outstanding offers. Avoid editing, reimporting, or deleting affected actors during settlement. An interrupted transaction blocks subsequent shared writes until the active GM uses Recover. Do not repeat a payout.
- Test with two separately logged-in players and a GM in a copy of a world. Verify decline, cancellation, approval, automatic settlement, insufficient funds, missing stacks and stale offers. Split 101 coins in shares 2/1/1 and verify 50/25/25 plus 1 in the fund. Confirm player permissions, private whisper visibility and equipment updates. These workflows have simulated tests but still require live multiplayer confirmation.

## Previous beta

Open Currencies from a wallet and choose Back to wallet to bring the original character window forward. If there are unsaved changes, choose Keep editing or Discard changes. Setup opened from module settings has a Done button. Saving returns to the original wallet automatically. No ledger migration is required.

See the enclosed guide for player instructions on pages 1–3 and GM setup and live checks on pages 4–6. Use the public manifest for automatic updates.

Public beta for Foundry v14 and GURPS Fourth Edition Game Aid 0.18.28. No other modules required. Use a copy of a world and one editor per actor. This build writes real actor flags and equipment quantities.

## Install and open

Extract the complete ZIP into Foundry's user data directory under Data/modules. Check that Data/modules/gga-wallet-assistant/module.json exists. Restart Foundry and enable the module in Manage Modules.

Select one owned token or use your assigned character. Click the wallet under token tools, bind Open Wallet Assistant in Configure Controls, or run this Script macro.

```js
game.modules.get("gga-wallet-assistant").api.open()
```

Look for the wallet on the actor sheet header and beside characters in GM Control Sheet 0.5.1. For a specific actor, pass the Actor document to open(actor). The API also exposes snapshot(actor) for owner access. Windows are keyed by actor UUID including synthetic token actors.

## Alpha 3 | Paying with physical currency

Install over the previous private build and restart Foundry. The ledger format remains compatible. Back up the world before testing, especially before trying to downgrade.

Open **Pay, exchange or move coins**. The GM chooses the world default under Configure Settings > Wallet Assistant > Physical payments.

- **Standard** defaults to exact tender when possible. Otherwise check the seller has the displayed change. The module models your purse only. Select a stack with a zero balance if you want change in that denomination.
- **Strict** requires the exact amount using only the selected coins.
- **Abstract** redistributes the remaining value over selected denominations. This may change the proportions and carried weight.

Choose Pay, enter the price in GURPS dollars (for example 68 or 1/12), select one currency, and untick any stacks to exclude. Only available, carried stacks with assigned denominations can pay. Review the before and after quantities, value and weight before confirming. No stacks are created during settlement. The search is limited to 24 stacks and a bounded number of combinations. If necessary, narrow the selection. The operation refuses inexact amounts.

For a quick test, create denominations worth $100, $10 and $1 in one currency. Start with 3, 4 and 7 respectively. At $68, Standard should show 2, 7 and 9 remaining, worth $279. Try cancelling, then confirm. Under Physical transactions choose Preview reversal and confirm to return to $347. Strict should refuse the same payment from the initial holdings.

**Exchange** uses source quantity, converting at equal GURPS dollar value between two available carried stacks. Choose another amount if the destination precision cannot represent it. **Transfer** moves a quantity between matching stacks on the same character, including storage. Create the destination at quantity zero first if necessary. For payments between characters use Party.

**Arithmetic** works in Available, Set balance and Set count. Plain values replace the quantity. +5 adds five, -2 subtracts two, and +3*10 adds thirty. Dollar account Spend and Transfer remain separate from physical transactions.

### Safety and recovery

The assigned active player gets first editing priority, followed by another active non-GM owner, then a GM. Ties use Foundry user ID. Other sessions can inspect the wallet. Use one session per user. This is client coordination, not a server lock. Avoid concurrent equipment changes, imports and user handovers during a transaction.

The wallet records the planned stack changes on the actor before writing. It rechecks permissions, identity and quantities, then attempts to roll back a failed payment. If interrupted, refresh and inspect the listed original and intended quantities. Choose Restore original counts to undo partial writes. Unexpected external changes block automatic rollback. Reconcile the affected equipment manually to the listed original counts before retrying. Do not unlink or delete pending stacks.

The latest physical payment, exchange or transfer is reversible only while the wallet revision and affected stacks still match. Physical history keeps 15 entries. The account history and its reversal are independent.

## Alpha 2 · First currency in two minutes

Install over the previous private build and restart Foundry. Account data and existing links remain on the actor. For old links, use Set count once with the current number to establish a comparison point before testing an import.

1. As GM open Currencies in a wallet or Manage currencies in module settings. Enter a currency name, a denomination name, and its symbol. Optionally add a small text icon. Reuse the currency name for other denominations in the same system.
2. For a quick test, set GURPS dollars each to 1/12, quantity decimal places to 0, and weight to 50 with Units per lb. Choose Add to draft, Review changes, and Save world currencies. Draft edits are local until saved. JSON export includes the draft. Import replaces the draft and shows a comparison before saving.
3. As a player open Create currency stack. Select the denomination, Carried, and 12 units. Check the preview and click Create once. Expect an additional $1 and 0.24 lb. Check equipment before retrying if any update fails. GGA may already have created the item.
4. Try Other equipment and an expanded purse. GGA allows nesting inside equipment, so choose a real container. Move stacks on the GGA sheet. The wallet follows unique IDs. Access can be toggled independently for carried stacks.
5. To use existing equipment instead, choose Link existing equipment. Choose a matching definition or leave the native values. Assign matching denomination also works after linking. Unit value, weight, and precision must match. Unlinking preserves the equipment. The wallet never applies a rate change across characters automatically. If you intend to change existing terms, unlink, update the equipment in GGA, and relink.
6. Change the quantity on the character sheet. Refresh and try Keep, then change it again and try Restore. A missing, renamed, revalued or ambiguous stack needs manual review. No guessing by name.

Rates retain the entered fraction in setup. GGA stores numeric unit values and weights. Displayed money rounds to cents and GGA weight summaries may truncate. Quantities support up to six decimal places, subject to the character importer's own limits.

## First session

1. Receive 100 in On hand. Add a Bank account with Available unchecked. Transfer 40 from On hand to Bank. Expect $60 available and $100 total.
2. Spend 12.50 from On hand. Expect $47.50 available and $87.50 total. Expand Account history and reverse it. Set balance replaces the selected account amount. History keeps 30 entries and can reverse only the latest account action.
3. Link an existing currency stack with a unique equipment UUID. Never enter the same money as a dollar balance as well. Set count changes GGA equipment directly. Unlink removes only the association. Account undo cannot reverse stack edits.
4. Change the count on the character sheet and refresh. Confirm totals follow. Check encumbrance on the sheet. Wallet weight is raw carried coin weight before any container or equipped-only adjustments. Other equipment contributes only to total holdings. A stored stack in a carried bag still weighs something.
5. Reimport a test character and check counts. Existing GGA quantity preservation settings apply. An unresolved link is excluded until reviewed and relinked. GGA supplies the current count. Choose Keep to accept an outside change, or Restore to write the previous wallet count back to equipment. Edits never write back to GCS or GCA files.

## Limits and verification

The account buttons operate on dollars. Physical payments use assigned denomination rates and stack quantities. Display totals round to cents.

Run node --test tests/*.test.mjs with Node 24 and linkedom installed for DOM tests. The suite uses simulated documents. Separately checked the GGA 0.18.28 updateEqtCount method with stub documents in both item modes and both ignore-quantity settings. No live Foundry verification yet.

In a test world repeat steps 1–5 as GM and player. Check linked and unlinked tokens, two same-name characters, collapsed containers, GM roster rerenders, light and dark themes, and ordinary ammunition use with Ammo & Resource Assistant enabled. Confirm no ammo counts or unrelated flags change when using currency. Report versions, import source, equipment mode, and reproduction steps.

## Alpha 1.1 changes

Click Available or its pencil, type a new total, and press Enter or Save. Escape or Cancel discards the edit. The named available dollar account absorbs the difference. Choose another available account if needed. Stored accounts and physical coins remain unchanged. Reverse a saved edit through Account history.

The wallet now keeps its actor reference private to avoid detection as a character sheet by Additional Attributes. Existing wallet data needs no migration.
