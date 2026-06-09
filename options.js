const DEFAULT_ACTIONS = [
  { id: "summarize",    title: "要約",        prompt: "次のテキストを日本語で3〜5個の箇条書きに要約して。前置き・後置きは書かず、箇条書きだけを出力して。" },
  { id: "translate_ja", title: "日本語に翻訳", prompt: "次のテキストを自然で読みやすい日本語に翻訳して。訳文のみを出力して。" },
  { id: "translate_en", title: "英語に翻訳",   prompt: "Translate the following text into natural, fluent English. Output only the translation." },
  { id: "proofread",    title: "整形・校正",   prompt: "次のテキストの誤字脱字や不自然な言い回しを直し、読みやすく整えて。整えた本文のみを出力して。" },
  { id: "explain",      title: "やさしく説明", prompt: "次のテキストの内容を、専門用語をできるだけ避けて、初心者にもわかるようにやさしく説明して。" },
  { id: "custom",       title: "カスタム指示…", prompt: "" }
];

const $ = (sel) => document.querySelector(sel);
const listEl = $("#actions");

function slug() {
  return "act_" + Math.random().toString(36).slice(2, 8);
}

function actionRow(action = { id: slug(), title: "", prompt: "" }) {
  const item = document.createElement("div");
  item.className = "action-item";
  item.dataset.id = action.id;
  item.innerHTML = `
    <div class="head">
      <input type="text" class="a-title" placeholder="メニュー名（例：丁寧に書き換え）">
      <button class="danger a-remove">削除</button>
    </div>
    <textarea class="a-prompt" placeholder="Claudeへの指示（空にすると実行時に毎回尋ねる）"></textarea>`;
  item.querySelector(".a-title").value = action.title;
  item.querySelector(".a-prompt").value = action.prompt;
  item.querySelector(".a-remove").addEventListener("click", () => item.remove());
  return item;
}

function render(actions) {
  listEl.innerHTML = "";
  for (const a of actions) listEl.appendChild(actionRow(a));
}

function collectActions() {
  const out = [];
  for (const item of listEl.querySelectorAll(".action-item")) {
    const title = item.querySelector(".a-title").value.trim();
    const prompt = item.querySelector(".a-prompt").value;
    if (!title) continue;
    out.push({ id: item.dataset.id, title, prompt });
  }
  return out;
}

async function load() {
  const s = await chrome.storage.sync.get(["apiKey", "model", "maxTokens", "actions"]);
  $("#apiKey").value = s.apiKey || "";
  $("#model").value = s.model || "claude-haiku-4-5";
  $("#maxTokens").value = s.maxTokens || 1024;
  render(Array.isArray(s.actions) && s.actions.length ? s.actions : DEFAULT_ACTIONS);
}

async function save() {
  const actions = collectActions();
  await chrome.storage.sync.set({
    apiKey: $("#apiKey").value.trim(),
    model: $("#model").value,
    maxTokens: Math.max(64, Math.min(8192, parseInt($("#maxTokens").value, 10) || 1024)),
    actions: actions.length ? actions : DEFAULT_ACTIONS
  });
  const saved = $("#saved");
  saved.classList.add("show");
  setTimeout(() => saved.classList.remove("show"), 1500);
}

$("#add").addEventListener("click", () => listEl.appendChild(actionRow()));
$("#reset").addEventListener("click", () => render(DEFAULT_ACTIONS));
$("#save").addEventListener("click", save);

load();
