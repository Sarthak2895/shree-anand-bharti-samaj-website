// Runs the Mallakhamb Express API inside the website, so on Vercel no separate API
// host is needed: the data lives in Supabase and the API runs as a Vercel function.
//
// The browser calls /mallakhamb-api/<route>; next.config.ts rewrites that to
// /api/mallakhamb/<route>, and this handler passes it to Express as /api/<route>.
import type { NextApiRequest, NextApiResponse } from "next";

// eslint-disable-next-line @typescript-eslint/no-require-imports
const app = require("../../../mallakhamb/server/src/app");

export const config = {
  api: {
    bodyParser: false, // Express parses the body itself
    externalResolver: true, // Express sends the response
  },
  maxDuration: 30,
};

export default function handler(req: NextApiRequest, res: NextApiResponse) {
  const segments = ([] as string[]).concat(req.query.path ?? []);
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(req.query)) {
    if (key === "path" || value === undefined) continue;
    for (const v of ([] as string[]).concat(value)) params.append(key, v);
  }
  const qs = params.toString();
  req.url = `/api/${segments.map(encodeURIComponent).join("/")}${qs ? `?${qs}` : ""}`;
  return new Promise<void>((resolve) => {
    res.on("finish", resolve);
    res.on("close", resolve);
    app(req, res);
  });
}
