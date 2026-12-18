# Double Zeros table

The online table for the Double Zeros espionage RPG. Players log in with Discord, join a campaign with a code and keep their agents' sheets here.

**Stage 1:** logins, campaigns, agent builder for all six skillsets at Clearance Levels 1 to 10, and saved sheets.
**Stage 2:** shared dice, the campaign log, calls for checks, Spy Master rulings and the combat tracker.
**Stage 3 (this version):** maps with walls, doors, lights, fog and floors, and tokens that see.

## How it fits together

- `site/` is the whole website. There is no build step.
  - `rules.json` holds the rules text and tables, generated from the Obsidian notes.
  - `foes.json` holds the enemy stat blocks, from the same notes.
  - `foes.js` draws the enemy stat blocks, beside the map and in the combat tracker.
  - `plans.js` is the encounter planner, and the reminders about reinforcements while one is being played.
  - `rules.js` turns a saved sheet into numbers. `app.js` draws the screens and saves. `live.js` is the live table: dice, log, calls and combat.
- `supabase/migrations/` is the database. Row level security decides who can see what:
  - Players edit their own sheets. The Spy Master can read every sheet in their campaign, but not change them.
  - Agents belong to their player, with or without a campaign. They go back to the player if they leave or the campaign is deleted.
  - A Spy Master's premades are hidden from players until they're given out.
  - Teammates see only codename, skillset, level, HP and AC.
  - Notes can be read only by the player who wrote them.
- Agents built without logging in are kept in the browser's local storage (`dz-drafts`). They're copied to the player's account at their next login, then removed from the browser.
- At the live table, the database rolls the dice and writes the log. A player can roll only for their own agents.
  - Players never see AC, hidden DCs, private rolls, hidden enemies or enemy HP. Those sit in tables or rows only the Spy Master can read (`roll_secrets`, `call_secrets`, `foes`).
  - Attack rolls never say hit or miss. Players see a ruling only when the Spy Master sends it.
  - The bonus on a roll comes from the player's sheet and is spelled out in the log. The database doesn't recalculate it.
  - Browsers listen to one table, `live_pulse`, which says only that something changed. Then they ask for `table_state`. If that line drops, they ask every 4 seconds.
  - Enemies bleed in the database when a round ends. Each agent's own sheet takes its bleeding and remembers the last round it paid for.
- Maps: `map.js` is the screen and its tools, `grid.js` finds a printed grid and `vision.js` works out sight and movement.
  - The database has its own copy of the sight rules (`private.map_*`), so it only sends players the tokens their agents can see. Change one copy, change the other.
  - Players' browsers do get the floor plan of the map on the table. Secret doors, notes, drafts and unseen tokens are never sent.
  - Pictures sit in a private storage bucket called `maps`.
- The key in `site/config.js` is Supabase's publishable key, which is meant to be public. Never commit a secret key or the database password.

## After changing the rules in Obsidian

    python3 tools/build_rules.py "<vault>/Double Zeros/Gameplay" site/rules.json

## Tests

    node --test tests/*.mjs

`supabase/tests/` checks the security rules on a plain Postgres: load `local_auth_stub.sql`, then the migrations in order, then `security.sql`. Do the same on another fresh database each for `live.sql`, `maps.sql`, `stat_blocks.sql` and `setups.sql`.

## Not covered yet

Multiclassing with Continued Learning.
