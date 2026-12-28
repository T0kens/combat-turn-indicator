# Combat Turn Indicator — prototype 0.3.0

## Features
- Adds **Your Turn** and **End Turn** to the Character context menu.
- Stores the active turn in Scene Metadata and displays a full-screen turn banner.
- Adds **Manage Conditions** to a Character's context menu.
- Stores active conditions in that Character item's metadata, so conditions remain attached to the character.
- Includes the 15 standard D&D 5e conditions and room-wide custom conditions.
- Condition changes are synchronized through Owlbear Rodeo scene updates.
- Optionally show or hide a condition badge attached to each Character token.
- Show all active conditions for the current character in the turn banner.

## Run
```bash
npm install
npm run dev
``
Register `http://localhost:5173/manifest.json` as a custom extension in Owlbear Rodeo.

## Build
```bash
npm run build
``
Host the contents of `dist/` on HTTPS and register its `manifest.json` URL.

## Notes
- Condition editing requires UPDATE permission on the selected Character item.
- Custom conditions are stored in Scene Metadata and are shared by the room.
- Active conditions are stored in the selected Character item's Metadata.
- The condition manager opens from the selected Character's context menu.
- Token badges are controlled independently for each Character using the “Show Conditions on Token” switch. Hiding a badge does not delete its conditions.
- The turn banner reads the active conditions from the current Character item.
- Replace the example namespace in `src/constants.ts` with a namespace you control before publishing.
