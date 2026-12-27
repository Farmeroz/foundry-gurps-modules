import { ID } from "./core.mjs";

export function commandText(message) {
  return String(message ?? "")
    .replace(/<\/?p\b[^>]*>/gi, "\n")
    .replace(/<br\s*\/?\s*>/gi, "\n")
    .replace(/&nbsp;/gi, " ")
    .trim();
}
export function isCommand(message) {
  return /^\/attributes\s*$/i.test(commandText(message));
}
export function actorFromEntry(entry) {
  const el = entry?.[0] ?? entry;
  const data =
    el?.closest?.("[data-entry-id], [data-document-id], [data-actor-id]")
      ?.dataset ??
    el?.dataset ??
    {};
  return game.actors.get(
    data.entryId ??
      data.documentId ??
      data.actorId ??
      entry?.data?.("documentId"),
  );
}
export function registerChatProcessor(open) {
  const registry = globalThis.GURPS?.ChatProcessors;
  if (!registry?.registerProcessor) return false;
  registry.registerProcessor({
    matches: isCommand,
    usagematches: () => false,
    isGMOnly: () => false,
    help: () => "/attributes: open Additional Attributes",
    process: async () => {
      await open();
      return true;
    },
  });
  return true;
}
export function registerLaunchers(open) {
  let nativeChat = false;
  Hooks.once("ready", () => {
    nativeChat = registerChatProcessor(open);
  });
  Hooks.on("chatMessage", (_log, message) => {
    if (!isCommand(message)) return true;
    // A native processor lets GGA handle HTML, multiline commands, and its chat lifecycle.
    if (nativeChat) return true;
    open();
    return false;
  });
  const directory = (_app, items) => {
    if (items.some((i) => i.name === "Additional Attributes")) return;
    items.push({
      name: "Additional Attributes",
      icon: '<i class="fas fa-diagram-project"></i>',
      condition: (entry) => !!actorFromEntry(entry)?.isOwner,
      callback: (entry) => {
        const actor = actorFromEntry(entry);
        if (actor?.isOwner) open({ actor, tab: "character" });
      },
    });
  };
  Hooks.on("getActorContextOptions", directory);
  Hooks.on("getActorDirectoryEntryContext", directory);
  const hud = (app, html) => {
    const actor = (app.document ?? app.object?.document ?? app.object)?.actor;
    const root = html?.[0] ?? html;
    if (
      !actor?.isOwner ||
      !root?.querySelector ||
      root.querySelector("[data-aa-hud]")
    )
      return;
    const button = document.createElement("button");
    button.type = "button";
    button.className = "control-icon";
    button.dataset.aaHud = "true";
    button.title = "Additional Attributes";
    button.setAttribute("aria-label", "Additional Attributes");
    button.innerHTML = '<i class="fas fa-diagram-project"></i>';
    button.addEventListener("click", (event) => {
      event.preventDefault();
      event.stopPropagation();
      open({ actor, tab: "character" });
    });
    (
      root.querySelector(".col.right") ??
      root.querySelector(".col.left") ??
      root
    ).append(button);
  };
  Hooks.on("renderTokenHUD", hud);
}
