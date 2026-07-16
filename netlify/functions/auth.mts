// POST /api/auth — body: { credential: "<Google ID token from Sign In With Google>" }
// Verifies the token against Google's public keys, creates the user row on first
// sign-in (or updates name/picture on subsequent ones), links any pending trip
// invites that were sent to this email before they'd signed in, and returns our own
// session token for the frontend to use on every other API call.
import type { Config, Context } from "@netlify/functions";
import { OAuth2Client } from "google-auth-library";
import { db } from "./_lib/db.mts";
import { signSession } from "./_lib/session.mts";

export default async (req: Request, _context: Context) => {
  if (req.method !== "POST") {
    return new Response("Method not allowed", { status: 405 });
  }

  const clientId = Netlify.env.get("GOOGLE_CLIENT_ID");
  if (!clientId) {
    return new Response(JSON.stringify({ error: "Server is missing GOOGLE_CLIENT_ID" }), { status: 500 });
  }

  let credential: string;
  try {
    const body = await req.json();
    credential = body.credential;
    if (!credential) throw new Error("missing credential");
  } catch {
    return new Response(JSON.stringify({ error: "Missing Google credential" }), { status: 400 });
  }

  const client = new OAuth2Client(clientId);
  let payload;
  try {
    const ticket = await client.verifyIdToken({ idToken: credential, audience: clientId });
    payload = ticket.getPayload();
  } catch {
    return new Response(JSON.stringify({ error: "Invalid Google credential" }), { status: 401 });
  }
  if (!payload || !payload.sub || !payload.email) {
    return new Response(JSON.stringify({ error: "Invalid Google credential" }), { status: 401 });
  }

  const email = payload.email.toLowerCase();
  const name = payload.name || null;
  const picture = payload.picture || null;
  const database = db();

  const existing = await database.sql`SELECT id FROM users WHERE google_sub = ${payload.sub}`;
  let userId: number;
  if (existing.length > 0) {
    userId = existing[0].id;
    await database.sql`UPDATE users SET name = ${name}, picture = ${picture}, email = ${email} WHERE id = ${userId}`;
  } else {
    const inserted = await database.sql`
      INSERT INTO users (google_sub, email, name, picture)
      VALUES (${payload.sub}, ${email}, ${name}, ${picture})
      RETURNING id
    `;
    userId = inserted[0].id;
    // Link this user to any trip_members rows that were invited by email before
    // they'd ever signed in.
    await database.sql`UPDATE trip_members SET user_id = ${userId} WHERE email = ${email} AND user_id IS NULL`;
  }

  const token = signSession({ uid: userId, email, name, picture });
  return new Response(JSON.stringify({ token, user: { id: userId, email, name, picture } }), {
    headers: { "content-type": "application/json" },
  });
};

export const config: Config = {
  path: "/api/auth",
};
