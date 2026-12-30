# Combat Turn Indicator

A multi-user Owlbear Rodeo extension for turn indication, Conditions, and on-token Combat Stats.

Current production release: **0.9.31**.

## Current features

- **Your Turn / End Turn** context-menu actions and a compact Your Turn popover.
- A local Active Turn marker rendered by each connected client.
- **Manage Conditions** with the 15 standard D&D 5e Conditions, custom Conditions, colors, and token badges.
- **Manage Combat Stats** for HP, Max HP, Temporary HP (THP), and Armor Class (AC).
- On-token Stat display: HP Label inside the Token, with THP and AC badges above it.
- THP appears only when greater than zero. THP stays left of AC; the badge group is right-aligned. If only one badge exists, it remains right-aligned.
- Stat overlays use the Token's unrotated 0-degree geometry and scale with Token dimensions, not viewport zoom.
- The HP Label displays `Current HP / Max HP` and its bar. It contains no percentage or THP value and stays inside the Token so it does not cover the Token name.

## Player visibility and data

- The GM's browser-local storage is the authoritative source for Combat Stats, scoped by room, scene, and Token.
- **Show HP Bar to Players** controls whether player clients receive HP current, maximum, and Temporary HP values for the on-token HP Label and THP badge.
- AC is shared with room participants independently of the HP visibility switch.
- Therefore, when HP display is enabled, players can read the same on-token HP values and THP badge as the GM; AC is also visible to players. These values are placed in shared Owlbear Scene Metadata and are readable by room participants/extensions. Do not treat this as private player data.
- Exact stats remain in the GM's local storage as the canonical editable record. They do not automatically sync to another GM browser/device.

## Install the hosted extension

Add this manifest URL to Owlbear Rodeo:

`https://t0kens.github.io/combat-turn-indicator/manifest.json`

Enable the extension in the room. Each participant loads the extension in their own browser.

## Development

```bash
npm install
npm run dev
```

Register `http://localhost:5173/manifest.json` as a custom extension in Owlbear Rodeo for local development.

## Test and build

```bash
npm test
npm run build
```

The build output is written to `dist/`. GitHub Actions publishes it to GitHub Pages when the `feature/player-conditions` branch is updated.

## Notes

- Combat Stats editing is GM-only.
- Exact editable records are scoped by room, scene, and Token ID in the GM browser's local storage. Clearing browser site data can remove them.
- Condition editing requires UPDATE permission on the selected Character item.
- Custom Conditions and Active Turn state are shared through Scene Metadata; active Conditions are stored in the selected Token's Item Metadata.
- Prototype-only HP test menus and prototype assets have been removed from the production build. Historical prototype menu registrations and local test overlays are cleaned up by the production extension.
