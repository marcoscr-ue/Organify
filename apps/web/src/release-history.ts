const introduced = (text: string) => ({ text, kind: "new" as const });
const updated = (text: string) => ({ text, kind: "updated" as const });
const improved = (text: string) => ({ text, kind: "improved" as const });

export type Release = {
  version: string;
  date: string;
  label?: string;
  banner?: { title: string; summary: string; tip?: string; artwork?: "world" };
  windowsOnly?: boolean;
  changes: Array<
    ReturnType<typeof introduced | typeof updated | typeof improved> & {
      windowsOnly?: boolean;
    }
  >;
};

const languageBanner = {
  artwork: "world",
  title: "Organify sets off around the world!",
  summary:
    "Choose English (US or UK), Spanish, French, German, Brazilian Portuguese or Simplified Chinese.",
  tip: "Open the globe in the toolbar to download or select a language. Use the trash icon to uninstall a downloaded language.",
} as const;

// GitHub publishes these English strings verbatim. The app translates them
// at render time using the same strings as keys in the language packages.
export const releases: Release[] = [
  {
    version: "0.25.0",
    date: "2026-12-28",
    banner: languageBanner,
    changes: [
      introduced(languageBanner.summary),
      updated(languageBanner.tip),
      updated(
        "Existing installations keep Spanish when you upgrade. New installations use English by default and select Spanish automatically on Spanish-language devices.",
      ),
      improved(
        "Read the entire release history in your selected language, including updates from earlier versions.",
      ),
    ],
  },
  {
    version: "0.24.0",
    date: "2026-12-28",
    changes: [
      introduced(
        "Open Bulk task cleanup (regex) from Commands or the Selected (N) button. Use a regular expression to match task titles, then add matches to your selection, replace it, or deselect matches.",
      ),
      introduced(
        "Apply changes to selected tasks in bulk. Assign or remove a project, shift dates by minutes, hours, days, weeks or months, set or clear dates, change status, add or remove board labels, or delete tasks after confirmation.",
      ),
    ],
  },
  {
    version: "0.23.2",
    date: "2026-12-23",
    changes: [
      introduced(
        "From December 15 to January 13, Organify adds lights to the logo, a snowflake to Today and a snowy scene to the header. You'll see a greeting the first time you open the app each holiday season.",
      ),
      introduced(
        "In Settings → General, turn on Reduce motion under Christmas decorations to keep the lights and scenery still. You can also turn off all decorations.",
      ),
      updated(
        "Click the circle beside the title in the task preview to complete or reopen a task. Completed tasks get a green check and a line through the title.",
      ),
      introduced(
        "Commands → Delete completed tasks removes completed tasks across the active workspace, including those hidden by filters. Review the total before confirming.",
      ),
      introduced(
        "Android and the web show release notes the first time you open Organify after an update. Turn automatic release notes on or off for this device in Settings → General.",
      ),
    ],
  },
  {
    version: "0.23.1",
    date: "2026-12-22",
    changes: [
      introduced(
        "Choose Customize on Home to reorder dashboard modules by dragging or using the arrows. Enable Pending routines to check off daily and weekly steps from the dashboard.",
      ),
      updated(
        "In Reorder projects, choose how many projects to show per workspace and hide individual projects with the eye icon. In All workspaces, you can also reorder, hide and collapse workspaces in the sidebar.",
      ),
      improved(
        "Open and edit tasks and events from your personal dashboard on Home. Tasks for today and In progress show all outstanding tasks. The agenda lists every event in the next 14 days.",
      ),
      introduced(
        "Press G to save tasks, routines and events. While typing, use Ctrl + G or ⌘ + G. Change the shortcut in Settings → Keyboard shortcuts.",
      ),
      updated(
        "Today has its own sidebar shortcut. It brings together today's events, pending routines and tasks, including recurring tasks.",
      ),
      improved(
        "Home remembers when you select All workspaces. The personal dashboard agenda shows the title you gave each occurrence of an event.",
      ),
      improved(
        "The calendar prioritizes start times. All workspaces hides workspace names by default. Show them again in Settings → General.",
      ),
      improved(
        "Use task shortcuts in the preview. If the editor opens when you create a task, Save or Cancel closes it so you can use the next shortcut immediately.",
      ),
    ],
  },
  {
    version: "0.23.0",
    date: "2026-12-16",
    changes: [
      introduced(
        "Choose All workspaces to see tasks and events together in the list, board and calendar. Each task shows its workspace, and you can choose where to create new tasks.",
      ),
      introduced(
        "Complete or reopen tasks in the preview. Move to another workspace preserves visible notes and labels. The cloud confirms creation and deletion together. Moving tasks requires the Supabase migration for workspace moves.",
      ),
      updated(
        "Quick capture keeps the full title by default. Enable date detection in Settings → General to schedule tasks with phrases like “tomorrow at 10:00”.",
      ),
      improved(
        "In Settings → General, hide task labels or turn off confirmation messages in the upper-right corner.",
      ),
      improved(
        "Import and export now separates the two actions and lets you choose the source workspace. Cloud and sync groups the overview, quotas, history and devices.",
      ),
      introduced(
        "Check which version of Organify each device runs. Deleted projects are purged only after all linked devices confirm a compatible version. The default waiting period is seven days.",
      ),
      introduced(
        "In Cloud and sync, analyze encrypted history, free up quota space and schedule weekly compaction for Personal and workspaces you own. Requires the Supabase compaction migration.",
      ),
    ],
  },
  {
    version: "0.22.0",
    date: "2026-12-13",
    changes: [
      introduced(
        "Open Cloud and sync from Settings or just above the version number in the sidebar. Review encrypted history by workspace, pending changes and the last sync in this session.",
      ),
      improved(
        "See your remaining quota in the sidebar. Project administrators can use the arrow to switch between My account and Global cloud. You can also choose the summary in Settings.",
      ),
      introduced(
        "Administrators can review global usage and set quotas for the project, accounts and workspaces. Owners can manage workspaces within their account quota. Apply the Supabase cloud migrations, including the fix for saving settings.",
      ),
      introduced(
        "The cloud storage limit defaults to 500 MB and always applies to uploads. Choose warnings or enforced limits for accounts and workspaces. Changes that exceed an enforced limit stay on the device while downloads continue.",
      ),
      improved(
        "Home now offers a guide to connecting your own Supabase project and sharing workspaces. Dismiss the card to keep working locally.",
      ),
    ],
  },
  {
    version: "0.21.0",
    date: "2026-12-12",
    changes: [
      introduced(
        "Create columns on workspace and project boards. Choose a name, color, icon, position and task limit. Link each column to Pending, In progress or Done to keep task status consistent across views.",
      ),
      introduced(
        "Assign colored labels from a task card or the editor. Filter by multiple labels in Tasks, Board and Calendar.",
      ),
      introduced(
        "Hover over a task in Tasks, Board or Calendar and press T to search for, create and assign labels. Change the shortcut in Settings → Keyboard shortcuts.",
      ),
      improved(
        "On mobile, Home shows the project count beside the heading. Preferences and Add project share the next row.",
      ),
      updated(
        "Add tasks directly to each column. Click a card to open it or drag anywhere on it to move it. Reorder and collapse columns, or archive custom columns without losing their tasks.",
      ),
      updated(
        "In Board → View, choose compact, normal or detailed cards. Detailed cards show a description preview and time spent.",
      ),
      improved(
        "On mobile, choose collapsible columns or swipe between full-screen columns. To move a task, press and hold its card and drag it, or choose Move to from its menu.",
      ),
      updated(
        "Organify files preserve custom columns and labels when exporting and importing tasks.",
      ),
      improved(
        "Organify sends less data when syncing new tasks and remembers your board preferences on each device.",
      ),
    ],
  },
  {
    version: "0.20.0",
    date: "2026-12-07",
    changes: [
      introduced(
        "Export a workspace, project or selection of tasks, routines and events as JSON from Settings → Import and export.",
      ),
      introduced(
        "Preview an Organify file and import copies into a workspace. Project links, block notes, routine checklists and event exceptions are preserved.",
      ),
      updated(
        "Enable Open editor after creation in Settings → General to edit new tasks, routines and events immediately.",
      ),
    ],
  },
  {
    version: "0.19.0",
    date: "2026-12-02",
    changes: [
      introduced(
        "Press S to open or close the sidebar. Change the shortcut in Settings → Keyboard shortcuts.",
      ),
      introduced(
        "Enable the circular Back to top button in Settings → General.",
      ),
      introduced(
        "Delete a project and all its tasks, routines and events from the project menu after confirming.",
      ),
      introduced(
        "Hover over a task and press M or use its menu to select it. A Selected badge appears beside its status. Use Delete selected tasks from the command palette even when filters are active.",
      ),
      introduced(
        "Duplicate tasks with their notes and properties, routines with a fresh checklist, and events from their menus or with D. The delete shortcut moves to C. All shortcuts now support events.",
      ),
      introduced(
        "Sort tasks by date, name or status in ascending or descending order using the controls beside Filter.",
      ),
      improved(
        "Notes are saved when you choose Save. Cancel discards the draft. Enable automatic saving as you type in Settings.",
      ),
      improved(
        "Quick capture keeps focus so you can add another task without opening the editor.",
      ),
      improved(
        "The version index follows your reading position and keeps the relevant group heading visible without expanding collapsed groups.",
      ),
    ],
  },
  {
    version: "0.18.0",
    date: "2026-12-01",
    changes: [
      introduced(
        "Show total and pending task counts on a separate line at the bottom of project cards, even when they have descriptions.",
      ),
      introduced(
        "Reorder projects with the button beside + in the sidebar. Drag or use the arrows, then save the workspace order for both the sidebar and Home.",
      ),
      improved(
        "Card actions now share a menu beside the title. Adjust cover framing and zoom without uploading images.",
      ),
      introduced(
        "Configure description scrolling, hide cover badges and choose how many projects to show first in the sidebar.",
      ),
      introduced(
        "Customize workspace and project covers with an image URL or one of five presets.",
      ),
      introduced(
        "Edit workspace and project descriptions from Customize. Images and descriptions sync across devices and workspace members.",
      ),
    ],
  },
  {
    version: "0.17.1",
    date: "2026-11-30",
    changes: [
      improved(
        "Search by title next to the filters. Removing the center icon from the header frees up space on mobile.",
      ),
      improved(
        "Calendar events without a custom color inherit their project's color.",
      ),
      improved(
        "In progress also includes tasks marked with that status, even without a date or duration.",
      ),
      updated(
        "Board and Calendar now have dedicated sections in each workspace and project. Tasks focuses on the list.",
      ),
      updated(
        "The sidebar labels the combined view Workspace. It includes all projects and items without a project.",
      ),
      improved(
        "Set Board or Calendar as the default workspace view and keep the current section when switching projects or workspaces.",
      ),
    ],
  },
  {
    version: "0.17.0",
    date: "2026-11-27",
    changes: [
      introduced(
        "Explore your workspaces and the active workspace's projects from the new Home screen.",
      ),
      introduced(
        "Customize your dashboard with today's tasks, tasks in progress, an agenda and a calendar.",
      ),
      introduced(
        "Switch workspaces from Home. Choose the default workspace view and task layout in Settings.",
      ),
      improved(
        "Tasks near midnight without a duration now stay on the correct calendar day.",
      ),
      updated("Updated the interface to make the app easier to use."),
      updated(
        "Organify always opens on Home. Click the Organify logo to return there.",
      ),
      improved(
        "Access Preferences and add workspaces and projects from the section headings on Home.",
      ),
    ],
  },
  {
    version: "0.16.1",
    date: "2026-11-25",
    changes: [
      improved(
        "Share routines, their checklists and events within a workspace.",
      ),
      updated(
        "Link routines and events to a project and view them from the project.",
      ),
    ],
  },
  {
    version: "0.16.0",
    date: "2026-11-25",
    changes: [
      introduced(
        "Create shared workspaces and invite another account to collaborate on projects and tasks with encrypted sync.",
      ),
      updated(
        "Your existing projects, tasks, routines and events are now in the Personal workspace.",
      ),
    ],
  },
  {
    version: "0.15.4",
    date: "2026-11-25",
    changes: [
      introduced(
        "Add reminders to one-time and recurring events. Reminders adjust when you move or cancel an occurrence.",
      ),
    ],
  },
  {
    version: "0.15.3",
    date: "2026-11-25",
    changes: [
      improved(
        "Choose All events to edit or delete an entire series, including all its segments.",
      ),
    ],
  },
  {
    version: "0.15.2",
    date: "2026-11-25",
    changes: [
      improved(
        "Edit or delete an occurrence and all future events in a series. Review which segments and exceptions a schedule change will remove.",
      ),
    ],
  },
  {
    version: "0.15.1",
    date: "2026-11-25",
    changes: [
      improved(
        "Edit, move or cancel a single occurrence of a recurring event.",
      ),
    ],
  },
  {
    version: "0.15.0",
    date: "2026-11-25",
    changes: [
      introduced(
        "Organize appointments and commitments in the Events agenda and see them alongside your tasks in the calendar.",
      ),
      introduced(
        "Create one-time and all-day events or schedule daily, weekly and monthly series.",
      ),
    ],
  },
  {
    version: "0.14.0",
    date: "2026-11-24",
    changes: [
      introduced(
        "Install Organify as a progressive web app (PWA) and access it on mobile.",
      ),
      introduced(
        "Choose the initial view and hide icons for completed and overdue tasks.",
      ),
      introduced("Increase the font size in Settings."),
      {
        ...introduced(
          "Start Organify maximized, open tasks directly in separate windows and try experimental updates from Advanced.",
        ),
        windowsOnly: true,
      },
      updated(
        "Starting with this release, mobile APK installation will be phased out. Open Organify in your browser and install the PWA from Settings.",
      ),
    ],
  },
  {
    version: "0.13.0",
    date: "2026-11-22",
    changes: [
      introduced(
        "Add a time estimate and manually log time spent on each task.",
      ),
      introduced(
        "In progress shows pending tasks whose scheduled time is currently underway.",
      ),
    ],
  },
  {
    version: "0.12.0",
    date: "2026-11-22",
    changes: [
      introduced(
        "On the web and Windows, use E, R and D on tasks and routines. Press N to create an item in the active tab. Customize shortcuts in Settings.",
      ),
      introduced(
        "On mobile, enable swipe right to delete tasks from the list.",
      ),
      improved("Settings now groups options in a side menu."),
    ],
  },
  {
    version: "0.11.0",
    date: "2026-11-22",
    changes: [
      improved("The task title search field is wider."),
      improved(
        "On mobile, open Tasks, Routines and Projects from the navigation menu in the header.",
      ),
      {
        ...updated(
          "Minimize Organify to the system tray and reopen it from the tray icon.",
        ),
        windowsOnly: true,
      },
    ],
  },
  {
    version: "0.10.0",
    date: "2026-11-21",
    changes: [
      introduced("Introducing the first version of Routines."),
      updated(
        "Create daily or weekly routines with a checklist, history and streak tracking.",
      ),
      updated("Check off steps in Today and sync progress across devices."),
      improved(
        "The workspace groups task views and provides direct access to Routines.",
      ),
    ],
  },
  {
    version: "0.9.0",
    date: "2026-11-20",
    changes: [
      updated("Choose light or dark mode in Settings or Commands."),
      updated("Delete all tasks from Commands after confirming."),
      improved("Delete confirmations now match the rest of Organify."),
      {
        ...updated(
          "Expand or collapse Board and Calendar in their separate windows.",
        ),
        windowsOnly: true,
      },
    ],
  },
  {
    version: "0.8.0",
    date: "2026-11-20",
    changes: [
      updated("Switch between Day, Week, Month and Agenda in the calendar."),
      improved("Restore the title or clear optional fields in Edit task."),
      {
        ...updated("Open tasks, Board and Calendar in separate windows."),
        windowsOnly: true,
      },
      {
        ...updated(
          "Choose in Settings whether closing the window minimizes Organify to keep receiving reminders or exits the app.",
        ),
        windowsOnly: true,
      },
      {
        ...improved(
          "The top bar now uses familiar Windows-style window controls.",
        ),
        windowsOnly: true,
      },
    ],
  },
  {
    version: "0.7.1",
    date: "2026-11-20",
    label: "0.7.1-Windows",
    windowsOnly: true,
    changes: [improved("Window controls now work in the top bar on Windows.")],
  },
  {
    version: "0.7.0",
    date: "2026-11-20",
    changes: [
      updated("Stay signed in on this device from Account."),
      updated("Remember the encryption unlock in a trusted profile."),
      improved("Check sync status on the Account icon."),
    ],
  },
  {
    version: "0.6.0",
    date: "2026-11-19",
    changes: [
      updated(
        "The new interface includes sidebar navigation, a violet color palette and a card showing today's progress.",
      ),
      improved(
        "The workspace brings together Today, All, Upcoming and Undated. Release history groups versions by month.",
      ),
      updated(
        "Preview tasks and start editing from the details view or the list menu.",
      ),
      updated(
        "On Windows, Organify displays release notes when it starts after an automatic update.",
      ),
      updated("Saving a task schedules its reminder on this device."),
    ],
  },
  {
    version: "0.5.1",
    date: "2026-11-19",
    changes: [
      updated(
        "Set up Supabase from Account if your installation has no preconfigured project.",
      ),
      improved(
        "Sign-in now uses standard Supabase headers. Error messages distinguish network, account and server configuration issues.",
      ),
    ],
  },
  {
    version: "0.5.0",
    date: "2026-11-16",
    changes: [
      updated(
        "Overdue tasks show a red alarm icon and completed tasks show a green check.",
      ),
      updated("Rename a project or change its color from the sidebar menu."),
      updated("Tasks inherit their project's color."),
      improved("Added more space between sidebar sections."),
    ],
  },
  {
    version: "0.4.1",
    date: "2026-11-16",
    changes: [
      updated(
        "Windows builds with the updater check for new versions at startup.",
      ),
      updated("Sync now checks server compatibility."),
    ],
  },
  {
    version: "0.3.0",
    date: "2026-11-16",
    changes: [
      updated("Updated the sidebar logo and app icon."),
      improved("Rich text notes now show formatting controls as icons."),
      updated(
        "Added dividers to the release history and centered the X on close buttons.",
      ),
      improved("Quick capture makes example text easier to recognize."),
    ],
  },
  {
    version: "0.2.0",
    date: "2026-11-15",
    changes: [
      updated("Task details open in a centered window."),
      updated("View the email address used for sync in Account."),
      updated("Release history now shows the date of each version."),
      improved("The sidebar groups the initial views under Tasks."),
    ],
  },
  {
    version: "0.1.0",
    date: "2026-11-15",
    changes: [
      updated(
        "Click the version number in the sidebar to view the update history.",
      ),
      updated("Connect or disconnect sync from the account icon."),
      updated("Open Settings from the header."),
    ],
  },
] as const;

export function releaseNotes(version: string, platform = "all") {
  const release =
    releases.find((entry) => entry.version === version) ??
    (version.includes("-")
      ? releases.find((entry) => entry.version === version.split("-")[0])
      : undefined);
  if (!release)
    throw new Error(
      `Faltan las notas de la versión ${version} en release-history.ts.`,
    );
  const includeWindows = ["all", "windows", "pwa-windows"].includes(platform);
  const changes = release.changes.filter(
    (change) => includeWindows || !(release.windowsOnly || change.windowsOnly),
  );
  if (!changes.length)
    throw new Error(
      `No hay cambios para ${platform} en la versión ${version}.`,
    );
  return changes.map(({ text }) => `- ${text}`).join("\n") + "\n";
}
