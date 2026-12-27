import { ID } from "./adapter.mjs";
import { appearance } from "./markers.mjs";

export function savedPreset(id) {
  if (!game.user.isGM) throw Error("Only a GM can use buff shortcuts.");
  const p = game.settings.get(ID, "presets").find((x) => x.id === id);
  if (!id || !p)
    throw Error(
      "This preset is unavailable. Choose a saved preset in Buff & Effect Assistant.",
    );
  return p;
}

export async function createShortcut(id) {
  const p = savedPreset(id);
  const command = `const assistant = game.modules.get("${ID}")?.api;
if (!assistant?.applyPreset) return ui.notifications.warn("Enable Buff & Effect Assistant alpha.3 or later.");
return assistant.applyPreset(${JSON.stringify(id)});`;
  const user = game.user;
  let macro = game.macros.find(
    (m) =>
      m.type === "script" &&
      m.command === command &&
      m.getFlag(ID, "preset") === id &&
      m.isOwner,
  );
  if (!macro)
    macro = await Macro.create({
      name: "Buff – " + p.name,
      type: "script",
      img: appearance(p.values).img || "icons/svg/aura.svg",
      command,
      ownership: { default: 0 },
      flags: { [ID]: { preset: id } },
    });
  if (!macro?.id) throw Error("Foundry did not create the macro.");
  const bar = user.hotbar;
  const existing = Object.keys(bar || {}).find((k) => bar[k] === macro.id);
  if (existing)
    return macro.name + " is already in hotbar slot " + existing + ".";
  const page = ui.hotbar?.page;
  if (
    bar &&
    Number.isInteger(page) &&
    page >= 1 &&
    page <= 5 &&
    user.assignHotbarMacro
  ) {
    for (let i = 1; i <= 10; i++) {
      const slot = (page - 1) * 10 + i;
      if (bar[slot]) continue;
      try {
        await user.assignHotbarMacro(macro, slot);
        return macro.name + " added to page " + page + ", position " + i + ".";
      } catch (error) {
        console.warn(ID, error);
        break;
      }
    }
  }
  return (
    macro.name +
    " is in the Macro Directory. Drag it to your preferred hotbar slot."
  );
}
