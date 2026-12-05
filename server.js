const http = require("http");
const url = require("url");

const PORT = process.env.PORT || 8766;
const MIRRORS = [
  "https://tamilyogi.cafe",
  "https://tamilyogi.love",
  "https://tamilyogi.city",
  "https://tamilyogi.plus",
  "https://tamilyogi.vip",
  "https://tamilyogi.me",
  "https://tamilyogi.cc",
  "https://tamilyogi.fm"
];

let activeDomain = null;
let lastChecked = 0;

async function fetchText(targetUrl, timeoutMs = 8000) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetch(targetUrl, {
      signal: ctrl.signal,
      headers: {
        "User-Agent": "Mozilla/5.0 (Linux; Android 13) AppleWebKit/537.36 Chrome/120.0.0.0 Mobile Safari/537.36"
      },
      redirect: "follow"
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return await res.text();
  } finally {
    clearTimeout(timer);
  }
}

async function resolveActiveDomain(force = false) {
  if (!force && activeDomain && Date.now() - lastChecked < 30 * 60 * 1000) {
    return activeDomain;
  }
  for (const m of MIRRORS) {
    try {
      const html = await fetchText(m, 5000);
      if (html && html.length > 500) {
        activeDomain = m;
        lastChecked = Date.now();
        console.log(`[+] Active TamilYogi domain: ${activeDomain}`);
        return activeDomain;
      }
    } catch (_) {}
  }
  return activeDomain || MIRRORS[0];
}

function sendJson(res, data, status = 200) {
  const body = JSON.stringify(data);
  res.writeHead(status, {
    "Content-Type": "application/json",
    "Access-Control-Allow-Origin": "*"
  });
  res.end(body);
}

const server = http.createServer(async (req, res) => {
  const parsed = url.parse(req.url, true);
  const path = parsed.pathname;

  if (path === "/health") {
    const dom = await resolveActiveDomain();
    return sendJson(res, { status: "ok", activeDomain: dom });
  }

  if (path === "/search") {
    const q = (parsed.query.q || "").trim();
    if (!q) return sendJson(res, { results: [] });
    try {
      const dom = await resolveActiveDomain();
      const html = await fetchText(`${dom}/?s=${encodeURIComponent(q)}`);
      const matches = [];
      const re = /<a[^>]+href="(https?:\/\/[^"]+)"[^>]*>([^<]{3,120})<\/a>/gi;
      let m;
      while ((m = re.exec(html)) !== null && matches.length < 15) {
        const href = m[1], text = m[2].trim();
        if (!href.includes("/category/") && !href.includes("/tag/") && !href.includes("/page/") && text.toLowerCase().includes(q.toLowerCase())) {
          matches.push({ title: text, url: href });
        }
      }
      return sendJson(res, { domain: dom, results: matches });
    } catch (e) {
      activeDomain = null;
      return sendJson(res, { error: e.message, results: [] }, 500);
    }
  }

  if (path === "/resolve") {
    const target = (parsed.query.url || "").trim();
    if (!target) return sendJson(res, { streams: [] });
    try {
      const html = await fetchText(target);
      const streams = [];
      const iframeRe = /<iframe[^>]+src="(https?:\/\/[^"]+)"/gi;
      let m;
      while ((m = iframeRe.exec(html)) !== null) {
        streams.push({ type: "embed", url: m[1] });
      }
      const mp4Re = /(https?:\/\/[^"'\s]+\.(?:mp4|m3u8)[^"'\s]*)/gi;
      while ((m = mp4Re.exec(html)) !== null) {
        streams.push({ type: "direct", url: m[1] });
      }
      return sendJson(res, { streams });
    } catch (e) {
      return sendJson(res, { error: e.message, streams: [] }, 500);
    }
  }

  sendJson(res, { error: "Not found" }, 404);
});

server.listen(PORT, "0.0.0.0", () => {
  console.log(`[*] TamilYogi Relay listening on port ${PORT}`);
  resolveActiveDomain();
});
