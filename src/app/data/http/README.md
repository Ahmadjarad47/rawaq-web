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
