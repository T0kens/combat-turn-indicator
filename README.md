# Combat Turn Indicator — prototype 0.1.0

## What this version does
- Adds **Your Turn** to the context menu for one selected Character-layer item.
- Adds **End Turn** when the selected item is active.
- Stores the active turn in Scene Metadata.
- Opens a transparent full-screen modal on connected clients while a turn is active.
- Hides the overlay when the turn ends or the scene changes.

## Requirements
- Node.js 20+ and npm
- Owlbear Rodeo room with permission to add a custom extension

## Run
```bash
npm install
npm run dev
```
Then add this URL in Owlbear Rodeo's custom extension flow:
`http://localhost:5173/manifest.json`

The development server must be reachable from the browser running Owlbear Rodeo. For another device, use the Linux computer's LAN IP instead of localhost.

## Build
```bash
npm run build
```
Host the contents of `dist/` on HTTPS and register its `manifest.json` URL.

## Ownership
The context-menu buttons require UPDATE permission on the selected item. Configure Owlbear's Character layer permissions as **Owner Only** so players can update only their own characters. The GM retains broader control. This prototype does not independently verify character ownership.

## Known prototype limitations
- The full-screen transparent modal must be tested in a live Owlbear room to confirm its HUD behavior across browsers and screen sizes.
- Pointer events are disabled for the overlay, so End Turn is triggered from the active token's context menu.
- Simultaneous activations use last-write-wins; no transactional lock is implemented.
- If the token is deleted, the active turn is cleared.
- Replace `com.example.combat-turn-indicator` in `src/constants.ts` with a namespace you control before publishing.
