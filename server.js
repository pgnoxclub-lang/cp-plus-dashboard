const express = require("express");
const fs = require("fs");
const path = require("path");
const { spawn } = require("child_process");

const app = express();
const PORT = 3000;
const DATA_FILE = path.join(__dirname, "cameras.json");

app.use(express.json());
app.use(express.static("public"));

let cameras = [];

if (fs.existsSync(DATA_FILE)) {
  cameras = JSON.parse(fs.readFileSync(DATA_FILE, "utf8"));
}

function saveCameras() {
  fs.writeFileSync(DATA_FILE, JSON.stringify(cameras, null, 2));
}

const streams = {};

app.get("/api/cameras", (req, res) => {
  res.json(cameras.map(({ password, ...camera }) => camera));
});

app.post("/api/cameras", (req, res) => {
  const { name, rtspUrl } = req.body;

  if (!name || !rtspUrl) {
    return res.status(400).json({ error: "Name और RTSP URL जरूरी हैं" });
  }

  const camera = {
    id: Date.now().toString(),
    name,
    rtspUrl,
    black: false,
    muted: true
  };

  cameras.push(camera);
  saveCameras();

  res.json({ success: true, camera: { ...camera, rtspUrl: undefined } });
});

app.delete("/api/cameras/:id", (req, res) => {
  const id = req.params.id;

  if (streams[id]) {
    streams[id].kill("SIGTERM");
    delete streams[id];
  }

  cameras = cameras.filter(camera => camera.id !== id);
  saveCameras();

  res.json({ success: true });
});

app.post("/api/cameras/:id/start", (req, res) => {
  const camera = cameras.find(c => c.id === req.params.id);

  if (!camera) {
    return res.status(404).json({ error: "Camera नहीं मिला" });
  }

  if (streams[camera.id]) {
    return res.json({ success: true, message: "Stream पहले से चल रही है" });
  }

  const outputDir = path.join(__dirname, "public", "streams", camera.id);
  fs.mkdirSync(outputDir, { recursive: true });

  const output = path.join(outputDir, "index.m3u8");

  const ffmpeg = spawn("ffmpeg", [
    "-rtsp_transport", "tcp",
    "-i", camera.rtspUrl,
    "-an",
    "-c:v", "copy",
    "-f", "hls",
    "-hls_time", "2",
    "-hls_list_size", "5",
    "-hls_flags", "delete_segments",
    output
  ]);

  streams[camera.id] = ffmpeg;

  ffmpeg.on("exit", () => {
    delete streams[camera.id];
  });

  res.json({ success: true });
});

app.listen(PORT, "0.0.0.0", () => {
  console.log(`Dashboard: http://localhost:${PORT}`);
});
