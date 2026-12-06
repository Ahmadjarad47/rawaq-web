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
