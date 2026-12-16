# Double Zeros table

The online table for the Double Zeros espionage RPG. Players log in with Discord, join a campaign with a code and keep their agents' sheets here.

**Stage 1 (this version):** logins, campaigns, agent builder for all six skillsets at Clearance Levels 1 to 10, and saved sheets.
**Next:** live dice, the shared log and Spy Master rulings, then the map and tokens.

## How it fits together

- `site/` is the whole website. There is no build step.
  - `rules.json` holds the rules text and tables, generated from the Obsidian notes.
  - `rules.js` turns a saved sheet into numbers. `app.js` draws the screens and saves.
- `supabase/migrations/` is the database. Row level security decides who can see what:
  - Players edit their own sheets. The Spy Master can read every sheet in their campaign, but not change them.
  - Agents belong to their player, with or without a campaign. They go back to the player if they leave or the campaign is deleted.
  - A Spy Master's premades are hidden from players until they're given out.
  - Teammates see only codename, skillset, level, HP and AC.
  - Notes can be read only by the player who wrote them.
- Agents built without logging in are kept in the browser's local storage (`dz-drafts`). They're copied to the player's account at their next login, then removed from the browser.
- The key in `site/config.js` is Supabase's publishable key, which is meant to be public. Never commit a secret key or the database password.

## After changing the rules in Obsidian

    python3 tools/build_rules.py "<vault>/Double Zeros/Gameplay" site/rules.json

## Tests

    node --test tests/*.mjs

`supabase/tests/` checks the security rules on a plain Postgres: load `local_auth_stub.sql`, then the migrations in order, then `security.sql`.

## Not covered yet

Multiclassing with Continued Learning.
