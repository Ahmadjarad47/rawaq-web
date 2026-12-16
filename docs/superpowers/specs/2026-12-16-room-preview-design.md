# Door preview: a real room instead of a drawn wall — design and roadmap

Date: 2026-12-16 · Owner: "the wall isn't nice and isn't real, design something stronger, do the best" (left the how to us).

## Why
The first "on the wall" view (2026-12-16 morning) drew the room in CSS and the door in SVG. However well tuned, it reads as an
illustration. The 3D engine already models the door properly (frame depth, panels, hinges, lever handle, PBR materials), and
its marketing stills look far more real. The customer must feel the door is already installed, on phones first.

## Approaches considered
1. **A fixed-camera 3D room (chosen).** The existing door rig in a room built for the purpose: painted plaster wall,
   skirting, oak parquet in true perspective, side window light with soft shadows, a ceiling wash down the wall. Level camera
   (verticals stay straight), no orbit, renders only when something changes. Live with size, colour and accessories.
   Cost: the three chunk (~160 kB br) loads lazily near the viewport; the drawn room stays as the instant placeholder and the
   fallback without WebGL.
2. Better 2D (photo textures in SVG, a room photo behind): light, but the door stays flat — "nice", never "installed".
3. Pre-rendered photos per model × colour: the prettiest, but cannot follow custom sizes or accessories.

## Done in this step (phase 1)
- `shared/three/room-engine.ts` (RoomEngine) + `room-textures.ts` (generated parquet, plaster, contact strip; no downloads).
- `<app-door-wall>` keeps its API; it mounts RoomEngine lazily and lays the size lines on the projected leaf
  (`ScreenRect`, from the leaf's own bounds so sliding leaves are measured where they hang).
- Framing is for a reference door (≥ 2.3 m × 1.1 m): a bigger door really looks bigger; headroom for the badges.
- Main bundle unchanged (507.5 kB); 3D room ready < 1 s after load with a warm cache.

## Roadmap (best order)
| # | Step | What the customer sees | Needs |
|---|------|------------------------|-------|
| 2 | **Real photo textures** (CC0, ambientCG / Poly Haven): wood grain for wood colours, fine PVC foil, plaster, parquet, 1k webp, KTX2 later | grain and floor that look photographed | owner OK to download ~1–2 MB of CC0 files into `public/textures` |
| 3 | **The factory's own colours**: admin uploads a swatch photo per colour (Part 28 media), used as the leaf texture | exactly the foil they will receive | small API + admin field |
| 4 | **Architrave look** in the room even when the casing is not bought? (no: shows what is ordered) — instead a clearer "with casing" before/after when toggling the accessory | the casing difference is obvious | — |
| 5 | **Contact shadows / AO pass** (N8AO-style, high-end devices only) | deeper corners, the door sits in the wall | perf budget check on a mid phone |
| 6 | **"Save / send the picture"**: snapshot to WebP and share (WhatsApp) with price and size | customer sends it to family | uses the existing snapshot path |
| 7 | **Room presets**: majlis (warm), bedroom (light), bathroom (tile floor) | their own room | 2–3 extra floors/walls |

## Anti-goals
- Orbit controls or busy toolbars in this view (3D stays a separate, optional view).
- Loading three on pages that never show the preview.
