# Combat Turn Indicator — prototype 0.4.1

## Features
- Adds **Your Turn** and **End Turn** to the Character context menu.
- Displays the local turn banner immediately from the clicked token, then synchronizes the active turn through shared Scene Metadata so connected players receive the same banner.
- Adds a shared **Active Turn** marker to the active Character token using one transparent SVG attachment containing four tight-fit cyan-blue corner brackets with rounded ends. Marker creation starts immediately and runs in parallel with turn-state synchronization.
- Removes the previous token's Active Turn marker when the turn changes or ends.
- Reads the turn banner character name from the editable text label on the Owlbear token; falls back to the token item name when the label is blank.
- Updates the turn banner on every connected player's browser when the token label is edited.
- Adds **Manage Conditions** to a Character's context menu.
- Stores active conditions in that Character item's metadata, so conditions remain attached to the character.
- Includes the 15 standard D&D 5e conditions and room-wide custom conditions.
- Condition changes are synchronized through Owlbear Rodeo scene updates.
- Optionally show or hide a condition badge attached to each Character token.
- Show all active conditions for the current character in the turn banner.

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
- The turn banner reads the active conditions from the current Character item.
- The Active Turn corner marker is one transparent SVG image attachment created by the player who starts the turn and stored on the Character token. Marker synchronization checks only the selected token's attachments to avoid scanning the full scene.
- Replace the example namespace in `src/constants.ts` with a namespace you control before publishing.
