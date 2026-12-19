# react-trystero-dexie

A free whiteboard with no account and no backend. Each browser keeps one board, with its images, in IndexedDB ([Dexie](https://dexie.org)). Live sessions go straight between browsers over WebRTC ([Trystero](https://github.com/dmotz/trystero)).

It is SketchFlow's free canvas as a standalone app: the same drawing engine and tools as a SketchFlow board, without the server.

## Run it

Needs Node 22.12 or later.

```bash
npm install
npm run dev        # http://localhost:5173
npm test           # Vitest
npm run build      # type-check, then a static build in dist/
```

The build is static files, so any static host works. Serve `index.html` for unknown paths so live links (`/?room=…`) load.

| Variable | Default | What it sets |
|---|---|---|
| `VITE_SKETCHFLOW_URL` | `https://sketchflow.online` | Where "Sign up" and "Create a workspace" lead |

## What's on the board

- **Drawing:** every tool from the SketchFlow toolbar: shapes, arrows and lines, freehand, text, notes, frames, web embeds, draw to shape, laser pointer, bucket fill, lasso, eraser and the icon library.
- **Images:** picked, pasted or dropped. Up to 30 per board, 5 MB each.
- **Diagrams:** Mermaid source turned into a vector diagram (More tools > Mermaid to SketchFlow), and edited again later.
- **Menu:** command palette, import and export (PNG, SVG, PDF, JSON), quick-create settings, light, dark or system theme, canvas colour, reset.
- **Live sessions:** Share > Start session makes a link (and a QR code). Everyone with it draws together, with names, cursors and avatars. Stop session leaves the room; the board stays in this browser.

Presentations, comments and read-only links come with a paid SketchFlow workspace, so their buttons lead there.

## How it works

| Piece | Where |
|---|---|
| Page and room join | [src/pages/FreeBoardPage.tsx](src/pages/FreeBoardPage.tsx) |
| Editor around the canvas | [src/components/local/LocalBoardEditor.tsx](src/components/local/LocalBoardEditor.tsx) |
| Storage (board and images) | [src/features/local/localBoards.ts](src/features/local/localBoards.ts) |
| Live room | [src/features/local/p2pRoom.ts](src/features/local/p2pRoom.ts) |
| Drawing engine | [src/features/canvas/](src/features/canvas/) |

- **Saving:** each change is written to IndexedDB about a second and a half after you stop drawing. Image files are stored next to the board, in their own table.
- **Joining:** peers find each other through public Nostr relays, then connect directly. When someone joins, everyone sends them their board. Each change after that goes to every peer as a batch.
- **Images in a session:** a peer that receives an image it doesn't have asks the sender for the file, then saves it.
- **Privacy:** board content and images go only between the browsers in the room, encrypted by WebRTC. The relays see only that someone is looking for a room.

## Limits to know about

- **Connections:** with no relay server (TURN), direct connections fail on some networks, such as strict company firewalls, some mobile carriers and some VPNs. People there can't join.
- **Relays:** finding peers depends on public Nostr relays. If they're down, joining fails or is slow.
- **Edits at the same moment:** two people changing the same shape at the same moment can end up seeing different results, because no one decides which edit wins.
- **Deletions after reconnecting:** joining swaps whole boards and merges them, so a shape deleted while someone was away can come back.
- **Room size:** everyone connects to everyone, so a session gets heavy past about 5 to 8 people.
- **No shared copy:** when everyone leaves, each person keeps what their browser had, and those copies can differ.
- **One board per browser:** clearing site data deletes it. Export it as JSON to keep a copy.

Per-shape version numbers and remembered deletions would fix the two sync issues without adding a server.

## Icons

Icon packs are served from `public/icons/`. Their licences are in [public/icons/LICENSES.md](public/icons/LICENSES.md).
