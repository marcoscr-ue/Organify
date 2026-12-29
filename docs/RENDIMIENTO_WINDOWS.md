# Organify Memory Report on Windows

Local audit conducted on December 23, 2026.

**Patch applied to the shared interface of version 0.23.2 in development.** With 1,000 tasks and animated decoration, the median memory usage in Home decreased from 427.5 to 186.0 MiB. A peak of 978.5 MiB was still recorded during intensive navigation. The largest variation occurred in the WebView2 renderer. The native Organify process remained stable around 4–5 MiB.

No progressive accumulation of nodes or event listeners was observed after garbage collection. Private RAM remained above startup levels. The most effective memory reduction in testing was limiting mounted lists and cards. This change remains experimental.

## Home at Rest

Four production instances running in parallel, each with its own profile of 1,000 tasks. No debugger or forced garbage collection. The table shows resident private RAM in MiB. The median and range correspond to 11 readings between seconds 62 and 105 of each run.

| Windows Interface                          | Median | Minimum and Maximum |
| ------------------------------------------ | -----: | ------------------: |
| 0.23.0                                     |  191.0 |         188.8–198.8 |
| 0.23.2 in development, animated decoration |  427.5 |         423.8–433.3 |
| 0.23.2 with **Reduce motion**              |  203.7 |         203.5–212.0 |
| 0.23.2 with patch and animated decoration  |  186.0 |         185.5–189.8 |

In this test, the patch saved **241.5 MiB (56%)** compared to the same version with animation. The difference was observed in a single run per variant. The decoration was not present in the 0.23.0 version installed.

Data volume already impacted the 0.23.0 version. In separate startups, at 14 seconds, Home used **114 MiB with no tasks, 121 MiB with 100 tasks, and 177 MiB with 1,000 tasks**. This is a single reading per size.

## What Changes with the Patch

1. [WorkspaceApp](../apps/web/src/app.tsx) previously used `layout === "list"` in Home, Routines, and Events. The `hidden` attribute concealed the panel, but React still created the list rows. The patch now renders the list only when `section === "tasks"`, including Today. In Home, HTML and SVG elements dropped from 41,476 to 3,810.
2. [Dropdown](../apps/web/src/components/ui/dropdown.tsx) creates task actions when opening its menu. In "All" view, the 1,000 rows were retained, reducing elements from 39,005 to 16,005 and JavaScript memory from 29.8 to 13.4 MiB.

To compare views with less influence from pending memory, navigation was automated and JavaScript garbage collection was requested before each reading. These medians from three separate startups per variant, in MiB, are compared within this second test.

| Windows Interface       |  Home |   All | Back to Home |
| ----------------------- | ----: | ----: | -----------: |
| 0.19.0                  | 173.6 | 226.6 |        201.7 |
| 0.23.0                  | 178.3 | 237.4 |        211.4 |
| 0.23.2 (in development) | 204.1 | 257.8 |        235.4 |
| 0.23.2 (with patch)     | 143.4 | 207.8 |        182.7 |

In Windows, we tested navigation, quick capture, task marking, menu opening and closing, Escape key handling, and focus recovery. After applying the patch, TypeScript, ESLint, web build, and all 232 repository tests—including [two dropdown menu tests](../apps/web/src/components/ui/dropdown.test.tsx)—were successfully run. Storage and synchronization formats were preserved.

## Investigation of the 800 MiB Peaks

During the first audit, 32 cycles of All → Board → Calendar → Home reached 861 MiB in version 0.23.0 and 808 MiB in version 0.23.2 with the patch. These peaks occurred before the holiday decorations were introduced.

### Navigation Without Forcing Garbage Collection

The same path was repeated in the patched 0.23.2 version with 1,000 tasks. After loading each view, a 125 ms pause was introduced. The private RAM of the process tree was measured from Windows every 205–235 ms, depending on execution. The peak is the highest recorded value. The last column corresponds to a garbage collection request initiated from diagnostic tools **after** the 60-second rest period in Home. All values are in MiB.

| Movement | Interface       | Cycles | Peak  | End of Path | 60s Rest | After GC |
| -------- | --------------- | ------ | ----- | ----------- | -------- | -------- |
| Animated | Full            | 160    | 978.5 | 903.7       | 779.9    | 285.9    |
| Animated | Simulated Limit | 160    | 284.7 | 274.3       | 175.7    | 167.9    |
| Reduced  | Full            | 64     | 528.7 | 523.4       | 237.4    | 228.6    |
| Reduced  | Simulated Limit | 64     | 263.0 | 263.0       | 164.4    | 163.2    |

The test limit kept 1,000 tasks loaded and rendered at most 60 list rows, 20 cards per column, and 12 tasks per Home module. The number of rows and cards was verified on each view change. The simulation omits the rest of screen elements and is only used to estimate savings. A usable version would require pagination or virtual scrolling. This limit has not been implemented in the app.

At the 978.5 MiB peak, the WebView2 renderer consumed **875.6 MiB**, the GPU process used 53.6 MiB, and Rust used 4.3 MiB. This occurred at 12.3 seconds. Peaks of 963.2, 913.2, 897.4, and 903.7 MiB were recorded at cycles 16, 64, 96, and 160, respectively. At 5 seconds of rest, the node counter had dropped from 125,792 to 5,545. At the one-minute mark, JavaScript used 11.5 MiB and the renderer still occupied 691.8 MiB. Garbage collection freed 494 MiB of total memory. This difference cannot be fully attributed to JavaScript objects.

The rhythm matters. With 1.5 seconds of wait per view and 12 animated loops, the peak memory usage reached 502.3 MiB. After 30 seconds of rest, it dropped to 389.3 MiB, and after garbage collection, it fell to 180.2 MiB. Each row in the table and this test corresponds to a single run. The moment when WebView2 releases memory and the system's load vary. It's advisable to compare each simulation against a full run of the same number of loops.

### Object Retention Investigation

In another animated session of 160 loops, garbage collection was requested between batches, without taking snapshots of the heap. Private RAM after collection increased from 215.9 MiB at loop 16 to 266.8 MiB at loop 64. It then stabilized at **277.2 MiB, 279.6 MiB, and 273.2 MiB** at loops 96, 128, and 160, respectively. At these three points, 5,545 nodes and 687 event listeners were counted.

To isolate view-related memory, movement was disabled and the app was reset to Home at each loop. [JavaScript and DOM memory snapshots](https://developer.chrome.com/docs/devtools/memory-problems/heap-snapshots#comparison) were compared after requesting two garbage collections at loop 4 and at the final loop. RAM readings were taken before each snapshot. Taking a snapshot alters memory usage, so these peaks were excluded from analysis.

| View Started from Home                | Loops | JS in MiB, loop 4 → final | Nodes in Both | Listeners in Both | Private RAM in MiB, loop 4 → final |
| ------------------------------------- | ----: | ------------------------: | ------------: | ----------------: | ---------------------------------: |
| All                                   |    96 |                 9.2 → 9.5 |         5,544 |               685 |                      168.9 → 265.5 |
| Board                                 |    96 |                 8.6 → 9.2 |         5,544 |               685 |                      166.4 → 261.4 |
| Calendar without dates                |    96 |                 8.9 → 9.7 |         5,544 |               685 |                      155.0 → 214.2 |
| Calendar with 1,000 scheduled tasks   |    48 |                 9.2 → 9.9 |         5,728 |               708 |                      171.9 → 250.4 |
| Open and close editor without editing |    96 |                9.5 → 10.5 |         5,544 |               685 |                      152.6 → 180.3 |

All ten snapshots showed zero nodes marked as disconnected. The size of registered objects grew between 478 KiB and 1,153 KiB per test. Most of this growth corresponded to compiled code. The number of retained functions remained stable or decreased.

**Diagnosis.** The observed pattern aligns with the frequent creation and removal of elements and with WebView2's slow memory return. There is no evidence of sustained JavaScript object or node leaks in these workflows. The full explanation for the remaining renderer memory is still missing. Screenshots do not capture all native allocations. To investigate a possible slow leak, the same workflow would need to be measured over hours with pauses, comparing minimum memory after rest periods and profiling native allocations if those minima continue to rise. Forced garbage collections were part of the investigation and are excluded from the application code.

## Options to further reduce memory consumption

1. **Reduce the number of tasks being rendered.** With reduced movement, the median of three launches per variant—measured with garbage collection before each read—dropped from 199.7 MiB to 131.7 MiB in All tasks and from 194.7 to 134.2 MiB in Board. In Home, it dropped from 134.1 to 124.8 MiB. A first option is to paginate by column and offer a "View All" button in Home. Virtual scrolling maintains continuous navigation and requires checking variable heights, focus, keyboard input, drag-and-drop, and multi-selection. Search and filters must still iterate over the full dataset.
2. **Reduce motion.** In version 0.23.2, this can be enabled under Settings → General. After 48 animated rotations and 15 seconds in Home, enabling the option reduced RAM from 574.6 to 233.1 MiB within the next 15 seconds, and to 234.9 MiB after one minute, without requiring a garbage collection. Independent tests with 32 rotations showed that animating only the header left 466.2 MiB after 30 seconds, while animating only the garland left 224.3 MiB. It's worth testing a static header when visibility is lost. The observed effect during idle periods varies between sessions.
3. **Load modules on demand.** Deferred loading of Board, Calendar, Editor, and Date Analysis modules was tested. The main bundle decreased from 2,570 kB to 1,771 kB minified. The median in Home dropped from 134.1 to 129.3 MiB. The Board increased from 194.7 to 207.3 MiB. This has lower priority for reducing RAM and may delay the first launch.

### Other observed costs

**Windows and taskbar.** In version 0.23.0, opening two tasks in separate windows increased RAM from 180 to 261 MiB. Closing them returned it to 183 MiB. Opening the Board separately added 114 MiB. [Minimizing to the taskbar](../apps/desktop/src-tauri/src/main.rs) kept the 1,000 rows mounted. It's advisable to avoid background visual updates while preserving the [reminders](../apps/web/src/reminders.ts) and synchronization.

**Unlocking.** A local [key creation](../packages/crypto/src/index.ts) with a dummy passphrase increased the rendering process from 48 to 113 MiB. Repeatedly performing it kept it near 113 MiB. This matches the 64 MiB configured for Argon2id. The [remembered unlock](../apps/web/src/sync-connection.ts) follows a different path. Preserve cryptographic parameters.

## Repeat the measurement in the usual installation

With Organify open, run from the root in PowerShell to record for about ten minutes. If there are multiple instances, add `-ProcessId` with the chosen PID.

```powershell
.\apps\desktop\measure-memory.ps1 -Samples 120 -IntervalSeconds 5 |
  Export-Csv -UseCulture -Encoding UTF8 -Path "$env:TEMP\organify-ram.csv"
```

Note the hours of each view change. Return to Home, open and close an independent window, and leave Organify on the taskbar for several minutes. Compare the same view and the same number of windows after the rest period.

[The script](../apps/desktop/measure-memory.ps1) only queries Windows counters. `PrivateRamMiB` sums the private RAM of Organify and its WebView2 processes. It excludes shared pages and other applications. `PrivateCommitMiB` measures committed private memory and may exceed resident RAM. These are distinct readings and do not add up. See the [WebView2 performance guide](https://learn.microsoft.com/en-us/microsoft-edge/webview2/concepts/performance).

## Scope

Windows 11, WebView2 159.0.4402.78, a window of size 1,200 × 800 not focused and outside the work area. The same Rust code was compiled in production mode with the tag interfaces `v0.19.0` and `v0.23.0`, the local version 0.23.2, and the test variants. Isolated profiles were used, and for automated runs, the WebView2 debugging protocol was employed. Runs interrupted by wait times were excluded, and affected tests were repeated.

Synthetic tasks had titles and alternated between pending, in progress, and completed, without notes, projects, or labels. The only test with dates distributed deadlines across days 1 to 28 of the visible month. Real accounts, network, shared spaces, compaction, Android, or PWA were not measured.
