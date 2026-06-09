// Claude Anywhere — service worker
// - Builds the right-click context menu from configurable actions
// - Streams Claude responses back to the page over a long-lived port

const DEFAULT_ACTIONS = [
  { id: "summarize",    title: "要約",        prompt: "次のテキストを日本語で3〜5個の箇条書きに要約して。前置き・後置きは書かず、箇条書きだけを出力して。" },
  { id: "translate_ja", title: "日本語に翻訳", prompt: "次のテキストを自然で読みやすい日本語に翻訳して。訳文のみを出力して。" },
  { id: "translate_en", title: "英語に翻訳",   prompt: "Translate the following text into natural, fluent English. Output only the translation." },
  { id: "proofread",    title: "整形・校正",   prompt: "次のテキストの誤字脱字や不自然な言い回しを直し、読みやすく整えて。整えた本文のみを出力して。" },
  { id: "explain",      title: "やさしく説明", prompt: "次のテキストの内容を、専門用語をできるだけ避けて、初心者にもわかるようにやさしく説明して。" },
  { id: "custom",       title: "カスタム指示…", prompt: "" } // 空のpromptは「実行時に指示を尋ねる」を意味する
];

const SETTINGS_DEFAULTS = { model: "claude-haiku-4-5", maxTokens: 1024 };

async function getActions() {
  const { actions } = await chrome.storage.sync.get("actions");
  return Array.isArray(actions) && actions.length ? actions : DEFAULT_ACTIONS;
}

async function getSettings() {
  const s = await chrome.storage.sync.get(["model", "maxTokens", "apiKey"]);
  return { ...SETTINGS_DEFAULTS, ...s };
}

async function buildMenus() {
  await chrome.contextMenus.removeAll();
  chrome.contextMenus.create({ id: "claude-root", title: "Claude", contexts: ["selection"] });
  for (const a of await getActions()) {
    chrome.contextMenus.create({
      id: `claude:${a.id}`,
      parentId: "claude-root",
      title: a.title,
      contexts: ["selection"]
    });
  }
}

chrome.runtime.onInstalled.addListener(buildMenus);
chrome.runtime.onStartup.addListener(buildMenus);
chrome.storage.onChanged.addListener((changes, area) => {
  if (area === "sync" && changes.actions) buildMenus();
});

chrome.contextMenus.onClicked.addListener(async (info, tab) => {
  if (!tab?.id || typeof info.menuItemId !== "string" || !info.menuItemId.startsWith("claude:")) return;
  const actionId = info.menuItemId.slice("claude:".length);
  const actions = await getActions();
  const action = actions.find((a) => a.id === actionId);
  if (!action) return;

  const payload = {
    type: "CLAUDE_START",
    actionId,
    title: action.title,
    text: info.selectionText || "",
    needsInstruction: !action.prompt || !action.prompt.trim()
  };

  try {
    await chrome.tabs.sendMessage(tab.id, payload);
  } catch (e) {
    // content script が未注入（拡張インストール前に開いていたタブ等）→ その場で注入して再送
    try {
      await chrome.scripting.executeScript({ target: { tabId: tab.id }, files: ["content.js"] });
      await chrome.tabs.sendMessage(tab.id, payload);
    } catch (e2) {
      console.warn("Claude Anywhere: このページでは実行できません", e2);
    }
  }
});

// オプション画面を開く要求（コンテンツスクリプトからは openOptionsPage を呼べないため中継）
chrome.runtime.onMessage.addListener((msg) => {
  if (msg?.type === "OPEN_OPTIONS") chrome.runtime.openOptionsPage();
});

// ストリーミング生成
chrome.runtime.onConnect.addListener((port) => {
  if (port.name !== "claude") return;
  port.onMessage.addListener((msg) => {
    if (msg?.type === "generate") generate(port, msg);
  });
});

async function generate(port, { actionId, text, customInstruction }) {
  const settings = await getSettings();
  if (!settings.apiKey) {
    port.postMessage({ type: "error", needKey: true, message: "APIキーが未設定です。拡張機能のオプションでキーを設定してください。" });
    return;
  }

  const actions = await getActions();
  const action = actions.find((a) => a.id === actionId);
  const instruction = (customInstruction && customInstruction.trim()) || action?.prompt || "";
  if (!instruction.trim()) {
    port.postMessage({ type: "error", message: "指示が空です。" });
    return;
  }

  const system =
    "You are a fast, precise assistant embedded in the user's web browser. " +
    "Carry out the user's instruction, operating only on the provided text. " +
    "Output only the result — no preamble, no explanation, no surrounding quotes. " +
    "Reply in the same language the instruction implies.";
  const userContent = `${instruction}\n\n--- 対象テキスト ---\n${text}`;

  try {
    const resp = await fetch("https://api.anthropic.com/v1/messages", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "x-api-key": settings.apiKey,
        "anthropic-version": "2023-06-01",
        "anthropic-dangerous-direct-browser-access": "true"
      },
      body: JSON.stringify({
        model: settings.model,
        max_tokens: settings.maxTokens,
        stream: true,
        system,
        messages: [{ role: "user", content: userContent }]
      })
    });

    if (!resp.ok || !resp.body) {
      const errText = await resp.text().catch(() => "");
      port.postMessage({ type: "error", message: `APIエラー (${resp.status}) ${errText.slice(0, 400)}` });
      return;
    }

    const reader = resp.body.getReader();
    const decoder = new TextDecoder();
    let buffer = "";

    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });

      let nl;
      while ((nl = buffer.indexOf("\n")) >= 0) {
        const line = buffer.slice(0, nl).trim();
        buffer = buffer.slice(nl + 1);
        if (!line.startsWith("data:")) continue;
        const data = line.slice(5).trim();
        if (!data || data === "[DONE]") continue;
        try {
          const evt = JSON.parse(data);
          if (evt.type === "content_block_delta" && evt.delta?.type === "text_delta") {
            port.postMessage({ type: "chunk", text: evt.delta.text });
          } else if (evt.type === "error") {
            port.postMessage({ type: "error", message: evt.error?.message || "ストリームエラー" });
          }
        } catch {
          /* 部分的なJSON行は無視 */
        }
      }
    }
    port.postMessage({ type: "done" });
  } catch (e) {
    port.postMessage({ type: "error", message: String(e?.message || e) });
  }
}
