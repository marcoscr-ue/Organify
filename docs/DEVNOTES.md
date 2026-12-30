# Development Notes for Organify

## Setting Up the Development Environment

This guide uses Windows and PowerShell. Use `dev` for development and `main` for stable releases.

See [Languages and release banners](LANGUAGES.md) for catalog setup, translation checks and the first-launch announcement.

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

The workflow links below identify the corresponding entries in GitHub Actions.

- [Publish Multiplatform](../.github/workflows/release-multiplatform.yml)
- [Publish Windows & PWA](../.github/workflows/release-windows-pwa.yml)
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

## PWA Push Notifications (Supabase)

Push notifications allow the PWA to receive reminders even when closed on Android (Chrome, Edge, Firefox), on desktop, and on iPhone or iPad with iOS/iPadOS 16.4 or later. On iOS, they only work when the app is added to the home screen. Windows apps (Tauri) and Android apps (Capacitor) continue to use their native notifications.

The server stores each device's push subscription and the time of each reminder with a random identifier. It does not receive the task title or identifier. The notification displays a generic message. These are device-specific and require the user to be signed in to **Account**, without needing to unlock encryption. To keep the server's list up to date, ensure **Keep session signed in** is selected.

### Deploy to Supabase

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

### Disable Push Notifications

To stop sending push notifications, run `select cron.unschedule('organify-push-reminders');`. The app continues to function and reminders become local only. To fully remove everything, also delete the function from the panel and remove the `push_reminders` and `push_subscriptions` tables.
