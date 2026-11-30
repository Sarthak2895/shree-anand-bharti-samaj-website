# Mallakhamb Competition Manager (integrated module)

Lives at **/mallakhamb** on the Shree Anand Bharti Samaj website.

- `client/`   React + Vite single-page app (built into `public/mallakhamb` by `npm run build`)
- `server/`   Express API using **Supabase (PostgreSQL)** (deployed separately; the website proxies `/mallakhamb-api/*` to it)
- `database/supabase_schema.sql`  the schema for Supabase (run once in the SQL Editor)
- `database/schema.sql` + `migrations/`  the original MySQL version, kept for reference only

## Database setup (Supabase)
1. Supabase Dashboard -> **SQL Editor** -> New query -> paste all of `database/supabase_schema.sql` -> **Run**.
   It creates a separate schema called `mallakhamb`, so it never touches the website's own tables.
   It also creates the admin user: `admin` / `admin123` (change it after first login).
2. Dashboard -> **Project Settings -> Database -> Connection string -> Session pooler**. Copy the URI.
3. `cd server && cp .env.example .env`, then paste the URI into `DATABASE_URL` and set `JWT_SECRET`.
4. `npm install && npm run dev` -> http://localhost:5000  (should print "Database connected successfully")

Use the **Session pooler** (port 5432) string. The direct connection is IPv6-only and fails on many hosts
(Railway, Render), and the Transaction pooler (port 6543) does not keep the `search_path` this app relies on.

## Local development
- API: `cd server && npm run dev`
- Website root: `npm run build:mallakhamb` once, then `npm run dev` -> http://localhost:3000/mallakhamb

## Production
- Host `server/` on any Node host (Render, Railway, VPS...). Vercel cannot run it.
- Set `DATABASE_URL`, `JWT_SECRET`, `NODE_ENV=production` on that host.
- Set `MALLAKHAMB_API_URL` on the website (Vercel env) to that server's URL.

See `DOCUMENTATION.md` for the full feature guide (written for the original MySQL version; features are unchanged).
