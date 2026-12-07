# HTTP data layer

- `api-client.ts` — `ApiClient` (typed get/post/put/patch/delete, `If-Match`, ETag capture, problem+json → `ApiError {status, code, title, detail}`), `API_BASE_URL` (`/api/v1`; absolute on the server via `RAWAQ_API_URL`).
- `http-repository.ts` — `HttpRepository<T>` implements `Repository<T>` (paging, POST/PUT+If-Match, DELETE+If-Match; `replaceAll` throws).
- `enum-map.ts` — snake ↔ kebab, lookup kinds camel ↔ kebab, activity `pay` ↔ `payment`.
- `http.providers.ts` — `provideHttpData()`: HttpClient + auth interceptor, collections still on mocks (TODO per module).
- Build-time switch: `../data.config.ts` (`'http'`); `demo` and `share` builds replace it with `data.config.mock.ts` (`'mock'`).

## Switching one module to http
1. In `http.providers.ts`, remove that module's `provide<Module>Mock()` from `provideAllMockData()` usage (split the call: keep the other groups).
2. Add providers for its tokens, e.g.
   `{ provide: T.CUSTOMERS, useFactory: () => new HttpRepository<Customer, CustomerDto>(inject(ApiClient), { path: '/customers', toDto, fromDto }) }`.
   Put `toDto/fromDto` (enum casing via `enum-map.ts`, `no`, etc.) in `data/http/<module>.mapper.ts`.
3. Swap multi-step workflows to command ports (see the plan) and make the facade use the server's returned entity.
4. When auth is switched: `AuthService` calls `POST /auth/login`, stores the token with `TokenStore.set()`, and drops the `u-owner` auto-login.
5. Run `npx ng test --watch=false`, `npx ng build`, `npx ng build --configuration demo`.

## Identity (live on the API in http mode)
- `identity.mapper.ts` DTO <-> domain (`userFromDto`, `roleFromDto`, `meFromDto`, ...), `identity.api.ts` (`IdentityApi`: auth + users + sessions + roles + audit commands), `identity.providers.ts` (`provideIdentityHttp()`: USERS/ROLES/SESSIONS list repositories; AUDIT is keyset paged by the facade).
- `AuthService` (core/auth): login/refresh/logout/me, silent `POST /auth/refresh` on first guard, token in `TokenStore`, `mustChangePassword` -> `/admin/change-password`, no `u-owner` auto-login, no impersonation. API problem codes -> i18n keys in `core/auth/identity-errors.ts`.
- `UsersFacade` branches on `DATA_MODE`: http = commands with `If-Match` (entity `version`), 412 reloads + `idn.err.stale`, one-time passwords go to `facade.issued` (dialog). Mock path unchanged.

## Master data (part 02) and catalog (part 03) (live on the API in http mode)
- `masterdata.mapper.ts` / `masterdata.api.ts` / `masterdata.providers.ts`: `MasterDataApi.bundle()` reads `GET /public/master-data` once (anonymous; the prerendered response rides TransferState; falls back to the built-in defaults if the API is unreachable). The LOOKUPS/SETTINGS/SITE_PROJECTS tokens are read-only `FeedRepository`s over the bundle, so `loadMasterData` and every `facade.load()` work before sign-in. Admin screens call `facade.loadAdmin()` (admin lists: uuid ids + `version`) and write through facade commands (`saveItem/removeItem/reorderKind`, `saveSizes/saveContact`, `saveProject/removeProject`) with `If-Match`; 412 reloads the admin data. Business data keeps referencing lookups by `code`; only the admin item `id` is the server uuid.
- `catalog.mapper.ts` / `catalog.repositories.ts` / `catalog.providers.ts`: `ProductsHttpRepository` (anonymous = `GET /public/products`, signed in = paged `GET /products`; `ProductsFacade.load()` switches once a token exists), `CostProfilesHttpRepository` (`cp-<productId>`, upsert PUT: no If-Match until a version is known) and `BomsHttpRepository` (`bom-<productId>`, headers + one GET per non-empty BOM). Door pages resolve `/doors/:id` by slug or id (`ProductsFacade.bySlugOrId`); `app.routes.server.ts` prerenders one page per API slug (seed fallback if the API is down at build time; set `RAWAQ_API_URL`).
- BOM lines reference stock items by id; stock is still mock (ids like `k1`) until part 07, so saving a BOM with them is rejected by the API (itemId must be the server stock item id).

## CRM (part 04) and quotes (part 05) (live on the API in http mode)
- `crm.mapper.ts` / `crm.api.ts` / `crm.providers.ts`: customers and contacts are plain `HttpRepository`s (POST for a new id, PUT/DELETE + If-Match); customer list rows carry the server's order totals (`Customer.stats`, used instead of the mock orders). Activities are read-only (`ActivitiesHttpRepository`, latest 30): `ActivityFacade.log()` is a no-op in http mode (the server writes the log) and `load()` re-reads every time. `crm.errors.ts`: problem codes / 400 per-field messages -> i18n (`crmErrorText`), 412 reloads the list.
- `quotes.mapper.ts` / `quotes.api.ts` / `quotes.providers.ts`: `QuotesFacade.create` = anonymous `POST /public/quotes` (ids + sizes only; the server prices and numbers `Q-NNNN`; the store is never loaded; a `Quote.AccessoryNotAllowed` reloads the master data via `MasterDataApi.refreshBundle()` and retries once with the still-allowed accessories). Admin: list (all pages) + `/quotes/counts` (KPIs/tabs), detail fetched on open (lines), status PATCH / DELETE / `POST /quotes/{id}/convert` with If-Match. Convert answers `{quoteId, quoteNo, orderId, orderNo, customerId, customerCreated, quoteVersion}` (+ the quote's new ETag); the quotes page then refreshes the orders (and the customers when `customerCreated`).

## Orders (part 06) (live on the API in http mode)
- `orders.mapper.ts` / `orders.api.ts` / `orders.providers.ts` / `orders.errors.ts`: the list (all pages, `GET /orders`) is a read-only `FeedRepository`; rows carry the server's totals (`Order.server`: total/paid/due/doorCount/paymentState, so `orderTotal()` etc. use them) and the human number (`Order.no`, show `orderNo(o)`, never the uuid) but no lines/payments. Statuses map `in-progress` <-> `in_progress`; `version` = ETag.
- `OrdersFacade` commands (mock + http): `create/update/setStage/cancel/reopen/addPayment/removePayment/remove`. http: each sends If-Match and stores the full order the server returns, then re-reads `GET /orders/counts` (`statusCounts`/`stageCounts` feed the tabs and the dashboard pipeline). Payments carry ids (removal by id). 412/428/409/404 reload the list and reject; `facade.errorText(e)` -> ar/en (`orderErrorText`: `Order.*` codes, `PaymentExceedsDue` with `max`, per-field 400s).
- Lines/payments: `openDetail(id)` reads `GET /orders/{id}` when an order opens or before an edit (a PUT without its lines would delete them); a background fill (`hydrate`, 6 parallel detail GETs) completes every row so the pages that sum lines (dashboard, catalog, BOM, purchasing, quality) keep working. `save()` only routes stage moves (delivery/production/quality) to `setStage`.
- CSV: `facade.exportCsv({status,pay,q,sort})` = `GET /orders/export` (server columns, UTF-8 BOM). Other modules still on mocks (vouchers, jobs, inspections) reference orders by the mock ids, which do not exist on the server.
