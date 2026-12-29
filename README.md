# Combat Turn Indicator — prototype 0.6.1

## Features
- Adds **Your Turn** and **End Turn** to the Character context menu.
- Shows a compact **Your Turn** card in an anchored Owlbear popover, including the character portrait, name, and active Conditions. Clicking the portrait focuses the scene on that character. The card uses a small popover rather than a full-screen modal, leaving the rest of the map available for interaction.
- Refreshes the card when the active character's label or Conditions change. Turn state is synchronized through shared Scene Metadata so connected players see the same turn.
- Displays the **Active Turn** marker using one transparent SVG attachment containing four tight-fit cyan-blue corner brackets with rounded ends. Each player renders a local copy from the shared Active Turn state, avoiding a room-wide item write.
- Removes the previous token's Active Turn marker when the turn changes or ends.
- Reads the active character name from the editable text label on the Owlbear token; falls back to the token item name when the label is blank.
- Adds **Manage Conditions** to a Character's context menu.
- Stores active conditions in that Character item's metadata, so conditions remain attached to the character.
- Includes the 15 standard D&D 5e conditions and room-wide custom conditions, using familiar emoji icons for consistent cross-device display.
- Allows each standard condition to have its own room-synchronized color; custom conditions can be created, assigned an editable emoji icon, recolored, reset, and deleted from the two-column manager layout; active conditions can also be cleared together with a confirmation.
- Condition changes are synchronized through Owlbear Rodeo scene updates, with serialized writes to avoid stale updates.
- Token condition badges are placed from the token’s upper-right edge downward; badge frames and letters are created together to reduce partial rendering.
- Optionally show or hide a condition badge attached to each Character token.
- Uses a bounded popover for the turn card and never opens a full-screen modal over the scene.

## Install the hosted extension
Add this manifest URL to Owlbear Rodeo:

`https://t0kens.github.io/combat-turn-indicator/manifest.json`

Enable the extension in the room. Each player who joins the room will load the extension in their own browser.

## Development
```bash
npm install
npm run dev
```
Register `http://localhost:5173/manifest.json` as a custom extension in Owlbear Rodeo for local development.

## Build
```bash
npm run build
```
The build output is written to `dist/`. GitHub Actions automatically publishes this folder to GitHub Pages when `feature/player-conditions` is updated.

## Notes
- Condition editing requires UPDATE permission on the selected Character item.
- Custom conditions are stored in Scene Metadata and are shared by the room.
- Active conditions are stored in the selected Character item's Metadata.
- The condition manager opens from the selected Character's context menu.
- Token badges are controlled independently for each Character using the “Show Conditions on Token” switch. Hiding a badge does not delete its conditions.
- The Active Turn corner marker is a local SVG attachment rendered independently by each connected player from shared Scene Metadata. Older shared markers are removed when possible during migration.
- Replace the example namespace in `src/constants.ts` with a namespace you control before publishing.
