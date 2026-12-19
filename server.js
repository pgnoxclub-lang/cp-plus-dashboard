"use strict";
require("dotenv").config();
const express=require("express"), helmet=require("helmet"), rateLimit=require("express-rate-limit");
const fs=require("fs"), path=require("path"), crypto=require("crypto"), {spawn}=require("child_process");
const app=express(), PORT=Number(process.env.PORT||3000), USER=process.env.DASHBOARD_USER||"", PASS=process.env.DASHBOARD_PASSWORD||"";
if(!USER||PASS.length<16||PASS.includes("REPLACE_WITH")){console.error("Set dashboard credentials in .env (password 16+ characters).");process.exit(1);}
const ROOT=__dirname, PUBLIC=path.join(ROOT,"public"), LIVE=path.join(PUBLIC,"live");
const PRIV=path.join(ROOT,"privacy-recordings"), LOG=path.join(ROOT,"logs");
[ LIVE, PRIV, LOG ].forEach(p=>fs.mkdirSync(p,{recursive:true}));
const W=Number(process.env.VIDEO_WIDTH||1280), H=Number(process.env.VIDEO_HEIGHT||720), FPS=Number(process.env.VIDEO_FPS||15);
const SEG=Math.max(60,Number(process.env.PRIVACY_SEGMENT_SECONDS||300));
const cams=[1,2,3,4].map(n=>({id:`cam${n}`,name:`Camera ${n}`,url:process.env[`NVR_CAM${n}_RTSP`]||""}));
const live=new Map(), privacyRec=new Map(), privacy=Object.fromEntries(cams.map(c=>[c.id,false])), stream=Object.fromEntries(cams.map(c=>[c.id,"not-started"]));
function audit(event,details={}){fs.appendFileSync(path.join(LOG,"audit.jsonl"),JSON.stringify({time:new Date().toISOString(),event,details})+"\n");}
function same(a,b){const x=Buffer.from(String(a)),y=Buffer.from(String(b));return x.length===y.length&&crypto.timingSafeEqual(x,y);}
function auth(req,res,next){const h=(req.headers.authorization||"").split(" ");if(h[0]==="Basic"&&h[1]){try{const d=Buffer.from(h[1],"base64").toString(),i=d.indexOf(":");if(i>=0&&same(d.slice(0,i),USER)&&same(d.slice(i+1),PASS))return next();}catch{}}res.set("WWW-Authenticate",'Basic realm="CCTV Dashboard"');res.status(401).send("Login required");}
app.disable("x-powered-by");app.use(helmet({contentSecurityPolicy:false}));app.use(rateLimit({windowMs:60000,limit:180}));app.use(express.json({limit:"10kb"}));app.use(auth);
app.use("/live",express.static(LIVE,{index:false,maxAge:0}));app.use(express.static(PUBLIC));
function stop(map,id){const p=map.get(id);if(p&&p.exitCode===null){p.kill("SIGTERM");setTimeout(()=>{if(p.exitCode===null)p.kill("SIGKILL");},4000).unref();}map.delete(id);}
function startLive(c){
 if(!c.url){stream[c.id]="not-configured";return;}
 stop(live,c.id);const dir=path.join(LIVE,c.id);fs.mkdirSync(dir,{recursive:true});
 for(const f of fs.readdirSync(dir))if(/\.(ts|m3u8)$/.test(f))try{fs.unlinkSync(path.join(dir,f));}catch{}
 const args=["-hide_banner","-loglevel","warning","-rtsp_transport","tcp","-i",c.url,
 "-map","0:v:0","-map","0:a:0?","-vf",`scale=${W}:${H}:force_original_aspect_ratio=decrease,pad=${W}:${H}:(ow-iw)/2:(oh-ih)/2`,
 "-r",String(FPS),"-c:v","libx264","-preset","veryfast","-tune","zerolatency","-pix_fmt","yuv420p",
 "-c:a","aac","-b:a","96k","-f","hls","-hls_time","2","-hls_list_size","10",
 "-hls_flags","delete_segments+append_list+independent_segments+temp_file",
 "-hls_segment_filename",path.join(dir,"segment_%06d.ts"),path.join(dir,"index.m3u8")];
 const p=spawn("ffmpeg",args,{stdio:["ignore","ignore","pipe"]});live.set(c.id,p);stream[c.id]="starting";
 p.stderr.on("data",d=>console.error(`[${c.id}] ${d.toString().trim()}`));
 p.on("spawn",()=>{stream[c.id]="running";audit("live_started",{camera:c.id});});
 p.on("error",e=>{stream[c.id]="error";audit("live_error",{camera:c.id,error:e.message});});
 p.on("exit",(code,signal)=>{if(live.get(c.id)===p)live.delete(c.id);stream[c.id]="stopped";audit("live_stopped",{camera:c.id,code,signal});});
}
function startBlackArchive(c){
 if(privacyRec.has(c.id))return;
 const dir=path.join(PRIV,c.id);fs.mkdirSync(dir,{recursive:true});
 const out=path.join(dir,`${c.id}_BLACK_%Y%m%d_%H%M%S.mp4`);
 const args=["-hide_banner","-loglevel","warning","-re","-f","lavfi","-i",`color=c=black:s=${W}x${H}:r=${FPS}`,
 "-f","lavfi","-i","anullsrc=r=48000:cl=stereo","-c:v","libx264","-preset","veryfast","-pix_fmt","yuv420p",
 "-c:a","aac","-b:a","96k","-f","segment","-segment_time",String(SEG),"-reset_timestamps","1","-strftime","1",out];
 const p=spawn("ffmpeg",args,{stdio:["ignore","ignore","pipe"]});privacyRec.set(c.id,p);
 p.stderr.on("data",d=>console.error(`[black-${c.id}] ${d.toString().trim()}`));
 p.on("error",e=>audit("black_archive_error",{camera:c.id,error:e.message}));
 p.on("exit",(code,signal)=>{if(privacyRec.get(c.id)===p)privacyRec.delete(c.id);audit("black_archive_stopped",{camera:c.id,code,signal});});
 audit("black_archive_started",{camera:c.id,folder:`privacy-recordings/${c.id}`,segmentSeconds:SEG,originalNvrRecording:"unchanged"});
}
app.get("/api/status",(req,res)=>res.json({cameras:cams.map(c=>({id:c.id,name:c.name,configured:!!c.url,streamState:stream[c.id],playlist:`/live/${c.id}/index.m3u8`,privacyDisplay:privacy[c.id],blackArchive:privacyRec.has(c.id)})),originalNvrRecording:"Not controlled or modified",serverTime:new Date().toISOString(),uptime:Math.floor(process.uptime())}));
app.post("/api/privacy",(req,res)=>{const {camera,enabled}=req.body||{};if(!cams.some(c=>c.id===camera)||typeof enabled!=="boolean")return res.status(400).json({error:"Invalid camera or enabled value"});privacy[camera]=enabled;if(enabled)startBlackArchive(cams.find(c=>c.id===camera));else stop(privacyRec,camera);audit("privacy_changed",{camera,enabled,originalNvrRecording:"unchanged"});res.json({ok:true,camera,enabled,blackArchive:privacyRec.has(camera),originalNvrRecording:"unchanged"});});
app.post("/api/restart",(req,res)=>{const c=cams.find(x=>x.id===(req.body||{}).camera);if(!c)return res.status(400).json({error:"Unknown camera"});startLive(c);res.json({ok:true});});
app.get("/api/audit",(req,res)=>{const f=path.join(LOG,"audit.jsonl");if(!fs.existsSync(f))return res.json([]);res.json(fs.readFileSync(f,"utf8").split("\n").filter(Boolean).slice(-100).map(x=>{try{return JSON.parse(x)}catch{return null}}).filter(Boolean));});
app.get("/api/health",(req,res)=>res.json({ok:true,uptime:process.uptime(),ffmpegLive:[...live.keys()],blackArchive:[...privacyRec.keys()]}));
app.listen(PORT,"0.0.0.0",()=>{audit("dashboard_started",{port:PORT});cams.forEach(startLive);console.log(`Dashboard listening on ${PORT}`);});
function shutdown(){for(const id of [...live.keys()])stop(live,id);for(const id of [...privacyRec.keys()])stop(privacyRec,id);setTimeout(()=>process.exit(0),500).unref();}
process.on("SIGINT",shutdown);process.on("SIGTERM",shutdown);

