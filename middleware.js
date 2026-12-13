// game canonical front: vercel middleware asking the
// ssr/budget layer for the prod/dev mode per request (oz
// dec 13 2026, middleware pattern for all new projects;
// contract in deploy-budget docs/toggle.md).
//
// static project: prod mode = pass through, the vercel
// static surface serves as always. dev mode = detour
// page/asset requests to the ssr router, which fetches
// the preview origin (game.preview.casuconsulto.click),
// injects the "(under development)" badge, strips
// noindex, and sets x-served-from. /assets/fonts/* stays
// vercel static in both modes (trackist pattern); font
// changes do not toggle.
// visitor override: ?env=preview|prod|clear (dev and
// development alias preview, oz dec 13 2026; cookie always
// stores canonical preview), cookie casu-env-game,
// precedence query > cookie > switch. fail-open: any
// error -> prod.

const SLUG = "game";
const MODE_URL =
  "https://api.casuconsulto.click/budget/switch/" + SLUG + "/mode";
const ROUTER = "https://api.casuconsulto.click/ssr/" + SLUG;

export default async function middleware(request) {
  const url = new URL(request.url);
  const rawEnv = url.searchParams.get("env");
  const env = rawEnv === "dev" || rawEnv === "development"
    ? "preview" : rawEnv;
  const cookieName = "casu-env-" + SLUG;
  let mode = null;
  let source = "switch";
  let setCookie = null;

  if (env === "preview" || env === "prod") {
    mode = env;
    source = "query";
    setCookie =
      cookieName + "=" + env +
      "; Max-Age=2592000; Path=/; SameSite=Lax";
  } else if (env === "clear") {
    setCookie = cookieName + "=; Max-Age=0; Path=/; SameSite=Lax";
  } else {
    const cookie = (request.headers.get("cookie") || "")
      .split(";")
      .map((part) => part.trim())
      .find((part) => part.startsWith(cookieName + "="));
    const raw = cookie ? cookie.slice(cookieName.length + 1) : null;
    const value = raw === "dev" || raw === "development"
      ? "preview" : raw;
    if (value === "preview" || value === "prod") {
      mode = value;
      source = "cookie";
    }
  }

  if (!mode) {
    try {
      const resp = await fetch(MODE_URL, { cache: "no-store" });
      if (resp.ok) mode = (await resp.json()).mode;
    } catch (err) {
      mode = null; // fail open to prod
    }
  }

  if (mode !== "preview") {
    const headers = {
      "x-middleware-next": "1",
      "x-served-from": "prod",
      "x-env-source": source,
    };
    if (setCookie) headers["set-cookie"] = setCookie;
    return new Response(null, { headers });
  }

  const target = ROUTER + url.pathname + url.search;
  const headers = {
    "x-middleware-rewrite": target,
    "x-env-source": source,
  };
  if (setCookie) headers["set-cookie"] = setCookie;
  return new Response(null, { headers });
}

export const config = {
  matcher: [
    "/",
    "/index.html",
    "/assets/style.css",
    "/assets/themes-game.css",
    "/assets/casu-theme.js",
    "/assets/core.js",
    "/assets/game.js",
  ],
};
