CP Plus CCTV Dashboard — Frontend Preview
Responsive static frontend for a planned four-channel CCTV/NVR project.
Features
Four camera preview panels
Per-camera Black/Show and Blink/Stop Blink controls
Mute/Unmute UI state (no live audio connected)
Fullscreen preview panels
Demo playback timeline, play/pause and speed selector
Sample HDD/storage cards
Mobile-responsive dark dashboard
Important
This is a frontend-only preview. It does not connect to an NVR, show live video, play real camera audio, read physical HDD data, or retrieve recorded footage. The camera status and storage figures are placeholders. Real functionality requires a separately hosted home-side CCTV backend and secure NVR integration. Do not expose NVR ports or credentials publicly.
Vercel deployment
Upload/replace public/index.html, package.json, and vercel.json at the root of your GitHub repository.
Framework Preset: Other
Root Directory: ./
Build Command: npm run build
Output Directory: public
Install Command: leave default and do not override.
Deploy or Redeploy.
The older server.js is not used by this static frontend build. Keep a backup before changing or removing it.
