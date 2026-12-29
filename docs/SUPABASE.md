# Set Up Your Own Supabase for Organify

Organify works offline and stores data on your device. If you want to sync tasks across multiple devices or collaborate in shared workspaces, you can connect your own free [Supabase](https://supabase.com/) project. Organify encrypts content end to end (E2EE). Supabase stores only encrypted bytes.

## 1. Create the Project in Supabase

1. Sign up or log in to [supabase.com](https://supabase.com/).
2. Click **New project**, choose a name (for example, `organify`), set a strong database password, and select a region close to you.
3. Wait one to two minutes for the project to be ready.

## 2. Prepare the Database (One SQL Script)

For a **brand new and empty project**, you don’t need to run migrations one by one. You have two ways to get a single unified script:

- **From Organify:** Go to **Home → Set Up My Cloud → Create a Project** and click **Copy SQL for a New Project**.
- **From the repository:** Open [supabase/setup.sql](../supabase/setup.sql) and copy all its content.

Then:

1. In the Supabase panel, go to **SQL Editor**.
2. Create a new query (**New query**), paste the full SQL, and click **Run**.

The script includes all required migrations in order: synchronization, protocol, shared workspaces, statistics, quotas, global limits, breakdowns, compaction, device tracking, versions, and workspace moves.

> **Important:** Use the unified script **only for completely empty projects**. If you already have an active Organify project and want to update it, run only the new migrations you're missing from [supabase/migrations/](../supabase/migrations/) or use the update buttons inside **Settings → Cloud and sync**.

## 3. Create accounts for yourself and your guests

1. In Supabase, go to **Authentication → Users**.
2. Click **Add user → Create new user**.
3. Enter an email address and a strong password, check **Auto Confirm User**, and save.
4. Repeat this step for any other person who will use this project.

_(This password is only for logging into Supabase; Organify will later ask for a **different encryption passphrase**.)_

## 4. Connect Organify to Your Project

1. In Supabase, copy two values from **Project Settings → API** (or **Connect**):
   - The **Project URL** (`https://xxxxxxxx.supabase.co`).
   - The **public key** (`sb_publishable_…` or `anon`). **Never** use the key `sb_secret_…` or `service_role`.
2. Open Organify, go to **Account → Set Up Supabase**, paste the URL and public key, and save.
3. Log in with the email and password you created in step 3.
4. On your **first device**, check the initial setup option, choose a **different encryption passphrase** from your Supabase password, and **save your recovery key** in a secure place. If you lose both, your encrypted data cannot be recovered.
5. On all other devices, enter the same URL, public key, and account details, and unlock using that encryption passphrase or recovery key.

### (Optional) Become a Storage Administrator

If you want to view global database usage and manage quotas:

1. In Organify, go to **Settings → Cloud and sync → Quotas → Do you manage this project?**
2. Copy the SQL command that appears (insert your `user_id` into `public.organify_cloud_admins`) and run it once in the **SQL Editor**.
3. Click **Update** in Organify.

## 5. (Optional) Push Notifications in the PWA and Cleanup of `pg_cron`

Push notifications for the web app (Android, desktop, and iOS) require additional configuration (`202611240001_push_reminders.sql`, the Edge Function `organify-push`, and the script [supabase/push-schedule.sql](../supabase/push-schedule.sql)). The CLI steps are in [DEVNOTES.md](DEVNOTES.md).

### Prevent Storage Growth Each Day

`organify-push-reminders` runs **every minute** (1,440 times per day) via `pg_cron`. By default, `pg_cron` stores a row for each execution in `cron.job_run_details` and **never deletes them**, which can eventually consume over 100 MB in just a few weeks.

The script [supabase/push-schedule.sql](../supabase/push-schedule.sql) already includes a second daily job that deletes old records. If you had previously configured push notifications before adding this, run the following once in the **SQL Editor**:

```sql
select cron.schedule(
  'cleanup-cron-job-run-details',
  '0 3 * * *',
  $$delete from cron.job_run_details where end_time < now() - interval '1 day';$$
);
```

To check active cron jobs:

```sql
select jobid, jobname, schedule, active
from cron.job
order by jobid;
```

If `cron.job_run_details` has grown significantly and you want to free up space immediately, run the following in the **SQL Editor**:

```sql
truncate table cron.job_run_details;
```

_(If you prefer to retain the last 24 hours, first run `delete from cron.job_run_details where end_time < now() - interval '1 day';`, and then, in a separate execution—because `VACUUM` does not support transactions—run `vacuum full cron.job_run_details;`.)_

## 6. Useful Maintenance

- **History compaction:** In **Settings → Cloud and sync → History**, you can analyze storage usage and remove old versions or duplicate Yjs notes, or enable weekly compaction. Note that logical deletion of tasks preserves their encrypted history; for technical details, see [PROYECTO.md](PROYECTO.md) and [DEVNOTES.md](DEVNOTES.md).
- **Check which table uses the most space:**

```sql
select
  n.nspname as schema,
  c.relname as table_name,
  pg_size_pretty(pg_total_relation_size(c.oid)) as total_size
from pg_class c
join pg_namespace n on n.oid = c.relnamespace
where c.relkind = 'r'
  and n.nspname in ('public', 'cron', 'net', 'auth', 'realtime', 'storage')
order by pg_total_relation_size(c.oid) desc
limit 20;
```
