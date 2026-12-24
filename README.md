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

## The browser game

`site/game/` is a co-op mission for one to four players, at `/game`. The table's own pages don't use it or link to it.

- `sim.js` moves people, `mission.js` runs the guards and the job, `fight.js` the rounds, `things.js` and `improvise.js` what you can do with objects. `abilities.js` has each skillset's features, and `party.js` puts several agents in one house, with two guards for each player. None of them touch the page, so tests can run them.
- `vision.js`, `alarm.js` and `rules.js` are the table's own files, shared.
- One player's browser (the host) runs the mission. `sync.js` packs up what changed and `net.js` sends it about six times a second over a private Realtime channel. If the host disappears, the next player's browser takes over.
- Because a player's browser is the referee, a player could cheat with developer tools. That's a choice: it's for friends.
- `plan.js` is Briefing and Planning: truthful questions, the plan and its +2, and contingencies, with budgets from `alarm.js`. `planroom.js` is Harker's conversation and the folder on her desk. What she says is in `LINES`, in `plan.js`.
- `starters.json` holds six ready-made agents, one for each skillset.
- `station.js` is everything between missions: medals, cash, training, unlocks, loadouts, captures and the debrief. `base.js` draws it. It's saved in the player's own browser (`dz-station`), not in the database. Agents belong to the station, never to a tabletop sheet.
- `kit.js` lists every weapon, armor and gadget with the handbook's numbers, except that semi-auto pistols and SMGs roll 2d4 in the game. `night.js` shuffles the house from a seed, so every browser in a mission builds the same night.
- `game_missions` and `game_players` hold the codes, who joined and the last save. Missions untouched for 7 days are deleted when anyone starts a new one.
- For the Discord login to come straight back to the game, `https://<site>/game/` has to be in Supabase's list of redirect URLs.

## After changing the rules in Obsidian

    python3 tools/build_rules.py "<vault>/Double Zeros/Gameplay" site/rules.json

## Tests

    node --test tests/*.mjs

`supabase/tests/` checks the security rules on a plain Postgres: load `local_auth_stub.sql`, then the migrations in order, then `security.sql`. Do the same on another fresh database each for `live.sql`, `maps.sql`, `stat_blocks.sql` and `setups.sql`. For `game.sql`, load its Realtime stub before the migrations: `psql -v stub=1 -f game.sql`. The migrations need that stub for the other files too.

## Not covered yet

Multiclassing with Continued Learning.
