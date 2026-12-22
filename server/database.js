import { neon } from "@neondatabase/serverless";

const householdId = "local-home";
let connectionString;
let sql;
let schemaPromise;

export class DatabaseConfigurationError extends Error {}

async function initializeSchema(client) {
  await client`
    CREATE TABLE IF NOT EXISTS households (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL
    )
  `;
  await client`
    INSERT INTO households (id, name)
    VALUES (${householdId}, 'Bizim Ev')
    ON CONFLICT (id) DO NOTHING
  `;
  await client`
    CREATE TABLE IF NOT EXISTS tasks (
      id UUID PRIMARY KEY,
      household_id TEXT NOT NULL REFERENCES households(id) ON DELETE CASCADE,
      title TEXT NOT NULL CHECK (length(trim(title)) BETWEEN 1 AND 160),
      due TEXT NOT NULL DEFAULT 'Bugün',
      owner TEXT NOT NULL,
      done BOOLEAN NOT NULL DEFAULT FALSE,
      created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
    )
  `;
  // Older databases restricted owner to the 'S'/'E' placeholders; owners are now member emails.
  await client`ALTER TABLE tasks DROP CONSTRAINT IF EXISTS tasks_owner_check`;
  // owner is the assignee; created_by and approval support assigning tasks to each other.
  await client`ALTER TABLE tasks ADD COLUMN IF NOT EXISTS created_by TEXT`;
  await client`ALTER TABLE tasks ADD COLUMN IF NOT EXISTS approval TEXT NOT NULL DEFAULT 'accepted'`;
  await client`UPDATE tasks SET created_by = owner WHERE created_by IS NULL`;
  await client`ALTER TABLE tasks ADD COLUMN IF NOT EXISTS notes TEXT`;
  await client`ALTER TABLE tasks ADD COLUMN IF NOT EXISTS due_date DATE`;
  await client`ALTER TABLE tasks ADD COLUMN IF NOT EXISTS completed_at TIMESTAMPTZ`;
  // The legacy text column "due" only ever held 'Bugün'; new rows store '' and use due_date instead.
  await client`
    UPDATE tasks SET due_date = (created_at AT TIME ZONE 'Europe/Istanbul')::date, due = ''
    WHERE due_date IS NULL AND due = 'Bugün'
  `;
  await client`
    CREATE TABLE IF NOT EXISTS household_members (
      household_id TEXT NOT NULL REFERENCES households(id) ON DELETE CASCADE,
      email TEXT NOT NULL,
      name TEXT NOT NULL,
      picture TEXT,
      updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
      PRIMARY KEY (household_id, email)
    )
  `;
  await client`
    CREATE INDEX IF NOT EXISTS tasks_household_created
    ON tasks (household_id, created_at DESC)
  `;
  await client`
    CREATE TABLE IF NOT EXISTS push_subscriptions (
      endpoint TEXT PRIMARY KEY,
      household_id TEXT NOT NULL REFERENCES households(id) ON DELETE CASCADE,
      email TEXT NOT NULL,
      p256dh TEXT NOT NULL,
      auth TEXT NOT NULL,
      created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
    )
  `;
  await client`
    CREATE TABLE IF NOT EXISTS notifications (
      id UUID PRIMARY KEY,
      household_id TEXT NOT NULL REFERENCES households(id) ON DELETE CASCADE,
      recipient TEXT NOT NULL,
      title TEXT NOT NULL,
      body TEXT NOT NULL,
      task_id UUID,
      created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
      read_at TIMESTAMPTZ
    )
  `;
  await client`
    CREATE INDEX IF NOT EXISTS notifications_recipient_created
    ON notifications (household_id, recipient, created_at DESC)
  `;
  await client`
    CREATE TABLE IF NOT EXISTS shopping_items (
      id UUID PRIMARY KEY,
      household_id TEXT NOT NULL REFERENCES households(id) ON DELETE CASCADE,
      name TEXT NOT NULL CHECK (length(trim(name)) BETWEEN 1 AND 120),
      done BOOLEAN NOT NULL DEFAULT FALSE,
      created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
    )
  `;
  await client`
    CREATE INDEX IF NOT EXISTS shopping_household_created
    ON shopping_items (household_id, created_at ASC)
  `;
}

export async function ensureDatabase() {
  const nextConnectionString = process.env.DATABASE_URL;
  if (!nextConnectionString) {
    throw new DatabaseConfigurationError("DATABASE_URL ayarlı değil. Neon veritabanı bağlantısını yapılandırın.");
  }

  if (nextConnectionString !== connectionString) {
    connectionString = nextConnectionString;
    sql = neon(connectionString);
    schemaPromise = undefined;
  }

  schemaPromise ??= initializeSchema(sql);
  try {
    await schemaPromise;
  } catch (error) {
    schemaPromise = undefined;
    throw error;
  }

  return { sql, householdId };
}
