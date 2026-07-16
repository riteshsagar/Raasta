// Handles everything trip-related: /api/trips and /api/trips/:id/... .
// One function with internal routing (rather than many tiny functions) to keep the
// auth/db plumbing in one place. All routes require a valid Raasta session token
// (Authorization: Bearer <token>, issued by /api/auth).
import type { Config, Context } from "@netlify/functions";
import { db } from "./_lib/db.mts";
import { requireUser } from "./_lib/session.mts";
import { getTripRole, canRead, canWrite, canManageMembers } from "./_lib/access.mts";

function json(data: unknown, status = 200) {
  return new Response(JSON.stringify(data), { status, headers: { "content-type": "application/json" } });
}

// Converts a DB item row (snake_case) to the shape the frontend already uses
// (camelCase), matching the fields the local-storage version of Raasta used.
function itemToClient(r: any) {
  return {
    id: String(r.id),
    category: r.category,
    title: r.title,
    date: r.date instanceof Date ? r.date.toISOString().slice(0, 10) : r.date,
    startTime: r.start_time || "",
    endTime: r.end_time || "",
    location: r.location || "",
    terminal: r.terminal || "",
    terminalArrival: r.terminal_arrival || "",
    seat: r.seat || "",
    driverInfo: r.driver_info || "",
    vehicleNo: r.vehicle_no || "",
    ref: r.ref || "",
    notes: r.notes || "",
    attachmentName: r.attachment_name || null,
    attachmentData: r.attachment_data || null,
  };
}

function tripToClient(r: any, role: string) {
  return {
    id: String(r.id),
    name: r.name,
    destination: r.destination || "",
    startDate: r.start_date instanceof Date ? r.start_date.toISOString().slice(0, 10) : r.start_date,
    endDate: r.end_date instanceof Date ? r.end_date.toISOString().slice(0, 10) : r.end_date,
    role,
    ...(r.item_count !== undefined ? { itemCount: Number(r.item_count) } : {}),
  };
}

export default async (req: Request, _context: Context) => {
  const user = requireUser(req);
  if (!user) return json({ error: "Not signed in" }, 401);

  const url = new URL(req.url);
  // Strip "/api/trips" prefix, split remaining path into segments.
  const rest = url.pathname.replace(/^\/api\/trips\/?/, "");
  const segs = rest ? rest.split("/").filter(Boolean) : [];
  const database = db();

  // ---- /api/trips ----
  if (segs.length === 0) {
    if (req.method === "GET") {
      const rows = await database.sql`
        SELECT t.*, 'owner' AS role, (SELECT COUNT(*) FROM items i WHERE i.trip_id = t.id) AS item_count
        FROM trips t WHERE t.owner_id = ${user.uid}
        UNION ALL
        SELECT t.*, tm.role AS role, (SELECT COUNT(*) FROM items i WHERE i.trip_id = t.id) AS item_count
        FROM trips t
        JOIN trip_members tm ON tm.trip_id = t.id
        WHERE tm.user_id = ${user.uid} OR tm.email = ${user.email}
        ORDER BY start_date DESC NULLS LAST
      `;
      return json(rows.map((r: any) => tripToClient(r, r.role)));
    }
    if (req.method === "POST") {
      const body = await req.json().catch(() => ({}));
      if (!body.name) return json({ error: "Trip name is required" }, 400);
      const inserted = await database.sql`
        INSERT INTO trips (owner_id, name, destination, start_date, end_date)
        VALUES (${user.uid}, ${body.name}, ${body.destination || null}, ${body.startDate || null}, ${body.endDate || null})
        RETURNING *
      `;
      return json(tripToClient(inserted[0], "owner"), 201);
    }
    return json({ error: "Method not allowed" }, 405);
  }

  const tripId = parseInt(segs[0], 10);
  if (!Number.isInteger(tripId)) return json({ error: "Invalid trip id" }, 400);
  const role = await getTripRole(tripId, user.uid, user.email);

  // ---- /api/trips/:id ----
  if (segs.length === 1) {
    if (req.method === "GET") {
      if (!canRead(role)) return json({ error: "Not found" }, 404);
      const trips = await database.sql`SELECT * FROM trips WHERE id = ${tripId}`;
      if (trips.length === 0) return json({ error: "Not found" }, 404);
      const items = await database.sql`SELECT * FROM items WHERE trip_id = ${tripId} ORDER BY date, start_time`;
      return json({ trip: tripToClient(trips[0], role), items: items.map(itemToClient) });
    }
    if (req.method === "PUT") {
      if (!canWrite(role)) return json({ error: "You don't have edit access to this trip" }, 403);
      const body = await req.json().catch(() => ({}));
      const updated = await database.sql`
        UPDATE trips SET name = ${body.name}, destination = ${body.destination || null},
          start_date = ${body.startDate || null}, end_date = ${body.endDate || null}, updated_at = NOW()
        WHERE id = ${tripId}
        RETURNING *
      `;
      return json(tripToClient(updated[0], role));
    }
    if (req.method === "DELETE") {
      if (role !== "owner") return json({ error: "Only the trip owner can delete it" }, 403);
      await database.sql`DELETE FROM trips WHERE id = ${tripId}`;
      return json({ ok: true });
    }
    return json({ error: "Method not allowed" }, 405);
  }

  // ---- /api/trips/:id/items[/:itemId] ----
  if (segs[1] === "items") {
    if (segs.length === 2) {
      if (req.method === "POST") {
        if (!canWrite(role)) return json({ error: "You don't have edit access to this trip" }, 403);
        const b = await req.json().catch(() => ({}));
        if (!b.title || !b.date || !b.category) return json({ error: "category, title and date are required" }, 400);
        const inserted = await database.sql`
          INSERT INTO items (trip_id, category, title, date, start_time, end_time, location, terminal,
            terminal_arrival, seat, driver_info, vehicle_no, ref, notes, attachment_name, attachment_data, created_by)
          VALUES (${tripId}, ${b.category}, ${b.title}, ${b.date}, ${b.startTime || null}, ${b.endTime || null},
            ${b.location || null}, ${b.terminal || null}, ${b.terminalArrival || null}, ${b.seat || null},
            ${b.driverInfo || null}, ${b.vehicleNo || null}, ${b.ref || null}, ${b.notes || null},
            ${b.attachmentName || null}, ${b.attachmentData || null}, ${user.uid})
          RETURNING *
        `;
        return json(itemToClient(inserted[0]), 201);
      }
      return json({ error: "Method not allowed" }, 405);
    }
    if (segs.length === 3) {
      const itemId = parseInt(segs[2], 10);
      if (!Number.isInteger(itemId)) return json({ error: "Invalid item id" }, 400);
      if (req.method === "PUT") {
        if (!canWrite(role)) return json({ error: "You don't have edit access to this trip" }, 403);
        const b = await req.json().catch(() => ({}));
        const updated = await database.sql`
          UPDATE items SET category = ${b.category}, title = ${b.title}, date = ${b.date},
            start_time = ${b.startTime || null}, end_time = ${b.endTime || null}, location = ${b.location || null},
            terminal = ${b.terminal || null}, terminal_arrival = ${b.terminalArrival || null}, seat = ${b.seat || null},
            driver_info = ${b.driverInfo || null}, vehicle_no = ${b.vehicleNo || null}, ref = ${b.ref || null},
            notes = ${b.notes || null}, attachment_name = ${b.attachmentName || null},
            attachment_data = ${b.attachmentData || null}, updated_at = NOW()
          WHERE id = ${itemId} AND trip_id = ${tripId}
          RETURNING *
        `;
        if (updated.length === 0) return json({ error: "Not found" }, 404);
        return json(itemToClient(updated[0]));
      }
      if (req.method === "DELETE") {
        if (!canWrite(role)) return json({ error: "You don't have edit access to this trip" }, 403);
        await database.sql`DELETE FROM items WHERE id = ${itemId} AND trip_id = ${tripId}`;
        return json({ ok: true });
      }
      return json({ error: "Method not allowed" }, 405);
    }
  }

  // ---- /api/trips/:id/members[/:memberId] ----
  if (segs[1] === "members") {
    if (segs.length === 2) {
      if (req.method === "GET") {
        if (!canRead(role)) return json({ error: "Not found" }, 404);
        const members = await database.sql`
          SELECT tm.id, tm.email, tm.role, tm.user_id IS NOT NULL AS accepted
          FROM trip_members tm WHERE tm.trip_id = ${tripId} ORDER BY tm.created_at
        `;
        return json(members.map((m: any) => ({ id: String(m.id), email: m.email, role: m.role, accepted: m.accepted })));
      }
      if (req.method === "POST") {
        if (!canManageMembers(role)) return json({ error: "Only the trip owner can invite people" }, 403);
        const b = await req.json().catch(() => ({}));
        const email = (b.email || "").trim().toLowerCase();
        if (!email || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return json({ error: "Valid email required" }, 400);
        if (!["editor", "viewer"].includes(b.role)) return json({ error: "role must be editor or viewer" }, 400);
        const existingUser = await database.sql`SELECT id FROM users WHERE email = ${email}`;
        const inserted = await database.sql`
          INSERT INTO trip_members (trip_id, email, user_id, role, invited_by)
          VALUES (${tripId}, ${email}, ${existingUser[0]?.id || null}, ${b.role}, ${user.uid})
          ON CONFLICT (trip_id, email) DO UPDATE SET role = EXCLUDED.role
          RETURNING id, email, role
        `;
        return json({ id: String(inserted[0].id), email: inserted[0].email, role: inserted[0].role }, 201);
      }
      return json({ error: "Method not allowed" }, 405);
    }
    if (segs.length === 3) {
      const memberId = parseInt(segs[2], 10);
      if (!Number.isInteger(memberId)) return json({ error: "Invalid member id" }, 400);
      if (!canManageMembers(role)) return json({ error: "Only the trip owner can manage access" }, 403);
      if (req.method === "PUT") {
        const b = await req.json().catch(() => ({}));
        if (!["editor", "viewer"].includes(b.role)) return json({ error: "role must be editor or viewer" }, 400);
        await database.sql`UPDATE trip_members SET role = ${b.role} WHERE id = ${memberId} AND trip_id = ${tripId}`;
        return json({ ok: true });
      }
      if (req.method === "DELETE") {
        await database.sql`DELETE FROM trip_members WHERE id = ${memberId} AND trip_id = ${tripId}`;
        return json({ ok: true });
      }
      return json({ error: "Method not allowed" }, 405);
    }
  }

  return json({ error: "Not found" }, 404);
};

export const config: Config = {
  path: ["/api/trips", "/api/trips/*"],
};
