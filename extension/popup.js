const apiUrlEl = document.getElementById("apiUrl");
const tokenEl = document.getElementById("token");
const projectSelectEl = document.getElementById("projectSelect");
const sourceTitleEl = document.getElementById("sourceTitle");
const selectedTextEl = document.getElementById("selectedText");
const loadProjectsBtn = document.getElementById("loadProjectsBtn");
const sendBtn = document.getElementById("sendBtn");
const statusEl = document.getElementById("status");

function setStatus(message, isError = false) {
  statusEl.textContent = message;
  statusEl.className = isError ? "err" : "ok";
}

// Restore saved settings and any pending highlighted text
chrome.storage.local.get(
  ["apiUrl", "token", "pendingSelection"],
  (res) => {
    if (res.apiUrl) apiUrlEl.value = res.apiUrl;
    if (res.token) tokenEl.value = res.token;
    if (res.pendingSelection) {
      selectedTextEl.value = res.pendingSelection.text || "";
      sourceTitleEl.value = res.pendingSelection.pageTitle
        ? `Extension: ${res.pendingSelection.pageTitle}`
        : "Browser extension";
    }
  }
);

function saveConfig() {
  chrome.storage.local.set({
    apiUrl: apiUrlEl.value.trim().replace(/\/+$/, ""),
    token: tokenEl.value.trim(),
  });
}

loadProjectsBtn.addEventListener("click", async () => {
  saveConfig();
  const baseUrl = apiUrlEl.value.trim().replace(/\/+$/, "");
  const token = tokenEl.value.trim();
  if (!token) {
    setStatus("Paste your Supabase access token first.", true);
    return;
  }

  try {
    const res = await fetch(`${baseUrl}/projects/`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const projects = await res.json();
    if (!Array.isArray(projects) || projects.length === 0) {
      setStatus("No projects found for your account.", true);
      return;
    }
    projectSelectEl.innerHTML = "";
    projects.forEach((p) => {
      const opt = document.createElement("option");
      opt.value = p.id;
      opt.textContent = p.client_name ? `${p.name} (${p.client_name})` : p.name;
      projectSelectEl.appendChild(opt);
    });
    setStatus(`Loaded ${projects.length} project(s).`);
  } catch (err) {
    setStatus(`Could not load projects: ${err.message}`, true);
  }
});

sendBtn.addEventListener("click", async () => {
  saveConfig();
  const baseUrl = apiUrlEl.value.trim().replace(/\/+$/, "");
  const token = tokenEl.value.trim();
  const projectId = projectSelectEl.value;
  const rawText = selectedTextEl.value.trim();
  const title = sourceTitleEl.value.trim() || "Browser extension";

  if (!rawText) {
    setStatus("No text selected or entered.", true);
    return;
  }
  if (!token) {
    setStatus("Paste your Supabase access token first.", true);
    return;
  }

  try {
    const res = await fetch(`${baseUrl}/projects/${projectId}/sources/`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({
        source_type: "extension",
        title,
        raw_text: rawText,
      }),
    });
    if (!res.ok) {
      const body = await res.json().catch(() => ({}));
      throw new Error(body.detail || `HTTP ${res.status}`);
    }
    chrome.storage.local.remove("pendingSelection");
    setStatus("Sent to BriefReady!");
  } catch (err) {
    setStatus(`Failed to send: ${err.message}`, true);
  }
});
