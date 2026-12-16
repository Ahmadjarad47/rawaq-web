# Configurator Wall Preview Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** The configurator preview shows the door installed on a wall by default; 3D is a switch away.

**Architecture:** A new standalone `DoorWall` component draws a CSS wall/floor scene sized in centimetres with
container-query units and puts the existing SVG `DoorArt` in it. The configurator holds `previewKind` and mounts the
WebGL `DoorViewer` only for '3d'.

**Tech Stack:** Angular 21 signals, SCSS, Vitest (ng test).

**Spec:** docs/superpowers/specs/2026-12-16-wall-preview-design.md

## Global Constraints
- No three.js import from the wall view (the 3D chunk stays lazy).
- Arabic + English strings in `site.i18n.ts`; RTL-safe (logical props, size lines physical left/top on purpose).
- `DoorArt` defaults unchanged for every other caller (thumbnails, admin, 3D fallback).

## Review Focus
- Max door 150 × 260 cm must stay inside the scene with its labels (scene height ≥ door + 70 cm).
- No product chosen yet (step 1): wall view shows the placeholder door and no price badge.
- Concealed family: casing stays hidden (no `frameColor` on a hidden frame).
- Step 6 «watch installation» must switch to 3D and start the simulation.
- Dark theme: the wall stays a real wall colour; badges stay readable.

---

### Task 1: DoorArt casing colour + grain
**Files:** Modify `src/app/features/site/ui/door-art.{ts,html,scss}` · Test `src/app/features/site/ui/door-art.spec.ts`
**Produces:** `DoorArt.frameColor = input<string | null>(null)`, `DoorArt.grain = input(false)`.
- [ ] Test: with `frameColor='#123456'` the `.frame` rect has `fill` #123456; with `grain` a `.grain` rect exists; defaults: neither.
- [ ] Implement; grain = rect over the leaf with a per-instance feTurbulence filter (unique id), opacity from colour lightness.
- [ ] Run `npx ng test --include src/app/features/site/ui/door-art.spec.ts` → PASS. Commit.

### Task 2: DoorWall component
**Files:** Create `src/app/features/site/ui/door-wall.{ts,html,scss,spec.ts}`; Modify `src/app/features/site/site.i18n.ts`
**Consumes:** Task 1 inputs. **Produces:** `<app-door-wall [spec]="DoorSpec" [price]="number|null" [colorName]="string" [label]="string" />`,
exported `WALL_COLORS: readonly { id: string; hex: string }[]` (5 entries, first = default).
- [ ] Test: renders `90 سم` and `210 سم` labels for a 90×210 spec; price badge only when `price` is a number; clicking the
      3rd wall dot sets `--wall` on the scene to `WALL_COLORS[2].hex` and marks it `aria-pressed`.
- [ ] Implement scene (wall, skirting, floor, shadows, door box sized `cm × --s`, size lines, badges, wall dots).
- [ ] Run the spec → PASS. Commit.

### Task 3: Configurator integration + mobile
**Files:** Modify `src/app/features/site/configurator/configurator.page.{ts,html,scss}`, `site.i18n.ts`
- [ ] `previewKind = signal<'wall' | '3d'>('wall')`; segmented switch (role=group, aria-pressed) above the preview;
      `showInstall()` sets '3d' then 'install'; `layout.wide` only when 3D install.
- [ ] Phone heights: wall view `clamp(280px, 44svh, 400px)`.
- [ ] `npx ng test` whole suite + `npx ng build` → green. Commit.

### Task 4: Browser check
- [ ] Desktop + 375 px: wall view default, colour/size/accessory changes reflect live, switch to 3D and back, step-6 install. No console errors.
