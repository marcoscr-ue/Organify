import { msg } from "./i18n";
import { createTaskRepositories } from "@organify/storage";

export const legacyDatabase = "organify";
const accountDatabasePrefix = "organify-account:";
const activeAccountKey = "organify:active-account";
const databases = new Map<string, ReturnType<typeof createTaskRepositories>>();

export function personalRepositoriesFor(database: string) {
  let repositories = databases.get(database);
  if (!repositories) {
    repositories = createTaskRepositories(database);
    databases.set(database, repositories);
  }
  return repositories;
}

export interface ActiveAccount {
  database: string;
  email?: string;
}

export function readActiveAccount(): ActiveAccount {
  try {
    const saved = JSON.parse(readAccountPreference(activeAccountKey) ?? "null");
    if (
      typeof saved?.database === "string" &&
      (saved.database === legacyDatabase ||
        saved.database.startsWith(accountDatabasePrefix))
    ) {
      return {
        database: saved.database,
        email: typeof saved.email === "string" ? saved.email : undefined,
      };
    }
  } catch {
    // The original database is also available without a saved selection.
  }
  return { database: legacyDatabase };
}

export function rememberActiveAccount(account: ActiveAccount) {
  writeAccountPreference(activeAccountKey, JSON.stringify(account));
}

function accountDatabase(projectUrl: string, userId: string) {
  return `${accountDatabasePrefix}${encodeURIComponent(projectUrl)}:${userId}`;
}

export async function findBoundAccountDatabase(
  projectUrl: string,
  userId: string,
) {
  const legacy = await personalRepositoriesFor(legacyDatabase).sync.account();
  if (
    legacy?.userId === userId &&
    (!legacy.projectUrl || legacy.projectUrl === projectUrl)
  )
    return legacyDatabase;
  const database = accountDatabase(projectUrl, userId);
  const binding = await personalRepositoriesFor(database).sync.account();
  if (binding?.userId === userId && binding.projectUrl === projectUrl)
    return database;
}

export async function openAccountDatabase(projectUrl: string, userId: string) {
  // Claim the original database atomically. Keep its cursor and pending ops
  // in place, including the first sync of an existing local-only workspace.
  const { sync: legacyStore } = personalRepositoriesFor(legacyDatabase);
  if (await legacyStore.tryBind(userId, projectUrl))
    return { database: legacyDatabase, store: legacyStore };

  const database = accountDatabase(projectUrl, userId);
  const { sync: store } = personalRepositoriesFor(database);
  if (!(await store.tryBind(userId, projectUrl)))
    throw new Error(msg("Could not open the local database for this account."));
  return { database, store };
}

export interface KnownAccount {
  userId: string;
  email: string;
  sessionSlot?: string;
}

export function readKnownAccounts(projectUrl: string): KnownAccount[] {
  const saved = readAccountPreference(`organify:accounts:${projectUrl}`);
  try {
    const accounts: unknown = JSON.parse(saved ?? "[]");
    return Array.isArray(accounts)
      ? accounts.filter(
          (account) =>
            typeof account?.userId === "string" &&
            typeof account?.email === "string" &&
            (account.sessionSlot === undefined ||
              typeof account.sessionSlot === "string"),
        )
      : [];
  } catch {
    return [];
  }
}

export function rememberAccount(projectUrl: string, account: KnownAccount) {
  if (!account.email) return readKnownAccounts(projectUrl);
  const accounts = [
    account,
    ...readKnownAccounts(projectUrl).filter(
      ({ userId }) => userId !== account.userId,
    ),
  ];
  writeAccountPreference(
    `organify:accounts:${projectUrl}`,
    JSON.stringify(accounts),
  );
  return accounts;
}

function readAccountPreference(key: string) {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function writeAccountPreference(key: string, value: string) {
  try {
    localStorage.setItem(key, value);
  } catch {
    // Account switching can still work for the current page.
  }
}
