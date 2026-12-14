import { SERVICE_PRESETS, STORAGE_KEY, expiringItems, getPreset, parseCsv, parseImport, presetFormValues, remainingPercent, sortItems, statusFor, summarize, toCsv, validateItem } from "./logic.js";

const $ = (id) => document.getElementById(id);
let items = load();

function load() {
  try { return JSON.parse(localStorage.getItem(STORAGE_KEY)) || []; }
  catch { return []; }
}
function save() { localStorage.setItem(STORAGE_KEY, JSON.stringify(items)); }
function escapeHtml(value) {
  return String(value ?? "").replace(/[&<>'"]/g, (char) => ({ "&":"&amp;", "<":"&lt;", ">":"&gt;", "'":"&#39;", '"':"&quot;" }[char]));
}
function money(value, currency = "CNY") { try { return new Intl.NumberFormat("zh-CN", { style:"currency", currency }).format(Number(value || 0)); } catch { return `${currency} ${Number(value || 0)}`; } }

function render() {
  const summary = summarize(items);
  $("statServices").textContent = summary.services;
  $("statSoon").textContent = summary.expiringSoon;
  $("statExpired").textContent = summary.expired;
  $("statCost").textContent = money(summary.monthlyCost);

  const query = $("search").value.trim().toLowerCase();
  const filter = $("filter").value;
  const visible = sortItems(items).filter((item) => {
    const status = statusFor(item).key;
    const matchesFilter = filter === "all" || status === filter || (filter === "soon" && status === "urgent");
    return matchesFilter && `${item.name} ${item.plan}`.toLowerCase().includes(query);
  });

  $("cards").innerHTML = visible.length ? visible.map((item) => {
    const status = statusFor(item);
    const percent = remainingPercent(item);
    return `<article class="card">
      <div class="card-head"><div><h3>${escapeHtml(item.name)}</h3><div class="plan">${escapeHtml(item.plan || "未填写套餐")}</div></div><span class="badge ${status.key}">${status.label}</span></div>
      <div class="progress"><i style="width:${percent}%"></i></div>
      <div>${Number(item.remainingCredits || 0).toLocaleString()} / ${Number(item.totalCredits || 0).toLocaleString()} ${escapeHtml(item.unit)}（${percent.toFixed(0)}%）</div>
      <div class="meta"><div><span>到期日期</span>${escapeHtml(item.expiresAt || "—")}</div><div><span>月费</span>${money(item.monthlyCost, item.currency)}</div></div>
      ${item.notes ? `<p class="notes">${escapeHtml(item.notes)}</p>` : ""}
      <div class="card-actions"><button data-edit="${item.id}">编辑</button><button data-delete="${item.id}">删除</button>${item.url ? `<a href="${escapeHtml(item.url)}" target="_blank" rel="noreferrer">官网</a>` : ""}</div>
    </article>`;
  }).join("") : `<div class="empty">还没有符合条件的服务。添加第一条，或点击“填入示例”看看效果。</div>`;
}

function readForm() {
  return {
    id: $("id").value || crypto.randomUUID(),
    name: $("name").value.trim(), plan: $("plan").value.trim(),
    totalCredits: Number($("totalCredits").value) || 0,
    remainingCredits: Number($("remainingCredits").value) || 0,
    unit: $("unit").value.trim() || "credits",
    monthlyCost: Number($("monthlyCost").value) || 0,
    currency: $("currency").value, expiresAt: $("expiresAt").value,
    url: $("url").value.trim(), notes: $("notes").value.trim(),
  };
}

$("itemForm").addEventListener("submit", (event) => {
  event.preventDefault();
  const item = readForm();
  const errors = validateItem(item);
  if (errors.length) { $("message").textContent = errors.join("；"); return; }
  const index = items.findIndex((entry) => entry.id === item.id);
  if (index >= 0) items[index] = item; else items.push(item);
  save(); event.target.reset(); $("unit").value = "credits"; $("id").value = ""; $("formTitle").textContent = "添加服务"; $("message").textContent = ""; $("presetHint").textContent = ""; render();
});
$("resetBtn").addEventListener("click", () => { $("itemForm").reset(); $("unit").value = "credits"; $("id").value = ""; $("formTitle").textContent = "添加服务"; $("presetHint").textContent = ""; });
$("search").addEventListener("input", render);
$("filter").addEventListener("change", render);
$("cards").addEventListener("click", (event) => {
  const editId = event.target.dataset.edit;
  const deleteId = event.target.dataset.delete;
  if (editId) {
    const item = items.find((entry) => entry.id === editId);
    for (const key of ["id","name","plan","totalCredits","remainingCredits","unit","monthlyCost","currency","expiresAt","url","notes"]) $(key).value = item[key] ?? "";
    $("formTitle").textContent = `编辑 ${item.name}`; window.scrollTo({ top: 0, behavior: "smooth" });
  }
  if (deleteId && confirm("确定删除这条记录吗？")) { items = items.filter((entry) => entry.id !== deleteId); save(); render(); }
});
$("presetList").innerHTML = SERVICE_PRESETS.map((preset) =>
  `<button type="button" class="preset-btn" data-preset="${preset.id}" title="${escapeHtml(preset.hint)}">${escapeHtml(preset.name)}</button>`).join("");
$("presetList").addEventListener("click", (event) => {
  const values = presetFormValues(event.target.dataset.preset);
  if (!values) return;
  // 预设是新建一条记录：清掉编辑中的 id，避免覆盖已有服务。
  $("id").value = "";
  for (const [key, value] of Object.entries(values)) $(key).value = value;
  $("formTitle").textContent = `添加服务 · ${values.name} 预设`;
  $("message").textContent = "";
  $("presetHint").textContent = `${getPreset(event.target.dataset.preset).hint}。已预填名称、套餐、单位与官网，请补上你的额度、月费和到期日后保存。`;
  $("totalCredits").focus();
});
$("sampleBtn").addEventListener("click", () => {
  const inDays = (days) => new Date(Date.now() + days * 86400000).toISOString().slice(0, 10);
  items = [
    { id: crypto.randomUUID(), name:"Qoder", plan:"Bot Credits", totalCredits:1000, remainingCredits:760, unit:"credits", monthlyCost:0, currency:"CNY", expiresAt:inDays(3), url:"https://qoder.com", notes:"示例数据：请改成你的真实额度" },
    { id: crypto.randomUUID(), name:"OpenRouter", plan:"API Credits", totalCredits:50, remainingCredits:31.5, unit:"USD", monthlyCost:0, currency:"CNY", expiresAt:"", url:"https://openrouter.ai", notes:"示例数据" },
    { id: crypto.randomUUID(), name:"Manus", plan:"Pro", totalCredits:4000, remainingCredits:1250, unit:"credits", monthlyCost:140, currency:"CNY", expiresAt:inDays(12), url:"https://manus.im", notes:"示例数据" },
  ];
  save(); render();
});
$("exportBtn").addEventListener("click", () => {
  const blob = new Blob([JSON.stringify({ version:1, exportedAt:new Date().toISOString(), items }, null, 2)], { type:"application/json" });
  const link = Object.assign(document.createElement("a"), { href:URL.createObjectURL(blob), download:"quota-watch.json" });
  link.click(); URL.revokeObjectURL(link.href);
});
$("importInput").addEventListener("change", async (event) => {
  const file = event.target.files[0]; if (!file) return;
  try { const text = await file.text(); items = file.name.toLowerCase().endsWith(".csv") ? parseCsv(text) : parseImport(text); save(); render(); }
  catch (error) { alert(`导入失败：${error.message}`); }
});
render();

$("exportCsvBtn").addEventListener("click", () => {
  const blob = new Blob(["\ufeff" + toCsv(items)], { type:"text/csv;charset=utf-8" });
  const link = Object.assign(document.createElement("a"), { href:URL.createObjectURL(blob), download:"quota-watch.csv" });
  link.click(); URL.revokeObjectURL(link.href);
});
$("notifyBtn").addEventListener("click", async () => {
  if (!("Notification" in window)) { alert("当前浏览器不支持通知"); return; }
  const permission = await Notification.requestPermission();
  if (permission !== "granted") { alert("通知权限未开启"); return; }
  const due = expiringItems(items, 14);
  new Notification("QuotaWatch 到期提醒", { body: due.length ? due.map((item) => `${item.name}：${statusFor(item).label}`).join("\n") : "未来 14 天没有服务到期", icon:"icon.svg" });
});
if ("serviceWorker" in navigator) navigator.serviceWorker.register("sw.js").catch(() => {});
