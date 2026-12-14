export const STORAGE_KEY = "quota-watch:v1";

// 一键填入表单的服务预设。价格与额度随套餐变化，故月费与额度留空（0），
// 只预填名称、常见套餐名、单位、币种、官网与填写提示，避免给出过期数字。
export const SERVICE_PRESETS = Object.freeze([
  Object.freeze({ id: "qoder", name: "Qoder", plan: "Bot Credits", unit: "credits", currency: "CNY", url: "https://qoder.com", notes: "填写 Bot 额度与到期日，临期优先使用", hint: "适合记录 Qoder 的 Bot 额度包与到期日" }),
  Object.freeze({ id: "openrouter", name: "OpenRouter", plan: "API Credits", unit: "USD", currency: "USD", url: "https://openrouter.ai", notes: "填写账户余额（USD），无到期日可留空", hint: "适合记录 OpenRouter 的 API 余额" }),
  Object.freeze({ id: "manus", name: "Manus", plan: "Pro", unit: "credits", currency: "CNY", url: "https://manus.im", notes: "填写当月 credits 与续费日期", hint: "适合记录 Manus 订阅 credits 与续费日" }),
  Object.freeze({ id: "cursor", name: "Cursor", plan: "Pro", unit: "requests", currency: "USD", url: "https://cursor.com", notes: "填写当月用量上限与续费日期", hint: "适合记录 Cursor 订阅用量与续费日" }),
  Object.freeze({ id: "chatgpt", name: "ChatGPT", plan: "Plus", unit: "quota", currency: "USD", url: "https://chatgpt.com", notes: "填写套餐续费日期，额度按实际限制记录", hint: "适合记录 ChatGPT 订阅续费日" }),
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
    currency: preset.currency, expiresAt: "",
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

const CSV_FIELDS = ["name", "plan", "totalCredits", "remainingCredits", "unit", "monthlyCost", "currency", "expiresAt", "url", "notes"];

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
      currency: raw.currency || "CNY", expiresAt: raw.expiresAt || "", url: raw.url || "", notes: raw.notes || "",
    };
  });
}
