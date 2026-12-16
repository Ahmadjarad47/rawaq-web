# Configurator: "door on a wall" preview (default) with 3D as an option

Date: 2026-12-16 · Approved by the owner in chat.

## Intent
While a customer designs a door in the configurator they should see it as if it were already installed on a real wall
(like the Doors company reels: wall, floor, size lines, instant price), not a 3D model first. 3D stays available as an
option. The UX must be very simple, above all on phones.

## Goals
- The configurator preview opens on the wall view; 3D only on request.
- The wall view follows model, size, colour and accessories live (no WebGL, no three.js download).
- Size lines (width above the door, height beside it), an instant-price badge and a colour badge on the picture.
- The customer can try 4–5 wall colours.
- One clear switch «على الجدار | 3D» above the preview; the installation simulation (step 6) switches to 3D by itself.
- Phones: preview on top, nothing on it but the badges, wall colours and the switch.

## Non-goals
- Product photos in the wall view (needs cut-out photos; later).
- Changing the door detail page or the admin 3D viewer.

## Anti-goals
- A busy preview with many buttons; loading three.js for customers who never ask for 3D.

## Approaches
1. **Wall scene in HTML/CSS around the existing SVG door art (chosen).** Instant, light, works for every model, reuses
   `door-art` which already follows family/size/colour/accessories.
2. 3D engine locked to a front camera with its wall: most realistic material, but heavy on phones and defeats the goal.
3. Uploaded product photos on a wall: most real, but only where the admin uploaded cut-out photos per colour.

## Design
- New `app-door-wall` (src/app/features/site/ui/door-wall.*): wall (chosen colour, top light, plaster grain), floor and
  skirting, contact shadow, door scaled in real centimetres (scene ≈ 300 cm tall, so size changes are visible), casing in
  the door colour, wood grain on the leaf, size lines, price + colour badges, wall-colour dots.
- `door-art` gains `frameColor` (casing colour) and `grain` (subtle wood grain) inputs; defaults keep today's look.
- Configurator: `previewKind = 'wall' | '3d'` (default 'wall'), segmented switch, 3D viewer mounted only for '3d';
  «watch installation» sets '3d' + install.

## Left to the builder
Exact colours, spacing, wall palette, animation timings.
