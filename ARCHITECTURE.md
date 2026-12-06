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

## Angular Material (admin only)

The **admin** area uses Angular Material (M3) for every control. The public site never imports Material.

- Theme: `src/styles/admin-material.scss` (palette `_theme-colors.scss`, brass/charcoal mapped onto the `--brass/--card/--ink…` tokens). It is a separate CSS bundle (`admin-material.css`, `inject:false`) that `core/ui/material-styles.ts` links when the admin route is first entered.
- Providers: `core/ui/material-providers.ts` (`provideAdminMaterial()`) sits on the admin route in `admin.routes.ts`: route-scoped `Overlay/MatDialog/MatSnackBar`, a `Directionality` that follows the language signal (`core/i18n/i18n-directionality.ts`, so RTL/LTR flips live in dialogs/menus/selects), the date adapter (locale follows the language), the icon registry (every `ICON_PATHS` entry is a `mat-icon svgIcon="name"`), and form-field/tooltip/snackbar/dialog defaults. `Toast` and `Confirm` are provided there too (not root).
- Imports: `import { MATERIAL_UI } from '../../../shared/ui/material'` then `imports: [...MATERIAL_UI, ...]`.
- Shared wrappers (same API as before): `<app-modal>` = MatDialog, `confirm.ask()` = MatDialog, `toast.show()` = MatSnackBar, `<app-pill>` = mat-chip, `<app-alert kind>` replaces `<p class="alert x">`, `<app-empty>`, `<app-page-head>`.
- Mapping from the old hand-made markup:

| old | Material |
|---|---|
| `<button class="btn primary">` / `.btn` / `.btn ghost` / `.btn danger` | `matButton="filled"` / `matButton="outlined"` / `matButton="text"` / `matButton="outlined" class="danger"` |
| `.icon-btn` | `matIconButton` with `<mat-icon svgIcon="…">` |
| `<app-icon name="x" [size]="18">` inside buttons | `<mat-icon svgIcon="x" />` |
| `label.field` + `<input>` | `<mat-form-field><mat-label>…</mat-label><input matInput [value]="v()" (input)="v.set(val($event))"></mat-form-field>` |
| `<select>` | `<mat-select [value]="v()" (selectionChange)="v.set($event.value)"><mat-option [value]="…">` (toolbar filters too) |
| checkbox | `<mat-checkbox [checked]="x()" (change)="x.set($event.checked)">`; on/off settings → `mat-slide-toggle` |
| `type=date` | `<input matInput [matDatepicker]="dp" …><mat-datepicker-toggle matIconSuffix [for]="dp"><mat-datepicker #dp>`; the page keeps its ISO-string signal (convert with `Date`/`toISOString().slice(0,10)`) |
| `<datalist>` | `matAutocomplete` |
| `<textarea>` | `<textarea matInput cdkTextareaAutosize>` |
| tabs (`.tabs/.tab`) with content below | `mat-tab-group`; filter tabs with counters / `.seg` toggles → `mat-button-toggle-group` |
| `<table class=…>` in `.tbl` | `<table mat-table [dataSource]="ds" matSort>` (+ `<mat-paginator>` for lists that can exceed 10 rows). Keep the `.tbl` wrapper (phone card layout) and the `num` / `mono` classes. Use `tableSource()` from `shared/ui/data-table.ts` |
| `.kpi` | `<mat-card appearance="outlined" class="kpi">` (keep inner markup) |
| `.meter` / `.hb` bars | `<mat-progress-bar mode="determinate" [value]="pct">` |
| `title="…"` | `matTooltip="…"` |
| `<p class="alert x">` | `<app-alert kind="x">` |
| >2 row actions | `⋮` `mat-menu` |

Forms stay signal-based (`[value]` + `(input)`/`(selectionChange)`): no FormsModule/ngModel. Keep all existing i18n keys, `kwd`/`t` pipes, `data-label`-able `th`s and behaviour; only the markup changes. Custom visuals stay custom inside `mat-card`: the 3D door viewer, `.hbars` charts, the orders kanban `.board`.

## Real-time web analytics (dashboard → "تحليلات الموقع")

- **Contract** (`src/app/domain/analytics/analytics.ts`, zero runtime imports): `GET /api/analytics/stream`, `text/event-stream`;
  events `snapshot` (full `AnalyticsState`, on every (re)connect), `hit` (one page view), `pulse` (gauges, every 2 s).
  Pure reducers (`applyHit/applyPulse/rollTo/reduce`) + seeded simulator (`createSimulator`). The .NET endpoint must emit the same frames.
- **Port** `ANALYTICS_STREAM` (`data/ports/analytics.tokens.ts`). Adapter `SseAnalyticsStream` (EventSource): no snapshot within 4 s →
  falls back to `SimulatedAnalyticsStream` (status `simulated`); after being live, drops → `reconnecting`, reopens itself; a watchdog treats
  10 s of silence as a drop (half-open proxies never fire `error`). Provided by the dashboard page (`provideAnalyticsStream()`), not app-wide.
- **Facade** `AnalyticsLive` (component-provided): folds events into a working copy, publishes one immutable snapshot per second.
- **Charts**: `shared/ui/apex-chart.ts` `<app-apex-chart [options] [series]>` — apexcharts lazy-imported, options may be `(tokens) => ApexOptions`
  (colours resolved from CSS tokens; charcoal→linen ramp), data changes use `updateSeries` (animated), theme/lang changes re-apply options.
  Container is `dir="ltr"`; process-like category axes are reversed in RTL by the caller.
- **Dev**: `npm run analytics:sse` (Node ≥ 23.6 runs the TS domain file directly) + `ng serve` (proxy.conf.json → :5055).
  Without the server (Docker/Netlify) the dashboard shows "مباشر · محاكاة".
