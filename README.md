<div align="center">
  <img src="docs/assets/social-preview.jpg" alt="Organify — Own your data. Offline-first, end-to-end encrypted." width="900" />

  <h3>Own your data. Offline-first, end-to-end encrypted task, project, and note manager.</h3>

  <p>
    Built for <strong>data sovereignty</strong> in an era of constant data breaches and cyberattacks — your data stays on your device, syncs optionally through your own backend, and remains encrypted end-to-end. Combine <strong>lists</strong>, <strong>Kanban boards</strong>, <strong>calendar &amp; recurring events</strong>, <strong>routines</strong>, and <strong>Notion-style block notes</strong> across Web/PWA, Windows, and Android.
  </p>

  <p>
    <a href="https://github.com/marcoscr-ue/Organify/actions/workflows/ci.yml">
      <img src="https://github.com/marcoscr-ue/Organify/actions/workflows/ci.yml/badge.svg" alt="CI Status" />
    </a>
    <a href="https://github.com/marcoscr-ue/Organify/releases">
      <img src="https://img.shields.io/github/v/release/marcoscr-ue/Organify?label=release" alt="Latest Release" />
    </a>
    <a href="LICENSE">
      <img src="https://img.shields.io/badge/license-Apache%202.0-blue.svg" alt="Apache 2.0 License" />
    </a>
    <img src="https://img.shields.io/badge/platforms-Web%20%7C%20Windows%20%7C%20Android-6366f1.svg" alt="Platforms: Web, Windows, Android" />
  </p>

  <p>
    <a href="https://organify.pages.dev"><strong>Try Live Web App</strong></a>
    &nbsp;·&nbsp;
    <a href="https://github.com/marcoscr-ue/Organify/releases"><strong>Download</strong></a>
    &nbsp;·&nbsp;
    <a href="docs/SUPABASE.md"><strong>Self-Host Sync</strong></a>
    &nbsp;·&nbsp;
    <a href="#documentation"><strong>Documentation</strong></a>
  </p>
</div>

<p align="center">
  <img src="docs/assets/screenshot-home.png" alt="Organify Home Dashboard" width="900" />
</p>

---

## Why Organify?

- **One source, every view** — Work with the same tasks in a list, a customizable Kanban board, or a drag-and-drop calendar.
- **Offline-first by design** — Everything is stored locally on your device in IndexedDB. Try and use Organify immediately without an account or internet connection.
- **End-to-end encrypted sync (E2EE)** — Connect your own Supabase project to sync across devices or collaborate in shared workspaces. Your data is encrypted on the client before it ever leaves your device.
- **Truly cross-platform** — Install as a PWA on desktop/mobile (including iOS), run the native Windows desktop app (Tauri), or install the Android APK (Capacitor).

## Features

- **Tasks, Projects & Workspaces** — Organize personal and shared workspaces, switch between an individual workspace or **All Workspaces**, move tasks across workspaces, customize board columns, and organize with labels, priorities, and subtasks.
- **Notion-Style Block Notes** — Every task includes a rich block editor powered by TipTap and Yjs CRDTs so concurrent edits merge cleanly without conflicts.
- **Calendar, Events & Routines** — Month, week, day, and agenda views with drag-to-reschedule, recurring events (`RRULE`) with single-occurrence exceptions, daily/weekly routines with streak tracking, and device or Web Push reminders.
- **Fast, Keyboard-First Workflow** — Command palette (`Ctrl+K`), customizable keyboard shortcuts, quick capture with optional natural-language date detection (e.g. `"Call tomorrow at 10:00"`), and portable JSON import/export.
- **Multilingual (7 Languages)** — Ships with US English built in plus offline downloadable language packs for UK English, Spanish, French, German, Brazilian Portuguese, and Simplified Chinese ([details](docs/LANGUAGES.md)).
- **Self-Hosted Cloud Controls** — Manage storage quotas, history compaction, device registration, and permanent purge directly from your own Supabase instance.

## Screenshots

<table>
  <tr>
    <td align="center" width="50%">
      <img src="docs/assets/screenshot-board.png" alt="Kanban Board" /><br />
      <sub><strong>Kanban Board</strong> — Customizable columns, labels, and drag-and-drop</sub>
    </td>
    <td align="center" width="50%">
      <img src="docs/assets/screenshot-calendar.png" alt="Calendar View" /><br />
      <sub><strong>Calendar</strong> — Tasks &amp; recurring events in Month, Week, Day, and Agenda views</sub>
    </td>
  </tr>
  <tr>
    <td align="center" width="50%">
      <img src="docs/assets/screenshot-notes.png" alt="Block Notes" /><br />
      <sub><strong>Task Block Notes</strong> — Rich notes with CRDT conflict-free sync</sub>
    </td>
    <td align="center" width="50%">
      <img src="docs/assets/screenshot-routines.png" alt="Routines" /><br />
      <sub><strong>Routines</strong> — Daily and weekly checklists with progress tracking</sub>
    </td>
  </tr>
</table>

## Try It or Download

### Try in your browser (no sign-up required)

Open **[organify.pages.dev](https://organify.pages.dev)** to test Organify immediately in local-only mode. All data stays in your browser unless you connect your own Supabase project.

### Download installers & packages

Open [GitHub Releases](https://github.com/marcoscr-ue/Organify/releases), choose a version, and expand **Assets**:

| Platform  | Asset                             | Installation                                                                                                       |
| --------- | --------------------------------- | ------------------------------------------------------------------------------------------------------------------ |
| Windows   | `.exe` installer                  | Download and run the installer, then follow the prompts. Supports auto-updates and system tray reminders.          |
| Android   | `Organify-android-v<version>.apk` | Download and open the APK on your device. Android may ask to allow installs from your browser or file manager.     |
| Web (PWA) | `Organify-PWA-v<version>.zip`     | Extract and deploy to any static HTTPS host (Cloudflare Pages, Netlify, etc.). Compatible browsers can install it. |

## Privacy & End-to-End Encryption

When you connect a Supabase project for cross-device sync or shared workspaces:

- **Client-side encryption**: Operations and Yjs note updates are encrypted with **XChaCha20-Poly1305** using `libsodium`.
- **Zero-knowledge master key**: Your 256-bit master key is wrapped with a key derived from your encryption passphrase via **Argon2id**, backed up by a recovery key.
- **Opaque server storage**: Supabase only stores encrypted byte blobs and sync metadata — search and filtering run exclusively on your device.

See [docs/SUPABASE.md](docs/SUPABASE.md) to set up your own sync backend, and [SECURITY.md](SECURITY.md) for the security model and vulnerability reporting.

## Architecture & Tech Stack

Organify is a **TypeScript + pnpm** monorepo designed around a web/PWA core wrapped by Tauri (Windows) and Capacitor (Android):

```text
Organify/
├─ apps/
│  ├─ web/         # React + Vite + Tailwind + shadcn/ui (PWA core)
│  ├─ desktop/     # Tauri 2 (Windows installer, tray, native notifications)
│  └─ mobile/      # Capacitor 8 (Android APK, local notifications)
├─ packages/
│  ├─ core/        # Domain models, HLC, LWW merge, recurrences (pure TS)
│  ├─ crypto/      # libsodium E2EE, Argon2id key wrapping, recovery keys
│  ├─ storage/     # Repositories + IndexedDB (Dexie)
│  └─ sync/        # SyncEngine, outbox, Supabase ciphertext adapter
├─ catalog/        # Language packs builder & validator
└─ supabase/       # SQL migrations, RLS policies, Web Push edge function
```

## Run Locally

Install [Git](https://git-scm.com/) and [Node.js 24](https://nodejs.org/), then run:

```sh
git clone https://github.com/marcoscr-ue/Organify.git
cd Organify
corepack enable
corepack pnpm install
corepack pnpm dev
```

Open the URL printed by Vite (typically `http://localhost:5173`). No account or Supabase project is required to run locally. For active development, switch to the `dev` branch before installing dependencies.

## Documentation

- [Set up Supabase](docs/SUPABASE.md) — Project creation, unified SQL setup, and `pg_cron` maintenance.
- [Development notes](docs/DEVNOTES.md) — Environment setup, checks, builds, and multi-platform release workflows.
- [Versioning and compatibility](docs/VERSIONING.md) — Cross-version compatibility rules for operations, storage, and migrations.
- [Languages and release banners](docs/LANGUAGES.md) — Language packages, translation checks, and release banners.

## Contributing & License

Contributions are welcome! Please read [CONTRIBUTING.md](CONTRIBUTING.md) and our [Code of Conduct](CODE_OF_CONDUCT.md) before opening a pull request.

Licensed under the [Apache License 2.0](LICENSE) — see [NOTICE](NOTICE) for attribution details.
