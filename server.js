const http = require("node:http");
const fs = require("node:fs");
const path = require("node:path");

const PORT = Number(process.env.PORT || 3000);
const HOST = process.env.HOST || "0.0.0.0";
const API_KEY = process.env.AGNES_API_KEY;
const AGNES_BASE = (process.env.AGNES_API_BASE || "https://apihub.agnes-ai.com").replace(/\/$/, "");
const MODEL = process.env.AGNES_VIDEO_MODEL || "agnes-video-2.5-flash";
const ALLOWED_ORIGINS = (process.env.ALLOWED_ORIGINS || "http://localhost:3000,http://127.0.0.1:3000,https://ghostie-lol.github.io")
  .split(",").map(v => v.trim()).filter(Boolean);
const rateBuckets = new Map();

function send(res, status, data, headers = {}) {
  res.writeHead(status, { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store", ...headers });
  res.end(JSON.stringify(data));
}
function cors(req, res) {
  const origin = req.headers.origin;
  if (origin && (ALLOWED_ORIGINS.includes("*") || ALLOWED_ORIGINS.includes(origin))) {
    res.setHeader("Access-Control-Allow-Origin", ALLOWED_ORIGINS.includes("*") ? "*" : origin);
    res.setHeader("Vary", "Origin");
  }
  res.setHeader("Access-Control-Allow-Methods", "GET,POST,OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type");
}
function rateLimit(req) {
  const ip = req.headers["x-forwarded-for"]?.split(",")[0]?.trim() || req.socket.remoteAddress || "unknown";
  const now = Date.now();
  const bucket = rateBuckets.get(ip) || { start: now, count: 0 };
  if (now - bucket.start > 60_000) { bucket.start = now; bucket.count = 0; }
  bucket.count++;
  rateBuckets.set(ip, bucket);
  return bucket.count <= 5;
}
async function readJson(req) {
  let body = "";
  for await (const chunk of req) {
    body += chunk;
    if (body.length > 20_000) throw new Error("Request body is too large");
  }
  return JSON.parse(body || "{}");
}
async function agnesFetch(url, options = {}) {
  const response = await fetch(url, {
    ...options,
    headers: { Authorization: `Bearer ${API_KEY}`, ...(options.headers || {}) },
    signal: AbortSignal.timeout(30_000)
  });
  const raw = await response.text();
  let data;
  try { data = JSON.parse(raw); } catch { data = { error: raw.slice(0, 500) }; }
  if (!response.ok) {
    const message = data?.error?.message || data?.error || data?.message || `Agnes returned HTTP ${response.status}`;
    const err = new Error(typeof message === "string" ? message : JSON.stringify(message));
    err.status = response.status;
    throw err;
  }
  return data;
}
function safeVideoId(value) {
  return typeof value === "string" && /^[a-zA-Z0-9_-]{4,200}$/.test(value);
}
const mime = { ".html":"text/html; charset=utf-8", ".css":"text/css; charset=utf-8", ".js":"text/javascript; charset=utf-8", ".json":"application/json; charset=utf-8", ".png":"image/png", ".svg":"image/svg+xml", ".ico":"image/x-icon" };

const server = http.createServer(async (req, res) => {
  cors(req, res);
  if (req.method === "OPTIONS") { res.writeHead(204); return res.end(); }
  const url = new URL(req.url, `http://${req.headers.host || "localhost"}`);

  if (url.pathname === "/api/health" && req.method === "GET") {
    return send(res, 200, { ok: true, provider: "Agnes", model: MODEL, configured: Boolean(API_KEY) });
  }

  if (url.pathname === "/api/generate" && req.method === "POST") {
    if (!API_KEY) return send(res, 503, { error: "Video generation is not configured on the server yet." });
    if (!rateLimit(req)) return send(res, 429, { error: "Too many requests. Please wait a minute and try again." });
    try {
      const body = await readJson(req);
      const prompt = typeof body.prompt === "string" ? body.prompt.trim() : "";
      if (prompt.length < 8 || prompt.length > 2000) return send(res, 400, { error: "Prompt must be between 8 and 2,000 characters." });
      const seconds = Number(body.seconds || 5);
      if (!Number.isInteger(seconds) || seconds < 4 || seconds > 12) return send(res, 400, { error: "Clip length must be between 4 and 12 seconds." });
      const aspect = ["16:9","9:16","1:1","4:3","3:4","21:9"].includes(body.aspect_ratio) ? body.aspect_ratio : "16:9";
      const result = await agnesFetch(`${AGNES_BASE}/v1/videos`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ model: MODEL, prompt, mode: "text", seconds, size: "720P", aspect_ratio: aspect })
      });
      const videoId = result.video_id || result.id || result.task_id;
      if (!videoId) return send(res, 502, { error: "Agnes did not return a video job ID.", details: result });
      return send(res, 202, { video_id: videoId, model: MODEL, status: result.status || "queued", message: "Video job created." });
    } catch (error) {
      console.error("[Agnes create]", error.message);
      return send(res, error.status && error.status < 500 ? error.status : 502, { error: error.message || "Could not start video generation." });
    }
  }

  const match = url.pathname.match(/^\/api\/videos\/([^/]+)$/);
  if (match && req.method === "GET") {
    if (!API_KEY) return send(res, 503, { error: "Video generation is not configured on the server yet." });
    const videoId = decodeURIComponent(match[1]);
    if (!safeVideoId(videoId)) return send(res, 400, { error: "Invalid video ID." });
    try {
      const query = new URLSearchParams({ video_id: videoId, model_name: MODEL });
      const result = await agnesFetch(`${AGNES_BASE}/agnesapi?${query.toString()}`);
      return send(res, 200, result);
    } catch (error) {
      console.error("[Agnes poll]", error.message);
      return send(res, error.status && error.status < 500 ? error.status : 502, { error: error.message || "Could not check video status." });
    }
  }

  if (req.method !== "GET" && req.method !== "HEAD") return send(res, 405, { error: "Method not allowed." });
  let filePath = path.join(__dirname, "index.html");
  if (url.pathname !== "/") {
    const requested = path.resolve(__dirname, "." + decodeURIComponent(url.pathname));
    if (!requested.startsWith(__dirname + path.sep)) return send(res, 403, { error: "Forbidden." });
    filePath = requested;
  }
  fs.readFile(filePath, (error, content) => {
    if (error) return send(res, 404, { error: "Not found." });
    res.writeHead(200, { "Content-Type": mime[path.extname(filePath)] || "application/octet-stream", "X-Content-Type-Options": "nosniff" });
    res.end(req.method === "HEAD" ? undefined : content);
  });
});

server.listen(PORT, HOST, () => console.log(`In This Town Studio backend listening on ${HOST}:${PORT}`));
