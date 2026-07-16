# Raasta

Your trip, one clear path. Cloud-synced version — trips are shared via named
accounts (Google sign-in) instead of only living in one browser's local storage.

## What's in this repo

- `public/index.html` — the entire frontend (single file, no build step for the UI itself).
- `netlify/functions/` — the backend: sign-in, and trip/item/sharing APIs.
- `netlify/database/migrations/` — the database schema (applied automatically by Netlify on deploy).
- `netlify.toml`, `package.json` — deploy configuration and backend dependencies.

## Deploying

This site is already connected to Netlify (site: raasta-travel). Once this repo is
linked to that site under Site configuration → Build & deploy → Link repository,
every push here triggers an automatic rebuild — Netlify installs the dependencies,
bundles the functions, and provisions/migrates the database. Nothing to run locally.

Two environment variables are already set on the Netlify site (not stored in this
repo, since they shouldn't be public):
- `GOOGLE_CLIENT_ID` — the Google OAuth client ID used to verify sign-ins.
- `RAASTA_SESSION_SECRET` — a random secret used to sign session tokens.

## Making changes later

Edit the files, then push (or re-upload via GitHub's web UI) — Netlify picks up
the change automatically.
