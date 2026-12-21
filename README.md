Sentinel CCTV Dashboard — Starter Package
This ZIP packages the supplied Sentinel dashboard and gateway files into the folder layout expected by the deployment instructions.
Important privacy limitation
This package does not implement NVR-side privacy masking or HDD/SD recording redaction. The Black screen control only hides the picture in this web dashboard. It does not stop, mask, alter, erase, or replace footage recorded by the NVR or camera. The gateway's /api/cameras/:id/privacy-view endpoint only stores a viewer flag and explicitly reports that recordings are unchanged.
Do not rely on this package to protect recording privacy. To make recorded footage black or masked, the exact CP Plus NVR/camera model, firmware, supported API/ONVIF capabilities, and the device's authorized privacy-mask behavior must first be verified and then integrated and tested on the actual equipment. No compatibility or 100% real-device operation is claimed by this starter ZIP.
Layout
public/ — static website files for Vercel.
gateway/ — Node.js gateway for a computer on the same LAN as the NVR/cameras.
vercel.json — Vercel URL configuration.
Website deployment
Push the contents of this folder to a private Git repository.
Import it into Vercel.
Set Framework Preset to Other and Output Directory to public.
Deploy the static dashboard.
Gateway setup
Requirements: Node.js 20+ and FFmpeg installed and available in PATH.
On an always-on PC/mini-PC inside the NVR/camera LAN, open the gateway folder.
Copy .env.example to .env.
Set GATEWAY_TOKEN to a long random secret (at least 24 characters) and ALLOWED_ORIGIN to your deployed website origin.
Run npm install, then npm start.
Use a private VPN or a TLS reverse proxy with access controls. Do not expose port 8787 directly to the public internet.
In the website, enter the gateway HTTPS URL and token, then add the camera's correct RTSP URL.
RTSP paths vary by model and firmware. Do not share credentials in chat, GitHub, or screenshots.
What is and is not implemented
RTSP-to-HLS live viewer through FFmpeg: implemented, subject to model/path/network compatibility.
Browser viewer mute/unmute: implemented; affects only that browser.
Dashboard black/restore overlay: implemented; affects only that browser dashboard.
NVR privacy mask / HDD recording privacy: not implemented.
Playback, HDD telemetry, ONVIF PTZ, and NVR configuration: not implemented.
Verify all behavior on the actual equipment before relying on it.
