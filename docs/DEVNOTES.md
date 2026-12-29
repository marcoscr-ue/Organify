# Development Notes for Organify

## Setting Up the Development Environment

This guide uses Windows and PowerShell. Use `dev` for development and `main` for stable releases.

See [Languages and release banners](IDIOMAS.md) for catalog setup, translation checks and the first-launch announcement.

### Web and PWA Tools

1. Install Node.js 24 LTS from [nodejs.org](https://nodejs.org/). Close and reopen PowerShell.
2. From the project directory, enable pnpm via Corepack and install dependencies:

```powershell
corepack enable
corepack prepare pnpm@10.30.3 --activate
corepack pnpm install
```

3. Verify the tools:

```powershell
node --version
corepack pnpm --version
```

Expect Node.js 24 and pnpm 10.30.3. If pnpm shows that it has blocked installation scripts, run `corepack pnpm approve-builds`, select the requested build packages, and then re-run `corepack pnpm install`.

To develop the web version:

```powershell
corepack pnpm dev
```

Open the URL displayed by Vite, typically `http://localhost:5173`. To stop the server, press `Ctrl+C`.

### Optional Synchronization Variables

The app functions without a Supabase account. To include a project in the build, copy `apps/web/.env.example` to `apps/web/.env.local` and fill in the URL and public key. Restart Vite in development or recompile to deploy to web, Windows, or Android. On a web hosting environment that builds the repository, set `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY` in the build environment.

If your installation does not include a project, go to **Account → Set up Supabase** and enter the project's base URL and its public key (`sb_publishable_…` or `anon`). Use **Change Supabase Configuration** if you need to correct these values. Email and password are entered later in the login form. Configure the database according to the **Phase 3** section. Reserve `sb_secret_…` and `service_role` for the server.

### Cloud and sync (0.22.0) and History compaction (0.23.0)

In a new and empty project, go to **Home → Set up my cloud → Create a Project**. Copy the SQL and run it once in the SQL Editor. Create users with confirmed email addresses in Authentication → Users. In Organify, go to **Set up Supabase**, save the URL and public key, and log in. Save the recovery key when configuring your first device.

**If you already see device versions**, apply [202612160001_task_move.sql](../supabase/migrations/202612160001_task_move.sql) to enable task moves. This is the ninth cloud migration. In **Cloud and sync → Devices → Moves between workspaces**, administrators can copy it. Installers for new installations and partial updates already include it at the end. No purge activation is required.

**If you see the Devices and permanent purge controls but no version numbers**, apply [202612130008_device_versions.sql](../supabase/migrations/202612130008_device_versions.sql) and then run the ninth migration in the SQL Editor. In Settings, you can use **Copy Device Versions Migration**. Open and sync each updated installation to register its version. Devices that do not report their version or members without registered installations block device purge activation in their workspace. If purge was already active, it will pause until all installations are compatible.

**If you already see History Maintenance**, apply [202612130007_device_purge.sql](../supabase/migrations/202612130007_device_purge.sql) and then run the eighth and ninth migrations. Click **Update**. You can also copy them from **Enable Device Registration and Purge**. The installation does not activate permanent deletion.

**If you already see the breakdown**, execute [202612130006_cloud_compaction.sql](../supabase/migrations/202612130006_cloud_compaction.sql) and then run the seventh through ninth migrations in the SQL Editor. Click **Update**. You can also copy it from **Settings → Cloud and sync → History → Enable History Maintenance**. The installation does not delete data.

**If you already applied the global limit**, execute [202612130005_cloud_breakdown.sql](../supabase/migrations/202612130005_cloud_breakdown.sql) and then run the sixth through ninth migrations. In **Settings → Cloud and sync → Enable Cloud Breakdown**, you can copy all five together. Only administrators see the total, the limit, and the breakdown.

**If you already applied the save correction**, run [202612130004_cloud_limit.sql](../supabase/migrations/202612130004_cloud_limit.sql) in the SQL Editor before enabling the breakdown. The migration converts the configured global amount into a real limit. If no amount was previously set, apply 500 MB. Before running this migration, update devices and verify that the amount leaves room for new uploads.

If you haven't applied it yet, run [the save correction](../supabase/migrations/202612130003_cloud_settings_save.sql) before the fourth migration. If you only see statistics, start with [the quotas migration](../supabase/migrations/202612130002_cloud_quotas.sql). The button **Settings → Cloud and sync → Quotas → Copy Quotas Migration** includes all eight migrations, from quotas to moves.

If statistics are still missing, first apply the sync migrations, [shared workspaces](../supabase/migrations/202611250001_shared_workspaces.sql), and [statistics](../supabase/migrations/202612130001_cloud_usage.sql), followed by the quotas, save correction, global limit, breakdown, compaction, devices, versions, and moves. Apply only the missing ones. Push notifications are independent.

Each account initially sees only its own usage. To enable storage management, log in with the selected account and open **Quotas → Do you manage this project?**. Copy the generated SQL for that account and execute it in the SQL Editor with administrative permissions. To remove the permission, replace the UUID in `delete from public.organify_cloud_admins where user_id = 'UUID';`. Ownership of a shared workspace does not grant this permission.

In **Quotas → Set Quotas → Cloud Storage Limit (MB)**, enter a positive integer in MB with decimals (1 MB = 1,000,000 bytes). The global limit is required. The default per-account quota may be left blank. Check your plan before selecting values. In **Manage Storage → Accounts**, you can customize an account, exclude it from the per-account quota, or restore the default. In **Workspaces**, personal workspaces and each shared workspace are configured. Only workspace names that the account can decrypt are visible. Other accounts access **Manage Quotas for My Workspaces** and can set limits within their quota, except for those set by administration.

Only space and account quotas support **Notify Only** or **Real Limit**. These measure the encrypted history size in bytes and apply to the owner, even when writing as a guest. The server checks all applicable real limits. The global limit uses the current PostgreSQL size plus newly encrypted content. It does not guarantee a physical disk maximum, as pages, indexes, and other services also consume capacity. A rejected batch remains in the queue and may exceed remaining space even if the indicator is still below 100%. To resume uploads, increase the limit. Logical deletion preserves the history.

In **History → History Maintenance**, click **Analyze Storage** to view the expected savings in quota. **Free Up Space** removes replaced versions and merges document updates. The analysis downloads the entire active history of Personal and personal workspaces. Automatic compaction is optional and starts after seven days, then checks with statistics while the app is visible and unlocked. If it fails, it retries after one hour. Each workspace is independent. After an interruption, it restarts the analysis. To verify convergence, sync a device, disconnect it, edit a note on it, and compact from another device. Reconnect and compare both with a fresh installation.

In **Devices → Devices and Permanent Purge**, first update all clients to version 0.23.0 and wait for them to sync, including guests. The owner can enable workspace purging and select 0, 7, 15, or 30 days (7 by default). The period is measured from when the corresponding changes are received on the server. Shared records prior to the seventh migration use the installation date. Confirmation is also required without waiting. Purging runs when space is manually freed or during weekly cleanup if scheduled.

Unlink only installations that you no longer use. When they come back, open the workspace log and review the changes before rebuilding. Operations affecting already purged data are locally preserved in **Archived Changes on This Device**. If you lose a device, also revoke its session in Supabase. Disabling purge stops future definitive cleanups and maintains the lock on old uploads.

To verify installation in a test project, run [cloud_usage.sql](../supabase/tests/cloud_usage.sql), [cloud_compaction.sql](../supabase/tests/cloud_compaction.sql), [device_purge.sql](../supabase/tests/device_purge.sql), [cloud_quotas.sql](../supabase/tests/cloud_quotas.sql), and [task_move.sql](../supabase/tests/task_move.sql) in the SQL Editor. These tests use transactions with rollback. Also verify these scenarios in the app.

1. Without a project, discard the Home card and refresh. Open the panel from the sidebar footer on desktop and from the mobile menu. Confirm that it can be hidden and shown again from Settings.
2. With an admin account and no prior global limit, verify that 500 MB global quota appears and that you can set 50 MB per account. Leaving the global limit blank should prevent saving. Switch between **My Account** and **Global Cloud** using the arrow and refresh. Verify that **Sidebar Summary** in Settings retains the selection. Test a normal guest account invited to a workspace. It should only see its own usage, and only workspaces it owns count toward its quota. Check alerts at 80% and 95%. Remove the member's access from Manage Access and update the statistics.
3. Without statistics migration, swap changes between 0.21.0 and 0.22.0. Generate offline changes on both versions, apply the migration, and reconnect in a different order. Verify that data is preserved, queues are emptied, and statistics are displayed upon update.

## Check Changes

From the root:

```powershell
corepack pnpm format:check
corepack pnpm lint
corepack pnpm typecheck
corepack pnpm test
corepack pnpm build
```

To locally preview the web build:

```powershell
corepack pnpm preview
```

The web output is generated in `apps/web/dist`. Changing the `preview` port creates a new origin, thus resulting in a separate IndexedDB instance.

## Prepare Desktop Build for Windows

Tauri compiles Rust and the web application. Install the following:

1. **Stable Rust** with [rustup](https://www.rust-lang.org/tools/install). During the Windows installer, accept the default option for Visual Studio C++ Build Tools if offered.
2. **Microsoft C++ Build Tools** from [Visual Studio Downloads](https://visualstudio.microsoft.com/visual-cpp-build-tools/). In the Visual Studio Installer, check the option for **Desktop Development with C++**. Unreal Engine might have already installed compatible components, but if Rust reports missing `link.exe` or the compiler, verify this installation.
3. **Microsoft Edge WebView2 Runtime**. Windows 11 typically includes it. If Tauri indicates it's missing, install it from [the WebView2 page](https://developer.microsoft.com/microsoft-edge/webview2/).

Open a new PowerShell window and verify Rust:

```powershell
rustc --version
cargo --version
```

From the root of the repository, start the desktop development app:

```powershell
corepack pnpm --filter @organify/desktop desktop:dev
```

To create the installer, close the development app first and run:

```powershell
corepack pnpm --filter @organify/desktop desktop:build
```

The NSIS `.exe` installer is located at `apps/desktop/src-tauri/target/release/bundle/nsis`. The first build downloads and compiles Rust dependencies, so it takes longer. Windows notifications work only in a properly installed application.

## Prepare Android Build

Capacitor uses Android Studio to compile the app. Install [Android Studio](https://developer.android.com/studio) and, from the SDK Manager, install Android SDK Platform 36 and the recommended tools. Capacitor 8 requires Android Studio 2025.2.1 or later. To use a physical device, enable Developer Options and USB Debugging. You can also create an emulator in Device Manager.

From the root directory, generate the Android project once per repository checkout:

```powershell
corepack pnpm --filter @organify/mobile android:add
```

To compile the web app, copy it to Android and open the project in Android Studio:

```powershell
corepack pnpm --filter @organify/mobile android:sync
corepack pnpm --filter @organify/mobile android:open
```

In Android Studio, select your phone or emulator and click **Run**. To build a debug APK, use **Build → Build APK(s)**. Android Studio will display the APK path upon completion.

The `apps/mobile/android` folder is generated locally and is not included in Git. Keep any Android-specific changes made in Android Studio and re-run `android:add` only if you need to fully regenerate the native project.

### Publish all artifacts in a release

The workflow links below identify the corresponding entries in GitHub Actions. Their display names are in Spanish.

- [Publish Multiplatform](../.github/workflows/release-multiplatform.yml)
- [Publish Windows](../.github/workflows/release-windows.yml)
- [Publish Android](../.github/workflows/release-android.yml)
- [Publish PWA](../.github/workflows/release-pwa.yml)

The **Publish Multiplatform** workflow prepares a GitHub Release draft containing the NSIS installer and the current Windows updater artifacts. It then attaches a ZIP of `apps/web/dist` and builds a signed release APK, which is also added to the same draft.

The release draft description is filled with the version text from `apps/web/src/release-history.ts`, the same changelog displayed in the app as a list of changes. Experimental version notes use their specific entry if available, otherwise fall back to the base version. The "Publish Android" and "Publish PWA" actions include changes relevant to those platforms. When completing an existing draft, the description is filled if empty and preserved if already contains text.

Before running the workflow, add these secrets in **Settings → Secrets and variables → Actions**:

- `ANDROID_KEYSTORE_BASE64`: Base64-encoded content of the `.jks` or `.keystore` file.
- `ANDROID_KEYSTORE_PASSWORD`: Password for the keystore.
- `ANDROID_KEY_ALIAS`: Alias of the key.
- `ANDROID_KEY_PASSWORD`: Password for the key.

Both passwords must contain only ASCII characters; you can use English letters, numbers, and ASCII symbols. These credentials must match the ones you used to sign the APK that you've already tested.

In PowerShell, you can convert the keystore to Base64 and copy it as a secret:

```powershell
[Convert]::ToBase64String([IO.File]::ReadAllBytes("C:\safe-path\organify-release.jks")) | Set-Clipboard
```

The workflow uses the version number from `apps/mobile/package.json` as `versionName` and derives an incrementing `versionCode` from the semantic version. The Android build points the updater to the `android.json` manifest of the most recently published release. This manifest links to the signed APK of its version. Keep the same signing key across all versions.

Run **Actions → Publish Multiplatform → Run workflow** from the branch containing the version you want to publish. Once the jobs complete, open the draft, verify that the Windows installer, `latest.json`, `Organify-PWA-v<version>.zip`, and `Organify-android-v<version>.apk` are present, and publish the release. GitHub automatically adds the **Source code (zip)** and **Source code (tar.gz)** links when publishing the release.

### Publish a Single Platform

In Actions, there are also **Publish Windows**, **Publish Android**, and **Publish PWA**. Each builds only that platform and attaches its files to the draft `v<version>`. You can run multiple actions to complete the same draft from the same commit. The final publication remains manual. PWA generates a ZIP ready for hosting; the workflow does not deploy the site.

For a Windows-only patch, increment the version in the desktop package, Tauri, and Cargo, then run **Publish Windows**. The draft uses the higher Windows version and retains the `android.json` from the last published release. Verify that the draft includes the signed installer, `latest.json` with the Windows version, and `android.json` linking to the previous APK. Publish it as a stable release and select it as **Latest release** so existing customers can detect it. The `releaseLabel` field in the desktop package sets the visible name of the patch in GitHub.

For the next common release, align the web, desktop, and mobile packages (Tauri and Cargo) to a version higher than Windows. The workflows will reject a previously published release or a tag pointing to another commit.

Windows and Android check `releases/latest/download`. Keep `latest.json` and `android.json` in the release marked as **Latest release** so both can detect updates. Pre-releases are excluded from this link.

To prepare a Windows experimental version, keep the base version on web and mobile, and add a SemVer suffix like `-beta.1` to that same version in the desktop package, Tauri, and Cargo. Run **Publish Windows**, verify that the beta is marked as pre-release, and publish the signed installer using its `latest.json`. Use the same signing key as for stable versions. Installations with **Settings → Advanced → Try experimental updates** enabled check the public pre-releases in the repository and select the highest Windows version that exceeds the currently installed one.

## What to rebuild when the app changes

- **Web code, styles, or shared dependencies:** Run the checks and rebuild the target you want to use. For PWA, run `corepack pnpm build` and redeploy the content from `apps/web/dist`. For Android, run `android:sync` and then **Run** or generate a new APK. For Windows, run `desktop:build` again.
- **Changes in Rust or Tauri configuration:** Re-run `desktop:dev` for development or `desktop:build` to generate an updated installer.
- **Changes in plugins, permissions, or native Android configuration:** Run `android:sync` and rebuild from Android Studio. A web-only change also requires `android:sync`, because it copies the new web build into the Android project.
- **Local database changes:** Dexie updates the IndexedDB upon app opening based on schema versions. No need to regenerate Rust or Android code for this reason, though each platform stores its data separately.
- **Supabase SQL changes:** Apply the new migration in the Supabase project. These changes are not bundled into the installer.

It's not necessary to regenerate the Android project or reinstall Rust for every change. However, a new build/installer/APK must be generated so that a distributed version includes the changes. Generated projects and `target` directories are local artifacts and are ignored by Git.

## Phase 1 · Local MVP

### Verify v0.19.0

1. In _All_, add two tasks consecutively with Enter and another with _Add_. The capture remains empty and focused, without opening the editor. From a button in the list, press N and immediately type: it must preserve the first letter. S should toggle the sidebar; also check the mobile menu. Both shortcuts can be reassigned from Settings and are ignored while typing in a field.
2. Edit the title and description in a task block, then press Cancel, close with the X, or press Escape. Upon reopening, only the saved content should appear. Repeat with Save and reload to verify persistence. Enable "Save task notes on the fly" and confirm that only the description is saved while typing, as indicated in the setting. With two clients, edit notes concurrently and verify that Save preserves both changes and Cancel preserves only the remote changes.
3. Press M with the cursor over a task in the list to mark it, then repeat to unmark it. You can also do this from the task menu. The italic label "Marked" should appear next to the status selector. Reassign the shortcut in Settings and verify the new key. Mark tasks from different projects. Filter to hide one and open Commands → Delete marked tasks: the confirmation should count hidden tasks as well. Cancel and verify that nothing is lost. Confirm in a test workspace, switch to another workspace, and verify that the selection resets.
4. Sort by date, name, and status in both directions. Tasks without a date go to the end; names use Spanish sorting and numeric order. Reload to verify the preference. Test the controls at 390 px width.
5. Duplicate a task with block notes, properties, and recurrence. Edit the copy and verify that the original does not change. Duplicate a routine with checks and verify that the copy starts without checks or history. Duplicate a shifted event: check its data and save a new occurrence or add an independent recurrence.
6. Create a test project with tasks, routines, and a series of events with multiple segments. Use Delete Project from the sidebar and from Home. Cancel preserves everything; confirm deletes the project and its content without affecting other projects. Synchronize with another client to verify deletions and local reminder removal.
7. Enable "Show floating button" to go back to top, scroll down to a long page, and press the bottom-right circle. Open Release Notes and scroll the history to the right to older versions: the left index should keep the active version or its group header visible without expanding closed groups. Manually opened groups should remain open while continuing to read.
8. Check in Settings the descriptions for tasks, routines, and events: E edits, R renames, C prompts deletion confirmation, D duplicates, and N creates in the active section. Test D/C on tasks in list/board/calendar, routines in their panel, and events in agenda/calendar, under cursor and with keyboard focus. For repeatable events, E/R/C must prompt for scope. Preview views do not show Duplicate; element menus do. Canceling an editable event copy should not create a new event. Shortcuts do not execute while typing or in modal windows.
9. Simulate old preferences with `delete: "d"` and without `duplicate`: delete should transition to C and duplicate to D. Custom keys and disabled actions are preserved; if a new key is already assigned to another action, the new action is not assigned. A configuration already containing `duplicate` is not migrated again.

Repository tests use `fake-indexeddb` as a development-only dependency; they verify cascades, rebuilds across clients, independent notes, and transaction rollback in case notes fail to save. It is not included in web, Windows, or Android builds.

### Verify Task Preview and Done Task Deletion (0.23.2)

1. Open a task with a long title. Complete it and reopen it with the circle next to the title. Verify the green checkmark and strikethrough appears only in the "Done" state.
2. In a test workspace, leave one pending task and two done tasks in different projects. Hide one task using a filter. Use **Commands → Delete Done Tasks** and verify the count. Cancel and repeat. Reopen one of the done tasks from another window before confirming. Ensure it remains visible alongside the pending task.

### Verify Christmas Theme Decorations (0.23.2)

1. Set the local date from December 15 to January 13. Check the garlands, Today's Snowflake, and background in both themes. Test the mobile sidebar and a long title. On Windows, drag the window from the background.
2. Toggle **Settings → General → Christmas Theme → Reduce Motion** and reload. Verify that lights and background remain static. Repeat with the checkbox unchecked and system motion reduction enabled. Uncheck **Christmas Theme**, reload, and confirm all decorations disappear.
3. Re-enable the option. Simulate the transition from January 13 to January 14 and verify that decorations disappear without changing the preference.
4. In a new test profile, open Organify on December 24 and close the holiday greeting. Reload and reopen on January 6. The greeting should not reappear until the next season. Also verify a first entry with the theme disabled and another in a floating window.
5. With holiday decorations enabled during the season, verify that the carousel starts with the release and advances to the holiday greeting after eight seconds. Repeat after viewing the greeting in an earlier version. With decorations disabled, verify that only the release appears. Test arrows, dots, pause, reduced motion and dismissal. Neither slide should repeat after reloading. Hiding automatic release notes should leave greetings enabled.

### Verify Android and PWA Notes (0.23.2)

1. Use a production build. In a new test profile, verify that only releases with a featured banner open notes on first launch. The version button should always open the history.
2. Update from 0.23.1 while preserving data. In the PWA, apply the update to load the new build. On Android, open the updated APK. Notes should appear once. Close and reopen to confirm they do not repeat.
3. In a subsequent update, toggle **Hide automatic release notes**. Verify that the next update respects this setting and that access to the history remains intact. Reactivate **Settings → General → Show automatic release notes**. Notes should reappear in the next version without duplicating those from the current one.

### Verify Home, Today, and Shortcuts (0.23.1)

1. From Home, select **All Workspaces**. Open Today and return using the logo. Verify that the selection is preserved. Create a project in the test workspace from Home and confirm its origin when opening its card.
2. Change the title of a single occurrence of today. Verify the title appears correctly in Home and Today, the original title in the next date, and that canceled repetitions are excluded. Complete the last step of a routine in Today and verify it is removed from the list. Review recurring tasks for today.
3. In the shared calendar, verify at 390 px that the full time is displayed with long titles. Disable **Settings → General → Hide workspace names in the calendar**. Confirm workspace names appear in tasks and events.
4. Enable **Open editor when creating**. Create a task with Enter, save, and press the new task shortcut. Verify the empty capture is focused. Repeat with Cancel and Escape. When the option is disabled, confirm you can continue typing after creation.
5. Reassign Edit and disable a shortcut. Verify both preferences in the list and in the preview. Also test renaming, tagging, marking, duplicating, and deleting. When typing in the editor or another dialog, task shortcuts should not trigger.
6. In **All Workspaces → Reorder projects**, move a workspace and expand another to reorder its projects. Hide a project and a workspace using the eye icon. Save and verify they remain in Home and that "Show more" respects the selection. Collapse a group in the sidebar and re-enter after reloading. Restore the hidden items from the same menu.
7. Open a task from **Tasks for Today** and another from **In Progress** from Home. Edit the title using the configured shortcut and verify that only the task in the selected workspace is updated.
8. With four tasks for today in Personal and one in a shared workspace, verify that Home shows all five in **All Workspaces**. Complete one and verify the total count and the remaining four pending tasks. From the panel calendar, open a recurrence and edit only that date. Confirm the rest of the series retains its title.
9. In **Home → Your Personal Panel → Customize**, enable **Pending Routines**, save, and reload. With **All Workspaces**, mark and unmark a step of a shared routine, verify progress in Today, and complete the cycle from Home. The routine should exit the panel until its next cycle. Repeat with a weekly routine and verify you can disable the module.
10. In **Customize**, drag **Calendar** to the top and move another module using the arrows. Hide an intermediate module, save, and reload. Verify the order and restore it to the same position. Also test that Cancel and Escape discard changes.

### Verify Shared View and Moves (0.23.0)

1. Create tasks with notes and labels in Personal and a test workspace. Select **All Workspaces**. Check the names in List and Board views. In Calendar, verify them with push notifications disabled. Complete and reopen a task from preview. Reschedule another by dragging and check the changes in its workspace.
2. Test **Move to Another Workspace** in both directions, with and without a destination project. Verify notes, labels, and times after syncing another device. Run `corepack pnpm exec vitest run packages/storage/test/repositories.test.ts apps/web/src/task-move.test.ts` to check quota failures, restarts, response loss, and concurrent edits. On a disposable migrated database, execute [task_move.sql](../supabase/tests/task_move.sql) to verify full transaction rollback. Also test editing a task description without connection on another device and tap **Restore in source** when it syncs.
3. In **Settings → General**, hide labels and disable confirmations. Verify that label filtering and editing remain available. Refresh and check both preferences at 390 px.
4. In **Import and Export**, toggle between the two actions and change the source. In **Cloud and sync**, verify the available sections based on account and installed migrations.

### Verify Local Capture and Editing

1. Capture "Night Task" with initial values and verify the title appears literally as **Undated**. Enable **Settings → General → Detect Dates in Quick Capture**. Create a project and capture "Meeting with Ana tomorrow at 10:00". Verify the title becomes "Meeting with Ana" and the date appears in **Upcoming**. Create "Buy bread" and verify it shows as **Undated**.
2. Open the task, edit the title or notes, and save. You can change the project from the task details.
3. Change the status in the list or mark the task as completed with the circle.
4. Open the palette with **Ctrl+K** and type "Go to All". Refresh and verify that projects, notes, and statuses are preserved.
5. Delete a task, confirm, and refresh. It should disappear from the list.
6. Switch to **Board** and drag a card to another column. Open **Calendar** to view date-based tasks and drag them to reschedule.

Data is stored in the browser's IndexedDB. Dexie is encapsulated in `@organify/storage`. Repositories use UUIDv7, `fractional-indexing` keys, and logical deletion.

## Phase 3 · Encrypted Synchronization

In a Supabase test project, apply the migrations from **SQL Editor** in `supabase/migrations`, first `202611150001_sync.sql` and then `202611160001_sync_protocol.sql`. If the project already had synchronization, apply only the pending migrations. In **Authentication → Users**, create a user with email and password and configure the connection from **Account** or via the variables described above.

In **Synchronization**, connect the first device with an encryption phrase different from the login password and at least 12 characters long. Check **Set up first device** and save the recovery key. In a second browser profile, sign in with the same account and unlock using the phrase or the recovery key.

To verify automatic unlocking, check **Stay signed in** when logging in and **Remember unlock on this device** when entering the encryption phrase. Refresh and confirm that the Account indicator returns to green. Click **Forget unlock** and refresh again. The session remains open and the app will prompt for the phrase or recovery key.

To test convergence, disconnect both profiles, modify the title in one and the notes in the other, reconnect them, and verify both changes from a third profile. Tasks remain available locally without internet connection.

To test multiple accounts, start with existing data and pending changes from the first account. In **Account → Add another account**, sign in with the second account and unlock the encryption. Verify that your Personal space and shared spaces open. Create a task, refresh, and return to the first account from **Account → Switch account**. Confirm that your tasks are preserved and pending changes are synced. An incorrect phrase leaves the previous data accessible.

Save the session and unlock state for both accounts and switch between them. **Stay signed in** and **Remember unlock on this device** are initially enabled. The account selector restores the session and opens the account in a single step. Verify the A → B → A transition, refresh in B, and return to A without entering credentials. If you uncheck "Stay signed in," you can return to that account during the current session, but you'll need to re-authenticate after refreshing. If a session expires or is revoked, re-sign in using the email displayed in the form. Click **Forget unlock** to require only the phrase, or **Sign out and forget unlock** to remove both session and unlock from that account. Confirm that other accounts remain accessible. Windows independent windows retain the account with which they were opened. Notifications processed by the main window belong to the currently open account. Android can deliver background notifications already scheduled for another account.

Synchronization encrypts content that leaves the device. IndexedDB retains tasks locally in readable form. Collaborative editing with Yjs corresponds to Phase 5.

## Phase 4 · PWA and reminders

### Install the PWA

Run `corepack pnpm build` and `corepack pnpm preview`. Open the URL indicated by Vite. In Chrome, use the install icon next to the address bar, search for **Install Organify** in the menu, or click **Install Organify** in **Settings → General**. On iPhone and iPad, open the website in Safari, tap **Share → Add to Home Screen**, and launch the app from the icon. For offline functionality, open the app online at least once to activate the service worker. A public deployment requires HTTPS.

When deploying a new version, the PWA shows **A new version of Organify is available**. Clicking **Update** activates the new service worker and reloads the app. The check repeats at most every 15 minutes when the app is brought to the foreground.

### Test Reminders

Open a task editor, select a future time in **Reminder on this device**, and click **Save**. Grant permission if requested. The reminder displays a generic message on the locked screen. To cancel the reminder, tap **Remove reminder** and then **Save**. In Chrome and Windows, the app remains open unless push notifications are enabled. On Android, reminders may arrive in the background and battery-saving settings may delay them. Reminders are specific to each task and device. When the reminder is tapped, the task opens.

In **Events**, create a recurring appointment with a near-future start date and select a **Reminder**. If prompted, enable **Allow reminders on this device**. Move one occurrence from the calendar, cancel another, and cancel the series from a third. Verify that a new reminder is scheduled for the first occurrence and that the others are removed. To test a reminder exception, edit **Only this event** and select **No reminder**. A full-day event uses 09:00 of the first day in the local timezone as its reference.

In the PWA with push notifications enabled, repeat the test after the reminders have synchronized, with the app closed. The reminder message is generic. When tapped, the PWA opens the occurrence if it is still available. The 30-day scheduling window refreshes when the app is active. If you move or cancel an event from another device, the change is applied when that device synchronizes with the one that had the scheduled reminder.

### Push Notifications with App Closed (PWA on Android and iOS)

Push notifications allow the PWA to receive reminders even when closed on Android (Chrome, Edge, Firefox), on desktop, and on iPhone or iPad with iOS/iPadOS 16.4 or later. On iOS, they only work when the app is added to the home screen. Windows apps (Tauri) and Android apps (Capacitor) continue to use their native notifications.

The server stores each device's push subscription and the time of each reminder with a random identifier. It does not receive the task title or identifier. The notification displays a generic message. These are device-specific and require the user to be signed in to **Account**, without needing to unlock encryption. To keep the server's list up to date, ensure **Keep session signed in** is selected.

#### Deploy to Supabase

This is performed once per Supabase project, which must already have the Phase 3 migrations applied. Commands are run from the root of the repository and work in macOS (zsh) and PowerShell terminals, except where noted. The [Supabase CLI](https://supabase.com/docs/guides/local-development/cli/getting-started) is used with `npx supabase` without requiring installation. Alternatively, you can install it via `brew install supabase/tap/supabase` on macOS or `scoop install supabase` on Windows, and then use `supabase` instead of `npx supabase`. CI does not require any of this: it simply checks, tests, and builds the code, as before.

1. Sign in and link the project. The `ref` is the subdomain of `https://<ref>.supabase.co`:

   ```sh
   npx supabase login
   npx supabase link --project-ref <ref>
   ```

2. Apply `supabase/migrations/202611240001_push_reminders.sql` via the **SQL Editor**. Do not use `supabase db push`: earlier migrations were applied manually, and the CLI would attempt to reapply them. Verify in the **Table Editor** that the tables `push_subscriptions` and `push_reminders` exist.

3. Generate VAPID keys and the cron secret:

   ```sh
   node supabase/generate-push-keys.mjs > supabase/functions/.env
   ```

   On Windows PowerShell 5.1, `>` saves the file in UTF-16 and the CLI fails to read it properly. Instead, use:

   ```powershell
   node supabase/generate-push-keys.mjs | Set-Content -Encoding ascii supabase/functions/.env
   ```

   Open `supabase/functions/.env` and complete the final line with a contact, for example `ORGANIFY_VAPID_SUBJECT=mailto:avisos@ejemplo.com`. Apple rejects notifications without this. The file is included in `.gitignore`. Back up a copy: if you change the keys, each device will re-subscribe upon opening the app.

4. Upload the secrets and deploy the function without JWT verification. The `GET` endpoint returns only the public key, while the `POST` endpoint verifies the cron secret on its own. If the CLI prompts for Docker to package the function, add `--use-api`:

   ```sh
   npx supabase secrets set --env-file supabase/functions/.env
   npx supabase functions deploy organify-push --no-verify-jwt
   ```

   Verify the function. In PowerShell, use `curl.exe` instead of `curl`:

```sh
curl https://<ref>.supabase.co/functions/v1/organify-push
# {"publicKey":"B..."}
curl -i -X POST https://<ref>.supabase.co/functions/v1/organify-push
# HTTP/2 401: missing cron secret
```

5. Copy `supabase/push-schedule.sql`, replace the function URL and the `ORGANIFY_PUSH_CRON_SECRET` value, and run it in the **SQL Editor**. Do not commit the copy with real values to Git. If the extensions cannot be created, enable `pg_cron` and `pg_net` in **Database → Extensions** and rerun the script. After two minutes, verify that the cron is working:

```sql
select status, return_message, start_time
from cron.job_run_details order by start_time desc limit 5;

select status_code, content
from net._http_response order by created desc limit 5;
```

It should show `succeeded` and responses with `200` and `{"processed":0}`. A `401` indicates that the cron secret does not match the one in the function. To re-run the script, delete the previously created entries, because Vault does not allow duplicate names:

```sql
select cron.unschedule('organify-push-reminders');
select cron.unschedule('cleanup-cron-job-run-details');
delete from vault.secrets where name in ('organify_push_url', 'organify_push_cron_secret');
```

The `supabase/push-schedule.sql` script also schedules `cleanup-cron-job-run-details` to delete old records from `cron.job_run_details` daily (which grows to approximately 1,440 rows per day). Refer to [SUPABASE.md](SUPABASE.md) for initial setup and existing installation cleanup instructions.

6. Deploy `apps/web/dist` over HTTPS, or the ZIP from the [PWA release](../.github/workflows/release-pwa.yml) workflow. No new variables are required.

#### Test push notifications

Enable notifications on each device:

- **Android and desktop:** Log in to **Account** with **Stay signed in**, go to **Settings → General → Receive reminders even when the app is closed**, and grant permission.
- **iPhone and iPad (iOS 16.4 or later):** Open the website in Safari and tap **Share → Add to Home Screen**. Open the app from the home screen, log in, and toggle the switch on. When opening from Safari without installing, the switch remains off.

Schedule a reminder within two to three minutes and completely close the app. The notification should arrive in the next minute after the selected time. When tapped, the task opens. If the app is still open, the local notification removes the reminder from the server. If both occur in the same minute, they share the same tag and the second one replaces the first without sounding again. Disable the switch or log out to unsubscribe from the server.

If the notification does not arrive:

- In **Edge Functions → organify-push → Logs**, check if the push service rejected the delivery and with what error code.
- Using the **SQL Editor**, verify that the reminder exists in the `push_reminders` table.
- On Android, check the browser notification permission and battery saving settings.

In desktop Chrome, you can test the serverless service worker via **DevTools → Application → Service Workers → Push**: a generic warning should appear.

#### Disable Push Notifications

To stop sending push notifications, run `select cron.unschedule('organify-push-reminders');`. The app continues to function and reminders become local only. To fully remove everything, also delete the function from the panel and remove the `push_reminders` and `push_subscriptions` tables.

### Test standalone windows on Windows

Open two tasks using **Open in Window** from the list or from the task detail. Edit one task in its window and verify the change appears in the main list. Also test the button from **Board** and **Calendar** when a project is selected. The independent Calendar opens on the date and view you were previously viewing.

Click **Minimize to System Tray** and verify that the main window disappears from the taskbar. Look for the Organify icon in the Windows notification area, also accessible via **Show Hidden Icons**. Confirm you can restore the window by clicking the icon or by selecting **Open Organify** from the context menu.

On a Windows installation, set up a reminder and enable **Hide in tray when closing and continue receiving reminders** in **Settings**. Close the main window with the X button and verify that the notification appears while the window is hidden. Test that selecting **Exit Organify** from the tray menu closes the app, including all independent windows. Disable the tray setting and verify that the X button again closes the app completely.

Enable **Start maximized** and reopen Organify. Enable **Open tasks in independent windows** and try opening a task from the list, the board, and the calendar. Use the edit shortcut and create a task from quick capture to verify that the editor opens in its own window.

In **Settings → General**, select a different **View on entering a workspace** and enter a workspace from a Start card. Confirm that **Hide task status icons** hides the status markers in the list and board, and that changing the **Font Size** applies instantly in both Windows and web, and persists after reopening the app.

## Test Routines

- Create a weekly routine with two steps and mark them from **Today** and from the detail view in **Routines**. Verify that the streak increases once and returns to its previous value when a step is unchecked.
- Change the steps or frequency and verify that the current checklist remains intact until the cycle is closed. Pauses and resume actions also apply to the next cycle.
- With the same account on two devices, sync the routine, disconnect both, and mark a different step on each device. Upon reconnection, both steps should appear and only one completion of the cycle should be shown.
- Sync a test account with routines to a client version 0.9.0 and create a task in that client. Verify that the task appears in version 0.10.0. Update the client version 0.9.0 and confirm that routines and their marks appear.

## Shared Workspaces

Apply `supabase/migrations/202611250001_shared_workspaces.sql` from the **SQL Editor** after the previous migrations. Use a Supabase test project and two accounts with confirmed email addresses to test collaboration.

1. From **Account**, connect both accounts to the same project and disable encryption on two separate browser profiles.
2. In the first profile, go to **Shared Workspaces → Create Workspace**. Create a project and a task with a description within the new workspace. Then go back to **Shared Workspaces → Manage Access** and generate an invitation for the second account's email.
3. Share the code through a private channel and paste it into **Shared Workspaces → Accept Invitation** from the second account. Verify that the project, task, and description appear. The code is tied to the email, lasts 48 hours, and is consumed upon acceptance. Generating a new code for the same email invalidates the previous one.
4. With both profiles open in the shared workspace, log out of both, change the title in one and the status in the other. Upon reconnection, verify that both changes are reflected and that **Personal** retains its own projects and tasks. Also test synchronization of **Personal** between clients 0.15.x and 0.16.0.
5. Remove the second account's access from **Manage Access**. Verify that the workspace no longer appears in that account when it reconnects to the server. If you re-invite the account, confirm that pending changes from the previous access are not resent.

Shared workspaces include projects, tasks, block descriptions, routines, and events. Reminders and independent windows are used from **Personal**. To retrieve shared workspaces after a page reload, log in and unlock encryption with connection. Once the workspace is opened, you can continue editing it offline.

From a shared project, open **Routines** and create a two-step routine. In **Events**, create a repeatable series. Verify that both appear in the general sections of the workspace. With both profiles disconnected, mark a different step in each and modify an occurrence in one of them. Upon reconnection, verify that both profiles see the complete checklist and the event exception. In **Edit → All Events**, change the project of the series and verify that the segments and their exceptions are preserved. When selecting **No Project**, the series remains available in the general section of the workspace.

Supabase stores the invitation email, workspace membership, and encrypted records. The name, content, and workspace key are encrypted on the client side. The code segment that unlocks the key is shared directly with the invited person. When a member is removed, Supabase cuts their access to the history and new entries. The member's device may retain previously downloaded data, and this version maintains the same workspace key.

## Phase 5 · Block Description

After updating `dev`, run `corepack pnpm install` and save the updated `pnpm-lock.yaml` alongside the code. To test, start with `corepack pnpm dev`.

- Open a task, click **Edit Task**, and enter text in the **Description** field. Test headings, lists, quotes, and code blocks. Wait until **Saved on this device** appears before closing. The previous version's text can be viewed in **Previous Text Note** and copied into the editor.

To test concurrent editing, update both clients to Phase 5 and connect them to the same account. Create a note with two paragraphs and wait until it appears on both devices. With both clients offline, edit a different paragraph in each one, then reconnect them. Verify that both changes appear on both clients. Yjs merges the changes, and the content travels via the existing encrypted synchronization. Use the same Supabase configuration as in Phase 3.

## Home and Project Creation (0.17.0)

- From the `+` button next to **Projects** in the sidebar or **Add Project** in Home, create a project with a title and color. Confirm that an empty title is not allowed, that Cancel and Escape close without creating, and that the color is preserved upon reload and sync. Repeat from the mobile menu and in a shared workspace.
- Collapse the sidebar on desktop and click the left edge at different heights to reopen it.
- In Home, open **Preferences** for each section and select one to five rows or **Unlimited**. Verify that workspaces and projects retain independent settings upon reload and window width changes. **View All** allows viewing remaining cards without changing the preference. Close the dropdown by clicking outside or using Escape.
- In **Your Personal Panel**, confirm that **Customize** displays the brush and still allows selecting modules.

- In modal windows, close them by clicking outside, just as with Escape. Verify that clicking inside the modal or dragging from within outward does not close it, and that the close lock is respected while saving or deleting.

## Project Covers and Descriptions (0.18.0)

- Cards have **Options of …** (three dots) to the right of the title. Open **Customize** from there, and in workspaces, try **Mark as Active**: it should toggle the selected workspace while keeping Home active. Clicks on the cover, title, or description still enter the content. Confirm that the menu is fully visible next to the card boundaries and closes with Escape or by clicking outside.
- In **Settings → General → Home Cards**, enable **Auto-scroll long descriptions** and use a multi-line description: wait three seconds, verify the slow scroll to the end, a pause, and then return to the start. Short descriptions remain static. Disable the setting and confirm the standard truncation. On devices with reduced movement, no animation should occur. Also test a card outside the screen and returning to Home.
- Enable **Hide labels on workspace covers**: the "Property" and "Active" labels disappear, but the selected workspace's purple circle remains. In other workspaces, the gray circle appears only when hovering or when keyboard focus is gained. On mobile, use **Options → Mark as Active**. Disable the setting to restore the previous appearance.
- In **Settings → General → Home Cards**, enable **Show tasks and pending items in project cards**. In a project with a description and three tasks (one completed), the description and a final line showing **3 tasks · 2 pending** should appear. Test with long descriptions that scroll, empty descriptions, and projects with no tasks. Disable the setting: cards revert to their previous height and behavior.
- Open **Reorder Projects** next to the create button in the sidebar and change **Projects visible per workspace** to 2. Drag and reorder projects using arrows, save, and verify the same order appears in the sidebar and Home after reloading. **Show More / Show Less** respects this order, and the open project remains visible even if it falls outside the limit. Cancel, Escape, or clicking outside discards the draft. Test another workspace and the mobile menu; 0 reverts to showing all. Priorities saved via the previous interface appear at the top of the list; new projects appear at the end. There should be no selection of priority projects in Settings.
- In **Customize**, test **Show full image**, zoom, and horizontal/vertical positioning with a logo from a URL. The preview and card must match upon saving and after reload. **Reset view** restores centered padding. Cancel discards changes. Repeat in projects and workspaces, and sync with a second device: only the parameters are saved, without additional files.

- On Home, tap **Customize** in Personal and in a shared workspace. Change the description and select one of the five pre-set images. Save and reload: both changes must be preserved. The button should not enter the workspace nor change the active workspace. Also verify a workspace that is not selected.

- Switch to **Image URL**, paste an HTTP/HTTPS URL, and check the preview. An incorrectly formatted address or a different protocol must prevent saving. A valid URL that fails to load displays the default cover. **Reset image** restores the default cover. Emptying the description must leave it empty after saving and reloading.

- Create a project with description and cover; verify the result on Home. Edit it from its card and from **Projects → Options → Customize** in the sidebar. Changing only the color or name must preserve the other fields. Cancel, Escape, or clicking outside closes without saving; during saving, closing is blocked.

- Repeat on mobile, ensuring the image selector, URL, and buttons fit without horizontal scrolling. In the production PWA, allow the service worker installation to complete, disconnect the network, reload, and verify the five pre-set covers are available.

- With two devices, edit the description on one and the cover on the other without connection. Upon reconnecting, both changes must be preserved—both in Personal and in a project and in a shared workspace. Changes made in one workspace must not appear in another. All members can customize shared covers and descriptions.

- Sync with a client 0.17.1, change the project name or color there, and resync with 0.18.0. The description and cover must be preserved. Also update that client after receiving new operations: the cards must retrieve both fields without re-downloading the history. No new Supabase migrations are required.

## Test the board and labels

- Press T on a task under the cursor or focused in Tasks, Board, or Calendar. Search for a tag, use the arrows, and press Enter to toggle it. Also test creating a tag from the dropdown. Done, Escape, or clicking outside saves the selection in a single task update. Verify that typing in a field does not open the menu and that T can be reassigned from Settings.

- On mobile Home, verify that the number of projects appears to the right of the title and that Preferences and Add Project share the next row. Open Preferences in both sections and verify that the row selector fits within the screen.

1. In a test workspace, customize the main board and a project board. Create a column "Under Review" associated with "In Progress." Add a task with a date in that column and verify its status in Tasks and Calendar.

2. Click on a card to open it. Drag it from the title, tags, or free space to reorder it or move it to a different column. When dropping or canceling the drag, the task details should not open. The three-dot menu opens only options. With focus on the card, press Enter to open the task and press Space to initiate dragging with arrow keys. Drag a column and change its position via its options. Verify task limits, date-based ordering, and the state change of a custom column.

3. Create a tag from the editor and assign it to another task from its card. Filter by multiple tags across the three views. Rename a tag and verify both tasks see it. Archive, restore, and delete a custom column by selecting a destination.

4. On mobile, test collapsible sections and switch view to a single column per screen. Swipe laterally, use the selector, and move a task from the card menu. Tap a card to open it and hold it to drag. Verify that swiping without waiting allows scrolling. Refresh and verify device preferences.

5. With two local bases, exchange offline changes and replay operations in a different order. Verify export and import across workspaces. Run `corepack pnpm test packages/storage/test/board.test.ts` for synchronization and operation count scenarios.

## Calendar and Navigation (0.17.1)

- In **Workspace**, open **Tasks / All**: only the list should appear, without a List/Board/Calendar selector. Also verify Today, In Progress, Upcoming, and Undated views.
- Open **Board** and **Calendar** from the sidebar: both include tasks from all projects and unassigned tasks in the active workspace. The Calendar also includes events. Verify that creating, editing, and moving tasks preserves changes across sections.
- Open a project: it should offer Tasks, Routines, Events, Board, and Calendar as independent buttons. Each section displays only its own content. From its Board or Calendar, click another project in the sidebar and verify that the section remains intact. Then click the general workspace section: it should restore the full project list and unassigned items.
- From **Home**, enter a project and open the calendar panel. Verify that navigation leads to the correct view. Test navigation on mobile and in shared workspaces.
- In **Settings → General**, select Board or Calendar as the **View when entering a workspace**. The default task presentation selector should not exist. Tap the body of a workspace card in Home, including the active one: it should apply the configured destination. The checkmark changes the active workspace while keeping Home as the landing point. The main app still launches from Home.
- Update a 0.17.0 profile with entry to Tasks and presentation set to Board or Calendar: the entry should open the corresponding standalone section. Then change the setting to Tasks / Today, refresh, and verify it opens a list.
- **Attempt to preserve navigation path when switching workspaces** is enabled by default. Switch from the breadcrumb while in Board, Calendar, Tasks / Today, Routines, and Events: the section should be preserved, and for tasks, the task list should remain. From a project, opening a corresponding general section in another workspace should occur without preserving the project. Disable the setting and verify the configured destination applies.
- On Windows, open Board and Calendar in separate windows, also from within a project. Verify scope, date, view, and shortcuts for creating and editing tasks.
- Create a task with no duration at 23:55: it should only appear on that day in Month, Week, and Day views. Repeat with a daily task and one with only a due date. A task at 23:55 with a 45-minute duration should continue until 00:40. Moving a task with no duration should not add duration to it.
- In Tasks, Board, and Calendar, verify that "Search by title" appears to the left of "Filter" in the panel header. On desktop, it shares a row with the title; on mobile, controls occupy a full row without overflow. The mobile header no longer shows the central Organify icon.
- Create an event without a custom color and assign it to a project with a color. Verify it inherits that color in the Calendar and changes when the project color is updated. A custom event color takes precedence; removing it restores the project color. If no project or color is assigned, the default color is used.
- Mark a task without a date or duration as "In Progress": it should appear in both the "In Progress" section and the Home module. Repeat with a future date and a full day. Completing or returning it to "Pending" should remove it if it's outside its scheduled interval. Pending tasks with start and duration continue to appear automatically during that interval.
