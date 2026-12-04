# Rawaq web — architecture contract (read before adding code)

Angular 22, standalone, zoneless, OnPush, signals. Two areas: public site `/` (phase 4) and factory system `/admin`.

## Layers (dependencies point inward only)
`features/*` → `data/ports` + `domain` + `shared` + `core`.  `data/mock` implements `data/ports`.  `domain/*` imports NOTHING from Angular or other layers.

- `domain/<area>/*.ts` — entities + pure business rules (functions). Unit-testable without TestBed.
- `data/ports/tokens.ts` — one `InjectionToken<Repository<T>>` per collection. Features inject tokens, never `LocalRepository`.
- `data/mock/` — `LocalRepository` (localStorage) + seed. New collections: add seed function + `{provide: TOKEN, useValue: new LocalRepository(key, seed)}` in `mock.providers.ts` (or your own `provideXxxMock()` registered in app.config).
- `data/entity-store.ts` — `EntityStore<T>`: base class for facades (signals `items`, `load()`, `save()`, `remove()`, `byId()`).
- A feature **facade** = `@Injectable({providedIn:'root'}) class XFacade extends EntityStore<X>` in `features/admin/<area>/x.facade.ts`; derived data via `computed()`. Pages inject facades only.
- Pages: `features/admin/<slug>/<slug>.page.ts` with **default export**, `ChangeDetectionStrategy.OnPush`, external `.html`/`.scss` when > ~40 lines. Sub-components live beside the page.

## UI rules
- Colors/spacing ONLY from CSS variables in `src/styles/_tokens.scss` and the global classes in `_base.scss` (`.page .kpi .kpis .pill .tbl .toolbar .tabs .seg .steps .board .bcol .bc .modal .alert .hbars .acts .kv .grid2 .cols`). No hard-coded hex in components (use `var(--ok)`, `var(--bad)`, etc.). Must look right in light + dark.
- Use `shared/ui` (`Icon, Modal, Pill, Empty, PageHead, Confirm, TPipe, KwdPipe, FDatePipe`). Add new icons to the PATHS map in `shared/ui/icon.ts` (append only).
- RTL-first: use logical CSS properties (`margin-inline-start`, `inset-inline-end`, `text-align: start`). Never `left/right`.
- Money: `{{ x | kwd }}` (3 decimals). Dates: `| fdate`. Digits are Latin (0-9) in both languages.
- i18n: every visible string through `I18n` keys. Each feature has `features/admin/<slug>/<slug>.i18n.ts` exporting `Messages {ar, en}` (key prefix `<slug>.`), registered in the page constructor: `inject(I18n).add(MESSAGES)`. Common keys already exist in `src/app/i18n/common.ts` (status.*, stage.*, pay.*, ctype.*, color.*, family.*, level.*, common.*) — reuse, don't duplicate. Entity data with both languages uses `i18n.pick(ar, en)`.
- Forms: signals + plain `<input>`/`[value]`/`(input)`; validate required fields; show `.alert.bad`. Use `Confirm.ask()` before deletes and `Toast.show()` after saves.
- Accessibility: buttons are `<button>`, labels wrap inputs (`label.field`), dialogs via `<app-modal>`.
- Do NOT edit files owned by another module, `styles/_base.scss`, `_tokens.scss`, `core/*`, `app.routes.ts` or `admin.routes.ts`. If you need a shared change, append to your own module and note it in your final report.

## Behaviour reference
The original single-file prototype (`نظام رواق الكويت (12) (2).html`, stripped copy at the scratchpad `rawaq.html`) is the functional reference for existing screens; improve it, don't copy its code.
