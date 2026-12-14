import { BUDGET_KEY, MODEL_PRICES_KEY, SERVICE_PRESETS, SKILLS_KEY, STATUS_PAGES_KEY, STORAGE_KEY, TEMPLATES_KEY, USAGE_KEY, budgetStatus, buildBackup, buildMarkdownReport, calculateModelCost, estimateTokens, expiringItems, filterCommands, generateApiCode, generateSkillInstallCommand, getPreset, normalizeModelPrice, normalizeSkill, normalizeStatusPage, normalizeTemplate, normalizeUsage, parseBackup, parseCsv, parseImport, parseTemplatesImport, predictExhaustion, presetFormValues, remainingPercent, renewItem, renewalCycleLabel, searchModelPrices, searchSkills, searchStatusPages, searchTemplates, sortItems, statusFor, summarize, summarizeUsage, toCsv, validateItem } from "./logic.js";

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


// ===== 手动功能（不计入定时迭代进度）=====
function downloadFile(name, content, type) {
  const blob = new Blob([content], { type });
  const link = Object.assign(document.createElement("a"), { href: URL.createObjectURL(blob), download: name });
  link.click(); URL.revokeObjectURL(link.href);
}

// 1. 模型价格预设库
let modelPrices = loadList(MODEL_PRICES_KEY).map(normalizeModelPrice);
function renderModelPrices() {
  const visible = searchModelPrices(modelPrices, $("priceSearch").value);
  $("priceList").innerHTML = visible.length ? visible.map((entry) => `<article class="mini-item">
    <h3>${escapeHtml(entry.model)}</h3>
    <p>输入 ${entry.inputPricePerMillion} / 输出 ${entry.outputPricePerMillion} / 缓存 ${entry.cachedPricePerMillion} ${escapeHtml(entry.currency)}（每百万 Token）</p>
    <div class="card-actions"><button data-apply-price="${entry.id}">套用到成本计算器</button><button data-delete-price="${entry.id}">删除</button></div>
  </article>`).join("") : `<div class="empty">还没有价格预设。</div>`;
}
$("modelPriceForm").addEventListener("submit", (event) => {
  event.preventDefault();
  modelPrices.unshift(normalizeModelPrice({ model:$("priceModel").value, currency:$("priceCurrency").value,
    inputPricePerMillion:$("priceInput").value, outputPricePerMillion:$("priceOutput").value, cachedPricePerMillion:$("priceCached").value }));
  saveList(MODEL_PRICES_KEY, modelPrices); event.target.reset(); renderModelPrices();
});
$("priceSearch").addEventListener("input", renderModelPrices);
$("priceList").addEventListener("click", (event) => {
  const applyId = event.target.dataset.applyPrice, deleteId = event.target.dataset.deletePrice;
  if (applyId) {
    const entry = modelPrices.find((item) => item.id === applyId);
    $("costModel").value = entry.model; $("costCurrency").value = entry.currency;
    $("costInputPrice").value = entry.inputPricePerMillion; $("costOutputPrice").value = entry.outputPricePerMillion;
    $("costCachedPrice").value = entry.cachedPricePerMillion; renderCost();
    $("calculatorPanel").scrollIntoView({ behavior:"smooth" });
  }
  if (deleteId && confirm("删除这个价格预设吗？")) { modelPrices = modelPrices.filter((item) => item.id !== deleteId); saveList(MODEL_PRICES_KEY, modelPrices); renderModelPrices(); }
});

// 2. Token 估算器
function renderTokenEstimate() {
  const result = estimateTokens($("tokenText").value);
  $("tokenResult").innerHTML = [["估算 Token", result.tokens.toLocaleString()], ["字符数", result.characters.toLocaleString()],
    ["英文词数", result.words.toLocaleString()], ["中日韩字符", result.cjkCharacters.toLocaleString()]]
    .map(([label, value]) => `<article><span>${label}</span><strong>${value}</strong></article>`).join("");
  return result;
}
$("tokenText").addEventListener("input", renderTokenEstimate);
$("tokenApplyBtn").addEventListener("click", () => {
  $("costInputTokens").value = renderTokenEstimate().tokens; renderCost();
  $("calculatorPanel").scrollIntoView({ behavior:"smooth" });
});

// 3. API 请求代码生成器
function renderApiCode() {
  const code = generateApiCode({ baseUrl:$("apiBaseUrl").value, model:$("apiModel").value, prompt:$("apiPrompt").value });
  $("apiCodeList").innerHTML = [["curl", code.curl], ["Python", code.python], ["JavaScript", code.javascript]]
    .map(([label, value]) => `<article class="mini-item"><h3>${label}</h3><pre>${escapeHtml(value)}</pre>
      <div class="card-actions"><button data-copy-code="${label}">复制 ${label} 代码</button></div></article>`).join("");
  $("apiCodeList").querySelectorAll("[data-copy-code]").forEach((button) => {
    button.addEventListener("click", () => copyText(code[button.dataset.copyCode.toLowerCase()], button));
  });
}
$("apiCodeForm").addEventListener("input", renderApiCode);

// 4. Skill 安装命令生成器
function renderInstallCommand() {
  const command = generateSkillInstallCommand({ tool:$("installTool").value, source:$("installSource").value });
  $("installResult").innerHTML = command ? `<article class="mini-item"><code>${escapeHtml(command)}</code>
    <div class="card-actions"><button id="installCopyBtn">复制命令</button><button id="installSaveBtn">保存到 Skills 收藏夹</button></div></article>`
    : `<div class="empty">输入仓库或包名后生成安装命令。</div>`;
  if (!command) return;
  $("installCopyBtn").addEventListener("click", (event) => copyText(command, event.target));
  $("installSaveBtn").addEventListener("click", () => {
    skills.unshift(normalizeSkill({ name:$("installName").value || $("installSource").value, source:"", purpose:"", tags:[], installCommand:command }));
    saveList(SKILLS_KEY, skills); renderSkills(); $("skillsPanel").scrollIntoView({ behavior:"smooth" });
  });
}
$("skillInstallForm").addEventListener("input", renderInstallCommand);

// 5. 额度耗尽预测
function renderExhaustion() {
  const result = predictExhaustion({ remaining:$("exhaustRemaining").value, dailyUse:$("exhaustDaily").value });
  $("exhaustResult").innerHTML = [["预计可用天数", result.days === null ? "不限" : result.days.toFixed(1)],
    ["预计耗尽日期", result.date || "—"], ["说明", result.label]]
    .map(([label, value]) => `<article><span>${label}</span><strong>${escapeHtml(value)}</strong></article>`).join("");
}
$("exhaustForm").addEventListener("input", renderExhaustion);

// 6. AI 服务状态页收藏
let statusPages = loadList(STATUS_PAGES_KEY).map(normalizeStatusPage);
function renderStatusPages() {
  const visible = searchStatusPages(statusPages, $("statusSearch").value);
  $("statusList").innerHTML = visible.length ? visible.map((entry) => `<article class="mini-item">
    <h3>${escapeHtml(entry.name)}</h3>${entry.notes ? `<p>${escapeHtml(entry.notes)}</p>` : ""}
    <div class="card-actions"><a href="${escapeHtml(entry.url)}" target="_blank" rel="noreferrer">打开状态页</a><button data-delete-status="${entry.id}">删除</button></div>
  </article>`).join("") : `<div class="empty">还没有收藏状态页。</div>`;
}
$("statusPageForm").addEventListener("submit", (event) => {
  event.preventDefault();
  statusPages.unshift(normalizeStatusPage({ name:$("statusName").value, url:$("statusUrl").value, notes:$("statusNotes").value }));
  saveList(STATUS_PAGES_KEY, statusPages); event.target.reset(); renderStatusPages();
});
$("statusSearch").addEventListener("input", renderStatusPages);
$("statusList").addEventListener("click", (event) => {
  const deleteId = event.target.dataset.deleteStatus;
  if (deleteId && confirm("删除这个状态页收藏吗？")) { statusPages = statusPages.filter((item) => item.id !== deleteId); saveList(STATUS_PAGES_KEY, statusPages); renderStatusPages(); }
});

// 7. 预算告警阈值
let budgetSettings = (() => { try { return JSON.parse(localStorage.getItem(BUDGET_KEY)) || { budget:0, alertPercent:80 }; } catch { return { budget:0, alertPercent:80 }; } })();
function renderBudget() {
  const monthlyCost = summarize(items).monthlyCost;
  const status = budgetStatus({ monthlyCost, budget:budgetSettings.budget, alertPercent:budgetSettings.alertPercent });
  $("budgetResult").innerHTML = [["人民币月费", money(monthlyCost)], ["月度预算", money(budgetSettings.budget)],
    ["预算使用率", `${status.percent.toFixed(0)}%`], ["状态", status.label]]
    .map(([label, value]) => `<article><span>${label}</span><strong>${escapeHtml(value)}</strong></article>`).join("");
}
$("budgetAmount").value = budgetSettings.budget;
$("budgetAlertPercent").value = budgetSettings.alertPercent;
$("budgetForm").addEventListener("input", () => {
  budgetSettings = { budget:Number($("budgetAmount").value) || 0, alertPercent:Number($("budgetAlertPercent").value) || 0 };
  localStorage.setItem(BUDGET_KEY, JSON.stringify(budgetSettings)); renderBudget();
});
new MutationObserver(renderBudget).observe($("statCost"), { childList:true, characterData:true, subtree:true });

// 8. 全量备份与恢复
$("backupExportBtn").addEventListener("click", () => {
  downloadFile("quota-watch-backup.json", JSON.stringify(buildBackup({
    items, skills, templates, usage, modelPrices, statusPages, budget:budgetSettings,
  }), null, 2), "application/json");
});
$("backupImportInput").addEventListener("change", async (event) => {
  const file = event.target.files[0]; if (!file) return;
  try {
    const data = parseBackup(await file.text());
    if (!confirm("导入将覆盖当前全部本地数据，确定继续吗？")) return;
    items = data.items; skills = data.skills; templates = data.templates; usage = data.usage;
    modelPrices = data.modelPrices; statusPages = data.statusPages;
    if (data.budget) { budgetSettings = data.budget; $("budgetAmount").value = budgetSettings.budget; $("budgetAlertPercent").value = budgetSettings.alertPercent; localStorage.setItem(BUDGET_KEY, JSON.stringify(budgetSettings)); }
    save(); saveList(SKILLS_KEY, skills); saveList(TEMPLATES_KEY, templates); saveList(USAGE_KEY, usage);
    saveList(MODEL_PRICES_KEY, modelPrices); saveList(STATUS_PAGES_KEY, statusPages);
    render(); renderSkills(); renderTemplates(); renderUsage(); renderModelPrices(); renderStatusPages(); renderBudget();
    $("backupMessage").textContent = "全量备份已恢复。";
  } catch (error) { alert(`备份导入失败：${error.message}`); }
  event.target.value = "";
});

// 10. Markdown 报告导出
function currentReport() { return buildMarkdownReport({ items, skills, templates, usage }); }
$("reportDownloadBtn").addEventListener("click", () => downloadFile("quota-watch-report.md", currentReport(), "text/markdown;charset=utf-8"));
$("reportCopyBtn").addEventListener("click", (event) => copyText(currentReport(), event.target));

// 9. 命令面板与快捷键
const paletteCommands = [
  ["添加服务", "servicesPanel form", () => window.scrollTo({ top:0, behavior:"smooth" })],
  ["Skills 收藏夹", "skills", () => $("skillsPanel").scrollIntoView({ behavior:"smooth" })],
  ["大模型调用成本计算器", "cost calculator", () => $("calculatorPanel").scrollIntoView({ behavior:"smooth" })],
  ["Prompt / Skill 模板库", "templates prompt", () => $("templatesPanel").scrollIntoView({ behavior:"smooth" })],
  ["模型调用用量记录", "usage", () => $("usagePanel").scrollIntoView({ behavior:"smooth" })],
  ["模型价格预设库", "model prices", () => $("modelPricesPanel").scrollIntoView({ behavior:"smooth" })],
  ["Token 估算器", "token", () => $("tokenPanel").scrollIntoView({ behavior:"smooth" })],
  ["API 请求代码生成器", "api code curl python javascript", () => $("apiCodePanel").scrollIntoView({ behavior:"smooth" })],
  ["Skill 安装命令生成器", "install command", () => $("skillInstallPanel").scrollIntoView({ behavior:"smooth" })],
  ["额度耗尽预测", "exhaustion predict", () => $("exhaustPanel").scrollIntoView({ behavior:"smooth" })],
  ["AI 服务状态页收藏", "status pages", () => $("statusPagesPanel").scrollIntoView({ behavior:"smooth" })],
  ["预算告警阈值", "budget", () => $("budgetPanel").scrollIntoView({ behavior:"smooth" })],
  ["全量备份与恢复", "backup restore", () => $("backupPanel").scrollIntoView({ behavior:"smooth" })],
  ["导出 JSON", "export json", () => $("exportBtn").click()],
  ["导出 CSV", "export csv", () => $("exportCsvBtn").click()],
  ["开启到期通知", "notification", () => $("notifyBtn").click()],
  ["导出全量备份", "backup export", () => $("backupExportBtn").click()],
  ["下载 Markdown 报告", "markdown report", () => $("reportDownloadBtn").click()],
].map(([title, keywords, run]) => ({ title, keywords, run }));
let paletteVisible = [], paletteIndex = 0;
function renderPalette() {
  paletteVisible = filterCommands(paletteCommands, $("paletteInput").value);
  paletteIndex = Math.max(0, Math.min(paletteIndex, paletteVisible.length - 1));
  $("paletteList").innerHTML = paletteVisible.length ? paletteVisible.map((command, index) =>
    `<button type="button" role="option" aria-selected="${index === paletteIndex}" class="palette-item${index === paletteIndex ? " active" : ""}" data-palette-index="${index}">${escapeHtml(command.title)}</button>`).join("")
    : `<div class="empty">没有匹配的命令。</div>`;
}
function openPalette() { $("commandPalette").hidden = false; $("paletteInput").value = ""; paletteIndex = 0; renderPalette(); $("paletteInput").focus(); }
function closePalette() { $("commandPalette").hidden = true; }
function runPaletteCommand(index) { const command = paletteVisible[index]; if (!command) return; closePalette(); command.run(); }
$("paletteOpenBtn").addEventListener("click", openPalette);
$("paletteInput").addEventListener("input", () => { paletteIndex = 0; renderPalette(); });
$("paletteList").addEventListener("click", (event) => runPaletteCommand(Number(event.target.dataset.paletteIndex)));
$("commandPalette").addEventListener("click", (event) => { if (event.target === $("commandPalette")) closePalette(); });
document.addEventListener("keydown", (event) => {
  if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "k") { event.preventDefault(); $("commandPalette").hidden ? openPalette() : closePalette(); return; }
  if ($("commandPalette").hidden) return;
  if (event.key === "Escape") closePalette();
  if (event.key === "ArrowDown") { event.preventDefault(); paletteIndex = Math.min(paletteIndex + 1, paletteVisible.length - 1); renderPalette(); }
  if (event.key === "ArrowUp") { event.preventDefault(); paletteIndex = Math.max(paletteIndex - 1, 0); renderPalette(); }
  if (event.key === "Enter") { event.preventDefault(); runPaletteCommand(paletteIndex); }
});

renderModelPrices(); renderTokenEstimate(); renderApiCode(); renderInstallCommand();
renderExhaustion(); renderStatusPages(); renderBudget();
