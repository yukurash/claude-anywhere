(async () => {
  const s = await chrome.storage.sync.get(["apiKey", "model"]);
  const status = document.getElementById("status");
  if (s.apiKey) {
    status.textContent = "APIキー: 設定済み ✓";
    status.className = "status ok";
  } else {
    status.textContent = "APIキー未設定 — 設定が必要です";
    status.className = "status warn";
  }
  document.getElementById("model").textContent = s.model || "claude-haiku-4-5";
  document.getElementById("open").addEventListener("click", () => chrome.runtime.openOptionsPage());
})();
