export async function upsertMember(sql, householdId, user) {
  await sql`
    INSERT INTO household_members (household_id, email, name, picture)
    VALUES (${householdId}, ${user.email}, ${user.name}, ${user.picture})
    ON CONFLICT (household_id, email) DO UPDATE
    SET name = EXCLUDED.name, picture = EXCLUDED.picture, updated_at = CURRENT_TIMESTAMP
  `;
}

export async function listMembers(sql, householdId, allowedEmails) {
  const rows = await sql`
    SELECT email, name, picture
    FROM household_members
    WHERE household_id = ${householdId}
  `;
  return mergeMembers(allowedEmails, rows);
}

// Allowed emails define who is in the household; stored profiles only add names and photos.
export function mergeMembers(allowedEmails, rows) {
  const profiles = new Map(rows.map((row) => [row.email, row]));
  return [...allowedEmails].map((email) => ({
    email,
    name: profiles.get(email)?.name ?? null,
    picture: profiles.get(email)?.picture ?? null,
  }));
}
