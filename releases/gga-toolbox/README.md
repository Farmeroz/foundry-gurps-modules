# GGA Toolbox 0.1.2 (Beta)

[Foundry installation manifest](https://raw.githubusercontent.com/Farmeroz/foundry-gurps-modules/main/releases/gga-toolbox/module.json)

A personal launcher for GURPS 4e Game Aid 0.18.28 on Foundry v14. Enable Toolbox in Manage Modules. All other assistants are optional.

## First session

1. Select Token Controls and click the toolbox. Pick a tool, or choose **Full panel** for larger buttons. The compact launcher closes after use unless pinned. The full panel stays open.
2. In **Edit layout**, choose compact or full as your default. Choose icons, names, or details, a button size, and one to five columns. Drag tools within a group and move whole groups by their headings. Arrow buttons also work.
3. Star favourites, hide unwanted tools with the eye, or pin individual canvas shortcuts. Under **Toolbar buttons**, choose **Toolbox only** to hide all supported launch buttons, **Toolbox + pinned** (default) to keep your selection, or **Show all** to restore normal module buttons. Pins survive mode changes. The eye affects only the launcher list. Toolbar changes refresh immediately. Use Reload UI if prompted. Disabling Toolbox restores the normal controls. Settings are personal.
4. Search in Tools or select **Favourites**. Drag a tool onto your hotbar if you can create script macros. Configure keyboard shortcuts in Configure Controls. You can always get back through Module Settings → GGA Toolbox → Edit layout.
5. **Modules** shows active modules by default. Clear **Active only** to see the whole bundled catalogue, including disabled or missing modules. Filter by beta or by items needing attention. Update hints compare against this release's catalogue. There is no live update feed. A GM can copy manifest URLs and open Manage Modules.

Some modules work in the background or add features to existing sheets. They appear in Modules even when they have no separate window. The launcher checks availability and user role and passes control to the original module, which handles actor selection and permissions.

## Script macros and extensions

```js
game.modules.get("gga-toolbox")?.api?.open()
game.modules.get("gga-toolbox")?.api?.launch("gga-wallet-assistant.wallet")
```

An active module can register a command at startup. Replace the example ID and callback with your module's own. Keys are unique per module.

```js
Hooks.once("ggaToolboxReady", api => api.register("my-module", {
  key: "notes", label: "Notes", group: "Character",
  icon: "fa-solid fa-book", gm: false,
  allowed: () => !!game.user.character,
  run: () => game.modules.get("my-module").api.open()
}))
```

Keep permission checks in the command itself. The launcher filters visible actions for convenience.
