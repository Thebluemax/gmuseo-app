# Development

## Commands

```bash
npm start              # dev server via ng serve (ng-serve proxy forwards /api)
npm run build          # development build → www/
npm run build:prod     # production AOT build → www/
npm test               # Karma/Jasmine watch mode
npm run test:coverage  # watch mode + coverage
npm run test:prod      # headless Chrome, single run, with coverage
npm run lint           # ESLint via angular-eslint
```

Run a single spec file:
```bash
npx ng test --include='**/category-nav.component.spec.ts'
```

Build for LAN (phone on developer's network):
```bash
npm run build:lan      # build with environment.lan.ts
npm run sync:lan       # sync to Android with GMUSEO_LAN=1 (sets http page scheme)
npm run android:lan    # both: build:lan + sync:lan
```

After production build, deploy to native:
```bash
npx cap sync && npx cap open ios     # iOS
npx cap sync && npx cap open android # Android
```

## Stack

Angular 21 + Ionic 8 + Capacitor 5. Build output goes to `www/` (not `dist/`). The same bundle runs as an Android/iOS app via Capacitor and as a PWA in the browser.

**Target platforms:** web + iOS + Android. Both must work. Feature detection via `Capacitor.isNativePlatform()` — never assume native-only.

## Local setup

**Node:** 24+, npm 11+. Use `nvm` to manage versions.

**Docker backend:** G-Museo backend runs in Docker (`~/workspace/src/github.com/backend/GMuseo`). Frontend dev proxies HTTP to `http://localhost/api` through ng-serve's proxy (`proxy.conf.json`), which forwards to the backend's nginx on the same host.

**API base URL:** `environment.apiUrl` is the build default. The device may override it from the login screen (**Servidor → Cambiar servidor**), which probes `GET /api/v1/version` before saving. The choice is persisted in Capacitor Preferences and survives restarts.

## Capabilities

| Capacitor Plugin | Web Fallback |
|---|---|
| `@capacitor/camera` | `<input type="file" accept="image/*" capture>` |
| `@capacitor/geolocation` | `navigator.geolocation.getCurrentPosition()` |
| `@capacitor/haptics` | no-op |
| `@capacitor/keyboard` | no-op |
| `@capacitor/status-bar` | no-op |

Camera and geolocation are **core domain features** (submission flow). Haptics/keyboard/status-bar are UI enhancements — safe to no-op on web.

Each capability is an interface in `domain/`, implemented twice in `infrastructure/`: `*.web.ts` for browser APIs, `*.native.ts` for Capacitor plugins. The DI token in `src/main.ts` selects which at bootstrap.

## Cleartext hosts (Android LAN)

Android blocks plain `http` to any host except those listed in `network_security_config.xml` (native project). The same list is mirrored in `src/app/shared/domain/cleartext-hosts.ts` for the TypeScript side to validate the URL before saving. **Keep both lists in sync when adding LAN hosts.**

For local development pointing a phone at a backend on the developer's machine, use the LAN build and update both files with the machine's IP address.
