require("dotenv").config();
const express = require("express");
const cors = require("cors");
const fs = require("fs");
const path = require("path");
const { spawn } = require("child_process");
const crypto = require("crypto");

const app = express();
const PORT = Number(process.env.PORT || 8787);
const TOKEN = process.env.GATEWAY_TOKEN || "";
const ORIGIN = process.env.ALLOWED_ORIGIN || "";
const DATA_DIR = path.resolve(process.env.DATA_DIR || "./data");
const STREAM_DIR = path.join(DATA_DIR, "streams");
const DB_FILE = path.join(DATA_DIR, "cameras.json");
if (!TOKEN || TOKEN.length < 24) throw new Error("Set GATEWAY_TOKEN to a random secret of at least 24 characters.");
fs.mkdirSync(STREAM_DIR, { recursive: true });
app.use(cors({ origin: ORIGIN || false, allowedHeaders: ["Content-Type", "Authorization"], methods: ["GET","POST","DELETE","OPTIONS"] }));
app.use(express.json({ limit: "32kb" }));

let cameras = fs.existsSync(DB_FILE) ? JSON.parse(fs.readFileSync(DB_FILE, "utf8")) : [];
const children = new Map();
const audit = [];
function save() { fs.writeFileSync(DB_FILE, JSON.stringify(cameras, null, 2), { mode: 0o600 }); }
function log(event, id) {
  audit.unshift({ time: new Date().toISOString(), event, cameraId: id || null });
  if (audit.length > 200) audit.length = 200;
  fs.writeFileSync(path.join(DATA_DIR, "audit.json"), JSON.stringify(audit, null, 2), { mode: 0o600 });
}
function auth(req, res, next) {
  const supplied = (req.headers.authorization || "").replace(/^Bearer\s+/i, "");
  const queryToken = req.query.token || "";
  const candidate = supplied || queryToken;
  const a = Buffer.from(candidate), b = Buffer.from(TOKEN);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return res.status(401).json({ error: "Unauthorized" });
  next();
}
function publicCamera(c) { return { id:c.id, name:c.name, black:!!c.black, streaming:children.has(c.id) }; }
app.get("/health", auth, (_, res) => res.json({ ok:true, service:"sentinel-gateway" }));
app.use("/api", auth);
app.get("/api/cameras", (_, res) => res.json({ cameras:cameras.map(publicCamera) }));
app.get("/api/audit", (_, res) => res.json({ events:audit.slice(0,100) }));
app.post("/api/cameras", (req,res) => {
  const { name, rtspUrl } = req.body || {};
  if (typeof name !== "string" || !name.trim() || typeof rtspUrl !== "string" || !/^rtsps?:\/\//i.test(rtspUrl)) return res.status(400).json({error:"Valid camera name and RTSP URL are required"});
  if (cameras.length >= 128) return res.status(400).json({error:"Gateway camera limit reached"});
  const id = crypto.randomUUID();
  cameras.push({ id, name:name.trim().slice(0,60), rtspUrl, black:false });
  save(); log("camera-added", id);
  res.status(201).json({ camera:publicCamera(cameras[cameras.length-1]) });
});
app.post("/api/cameras/:id/start", (req,res) => {
  const c = cameras.find(x => x.id === req.params.id);
  if (!c) return res.status(404).json({error:"Camera not found"});
  if (children.has(c.id)) return res.json({ok:true, alreadyRunning:true});
  const dir = path.join(STREAM_DIR, c.id); fs.mkdirSync(dir, {recursive:true});
  for (const f of fs.readdirSync(dir)) fs.rmSync(path.join(dir,f), {force:true});
  const playlist = path.join(dir,"index.m3u8");
  const args = ["-hide_banner","-loglevel","warning","-rtsp_transport","tcp","-i",c.rtspUrl,"-map","0:v:0","-map","0:a:0?","-c:v","copy","-c:a","aac","-b:a","96k","-f","hls","-hls_time","2","-hls_list_size","6","-hls_flags","delete_segments+append_list","-hls_segment_filename",path.join(dir,"segment_%05d.ts"),playlist];
  const proc = spawn("ffmpeg", args, {stdio:["ignore","ignore","pipe"]});
  let errorText = "";
  proc.stderr.on("data", d => { errorText = (errorText + d.toString()).slice(-3000); });
  proc.on("error", () => { children.delete(c.id); log("stream-process-error",c.id); });
  proc.on("exit", () => { children.delete(c.id); log("stream-stopped",c.id); });
  children.set(c.id, {proc, getError:()=>errorText});
  log("stream-start-requested",c.id);
  res.json({ok:true, message:"FFmpeg stream start requested"});
});
app.post("/api/cameras/:id/privacy-view", (req,res) => {
  const c = cameras.find(x => x.id === req.params.id);
  if (!c) return res.status(404).json({error:"Camera not found"});
  c.black = !!(req.body && req.body.black); save();
  log(c.black ? "viewer-black-enabled" : "viewer-restored", c.id);
  res.json({camera:publicCamera(c), note:"Viewer-only privacy overlay; NVR/HDD recordings are unchanged."});
});
app.delete("/api/cameras/:id", (req,res) => {
  const id = req.params.id, c = cameras.find(x=>x.id===id);
  if (!c) return res.status(404).json({error:"Camera not found"});
  const running = children.get(id); if (running) { running.proc.kill("SIGTERM"); children.delete(id); }
  cameras = cameras.filter(x=>x.id!==id); save(); log("camera-removed",id);
  res.json({ok:true});
});
app.use("/streams", auth, express.static(STREAM_DIR, { fallthrough:false, setHeaders:(res)=>res.setHeader("Cache-Control","no-store") }));
app.get("/", (_,res)=>res.json({service:"Sentinel CCTV Gateway", protected:true}));
app.listen(PORT,"0.0.0.0",()=>console.log(`Gateway listening on ${PORT}`));
process.on("SIGINT",()=>{ for(const x of children.values()) x.proc.kill("SIGTERM"); process.exit(0); });

