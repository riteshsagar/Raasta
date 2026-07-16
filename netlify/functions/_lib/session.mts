// Shared helper for signing/verifying Raasta's own session tokens. We verify the
// Google ID token exactly once at sign-in time, then issue our own longer-lived,
// cheap-to-verify token so every subsequent request doesn't need a round trip to
// Google. RAASTA_SESSION_SECRET must be set as a Netlify environment variable
// (Site configuration > Environment variables) — never hardcode it.
import jwt from "jsonwebtoken";

const SESSION_TTL = "30d";

function getSecret(): string {
  const secret = Netlify.env.get("RAASTA_SESSION_SECRET");
  if (!secret) {
    throw new Error("RAASTA_SESSION_SECRET is not configured on this site.");
  }
  return secret;
}

export type SessionUser = {
  uid: number;
  email: string;
  name: string | null;
  picture: string | null;
};

export function signSession(user: SessionUser): string {
  return jwt.sign(user, getSecret(), { expiresIn: SESSION_TTL });
}

export function verifySession(token: string): SessionUser | null {
  try {
    return jwt.verify(token, getSecret()) as SessionUser;
  } catch {
    return null;
  }
}

// Pulls the session out of a Request's Authorization: Bearer <token> header and
// verifies it. Returns null if missing/invalid/expired — callers should respond 401.
export function requireUser(req: Request): SessionUser | null {
  const auth = req.headers.get("authorization") || "";
  const m = auth.match(/^Bearer\s+(.+)$/i);
  if (!m) return null;
  return verifySession(m[1]);
}
