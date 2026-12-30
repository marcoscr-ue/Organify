# Security Policy

## Supported Versions

Security fixes are applied to the latest minor release of Organify. Please update to the latest version before reporting an issue.

| Version | Supported          |
| ------- | ------------------ |
| Latest  | :white_check_mark: |
| Older   | :x:                |

## Reporting a Vulnerability

Please **do not** report security vulnerabilities through public GitHub issues or pull requests.

Instead, use GitHub's **Private Vulnerability Reporting** feature:

1. Go to the **Security** tab of this repository.
2. Click **Report a vulnerability**.
3. Provide a clear description of the issue, reproduction steps, affected platform(s) (Web/PWA, Windows, Android, or Supabase SQL/Edge Functions), and potential impact.

If Private Vulnerability Reporting is unavailable, open a minimal issue asking for a private contact channel without including exploit details or sensitive information.

## Security Model & Scope

Organify is designed as an **offline-first, end-to-end encrypted (E2EE)** application:

- **In scope**:
  - Cryptographic primitives and key handling in `packages/crypto` (XChaCha20-Poly1305, Argon2id, recovery keys, workspace keys, remembered unlock).
  - Sync protocol, operation authentication, and conflict/purge integrity in `packages/sync` and `packages/core`.
  - Supabase Row Level Security (RLS) policies, RPCs, and migrations in `supabase/`.
  - Client-side security issues (XSS, injection, unsafe IPC/permissions in Tauri desktop or Capacitor Android).

- **Known design assumptions (out of scope unless bypassed)**:
  - **Local storage**: Data stored locally in IndexedDB on an unlocked device is readable to the local user/device environment.
  - **Server metadata**: When using Supabase sync, the server can observe account identifiers, workspace membership, operation timestamps, device IDs, and ciphertext sizes.
  - **Optional Web Push**: When PWA push notifications are enabled, the server stores the push subscription, scheduled reminder timestamps, and random identifiers (never task titles or content).
  - **External cover images**: Custom workspace/project header URLs are fetched directly by the client without a `Referer` header.

For sync protocol and compatibility details, see [docs/VERSIONING.md](docs/VERSIONING.md).
