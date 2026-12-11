# AgentAudit

> **See what your AI agents do. Understand why. Stop them when they shouldn't.**

AgentAudit is an observability, governance, and runtime audit platform designed for autonomous AI agents and multi-agent systems.

---

## Tech Stack

- **Framework**: [Next.js 15](https://nextjs.org/) (App Router, React 19)
- **Language**: [TypeScript](https://www.typescriptlang.org/) (Strict Mode)
- **Styling**: [Tailwind CSS](https://tailwindcss.com/)
- **UI Components**: [shadcn/ui](https://ui.shadcn.com/) (Neutral theme, dark mode by default)
- **Database & ORM**: [Drizzle ORM](https://orm.drizzle.team/) + drizzle-kit with [@neondatabase/serverless](https://neon.tech/) driver
- **Code Quality**: ESLint + Prettier

---

## Project Structure

```
├── examples/
│   └── demo-agent/         # Example agent integrations
├── packages/
│   └── sdk/                # AgentAudit client SDK
├── src/
│   ├── app/                # Next.js App Router pages and layouts
│   │   ├── dashboard/      # Placeholder dashboard (Runs, Incidents, Approvals, Costs, Settings)
│   │   ├── globals.css     # Tailwind and theme design tokens
│   │   ├── layout.tsx      # Root layout
│   │   └── page.tsx        # Landing page
│   ├── components/         # Shared UI components
│   │   ├── ui/             # shadcn/ui components (Button, etc.)
│   │   └── sidebar.tsx     # Dashboard sidebar navigation
│   ├── db/                 # Drizzle database client and schema
│   │   ├── index.ts        # Neon serverless Drizzle client
│   │   └── schema.ts       # Database schema definitions
│   └── lib/                # Shared utilities
├── drizzle.config.ts       # Drizzle Kit configuration
├── .env.example            # Environment variables template
├── .env.local              # Local environment configuration
└── package.json
```

---

## Getting Started

### 1. Prerequisites

- Node.js 18.17+ or 20+ (tested on Node.js 23)
- npm, pnpm, or yarn
- Neon PostgreSQL database instance (or any compatible serverless Postgres)

### 2. Installation

Clone the repository and install dependencies:

```bash
git clone https://github.com/Subha1818/AgentAudit.git
cd AgentAudit
npm install
```

### 3. Environment Configuration

Copy the example environment file and provide your credentials:

```bash
cp .env.example .env.local
```

Required environment variables:

- `DATABASE_URL`: Connection string for your Neon serverless database
- `AUTH_SECRET`: Secret key for authentication session signing
- `AUTH_GOOGLE_ID`: Google OAuth client ID (for upcoming auth)
- `AUTH_GOOGLE_SECRET`: Google OAuth client secret (for upcoming auth)

Optional AI Investigator environment variables (server-only, OpenAI-compatible):

- `INVESTIGATOR_AUTO`: Set to `"true"` to automatically investigate new critical incidents in the background after ingestion (default: `"false"`; manual "Run investigation" always works)
- `INVESTIGATOR_BASE_URL`: Base URL for primary LLM (default: `http://127.0.0.1:11434/v1` for local Ollama)
- `INVESTIGATOR_API_KEY`: API key for primary LLM (default: `ollama`)
- `INVESTIGATOR_MODEL`: Model name for primary LLM (default: `llama3.2`)
- `INVESTIGATOR_FALLBACK_BASE_URL`: Optional fallback base URL
- `INVESTIGATOR_FALLBACK_API_KEY`: Optional fallback API key
- `INVESTIGATOR_FALLBACK_MODEL`: Optional fallback model name

Example using Gemini as primary or fallback:

```env
INVESTIGATOR_FALLBACK_BASE_URL=https://generativelanguage.googleapis.com/v1beta/openai/
INVESTIGATOR_FALLBACK_API_KEY=your-gemini-api-key
INVESTIGATOR_FALLBACK_MODEL=gemini-3.8-flash
```

### 4. Running the Development Server

Start the Next.js development server:

```bash
npm run dev
```

Open [http://localhost:3000](http://localhost:3000) in your browser.

- Landing page: [http://localhost:3000/](http://localhost:3000/)
- Dashboard: [http://localhost:3000/dashboard](http://localhost:3000/dashboard)
  - Runs: `/dashboard/runs`
  - Incidents: `/dashboard/incidents`
  - Approvals: `/dashboard/approvals`
  - Costs: `/dashboard/costs`
  - Settings: `/dashboard/settings`

### 5. Database Commands (Drizzle)

- Generate migrations:
  ```bash
  npm run db:generate
  ```
- Push schema directly to database:
  ```bash
  npm run db:push
  ```
- Open Drizzle Studio:
  ```bash
  npm run db:studio
  ```

### 6. Linting & Formatting

- Lint check:
  ```bash
  npm run lint
  ```
- Format code with Prettier:
  ```bash
  npm run format
  ```

---

## Deployment (Vercel + Neon + Google OAuth)

1. **Database (Neon):** Create a Neon PostgreSQL database and copy the pooled connection string (`DATABASE_URL`). Push the schema from your local machine:
   ```bash
   npm run db:push
   ```
2. **Google OAuth:** In Google Cloud Console → APIs & Services → Credentials, create an OAuth 2.0 Client ID (Web application) and add the authorized redirect URI:
   ```text
   https://<your-vercel-domain>/api/auth/callback/google
   ```
3. **Deploy to Vercel:** Import the repository in Vercel. Leave the build command as `npm run build` (it works cleanly from `npm ci && npm run build` without building `packages/sdk`).
4. **Environment Variables on Vercel:**
   - `DATABASE_URL` — Neon Postgres connection string
   - `AUTH_SECRET` — random 32+ byte secret (`openssl rand -base64 32`)
   - `AUTH_GOOGLE_ID` — Google OAuth client ID
   - `AUTH_GOOGLE_SECRET` — Google OAuth client secret
   - `INVESTIGATOR_BASE_URL` — e.g. `https://generativelanguage.googleapis.com/v1beta/openai/`
   - `INVESTIGATOR_API_KEY` — Gemini API key from Google AI Studio
   - `INVESTIGATOR_MODEL` — e.g. `gemini-3.8-flash`
   - `INVESTIGATOR_AUTO` — `false` (default; keeps manual "Run investigation" enabled without burning quota on ingest)
   - Leave `INVESTIGATOR_FALLBACK_*` **unset** on Vercel because local Ollama (`127.0.0.1:11434`) is not reachable from Vercel's serverless runtime.
5. **Billing Warning:** Never enable billing on your free-tier Gemini API key in Google AI Studio so you cannot incur unexpected charges.
6. **Health Check:** Verify `GET https://<your-vercel-domain>/api/health` returns `{"ok":true,"db":true,"time":"..."}`.
