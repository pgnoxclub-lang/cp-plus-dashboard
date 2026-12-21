(() => {
  const $ = id => document.getElementById(id);
  let gateway = localStorage.getItem("sentinel_gateway") || "";
  let token = sessionStorage.getItem("sentinel_token") || "";
  let cameras = [];
  const players = new Map();

  $("gatewayUrl").value = gateway;
  $("gatewayToken").value = token;

  function toast(message) {
    $("toast").textContent = message;
    $("toast").classList.add("show");
    setTimeout(() => $("toast").classList.remove("show"), 2600);
  }
  function base() { return gateway.replace(/\/+$/, ""); }
  async function api(path, options = {}) {
    if (!gateway || !token) throw new Error("Gateway URL और token सेट करें");
    const response = await fetch(base() + path, {
      ...options,
      headers: { "Content-Type": "application/json", "Authorization": "Bearer " + token, ...(options.headers || {}) }
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(data.error || `Request failed (${response.status})`);
    return data;
  }
  function setConnection(ok) {
    $("connectionPill").textContent = ok ? "● Gateway connected" : "● Gateway not connected";
    $("connectionPill").className = "pill " + (ok ? "ok" : "warn");
    $("gatewayState").textContent = ok ? "ONLINE" : "OFFLINE";
  }
  function safe(s) {
    return String(s).replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
  }
  async function refresh() {
    try {
      const data = await api("/api/cameras");
      cameras = data.cameras || [];
      setConnection(true);
      render();
    } catch (e) { setConnection(false); $("cameraGrid").innerHTML = `<div class="empty">${safe(e.message)}</div>`; }
  }
  function render() {
    for (const player of players.values()) player.destroy();
    players.clear();
    $("cameraCount").textContent = cameras.length;
    $("liveCount").textContent = cameras.filter(c => c.streaming).length;
    $("privacyCount").textContent = cameras.filter(c => c.black).length;
    if (!cameras.length) { $("cameraGrid").innerHTML = '<div class="empty">No cameras added yet. Select “Add camera” to begin.</div>'; return; }
    $("cameraGrid").innerHTML = cameras.map(c => `
      <article class="camera-card">
        <div class="camera-head"><h3>${safe(c.name)}</h3><span class="status ${c.streaming ? "live" : ""}">${c.streaming ? "LIVE" : "STANDBY"}</span></div>
        <div class="screen ${c.black ? "black" : ""}" id="screen-${c.id}"><video id="video-${c.id}" muted playsinline controls></video>${c.streaming ? "" : "<span>STREAM NOT STARTED</span>"}</div>
        <div class="camera-actions">
          <button class="btn primary" data-action="start" data-id="${c.id}">${c.streaming ? "Reconnect" : "Connect"}</button>
          <button class="btn" data-action="black" data-id="${c.id}">${c.black ? "Restore view" : "Black screen"}</button>
          <button class="btn" data-action="mute" data-id="${c.id}">Mute / Unmute</button>
          <button class="btn danger" data-action="delete" data-id="${c.id}">Remove</button>
        </div>
      </article>`).join("");
    cameras.forEach(c => { if (c.streaming && !c.black) attachPlayer(c.id); });
  }
  function attachPlayer(id) {
    const video = $("video-" + id);
    if (!video || video.dataset.attached) return;
    video.dataset.attached = "1";
    const url = base() + `/streams/${encodeURIComponent(id)}/index.m3u8`;
    if (window.Hls && Hls.isSupported()) {
      const hls = new Hls({ xhrSetup: xhr => xhr.setRequestHeader("Authorization", "Bearer " + token) });
      hls.loadSource(url); hls.attachMedia(video); players.set(id, hls);
      hls.on(Hls.Events.ERROR, (_, data) => { if (data.fatal) toast("Stream error: check RTSP and gateway logs"); });
    } else if (video.canPlayType("application/vnd.apple.mpegurl")) {
      video.src = url + "?token=" + encodeURIComponent(token);
    } else { toast("This browser does not support HLS"); }
  }
  $("saveGateway").addEventListener("click", async () => {
    gateway = $("gatewayUrl").value.trim();
    token = $("gatewayToken").value.trim();
    localStorage.setItem("sentinel_gateway", gateway);
    sessionStorage.setItem("sentinel_token", token);
    await refresh();
  });
  $("refreshBtn").addEventListener("click", refresh);
  $("addToggle").addEventListener("click", () => $("addForm").classList.toggle("hidden"));
  $("cancelAdd").addEventListener("click", () => $("addForm").classList.add("hidden"));
  $("addForm").addEventListener("submit", async e => {
    e.preventDefault();
    try {
      await api("/api/cameras", { method: "POST", body: JSON.stringify({ name: $("cameraName").value.trim(), rtspUrl: $("cameraRtsp").value.trim() }) });
      $("cameraName").value = ""; $("cameraRtsp").value = ""; $("addForm").classList.add("hidden");
      toast("Camera added to gateway"); refresh();
    } catch (err) { toast(err.message); }
  });
  $("cameraGrid").addEventListener("click", async e => {
    const btn = e.target.closest("button[data-action]");
    if (!btn) return;
    const { action, id } = btn.dataset;
    try {
      if (action === "start") { await api(`/api/cameras/${id}/start`, { method: "POST" }); toast("Stream start requested"); }
      if (action === "black") {
        const c = cameras.find(x => x.id === id);
        await api(`/api/cameras/${id}/privacy-view`, { method: "POST", body: JSON.stringify({ black: !c.black }) });
      }
      if (action === "mute") {
        const v = $("video-" + id); if (v) v.muted = !v.muted;
        toast(v && v.muted ? "Viewer muted" : "Viewer unmuted");
      }
      if (action === "delete") {
        if (!confirm("Remove this camera from the gateway?")) return;
        await api(`/api/cameras/${id}`, { method: "DELETE" });
        const p = players.get(id); if (p) p.destroy(); players.delete(id);
      }
      await refresh();
    } catch (err) { toast(err.message); }
  });
  refresh();
})();
