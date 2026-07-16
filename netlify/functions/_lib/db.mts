// Thin re-export so every function imports the DB driver the same way. Netlify
// Database (Postgres) is auto-provisioned for this site — no connection string to
// manage by hand.
import { getDatabase } from "@netlify/database";

export function db() {
  return getDatabase();
}
