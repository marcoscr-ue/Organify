# Organify Versioning

The synchronization protocol defines the format and meaning of operations that clients can exchange. For a multiplatform release, align the versions of the web, desktop, and mobile packages, Tauri, Cargo, and the update history. For Android distribution, also update `versionName` and increment `versionCode` in the generated native project.

Windows-specific patches may advance the desktop technical version. `Rust++0.7.0++a` is published as `v0.7.1`, with `0.7.1` in Tauri, Cargo, and the update manifest. Android and PWA remain at `0.7.0`. The Windows release retains the Android update manifest from the last stable release to keep the same APK available.

## Synchronization Changes

### 0.25.0

The startup banner uses the existing automatic release notes preference and version marker. Its artwork and localized text do not change the sync protocol.

Web, Windows, and Android use version 0.25.0. The Android publishing process generates version code 25000. The independent local database `organify-languages` stores the language and its packages per device. The catalog `v1` has its own revisions. Previous clients ignore this database. Old and new operations maintain the same format and meaning in both directions. The protocol, account databases, RPCs, and encryption remain unchanged. No Supabase migration or simultaneous deployment is required.

The update from 0.24.0 preserves Spanish. Before removing the migration copy, changing the catalog format, or adding languages to installers, consult [Languages](LANGUAGES.md).

### 0.23.2

Web, Windows, and Android use version 0.23.2. Android generates version code 23002. Device-specific preferences `christmasDecorations` and `reduceChristmasMotion` from `organify.view-preferences` are saved per device. Previous clients ignore these preferences and may omit them when saving settings.

The local key `organify.christmas-greeting-season` stores the year when the holiday greeting was first displayed. Previous clients ignore this key. It is independent of the Windows update notification.

Android and the web save in `organify.last-opened-version` the most recent history version opened in production. Before 0.25.0, a first installation recorded the version silently. From 0.25.0, featured releases can also display their banner on first launch. When updating from a client without this key, the app checks whether the personal database already existed before opening it. If the browser does not allow enumerating databases, view preferences are used as an indicator of prior usage. A tab with an older version does not roll back the version marker. `organify.hide-automatic-release-notes` is respected, and the Windows installer mechanism is preserved.

The preview button reuses existing states. Deleting completed tasks checks the local transaction state and emits a task deletion operation. The protocol version 1, encryption, IndexedDB, and RPCs remain unchanged. Clients continue to exchange saved operations and new ones without additional Supabase migrations or simultaneous deployments.

### 0.23.1

Web, Windows, and Android use `0.23.1`. Android generates `versionCode` 23001. The preference `hideCalendarWorkspaceNames` from `organify.view-preferences` is saved per device and is enabled by default. Previous clients ignore this preference and can omit it when saving their settings.

The sidebar retains `sidebarProjectLimit` and restores the existing order of each workspace in `projectOrder`. New project orderings for shared projects use a key that includes the account and workspace. Local fields `hiddenSidebarProjects`, `sidebarSpaceOrder`, `hiddenSidebarSpaces`, and `collapsedSidebarSpaces` only affect presentation. Previous clients can omit these fields when saving preferences and continue using their prior order.

`dashboardWidgetOrder` preserves the order of all dashboard modules on the device, including hidden ones. `dashboardWidgets` maintains the visible modules in order for previous clients. If the new field is missing, the visible order is preserved and hidden modules are appended at the end.

The optional module `routines` is saved in `dashboardWidgets` per device. Previous clients ignore it and can omit it when re-saving their preferences. Step markers reuse the existing routine operation on each cycle and step.

The local shortcut `save` uses G if available and respects prior assignments. Previous clients can omit this setting when saving their shortcuts.

Today and Home calculate views on the client. Protocol 1, existing and new operations, encryption, IndexedDB, and the RPCs from 0.23.0 are preserved. This patch does not require additional Supabase migrations or simultaneous deployment.

### 0.23.0

Web, Windows, and Android use `0.23.0`. The Android distribution build generates `versionName` 0.23.0 and `versionCode` 23000.

Shared views and task preferences do not require migrations. Composite identifiers exist only in the interface. Capture, tag, and notification preferences are saved in `organify.view-preferences` per device, and previous clients can ignore them.

The sixth migration [202612130006_cloud_compaction.sql](../supabase/migrations/202612130006_cloud_compaction.sql) adds the `compacted` flag, updates both downloads and statistics, and grants the RPC `organify_compact` to authenticated accounts with property verification. Apply it after the fifth migration. The client enables maintenance only upon receiving `compaction: true`. Scheduling is saved per account on the device.

Active records preserve their cursors and protocol 1 format. Fused document operations are added with a new identifier. Devices with an old cursor, pending queue, or no history can continue using the same RPCs. To disable the feature, the execution permission for the compaction RPC can be revoked. **After compaction, the download filters from the sixth migration are preserved**, since the removed rows do not contain decryptable operations.

The seventh migration [202612130007_device_purge.sql](../supabase/migrations/202612130007_device_purge.sql) depends on the sixth and runs only once. It adds encrypted logs, confirmations, deadlines, and receipts. It does not modify the operation format, keys, or the IndexedDB schema version. A prior server without logging allows continued use of standard RPCs until local purge generations are no longer present.

The eighth migration [202612130008_device_versions.sql](../supabase/migrations/202612130008_device_versions.sql) preserves signatures and logs the `x-organify-version` header from `organify_device_sync`. The declared version is informational and does not replace authentication. Clients that do not communicate it appear with an unknown version. The server checks numerical compatibility upon activation and during purge execution, even if the purge was already activated. The absence of a stable version from 0.23.0 in any linked installation blocks both steps. Unlinking an installation before activating purge no longer blocks other older clients in the workspace.

The ninth migration [202612160001_task_move.sql](../supabase/migrations/202612160001_task_move.sql) adds `organify_move_task`. Apply it after the eighth migration, before distributing clients 0.23.0. It does not activate purge. Without this RPC, moves remain pending and normal synchronization remains available. The client does not simulate a move through two independent uploads.

Destination creation and source deletion use protocol 1 and per-workspace keys. Deletion includes an optional `moveRevision` inside the encrypted content. It summarizes field identifiers and Yjs state. Recovery adds a `move:keep` field with the identifier of that deletion. Older clients read creations and deletions and preserve unknown fields, but apply the old reactivation rule when editing and lack conflict warnings. Update all devices that edit before using moves. The local request is stored in `settings` with a `move:` prefix within the original database. The IndexedDB schema and encryption formats are preserved. Older clients ignore requests until they update again.

**Update and sync web, Windows, and Android for all members before activating purge.** Activation permanently protects uploads from that workspace. Protocol 1 downloads are retained. Uploads additionally require a registered device and the current generation. Older clients receive `PT426` when attempting to upload. They retain their update queue. If purge is deactivated, this protection remains to prevent re-introducing deleted data. Do not restore old RPCs or delete receipts after purging.

### 0.22.0

Web, Windows, and Android use version `0.22.0`. The Android distribution build generates `versionName` as `0.22.0` and `versionCode` as `22000`.

The optional migration `202612130001_cloud_usage.sql` requires synchronization tables for personal sync and shared workspaces. It adds two protected tables and the RPCs `organify_cloud_usage` and `organify_cloud_configure` for statistics and configuration. This migration can be applied before or after distributing clients. If missing, the dashboard offers the migration and the client retains synchronization. The onboarding guide for new projects includes synchronization, protocol, workspace, and statistics migrations. Push notifications remain optional and are installed separately.

The second migration [202612130002_cloud_quotas.sql](../supabase/migrations/202612130002_cloud_quotas.sql) is applied after the first. It preserves admin roles and keeps previous quotas in warning mode. It expands the statistics response and replaces the bodies of `organify_push` and `organify_workspace_push` without changing their signatures. Download RPCs are retained. If only the first migration was applied, the client retains statistics and the admin can copy the pending SQL. New projects can run the full script from the onboarding guide.

The third migration [202612130003_cloud_settings_save.sql](../supabase/migrations/202612130003_cloud_settings_save.sql) follows the quotas migration. It limits the two configuration `UPDATE` operations to a single project row to support `safeupdate` sessions. It preserves existing signatures, permissions, and values. This migration can be deployed without updating clients.

The fourth migration [202612130004_cloud_limit.sql](../supabase/migrations/202612130004_cloud_limit.sql) enables the real global limit. It retains the existing global amount and sets it to 500 MB if previously empty. Both configuration RPCs preserve their signatures. In older clients, sending a null global amount retains the current value, and requesting the global warning mode does not disable the limit. Per-account and per-workspace quotas retain their amounts and modes.

The fifth migration [202612130005_cloud_breakdown.sql](../supabase/migrations/202612130005_cloud_breakdown.sql) adds the optional `organifyBytes` field to `organify_cloud_usage`. Only administrators receive a value. Older clients ignore the field, and new clients continue showing previous statistics without the migration. Operations, encryption, and the protocol remain unchanged.

The protocol version 1, operation and key formats, and IndexedDB are preserved. Older and new clients exchange saved, pending, and new operations as long as capacity exists. **Update web, Windows, and Android before applying the fourth migration or enabling real limits.** If a batch exceeds a limit, the server returns `PT413`. An older client retains the queue but can also interrupt downloads until the upload succeeds. The updated client downloads even if its upload is rejected and automatically retries. An already-accepted operation can be resent without additional cost. To unlock an older client, increase the affected quota. If it's a per-account or per-workspace quota, you can also switch it to warning-only mode.

Local count only reads the queue and the last synchronization corresponds to the current session. The preferences `hideCloudUsage`, `cloudScope` (account or project summary) and `dismissedCloudIntro` are stored per-device in `organify.view-preferences`. Older clients can skip them when saving their preferences. Changing the summary does not generate operations and does not require another migration.

### 0.21.0

Web, Windows, and Android use version `0.21.0`. The distribution APK generates `versionName` 0.21.0 and `versionCode` 21000.

- The local shortcut `tag` defaults to T if available. Previous assignments and disabled actions are preserved. Older clients are unaware of this shortcut and can skip it when saving preferences again.

- The Board maintains protocol 1, encryption, IndexedDB schema, and RPC. No Supabase migrations or simultaneous deployment are required. It uses reserved replicas of type `item` with identifiers `board/tags`, `board/all`, and `board/<project>`. Each tag or column is stored in a field `b:<id>`, with `null` indicating removal. Concurrent edits to the same definition are resolved based on existing operation order. The three state columns do not generate operations until customized.
- The task preserves `status`, `order`, and `tagIds` (the full set of tags is resolved as a field). Optional references `boardColumn` and `projectColumn` are passed in `props` when creating a task and appear as `prop:*` fields in subsequent edits. Older clients retain these operations and display tasks by status. If a definition is missing, archived, or does not match the current state, the card appears in its state column. A deleted tag stops being displayed without re-writing each task. Changes in column status and explicit moves affect known tasks upon confirmation on that device.
- On creation, undefined values and empty initial values for notes, properties, and tags are omitted, as the previous reader already reconstructs them. Explicit deletions continue to travel. The existing encrypted history is not compacted or modified. Folding, density, tag formatting, and mobile navigation are per-account, per-space, and per-board preferences.
- Exchange files maintain `formatVersion: 1` and accept an optional `boardData`. When importing, custom column, project, and tag identifiers are reassigned. Older clients can import tasks by status, but do not restore board definitions from the file. Use an updated client to preserve those definitions.

### Previous Versions

- Version 0.20.0 introduces a local `.organify.json` file with `formatVersion: 1`, independent of the synchronization protocol. This file describes current content and uses project-specific identifiers for referencing projects. Imports generate new identifiers and record creates and fields previously sent via protocol 1, including `doc:*`, `routine:*`, and `event:*`. Previous clients retain and reconstruct fields based on type compatibility. IndexedDB schemas, encryption, and RPC remain unchanged. No Supabase migrations or coordinated deployments are required. The distribution APK generates `versionCode` 20000.

- Additional sessions use project- and account-specific local keys, with the most recent session selected in a device preference. The previous session by URL remains available for your account and is recognized in the session selector. When returning to an older client, it retrieves only the session from the prior format. Sessions per account remain accessible upon reinstallation. Refreshable tokens are stored when "keep session" is marked, and switching accounts preserves other sessions. Logging out removes only the selected session. Protocol 1, operation formats, encryption, databases, and RPC remain unchanged. No Supabase migrations or coordinated deployments are required.

- Remembered unlock uses a local entry in Supabase by URL and account identifier. The new client also reads the previous entry by URL if it matches the authenticated user. When saving that account again, its previous entry is replaced. An older client can open the same unlock database, but will request the passphrase if only the account-based entry remains. The unlock format and protocol 1 operation format are preserved. Clients can continue exchanging both old and new operations with existing RPCs, without requiring Supabase migrations or coordinated deployments.

- Multiple accounts per installation. The first account maintains the `organify` database with its tables, cursor, and queue. A local entry with the project URL is added when linking the database to distinguish between different project accounts. Additional accounts use independent databases with the same schema, and their reminders have separate keys on the device. When returning to an older client on the same device, it will only open the original database and its notifications. Pending changes from other accounts remain in their respective databases and are restored upon reinstallation. Both older and new clients continue exchanging saved and new operations via protocol 1. Encryption formats and RPCs remain unchanged. No Supabase migrations or coordinated deployments are required.

- The keyboard shortcuts in version 0.19.0 add `duplicate` (D) and change the default value of `delete` to C. When reading preferences that do not yet include `duplicate`, the old `delete: "d"` is no longer considered a custom binding and the new default values are applied. All other key bindings and disabled actions are preserved; if a key is already assigned to a custom action, the new action is left unassigned. Preferences that already contain `duplicate` are respected without being migrated. This change uses the existing device-level preferences storage; it does not modify IndexedDB, operations, encryption, or RPC.

- Version 0.19.0 maintains protocol 1, encryption, the IndexedDB schema, and RPC. When a project is deleted, existing `delete` operations for the project and its tasks, `routine:removed` for its routines, and `event:removed` at the root of each associated series—including its segments—are recorded. All of this is stored in a local transaction and transmitted via the usual encrypted history; previous clients apply operations they already know (routines from 0.10, full series from 0.15.3). No new cascading operation is introduced that a previous client would need to interpret. As with existing deletions, cascading applies to content known on this device upon confirmation; concurrent creation or reassignment from a disconnected device does not belong to that transaction.
- Task copies in version 0.19.0 generate existing task lifts with new identities and order, preserving properties and storing the full Yjs state with the usual `doc:*` fields. Subsequent edits to each copy are independent. Routine and event copies are created using existing formats; routines do not inherit history or checks, and events copy an editable occurrence without the original exceptions or segments. Draft notes do not generate operations until Save, at which point fields and notes are persisted atomically. They continue to merge incoming Yjs updates while being edited. Both previous and new clients can exchange saved and new operations—even those pending before updating.
- Temporary selection of marked tasks is not synchronized and is reset when switching workspaces. `backToTop`, `autoSaveNotes`, `taskSort`, and `taskSortDescending` are saved per device in `organify.view-preferences`; the shortcut `sidebar` is saved in existing keyboard preferences. New clients use explicit note saving and have the "Back to Top" button disabled by default. There are no Supabase migrations or coordinated deployments. Web, Windows, and Android align in version 0.19.0; the Android distribution build derives `versionCode` 19000.

- The optional project task counters (`showProjectTaskCounts`) and the visual project ordering by workspace (`projectOrder`) are device preferences introduced in version 0.18.0. The order is initialized from `sidebarFeaturedProjects` if it exists; when saving preferences, the new field is used. Older clients ignore this and continue using the default order. Reordering does not modify `Project.order` nor generates operations: existing and newly created operations, protocol 1, IndexedDB, and RPC remain unchanged, with no Supabase migrations.

- Version 0.18.0 also introduces the optional `coverFrame` field for projects and `workspace:coverFrame` for workspaces: an object `{ fit, zoom, x, y }` with fit options `cover` or `contain`, zoom ranging from 1 to 3, and positions from 0 to 100. The framing is resolved as a single Last-Write-Wins (LWW) field; `null` resets it. This is synchronized only when saving, never during control movement; images are not uploaded or duplicated. Older clients retain this field in their replicas and display it after updating, using the default framing in the interim. New device-specific preferences for description scrolling, clean covers, sidebar limits, and workspace-prioritized projects are stored in `organify.view-preferences` and do not generate synchronization operations. Protocol 1, IndexedDB, and RPC remain unchanged, with no new Supabase migrations or coordinated deployment required.

- Version 0.18.0 adds `description` and `coverImage` to projects via protocol 1 `project` field operations. Workspaces store `workspace:description` and `workspace:coverImage` in the reserved identifier `item:workspace/profile`, within the personal history or corresponding shared workspace history. Each field uses independent LWW; `null` resets the cover, and an empty description leaves the card without text. Predefined images are identified by `preset:workspace`, `preset:project`, `preset:mountains`, `preset:sea`, or `preset:forest`; external images store only the HTTP/HTTPS URL, without file uploads. Older clients retain these fields in their replicas and continue exchanging tasks and projects; new clients reconstruct covers and descriptions from replicas upon querying, even if an older client already downloaded the operations or re-materialized a project without these fields. The IndexedDB schema, encryption, protocol, and RPC remain unchanged; no Supabase migrations or coordinated deployment is required. Web, Windows, and Android use version 0.18.0, and the distribution APK generates `versionCode` 18000.

- Version 0.17.1 reorganizes navigation and device-specific interface preferences only. Board and Calendar are now independent destinations; a previous preference for task entry with `taskLayout: board/calendar` is interpreted as entry into that section, with workspace-level scope. Task panes remain available in list view. When saving settings, the obsolete field `taskLayout` is removed; older clients ignore the new destinations and use "All/List" if they return to the same device. Saved and new operations, encryption, protocol 1, IndexedDB, and RPC maintain backward compatibility. No new Supabase migrations or coordinated client deployment is required. Web, Windows, and Android versions align at 0.17.1; the distribution APK generates `versionCode` 17001.

- Version 0.17.0 introduces the Home screen and a customizable panel. Panel preferences, row limits for workspaces and projects, the view on entering workspaces, default task display, and route preservation when switching from breadcrumbs are saved to the device. Route preservation is enabled by default. The old setting `startupView` is ignored: the main app always opens Home. The old value `workspaceView: home` is interpreted as `all`, so entering from a card opens the workspace content. Previous clients ignore the new preference fields and retain their previous values. Calendar milestones are purely for display—they do not modify dates or generate duration operations. Creating projects with a title and color records both fields in the same transaction with existing operations. Both previous and new clients can continue exchanging saved operations and new ones using protocol 1, existing IndexedDB schemas, and RPCs. The same Supabase migrations as in version 0.16.1 are applied. The distribution APK uses `versionName` 0.17.0 and `versionCode` 17000.

- Version 0.16.1 enables existing routine and event operations in shared workspace histories. An optional project is synchronized under `routine:projectId` or `event:projectId`, with `null` to remove the link. The event field is stored at the root and applies to the entire series, including existing and future segments. Clients from version 0.16.0 retain shared operations during synchronization and display them after updating. Earlier versions preserve personal history links and can continue editing known fields. Protocol 1, IndexedDB schemas, and existing RPCs are maintained. Shared workspaces use the same Supabase migration as version 0.16.0. The distribution APK uses `versionName` 0.16.1 and `versionCode` 16001.

- Version 0.16.0 introduces existing data within the Personal workspace. It retains its local database, protocol 1 operations, account key, and previous RPCs. Clients from versions 0.15.x and 0.16.0 can continue editing and synchronizing personal data, including pending operations before updating.
  Shared workspaces use a separate history per workspace and introduce new RPCs in `202611250001_shared_workspaces.sql`. They reuse the protocol 1 operation format with a separate encryption context and key. Each workspace membership has a separate IndexedDB database in the browser, with its own cursor and queue. Earlier versions continue using personal history and cannot open shared workspaces. Apply this migration in Supabase before enabling collaboration and distribute 0.16.0 to participating accounts. On Android, the distribution build uses `versionName` 0.16.0 and `versionCode` 16000.

- Version 0.15.4 synchronizes the reminder advance in `event:reminderMinutes` within each segment definition and as an exception field. Previous clients continue to sync events and tasks. Version 0.15.3 retains the field when editing segments that it preserves, and a scheduling override in this version may lose the specific settings of the replaced segment. Device-based scheduled event alerts use their own `localStorage` key. Push notifications continue using the existing subscription, sending only the time and a random identifier per alert. Protocol 1, IndexedDB, and Supabase RPCs are maintained. The distribution APK uses `versionName` 0.15.4 and `versionCode` 15004.

- Version 0.15.3 uses `event:segments` to edit the full series. When changing the schedule, each segment can store references to exception fields that preserve its original start time. Version 0.15.2 displays the new schedule and its exceptions in the active workspace. Inherited exceptions are reapplied when upgrading to version 0.15.3. Deleting the entire series uses `event:removed`, recognized since version 0.15.0, and takes precedence over segment edits. Protocol 1, IndexedDB, and Supabase RPCs are maintained. The distribution APK uses `versionName` 0.15.3 and `versionCode` 15003.

- Version 0.15.2 saves active segments of each group in the `event:segments` field of its replica. Concurrent changes to the future of the same group are resolved using the existing operation ordering (HLC, device, and identifier). The winning operation's full schedule is applied. Changes to titles, notes, or colors maintain association with exceptions. A new schedule opens its own exception space via fields `event:occurrence/<origin-of-segment>/<original-start>/<field>`. Versions 0.15.0 and 0.15.1 continue to display the original schedule. Version 0.15.1 applies its previous exceptions and any exceptions saved at the original source. Clients from 0.14 to 0.15.1 retain the new fields and can reconstruct segments upon updating. Protocol 1, IndexedDB, and Supabase RPCs are maintained. The distribution APK uses `versionName` 0.15.2 and `versionCode` 15002.

- Version 0.15.1 saves point changes to a series in fields `event:occurrence/<original-start>/<field>` of the segment replica. The schedule is synchronized as a field, and cancellation takes precedence over edits to that occurrence. Protocol 1, IndexedDB, and Supabase RPCs are maintained. Version 0.15.0 continues to display the series according to its original rule, retains the new fields, and applies exceptions upon updating. Version 0.14 stores these fields in the daily log along with other event data. The distribution APK uses `versionName` 0.15.1 and `versionCode` 15001.

- Version 0.15.0 saves events in the daily log using field `item` operations from protocol 1, with identifiers `event/<uuid>` and fields `event:*`. Start, end, location, and recurrence are stored together to maintain a consistent schedule during synchronization. Clients 0.14 retain operations in their replicas, continue exchanging tasks, and display saved events when updated. The IndexedDB schema and Supabase RPCs remain unchanged. For this version, Android uses `versionName` 0.15.0 and `versionCode` 15000 when generating the distribution APK.

- Version 0.14.0 saves new preferences on the device. Both older and new clients continue exchanging operations using protocol 1 and existing Supabase migrations to synchronize data.
- PWA push notifications do not change protocol 1, operations, the IndexedDB schema, or synchronization RPCs. The migration `202611240001_push_reminders.sql` adds independent tables and RPCs (`organify_push_*`). To deliver push notifications, the `organify-push` function is deployed and scheduled for periodic execution. The client can be distributed before configuring this service, and the rest of the app continues to function normally. Older clients do not use these tables. Local reminders add optional `key` and `delivered` fields in `localStorage`. Reminders saved in previous versions receive a `key` when push notifications are triggered. If the app is downgraded to an earlier version in the same browser, each previously delivered notification may be shown once again.

- Version 0.13.0 stores estimated duration and time spent using two independent task property operations (`prop:estimatedMinutes` and `prop:spentMinutes`). Older clients already retain these properties in tasks and can continue editing and synchronizing known fields. The "In Progress" view is calculated on the client side. Protocol 1, the IndexedDB schema, and existing Supabase migrations are preserved.

- Version 0.10.0 retains protocol 1 and the IndexedDB schema. Routines save encrypted changes using field `item` operations on reserved identifiers `routine/<uuid>`, with a separate field per cycle and step. Older clients keep these operations in the daily log and continue synchronizing tasks and projects. After updating, the client reconstructs routines from the local daily log, even if those operations were downloaded before the update. The same Supabase migrations are applied.

- Version 0.9.0 retains protocol 1. Bulk deletion records an existing deletion operation per task within a local transaction. Older clients can apply these operations using the same Supabase migrations.
- Version 0.8.0 retains protocol 1 and continues exchanging operations with version 0.7.x. Editor changes use existing field and description operations. The same Supabase migrations are applied.

- Version 0.7.0 retains protocol 1 and syncs with previous clients. Keeping the session logged in saves Supabase tokens on the device. Optional unlock uses IndexedDB in a separate database from tasks and protects the master key with a non-exportable Web Crypto key. The local format has its own version. The same Supabase migrations are applied.
- Version 0.5.1 retains protocol 1 and sends its header only during sync RPCs. It shares the server and encrypted history with version 0.5.0 and requires the same Supabase migrations.
- Version 0.5.0 retains protocol 1. Project name and color use independent field operations. Previous clients retain color in the replica and can continue syncing tasks. When upgrading to version 0.5.0, Dexie restores previously received colors.
- Version 0.4.0 announces protocol 1 from `packages/sync/src/supabase.ts`. Previous clients that skip the header are treated as protocol 1. Supabase applies the allowed range upon connection and on each send and receive RPC call.
- Before changing the protocol, review pending operations, encrypted history operations, key format, and IndexedDB migrations. Check what happens when old and new devices work offline and then reconnect in different orders. The header describes the client and does not modify encrypted data. A new version must be able to read previous history or include an explicit migration strategy for it.
- If the change is backward compatible, retain protocol 1. If it is incompatible, add a Supabase migration that updates the supported protocol range. Keep both versions during the transition only if clients can securely exchange operations. If they cannot, first distribute a version capable of reading old data and coordinate locking of previous clients before enabling incompatible operations.
- Apply new migrations in order. For version 0.4.0, apply `202611160001_sync_protocol.sql` before distributing the client. Verify connection, upload, and download with versions 0.3.0 and 0.4.0, protocol out-of-range rejection, and local change preservation when blocked.

## Windows Updates

The check is enabled in production builds that include the configuration `plugins.updater`. On startup, Tauri checks the manifest, verifies the installer signature, and installs it if a newer version is available. Windows closes the application during installation. If the check fails, the app can still be used.

The Windows experimental channel is optional and is checked upon activation and startup. It uses the `latest.json` from the most recent public pre-release version, with the same signature verification. Only installs versions higher than the current one. If no applicable experimental version is available upon startup, the stable check continues.

When the NSIS installer runs from the updater, it records the installed version. Upon launching that version, Organify displays its release notes and removes the warning when the window is closed. The full history remains accessible via the version button.

1. Generate a key pair with `corepack pnpm --filter @organify/desktop exec tauri signer generate -w <path-outside-repo>`. Safely store a backup of the private key. Existing installations trust the public key included in their build.
2. Set the repository variables `TAURI_UPDATER_PUBLIC_KEY` (content of the public key) and `TAURI_UPDATER_ENDPOINT` (HTTPS URL of the manifest). For a public repository, you can use `https://github.com/OWNER/REPO/releases/latest/download/latest.json`. If the repository is private, serve the manifest and signed installer from an accessible endpoint for clients, and update the installer URL in the manifest you publish.
3. Store the private key content in the secret `TAURI_SIGNING_PRIVATE_KEY` and its password in `TAURI_SIGNING_PRIVATE_KEY_PASSWORD`. Configure the variables `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY` so that the distributed build includes synchronization.
4. Manually run the [Windows release](../.github/workflows/release-windows.yml) workflow from the version branch. Review and publish the GitHub Release draft. To verify the full cycle, install a previously signed build and confirm that it installs the next version. Installations of 0.3.0 require manually installing the first version via the updater.

## Android Updates via APK

On startup, Organify checks a HTTPS manifest in the background and compares its `versionCode` with that of the installed APK. If a newer version is available, **Download APK** opens the link in the browser. Then, the user opens the downloaded file and confirms installation on Android. If Android prompts, allow the browser or file manager to install from that source. The warning can be deferred, and the app remains available if the connection fails.

1. Publish a JSON manifest to a stable HTTPS URL. Use that URL when preparing the native project from PowerShell:

   ```powershell
   $env:ORGANIFY_ANDROID_UPDATER_ENDPOINT = 'https://descargas.example.com/organify/android.json'
   corepack pnpm --filter @organify/mobile android:sync
   ```

If you don't already have the native project, run `android:add` first. Set this variable in every build session that runs `android:add` or `android:sync`. If the variable is empty, the APK will be compiled without update checks.

2. Generate a signed distribution APK in Android Studio. Keep the package identifier `app.organify.personal` and the signing key used in the previous version. Increment the `versionCode` in `apps/mobile/android/app/build.gradle` and update the `versionName`.

3. Upload the signed APK first to HTTPS. Then publish the manifest with the actual APK code and its direct URL. For example:

```json
{
  "applicationId": "app.organify.personal",
  "versionCode": 2,
  "apkUrl": "https://descargas.example.com/organify/Organify-0.4.1.apk"
}
```

4. Manually install the first signed APK with the updater. To verify the flow, publish a second APK with the same signature and a higher version code, open the first version, and install it from the notification. A signed debug installation with a different key requires a separate transition. Before uninstalling, preserve any local data you wish to retain.

In the web app, deploy the new build and reopen the PWA to load it. Android and web are subject to the same protocol verification.
