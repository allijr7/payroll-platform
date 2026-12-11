import 'server-only'

// Read on the server only. The browser never talks to the API directly.
export const API_URL = (process.env.API_URL ?? 'http://localhost:4000').replace(/\/$/, '')
