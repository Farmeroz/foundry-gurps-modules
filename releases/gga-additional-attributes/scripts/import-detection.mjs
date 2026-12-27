import { ID } from "./core.mjs";
import { scanSource } from "./source-import.mjs";

// Public entry point also allows importers to supply a completed GCS source.
export function reviewCompletedImport(actor, text, review) {
  if (!game.user.isGM || !actor?.isOwner) return false;
  const source = scanSource(text);
  if (!source.attributes.length) return false;
  review(actor, source);
  return true;
}
export function registerImportDetection(Importer, review) {
  if (typeof Importer?.prototype?.importActorFromGCS !== "function")
    throw Error(
      "GGA's GCS importer is unavailable. Manual source review remains available.",
    );
  // Alias the original class, allowing libWrapper to cooperate with other modules.
  globalThis.GGAAdditionalAttributesImporter = Importer;
  libWrapper.register(
    ID,
    "GGAAdditionalAttributesImporter.prototype.importActorFromGCS",
    async function (wrapped, text, ...args) {
      const result = await wrapped(text, ...args);
      if (result === true && game.settings.get(ID, "autoReviewGCS")) {
        try {
          reviewCompletedImport(this.actor, text, review);
        } catch (error) {
          console.warn(`${ID}: source review unavailable`, error);
          ui.notifications.warn(
            "Character imported. Additional attributes need manual source review.",
          );
        }
      }
      return result;
    },
    "WRAPPER",
  );
}
