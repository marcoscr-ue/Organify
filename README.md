# Organify

Organify is a personal task and project manager. View the same tasks in a list, on a Kanban board or in a calendar. Each task can contain block-based notes.

Organify works offline and stores data on your device. To work across devices, connect a Supabase project. Synced content is end-to-end encrypted.

## Languages in 0.25.0

Open the globe between **Commands** and **Settings** to choose English (US or UK), Spanish, French, German, Brazilian Portuguese or Simplified Chinese. Save your changes first. Downloading a language activates it and reloads the app. Select an installed language to switch back, or use its trash icon to uninstall it. US English is built in. [Language packages](docs/IDIOMAS.md) work offline once installed.

## Working with tasks

Choose **All workspaces** in the top selector to see tasks from your personal and shared workspaces together. The list, board and calendar identify each task’s source. Quick capture lets you choose where to save a task and defaults to Personal. The combined board groups tasks by status. Open an individual workspace to configure its columns.

Open a task to complete or reopen it. Under **Move to another workspace**, choose a workspace and optionally a project. The task keeps its notes, labels, dates, recurrence, status and time tracking. Custom columns and local reminders stay behind. Members of the destination workspace will be able to read the task and its notes.

The cloud commits creation and deletion in a single operation. Offline requests stay on this device and the task remains in its source workspace until Organify can retry. If a quota blocks the move, free up space and select **Retry**. **Stop retrying** cancels a pending request. It cannot undo a confirmed move.

If another device edits the task offline, check the notice in the source workspace. **Restore in source** makes those changes visible there without sharing them with the destination. Moves and exports include only the visible version of the notes. An existing label with the same name at the destination keeps its color.

To enable moves on an existing server, apply the [task move migration](supabase/migrations/202612160001_task_move.sql) after the device versions migration. See the [upgrade sequence](docs/DEVNOTES.md).

### Dates in quick capture

By default, “Task tonight” retains its full title and has no date. Enable **Settings → General → Detect dates in quick capture** to recognize dates, including when you add cards to board columns.

| Input                  | Title           | Schedule          |
| ---------------------- | --------------- | ----------------- |
| Buy bread tomorrow     | Buy bread       | Tomorrow, all day |
| Call tomorrow at 10:00 | Call            | Tomorrow at 10:00 |
| Review invoices        | Review invoices | No date           |

Organify uses the first date expression recognized in the selected language and removes it from the title if other text remains. Even a single word such as “tonight” can set a time. Edit or remove the date in the task. Turning off detection preserves saved dates.

In **Settings → General**, you can also hide labels while keeping filters and disable confirmation pop-ups. Errors and reminders remain visible.

## Download Organify

Open [GitHub Releases](https://github.com/marcoscr-ue/Organify/releases), choose a version and expand **Assets**. Available files vary by release.

| Platform  | File                   | Installation                                                                                                          |
| --------- | ---------------------- | --------------------------------------------------------------------------------------------------------------------- |
| Windows   | `.exe` installer       | Download and run the installer, then follow the prompts.                                                              |
| Android   | `Organify-android.apk` | Download and open the APK on your phone. Android may ask you to allow installation from your browser or file manager. |
| Web (PWA) | `Organify-PWA.zip`     | Extract the ZIP and publish its contents on a static HTTPS host. Compatible browsers can install the app.             |

## Run and modify the code

Install [Git](https://git-scm.com/) and [Node.js 24](https://nodejs.org/), then run these commands in a terminal.

```sh
git clone https://github.com/marcoscr-ue/Organify.git
cd Organify
corepack pnpm install
corepack pnpm dev
```

Open the URL Vite prints, usually `http://localhost:5173`. You can try the app without an account or Supabase configuration. The UI lives in [apps/web/src](apps/web/src) and shared code in [packages](packages). For the development version, switch to the `dev` branch before installing dependencies.

You can also use **Code → Download ZIP** on GitHub. Extract the archive, open a terminal in that folder and run the two `corepack` commands above.

## Documentation

- [Set up Supabase](docs/SUPABASE.md) covers project creation, the unified SQL script and limiting `pg_cron` storage.
- [Development notes](docs/DEVNOTES.md) cover setup, checks, Supabase, builds and publishing.
- [Project design and architecture](docs/PROYECTO.md) describes the project structure and technical decisions.
- [Versioning and compatibility](docs/VERSIONADO.md) covers releases and sync changes.
- [Event design](docs/EVENTS_0-15.md) explains series, exceptions and reminders.
- [Language catalog deployment](docs/CLOUDFLARE.md) covers Cloudflare Pages and GitHub Actions.
- [Windows memory measurements](docs/RENDIMIENTO_WINDOWS.md) documents the performance audit.
