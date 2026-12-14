export const STORAGE_KEY = "quota-watch:v1";

// 一键填入表单的服务预设。价格与额度随套餐变化，故月费与额度留空（0），
// 只预填名称、常见套餐名、单位、币种、官网与填写提示，避免给出过期数字。
export const SERVICE_PRESETS = Object.freeze([
  Object.freeze({ id: "qoder", name: "Qoder", plan: "Bot Credits", unit: "credits", currency: "CNY", url: "https://qoder.com", renewalCycle: "monthly", notes: "填写 Bot 额度与到期日，临期优先使用", hint: "适合记录 Qoder 的 Bot 额度包与到期日" }),
  Object.freeze({ id: "openrouter", name: "OpenRouter", plan: "API Credits", unit: "USD", currency: "USD", url: "https://openrouter.ai", renewalCycle: "none", notes: "填写账户余额（USD），无到期日可留空", hint: "适合记录 OpenRouter 的 API 余额" }),
  Object.freeze({ id: "manus", name: "Manus", plan: "Pro", unit: "credits", currency: "CNY", url: "https://manus.im", renewalCycle: "monthly", notes: "填写当月 credits 与续费日期", hint: "适合记录 Manus 订阅 credits 与续费日" }),
  Object.freeze({ id: "cursor", name: "Cursor", plan: "Pro", unit: "requests", currency: "USD", url: "https://cursor.com", renewalCycle: "monthly", notes: "填写当月用量上限与续费日期", hint: "适合记录 Cursor 订阅用量与续费日" }),
  Object.freeze({ id: "chatgpt", name: "ChatGPT", plan: "Plus", unit: "quota", currency: "USD", url: "https://chatgpt.com", renewalCycle: "monthly", notes: "填写套餐续费日期，额度按实际限制记录", hint: "适合记录 ChatGPT 订阅续费日" }),
]);

export function getPreset(id) {
  return SERVICE_PRESETS.find((preset) => preset.id === id) || null;
}

// 返回可直接写入表单的值（新对象，修改它不会污染预设本身）；未知 id 返回 null。
export function presetFormValues(id) {
  const preset = getPreset(id);
  if (!preset) return null;
  return {
    name: preset.name, plan: preset.plan,
    totalCredits: 0, remainingCredits: 0,
    unit: preset.unit, monthlyCost: 0,
    currency: preset.currency, expiresAt: "", renewalCycle: preset.renewalCycle || "none", lastRenewedAt: "",
    url: preset.url, notes: preset.notes,
  };
}

export function daysUntil(dateString, now = new Date()) {
  if (!dateString) return null;
  const target = new Date(`${dateString}T00:00:00`);
  if (Number.isNaN(target.getTime())) return null;
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  return Math.round((target - today) / 86400000);
}

// 续费周期：一键续期按周期顺延到期日，并把剩余额度重置为总额度。
export const RENEWAL_CYCLES = Object.freeze([
  Object.freeze({ id: "none", label: "不续费 / 一次性", months: 0, days: 0 }),
  Object.freeze({ id: "weekly", label: "每周", months: 0, days: 7 }),
  Object.freeze({ id: "monthly", label: "每月", months: 1, days: 0 }),
  Object.freeze({ id: "quarterly", label: "每季", months: 3, days: 0 }),
  Object.freeze({ id: "halfYearly", label: "每半年", months: 6, days: 0 }),
  Object.freeze({ id: "yearly", label: "每年", months: 12, days: 0 }),
]);

export function normalizeRenewalCycle(value) {
  return RENEWAL_CYCLES.some((cycle) => cycle.id === value) ? value : "none";
}

export function renewalCycleLabel(value) {
  return RENEWAL_CYCLES.find((cycle) => cycle.id === normalizeRenewalCycle(value)).label;
}

function toDateString(date) {
  const pad = (n) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

// 按月顺延时钳制到目标月最后一天（如 1 月 31 日 + 1 个月 = 2 月 28 日）。
export function addRenewalCycle(dateString, cycleId) {
  const cycle = RENEWAL_CYCLES.find((entry) => entry.id === normalizeRenewalCycle(cycleId));
  const base = new Date(`${dateString}T00:00:00`);
  if (!cycle || cycle.id === "none" || Number.isNaN(base.getTime())) return null;
  if (cycle.days) { base.setDate(base.getDate() + cycle.days); return toDateString(base); }
  const day = base.getDate();
  base.setDate(1);
  base.setMonth(base.getMonth() + cycle.months);
  const lastDay = new Date(base.getFullYear(), base.getMonth() + 1, 0).getDate();
  base.setDate(Math.min(day, lastDay));
  return toDateString(base);
}

// 一键续期：未过期时从原到期日顺延（不损失剩余天数），已过期/无到期日时从今天起算；
// 剩余额度重置为总额度，记录续期日期。无续费周期时返回 null，不做任何改动。
export function renewItem(item, now = new Date()) {
  const cycle = normalizeRenewalCycle(item.renewalCycle);
  if (cycle === "none") return null;
  const today = toDateString(now);
  const base = item.expiresAt && daysUntil(item.expiresAt, now) >= 0 ? item.expiresAt : today;
  return {
    ...item,
    renewalCycle: cycle,
    expiresAt: addRenewalCycle(base, cycle),
    remainingCredits: Number(item.totalCredits) > 0 ? Number(item.totalCredits) : (Number(item.remainingCredits) || 0),
    lastRenewedAt: today,
  };
}

export function statusFor(item, now = new Date()) {
  const days = daysUntil(item.expiresAt, now);
  if (days === null) return { key: "none", label: "无到期日", days };
  if (days < 0) return { key: "expired", label: "已过期", days };
  if (days <= 3) return { key: "urgent", label: `${days} 天内到期`, days };
  if (days <= 14) return { key: "soon", label: `${days} 天后到期`, days };
  return { key: "ok", label: `${days} 天后到期`, days };
}

export function remainingPercent(item) {
  const total = Number(item.totalCredits) || 0;
  const remaining = Number(item.remainingCredits) || 0;
  if (total <= 0) return 0;
  return Math.max(0, Math.min(100, (remaining / total) * 100));
}

export function summarize(items, now = new Date()) {
  const active = items.filter((item) => statusFor(item, now).key !== "expired");
  return {
    services: items.length,
    expiringSoon: items.filter((item) => ["urgent", "soon"].includes(statusFor(item, now).key)).length,
    expired: items.length - active.length,
    monthlyCost: active.filter((item) => !item.currency || item.currency === "CNY").reduce((sum, item) => sum + (Number(item.monthlyCost) || 0), 0),
    remainingCredits: active.reduce((sum, item) => sum + (Number(item.remainingCredits) || 0), 0),
  };
}

export function sortItems(items, now = new Date()) {
  const rank = { expired: 0, urgent: 1, soon: 2, ok: 3, none: 4 };
  return [...items].sort((a, b) => {
    const sa = statusFor(a, now);
    const sb = statusFor(b, now);
    return rank[sa.key] - rank[sb.key] || (sa.days ?? 99999) - (sb.days ?? 99999) || a.name.localeCompare(b.name, "zh-CN");
  });
}

export function validateItem(item) {
  const errors = [];
  if (!item.name?.trim()) errors.push("服务名称不能为空");
  if ((Number(item.totalCredits) || 0) < 0) errors.push("总额度不能为负数");
  if ((Number(item.remainingCredits) || 0) < 0) errors.push("剩余额度不能为负数");
  if ((Number(item.remainingCredits) || 0) > (Number(item.totalCredits) || 0) && Number(item.totalCredits) > 0) {
    errors.push("剩余额度不能超过总额度");
  }
  if ((Number(item.monthlyCost) || 0) < 0) errors.push("月费不能为负数");
  if (item.renewalCycle && !RENEWAL_CYCLES.some((cycle) => cycle.id === item.renewalCycle)) errors.push("续费周期不正确");
  return errors;
}

export function parseImport(text) {
  const data = JSON.parse(text);
  const items = Array.isArray(data) ? data : data.items;
  if (!Array.isArray(items)) throw new Error("导入文件格式不正确");
  return items.map((item) => ({
    id: item.id || crypto.randomUUID(),
    name: String(item.name || "未命名服务"),
    plan: String(item.plan || ""),
    totalCredits: Number(item.totalCredits) || 0,
    remainingCredits: Number(item.remainingCredits) || 0,
    unit: String(item.unit || "credits"),
    monthlyCost: Number(item.monthlyCost) || 0,
    currency: String(item.currency || "CNY"),
    expiresAt: String(item.expiresAt || ""),
    renewalCycle: normalizeRenewalCycle(item.renewalCycle),
    lastRenewedAt: String(item.lastRenewedAt || ""),
    url: String(item.url || ""),
    notes: String(item.notes || ""),
  }));
}

export function expiringItems(items, withinDays = 14, now = new Date()) {
  return sortItems(items, now).filter((item) => {
    const days = daysUntil(item.expiresAt, now);
    return days !== null && days >= 0 && days <= withinDays;
  });
}

const CSV_FIELDS = ["name", "plan", "totalCredits", "remainingCredits", "unit", "monthlyCost", "currency", "expiresAt", "renewalCycle", "lastRenewedAt", "url", "notes"];

function csvCell(value) {
  const text = String(value ?? "");
  return /[",\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
}

export function toCsv(items) {
  return [CSV_FIELDS.join(","), ...items.map((item) => CSV_FIELDS.map((field) => csvCell(item[field])).join(","))].join("\n");
}

export function parseCsv(text) {
  const rows = [];
  let row = [], cell = "", quoted = false;
  for (let i = 0; i < text.length; i++) {
    const char = text[i];
    if (quoted) {
      if (char === '"' && text[i + 1] === '"') { cell += '"'; i++; }
      else if (char === '"') quoted = false;
      else cell += char;
    } else if (char === '"') quoted = true;
    else if (char === ",") { row.push(cell); cell = ""; }
    else if (char === "\n") { row.push(cell); rows.push(row); row = []; cell = ""; }
    else if (char !== "\r") cell += char;
  }
  if (cell || row.length) { row.push(cell); rows.push(row); }
  const [headers, ...data] = rows.filter((entry) => entry.some((value) => value.trim()));
  if (!headers?.includes("name")) throw new Error("CSV 缺少 name 列");
  return data.map((values) => {
    const raw = Object.fromEntries(headers.map((header, index) => [header.trim(), values[index] ?? ""]));
    return {
      id: crypto.randomUUID(), name: raw.name || "未命名服务", plan: raw.plan || "",
      totalCredits: Number(raw.totalCredits) || 0, remainingCredits: Number(raw.remainingCredits) || 0,
      unit: raw.unit || "credits", monthlyCost: Number(raw.monthlyCost) || 0,
      currency: raw.currency || "CNY", expiresAt: raw.expiresAt || "", renewalCycle: normalizeRenewalCycle(raw.renewalCycle), lastRenewedAt: raw.lastRenewedAt || "", url: raw.url || "", notes: raw.notes || "",
    };
  });
}

export const SKILLS_KEY = "quota-watch:skills:v1";
export const TEMPLATES_KEY = "quota-watch:templates:v1";
export const USAGE_KEY = "quota-watch:usage:v1";

export function normalizeTags(value) {
  const tags = Array.isArray(value) ? value : String(value || "").split(/[,，]/);
  return [...new Set(tags.map((tag) => String(tag).trim()).filter(Boolean))];
}

export function normalizeSkill(skill = {}) {
  return {
    id: skill.id || crypto.randomUUID(),
    name: String(skill.name || "未命名 Skill").trim(),
    source: String(skill.source || "").trim(),
    purpose: String(skill.purpose || "").trim(),
    tags: normalizeTags(skill.tags),
    installCommand: String(skill.installCommand || "").trim(),
  };
}

export function searchSkills(skills, query = "") {
  const q = query.trim().toLowerCase();
  if (!q) return [...skills];
  return skills.filter((skill) => [skill.name, skill.source, skill.purpose, skill.installCommand, ...(skill.tags || [])]
    .join(" ").toLowerCase().includes(q));
}

export function calculateModelCost({ inputTokens = 0, outputTokens = 0, cachedTokens = 0,
  inputPricePerMillion = 0, outputPricePerMillion = 0, cachedPricePerMillion = 0,
  requestsPerDay = 1, daysPerMonth = 30 } = {}) {
  const n = (value) => Math.max(0, Number(value) || 0);
  const perRequest = (n(inputTokens) * n(inputPricePerMillion)
    + n(outputTokens) * n(outputPricePerMillion)
    + n(cachedTokens) * n(cachedPricePerMillion)) / 1_000_000;
  return {
    perRequest,
    daily: perRequest * n(requestsPerDay),
    monthly: perRequest * n(requestsPerDay) * n(daysPerMonth),
    totalTokens: n(inputTokens) + n(outputTokens) + n(cachedTokens),
  };
}

export function normalizeTemplate(template = {}) {
  return {
    id: template.id || crypto.randomUUID(),
    title: String(template.title || "未命名模板").trim(),
    category: String(template.category || "Prompt").trim(),
    tags: normalizeTags(template.tags),
    content: String(template.content || ""),
  };
}

export function searchTemplates(templates, query = "") {
  const q = query.trim().toLowerCase();
  if (!q) return [...templates];
  return templates.filter((template) => [template.title, template.category, template.content, ...(template.tags || [])]
    .join(" ").toLowerCase().includes(q));
}

export function parseTemplatesImport(text) {
  const data = JSON.parse(text);
  const templates = Array.isArray(data) ? data : data.templates;
  if (!Array.isArray(templates)) throw new Error("模板文件格式不正确");
  return templates.map(normalizeTemplate);
}

export function normalizeUsage(record = {}) {
  return {
    id: record.id || crypto.randomUUID(),
    date: String(record.date || new Date().toISOString().slice(0, 10)),
    model: String(record.model || "未命名模型").trim(),
    requests: Math.max(0, Number(record.requests) || 0),
    inputTokens: Math.max(0, Number(record.inputTokens) || 0),
    outputTokens: Math.max(0, Number(record.outputTokens) || 0),
    cachedTokens: Math.max(0, Number(record.cachedTokens) || 0),
    cost: Math.max(0, Number(record.cost) || 0),
    currency: String(record.currency || "USD"),
  };
}

export function summarizeUsage(records) {
  const byModel = new Map();
  for (const raw of records) {
    const record = normalizeUsage(raw);
    const current = byModel.get(record.model) || { model: record.model, requests: 0, inputTokens: 0, outputTokens: 0, cachedTokens: 0, totalTokens: 0, cost: 0, currency: record.currency };
    current.requests += record.requests;
    current.inputTokens += record.inputTokens;
    current.outputTokens += record.outputTokens;
    current.cachedTokens += record.cachedTokens;
    current.totalTokens += record.inputTokens + record.outputTokens + record.cachedTokens;
    if (current.currency === record.currency) current.cost += record.cost;
    byModel.set(record.model, current);
  }
  return [...byModel.values()].sort((a, b) => b.cost - a.cost || b.totalTokens - a.totalTokens);
}

// ===== 手动功能（不计入定时迭代进度）=====
export const MODEL_PRICES_KEY = "quota-watch:model-prices:v1";
export const STATUS_PAGES_KEY = "quota-watch:status-pages:v1";
export const BUDGET_KEY = "quota-watch:budget:v1";

const nonNegative = (value) => Math.max(0, Number(value) || 0);

// 1. 模型价格预设库
export function normalizeModelPrice(entry = {}) {
  return {
    id: entry.id || crypto.randomUUID(),
    model: String(entry.model || "未命名模型").trim(),
    inputPricePerMillion: nonNegative(entry.inputPricePerMillion),
    outputPricePerMillion: nonNegative(entry.outputPricePerMillion),
    cachedPricePerMillion: nonNegative(entry.cachedPricePerMillion),
    currency: String(entry.currency || "USD"),
  };
}
export function searchModelPrices(entries, query = "") {
  const q = query.trim().toLowerCase();
  return q ? entries.filter((entry) => entry.model.toLowerCase().includes(q)) : [...entries];
}

// 2. Token 估算器（启发式估算：CJK 字符约 1 token/字，拉丁词约 1.3 token/词，其余字符约 4 字符/token）
export function estimateTokens(text = "") {
  const value = String(text);
  const characters = [...value].length;
  const cjk = (value.match(/[\u3400-\u9fff\uf900-\ufaff\u3040-\u30ff\uac00-\ud7af]/g) || []).length;
  const words = (value.match(/[A-Za-z0-9]+(?:['_-][A-Za-z0-9]+)*/g) || []).length;
  const rest = Math.max(0, characters - cjk - (value.match(/[A-Za-z0-9\s]/g) || []).length);
  const tokens = Math.ceil(cjk + words * 1.3 + rest / 4);
  return { tokens, characters, words, cjkCharacters: cjk };
}

// 3. API 请求代码生成器（Key 永远是占位符）
export function generateApiCode({ baseUrl = "https://api.openai.com/v1", model = "gpt-4o-mini", prompt = "你好" } = {}) {
  const base = String(baseUrl || "https://api.openai.com/v1").trim().replace(/\/+$/, "");
  const body = { model: String(model || "gpt-4o-mini"), messages: [{ role: "user", content: String(prompt || "") }] };
  const json = JSON.stringify(body, null, 2);
  const shellJson = json.replaceAll("'", "'\\''");
  return {
    curl: `curl ${base}/chat/completions \\\n  -H "Content-Type: application/json" \\\n  -H "Authorization: Bearer $API_KEY" \\\n  -d '${shellJson}'`,
    python: `import os\nfrom openai import OpenAI\n\nclient = OpenAI(base_url="${base}", api_key=os.environ["API_KEY"])\nresponse = client.chat.completions.create(\n    model=${JSON.stringify(body.model)},\n    messages=[{"role": "user", "content": ${JSON.stringify(body.messages[0].content)}}],\n)\nprint(response.choices[0].message.content)`,
    javascript: `import OpenAI from "openai";\n\nconst client = new OpenAI({ baseURL: "${base}", apiKey: process.env.API_KEY });\nconst response = await client.chat.completions.create(${json});\nconsole.log(response.choices[0].message.content);`,
  };
}

// 4. Skill 安装命令生成器
export function generateSkillInstallCommand({ tool = "skills", source = "" } = {}) {
  const value = String(source || "").trim();
  if (!value) return "";
  const github = value.match(/github\.com[/:]([^/\s]+)\/([^/\s#?]+)/i);
  const repo = github ? `${github[1]}/${github[2].replace(/\.git$/, "")}` : value.replace(/^https?:\/\//, "");
  switch (tool) {
    case "git": return `git clone https://github.com/${repo}.git`;
    case "npm": return `npm install -g ${value}`;
    case "pip": return `pip install ${value}`;
    case "uv": return `uv tool install ${value}`;
    default: return `npx skills add ${repo}`;
  }
}

// 5. 额度耗尽预测
export function predictExhaustion({ remaining = 0, dailyUse = 0, now = new Date() } = {}) {
  const left = nonNegative(remaining), daily = nonNegative(dailyUse);
  if (daily <= 0) return { days: null, date: null, label: "每日消耗为 0，额度不会耗尽" };
  const days = left / daily;
  const date = new Date(now.getFullYear(), now.getMonth(), now.getDate() + Math.ceil(days));
  const dateString = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
  return { days, date: dateString, label: `预计可用 ${days.toFixed(1)} 天，约 ${dateString} 耗尽` };
}

// 6. AI 服务状态页收藏
export function normalizeStatusPage(entry = {}) {
  return {
    id: entry.id || crypto.randomUUID(),
    name: String(entry.name || "未命名服务").trim(),
    url: String(entry.url || "").trim(),
    notes: String(entry.notes || "").trim(),
  };
}
export function searchStatusPages(entries, query = "") {
  const q = query.trim().toLowerCase();
  return q ? entries.filter((entry) => `${entry.name} ${entry.url} ${entry.notes}`.toLowerCase().includes(q)) : [...entries];
}

// 7. 预算告警阈值
export function budgetStatus({ monthlyCost = 0, budget = 0, alertPercent = 80 } = {}) {
  const cost = nonNegative(monthlyCost), limit = nonNegative(budget);
  const threshold = Math.min(100, Math.max(0, Number(alertPercent) || 0));
  if (limit <= 0) return { key: "none", percent: 0, label: "未设置月度预算" };
  const percent = (cost / limit) * 100;
  if (cost > limit) return { key: "over", percent, label: `已超预算 ${(cost - limit).toFixed(2)}（${percent.toFixed(0)}%）` };
  if (percent >= threshold) return { key: "near", percent, label: `接近预算，已用 ${percent.toFixed(0)}%` };
  return { key: "ok", percent, label: `预算正常，已用 ${percent.toFixed(0)}%` };
}

// 8. 全量备份与恢复
export function buildBackup(data = {}) {
  return {
    app: "quota-watch", version: 2, exportedAt: new Date().toISOString(),
    items: data.items || [], skills: data.skills || [], templates: data.templates || [],
    usage: data.usage || [], modelPrices: data.modelPrices || [],
    statusPages: data.statusPages || [], budget: data.budget || null,
  };
}
export function parseBackup(text) {
  const data = JSON.parse(text);
  if (!data || typeof data !== "object" || Array.isArray(data)) throw new Error("备份文件格式不正确");
  for (const key of ["items", "skills", "templates", "usage", "modelPrices", "statusPages"]) {
    if (data[key] !== undefined && !Array.isArray(data[key])) throw new Error(`备份字段 ${key} 不是数组`);
  }
  return {
    items: parseImport(JSON.stringify({ items: data.items || [] })),
    skills: (data.skills || []).map(normalizeSkill),
    templates: (data.templates || []).map(normalizeTemplate),
    usage: (data.usage || []).map(normalizeUsage),
    modelPrices: (data.modelPrices || []).map(normalizeModelPrice),
    statusPages: (data.statusPages || []).map(normalizeStatusPage),
    budget: data.budget && typeof data.budget === "object"
      ? { budget: nonNegative(data.budget.budget), alertPercent: Math.min(100, nonNegative(data.budget.alertPercent || 80)) }
      : null,
  };
}

// 9. 命令面板动作过滤（UI 在 app.js）
export function filterCommands(commands, query = "") {
  const q = query.trim().toLowerCase();
  return q ? commands.filter((command) => `${command.title} ${command.keywords || ""}`.toLowerCase().includes(q)) : [...commands];
}

// 10. Markdown 报告导出
export function buildMarkdownReport({ items = [], skills = [], templates = [], usage = [], now = new Date() } = {}) {
  const summary = summarize(items, now);
  const usageSummary = summarizeUsage(usage);
  const lines = [
    "# QuotaWatch 报告", "",
    `生成时间：${now.toISOString().slice(0, 10)}`, "",
    "## 概览", "",
    `- 服务：${summary.services} 个（14 天内到期 ${summary.expiringSoon}，已过期 ${summary.expired}）`,
    `- 人民币月费合计：¥${summary.monthlyCost.toFixed(2)}`,
    `- Skills 收藏：${skills.length} 个`,
    `- Prompt / Skill 模板：${templates.length} 个`, "",
    "## 服务", "",
    ...(items.length ? items.map((item) => `- ${item.name}${item.plan ? `（${item.plan}）` : ""}：剩余 ${item.remainingCredits}/${item.totalCredits} ${item.unit}，到期 ${item.expiresAt || "—"}`) : ["- 暂无服务"]),
    "", "## Skills", "",
    ...(skills.length ? skills.map((skill) => `- ${skill.name}${skill.purpose ? `：${skill.purpose}` : ""}`) : ["- 暂无收藏"]),
    "", "## 模型用量", "",
    ...(usageSummary.length ? usageSummary.map((entry) => `- ${entry.model}：${entry.requests} 次请求，${entry.totalTokens} Token，成本 ${entry.cost.toFixed(4)} ${entry.currency}`) : ["- 暂无用量记录"]),
    "",
  ];
  return lines.join("\n");
}
