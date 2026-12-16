/** Discord OAuth credentials. Accepts DISCORD_APP_* (shared with the other bots) or DISCORD_CLIENT_*. */
export const discordClientId = () => process.env.DISCORD_CLIENT_ID || process.env.DISCORD_APP_ID || '';
export const discordClientSecret = () => process.env.DISCORD_CLIENT_SECRET || process.env.DISCORD_APP_SECRET || '';
