// Shared authorization check: what role (if any) does this user have on this trip.
// "owner" is implicit (trips.owner_id), everyone else must have an explicit row in
// trip_members — invited either by their user id (already signed in once before) or
// by their email (invited before they'd ever used Raasta).
import { db } from "./db.mts";

export type Role = "owner" | "editor" | "viewer" | null;

export async function getTripRole(tripId: number, userId: number, userEmail: string): Promise<Role> {
  const database = db();
  const trips = await database.sql`SELECT owner_id FROM trips WHERE id = ${tripId}`;
  if (trips.length === 0) return null;
  if (trips[0].owner_id === userId) return "owner";

  const members = await database.sql`
    SELECT role FROM trip_members
    WHERE trip_id = ${tripId} AND (user_id = ${userId} OR email = ${userEmail.toLowerCase()})
  `;
  return members.length > 0 ? (members[0].role as Role) : null;
}

export function canRead(role: Role): boolean {
  return role === "owner" || role === "editor" || role === "viewer";
}
export function canWrite(role: Role): boolean {
  return role === "owner" || role === "editor";
}
export function canManageMembers(role: Role): boolean {
  return role === "owner";
}
