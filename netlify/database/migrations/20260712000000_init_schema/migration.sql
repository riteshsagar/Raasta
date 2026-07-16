-- Raasta cloud sync — initial schema
-- users: one row per person who has signed in with Google at least once
CREATE TABLE users (
  id SERIAL PRIMARY KEY,
  google_sub TEXT UNIQUE NOT NULL,
  email TEXT UNIQUE NOT NULL,
  name TEXT,
  picture TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- trips: each trip has exactly one owner (the person who created it)
CREATE TABLE trips (
  id SERIAL PRIMARY KEY,
  owner_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  destination TEXT,
  start_date DATE,
  end_date DATE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX idx_trips_owner ON trips(owner_id);

-- trip_members: who else can see/edit a trip, invited by email. user_id is filled in
-- once the invited email actually signs in with that Google account — this lets you
-- invite someone before they've ever used the app.
CREATE TABLE trip_members (
  id SERIAL PRIMARY KEY,
  trip_id INTEGER NOT NULL REFERENCES trips(id) ON DELETE CASCADE,
  email TEXT NOT NULL,
  user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
  role TEXT NOT NULL CHECK (role IN ('editor', 'viewer')),
  invited_by INTEGER REFERENCES users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE(trip_id, email)
);
CREATE INDEX idx_trip_members_trip ON trip_members(trip_id);
CREATE INDEX idx_trip_members_email ON trip_members(email);
CREATE INDEX idx_trip_members_user ON trip_members(user_id);

-- items: one row per itinerary entry (flight, cab, hotel, meeting, etc.), same fields
-- Raasta already used in its local-only version, now tied to a trip_id in the DB
-- instead of a browser's localStorage.
CREATE TABLE items (
  id SERIAL PRIMARY KEY,
  trip_id INTEGER NOT NULL REFERENCES trips(id) ON DELETE CASCADE,
  category TEXT NOT NULL,
  title TEXT NOT NULL,
  date DATE NOT NULL,
  start_time TEXT,
  end_time TEXT,
  location TEXT,
  terminal TEXT,
  terminal_arrival TEXT,
  seat TEXT,
  driver_info TEXT,
  vehicle_no TEXT,
  ref TEXT,
  notes TEXT,
  attachment_name TEXT,
  attachment_data TEXT,
  created_by INTEGER REFERENCES users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX idx_items_trip ON items(trip_id);
