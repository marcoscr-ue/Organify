# Event Design — version 0.15

## Objective

Add an **Events** section to Organify to manage fixed appointments and commitments such as classes, meetings, and meetups. Events appear on the calendar alongside tasks, but they have distinct meanings and lifecycle behaviors.

- A **task** is a flexible activity that can be completed, rescheduled, and—if it has an estimated duration—can be displayed as "In Progress."
- An **event** is a commitment scheduled at specific dates and times. It does not have a task status, estimated duration, or appear in "In Progress."
- An event can be one-time or part of a repeatable series.
- Future occurrences are calculated based on the repeat rule; they are not stored as independent events unless an exception exists.

The desired experience is fundamentally similar to Google Calendar: when editing or deleting a repeat, users can act on a single occurrence, on that occurrence and the following ones, or on the entire series.

## Design Decisions

1. **Events and tasks are distinct entities.** The task model is not reused, and an event is not simulated as an incomplete task.
2. **Series have segments.** A logical series can be split into multiple segments when changing "this event and the following ones."
3. **Segments share a stable group.** Even if a series is split, all its segments retain a common identifier representing the same sequence of commitments.
4. **Exceptions are stored per original occurrence.** A moved occurrence preserves its original identity so it remains linked to the date of the original series.
5. **Normal occurrences are generated on demand.** All dates in a series are not pre-materialized. The system expands only the visible or necessary range during a query.
6. **Repetition stores a time zone.** A class scheduled for 18:00 must remain at 18:00 when daylight saving time changes.
7. **Initial rules are intentionally limited:** no repetition, daily, weekly, or monthly, with an optional end date. These rules can be expanded later without altering the meaning of initial rules.
8. **The calendar combines events and tasks**, but allows visual distinction between them and preserves the actions and fields specific to each type.

## Conceptual Model

The concrete implementation may adapt names to existing package conventions, but must preserve these concepts:

### Single Event

Contains at minimum:

- Identifier.
- Title.
- Start and end times for time-based events, or start and end dates for full-day events.
- Applicable time zone.
- Optional notes.
- Optional color.
- Optional reminder set from the notification phase.
- Common fields already used in Organify, if needed for repositories and synchronization.

### Series and Occurrences

A recurring event is defined by a segment with:

- Segment identifier.
- Stable logical group identifier of the series.
- Event data (title, time, duration, notes, etc.).
- Recurrence rule: daily, weekly, or monthly, interval, and optional end date.
- IANA time zone for events with a time, for example `Europe/Madrid`.
- Start date and, if applicable, local start time.
- Exclusive segment limit when the segment is split or truncated, independent of the inclusive end date of the recurrence rule.

A group can contain multiple segments ordered chronologically. Previous segments retain their original recurrence rule; a new segment begins at the date from which the change takes effect.

### Occurrence Exception

An exception is identified by the segment and the **planned local start date** of the occurrence. For full-day events, the key uses the civil date. It can represent:

- Cancellation of that occurrence.
- Change in time or duration.
- Change in title or other editable fields of that occurrence.

A point edit saves only the modified fields. All other fields are inherited from the segment, even after a change in the series. A moved occurrence retains its original key and is displayed only at its new destination. When a split preserves the exception, it remains attached to the succeeding segment with the same planned start date. A cancellation hides the original occurrence.

### Recurrence and Series End

- The end date is **inclusive**. It is compared with the planned start date of each occurrence within the series' time zone. An event may end after that date if it started within it.
- Monthly recurrence preserves the day of the month. If that day does not exist in a given month, the month is skipped and the day is carried forward to the next month. A monthly series on the 31st moves from January to March. For days 29, 30, and 31, the form displays "Months without that day will be skipped."
- Events with a time retain the originally planned local time and the series' IANA time zone. When queried, each start time is resolved to a specific instant for display in the calendar. If the local time does not exist, the occurrence is shifted by the time zone change. If the time repeats, only the first instance is used. In Madrid, weekly occurrences at 02:30 are shown at 03:30 on Sunday during the spring forward and only once during the autumn time change to 02:30. The keys for both occurrences use the originally planned 02:30.
- Occurrences retain the effective duration derived from the original start and end times. If the original start falls during a time zone change, the difference between the introduced hours is preserved and the entire event is shifted accordingly.
- Full-day events use civil dates and an exclusive end date to represent one or more days. These dates are preserved when queried from a different time zone.

## Editing and Deletion Behavior

When editing or deleting a recurring event instance, the interface provides:

### This Event

- **Edit**: Saves an exception for that specific occurrence.
- **Delete**: Marks that occurrence as canceled.
- All other occurrences remain unchanged.

### This Event and Subsequent Occurrences

- Uses the original start date as the cutoff point, even if a moved occurrence is opened. For example, if an appointment moves from Tuesday to Friday, the cutoff remains Tuesday.
- When editing, closes the selected time segment just before the cutoff and creates a successor segment. Preserves previous exceptions according to their original start dates.
- If only fields such as title or color are changed, retains the rules and schedules of subsequent segments and applies the edited fields to them. Future exceptions retain their own changes and cancellations.
- If the rule or schedule is changed, the new segment replaces the schedule from the cutoff point. Before confirming, indicates which subsequent segments will be replaced and how many exceptions will be removed from the cutoff, including the selected one if it had an exception.
- When deleting, retains the schedule and exceptions with original start dates prior to the cutoff. All segments and exceptions from the cutoff point are removed.

### All Events

- Acts on the entire logical group, including its segments.
- When editing, applies only the changed fields. For example, renaming a series with one segment at 18:00 and another at 19:00 preserves both time slots, as well as the exception-specific fields.
- If the schedule or rule is changed, displays before confirmation which segments will have their schedule modified or replaced and how many exceptions will be removed. Exceptions whose original start dates continue to generate and can be unambiguously linked to the resulting schedule are preserved.
- When deleting, removes the entire group, including all its segments and exceptions.

The interface should display these options only when an action is performed on an occurrence of a series. Standalone events are edited or deleted directly.

## Calendar and Schedule

- The **Events** section provides access to the schedule of commitments and event creation.
- The existing calendar displays events and tasks in the same grid.
- Events are visually distinct from tasks and have their own details and editor. Available actions depend on the event's stage and type.
- Occurrences expand only within the visible range, with sufficient margin to accommodate events that cross the range boundaries.
- The query excludes original start dates that have been canceled or moved, but includes exceptions that have been moved whose effective interval overlaps the range, even if their original start date falls outside it.
- When dragging and dropping a recurring occurrence, it is treated as a single-point exception, unless the user explicitly chooses to edit the series.
- Events are not included in Today/In Progress as tasks and do not receive task statuses.
- Reminders reuse, when feasible, the existing notification infrastructure; each occurrence's reminder is calculated individually and maintains the generic content required by the current privacy design.

## Synchronization, storage, and compatibility

Before implementation, review [VERSIONADO.md](VERSIONADO.md), the current operations model, and the local materializer.

Within the domain, events have their own model and repository. To synchronize them, the first option is to verify the Routine mechanism. Protocol 1 already supports field operations `item` on reserved identifiers. A space such as `event/<uuid>` with custom fields would allow preserving event data in the journal and avoiding its materialization as tasks. Client 0.14 rejects `entity: "event"` during decrypted operation validation, prior to materialization.

The first check in version 0.15.0 must cover the download of an event from 0.14, bidirectional task exchange, and event reconstruction upon updating that client. It must also cover prolonged disconnection and reconnection in both directions. If compatibility is confirmed, Protocol 1 is maintained. If the strategy fails and the required format proves incompatible, the transition and deployment order will be documented in [VERSIONADO.md](VERSIONADO.md) before new operations are published. The existing encrypted log is the intended basis for synchronization.

Series changes and pending operations are stored within the same local transaction. Operations identify the group, the segment, and, when applicable, the original occurrence. The segmentation phase must define a deterministic resolution between incompatible future changes within the same group. Two clients must arrive at the same set of active segments after receiving the same operations in different orders or with duplicates.

## Development Phases

The series, segments, and exceptions model is designed from the first phase to avoid later replacing a provisional representation. Phases separate delivery from behavior validation.

### 0.15.0 — Event Base

1. Test operation exchange with version 0.14 via the Routine mechanism before connecting the interface to the repository.
2. Implement the model and range expansion in `packages/core`, with date and time zone tests. Define from here the identities of group, segment, and occurrence, as well as the exception model.
3. Implement the repository and synchronization of individual events and the initial segment of each series. Persist the definition of each series and compute its occurrences upon query.
4. Add the **Events** calendar, form, and integration with the existing calendar. This phase includes creating, editing, and deleting individual events, as well as creating daily, weekly, and monthly series with optional interval and end date. Clicking on a recurring occurrence opens its detail view. The interface reserves editing, deletion, and drag-and-drop actions for later scope phases.

**Acceptance Criteria**

- Create a single event with a specific time, edit it, and delete it from the agenda or calendar. Create a full-day event and verify that its date is preserved when changing time zones.
- Create a recurring series with various frequencies and navigate through multiple months. Verify the interval, the inclusive last date, and that storage retains the definition without creating rows for each occurrence.
- Test a monthly series on the 31st and one on the 29th that crosses February in both leap and non-leap years. Test the two time changes in `Europe/Madrid` and verify the stability of the occurrence key.
- Repeat the compatibility test with version 0.14 and confirm that events are distinguished from tasks in the calendar, and that the list, board, and "In Progress" views continue to treat tasks as before.

### 0.15.1 — Occurrence Exceptions

- Add "Only this occurrence" to edit an occurrence.
- Add "Only this occurrence" to cancel an occurrence.
- Allow moving an occurrence without shifting the rest of the series.
- Preserve the original identity when changing the date and correctly synchronize the exception.

**Acceptance Criteria**

- Editing and canceling an occurrence affects only that specific date. A moved exception appears in the destination and disappears from the source when navigating in both directions.
- Two devices synchronize the same exception and display the same result.

### 0.15.2 — "This and Following" Ranges

- Add editing of "This Event and Following" by splitting the range from the selected occurrence.
- Add deletion of "This Event and Following" by ending the range before the selected occurrence and removing subsequent ranges from the group.
- Maintain a common group identifier across successive splits.
- Apply exception retention and removal rules. Display the effect before confirming a time or rule change.
- Resolve incompatible splits created without connection.

The split uses the expected start date in the series' time zone. If the schedule changes, the new range may start on the same day as the split or later. Choosing "No recurrence" results in a single event from the split point. In cases of offline incompatible changes affecting the future of the same group, the winning set of ranges is applied according to the daily order (HLC, device, identifier). Exceptions from discarded ranges are removed from the agenda.

**Acceptance Criteria**

- Split or cut from a shifted appointment and verify that its original date is used. Confirm that previous exceptions survive and that affected occurrences match the preview shown.
- Start with the same synchronized series on two devices, disconnect them, and perform two incompatible splits. Reconnect first the device with the most recent change and wait until both have downloaded the two changes. Repeat with a new test series and reverse the reconnection order. The change with the highest HLC must prevail in both cases, and the history must converge without overlapping active ranges.

### 0.15.3 — Operations across the entire series

- Add editing of "All Events" across the full logical group, even if it contains multiple segments.
- Add deletion of the entire series, including its exceptions.
- Apply only edited fields and display a confirmation of changes affecting the scheduling of multiple segments.
- Review scope dialog accessibility and clarity.

The editor starts from the first scheduled start date of the selected segment. Changing the start date shifts all segment dates by the same number of days. Edited fields such as time, duration, and rule are applied to the corresponding segments. The manually entered end date is applied to the entire series and can remove subsequent segments beyond that limit. To create a single event from an occurrence, select "No repetition" in "This event and the following ones."

**Acceptance Criteria**

- Renaming a group with two different schedules preserves both schedules and any individual exception changes.
- Changing the global schedule preserves exceptions linked to a scheduled start date and removes those specified in the confirmation. Deleting the group also removes any shifted occurrences. Synchronized clients display the same result.

### 0.15.4 — Reminders

- Add optional reminders for both single and recurring events, reusing existing infrastructure where applicable.
- Calculate the reminder based on the actual start of the occurrence and reprogram or cancel it when the occurrence is moved, canceled, or the series is modified.

Each event supports an optional reminder. An occurrence can adjust the advance or disable its reminder. For full-day events, the reference point is 09:00 on the first day in the device’s time zone. Preferences are encrypted and synchronized. Each device with permission schedules reminders for the next 30 days and refreshes that window when using the app. Changes made on one device are applied upon synchronization with it.

**Acceptance Criteria**

- Moving an occurrence reprograms its reminder; canceling an occurrence or terminating the series removes the affected reminders. Push notifications from the PWA retain the generic content.

Phases may be adjusted during development, but no synchronization operation incompatible with already distributed clients should be published without first completing the review of [VERSIONADO.md](VERSIONADO.md) and the deployment strategy.

## Out of Initial Scope

- Invitations, attendees, and participant availability.
- Importing or synchronizing external calendars.
- Advanced rules such as "the last Thursday of the month" or rules based on working days.
- Shared events or shared calendars.
- Converting events into tasks or reserving work blocks for tasks.
- Editing "This and the following" via bulk editing of occurrences; segment division is used instead.

## Pending decisions before closing implementation

- Evaluate location after the base phase. The initial form starts with the fields available in the conceptual model from version 0.15.0.
- Decide during the notifications phase whether to support one or multiple reminders per occurrence and at what time they are delivered for full-day events.
