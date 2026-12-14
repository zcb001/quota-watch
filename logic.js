export const STORAGE_KEY = "quota-watch:v1";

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
    monthlyCost: active.reduce((sum, item) => sum + (Number(item.monthlyCost) || 0), 0),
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
