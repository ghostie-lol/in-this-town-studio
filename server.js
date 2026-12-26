const http = require("node:http");
const fs = require("node:fs");
const path = require("node:path");

const PORT = Number(process.env.PORT || 3000);
const HOST = process.env.HOST || "0.0.0.0";
const NEXORIN_KEY = process.env.NEXORIN_API_KEY;
const NEXORIN_BASE = (process.env.NEXORIN_API_BASE || "https://ai.nexorin.xyz/v1").replace(/\/$/, "");
const NEXORIN_MODEL = process.env.NEXORIN_SCRIPT_MODEL || process.env.NEXORIN_MODEL || "claude-sonnet-5-5";
const LEONARDO_KEY = process.env.LEONARDO_API_KEY;
const LEONARDO_MODEL = process.env.LEONARDO_VIDEO_MODEL || "veo-3.1-fast-generate-001";
const ALLOWED_ORIGINS = (process.env.ALLOWED_ORIGINS || "http://localhost:3000,http://127.0.0.1:3000,https://ghostie-lol.github.io").split(",").map(v => v.trim()).filter(Boolean);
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
  const now = Date.now(), bucket = rateBuckets.get(ip) || { start: now, count: 0 };
  if (now - bucket.start > 60_000) { bucket.start = now; bucket.count = 0; }
  bucket.count++; rateBuckets.set(ip, bucket); return bucket.count <= 5;
}
async function readJson(req) {
  let body = "";
  for await (const chunk of req) { body += chunk; if (body.length > 20_000) throw new Error("Request body is too large"); }
  return JSON.parse(body || "{}");
}
async function providerFetch(url, key, options = {}) {
  const response = await fetch(url, { ...options, headers: { Authorization: `Bearer ${key}`, accept:"application/json", ...(options.headers || {}) }, signal: AbortSignal.timeout(60_000) });
  const raw = await response.text(); let data;
  try { data = JSON.parse(raw); } catch { data = { error: raw.slice(0,500) }; }
  if (!response.ok) {
    const message = data?.error?.message || data?.error || data?.message || `Provider returned HTTP ${response.status}`;
    const err = new Error(typeof message === "string" ? message : JSON.stringify(message)); err.status = response.status; throw err;
  }
  return data;
}
const safeId = value => typeof value === "string" && /^[a-zA-Z0-9_-]{4,200}$/.test(value);
const mime = { ".html":"text/html; charset=utf-8", ".css":"text/css; charset=utf-8", ".js":"text/javascript; charset=utf-8", ".json":"application/json; charset=utf-8", ".png":"image/png", ".svg":"image/svg+xml", ".ico":"image/x-icon" };

const server = http.createServer(async (req, res) => {
  cors(req,res);
  if (req.method === "OPTIONS") { res.writeHead(204); return res.end(); }
  const url = new URL(req.url, `http://${req.headers.host || "localhost"}`);

  if (url.pathname === "/api/health" && req.method === "GET")
    return send(res,200,{ok:true,scriptConfigured:Boolean(NEXORIN_KEY),videoConfigured:Boolean(LEONARDO_KEY),scriptModel:NEXORIN_MODEL,videoModel:LEONARDO_MODEL});

  if (url.pathname === "/api/script" && req.method === "POST") {
    if (!NEXORIN_KEY) return send(res,503,{error:"Script writing is not configured. Add NEXORIN_API_KEY in the backend runtime variables."});
    if (!rateLimit(req)) return send(res,429,{error:"Too many requests. Please wait a minute and try again."});
    try {
      const body = await readJson(req), prompt = typeof body.prompt === "string" ? body.prompt.trim() : "";
      if (prompt.length < 8 || prompt.length > 3000) return send(res,400,{error:"Story idea must be between 8 and 3,000 characters."});
      const result = await providerFetch(`${NEXORIN_BASE}/chat/completions`,NEXORIN_KEY,{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({model:NEXORIN_MODEL,messages:[{role:"system",content:"You are a creative screenwriter for short, family-friendly Roblox-inspired town videos. Write an original production-ready script with a title, cast, and numbered scenes. For each scene include location, visual action, dialogue, and camera direction. Keep it age-appropriate and concise."},{role:"user",content:prompt}],temperature:0.8})});
      const script = result.choices?.[0]?.message?.content?.trim();
      if (!script) return send(res,502,{error:"DeepSeek returned an empty script."});
      return send(res,200,{script,model:NEXORIN_MODEL,provider:"Nexorin"});
    } catch(error) { console.error("[Nexorin script]",error.message); return send(res,error.status && error.status < 500 ? error.status : 502,{error:error.message || "Could not create script."}); }
  }

  if (url.pathname === "/api/generate" && req.method === "POST") {
    if (!LEONARDO_KEY) return send(res,503,{error:"Video generation is not configured. Add LEONARDO_API_KEY to the backend runtime variables."});
    if (!rateLimit(req)) return send(res,429,{error:"Too many requests. Please wait a minute and try again."});
    try {
      const body = await readJson(req), prompt = typeof body.prompt === "string" ? body.prompt.trim() : "";
      if (prompt.length < 8 || prompt.length > 9000) return send(res,400,{error:"Video prompt must be between 8 and 9,000 characters."});
      const seconds = [4,6,8].includes(Number(body.seconds)) ? Number(body.seconds) : 8;
      const dimensions = body.aspect_ratio === "9:16" ? {width:720,height:1280} : {width:1280,height:720};
      const result = await providerFetch("https://cloud.leonardo.ai/api/rest/v2/generations",LEONARDO_KEY,{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({model:LEONARDO_MODEL,public:false,parameters:{prompt,duration:seconds,motion_has_audio:false,quantity:1,...dimensions}})});
      const generationId = result.generationId || result.generation_id || result.generations?.[0]?.id;
      if (!generationId) return send(res,502,{error:"Leonardo did not return a generation ID.",details:result});
      return send(res,202,{generationId,model:LEONARDO_MODEL,status:"queued"});
    } catch(error) { console.error("[Leonardo create]",error.message); return send(res,error.status && error.status < 500 ? error.status : 502,{error:error.message || "Could not start video generation."}); }
  }

  const match = url.pathname.match(/^\/api\/videos\/([^/]+)$/);
  if (match && req.method === "GET") {
    if (!LEONARDO_KEY) return send(res,503,{error:"Video generation is not configured. Add LEONARDO_API_KEY to the backend runtime variables."});
    const id = decodeURIComponent(match[1]); if (!safeId(id)) return send(res,400,{error:"Invalid generation ID."});
    try { const result = await providerFetch(`https://cloud.leonardo.ai/api/rest/v1/generations/${encodeURIComponent(id)}`,LEONARDO_KEY); return send(res,200,result); }
    catch(error) { console.error("[Leonardo poll]",error.message); return send(res,error.status && error.status < 500 ? error.status : 502,{error:error.message || "Could not check video status."}); }
  }

  if (req.method !== "GET" && req.method !== "HEAD") return send(res,405,{error:"Method not allowed."});
  let filePath = path.join(__dirname,"index.html");
  if (url.pathname !== "/") { const requested = path.resolve(__dirname,"."+decodeURIComponent(url.pathname)); if (!requested.startsWith(__dirname + path.sep)) return send(res,403,{error:"Forbidden."}); filePath = requested; }
  fs.readFile(filePath,(error,content)=>{ if(error)return send(res,404,{error:"Not found."}); res.writeHead(200,{"Content-Type":mime[path.extname(filePath)]||"application/octet-stream","X-Content-Type-Options":"nosniff"}); res.end(req.method==="HEAD"?undefined:content); });
});
server.listen(PORT,HOST,()=>console.log(`In This Town Studio backend listening on ${HOST}:${PORT}`));
