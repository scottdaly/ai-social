import { Hono } from 'hono'
import { cors } from 'hono/cors'

import { registerLlmRoutes } from './routes/llm'
import { registerAuthRoutes } from './routes/auth'
import { registerUploadRoutes } from './routes/upload'
import { registerDebugRoutes } from './routes/debug'
import { rateLimit } from './middleware/rateLimit'

const app = new Hono()
// Restrictive CORS aligned with FRONTEND_ORIGIN
const FRONTEND_ORIGIN = Bun.env.FRONTEND_ORIGIN || 'http://localhost:5173'
app.use('*', cors({
  origin: (origin) => {
    if (!origin) return FRONTEND_ORIGIN
    return origin === FRONTEND_ORIGIN ? origin : ''
  },
  credentials: true,
  allowMethods: ['GET','POST','OPTIONS'],
  allowHeaders: ['Content-Type','X-CSRF-Nonce','X-CSRF-Token'],
}))

app.get('/api/health', (c) => {
  const provider = (
    Bun.env.LLM_PROVIDER ||
    (Bun.env.OPENAI_API_KEY ? 'openai' : (Bun.env.GEMINI_API_KEY ? 'gemini' : 'mock'))
  ).toLowerCase()
  return c.json({ ok: true, provider, uptime: process.uptime() })
})

// LLM-simulated API
app.use('/api/llm/*', rateLimit({ windowMs: Number(Bun.env.RL_WINDOW_MS || 60_000), max: Number(Bun.env.RL_MAX || 60) }))
registerLlmRoutes(app)

// Auth (Google OAuth + sessions)
registerAuthRoutes(app)

// Uploads (R2 integration)
registerUploadRoutes(app)

// Debug-only routes (whoami, sessions)
registerDebugRoutes(app)

export default app
