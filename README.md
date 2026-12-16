# Steam Replay Guesser

Friends put their Steam Replay "You are what you Play" spider graphs in a pot, then guess whose is whose.

- **Collect (days):** everyone opens the invite link, logs in with Discord, links their Steam profile (name and avatar
  are pulled in) and brings their own graph: imported from their public Steam Replay, or from a screenshot if it isn't
  public. A live roster shows who has joined and whose graph is mapped. Nobody sees anyone else's graph before the game.
- **Start** (host, manual) locks submissions and shuffles the graphs to anonymous letters.
- **Guess** at your own pace, then the host **reveals**. Copy results to Discord as text or an image.

## How graphs are read
`https://store.steampowered.com/replay/<steamid64>/<year>` embeds the data as JSON in the page
(`tag_stats` + a tag-name map). `src/lib/steam-replay-parse.ts` parses it (fixture-tested). Private replays
redirect to Steam's login and are reported as "no public replay". Steam rate-limits bursts from one IP
(429/403 for several minutes), so fetches are paced (`src/lib/server/steam.ts`) and cached in SQLite.

## Develop
    cp .env.example .env      # fill in STEAM_API_KEY at least
    npm install
    DEV_LOGIN=1 npm run dev   # /auth/dev?name=Alice logs in without Discord
    npm test && npm run check

Env: `STEAM_API_KEY` (profile names/avatars, vanity URLs), `DISCORD_APP_ID/SECRET` (or `DISCORD_CLIENT_ID/SECRET`) + redirect `{ORIGIN}/auth/discord/callback`,
optional `ALLOWED_GUILD_ID` (restrict to one Discord server), optional `ANTHROPIC_API_KEY`
(+ `ANTHROPIC_MODEL`) to enable screenshot upload.
The Replay years offered are in `src/lib/replay-years.ts`.

## Deploy
`docker-compose.yml` is written for the Portainer + Traefik host (`steam-replay.amongthefence.com`,
data in `/var/config/steam-replay-guesser`). Needs a DNS record for the hostname and the Discord redirect URI added.
