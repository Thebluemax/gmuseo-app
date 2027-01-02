# Gmuseo App

Mobile client for G-Museo: graffiti museum with crowdsourced sightings, photos and GPS coordinates. Angular 21 + Ionic 8 + Capacitor 5; web + iOS + Android. For contributors, see [docs/](docs/) for architecture, API and domain model.

> **Precedence:** the rules below win over generic stack skills (`angular-developer`, `angular-architect`, `typescript-pro`, …). Where a skill suggests NgRx, RxJS state, NgModules, or untyped HTTP, this file is right and the skill is not.

## Rules

**Workflow:**
- Specs repository (`~/workspace/src/gitlab.com/specs/gmuseo-specs`) is read-only. Request changes via the coordinator; never commit there.
- Do not touch other repositories. Changes that affect the backend must follow the specs store workflow.
- Never mark tasks, push or create PRs. Do not release, tag or deploy. `npm run release:patch` pushes — do not use it.
- **Web and native must both work.** Feature-detect with `Capacitor.isNativePlatform()`; never assume native-only.

**Code:**
- Tokens: Keychain/Keystore on device, in-memory only on web. Never `localStorage` — it is XSS-readable. `SecureTokenStorage` abstracts it.
- State lives in signals. No NgRx, no RxJS observables for app state. HTTP calls can return observables.
- Components standalone, no NgModules. All routes lazy-load.
- DDD layers: `domain/` (no Angular), `application/` (@Injectable services), `infrastructure/` (HTTP + platform), `presentation/` (components).
- Platform abstraction: hardware (camera, geolocation) is an interface in `domain/`, implemented twice in `infrastructure/`: `*.web.ts` (browser APIs), `*.native.ts` (Capacitor). DI token + `Capacitor.isNativePlatform()` in `src/main.ts` selects which.
- Never import Capacitor plugins in application or presentation layers. Infrastructure only.
- DTOs map to domain models. Nothing HTTP is typed `any`. When the API changes, DTOs change in the same commit.
- Photo URLs are as published. Backend's `AWS_URL` decides where media lives; client never re-roots them.
- Zoneless. `provideZonelessChangeDetection()` in `src/main.ts`; no `zone.js`.

## Where to look

| Topic | Source |
|---|---|
| Commands, local dev, tests, capabilities | `docs/development.md` |
| Stack, layers, routing, auth, server config, API | `docs/architecture.md` |
| Domain models, Graffiti, Artist, Category | `docs/domain.md` |
| API contract (source of truth) | `~/workspace/src/github.com/backend/GMuseo/openapi.yaml` |
| Shared contract, specs, behaviour (read-only) | `~/workspace/src/gitlab.com/specs/gmuseo-specs/openspec/` |
