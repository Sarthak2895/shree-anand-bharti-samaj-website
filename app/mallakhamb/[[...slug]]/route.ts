import { readFile } from "node:fs/promises";
import path from "node:path";

export const dynamic = "force-dynamic";

// Serves the Mallakhamb single-page app for /mallakhamb and any client-side route
// (e.g. /mallakhamb/login). Real files such as /mallakhamb/assets/*.js are served
// directly from public/mallakhamb by Next.js before this handler runs.
export async function GET() {
  try {
    const html = await readFile(path.join(process.cwd(), "public", "mallakhamb", "index.html"), "utf8");
    return new Response(html, { headers: { "content-type": "text/html; charset=utf-8" } });
  } catch {
    return new Response(
      "Mallakhamb app is not built yet. Run `npm run build:mallakhamb` in the website folder, then refresh.",
      { status: 503, headers: { "content-type": "text/plain; charset=utf-8" } },
    );
  }
}
