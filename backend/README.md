To install dependencies:
```sh
bun install
```

To run:
```sh
bun run dev
```

open http://localhost:3000

Environment variables (optional):

```
# Use OpenAI-backed generation when set; defaults to mock otherwise
OPENAI_API_KEY=sk-...

# Optional: override model (default: gpt-4o-mini)
LLM_MODEL=gpt-4o-mini

# Use Gemini-backed generation when set; defaults to mock otherwise (unless OPENAI is set)
GEMINI_API_KEY=AIza...

# Optional: override Gemini model (default: gemini-1.5-flash)
GEMINI_MODEL=gemini-1.5-pro

# Optional: force provider (mock|openai|gemini).
# If unset: picks 'openai' when OPENAI_API_KEY is set, else 'gemini' when GEMINI_API_KEY is set, else 'mock'
LLM_PROVIDER=gemini

# Output/token controls (both providers)
# Max output tokens the model can generate for a single response.
# Set higher (e.g., 4096 or 8192) if you see MAX_TOKENS with Gemini 2.5 models.
LLM_MAX_OUTPUT_TOKENS=4096

# Timeout in ms for LLM calls
LLM_TIMEOUT_MS=20000

# Page size safety cap for get_feed (server-side)
LLM_PAGE_SIZE_MAX=8

# CORS (restricts API to your frontend origin)
FRONTEND_ORIGIN=http://localhost:5173

# Simple per‑IP rate limiting for /api/llm/*
# max requests per window (defaults shown)
RL_MAX=60
# window in ms
RL_WINDOW_MS=60000

# Max JSON body size (bytes) for /api/llm/* requests
LLM_BODY_MAX=65536

# Read caching (in-memory, TTL in ms)
LLM_CACHE_TTL_MS=30000
```

Health check shows the active provider at `/api/health`.
