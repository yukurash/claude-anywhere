// Claude Anywhere — content script
// 選択範囲の近くに Shadow DOM のカードを出し、Claude の出力をストリーム表示する。
(() => {
  if (window.__claudeAnywhereLoaded) return;
  window.__claudeAnywhereLoaded = true;

  const STYLES = `
    :host { all: initial; }
    .card {
      position: fixed;
      width: 360px;
      max-width: calc(100vw - 16px);
      font: 13px/1.55 -apple-system, "Segoe UI", "Hiragino Kaku Gothic ProN", Meiryo, sans-serif;
      color: #1c1b22;
      background: #fbfbfd;
      border: 1px solid #e3e2ea;
      border-radius: 12px;
      box-shadow: 0 8px 28px rgba(20, 18, 40, .18);
      overflow: hidden;
      animation: pop .12s ease-out;
    }
    @keyframes pop { from { transform: translateY(4px); opacity: 0; } to { transform: none; opacity: 1; } }
    header {
      display: flex; align-items: center; gap: 6px;
      padding: 8px 10px;
      background: #f1f0f6;
      border-bottom: 1px solid #e6e5ee;
      cursor: move;
      user-select: none;
    }
    .title { font-weight: 600; font-size: 12px; color: #4a4760; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
    .spacer { flex: 1; }
    .btn {
      all: unset; cursor: pointer;
      width: 22px; height: 22px; border-radius: 6px;
      display: grid; place-items: center;
      color: #6a6780; font-size: 13px;
    }
    .btn:hover { background: #e2e1ec; color: #2a2840; }
    .body { padding: 10px 12px; max-height: 320px; overflow: auto; }
    .result { white-space: pre-wrap; word-break: break-word; }
    .result.error { color: #b3261e; }
    .result:empty::after { content: "▍"; animation: blink 1s steps(2) infinite; color: #b9b7c8; }
    @keyframes blink { 50% { opacity: 0; } }
    footer {
      display: flex; align-items: center; gap: 8px;
      padding: 6px 12px;
      border-top: 1px solid #ededf3;
      font-size: 11px; color: #8a8799;
    }
    .link { all: unset; cursor: pointer; color: #6c5ce7; font-weight: 600; }
    .link:hover { text-decoration: underline; }
  `;

  let host = null, shadow = null, el = {};
  let drag = null;

  function build() {
    host = document.createElement("div");
    host.id = "__claude-anywhere-host";
    host.style.cssText = "all: initial; position: fixed; z-index: 2147483647;";
    shadow = host.attachShadow({ mode: "open" });
    shadow.innerHTML = `
      <style>${STYLES}</style>
      <div class="card">
        <header>
          <span class="title">Claude</span>
          <span class="spacer"></span>
          <button class="btn copy" title="コピー">⧉</button>
          <button class="btn close" title="閉じる (Esc)">✕</button>
        </header>
        <div class="body"><div class="result"></div></div>
        <footer><span class="status"></span><span class="spacer"></span><span class="settings"></span></footer>
      </div>`;
    document.body.appendChild(host);

    el.card = shadow.querySelector(".card");
    el.header = shadow.querySelector("header");
    el.title = shadow.querySelector(".title");
    el.body = shadow.querySelector(".body");
    el.result = shadow.querySelector(".result");
    el.status = shadow.querySelector(".status");
    el.settings = shadow.querySelector(".settings");

    shadow.querySelector(".close").addEventListener("click", hide);
    shadow.querySelector(".copy").addEventListener("click", () => {
      navigator.clipboard.writeText(el.result.textContent || "").then(() => {
        el.status.textContent = "コピーしました";
      });
    });

    // 簡易ドラッグ移動
    el.header.addEventListener("mousedown", (e) => {
      if (e.target.closest(".btn")) return;
      const r = host.getBoundingClientRect();
      drag = { dx: e.clientX - r.left, dy: e.clientY - r.top };
      e.preventDefault();
    });
    window.addEventListener("mousemove", (e) => {
      if (!drag) return;
      host.style.left = Math.max(4, Math.min(e.clientX - drag.dx, window.innerWidth - 80)) + "px";
      host.style.top = Math.max(4, Math.min(e.clientY - drag.dy, window.innerHeight - 40)) + "px";
    });
    window.addEventListener("mouseup", () => { drag = null; });
    document.addEventListener("keydown", onKey, true);
  }

  function onKey(e) { if (e.key === "Escape" && host) hide(); }

  function hide() {
    if (host) { host.remove(); host = null; }
    document.removeEventListener("keydown", onKey, true);
  }

  function positionNearSelection() {
    let top = 96, left = 96;
    const sel = window.getSelection();
    if (sel && sel.rangeCount) {
      const rect = sel.getRangeAt(0).getBoundingClientRect();
      if (rect && (rect.width || rect.height)) {
        top = rect.bottom + 8;
        left = rect.left;
      }
    }
    host.style.top = Math.max(8, Math.min(top, window.innerHeight - 80)) + "px";
    host.style.left = Math.max(8, Math.min(left, window.innerWidth - 376)) + "px";
  }

  function show(title) {
    hide();
    build();
    positionNearSelection();
    el.title.textContent = `Claude · ${title}`;
    el.result.textContent = "";
    el.result.classList.remove("error");
    el.status.textContent = "生成中…";
    el.settings.textContent = "";
  }

  chrome.runtime.onMessage.addListener((msg) => {
    if (msg?.type === "CLAUDE_START") start(msg);
  });

  function start({ actionId, title, text, needsInstruction }) {
    let customInstruction = null;
    if (needsInstruction) {
      customInstruction = window.prompt("Claude への指示を入力:", "");
      if (customInstruction == null || !customInstruction.trim()) return;
    }
    show(title);

    const port = chrome.runtime.connect({ name: "claude" });
    let received = false;

    port.onMessage.addListener((m) => {
      if (m.type === "chunk") {
        received = true;
        el.result.textContent += m.text;
        el.body.scrollTop = el.body.scrollHeight;
      } else if (m.type === "done") {
        el.status.textContent = received ? "完了" : "（空の応答）";
      } else if (m.type === "error") {
        el.result.textContent = m.message;
        el.result.classList.add("error");
        el.status.textContent = m.needKey ? "" : "エラー";
        if (m.needKey) {
          const a = document.createElement("button");
          a.className = "link";
          a.textContent = "オプションを開く";
          a.addEventListener("click", () => chrome.runtime.sendMessage({ type: "OPEN_OPTIONS" }));
          el.settings.appendChild(a);
        }
      }
    });

    port.postMessage({ type: "generate", actionId, text, customInstruction });
  }
})();
