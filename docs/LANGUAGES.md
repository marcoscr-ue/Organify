# Organify languages · 0.25.0

Open the globe between **Commands** and **Settings**. English (US) is built in. Select a language under **Available** to download it. Organify verifies and saves the package, activates it and reloads the window. Save your edits first. Other windows apply the selection the next time they reload.

Choose a language under **Installed** to switch to it offline. Select the trash icon next to a downloaded language to uninstall it. If that language is active, the confirmation dialog offers to switch back to English.

The calendar and optional quick capture date detection use the active language.

| Language                      | Code    | Quick capture example     |
| ----------------------------- | ------- | ------------------------- |
| English (US)                  | `en`    | Call tomorrow at 10:00    |
| English (UK)                  | `en-GB` | Call tomorrow at 10:00    |
| Español                       | `es`    | Llamar mañana a las 10:00 |
| Français                      | `fr`    | Appeler demain à 10:00    |
| Deutsch                       | `de`    | Anrufen morgen um 10:00   |
| Português (Brasil)            | `pt-BR` | Ligar amanhã às 10:00     |
| 简体中文 (Simplified Chinese) | `zh-CN` | 明天上午10点 打电话       |

Run `corepack pnpm dev` to try every package from the local catalog. A configured `VITE_LANGUAGE_CATALOG` takes precedence.

## First launch

1. A saved device preference takes priority over the system language.
2. Before opening personal data, Organify checks for a previous installation. Upgrades from before 0.25 automatically install Spanish, even on an English system. Fresh installations also install Spanish if the primary system language is Spanish.
3. Otherwise, Organify uses English. If the initial package is unavailable, the app starts in English and retries on the next launch. A failed manual download leaves the previous language active.

The PWA excludes the catalog from normal precaching. When replacing a pre-0.25 cache, the service worker temporarily caches the index and Spanish package for the first offline launch. The app removes that cache after language initialization. The device preference and verified files live in the separate `organify-languages` IndexedDB database, outside account data and sync.

Windows and Android package the web directory. Production builds include only the migration index and Spanish package so upgrades can run offline. Uninstalling Spanish removes the user’s installation and preserves the bundled copy. All other packages come from the remote catalog.

## Publishing a revision

Follow the [Cloudflare Pages and GitHub guide](CLOUDFLARE.md) for initial deployment and public catalog checks.

- Calls such as `msg("Open {0}", name)` contain the English fallback. Translate the entire sentence in [each dictionary](../catalog/languages/v1/). Preserve all placeholders, reordering them as needed. Keep identifiers, command keys, personal content and sync data out of the catalog.
- Increment the affected package’s `revision` in [build.mjs](../catalog/build.mjs). Run `corepack pnpm --filter @organify/web catalog` and `corepack pnpm test`. The index records UTF-8 byte lengths and SHA-256 digests with LF line endings. Retain keys used by older clients in the same catalog series.
- When changes reach `main`, Cloudflare Pages publishes the files in `catalog/dist/languages/v1/` together. Verification detects partial or inconsistent deployments. Trust in the origin depends on the HTTPS server. Incompatible format changes require a new version directory.
- The [official PWA](https://organify.pages.dev) uses the [public catalog](https://organify-packages.pages.dev/languages/v1/) by default. Other origins use their local copy. To override the catalog or configure native clients, set `VITE_LANGUAGE_CATALOG` before building or in the multiplatform GitHub Actions workflow variables. Use the full public HTTPS URL of the `languages/v1/` directory and enable CORS for clients. Upgrades use the local copy. New Spanish installations try the remote package first and fall back to the local copy. Opening the globe checks for package updates.
- Packages are text dictionaries of up to 1 MiB. They cannot contain executable code or HTML, request permissions or access personal data. A future plugin system would need its own trust, permission and isolation model.

## Release banners and history

Write English release entries in [release-history.ts](../apps/web/src/release-history.ts). For a custom startup banner, set `banner.title` and `banner.summary`. Optionally add a short `tip` and choose an `artwork` supported by [StartupDialog](../apps/web/src/app-overlays.tsx). The world illustration belongs to the language release. A release without custom artwork uses a standard version header. Without banner text, the app displays the first change for the current platform.

When automatic notes are enabled, featured releases also show their banner once on first launch, including in a new private browsing session or development profile. Other releases show notes after an upgrade. Expand the version to read all changes, or open the version history in the sidebar later. During the holiday season, if decorations are enabled, each new release announcement includes the greeting as the second slide, even if it has already appeared on its own. It advances every eight seconds. Arrow buttons, left and right keys, and dots select a slide and pause rotation. Expanding the notes pauses it too. Reduced motion starts the carousel paused. Closing the dialog dismisses both messages.

GitHub Releases uses the English change list directly and preserves platform filters, draft descriptions and previous releases. The app translates the history and startup notice at display time. Add every banner and change string to all dictionaries, increment package revisions and run the language tests.

## Pre-release checks

Run `corepack pnpm build` and `corepack pnpm preview`. With a fresh English profile, verify that opening the globe triggers the first catalog JSON request. Test downloading, switching offline, removing the active language and restarting. Repeat from 0.24.0 with existing data and an English system. Open the upgrade offline and check that Spanish appears, tasks retain their content and the banner does not repeat after dismissal. Repeat with the Windows and Android installers.
