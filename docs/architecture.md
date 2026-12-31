# Architecture

## Stack decisions

- **Zoneless:** `provideZonelessChangeDetection()` in `src/main.ts` — no `zone.js`.
- **Reactivity:** Signals only. No NgRx, no RxJS observables for app state. HTTP calls can return observables.
- **Components:** All standalone — no NgModules.
- **i18n:** English + Spanish. `_cat` is ignored for now.

## DDD layers

Each bounded context (`auth`, `catalog`, `graffiti`, `artists`, `submission`, `shared`) follows:

```
<context>/
  domain/          ← interfaces, value objects (no Angular deps)
  application/     ← use cases as @Injectable services, inject()
  infrastructure/  ← HTTP + platform implementations (web vs native)
  presentation/    ← standalone pages + components
```

Shared UI components in `shared/ui/`, shared domain types in `shared/domain/`.

**Key rule:** Domain never imports Angular or HTTP classes. Everything depends on repository interfaces.

**Debt:** Application layer imports infrastructure resources today (`auth/application/change-server.use-case.ts`, `shared/application/server-config.ts`). Should be injected interfaces instead.

## Platform abstraction

Hardware capabilities (camera, geolocation) are:
1. An interface in `<context>/domain/ports/` (e.g., `CameraPort`)
2. Implemented twice in `infrastructure/`:
   - `*.web.ts` — browser APIs (`navigator.geolocation`, `<input type="file">`, etc.)
   - `*.native.ts` — Capacitor plugins (`@capacitor/camera`, `@capacitor/geolocation`)
3. Injected in application and presentation via the interface only

The DI token + `Capacitor.isNativePlatform()` check in `src/main.ts` selects the platform-specific implementation at bootstrap. **Never import Capacitor plugins directly in application or presentation layers.**

## Routing

Application is routed in `src/app/app.routes.ts`. All routes lazy-load a standalone component:

```
/tabs (TabsPage shell)
  /tabs/catalog          → GraffitiPage (feed: list of artwork cards)
  /tabs/categories       → CategoriesPage (category list)
  /tabs/category         → CategoryPage (grid)
  /tabs/category/:category → CategoryMainComponent (detail)
  /tabs/artist/:id       → ArtistCollectionPage
  /tabs/submit           → SubmitPage (auth guard)
  /tabs/profile          → ProfilePage (auth guard)

/auth
  /auth/login            → LoginPage
  /auth/register         → RegisterPage

/                        → redirect to /tabs/catalog
/**                      → redirect to /tabs/catalog
```

**Tabs:** `TabsPage` (`src/app/shell/tabs.page.html`) is the tab bar: Explorar (`catalog`), Subir (`submit`) and Perfil (`profile`), in that order. A tab's `tab` attribute is its child route, not the full path. Without a session, Subir and Perfil go to `/auth/login` through `authGuard`. The access page has a "Volver" control to Explorar and a link to the privacy notice (`/tabs/profile/privacy?from=/auth/login`); the notice uses `from` as its back target, because the access page lives in another outlet.

**Theme:** the palette lives in `src/theme/variables.scss`: light on `:root`, dark in one `prefers-color-scheme` block, with `light` the same in both. `src/global.scss` holds the shape of the controls (buttons, fields, titles). Ionic's `core.css` sets its own palette on `:root`, so `angular.json` lists `global.scss` before `variables.scss`; reversing them silently brings back Ionic's blue.

**Legacy:** `dashboard/`, `folder/`, `login/` still compile but are not routed. They are superseded by the tab shell and `auth/presentation/`.

## Authentication

**Token storage:**
- Device: Keychain (iOS) / Keystore (Android) via `SecureTokenStorageNative`
- Web: in-memory only via `SecureTokenStorageWeb` — **never `localStorage`**, which is XSS-readable

**Tokens:** Laravel Sanctum access + refresh token pair. Access token is attached by `authInterceptor` to all protected requests as `Authorization: Bearer <token>`. The interceptor also forces `Accept: application/json` (without it the API 302-redirects instead of returning JSON). The refresh token is used only for `POST /api/v1/auth/refresh` with ability `refresh`.

**Server selection:** `environment.apiUrl` is the build default (`/api` in dev through ng-serve proxy, `https://gmuseo.maximilianofernandez.net/api` in prod). Users can override it from the login screen (**Servidor → Cambiar servidor**), which probes `GET /api/v1/version` before saving. The choice is persisted in Capacitor Preferences.

Changing the server with an active session logs out on the old server, clears tokens, and restarts the app on the new one.

## HTTP transport

Requests go through `CapacitorHttp` (native HTTP layer, enabled in `capacitor.config.ts`). This avoids CORS on native and uses the device's HTTP stack.

**Exception — photo upload:** `CapacitorHttp` serializes bodies as strings and corrupts multipart binaries. Photo uploads go over an `XMLHttpRequest` with its methods restored from `CapacitorWebXMLHttpRequest` instead (`submission/infrastructure/upload-request.ts`). This path **does not go through `authInterceptor`**: routes sent this way must handle the 401 → renew → retry cycle themselves.

## Data layer

Repositories per context, bound by DI token in `src/main.ts`:

**Graffiti only:** abstract interface in `graffiti/domain/repositories/`, HTTP implementation in `graffiti/infrastructure/repositories/`.

**Others** (auth, catalog, artists, submission): interface in `<context>/domain/`, HTTP implementation in `<context>/infrastructure/`.

Pages consume application services and use cases (`CategoryService`, `GraffitiService`, `LoadGraffitiListUseCase`), never `HttpClient` directly. `src/app/mocks/` is test fixtures only — typed against domain models, never imported by production code.

## API contract

### Base URL and versioning

Dev: `http://localhost/api` (proxied by ng-serve)
Prod: `https://gmuseo.maximilianofernandez.net/api`

Routes are versioned under `/api/v1/`. Each context's infrastructure adapter declares DTO interfaces per endpoint and maps them to domain models. DTOs are written by hand (no generator); nothing HTTP is typed `any`. When the API changes, DTOs change in the same commit.

### Auth endpoints

- `POST /api/v1/auth/register` — 201, no tokens
- `POST /api/v1/auth/login` — body `{email, password}`, response wrapped in `data`
- `POST /api/v1/auth/refresh` — authorized with the **refresh** token, ability `refresh`; using it elsewhere returns 403
- `POST /api/v1/auth/logout` — revokes the token (bearer required)
- `GET /api/v1/auth/userinfo` — current user (auth required)

### Content endpoints

Detailed spec: `~/workspace/src/github.com/backend/GMuseo/openapi.yaml` (source of truth when this file disagrees).

**Categories:** `/api/v1/categories` bare array (no pagination), fields: `id`, `name`, `description`

**Graffitis:** `/api/v1/graffitis` paginated, params: `page`, `per_page`, `category`, `artist`, `sort` (`latest`|`oldest`). Each element is flattened with `photos[]` and `photos_count`; listing has no `sightings`. Response fields: `id`, `category`, `artist`, `latitude`, `longitude`, `created_at`, `vote`, `active`, `cover`, `photos`, `photos_count`.
- `GET /{id}` — one graffiti with its sightings
- `GET /{id}/sightings` — sightings of a graffiti
- `POST /{id}/vote` — auth required

**Sightings:** `/api/v1/sightings` latest sightings, param: `per_page` (default 6).

**Artists:** `/api/v1/artists` paginated catalogue, fields: `id`, `name`, `bio`, `instagram`, `website`, `graffiti_count`. **No account data** — these are artwork attributions, not user accounts.
- `GET /{id}` — one artist
- `POST`, `PUT /{id}`, `DELETE /{id}` — auth + `manage artists` permission (not used in the app today)

**Meta:** `GET /api/v1/version`, `GET /api/v1/health` — public

**`alta-v1` check:** the submit form asks `/api/v1/version` when opened (5 s) and holds publishing while it waits. The last valid answer is kept per server in Capacitor Preferences (`AltaV1Store`). A failed check after an `alta-v1` answer shows state and artist and blocks publishing until a retry succeeds; otherwise the server is treated as the previous API.

### Media

Photo URLs (`cover`, `files.lg|md|sm|thumb`) are used exactly as published by the API. The backend's `AWS_URL` decides where media lives; the client never re-roots them. Production points to the API's own host (`https://gmuseo.maximilianofernandez.net/media/…`). LAN backends point to their own MinIO proxy.

### Submission

`POST /api/v1/geocoding/search` with `{ q }` (3–200 characters) returns up to five `{ label, latitude, longitude }`. The text goes in the body, never the URL. Searched only on confirmation; 429 and 503 carry `Retry-After`. Only offered with `alta-v1`.

`POST /api/v1/graffitis` creates graffiti + first sighting + photos in one multipart request (auth + `create entry` permission). The app sends: `category` (UUID, required), `artist_id` (UUID) or `artist_name` (a new artist), never both, optional and only with `alta-v1`, `latitude` / `longitude` (as confirmed, not rounded), `location_source` (`device` \| `manual`), `declared_rights` (`true`, only when the person declared it), `state` (optional, only if the API announces `alta-v1`), `files[]` (required, 1–6 images, 4 MB each, 30 MB body) and `photo_positions[]` (from 0, the first is the cover). **No `title` field.** It goes over a raw XHR, which skips CapacitorHttp and reports upload progress.

`POST /api/v1/graffitis/{id}/sightings` adds a later sighting to existing graffiti.

## Category covers

The API has no category image. `CategoryService` resolves a cover per category by calling `GET /v1/graffitis?category=<uuid>` and falls back to `assets/category-cover-fallback.svg`. Covers load out-of-band; the grid renders on the category list alone.

## Deployment

**Native:** `npx cap sync && npx cap open ios|android` after `npm run build:prod`.

**Web/PWA:** None. Firebase hosting was removed (a deliberate decision — no web client publishes by accident). The backend answers only under `/api`. Bringing a web client back requires a decision, not a `firebase deploy`.

**Docker:** Multi-stage build, copies `www/` into `nginx:alpine`.

**Environments:** `src/environments/environment.ts` (dev), `environment.prod.ts` (prod), `environment.lan.ts` (Android LAN only). Dev and prod differ in `apiUrl` (relative `/api` through ng-serve proxy vs. `https://gmuseo.maximilianofernandez.net/api` direct). The LAN build exists for the Android cleartext whitelist (`network_security_config.xml`) and `http` page scheme; with the production APK, pointing at a LAN backend is done from the login screen.

## Migration in progress

**Not yet DDD:** `dashboard/`, `folder/`, `login/` are pre-DDD leftovers. They still compile and have specs but nothing reaches them. They are superseded by the tab shell and `auth/presentation/`.

**Debt:** 
- Application layer imports infrastructure resources (`auth/application/change-server.use-case.ts`, `shared/application/server-config.ts`). Should use injected interfaces instead.
- `_cat` language field is ignored.
- Sighting state enums may drift from the backend spec.
