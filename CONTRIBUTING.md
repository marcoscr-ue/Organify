# Contributing to Organify

Thank you for your interest in contributing to Organify!

## Getting Started

Before making changes, please review:

- [docs/DEVNOTES.md](docs/DEVNOTES.md) — local setup for Web/PWA, Windows (Tauri), Android (Capacitor), and Supabase.
- [docs/VERSIONING.md](docs/VERSIONING.md) — **required reading** before changing operations, encryption, local storage, or sync RPCs.
- [docs/LANGUAGES.md](docs/LANGUAGES.md) — language catalog and translation checks.

### Prerequisites

- **Node.js 24 LTS**
- **pnpm 10.30.3** via Corepack

```sh
corepack enable
corepack prepare pnpm@10.30.3 --activate
corepack pnpm install
corepack pnpm dev
```

## Branching & Pull Requests

- `dev` is the main development branch. Target your pull requests to `dev` unless explicitly asked to target `main`.
- `main` is reserved for stable releases.
- Keep pull requests focused, small, and easy to verify.
- Include unit tests for changes in `packages/core`, `packages/crypto`, `packages/storage`, and `packages/sync`.

## Verification Checks

Run all checks from the repository root before opening a pull request:

```sh
corepack pnpm format:check
corepack pnpm lint
corepack pnpm typecheck
corepack pnpm test
corepack pnpm build
```

If you modify translations or the language catalog, also run:

```sh
node catalog/build.mjs
```

## Compatibility & Architecture Guidelines

- **Strict TypeScript**: Avoid `any` unless strictly necessary and documented.
- **Layer separation**: UI components in `apps/web` should talk to repositories, never directly to Dexie or Supabase sync internals.
- **Backward compatibility**: Any change to operation formats, encryption, IndexedDB schema, or Supabase RPCs must follow [docs/VERSIONING.md](docs/VERSIONING.md) so clients on different versions can continue exchanging operations safely.
- **Dependencies**: Before adding a new dependency, ensure it is actively maintained and works across Web/PWA, Tauri (Windows), and Capacitor (Android).

## License

By contributing to Organify, you agree that your contributions will be licensed under the [Apache License 2.0](LICENSE).
