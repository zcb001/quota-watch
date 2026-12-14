import { SERVICE_PRESETS, SKILLS_KEY, STORAGE_KEY, TEMPLATES_KEY, USAGE_KEY, calculateModelCost, expiringItems, getPreset, normalizeSkill, normalizeTemplate, normalizeUsage, parseCsv, parseImport, parseTemplatesImport, presetFormValues, remainingPercent, renewItem, renewalCycleLabel, searchSkills, searchTemplates, sortItems, statusFor, summarize, summarizeUsage, toCsv, validateItem } from "./logic.js";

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
      <div class="meta"><div><span>到期日期</span>${escapeHtml(item.expiresAt || "—")}</div><div><span>月费</span>${money(item.monthlyCost, item.currency)}</div><div><span>续费周期</span>${renewalCycleLabel(item.renewalCycle)}${item.lastRenewedAt ? `（上次续期 ${escapeHtml(item.lastRenewedAt)}）` : ""}</div></div>
      ${item.notes ? `<p class="notes">${escapeHtml(item.notes)}</p>` : ""}
      <div class="card-actions">${item.renewalCycle && item.renewalCycle !== "none" ? `<button data-renew="${item.id}">一键续期</button>` : ""}<button data-edit="${item.id}">编辑</button><button data-delete="${item.id}">删除</button>${item.url ? `<a href="${escapeHtml(item.url)}" target="_blank" rel="noreferrer">官网</a>` : ""}</div>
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
    renewalCycle: $("renewalCycle").value, lastRenewedAt: $("lastRenewedAt").value,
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
  save(); event.target.reset(); $("unit").value = "credits"; $("renewalCycle").value = "none"; $("lastRenewedAt").value = ""; $("id").value = ""; $("formTitle").textContent = "添加服务"; $("message").textContent = ""; $("presetHint").textContent = ""; render();
});
$("resetBtn").addEventListener("click", () => { $("itemForm").reset(); $("unit").value = "credits"; $("renewalCycle").value = "none"; $("lastRenewedAt").value = ""; $("id").value = ""; $("formTitle").textContent = "添加服务"; $("presetHint").textContent = ""; });
$("search").addEventListener("input", render);
$("filter").addEventListener("change", render);
$("cards").addEventListener("click", (event) => {
  const renewId = event.target.dataset.renew;
  if (renewId) {
    const index = items.findIndex((entry) => entry.id === renewId);
    const renewed = index >= 0 ? renewItem(items[index]) : null;
    if (renewed && confirm(`将「${items[index].name}」按${renewalCycleLabel(renewed.renewalCycle)}续期到 ${renewed.expiresAt}，并把剩余额度重置为总额度？`)) {
      items[index] = renewed; save(); render();
    }
  }
  const editId = event.target.dataset.edit;
  const deleteId = event.target.dataset.delete;
  if (editId) {
    const item = items.find((entry) => entry.id === editId);
    for (const key of ["id","name","plan","totalCredits","remainingCredits","unit","monthlyCost","currency","expiresAt","renewalCycle","lastRenewedAt","url","notes"]) $(key).value = item[key] ?? "";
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
    { id: crypto.randomUUID(), name:"Qoder", plan:"Bot Credits", totalCredits:1000, remainingCredits:760, unit:"credits", monthlyCost:0, currency:"CNY", expiresAt:inDays(3), renewalCycle:"monthly", lastRenewedAt:"", url:"https://qoder.com", notes:"示例数据：请改成你的真实额度" },
    { id: crypto.randomUUID(), name:"OpenRouter", plan:"API Credits", totalCredits:50, remainingCredits:31.5, unit:"USD", monthlyCost:0, currency:"CNY", expiresAt:"", renewalCycle:"none", lastRenewedAt:"", url:"https://openrouter.ai", notes:"示例数据" },
    { id: crypto.randomUUID(), name:"Manus", plan:"Pro", totalCredits:4000, remainingCredits:1250, unit:"credits", monthlyCost:140, currency:"CNY", expiresAt:inDays(12), renewalCycle:"monthly", lastRenewedAt:"", url:"https://manus.im", notes:"示例数据" },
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


function loadList(key) { try { return JSON.parse(localStorage.getItem(key)) || []; } catch { return []; } }
function saveList(key, value) { localStorage.setItem(key, JSON.stringify(value)); }
async function copyText(text, button) {
  try { await navigator.clipboard.writeText(text); const old = button.textContent; button.textContent = "已复制"; setTimeout(() => button.textContent = old, 1200); }
  catch { prompt("复制下面的内容：", text); }
}
function tagsHtml(tags = []) { return tags.length ? `<div class="tags">${tags.map((tag) => `<span class="tag">${escapeHtml(tag)}</span>`).join("")}</div>` : ""; }

// Skills 收藏夹
let skills = loadList(SKILLS_KEY).map(normalizeSkill);
function renderSkills() {
  const visible = searchSkills(skills, $("skillSearch").value);
  $("skillList").innerHTML = visible.length ? visible.map((skill) => `<article class="mini-item">
    <h3>${escapeHtml(skill.name)}</h3>${skill.purpose ? `<p>${escapeHtml(skill.purpose)}</p>` : ""}${tagsHtml(skill.tags)}
    ${skill.installCommand ? `<code>${escapeHtml(skill.installCommand)}</code>` : ""}
    <div class="card-actions">${skill.installCommand ? `<button data-copy-skill="${skill.id}">复制安装命令</button>` : ""}${skill.source ? `<a href="${escapeHtml(skill.source)}" target="_blank" rel="noreferrer">来源</a>` : ""}<button data-edit-skill="${skill.id}">编辑</button><button data-delete-skill="${skill.id}">删除</button></div>
  </article>`).join("") : `<div class="empty">还没有收藏 Skill。</div>`;
}
$("skillForm").addEventListener("submit", (event) => {
  event.preventDefault();
  const skill = normalizeSkill({ id:$("skillId").value || undefined, name:$("skillName").value, source:$("skillSource").value, purpose:$("skillPurpose").value, tags:$("skillTags").value, installCommand:$("skillInstallCommand").value });
  const index = skills.findIndex((entry) => entry.id === skill.id);
  if (index >= 0) skills[index] = skill; else skills.unshift(skill);
  saveList(SKILLS_KEY, skills); event.target.reset(); $("skillId").value = ""; renderSkills();
});
$("skillResetBtn").addEventListener("click", () => { $("skillForm").reset(); $("skillId").value = ""; });
$("skillSearch").addEventListener("input", renderSkills);
$("skillList").addEventListener("click", (event) => {
  const copyId = event.target.dataset.copySkill, editId = event.target.dataset.editSkill, deleteId = event.target.dataset.deleteSkill;
  if (copyId) copyText(skills.find((entry) => entry.id === copyId)?.installCommand || "", event.target);
  if (editId) { const skill = skills.find((entry) => entry.id === editId); $("skillId").value = skill.id; $("skillName").value = skill.name; $("skillSource").value = skill.source; $("skillPurpose").value = skill.purpose; $("skillTags").value = skill.tags.join(", "); $("skillInstallCommand").value = skill.installCommand; $("skillsPanel").scrollIntoView({ behavior:"smooth" }); }
  if (deleteId && confirm("删除这个 Skill 收藏吗？")) { skills = skills.filter((entry) => entry.id !== deleteId); saveList(SKILLS_KEY, skills); renderSkills(); }
});

// 大模型调用成本计算器
function renderCost() {
  const result = calculateModelCost({
    inputTokens:$("costInputTokens").value, outputTokens:$("costOutputTokens").value, cachedTokens:$("costCachedTokens").value,
    inputPricePerMillion:$("costInputPrice").value, outputPricePerMillion:$("costOutputPrice").value, cachedPricePerMillion:$("costCachedPrice").value,
    requestsPerDay:$("costRequestsPerDay").value, daysPerMonth:$("costDaysPerMonth").value,
  });
  const currency = $("costCurrency").value;
  $("costResult").innerHTML = [
    ["单次成本", money(result.perRequest, currency)], ["每日成本", money(result.daily, currency)],
    ["月度成本", money(result.monthly, currency)], ["单次总 Token", result.totalTokens.toLocaleString()],
  ].map(([label, value]) => `<article><span>${label}</span><strong>${value}</strong></article>`).join("");
}
$("costForm").addEventListener("input", renderCost);

// Prompt / Skill 模板库
let templates = loadList(TEMPLATES_KEY).map(normalizeTemplate);
function renderTemplates() {
  const visible = searchTemplates(templates, $("templateSearch").value);
  $("templateList").innerHTML = visible.length ? visible.map((template) => `<article class="mini-item">
    <h3>${escapeHtml(template.title)}</h3><p>${escapeHtml(template.category)}</p>${tagsHtml(template.tags)}<p>${escapeHtml(template.content)}</p>
    <div class="card-actions"><button data-copy-template="${template.id}">复制模板</button><button data-edit-template="${template.id}">编辑</button><button data-delete-template="${template.id}">删除</button></div>
  </article>`).join("") : `<div class="empty">还没有保存模板。</div>`;
}
$("templateForm").addEventListener("submit", (event) => {
  event.preventDefault();
  const template = normalizeTemplate({ id:$("templateId").value || undefined, title:$("templateTitle").value, category:$("templateCategory").value, tags:$("templateTags").value, content:$("templateContent").value });
  const index = templates.findIndex((entry) => entry.id === template.id);
  if (index >= 0) templates[index] = template; else templates.unshift(template);
  saveList(TEMPLATES_KEY, templates); event.target.reset(); $("templateCategory").value = "Prompt"; $("templateId").value = ""; renderTemplates();
});
$("templateResetBtn").addEventListener("click", () => { $("templateForm").reset(); $("templateCategory").value = "Prompt"; $("templateId").value = ""; });
$("templateSearch").addEventListener("input", renderTemplates);
$("templateList").addEventListener("click", (event) => {
  const copyId = event.target.dataset.copyTemplate, editId = event.target.dataset.editTemplate, deleteId = event.target.dataset.deleteTemplate;
  if (copyId) copyText(templates.find((entry) => entry.id === copyId)?.content || "", event.target);
  if (editId) { const template = templates.find((entry) => entry.id === editId); $("templateId").value = template.id; $("templateTitle").value = template.title; $("templateCategory").value = template.category; $("templateTags").value = template.tags.join(", "); $("templateContent").value = template.content; $("templatesPanel").scrollIntoView({ behavior:"smooth" }); }
  if (deleteId && confirm("删除这个模板吗？")) { templates = templates.filter((entry) => entry.id !== deleteId); saveList(TEMPLATES_KEY, templates); renderTemplates(); }
});
$("templateExportBtn").addEventListener("click", () => {
  const blob = new Blob([JSON.stringify({ version:1, exportedAt:new Date().toISOString(), templates }, null, 2)], { type:"application/json" });
  const link = Object.assign(document.createElement("a"), { href:URL.createObjectURL(blob), download:"quota-watch-templates.json" });
  link.click(); URL.revokeObjectURL(link.href);
});
$("templateImportInput").addEventListener("change", async (event) => {
  const file = event.target.files[0]; if (!file) return;
  try { templates = parseTemplatesImport(await file.text()); saveList(TEMPLATES_KEY, templates); renderTemplates(); }
  catch (error) { alert(`模板导入失败：${error.message}`); }
});

// 模型调用用量记录
let usage = loadList(USAGE_KEY).map(normalizeUsage);
function renderUsage() {
  const summary = summarizeUsage(usage);
  $("usageSummary").innerHTML = summary.length ? summary.map((entry) => `<article><span>${escapeHtml(entry.model)}</span><strong>${money(entry.cost, entry.currency)}</strong><span>${entry.requests.toLocaleString()} 次请求 · ${entry.totalTokens.toLocaleString()} Token</span></article>`).join("") : "";
  $("usageList").innerHTML = usage.length ? [...usage].reverse().map((record) => `<article class="mini-item">
    <h3>${escapeHtml(record.model)} · ${escapeHtml(record.date)}</h3>
    <p>${record.requests.toLocaleString()} 次请求，输入 ${record.inputTokens.toLocaleString()} / 输出 ${record.outputTokens.toLocaleString()} / 缓存 ${record.cachedTokens.toLocaleString()} Token，成本 ${money(record.cost, record.currency)}</p>
    <div class="card-actions"><button data-delete-usage="${record.id}">删除</button></div>
  </article>`).join("") : `<div class="empty">还没有用量记录。</div>`;
}
$("usageDate").value = new Date().toISOString().slice(0, 10);
$("usageForm").addEventListener("submit", (event) => {
  event.preventDefault();
  usage.push(normalizeUsage({ date:$("usageDate").value, model:$("usageModel").value, requests:$("usageRequests").value,
    inputTokens:$("usageInputTokens").value, outputTokens:$("usageOutputTokens").value, cachedTokens:$("usageCachedTokens").value,
    cost:$("usageCost").value, currency:$("usageCurrency").value }));
  saveList(USAGE_KEY, usage); renderUsage();
});
$("usageList").addEventListener("click", (event) => {
  const deleteId = event.target.dataset.deleteUsage;
  if (deleteId && confirm("删除这条用量记录吗？")) { usage = usage.filter((entry) => entry.id !== deleteId); saveList(USAGE_KEY, usage); renderUsage(); }
});

renderSkills(); renderCost(); renderTemplates(); renderUsage();
