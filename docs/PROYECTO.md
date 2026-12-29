# Organify: personal task app (Calendar + Trello + Notion)

> Context document for working with an AI from scratch.

## 1. Objective

A personal task management app that combines:
- **Calendar** (items with dates, drag-to-reschedule, recurring events).
- **Trello-style board** (columns by status, drag & drop).
- **Notion-style notes** (body content in blocks within each task).

Platforms: **PC and mobile** as priorities, **web** as the entry point (and in fact, it's the foundation of everything).
Usage: personal use and collaboration on projects and tasks from v0.16.
Hard requirements: **offline-first**, **device synchronization**, **end-to-end encryption (E2EE)**.

Developer profile: broad programming and computer science knowledge. We work with "vibecoding" using AI: small, verifiable steps with tests.

## 2. Stack Decisions

| Layer | Choice | Notes |
|------|--------|-------|
| Language | **TypeScript** everywhere | Monorepo with **pnpm** workspaces |
| UI | **React + Vite** | Tailwind + shadcn/ui (Radix) |
| State | **Zustand** + reactive queries over local DB | |
| Local Storage | **IndexedDB via Dexie** (MVP) | Works identically across web, Tauri, and Capacitor. Behind a repository interface to allow switching to SQLite later |
| Kanban / DnD | **dnd-kit** | |
| Calendar | **FullCalendar** (final decision) | Use MIT plugins (`daygrid`, `timegrid`, `list`, `interaction`); avoid premium ones. Recurrences with `rrule`. Encapsulate behind a custom component `<CalendarView>` in case it's replaced later |
| Quick Capture | **chrono-node** | "meeting with Ana tomorrow at 10am" |
| Block Notes | **TipTap** (ProseMirror) + **Yjs** (final decision) | CRDT for long-form text. Use the open-source collaboration extension with Yjs, without Tiptap Cloud (Yjs updates travel encrypted via our own sync). Verify in the documentation which extensions are paid before depending on them |
| Search | **MiniSearch / FlexSearch** (local) | With E2EE, search is performed only on the client side |
| Cryptography | **libsodium** (`libsodium-wrappers-sumo`) | XChaCha20-Poly1305, Argon2id, X25519 |
| Sync Backend | **Supabase** (Auth + Postgres + Realtime) as a *ciphertext-only data store* | Interchangeable via `SyncAdapter` |
| Desktop | **Tauri 2** | Late-stage implementation |
| Mobile | **Capacitor, only Android** | Late-stage. iOS is currently dropped (PWA covers iPhone if needed in the future) |
| Web | **PWA** (installable) | The core app |
| Testing | **Vitest** (unit), **Playwright** (e2e) | |

Golden rule: **First, it must work as a web/PWA; Tauri and Capacitor are only "wrappers"**.

## 3. Architecture

```
┌────────────── Client (web / Tauri / Capacitor) ─────────────┐
│ UI React                                                    │
│   └─ Repositories (ItemRepo, ProjectRepo, DocRepo...)       │
│        └─ Local DB (Dexie)  ◄── UI source of truth          │
│        └─ Outbox of pending changes                         │
│ SyncEngine ─ encrypt/decrypt ─ SyncAdapter (pull/push)      │
└──────────────────────────────┬──────────────────────────────┘
                               │ only encrypted bytes
                      ┌────────▼────────┐
                      │ Supabase        │  Auth + `changes` table
                      └─────────────────┘
```

Principles:
1. The UI **reads and writes only to the local database**. It never waits for the network.
2. The `SyncEngine` runs in the background: it pushes the outbox and fetches new changes.
3. The server **does not understand the data**: it stores an encrypted log of changes. It cannot filter, search, or validate content.
4. `SyncAdapter` is an interface (`push(changes)`, `pull(cursor)`, `subscribe(cb)`); the provider is interchangeable.

## 4. Local Data Model

Everything is an entity with a **UUIDv7/ULID generated on the client side**.

```ts
type Id = string; // UUIDv7

interface Item {
  id: Id;
  title: string;
  status: string;            // 'todo' | 'doing' | 'done' | custom
  start?: string;            // ISO
  due?: string;              // ISO
  allDay?: boolean;
  recurrence?: string;       // RRULE
  priority?: 0 | 1 | 2 | 3;
  projectId?: Id;
  parentId?: Id;             // subtasks
  order: string;             // fractional indexing (LexoRank-like) for sorting without rewriting everything
  tagIds: Id[];
  props: Record<string, unknown>; // custom properties (phase 5)
  docId?: Id;                // body in blocks (Yjs)
  deletedAt?: string;        // logical deletion
}

interface Project { id: Id; name: string; color?: string; order: string; archived?: boolean; deletedAt?: string }
interface Tag     { id: Id; name: string; color?: string; deletedAt?: string }
interface View    { id: Id; name: string; type: 'list'|'board'|'calendar'; query: ViewQuery; deletedAt?: string }
interface Doc     { id: Id; yjsState: Uint8Array }   // content similar to Notion
```

**One source, multiple views**: an item is an `Item`; calendar, board, and list are distinct queries over the same items. A `View` = filter + order + grouping + render type.

Conventions:
- **Logical deletion** is always used (`deletedAt`), never physical deletion (except during compaction).
- **Sorting** uses *fractional indexing*, not integers.
- Dates are in ISO/UTC, with the user's timezone applied only for display.

## 5. Synchronization

### 5.1 Synchronization unit: the operation (op)
Every modification generates an op:

```ts
interface Op {
  id: Id;            // UUIDv7 of the op
  deviceId: string;
  hlc: string;       // Hybrid Logical Clock
  entity: 'item' | 'project' | 'tag' | 'view' | 'doc';
  entityId: Id;
  kind: 'set' | 'delete' | 'yjs-update';
  field?: string;    // for 'set': field-level LWW
  value?: unknown;
  yjsUpdate?: Uint8Array; // for documents
}
```

### 5.2 Conflict resolution
- **Item/project/etc. properties**: *last-write-wins per field*, sorted by **HLC** (not by device clock). Thus, changing the title on a PC and the date on a mobile device won't overwrite each other.
- **Long notes (text content)**: **Yjs**. Yjs updates are sent as encrypted ops.
- **Deletions**: a `delete` op that sets `deletedAt`; wins if its HLC is greater than that of any subsequent edit (decision documented in tests).

### 5.3 "Dumb" server
The personal history uses the `changes` table in PostgreSQL:

```sql
create table changes (
  seq        bigint generated always as identity primary key,
  user_id    uuid not null references auth.users(id),
  op_id      uuid not null unique,      -- idempotency
  device_id  text not null,
  ciphertext bytea not null,            -- encrypted op
  created_at timestamptz not null default now()
);
alter table changes enable row level security;
-- RLS: user_id = auth.uid() for select/insert. No update or delete allowed.
```

- `pull(cursor)`: `select * from changes where seq > cursor order by seq`.
- `push`: idempotent via `op_id`.
- Supabase real-time is only used to notify "new changes are available".
- **Manual and weekly compaction is optional** starting from version 0.23.0. See section 5.5.
- Metadata that the server sees: size, timestamp, and device of each change. Assumed.
- With push notifications enabled on a device, the server also sees the device's push subscription and the time of each reminder, with a random identifier unrelated to the task. Optional and assumed.

Shared workspaces have their own change logs. Supabase allows uploads and downloads based on workspace membership. On the device, each upload to a workspace uses a local database with its own cursor and change queue.

Each account has its own personal database, cursor, and local change queue. An account can add another account to a configured project or return to a previously known one. The main window switches to the selected database upon unlocking. It retains the last opened database for offline work. The original database is preserved for the account already linked, or for the first account connecting if the device has only been used locally.

Each account also maintains its own Supabase session. Switching from the pause selector disables synchronization of the previous account and restores the selected session along with its remembered unlock state. Session recall and unlock are enabled by default and can be disabled in the forms. Logging out removes the session and unlock state for that account. Supabase's renewable tokens allow maintaining access.

### 5.4 States to Handle
Prolonged offline state, backoff retry logic, duplicate operations (idempotency), out-of-order arrivals, new device (full download + decryption), and app reinstallations.

### 5.5 Compaction of Encrypted History

The owner downloads confirmed history in pages from Personal and from their workspaces. The client decrypts and authenticates operations in memory, without incorporating its pending queue. For each entity and field, it retains the winning operation based on `compareOps` and separately marks it for deletion. A subsequent edit from another device may again require those fields.

Each document combines its updates using `Y.mergeUpdates` to preserve pending dependencies and deletions. If the result reduces bytes, the client encrypts and verifies a protocol 1 operation `doc:`. The server appends it to the end with a new cursor. Clients that previously saw part of the document can reapply it.

Each workspace is compacted in an independent transaction with upload locks. The RPC verifies identity, ownership, and the ordered list of active sequences up to the analyzed cursor. If another client modified that segment, the plan is rejected. Subsequent updates are excluded. The server trusts the owner client to determine which versions have been replaced, as it does not have access to the content.

Retired records are marked `compacted` and their encrypted content is cleared. The idempotency key is preserved so that repeated uploads do not restore them. The logical quota is reduced immediately. PostgreSQL can reuse pages without reducing physical occupancy, though metadata and indexes still occupy space.

### 5.6 Devices and Project Purge (0.23.0)

The registry identifies an installation by its local Personal database or workspace membership. Even a device that only downloads registers its identifier. The eighth migration includes historical authors with unknown versions. The registry shows the last version communicated by each installation. Activation and execution require stable versions of 0.23.0 or later on all linked installations and at least one installation per member. Older readers that never wrote cannot be enumerated. An old client without a registry is blocked from protected uploads.

Each installation confirms the applied cursor in IndexedDB and checks whether the queue is empty. Purging requires confirmation from linked installations and at least one current member. The owner locally verifies deleted projects and their tasks, documents, routines, events, and boards. Subsequent changes that enter conflict block the project. The server rechecks the deadline and the full sequence list under upload locks. Since content is encrypted, the decision on which operations pertain to deleted projects depends on the owner client.

Each purge increments the workspace generation. A encrypted identifier receipt is preserved to detect old references. Before uploading changes from another generation, a full download is verified and the replica is reconstructed in an IndexedDB transaction. Pending valid changes are reapplied. If conflicts occur or the device is unlinked, synchronization is paused until the user reviews their queue. Approved conflicts are archived with their context in local settings. Unlinking an installation does not revoke Supabase credentials.

## 6. End-to-End Encryption (E2EE)

- **Master key**: A randomly generated 256-bit key created on the first device.
- The master key is **wrapped** (encrypted) using a key derived from the user's **password/passphrase** via **Argon2id**; the wrapped version can be stored on the server.
- **Recovery key** (a long phrase or QR code) is generated upon registration, enabling recovery of the master key if the passphrase is forgotten. **If both are lost, data is irrecoverable.** This must be clearly explained in the UI.
- Operation encryption: **XChaCha20-Poly1305** with a random nonce. Associated data includes the account or shared workspace, the operation, and the device.
- Supabase authentication (email/password or magic link) is separated from the encryption key: **the login password must not be the same as the one used to derive the key**, or it must be derived independently.
- Search and filters are performed **only on the client side** (the server sees nothing).
- **Collaboration**: Each shared workspace has a random key. A one-time code contains the secret that allows an invitee to open that key. The server verifies a derived proof from the code and the invitee's email. Upon acceptance, the invitee protects their copy of the key with their account key, enabling recovery across devices.
- **Hierarchy**: Projects belong to a workspace. Tasks, routines, and events can be linked to a project within the same workspace. A series of events shares the link across all its segments. In a shared workspace, the owner manages access, while members edit projects, tasks, routines, and events. Members of a shared routine work on the same checklist.
- Uses libsodium for synchronized operations and account wrapping. The remembered unlock uses a non-exportable Web Crypto key to protect a local copy of the master key per project and account. After user authentication, the system verifies that the recovery wrapper remains unchanged before accessing the local copy.

## 7. UX / Design

**Desktop**: sidebar (Today, Upcoming, Projects, Saved Views) · central area with active view · right panel showing item details · **command palette with Ctrl+K** · keyboard shortcuts.

**Mobile**: bottom bar (Today, Calendar, Boards, Search) · floating **quick capture** button · details as a bottom sheet · board with horizontally scrolling columns via swipe.

**Views**: List (Today / Upcoming / Undated / By Project), Board (grouped by `status` or another property), Calendar (month/week/day, drag to reschedule).

**Principles**: responsive from day one with a single component system · light/dark theme · task capture must be instantaneous (<2 interactions).

## 8. Repository Structure (Proposal)

```
/
├─ apps/
│  ├─ web/            # React + Vite (PWA)  ← most of the initial development lives here
│  ├─ desktop/        # Tauri (Phase 4)
│  └─ mobile/         # Capacitor (Phase 4)
├─ packages/
│  ├─ core/           # models, HLC, operations, merge LWW, pure logic (no UI or network)
│  ├─ storage/        # repositories + Dexie implementation
│  ├─ sync/           # SyncEngine + SyncAdapter + Supabase adapter
│  ├─ crypto/         # libsodium: keys, encryption, wrapping
│  └─ ui/             # shared components
├─ supabase/          # SQL migrations, RLS policies
├─ AGENTS.md          # project instructions
└─ pnpm-workspace.yaml
```

`packages/core` must be **pure TypeScript and testable** (no DOM, no network): this is where the hardest bugs live (HLC, merge, recurrences).

## 9. Phase-by-Phase Plan

**Phase 0 – Setup**: monorepo, strict TypeScript, ESLint/Prettier, Vitest, basic CI, Vite + Tailwind + shadcn.

**Phase 1 – MVP local (web)**: `Item/Project` model, Dexie-based repositories, List and Board views with dnd-kit, simple note details, quick capture with chrono-node, command palette. *No network yet.*

**Phase 2 – Calendar**: month/week view, drag to reschedule, recurrences with `rrule`.

**Phase 3 – Core sync + crypto** (the delicate phase):
1. `core`: HLC + operations + field-level merge LWW, with exhaustive tests (property-based if possible).
2. `crypto`: master key, Argon2id, operation encryption, recovery key.
3. `sync`: outbox, in-memory `SyncAdapter` (for testing with 2–3 simulated "devices").
4. Supabase adapter + auth + RLS.
5. Chaos testing: offline mode, concurrent edits, duplicates, new device.

**Phase 4 – Packaging**: PWA installable → Tauri (PC) → Capacitor (only Android). Local notifications for reminders.

**Phase 5 – Notion-like**: full block editor (TipTap + encrypted Yjs), custom properties, saved views.

**Phase 6 – Collaboration**. Shared workspaces, per-workspace keys, and invitations in v0.16.

## 10. AI Work Rules

- Work in **small steps**; after each step, indicate how to verify it (test command or what to check in the UI).
- **Tests first or in parallel** in `packages/core`, `crypto`, and `sync`. Do not advance a phase if tests are red.
- **Strict TypeScript**, no `any` unless explicitly commented.
- The UI **never** directly talks to the network or Dexie: it always communicates through repositories.
- Do not mix sync logic with React components.
- Before adding a dependency, explain why and verify that it is maintained and works in web + Tauri + Capacitor.
- Do not invent APIs: for any new or changing library (Supabase, Tauri 2, Capacitor, TipTap, dnd-kit), **consult the current documentation** rather than relying on memory.
- Use the encryption libraries outlined in Section 6. Version any changes to the format and prepare a migration when needed.
- Prefer simple solutions; explicitly state any decisions that close doors (operation format, server schema, key format).
- Keep this document updated whenever a decision changes (the "Decisions Made" section below).

## 11. Decisions Made / Pending

**Made**
- Starting from version 0.23.2, the holiday decoration is displayed annually from December 15 to January 13 according to the local date. It can be disabled per device in **Settings → General**. Lights and scenery remain fixed if **Reduced Movement** is enabled in Organify or the system.
- On Android and the web, notes appear when opening a new version after an update. Windows retains the installer message. With the decoration active, the first entry of each season displays a greeting on that device. Starting with 0.25.0, featured banners also appear on first launch. While holiday decorations are active, each release carousel includes the seasonal greeting after the release, even if the greeting has already been seen. See [release banners](IDIOMAS.md).
- Starting from version 0.23.1, **Home** supports **All Workspaces** and allows selecting the destination workspace when creating a project. **Today** has its own access and aggregates events matching the local date, pending routines from its cycle, and today’s tasks. Task repetitions are calculated for the view and preserve their series state. The shared calendar hides workspace names by default.
- In version 0.23.0, **All Workspaces** combines personal subscriptions with active workspace subscriptions. Task identity on screen includes the workspace. Writings return to the original repository. The shared board groups by status, and individual columns are managed when opening a workspace. The sync indicator reflects incidents from all included workspaces.
- A move saves a persistent request at the source. After syncing both workspaces, the task review, tags, project, and destination membership are verified. The RPC `organify_move_task` validates devices, generations, cursors, and quotas under both history locks and confirms both encrypted batches in a transaction. Clients receive the result via normal download. Repeating a confirmed move is recognized by the deletion identifier. The destination receives a new identifier, a reconstructed note from visible content, and tags linked by name. Column references are removed.
- A move deletion saves the task field review and a snapshot of the state vector and Yjs deletions. If a late edit arrives, the user is offered to recover it from the source, and project purging is blocked. Any board changes after the project deletion also block its purging.
- Quick capture uses the literal title by default. Optional date detection, tag visibility, and confirmation popups are configured per device in **Settings → General**.
- The fourth cloud migration in version 0.22.0 sets a default global real limit of 500 MB and preserves custom global quotas. Administrators can change it to any positive integer in MB. The choice between alerts and real limits remains for accounts and workspaces.
- Cloud breakdown measures Organify tables, indexes, and sequences, including push alerts if installed. The rest of the database includes Supabase services and potential data unrelated to Organify. When adding tables, update the `organify_cloud_usage` relationship list via a migration.
- The sidebar in version 0.22.0 allows toggling between **My Account** and **Global Cloud** when managing a project. The panel shows both consumptions and remaining space when a quota exists. If only the account has a quota, its consumption is shown first. The selection is saved per device and only used when the account has access to those statistics.
- The second cloud migration in version 0.22.0 allows choosing between alerts or upload blocking per project, per account (default), per specific account, Personal, or shared workspace. Account exceptions override the default quota. Each applicable real limit is checked, without reserving capacity. Administrators can view emails, identifiers, owners, and global and individual consumptions. The directory is only requested when opening quota management. The server never returns encrypted names or keys in that directory. An owner can configure workspaces within their quota, except those protected by administration. The server serializes uploads per owner and only validates new operations. A rejected batch retains the local queue and allows downloading other changes.
- Version 0.22.0 adds **Settings → Cloud and sync** and access above the version. The avatar retains sync status. Each installation can connect to its own project via the Home guide. The storage administrator is designated from SQL and sees the PostgreSQL database size. Other accounts see the encrypted personal history size and workspace sizes they own. Each member can view the history of workspaces they belong to. The client resolves names. Quotas in MB are manually configured in the project. Starting from version 0.23.0, the region label is hidden and its value is preserved when saving quotas to maintain compatibility with existing RPCs. Optional statistics queries run on unlock, every five minutes when the app is visible, upon reconnecting, or upon manual update.
- Version 0.21.0 allows customizing columns in the General Board and in each project. Each column corresponds to one of the three task states. Tags are shared within the workspace and allow filtering in Tasks, Board, and Calendar. On mobile, users can choose between expandable columns or one column per screen.
- Version 0.20.0 allows enabling **Open Editor on Create** in **Settings → General**. The option is saved per device and is initially disabled. When enabled, quick capture opens the editor for the saved task, and new form entries open the editor for the saved routine or event. For a repeatable event, the editor for the entire series opens.
- Version 0.20.0 adds **Settings → Import and Export**. The Organify JSON contains the state of a workspace, a project with its elements, or a selection with its linked projects. It preserves block notes, routine history, and event segments and exceptions. A full export includes the workspace name and appearance as metadata. The file is saved in readable text format. Import validates data, shows a count, and creates copies in an existing workspace via a local transaction. New identifiers maintain links between copies. Shared workspaces distribute imported content to members via regular synchronization.
- In version 0.19.0, duplicate uses D and delete uses C by default; E, R, and N edit, rename, and create tasks, routines, or events. Shortcuts act on the element under the cursor or with keyboard focus, including events in the agenda and calendar; E/R/C request scope for repeatable series. Duplicate is offered in element menus and removed from preview views. Previous preferences with delete on D and without duplicate action are adapted to the new mapping, preserving the rest of assignments and avoiding conflicts. Version index tracking shifts the header of a closed group and preserves its state without automatically expanding it.
- In version 0.19.0, `S` opens or closes the sidebar, also when the mobile menu is open, and can be reassigned in Settings. The circular "Back to Top" button is optional, enabled per device, and respects reduced motion. Task lists allow marking or unmarking tasks with `M` under the cursor or from their menu. An italic “Selected” label appears to the left of the status selector. The palette allows deletion with confirmation; selection retains tasks hidden by filters and clears when switching workspaces. Sorting by date, name, or status (ascending/descending) is a device preference, preserves the habitual order as an alternative, and places tasks without dates at the end. The version index keeps the currently viewed version visible.
- In version 0.19.0, deleting a project from Home or the sidebar logically removes all its tasks, routines, and complete event series in a transaction with confirmation. Tasks are duplicated with their fields, status, properties, and block notes, with new identifiers and order; they do not copy device reminders. Routines duplicate the current schedule for the next cycle, start today, and do not copy checks, pauses, or history. Events open a form with a copy of the selected occurrence; a new recurrence can be added, and original exceptions or breaks are not copied.
- In version 0.19.0, task block descriptions are drafts by default: Saving confirms fields and Yjs updates in the same transaction; Cancel, close, or Escape discards only pending local changes. Remote changes continue arriving in the editor and are merged upon saving. The optional setting **Save task notes on the fly** enables immediate saving only for the description; its text explains that Cancel does not undo those notes if enabled. Quick capture creates without opening the editor, clears the text, and preserves focus to continue adding tasks.
- Project cards offer an optional setting to always show the total number of tasks and pending tasks in a fixed line at the bottom, preserving the description and its separate scrolling. The **Reorder Projects** button, to the left of **Create Project** in the sidebar, opens a window with drag-and-drop and up/down arrows. The order is saved per workspace on this device and applied to the sidebar and Home cards. It replaces project priority selection in Settings; previously selected projects are restored as a prefix in the order. New projects are added to the end, and those that disappear are omitted, even while the window remains open. Starting from version 0.23.1, the same dialog allows limiting visible projects per workspace and hiding projects. In "All Workspaces," it also allows ordering and hiding workspaces. Each group can be collapsed from its name in the sidebar. Limits, folds, and visibility do not filter Home content. The personal panel opens tasks and events in the original workspace. It includes all today’s pending and ongoing tasks and occurrences of the next 14 days. Long lists scroll within their card. From Personalize, you can choose and reorder modules per device using drag or arrows. Hidden modules maintain their position when reactivated. You can also enable Pending Routines to view the current daily and weekly routine cycles and mark their steps. The Share module with Today shows the selection of active routines without completion.
- In version 0.18.0, cards place the three-dot menu next to the title, with **Customize** and, for workspaces, **Mark as Active** without leaving Home. The previous check remains default. In **Settings → General → Home Cards**, automatic long description scrolling (a 3-second pause at the beginning and end, only while visible and respecting reduced motion) and hiding header tags can be enabled. With clean headers, only the active purple check is always visible; the inactive check appears on hover or keyboard focus, and the menu allows the same action on mobile. The sidebar can prioritize projects by workspace and keeps the currently open project visible. Preferences are device-specific. The frame offers full view or fill, zoom, and position in both axes: values are synchronized only on save, without storing images in Supabase.
- In version 0.18.0, workspaces (including Personal) and projects have editable descriptions and headers from **Customize** in their Home cards. Projects also offer these fields when creating and in the sidebar's **Customize**. Five pre-defined images are cached offline, or an external HTTP/HTTPS URL with preview and default header is used if loading fails. The URL and description travel through the existing encrypted history; external images are downloaded directly from their source without sending a Referer header and require an internet connection. All members of a shared workspace can edit their description and header, just like projects. Fields are resolved separately with LWW and reconstructed from replicas to maintain compatibility with older clients.
- In progress includes tasks with status `doing` and pending tasks within the start and estimated duration range; excludes completed and deleted tasks. A custom event color takes precedence over the project color, which is inherited in the calendar when no explicit color is defined. These are presentation criteria, not new synchronized operations.
- In version 0.17.1, the sidebar groups general sections under **Workspace**: Tasks (only list), Routines, Events, Board, and Calendar. It includes all projects and elements without projects in the active workspace. Each project offers the same five sections, limited to its content. Switching projects from the sidebar preserves the section and resets search and status filters. The Board organizes tasks by status, and the Calendar groups tasks and events; both allow creating and editing tasks. The entry setting offers these independent destinations and replaces the default task presentation; previous board/calendar preferences are interpreted as the new destination when entering tasks.

- Since 0.17.0, the main app always starts on Home. The checkmark on a card switches the active workspace without leaving Home. The rest of the card opens the default view. Switching workspaces from the breadcrumb preserves the section, task list and presentation by default. It drops the previous project and opens the corresponding workspace section. Disable this behavior to use the device’s configured entry view and task presentation. Tasks without a duration appear as points in the calendar. Actual durations can cross midnight.
- In 0.10.0, Routines added daily and weekly checklists, also accessible from Today. The time zone at creation determines cycle boundaries. Checkmarks sync per step and cycle. Changes to frequency or steps and pauses take effect from the next cycle.
- In 0.6.0, the UI stopped showing saved views and custom property editing. Existing data and the sync protocol remain intact.
- Name: **Organify**. Suggested package scope: `@organify/*` (core, storage, sync, crypto, ui).
- TypeScript, React and Vite for the web/PWA first, followed by Tauri (PC) and Capacitor (Android only).
- **FullCalendar** with MIT plugins behind `<CalendarView>`.
- **TipTap + Yjs** for block notes.
- **No native iOS client for now.** On iPhone and iPad, the PWA installed on the home screen supports push notifications. The installed PWA requests persistent storage with `navigator.storage.persist()`.
- Dexie (IndexedDB) for initial local storage, behind repositories.
- Sync through an encrypted operation log on Supabase. The server stores opaque data.
- Per-field LWW with HLC, plus Yjs for notes.
- E2EE with libsodium, a master key, a passphrase (Argon2id) and a recovery key.
- **History compaction** compatible with protocol 1 (section 5.5).
- **SQLite** migration deferred pending the criteria below.

**When to migrate from Dexie to SQLite (review after Phase 4 with real data)**
Migrate only if one of the following triggers applies:
- **Performance**: Views with tens of thousands of items become slow despite having indexes in Dexie.
- **Complex queries** (joins, aggregations, highly elaborate saved views) that become cumbersome in IndexedDB.
- Desire for full-text search (FTS5) instead of in-memory MiniSearch.
- Reliability issues with storage on certain platforms. Removing iOS eliminates the primary risk (IndexedDB being deleted by the system); however, request persistent storage using `navigator.storage.persist()`, and remember that the server retains the encrypted log as a backup copy.

If migration becomes necessary, the change remains confined to `packages/storage` thanks to the repository interface.

- **Push notifications in the PWA** (Android, desktop, and iOS 16.4+): optional per device. A Supabase Edge Function (`organify-push`) is invoked every minute by `pg_cron` to send Web Push notifications using VAPID and aes128gcm encryption implemented via Web Crypto, with no external dependencies. The content is generic: the server does not know the specific task, only the timestamp and a random identifier. Tauri and Capacitor continue to use native notifications.

**Pending items**
- No blocking decisions to make at this stage.
