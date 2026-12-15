// v2.0 纯后端版。APP_VERSION 是版本号的单一来源，
// 页脚、全量备份与 Markdown 报告都引用它；package.json、sw.js 缓存名与
// CHANGELOG 顶部版本由回归测试校验与它一致，避免发版时漏改一处。
export const APP_VERSION = "2.0.0";
export const STORAGE_KEY = "quota-watch:v1";

// ===== 第 19 次定时迭代：安全加固 =====
// 导入文件与本地旧数据都不可信：记录 id 会拼进 HTML 属性、链接会成为
// 可点击 href，因此在规范化入口统一清洗，渲染层再转义一遍（纵深防御）。
export function escapeHtml(value) {
  return String(value ?? "").replace(/[&<>'"]/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", "'": "&#39;", '"': "&quot;" }[char]));
}

// 只放行 http/https 且不内嵌账号密码的链接；javascript:/data:/ftp: 等
// 一律返回空串，避免导入的记录变成可点击的脚本链接。
export function safeHttpUrl(value) {
  const text = String(value ?? "").trim();
  if (!text) return "";
  try {
    const url = new URL(text);
    if (!["http:", "https:"].includes(url.protocol) || url.username || url.password) return "";
    return url.toString();
  } catch { return ""; }
}

// id 只保留字母、数字与 . _ -（UUID 与既有短 id 都符合）；含引号、空格、
// 尖括号等可破坏属性/选择器的 id 一律换成新 UUID，不原样进入页面。
export function normalizeRecordId(value) {
  const text = typeof value === "string" || typeof value === "number" ? String(value).trim() : "";
  return /^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/.test(text) ? text : crypto.randomUUID();
}

// 一键填入表单的服务预设。价格与额度随套餐变化，故月费与额度留空（0），
// 只预填名称、常见套餐名、单位、币种、官网与填写提示，避免给出过期数字。
export const SERVICE_PRESETS = Object.freeze([
  Object.freeze({ id: "qoder", name: "Qoder", plan: "Bot Credits", unit: "credits", currency: "CNY", url: "https://qoder.com", category: "编程工具", tags: ["编程", "额度包"], renewalCycle: "monthly", notes: "填写 Bot 额度与到期日，临期优先使用", hint: "适合记录 Qoder 的 Bot 额度包与到期日" }),
  Object.freeze({ id: "openrouter", name: "OpenRouter", plan: "API Credits", unit: "USD", currency: "USD", url: "https://openrouter.ai", category: "API 服务", tags: ["API", "余额"], renewalCycle: "none", notes: "填写账户余额（USD），无到期日可留空", hint: "适合记录 OpenRouter 的 API 余额" }),
  Object.freeze({ id: "manus", name: "Manus", plan: "Pro", unit: "credits", currency: "CNY", url: "https://manus.im", category: "AI 助手", tags: ["Agent", "订阅"], renewalCycle: "monthly", notes: "填写当月 credits 与续费日期", hint: "适合记录 Manus 订阅 credits 与续费日" }),
  Object.freeze({ id: "cursor", name: "Cursor", plan: "Pro", unit: "requests", currency: "USD", url: "https://cursor.com", category: "编程工具", tags: ["编程", "订阅"], renewalCycle: "monthly", notes: "填写当月用量上限与续费日期", hint: "适合记录 Cursor 订阅用量与续费日" }),
  Object.freeze({ id: "chatgpt", name: "ChatGPT", plan: "Plus", unit: "quota", currency: "USD", url: "https://chatgpt.com", category: "AI 助手", tags: ["对话", "订阅"], renewalCycle: "monthly", notes: "填写套餐续费日期，额度按实际限制记录", hint: "适合记录 ChatGPT 订阅续费日" }),
]);

export function getPreset(id) {
  return SERVICE_PRESETS.find((preset) => preset.id === id) || null;
}


// ===== 第 14 次定时迭代：分类、标签与批量编辑 =====
// 服务可填一个分类与多个标签（旧数据无字段时视为未分类、无标签）。
// 分类/标签只做本地整理与筛选，不联网、不改变额度与统计口径。
export const SERVICE_CATEGORY_SUGGESTIONS = Object.freeze([
  "编程工具", "API 服务", "AI 助手", "图像生成", "语音音频", "其他",
]);
export const UNCATEGORIZED_CATEGORY = "__uncategorized__";
export const MAX_SERVICE_TAGS = 12;

export function normalizeServiceCategory(value) {
  if (value === null || value === undefined || typeof value === "object") return "";
  return String(value).trim().replace(/\s+/g, " ").slice(0, 40);
}

export function serviceCategory(item) {
  return normalizeServiceCategory(item?.category);
}
export function serviceTags(item) {
  return normalizeTags(item?.tags);
}

// 汇总分类及数量（含未分类），按数量降序、名称升序；未分类用哨兵值表示，
// 避免与用户真的填了「未分类」混淆。
export function collectServiceCategories(items = []) {
  const counts = new Map();
  for (const item of items) {
    const category = serviceCategory(item) || UNCATEGORIZED_CATEGORY;
    counts.set(category, (counts.get(category) || 0) + 1);
  }
  return [...counts.entries()]
    .map(([category, count]) => ({ category, count }))
    .sort((a, b) => b.count - a.count
      || (a.category === UNCATEGORIZED_CATEGORY) - (b.category === UNCATEGORIZED_CATEGORY)
      || a.category.localeCompare(b.category, "zh-CN"));
}

export function collectServiceTags(items = []) {
  const counts = new Map();
  for (const item of items) {
    for (const tag of serviceTags(item)) {
      const key = tag.toLowerCase();
      const current = counts.get(key) || { tag, count: 0 };
      current.count++;
      counts.set(key, current);
    }
  }
  return [...counts.values()].sort((a, b) => b.count - a.count || a.tag.localeCompare(b.tag, "zh-CN"));
}

export function matchesServiceCategoryTag(item, { category = "", tag = "", query = "" } = {}) {
  const wantedCategory = String(category || "");
  if (wantedCategory === UNCATEGORIZED_CATEGORY) {
    if (serviceCategory(item)) return false;
  } else if (wantedCategory && serviceCategory(item).toLowerCase() !== wantedCategory.toLowerCase()) {
    return false;
  }
  const wantedTag = String(tag || "").trim().toLowerCase();
  if (wantedTag && !serviceTags(item).some((entry) => entry.toLowerCase() === wantedTag)) return false;
  const q = String(query || "").trim().toLowerCase();
  if (!q) return true;
  return [item?.name, item?.plan, serviceCategory(item), item?.notes, ...serviceTags(item)]
    .join(" ").toLowerCase().includes(q);
}

export function filterItemsByCategoryTag(items = [], options = {}) {
  return items.filter((item) => matchesServiceCategoryTag(item, options));
}

// 批量编辑选中服务：只改明确传入的字段，未传字段保持原样。
// - category: undefined 不改，"" 清空为未分类，其余设为该分类
// - addTags / removeTags: 增删标签（大小写不敏感去重，最多保留 12 个）
// - renewalCycle: 合法周期才应用；archived: true/false 批量归档/恢复
// 纯函数不修改入参；返回新列表与实际发生变化的记录数/ id。
export function applyBulkEdit(items = [], selectedIds = [], changes = {}, now = new Date()) {
  const selected = new Set([...selectedIds].map((id) => String(id)));
  const hasCategory = Object.hasOwn(changes, "category");
  const category = hasCategory ? normalizeServiceCategory(changes.category) : undefined;
  const addTags = normalizeTags(changes.addTags);
  const removeKeys = new Set(normalizeTags(changes.removeTags).map((tag) => tag.toLowerCase()));
  const renewalCycle = changes.renewalCycle !== undefined
    && RENEWAL_CYCLES.some((cycle) => cycle.id === changes.renewalCycle)
    ? changes.renewalCycle : undefined;
  const archived = typeof changes.archived === "boolean" ? changes.archived : undefined;
  const changedIds = [];
  const nextItems = items.map((item) => {
    if (!selected.has(String(item?.id))) return item;
    let next = { ...item, category: serviceCategory(item), tags: serviceTags(item) };
    if (hasCategory) next.category = category;
    if (addTags.length || removeKeys.size) {
      next.tags = normalizeTags([
        ...next.tags.filter((tag) => !removeKeys.has(tag.toLowerCase())),
        ...addTags.filter((tag) => !removeKeys.has(tag.toLowerCase())),
      ]);
    }
    if (renewalCycle !== undefined) next.renewalCycle = renewalCycle;
    if (archived !== undefined) next = archived ? archiveItem(next, now) : unarchiveItem(next);
    const changed = JSON.stringify(next) !== JSON.stringify({ ...item, category: serviceCategory(item), tags: serviceTags(item) });
    if (changed) changedIds.push(item.id);
    return changed ? next : item;
  });
  return { items: nextItems, updated: changedIds.length, changedIds };
}

export function bulkDeleteItems(items = [], selectedIds = []) {
  const selected = new Set([...selectedIds].map((id) => String(id)));
  const nextItems = items.filter((item) => !selected.has(String(item?.id)));
  return { items: nextItems, deleted: items.length - nextItems.length };
}

// ===== 第 17 次定时迭代：删除撤销 =====
// 删除前把被删记录连同原下标深拷贝进内存撤销栈（不落盘、不进备份/导出，
// 刷新即失效）；窗口内可一键恢复到原位置。恢复时若同 id 记录已存在
// （例如删除后又导入了同一条）则跳过，避免重复；过期条目不可恢复。
export const UNDO_DELETE_WINDOW_MS = 20000;
export const UNDO_DELETE_COLLECTIONS = Object.freeze([
  "items", "skills", "templates", "usage", "modelPrices", "statusPages",
]);
const UNDO_COLLECTION_LABELS = Object.freeze({
  items: Object.freeze({ zh: "服务", en: "service", enPlural: "services" }),
  skills: Object.freeze({ zh: "Skill 收藏", en: "Skill", enPlural: "Skills" }),
  templates: Object.freeze({ zh: "模板", en: "template", enPlural: "templates" }),
  usage: Object.freeze({ zh: "用量记录", en: "usage record", enPlural: "usage records" }),
  modelPrices: Object.freeze({ zh: "价格预设", en: "price preset", enPlural: "price presets" }),
  statusPages: Object.freeze({ zh: "状态页收藏", en: "status page", enPlural: "status pages" }),
});

function cloneUndoRecord(record) {
  if (typeof structuredClone === "function") return structuredClone(record);
  return JSON.parse(JSON.stringify(record));
}

function undoDisplayName(record) {
  const value = record?.name ?? record?.title ?? record?.model ?? "";
  return String(value).trim().slice(0, 60);
}

// 捕获一次删除：未知分区或没有命中记录时返回 null（不产生空撤销条目）。
export function captureDeletedRecords(collection, records = [], ids = [], now = Date.now()) {
  if (!UNDO_DELETE_COLLECTIONS.includes(collection)) return null;
  const wanted = new Set([...ids].map((id) => String(id)));
  const deleted = [];
  records.forEach((record, index) => {
    if (wanted.has(String(record?.id))) {
      deleted.push({ index, record: cloneUndoRecord(record) });
    }
  });
  if (!deleted.length) return null;
  const deletedAt = Number(now) || Date.now();
  return {
    collection,
    records: deleted,
    count: deleted.length,
    displayName: deleted.length === 1 ? undoDisplayName(deleted[0].record) : "",
    deletedAt,
    expiresAt: deletedAt + UNDO_DELETE_WINDOW_MS,
  };
}

// 删除并生成撤销条目：返回剩余记录、实际删除数与条目（无命中时条目为 null）。
export function deleteRecordsWithUndo(collection, records = [], ids = [], now = Date.now()) {
  const undoEntry = captureDeletedRecords(collection, records, ids, now);
  if (!undoEntry) return { records: [...records], deleted: 0, undoEntry: null };
  const wanted = new Set([...ids].map((id) => String(id)));
  return {
    records: records.filter((record) => !wanted.has(String(record?.id))),
    deleted: undoEntry.count,
    undoEntry,
  };
}

export function isUndoEntryExpired(entry, now = Date.now()) {
  if (!entry || !Array.isArray(entry.records) || !entry.records.length) return true;
  return Number(now) >= Number(entry.expiresAt || 0);
}

export function pruneUndoStack(stack = [], now = Date.now()) {
  return stack.filter((entry) => !isUndoEntryExpired(entry, now));
}

// 恢复被删记录到原下标（下标越界时钳制到末尾）；同 id 已存在或条目内
// 重复的跳过。纯函数不修改入参，恢复的记录为深拷贝。
export function restoreDeletedRecords(current = [], entry, now = Date.now()) {
  if (isUndoEntryExpired(entry, now)) {
    return { records: [...current], restored: 0, skipped: entry?.records?.length || 0, expired: true };
  }
  const existingIds = new Set(current.map((record) => String(record?.id ?? "")).filter(Boolean));
  const next = [...current];
  let restored = 0;
  let skipped = 0;
  const ordered = [...entry.records].sort((a, b) => a.index - b.index);
  for (const { index, record } of ordered) {
    const id = String(record?.id ?? "");
    if (id && existingIds.has(id)) { skipped++; continue; }
    const at = Math.max(0, Math.min(Number(index) || 0, next.length));
    next.splice(at, 0, cloneUndoRecord(record));
    if (id) existingIds.add(id);
    restored++;
  }
  return { records: next, restored, skipped, expired: false };
}

// 撤销提示文案：单条带名称、多条带数量，并显示剩余可撤销秒数。
export function undoDeleteMessage(entry, language = "zh-CN", now = Date.now()) {
  if (!entry) return "";
  const labels = UNDO_COLLECTION_LABELS[entry.collection] || UNDO_COLLECTION_LABELS.items;
  const seconds = Math.max(0, Math.ceil((Number(entry.expiresAt || 0) - Number(now)) / 1000));
  if (normalizeLanguage(language) === "en") {
    const what = entry.count === 1
      ? `${labels.en}${entry.displayName ? ` “${entry.displayName}”` : ""}`
      : `${entry.count} ${labels.enPlural}`;
    return `Deleted ${what}. Undo within ${seconds}s.`;
  }
  const what = entry.count === 1
    ? `${labels.zh}${entry.displayName ? `「${entry.displayName}」` : ""}`
    : ` ${entry.count} 个${labels.zh}`;
  return `已删除${what}，${seconds} 秒内可撤销。`;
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
    category: normalizeServiceCategory(preset.category), tags: normalizeTags(preset.tags),
    url: preset.url, notes: preset.notes, archived: false, archivedAt: "",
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

export function renewalCycleLabel(value, language = "zh-CN") {
  const id = normalizeRenewalCycle(value);
  return normalizeLanguage(language) === "en"
    ? RENEWAL_CYCLE_LABELS_EN[id]
    : RENEWAL_CYCLES.find((cycle) => cycle.id === id).label;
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
  if (isArchived(item)) return null;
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

export function statusFor(item, now = new Date(), language = "zh-CN") {
  const days = daysUntil(item.expiresAt, now);
  const en = normalizeLanguage(language) === "en";
  if (days === null) return { key: "none", label: en ? "No expiry date" : "无到期日", days };
  if (days < 0) return { key: "expired", label: en ? "Expired" : "已过期", days };
  if (days <= 3) return { key: "urgent", label: en ? `Expires within ${days} day${days === 1 ? "" : "s"}` : `${days} 天内到期`, days };
  if (days <= 14) return { key: "soon", label: en ? `Expires in ${days} days` : `${days} 天后到期`, days };
  return { key: "ok", label: en ? `Expires in ${days} days` : `${days} 天后到期`, days };
}

export function remainingPercent(item) {
  const total = Number(item.totalCredits) || 0;
  const remaining = Number(item.remainingCredits) || 0;
  if (total <= 0) return 0;
  return Math.max(0, Math.min(100, (remaining / total) * 100));
}

export function summarize(items, now = new Date()) {
  const current = items.filter((item) => !isArchived(item));
  const active = current.filter((item) => statusFor(item, now).key !== "expired");
  return {
    services: current.length,
    archived: items.length - current.length,
    expiringSoon: current.filter((item) => ["urgent", "soon"].includes(statusFor(item, now).key)).length,
    expired: current.length - active.length,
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

// ===== 第 8 次定时迭代：排序选项 =====
// 默认仍是「紧急程度」（sortItems 的原有顺序）；其余选项只改变展示顺序，
// 不修改数据本身。月费按金额数值排序、不做汇率换算；无到期日的服务在
// 两种到期日排序中都排在最后。排序偏好只存本地，并随全量备份一起导出。
export const SORT_PREFERENCE_KEY = "quota-watch:sort:v1";
export const SORT_OPTIONS = Object.freeze([
  Object.freeze({ id: "urgency", label: "紧急程度（默认）" }),
  Object.freeze({ id: "expiresAsc", label: "到期日从近到远" }),
  Object.freeze({ id: "expiresDesc", label: "到期日从远到近" }),
  Object.freeze({ id: "remainingPercentAsc", label: "剩余额度比例从低到高" }),
  Object.freeze({ id: "remainingPercentDesc", label: "剩余额度比例从高到低" }),
  Object.freeze({ id: "remainingAsc", label: "剩余量从少到多" }),
  Object.freeze({ id: "remainingDesc", label: "剩余量从多到少" }),
  Object.freeze({ id: "monthlyCostDesc", label: "月费从高到低" }),
  Object.freeze({ id: "monthlyCostAsc", label: "月费从低到高" }),
  Object.freeze({ id: "nameAsc", label: "名称 A → Z" }),
  Object.freeze({ id: "nameDesc", label: "名称 Z → A" }),
]);

export function normalizeSortOption(value) {
  return SORT_OPTIONS.some((option) => option.id === value) ? value : "urgency";
}

export function sortOptionLabel(value, language = "zh-CN") {
  const id = normalizeSortOption(value);
  return normalizeLanguage(language) === "en"
    ? SORT_OPTION_LABELS_EN[id]
    : SORT_OPTIONS.find((option) => option.id === id).label;
}

export function sortItemsBy(items, option = "urgency", now = new Date()) {
  const normalized = normalizeSortOption(option);
  if (normalized === "urgency") return sortItems(items, now);
  const byName = (a, b) => String(a.name || "").localeCompare(String(b.name || ""), "zh-CN")
    || String(a.id || "").localeCompare(String(b.id || ""));
  const numeric = (value) => Number(value) || 0;
  const comparators = {
    // 无到期日（days 为 null）两种方向都排最后；已过期的天数为负，
    // 从近到远时自然排在最前。
    expiresAsc: (a, b) => {
      const da = daysUntil(a.expiresAt, now), db = daysUntil(b.expiresAt, now);
      if (da === null || db === null) return (da === null) - (db === null) || byName(a, b);
      return da - db || byName(a, b);
    },
    expiresDesc: (a, b) => {
      const da = daysUntil(a.expiresAt, now), db = daysUntil(b.expiresAt, now);
      if (da === null || db === null) return (da === null) - (db === null) || byName(a, b);
      return db - da || byName(a, b);
    },
    remainingPercentAsc: (a, b) => remainingPercent(a) - remainingPercent(b) || byName(a, b),
    remainingPercentDesc: (a, b) => remainingPercent(b) - remainingPercent(a) || byName(a, b),
    remainingAsc: (a, b) => numeric(a.remainingCredits) - numeric(b.remainingCredits) || byName(a, b),
    remainingDesc: (a, b) => numeric(b.remainingCredits) - numeric(a.remainingCredits) || byName(a, b),
    monthlyCostDesc: (a, b) => numeric(b.monthlyCost) - numeric(a.monthlyCost) || byName(a, b),
    monthlyCostAsc: (a, b) => numeric(a.monthlyCost) - numeric(b.monthlyCost) || byName(a, b),
    nameAsc: byName,
    nameDesc: (a, b) => byName(b, a),
  };
  return [...items].sort(comparators[normalized]);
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
  if (item.archivedAt && !/^\d{4}-\d{2}-\d{2}$/.test(item.archivedAt)) errors.push("归档日期不正确");
  if (String(item.url || "").trim() && !safeHttpUrl(item.url)) errors.push("官网链接只支持 http/https 地址（且不能内嵌账号密码）");
  if (String(item.category || "").trim().length > 40) errors.push("分类不能超过 40 个字符");
  if (normalizeTags(item.tags).length > MAX_SERVICE_TAGS) errors.push(`标签最多 ${MAX_SERVICE_TAGS} 个`);
  if (normalizeTags(item.tags).some((tag) => tag.length > 30)) errors.push("单个标签不能超过 30 个字符");
  return errors;
}

export function parseImport(text) {
  const data = JSON.parse(text);
  const items = Array.isArray(data) ? data : data.items;
  if (!Array.isArray(items)) throw new Error("导入文件格式不正确");
  return items.map((item) => ({
    id: normalizeRecordId(item.id),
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
    category: normalizeServiceCategory(item.category),
    tags: normalizeTags(item.tags),
    url: safeHttpUrl(item.url),
    notes: String(item.notes || ""),
    archived: normalizeArchived(item.archived),
    archivedAt: normalizeArchived(item.archived) ? normalizeArchivedAt(item.archivedAt) : "",
  }));
}

export function expiringItems(items, withinDays = 14, now = new Date()) {
  return sortItems(items.filter((item) => !isArchived(item)), now).filter((item) => {
    const days = daysUntil(item.expiresAt, now);
    return days !== null && days >= 0 && days <= withinDays;
  });
}

const CSV_FIELDS = ["name", "plan", "category", "tags", "totalCredits", "remainingCredits", "unit", "monthlyCost", "currency", "expiresAt", "renewalCycle", "lastRenewedAt", "url", "notes", "archived", "archivedAt"];

function csvCell(value) {
  let text = String(value ?? "");
  // 防电子表格公式注入：以 = + - @ 或制表/回车开头的单元格在 Excel /
  // Sheets 里会被当公式执行，前置单引号让它按文本显示；导入时再剥掉。
  if (/^[=+\-@\t\r]/.test(text) || /^\s+[=+\-@]/.test(text)) text = `'${text}`;
  return /[",\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
}

// 与 csvCell 对应：剥掉导出时为防公式注入前置的单引号，还原原文。
function unescapeCsvFormula(text) {
  const value = String(text ?? "");
  return /^'[=+\-@\t\r]/.test(value) || /^'\s+[=+\-@]/.test(value) ? value.slice(1) : value;
}

export function toCsv(items) {
  // tags 在 CSV 里用 "; " 连接，避免与列分隔符逗号冲突；导入时按 ;/，/、等拆分。
  return [CSV_FIELDS.join(","), ...items.map((item) => CSV_FIELDS.map((field) => csvCell(
    field === "archived" ? (isArchived(item) ? "true" : "false")
      : field === "tags" ? serviceTags(item).join("; ")
        : field === "category" ? serviceCategory(item) : item[field])).join(","))].join("\n");
}

// 解析 CSV 为表头 + 原始行对象，供 parseCsv 与导入预览校验共用。
// 表头会去掉首尾空白；重复表头时后面的列覆盖前面的列（与原行为一致）。
function parseCsvTable(text) {
  const source = String(text ?? "").replace(/^\uFEFF/, "");
  const rows = [];
  let row = [], cell = "", quoted = false;
  for (let i = 0; i < source.length; i++) {
    const char = source[i];
    if (quoted) {
      if (char === '"' && source[i + 1] === '"') { cell += '"'; i++; }
      else if (char === '"') quoted = false;
      else cell += char;
    } else if (char === '"') quoted = true;
    else if (char === ",") { row.push(cell); cell = ""; }
    else if (char === "\n") { row.push(cell); rows.push(row); row = []; cell = ""; }
    else if (char !== "\r") cell += char;
  }
  if (cell || row.length) { row.push(cell); rows.push(row); }
  const [rawHeaders, ...data] = rows.filter((entry) => entry.some((value) => value.trim()));
  const headers = (rawHeaders || []).map((header) => header.trim());
  return {
    headers,
    records: data.map((values) => Object.fromEntries(headers.map((header, index) => [header, values[index] ?? ""]))),
    cellCounts: data.map((values) => values.length),
  };
}

export function parseCsv(text) {
  const { headers, records } = parseCsvTable(text);
  if (!headers.includes("name")) throw new Error("CSV 缺少 name 列");
  return records.map((raw) => {
    return {
      id: crypto.randomUUID(), name: unescapeCsvFormula(raw.name) || "未命名服务", plan: unescapeCsvFormula(raw.plan || ""),
      totalCredits: Number(raw.totalCredits) || 0, remainingCredits: Number(raw.remainingCredits) || 0,
      unit: raw.unit || "credits", monthlyCost: Number(raw.monthlyCost) || 0,
      currency: raw.currency || "CNY", expiresAt: raw.expiresAt || "", renewalCycle: normalizeRenewalCycle(raw.renewalCycle), lastRenewedAt: raw.lastRenewedAt || "",
      category: normalizeServiceCategory(raw.category), tags: normalizeTags(raw.tags),
      url: safeHttpUrl(unescapeCsvFormula(raw.url || "")), notes: unescapeCsvFormula(raw.notes || ""),
      archived: normalizeArchived(raw.archived),
      archivedAt: normalizeArchived(raw.archived) ? normalizeArchivedAt(raw.archivedAt) : "",
    };
  });
}

export const SKILLS_KEY = "quota-watch:skills:v1";
export const TEMPLATES_KEY = "quota-watch:templates:v1";
export const USAGE_KEY = "quota-watch:usage:v1";

export function normalizeTags(value) {
  const raw = Array.isArray(value) ? value.flatMap((entry) => String(entry ?? "").split(/[,，;；|、]/))
    : String(value || "").split(/[,，;；|、]/);
  const seen = new Set();
  const tags = [];
  for (const entry of raw) {
    const tag = entry.trim().replace(/\s+/g, " ");
    const key = tag.toLowerCase();
    if (!tag || seen.has(key)) continue;
    seen.add(key);
    tags.push(tag);
  }
  return tags;
}

export function normalizeCheckIntervalDays(value) {
  const days = Math.round(Number(value));
  return Number.isFinite(days) && days >= 1 ? Math.min(365, days) : 30;
}

export function normalizeSkill(skill = {}) {
  const lastCheckedAt = String(skill.lastCheckedAt || "").trim();
  return {
    id: normalizeRecordId(skill.id),
    name: String(skill.name || "未命名 Skill").trim(),
    source: String(skill.source || "").trim(),
    purpose: String(skill.purpose || "").trim(),
    tags: normalizeTags(skill.tags),
    installCommand: String(skill.installCommand || "").trim(),
    version: String(skill.version || "").trim(),
    latestVersion: String(skill.latestVersion || "").trim(),
    lastCheckedAt: /^\d{4}-\d{2}-\d{2}$/.test(lastCheckedAt) ? lastCheckedAt : "",
    checkIntervalDays: normalizeCheckIntervalDays(skill.checkIntervalDays),
  };
}

export function searchSkills(skills, query = "") {
  const q = query.trim().toLowerCase();
  if (!q) return [...skills];
  return skills.filter((skill) => [skill.name, skill.source, skill.purpose, skill.installCommand, skill.version, skill.latestVersion, ...(skill.tags || [])]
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
    id: normalizeRecordId(template.id),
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
    id: normalizeRecordId(record.id),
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
    id: normalizeRecordId(entry.id),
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
    id: normalizeRecordId(entry.id),
    name: String(entry.name || "未命名服务").trim(),
    url: safeHttpUrl(entry.url),
    notes: String(entry.notes || "").trim(),
  };
}
export function searchStatusPages(entries, query = "") {
  const q = query.trim().toLowerCase();
  return q ? entries.filter((entry) => `${entry.name} ${entry.url} ${entry.notes}`.toLowerCase().includes(q)) : [...entries];
}

// 7. 预算告警阈值
export function budgetStatus({ monthlyCost = 0, budget = 0, alertPercent = 80, periodLabel = "月度" } = {}) {
  const cost = nonNegative(monthlyCost), limit = nonNegative(budget);
  const threshold = Math.min(100, Math.max(0, Number(alertPercent) || 0));
  if (limit <= 0) return { key: "none", percent: 0, label: `未设置${periodLabel}预算` };
  const percent = (cost / limit) * 100;
  if (cost > limit) return { key: "over", percent, label: `已超预算 ${(cost - limit).toFixed(2)}（${percent.toFixed(0)}%）` };
  if (percent >= threshold) return { key: "near", percent, label: `接近预算，已用 ${percent.toFixed(0)}%` };
  return { key: "ok", percent, label: `预算正常，已用 ${percent.toFixed(0)}%` };
}

// 8. 全量备份与恢复
export function buildBackup(data = {}) {
  return {
    app: "quota-watch", version: 2, appVersion: APP_VERSION, exportedAt: new Date().toISOString(),
    items: data.items || [], skills: data.skills || [], templates: data.templates || [],
    usage: data.usage || [], modelPrices: data.modelPrices || [],
    statusPages: data.statusPages || [], budget: data.budget || null,
    sortOption: normalizeSortOption(data.sortOption),
    language: normalizeLanguage(data.language),
    theme: normalizeTheme(data.theme),
    // 只导出提醒设置（开关与周期）；上次备份时间、延后与数据指纹是
    // 本机状态，不写进备份文件，避免把本机状态带到其他设备。
    backupReminder: normalizeBackupReminderSettings(data.backupReminder),
  };
}
export function parseBackup(text) {
  const data = JSON.parse(text);
  if (!data || typeof data !== "object" || Array.isArray(data)) throw new Error("备份文件格式不正确");
  for (const key of ["items", "skills", "templates", "usage", "modelPrices", "statusPages"]) {
    if (data[key] !== undefined && !Array.isArray(data[key])) throw new Error(`备份字段 ${key} 不是数组`);
  }
  return {
    // 备份来自哪个应用版本（仅供排查/预览展示）；旧备份无此字段为空串，
    // 非版本号形态的值直接丢弃，不原样带进页面。
    appVersion: /^\d+\.\d+\.\d+$/.test(String(data.appVersion || "")) ? String(data.appVersion) : "",
    items: parseImport(JSON.stringify({ items: data.items || [] })),
    skills: (data.skills || []).map(normalizeSkill),
    templates: (data.templates || []).map(normalizeTemplate),
    usage: (data.usage || []).map(normalizeUsage),
    modelPrices: (data.modelPrices || []).map(normalizeModelPrice),
    statusPages: (data.statusPages || []).map(normalizeStatusPage),
    budget: data.budget && typeof data.budget === "object"
      ? normalizeBudgetSettings(data.budget)
      : null,
    // 旧备份没有排序偏好字段时回退到默认的紧急程度排序。
    sortOption: normalizeSortOption(data.sortOption),
    // 旧备份没有语言字段时回退到默认中文界面。
    language: normalizeLanguage(data.language),
    // 旧备份没有主题字段时回退到跟随系统（与此前行为一致）。
    theme: normalizeTheme(data.theme),
    // 旧备份没有备份提醒设置时返回 null，恢复时保留当前设置不覆盖。
    backupReminder: data.backupReminder && typeof data.backupReminder === "object" && !Array.isArray(data.backupReminder)
      ? normalizeBackupReminderSettings(data.backupReminder)
      : null,
  };
}

// 9. 命令面板动作过滤（UI 在 app.js）
export function filterCommands(commands, query = "") {
  const q = query.trim().toLowerCase();
  return q ? commands.filter((command) => `${command.title} ${command.keywords || ""}`.toLowerCase().includes(q)) : [...commands];
}

// 10. Markdown 报告导出
export function buildMarkdownReport({ items = [], skills = [], templates = [], usage = [], now = new Date(), backupReminder = null, backupData = null } = {}) {
  const summary = summarize(items, now);
  const currentItems = items.filter((item) => !isArchived(item));
  const archivedItems = items.filter((item) => isArchived(item));
  const usageSummary = summarizeUsage(usage);
  const lines = [
    "# QuotaWatch 报告", "",
    `生成时间：${now.toISOString().slice(0, 10)} · QuotaWatch v${APP_VERSION}`, "",
    "## 概览", "",
    `- 服务：${summary.services} 个（14 天内到期 ${summary.expiringSoon}，已过期 ${summary.expired}${summary.archived ? `，已归档 ${summary.archived}` : ""}）`,
    `- 人民币月费合计：¥${summary.monthlyCost.toFixed(2)}`,
    ...summarizeAnnualCosts({ items, usage, now }).byCurrency
      .filter((entry) => entry.estimatedAnnualCost > 0)
      .map((entry) => `- ${now.getFullYear()} 年预计总成本（${entry.currency}）：${entry.estimatedAnnualCost.toFixed(2)}（订阅年化 ${entry.annualSubscription.toFixed(2)} + 用量记录 ${entry.usageCost.toFixed(2)}，月均 ${entry.monthlyAverage.toFixed(2)}）`),
    `- Skills 收藏：${skills.length} 个（有更新 ${summarizeSkillUpdateChecks(skills, now).updateAvailable}，待检查 ${summarizeSkillUpdateChecks(skills, now).due}）`,
    `- Prompt / Skill 模板：${templates.length} 个`,
    ...(backupReminder ? [(() => {
      const status = backupReminderStatus(backupReminder, {
        now, data: backupData || { items, skills, templates, usage },
      });
      return `- 全量备份：${status.lastBackupAt ? `上次 ${backupDateLabel(status.lastBackupAt)}（${status.daysSinceBackup} 天前）` : "从未导出"}，${backupReminderLabel(status)}${status.changedSinceBackup ? "，自上次备份后数据已变化" : ""}`;
    })()] : []),
    "",
    "## 服务", "",
    ...(collectServiceCategories(currentItems).length && currentItems.some((item) => serviceCategory(item) || serviceTags(item).length)
      ? [`- 分类：${collectServiceCategories(currentItems).map((entry) => `${entry.category === UNCATEGORIZED_CATEGORY ? "未分类" : entry.category} ${entry.count}`).join("、")}`] : []),
    ...(currentItems.length ? currentItems.map((item) => `- ${item.name}${item.plan ? `（${item.plan}）` : ""}${serviceCategory(item) ? `【${serviceCategory(item)}】` : ""}${serviceTags(item).length ? ` #${serviceTags(item).join(" #")}` : ""}：剩余 ${item.remainingCredits}/${item.totalCredits} ${item.unit}，到期 ${item.expiresAt || "—"}`) : ["- 暂无服务"]),
    ...(archivedItems.length ? ["", "## 已归档服务", "", ...archivedItems.map((item) => `- ${item.name}${item.plan ? `（${item.plan}）` : ""}${serviceCategory(item) ? `【${serviceCategory(item)}】` : ""}${serviceTags(item).length ? ` #${serviceTags(item).join(" #")}` : ""}：归档于 ${item.archivedAt || "—"}，到期 ${item.expiresAt || "—"}`)] : []),
    "", "## Skills", "",
    ...(skills.length ? skills.map((skill) => `- ${skill.name}${skill.purpose ? `：${skill.purpose}` : ""}`) : ["- 暂无收藏"]),
    "", "## 模型用量", "",
    ...(usageSummary.length ? usageSummary.map((entry) => `- ${entry.model}：${entry.requests} 次请求，${entry.totalTokens} Token，成本 ${entry.cost.toFixed(4)} ${entry.currency}`) : ["- 暂无用量记录"]),
    "",
  ];
  return lines.join("\n");
}

// ===== 第 3 次定时迭代：OpenRouter 余额与模型信息查询 =====
// 安全约定：功能默认关闭；API Key 只由调用方在内存中传入、仅用于
// Authorization 请求头，绝不写入 localStorage、导出、备份或日志。
export const OPENROUTER_API_BASE = "https://openrouter.ai/api/v1";

const nullableNumber = (value) => {
  if (value === null || value === undefined || value === "") return null;
  const number = Number(value);
  return Number.isFinite(number) ? number : null;
};

// GET /key（旧路径 /auth/key）：单个 Key 的用量与可选消费上限。
export function parseOpenRouterKeyInfo(payload = {}) {
  const data = payload?.data || {};
  return {
    label: String(data.label || data.name || ""),
    usage: nullableNumber(data.usage) ?? 0,
    usageDaily: nullableNumber(data.usage_daily),
    usageWeekly: nullableNumber(data.usage_weekly),
    usageMonthly: nullableNumber(data.usage_monthly),
    limit: nullableNumber(data.limit),
    limitRemaining: nullableNumber(data.limit_remaining),
    limitReset: data.limit_reset ? String(data.limit_reset) : null,
    isFreeTier: Boolean(data.is_free_tier),
  };
}

// GET /credits：账户累计充值与累计用量，余额 = total_credits - total_usage（USD）。
// 注意：官方文档称该接口需要 Management Key；普通 Key 可能返回 403，调用方应降级展示 Key 用量。
export function parseOpenRouterCredits(payload = {}) {
  const data = payload?.data || {};
  const totalCredits = nullableNumber(data.total_credits);
  const totalUsage = nullableNumber(data.total_usage);
  if (totalCredits === null || totalUsage === null) return null;
  return { totalCredits, totalUsage, balance: totalCredits - totalUsage };
}

// GET /models：pricing.prompt / completion 是每 Token 的美元价格字符串，换算为每百万 Token。
export function parseOpenRouterModels(payload = {}) {
  const list = Array.isArray(payload?.data) ? payload.data : [];
  return list.filter((model) => model?.id).map((model) => ({
    id: String(model.id),
    name: String(model.name || model.id),
    contextLength: nullableNumber(model.context_length),
    inputPricePerMillion: (nullableNumber(model.pricing?.prompt) ?? 0) * 1_000_000,
    outputPricePerMillion: (nullableNumber(model.pricing?.completion) ?? 0) * 1_000_000,
  }));
}

export function searchOpenRouterModels(models, query = "", limit = 30) {
  const q = query.trim().toLowerCase();
  const matched = q
    ? models.filter((model) => `${model.id} ${model.name}`.toLowerCase().includes(q))
    : [...models];
  return matched.slice(0, Math.max(0, limit));
}

// 把查询到的余额同步进服务列表：已有 OpenRouter 记录则更新额度，否则新建一条。
// 纯函数：不修改入参；余额为 null（未查到）时原样返回。
export function applyOpenRouterBalance(items, credits) {
  if (!credits) return [...items];
  const index = items.findIndex((item) => !isArchived(item) && item.name.trim().toLowerCase() === "openrouter");
  const patch = {
    totalCredits: Math.max(0, credits.totalCredits),
    remainingCredits: Math.max(0, credits.balance),
    unit: "USD", currency: "USD",
  };
  if (index >= 0) {
    return items.map((item, i) => (i === index ? { ...item, ...patch } : item));
  }
  return [...items, {
    id: crypto.randomUUID(), name: "OpenRouter", plan: "API Credits",
    monthlyCost: 0, expiresAt: "", renewalCycle: "none", lastRenewedAt: "",
    category: "API 服务", tags: ["API", "余额"],
    url: "https://openrouter.ai", notes: "余额由 OpenRouter 查询同步", archived: false, archivedAt: "", ...patch,
  }];
}

async function openRouterGet(path, { apiKey = "", fetchFn = globalThis.fetch } = {}) {
  const headers = { Accept: "application/json" };
  if (apiKey) headers.Authorization = `Bearer ${apiKey}`;
  const response = await fetchFn(`${OPENROUTER_API_BASE}${path}`, { method: "GET", headers });
  if (!response.ok) {
    const error = new Error(`OpenRouter 请求失败（HTTP ${response.status}）`);
    error.status = response.status;
    throw error;
  }
  return response.json();
}

// 查询 Key 用量与账户余额。enabled 为 false（默认）时直接拒绝且不发任何请求；
// /credits 失败（如普通 Key 无权限）不拖垮整体结果，credits 返回 null 并附带原因状态码。
export async function fetchOpenRouterAccount({ enabled = false, apiKey = "", fetchFn } = {}) {
  if (!enabled) throw new Error("OpenRouter 查询未启用：请先勾选启用开关");
  const key = String(apiKey || "").trim();
  if (!key) throw new Error("请填写 OpenRouter API Key（仅本次查询使用，不会保存）");
  const keyInfo = parseOpenRouterKeyInfo(await openRouterGet("/key", { apiKey: key, fetchFn }));
  let credits = null, creditsErrorStatus = null;
  try {
    credits = parseOpenRouterCredits(await openRouterGet("/credits", { apiKey: key, fetchFn }));
  } catch (error) {
    creditsErrorStatus = error.status || null;
  }
  return { keyInfo, credits, creditsErrorStatus };
}

// 查询模型列表（公开接口，不需要 Key；同样受启用开关约束，避免意外联网）。
export async function fetchOpenRouterModels({ enabled = false, fetchFn } = {}) {
  if (!enabled) throw new Error("OpenRouter 查询未启用：请先勾选启用开关");
  return parseOpenRouterModels(await openRouterGet("/models", { fetchFn }));
}

// ===== 第 4 次定时迭代：OpenAI-compatible API 连通性测试 =====
// 安全约定：功能默认关闭；API Key 默认不保存，只由调用方在内存中传入、
// 仅用于本次请求的 Authorization 请求头，绝不写入 localStorage、导出、
// 备份、代码生成结果或日志。错误信息会脱敏，避免服务端回显 Key。
export const OPENAI_COMPAT_PRESETS = Object.freeze([
  Object.freeze({ id: "openai", name: "OpenAI", baseUrl: "https://api.openai.com/v1", model: "gpt-4o-mini", needsKey: true }),
  Object.freeze({ id: "deepseek", name: "DeepSeek", baseUrl: "https://api.deepseek.com/v1", model: "deepseek-chat", needsKey: true }),
  Object.freeze({ id: "openrouter", name: "OpenRouter", baseUrl: "https://openrouter.ai/api/v1", model: "openai/gpt-4o-mini", needsKey: true }),
  Object.freeze({ id: "moonshot", name: "Moonshot（Kimi）", baseUrl: "https://api.moonshot.cn/v1", model: "moonshot-v1-8k", needsKey: true }),
  Object.freeze({ id: "dashscope", name: "通义千问（兼容模式）", baseUrl: "https://dashscope.aliyuncs.com/compatible-mode/v1", model: "qwen-plus", needsKey: true }),
  Object.freeze({ id: "siliconflow", name: "SiliconFlow", baseUrl: "https://api.siliconflow.cn/v1", model: "Qwen/Qwen2.5-7B-Instruct", needsKey: true }),
  Object.freeze({ id: "groq", name: "Groq", baseUrl: "https://api.groq.com/openai/v1", model: "llama-3.3-70b-versatile", needsKey: true }),
  Object.freeze({ id: "ollama", name: "Ollama（本地）", baseUrl: "http://localhost:11434/v1", model: "llama3.1", needsKey: false }),
  Object.freeze({ id: "lmstudio", name: "LM Studio（本地）", baseUrl: "http://localhost:1234/v1", model: "", needsKey: false }),
]);

export function getOpenAiCompatPreset(id) {
  return OPENAI_COMPAT_PRESETS.find((preset) => preset.id === id) || null;
}

// 规范化 Base URL：补全缺失的协议头、去掉末尾斜杠，以及用户误贴的
// /models、/chat/completions 后缀。只允许 http/https，且拒绝内嵌账号密码的 URL
// （避免凭据被带进地址栏式字符串里流转）。
export function normalizeBaseUrl(input = "") {
  let raw = String(input || "").trim();
  if (!raw) throw new Error("请填写 Base URL，例如 https://api.openai.com/v1");
  if (!/^[a-z][a-z0-9+.-]*:\/\//i.test(raw)) raw = `https://${raw}`;
  let url;
  try { url = new URL(raw); } catch { throw new Error("Base URL 格式不正确，请检查后重试"); }
  if (!["http:", "https:"].includes(url.protocol)) throw new Error("Base URL 只支持 http 或 https");
  if (url.username || url.password) throw new Error("Base URL 不能包含账号或密码，请把 API Key 填到 Key 输入框");
  url.search = "";
  url.hash = "";
  let path = url.pathname.replace(/\/+$/, "");
  path = path.replace(/\/(chat\/completions|completions|models)$/i, "");
  url.pathname = path || "/";
  return url.toString().replace(/\/+$/, "");
}

export function isLocalBaseUrl(baseUrl = "") {
  try {
    const { hostname } = new URL(normalizeBaseUrl(baseUrl));
    return hostname === "localhost" || hostname === "127.0.0.1" || hostname === "::1" || hostname.endsWith(".local");
  } catch { return false; }
}

// 解析 GET /models：兼容 { data: [{ id }] } 与直接数组两种形态，去重保序。
export function parseModelIds(payload = {}) {
  const list = Array.isArray(payload) ? payload : (Array.isArray(payload?.data) ? payload.data : []);
  const seen = new Set();
  const ids = [];
  for (const entry of list) {
    const id = String(entry?.id || entry?.name || "").trim();
    if (id && !seen.has(id)) { seen.add(id); ids.push(id); }
  }
  return ids;
}

// 解析 POST /chat/completions：兼容字符串 content 与分段数组 content。
export function parseChatCompletion(payload = {}) {
  const choice = Array.isArray(payload?.choices) ? payload.choices[0] : null;
  const rawContent = choice?.message?.content ?? choice?.text ?? "";
  const reply = Array.isArray(rawContent)
    ? rawContent.map((part) => String(part?.text || "")).join("")
    : String(rawContent || "");
  const usage = payload?.usage || {};
  return {
    model: String(payload?.model || ""),
    reply: reply.trim(),
    finishReason: choice?.finish_reason ? String(choice.finish_reason) : "",
    promptTokens: nullableNumber(usage.prompt_tokens),
    completionTokens: nullableNumber(usage.completion_tokens),
    totalTokens: nullableNumber(usage.total_tokens),
  };
}

export function apiErrorHint(status) {
  if (status === 400) return "请求参数不被接受：检查模型名是否正确、该服务是否支持此接口";
  if (status === 401) return "鉴权失败：API Key 可能填错、已失效，或该服务要求 Key 而未填写";
  if (status === 403) return "无权限：Key 可能没有该模型/接口权限，或账户被限制";
  if (status === 404) return "接口或模型不存在：检查 Base URL 是否带对版本路径（如 /v1）、模型名是否正确";
  if (status === 408) return "请求超时：稍后重试，或检查网络与代理";
  if (status === 429) return "触发限流或额度不足：检查余额/配额，稍后再试";
  if (status >= 500) return "服务商侧错误：稍后重试，或查看该服务状态页";
  return "请检查 Base URL、模型名与 API Key 后重试";
}

// 脱敏服务端错误文本：去掉可能回显的 Key，并截断长度。
export function sanitizeApiErrorText(text = "", apiKey = "") {
  let cleaned = String(text || "");
  const key = String(apiKey || "").trim();
  if (key) cleaned = cleaned.split(key).join("***");
  cleaned = cleaned.replace(/Bearer\s+[A-Za-z0-9._\-]+/gi, "Bearer ***");
  cleaned = cleaned.replace(/\s+/g, " ").trim();
  return cleaned.length > 300 ? `${cleaned.slice(0, 300)}…` : cleaned;
}

function extractErrorMessage(payload, apiKey) {
  const message = payload?.error?.message || payload?.error || payload?.message || "";
  return sanitizeApiErrorText(typeof message === "string" ? message : JSON.stringify(message), apiKey);
}

// 连通性测试。mode="models" 只拉模型列表（不产生推理费用）；
// mode="chat" 发一条极短消息验证模型可用（会消耗少量额度）。
// 未启用 / 参数不合法时抛错且不发请求；HTTP 与网络失败返回 { ok:false, ... }，
// 便于界面直接展示状态码、耗时与排查提示。返回值永不包含 API Key。
export async function testOpenAiCompatible({
  enabled = false, baseUrl = "", apiKey = "", model = "", mode = "models",
  prompt = "ping，请只回复 pong", fetchFn = globalThis.fetch, timeoutMs = 20000, nowFn = () => Date.now(),
} = {}) {
  if (!enabled) throw new Error("连通性测试未启用：请先勾选启用开关");
  const base = normalizeBaseUrl(baseUrl);
  const key = String(apiKey || "").trim();
  const modelName = String(model || "").trim();
  if (mode !== "models" && mode !== "chat") throw new Error("测试方式只能是模型列表或对话测试");
  if (mode === "chat" && !modelName) throw new Error("对话测试需要填写模型名");
  if (typeof fetchFn !== "function") throw new Error("当前环境不支持 fetch，无法联网测试");

  const headers = { Accept: "application/json" };
  if (key) headers.Authorization = `Bearer ${key}`;
  let request;
  if (mode === "chat") {
    headers["Content-Type"] = "application/json";
    request = {
      url: `${base}/chat/completions`,
      options: {
        method: "POST", headers,
        body: JSON.stringify({
          model: modelName,
          messages: [{ role: "user", content: String(prompt || "ping").slice(0, 500) }],
          max_tokens: 16, temperature: 0, stream: false,
        }),
      },
    };
  } else {
    request = { url: `${base}/models`, options: { method: "GET", headers } };
  }

  const controller = typeof AbortController !== "undefined" ? new AbortController() : null;
  const timer = controller && timeoutMs > 0 ? setTimeout(() => controller.abort(), timeoutMs) : null;
  const startedAt = nowFn();
  try {
    const response = await fetchFn(request.url, controller ? { ...request.options, signal: controller.signal } : request.options);
    const latencyMs = Math.max(0, Math.round(nowFn() - startedAt));
    let payload = null;
    try { payload = await response.json(); } catch { payload = null; }
    if (!response.ok) {
      return {
        ok: false, mode, baseUrl: base, status: response.status, latencyMs,
        error: extractErrorMessage(payload, key) || `HTTP ${response.status}`,
        hint: apiErrorHint(response.status),
      };
    }
    if (mode === "models") {
      const models = parseModelIds(payload || {});
      return {
        ok: true, mode, baseUrl: base, status: response.status, latencyMs,
        models, modelCount: models.length,
        modelAvailable: modelName ? models.includes(modelName) : null,
      };
    }
    const completion = parseChatCompletion(payload || {});
    return { ok: true, mode, baseUrl: base, status: response.status, latencyMs, requestedModel: modelName, ...completion };
  } catch (error) {
    const latencyMs = Math.max(0, Math.round(nowFn() - startedAt));
    const timedOut = error?.name === "AbortError";
    return {
      ok: false, mode, baseUrl: base, status: null, latencyMs,
      error: timedOut ? `请求超时（超过 ${Math.round(timeoutMs / 1000)} 秒）` : sanitizeApiErrorText(error?.message || "网络请求失败", key),
      hint: timedOut
        ? "检查网络、代理或本地服务是否已启动"
        : "浏览器直连可能被 CORS 拦截，或地址不可达；本地服务请确认已启动并允许跨域",
    };
  } finally {
    if (timer) clearTimeout(timer);
  }
}

// ===== 第 5 次定时迭代：MCP 配置生成器 =====
// 安全约定：纯本地生成，不联网、不保存表单内容；环境变量与请求头里
// 疑似密钥的值默认替换为占位符，真实密钥不会进入生成结果、导出或备份。
export const MCP_PRESETS = Object.freeze([
  Object.freeze({ id: "filesystem", name: "Filesystem（本地文件）", serverName: "filesystem", transport: "stdio", command: "npx", args: ["-y", "@modelcontextprotocol/server-filesystem", "/path/to/allowed/dir"], env: "", hint: "把最后一行参数改成允许访问的目录，可多行写多个目录" }),
  Object.freeze({ id: "memory", name: "Memory（记忆图谱）", serverName: "memory", transport: "stdio", command: "npx", args: ["-y", "@modelcontextprotocol/server-memory"], env: "", hint: "本地知识图谱记忆，无需密钥" }),
  Object.freeze({ id: "sequential-thinking", name: "Sequential Thinking（分步思考）", serverName: "sequential-thinking", transport: "stdio", command: "npx", args: ["-y", "@modelcontextprotocol/server-sequential-thinking"], env: "", hint: "结构化分步推理，无需密钥" }),
  Object.freeze({ id: "fetch", name: "Fetch（抓取网页）", serverName: "fetch", transport: "stdio", command: "uvx", args: ["mcp-server-fetch"], env: "", hint: "需要本机装有 uv / uvx" }),
  Object.freeze({ id: "time", name: "Time（时间与时区）", serverName: "time", transport: "stdio", command: "uvx", args: ["mcp-server-time"], env: "", hint: "需要本机装有 uv / uvx" }),
  Object.freeze({ id: "git", name: "Git（本地仓库）", serverName: "git", transport: "stdio", command: "uvx", args: ["mcp-server-git", "--repository", "/path/to/repo"], env: "", hint: "把仓库路径改成你的本地 Git 仓库目录" }),
  Object.freeze({ id: "playwright", name: "Playwright（浏览器自动化）", serverName: "playwright", transport: "stdio", command: "npx", args: ["-y", "@playwright/mcp@latest"], env: "", hint: "微软官方 Playwright MCP，首次运行会下载浏览器组件" }),
  Object.freeze({ id: "context7", name: "Context7（库文档查询）", serverName: "context7", transport: "stdio", command: "npx", args: ["-y", "@upstash/context7-mcp"], env: "CONTEXT7_API_KEY=", hint: "API Key 可选；生成结果默认只写占位符，粘贴到客户端后再填真实 Key" }),
  Object.freeze({ id: "remote-http", name: "远程 HTTP 服务（示例）", serverName: "remote-mcp", transport: "http", command: "", args: [], env: "", url: "https://example.com/mcp", headers: "Authorization: Bearer ", hint: "把 URL 与鉴权头改成服务商提供的远程 MCP 地址" }),
]);

export function getMcpPreset(id) {
  return MCP_PRESETS.find((preset) => preset.id === id) || null;
}

// 参数每行一个（路径含空格也不会被拆错）；去掉首尾成对引号与空行。
export function parseMcpArgs(input = "") {
  const lines = Array.isArray(input) ? input : String(input || "").split(/\r?\n/);
  return lines.map((line) => {
    const value = String(line).trim();
    return /^(".*"|'.*')$/.test(value) ? value.slice(1, -1) : value;
  }).filter(Boolean);
}

// 解析 KEY=VALUE（环境变量）或 Name: Value / Name=Value（请求头），每行一条。
// 空行与 # 注释跳过；格式错误与重复键收集到 errors，不静默丢弃。
export function parseKeyValueLines(input = "", kind = "env") {
  if (input && typeof input === "object" && !Array.isArray(input)) {
    return { entries: Object.fromEntries(Object.entries(input).map(([k, v]) => [String(k).trim(), String(v ?? "")])), errors: [] };
  }
  const entries = {};
  const errors = [];
  const label = kind === "headers" ? "请求头" : "环境变量";
  for (const rawLine of String(input || "").split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith("#")) continue;
    const separator = kind === "headers"
      ? line.search(/[:=]/)
      : line.indexOf("=");
    if (separator <= 0) { errors.push(`${label}「${line}」格式不正确，应为 ${kind === "headers" ? "名称: 值" : "KEY=VALUE"}`); continue; }
    const key = line.slice(0, separator).trim();
    let value = line.slice(separator + 1).trim();
    if (/^(".*"|'.*')$/.test(value)) value = value.slice(1, -1);
    const keyValid = kind === "headers" ? /^[A-Za-z0-9-]+$/.test(key) : /^[A-Za-z_][A-Za-z0-9_]*$/.test(key);
    if (!keyValid) { errors.push(`${label}名称「${key}」不合法`); continue; }
    if (["__proto__", "constructor", "prototype"].includes(key)) { errors.push(`${label}名称「${key}」是保留名，不能使用`); continue; }
    if (Object.hasOwn(entries, key)) errors.push(`${label}「${key}」重复，后面的值会覆盖前面的`);
    entries[key] = value;
  }
  return { entries, errors };
}

export function isSecretName(name = "") {
  return /(api[-_]?key|access[-_]?token|token|secret|password|passwd|authorization|credential|private[-_]?key)/i.test(String(name));
}

function secretPlaceholder(key, value) {
  if (/^Bearer\s*$/i.test(value) || /^Bearer\s+/i.test(value)) return "Bearer <YOUR_TOKEN>";
  return `<YOUR_${String(key).toUpperCase().replace(/[^A-Z0-9]+/g, "_")}>`;
}

// 默认把疑似密钥的值换成占位符；非密钥与关闭开关时原样保留。
export function applySecretPlaceholders(entries = {}, enabled = true) {
  return Object.fromEntries(Object.entries(entries).map(([key, value]) => [
    key,
    enabled && isSecretName(key) ? secretPlaceholder(key, String(value ?? "")) : String(value ?? ""),
  ]));
}

// 校验并规范化一个 MCP 服务器定义。errors 非空时不应生成配置；
// warnings 是不阻断生成、但值得用户确认的事项（占位路径、明文 http 等）。
export function normalizeMcpServer(input = {}) {
  const errors = [];
  const warnings = [];
  const name = String(input.name || "").trim();
  if (!name) errors.push("服务器名称不能为空");
  else if (!/^[A-Za-z0-9_-]+$/.test(name)) errors.push("服务器名称只能包含字母、数字、连字符与下划线（多数客户端的要求）");
  else if (["__proto__", "constructor", "prototype"].includes(name)) errors.push("服务器名称不能使用 __proto__、constructor、prototype 等保留名");
  const transport = input.transport === "http" ? "http" : "stdio";
  const command = String(input.command || "").trim();
  const args = parseMcpArgs(input.args ?? "");
  const envParsed = parseKeyValueLines(input.env ?? "", "env");
  const headersParsed = parseKeyValueLines(input.headers ?? "", "headers");
  errors.push(...envParsed.errors, ...headersParsed.errors);
  let url = String(input.url || "").trim();
  if (transport === "stdio") {
    if (!command) errors.push("stdio 方式需要填写启动命令，例如 npx 或 uvx");
    else if (/\s/.test(command)) warnings.push("启动命令里有空格：命令与参数请分开填写，参数每行一个");
    if (args.some((arg) => arg.includes("/path/to/") || /^<.*>$/.test(arg))) {
      warnings.push("参数里还有占位路径（如 /path/to/…），粘贴到客户端前请改成真实路径");
    }
  } else {
    if (!url) errors.push("远程 HTTP 方式需要填写 MCP 服务 URL");
    else {
      try {
        const parsed = new URL(url);
        if (!["http:", "https:"].includes(parsed.protocol)) errors.push("MCP 服务 URL 只支持 http 或 https");
        if (parsed.username || parsed.password) errors.push("URL 不能内嵌账号或密码，请把鉴权信息填到请求头");
        const local = ["localhost", "127.0.0.1", "::1"].includes(parsed.hostname);
        if (parsed.protocol === "http:" && !local) warnings.push("远程地址使用明文 http，鉴权头可能被窃听，建议改用 https");
        url = parsed.toString();
      } catch { errors.push("MCP 服务 URL 格式不正确，请检查后重试"); }
    }
  }
  return {
    name, transport, command, args,
    env: envParsed.entries, headers: headersParsed.entries, url,
    errors, warnings,
  };
}

// 单个服务器在各客户端配置里的条目形态。
export function buildMcpServerEntry(input = {}, { client = "mcpServers", placeholderSecrets = true } = {}) {
  const server = normalizeMcpServer(input);
  if (server.errors.length) return { server, entry: null };
  const env = applySecretPlaceholders(server.env, placeholderSecrets);
  const headers = applySecretPlaceholders(server.headers, placeholderSecrets);
  let entry;
  if (server.transport === "stdio") {
    entry = client === "vscode" ? { type: "stdio", command: server.command } : { command: server.command };
    if (server.args.length) entry.args = server.args;
    if (Object.keys(env).length) entry.env = env;
  } else {
    entry = client === "vscode" ? { type: "http", url: server.url } : { url: server.url };
    if (Object.keys(headers).length) entry.headers = headers;
  }
  return { server, entry };
}

function tomlString(value) {
  return `"${String(value).replace(/\\/g, "\\\\").replace(/"/g, '\\"').replace(/\n/g, "\\n")}"`;
}

function shellQuote(value) {
  const text = String(value);
  return /^[A-Za-z0-9_@%+=:,./-]+$/.test(text) ? text : `'${text.replaceAll("'", "'\\''")}'`;
}

// 一次生成四种常用客户端配置：
// - mcpServers JSON：Claude Desktop / Cursor / Windsurf / Cline 等通用
// - VS Code：.vscode/mcp.json 的 servers 形态
// - Codex：~/.codex/config.toml 的 [mcp_servers.<name>]
// - Claude Code：claude mcp add 命令
export function buildMcpConfigs(input = {}, { placeholderSecrets = true } = {}) {
  const { server, entry } = buildMcpServerEntry(input, { placeholderSecrets });
  if (!entry) return { ok: false, server, errors: server.errors, warnings: server.warnings, configs: null };
  const { entry: vscodeEntry } = buildMcpServerEntry(input, { client: "vscode", placeholderSecrets });
  const env = applySecretPlaceholders(server.env, placeholderSecrets);
  const headers = applySecretPlaceholders(server.headers, placeholderSecrets);

  const tomlLines = [`[mcp_servers.${server.name}]`];
  if (server.transport === "stdio") {
    tomlLines.push(`command = ${tomlString(server.command)}`);
    if (server.args.length) tomlLines.push(`args = [${server.args.map(tomlString).join(", ")}]`);
    if (Object.keys(env).length) {
      tomlLines.push("", `[mcp_servers.${server.name}.env]`);
      for (const [key, value] of Object.entries(env)) tomlLines.push(`${key} = ${tomlString(value)}`);
    }
  } else {
    tomlLines.push(`url = ${tomlString(server.url)}`);
    if (Object.keys(headers).length) {
      tomlLines.push("", `[mcp_servers.${server.name}.http_headers]`);
      for (const [key, value] of Object.entries(headers)) tomlLines.push(`${tomlString(key)} = ${tomlString(value)}`);
    }
  }

  let claudeCodeCli;
  if (server.transport === "stdio") {
    const envFlags = Object.entries(env).flatMap(([key, value]) => ["--env", `${key}=${value}`]);
    claudeCodeCli = ["claude", "mcp", "add", "--transport", "stdio", server.name, ...envFlags, "--", server.command, ...server.args]
      .map(shellQuote).join(" ");
  } else {
    const headerFlags = Object.entries(headers).flatMap(([key, value]) => ["--header", `${key}: ${value}`]);
    claudeCodeCli = ["claude", "mcp", "add", "--transport", "http", server.name, server.url, ...headerFlags]
      .map(shellQuote).join(" ");
  }

  return {
    ok: true, server, errors: [], warnings: server.warnings,
    configs: {
      mcpServers: `${JSON.stringify({ mcpServers: { [server.name]: entry } }, null, 2)}\n`,
      vscode: `${JSON.stringify({ servers: { [server.name]: vscodeEntry } }, null, 2)}\n`,
      codexToml: `${tomlLines.join("\n")}\n`,
      claudeCodeCli,
    },
  };
}

// 把新服务器合并进已有配置 JSON，保留原有其他服务器与顶层字段。
// 同名已存在且未允许覆盖时返回 conflict，不生成结果，避免误覆盖。
export function mergeMcpConfig(existingText = "", input = {}, { client = "mcpServers", replace = false, placeholderSecrets = true } = {}) {
  const { server, entry } = buildMcpServerEntry(input, { client, placeholderSecrets });
  if (!entry) return { ok: false, conflict: false, errors: server.errors, warnings: server.warnings, text: null };
  let existing;
  try { existing = JSON.parse(String(existingText || "").trim() || "{}"); }
  catch { return { ok: false, conflict: false, errors: ["已有配置不是合法 JSON，请检查逗号与引号后重试"], warnings: server.warnings, text: null }; }
  if (!existing || typeof existing !== "object" || Array.isArray(existing)) {
    return { ok: false, conflict: false, errors: ["已有配置顶层应为 JSON 对象"], warnings: server.warnings, text: null };
  }
  const key = client === "vscode" ? "servers" : "mcpServers";
  const warnings = [...server.warnings];
  if (existing[key] === undefined && existing[key === "servers" ? "mcpServers" : "servers"] !== undefined) {
    warnings.push(`已有配置用的是 ${key === "servers" ? "mcpServers" : "servers"} 字段，与所选客户端不一致，已按所选客户端新建 ${key} 字段`);
  }
  if (existing[key] !== undefined && (typeof existing[key] !== "object" || existing[key] === null || Array.isArray(existing[key]))) {
    return { ok: false, conflict: false, errors: [`已有配置的 ${key} 字段不是对象，无法合并`], warnings, text: null };
  }
  const servers = { ...(existing[key] || {}) };
  const conflict = Object.hasOwn(servers, server.name);
  if (conflict && !replace) {
    return { ok: false, conflict: true, errors: [`已有配置中已存在名为「${server.name}」的服务器；勾选允许覆盖或改名后再合并`], warnings, text: null };
  }
  servers[server.name] = entry;
  const merged = { ...existing, [key]: servers };
  return { ok: true, conflict, errors: [], warnings, text: `${JSON.stringify(merged, null, 2)}\n` };
}

// ===== 第 6 次定时迭代：Skill 更新检查清单 =====
// 纯本地：不联网抓取版本，由用户到来源页核对后填入最新版本；
// 清单按「有更新 → 已逾期 → 从未检查 → 即将到期 → 正常」排序，
// 并按安装方式推导更新命令，避免收藏的 Skill 长期停留在旧版本。
export function compareVersions(a = "", b = "") {
  const parse = (value) => String(value || "").trim().replace(/^v/i, "").split(/[-+]/)[0]
    .split(".").map((part) => {
      const number = parseInt(part, 10);
      return Number.isFinite(number) ? number : 0;
    });
  const left = parse(a), right = parse(b);
  if (!String(a || "").trim() || !String(b || "").trim()) return null;
  for (let i = 0; i < Math.max(left.length, right.length); i++) {
    const diff = (left[i] || 0) - (right[i] || 0);
    if (diff) return diff > 0 ? 1 : -1;
  }
  return 0;
}

export function skillUpdateStatus(skill = {}, now = new Date()) {
  const entry = normalizeSkill(skill);
  const comparison = compareVersions(entry.latestVersion, entry.version);
  const hasUpdate = comparison === 1;
  const interval = entry.checkIntervalDays;
  let nextCheckAt = "", dueInDays = null, daysSinceCheck = null;
  if (entry.lastCheckedAt) {
    daysSinceCheck = Math.max(0, -(daysUntil(entry.lastCheckedAt, now) ?? 0));
    const next = new Date(`${entry.lastCheckedAt}T00:00:00`);
    next.setDate(next.getDate() + interval);
    nextCheckAt = toDateString(next);
    dueInDays = daysUntil(nextCheckAt, now);
  }
  let key, label;
  if (hasUpdate) { key = "update_available"; label = `有新版本 ${entry.latestVersion}`; }
  else if (!entry.lastCheckedAt) { key = "never_checked"; label = "从未检查更新"; }
  else if (dueInDays < 0) { key = "overdue"; label = `已逾期 ${-dueInDays} 天未检查`; }
  else if (dueInDays <= 7) { key = "due_soon"; label = dueInDays === 0 ? "今天该检查更新" : `${dueInDays} 天后该检查更新`; }
  else { key = "ok"; label = comparison === 0 && entry.latestVersion ? "已是最新版本" : "检查周期内，无需检查"; }
  return { key, label, hasUpdate, version: entry.version, latestVersion: entry.latestVersion,
    lastCheckedAt: entry.lastCheckedAt, nextCheckAt, dueInDays, daysSinceCheck, checkIntervalDays: interval };
}

export function buildSkillUpdateChecklist(skills = [], now = new Date()) {
  const rank = { update_available: 0, overdue: 1, never_checked: 2, due_soon: 3, ok: 4 };
  return skills.map((skill) => {
    const entry = normalizeSkill(skill);
    return { skill: entry, status: skillUpdateStatus(entry, now), updateCommand: generateSkillUpdateCommand(entry) };
  }).sort((a, b) => rank[a.status.key] - rank[b.status.key]
    || (a.status.dueInDays ?? -9999) - (b.status.dueInDays ?? -9999)
    || a.skill.name.localeCompare(b.skill.name, "zh-CN"));
}

export function summarizeSkillUpdateChecks(skills = [], now = new Date()) {
  const summary = { total: skills.length, updateAvailable: 0, overdue: 0, neverChecked: 0, dueSoon: 0, ok: 0, due: 0 };
  for (const skill of skills) {
    const { key } = skillUpdateStatus(skill, now);
    if (key === "update_available") summary.updateAvailable++;
    else if (key === "overdue") summary.overdue++;
    else if (key === "never_checked") summary.neverChecked++;
    else if (key === "due_soon") summary.dueSoon++;
    else summary.ok++;
  }
  summary.due = summary.overdue + summary.neverChecked + summary.dueSoon;
  return summary;
}

// 标记已检查：记录今天为检查日；填了最新版本才覆盖，未填则保留旧记录。
export function markSkillChecked(skill = {}, { latestVersion, now = new Date() } = {}) {
  const entry = normalizeSkill(skill);
  return { ...entry, lastCheckedAt: toDateString(now),
    latestVersion: latestVersion === undefined ? entry.latestVersion : String(latestVersion || "").trim() };
}

// 已按更新命令升级：当前版本对齐最新版本，并刷新检查日。
export function applySkillUpdate(skill = {}, now = new Date()) {
  const entry = normalizeSkill(skill);
  return { ...entry, version: entry.latestVersion || entry.version, lastCheckedAt: toDateString(now) };
}

// 按安装方式推导更新命令：重跑 skills 安装、git pull、包管理器 upgrade；
// 推导不出时回退到原安装命令，没有命令则用来源仓库生成 skills 安装命令。
export function generateSkillUpdateCommand(skill = {}) {
  const entry = normalizeSkill(skill);
  const command = entry.installCommand;
  const stripVersion = (pkg) => pkg.replace(/@[^@/]+$/, "");
  let match;
  if ((match = command.match(/^git\s+clone\s+(?:--\S+\s+)*(\S+)/))) {
    const repo = match[1].replace(/\.git$/, "").split("/").filter(Boolean).pop() || "skill";
    return `git -C ${repo} pull`;
  }
  if ((match = command.match(/^npm\s+(?:install|i)\s+(?:-g\s+|--global\s+)?(\S+)/))) return `npm update -g ${stripVersion(match[1])}`;
  if ((match = command.match(/^(?:pip3?|python3?\s+-m\s+pip)\s+install\s+(?:--upgrade\s+|-U\s+)?(\S+)/))) return `pip install --upgrade ${stripVersion(match[1])}`;
  if ((match = command.match(/^uv\s+tool\s+install\s+(\S+)/))) return `uv tool upgrade ${stripVersion(match[1])}`;
  if (/^npx\s+skills\s+add\s+/.test(command)) return command;
  if (command) return command;
  const github = entry.source.match(/github\.com[/:]([^/\s]+)\/([^/\s#?]+)/i);
  return github ? `npx skills add ${github[1]}/${github[2].replace(/\.git$/, "")}` : "";
}

export function buildSkillUpdateChecklistMarkdown(skills = [], now = new Date()) {
  const checklist = buildSkillUpdateChecklist(skills, now);
  const summary = summarizeSkillUpdateChecks(skills, now);
  const lines = [
    "# Skill 更新检查清单", "",
    `生成时间：${toDateString(now)}`,
    `共 ${summary.total} 个 Skill：有更新 ${summary.updateAvailable}，待检查 ${summary.due}（逾期 ${summary.overdue}、从未检查 ${summary.neverChecked}、7 天内到期 ${summary.dueSoon}），正常 ${summary.ok}`, "",
  ];
  if (!checklist.length) lines.push("- 暂无收藏 Skill", "");
  for (const { skill, status, updateCommand } of checklist) {
    const versions = skill.version || skill.latestVersion
      ? `，版本 ${skill.version || "未知"}${skill.latestVersion ? ` → 最新 ${skill.latestVersion}` : ""}` : "";
    lines.push(`- [ ] ${skill.name}：${status.label}${versions}`
      + `${skill.lastCheckedAt ? `，上次检查 ${skill.lastCheckedAt}` : ""}`
      + `${status.nextCheckAt ? `，下次检查 ${status.nextCheckAt}` : ""}`
      + `${skill.source ? `，来源 ${skill.source}` : ""}`);
    if (updateCommand) lines.push(`  - 更新命令：\`${updateCommand}\``);
  }
  lines.push("");
  return lines.join("\n");
}

// ===== 第 7 次定时迭代：年度成本与预算统计 =====
// 口径（界面与报告中同步说明，避免误读）：
// - 订阅年化成本 = 当前未过期服务的月费 × 12，按币种分别统计，不做汇率换算；
// - 用量成本 = 所选年份内「模型调用用量记录」的实际记录成本，同样按币种统计；
// - 预计年度总成本 = 订阅年化 + 当年已记录用量。订阅与用量是两类支出，
//   若用量记录里混入了订阅付款，合计会重复计算，需用户自行区分。
// 年度预算设置与月度预算共存在 BUDGET_KEY 中，旧数据自动补默认值。
export function normalizeBudgetSettings(settings = {}) {
  const source = settings && typeof settings === "object" ? settings : {};
  const currency = String(source.annualCurrency || "CNY").trim().toUpperCase();
  const alert = (value, fallback) => {
    const number = Number(value);
    return Number.isFinite(number) && value !== undefined && value !== null && value !== ""
      ? Math.min(100, Math.max(0, number)) : fallback;
  };
  return {
    budget: nonNegative(source.budget),
    alertPercent: alert(source.alertPercent, 80),
    annualBudget: nonNegative(source.annualBudget),
    annualCurrency: /^[A-Z]{3}$/.test(currency) ? currency : "CNY",
    annualAlertPercent: alert(source.annualAlertPercent, alert(source.alertPercent, 80)),
  };
}

function normalizeCurrency(value) {
  const currency = String(value || "CNY").trim().toUpperCase();
  return /^[A-Z]{3}$/.test(currency) ? currency : "CNY";
}

// 未过期付费服务的年化成本，按币种分组；服务按年化成本降序并给出占比。
export function subscriptionAnnualCosts(items = [], now = new Date()) {
  const groups = new Map();
  for (const item of items) {
    const monthlyCost = nonNegative(item.monthlyCost);
    if (monthlyCost <= 0 || isArchived(item) || statusFor(item, now).key === "expired") continue;
    const currency = normalizeCurrency(item.currency);
    const group = groups.get(currency) || { currency, monthlyCost: 0, annualCost: 0, services: [] };
    group.monthlyCost += monthlyCost;
    group.annualCost += monthlyCost * 12;
    group.services.push({
      id: item.id || "", name: String(item.name || "未命名服务"), plan: String(item.plan || ""),
      monthlyCost, annualCost: monthlyCost * 12,
      renewalCycle: normalizeRenewalCycle(item.renewalCycle), expiresAt: String(item.expiresAt || ""),
    });
    groups.set(currency, group);
  }
  return [...groups.values()]
    .map((group) => ({
      ...group,
      serviceCount: group.services.length,
      services: group.services
        .sort((a, b) => b.annualCost - a.annualCost || a.name.localeCompare(b.name, "zh-CN"))
        .map((service) => ({ ...service, sharePercent: group.annualCost > 0 ? (service.annualCost / group.annualCost) * 100 : 0 })),
    }))
    .sort((a, b) => b.annualCost - a.annualCost || a.currency.localeCompare(b.currency));
}

// 所选年份的用量记录成本：按月、按币种、按模型汇总；日期不合法的记录忽略并计数。
export function usageCostsForYear(records = [], year = new Date().getFullYear()) {
  const targetYear = Math.round(Number(year)) || new Date().getFullYear();
  const months = Array.from({ length: 12 }, (_, index) => ({ month: index + 1, byCurrency: {}, recordCount: 0 }));
  const byCurrency = new Map();
  const byModel = new Map();
  let recordCount = 0, ignoredRecords = 0;
  for (const raw of records) {
    const date = String(raw?.date || "").trim();
    const match = date.match(/^(\d{4})-(\d{2})-(\d{2})$/);
    if (!match || Number(match[2]) < 1 || Number(match[2]) > 12) { ignoredRecords++; continue; }
    if (Number(match[1]) !== targetYear) continue;
    const record = normalizeUsage(raw);
    const currency = normalizeCurrency(record.currency);
    const month = months[Number(match[2]) - 1];
    month.byCurrency[currency] = (month.byCurrency[currency] || 0) + record.cost;
    month.recordCount++;
    recordCount++;
    const currencyTotal = byCurrency.get(currency) || { currency, cost: 0, recordCount: 0 };
    currencyTotal.cost += record.cost;
    currencyTotal.recordCount++;
    byCurrency.set(currency, currencyTotal);
    const modelKey = `${record.model}\u0000${currency}`;
    const modelTotal = byModel.get(modelKey) || { model: record.model, currency, cost: 0, requests: 0, totalTokens: 0 };
    modelTotal.cost += record.cost;
    modelTotal.requests += record.requests;
    modelTotal.totalTokens += record.inputTokens + record.outputTokens + record.cachedTokens;
    byModel.set(modelKey, modelTotal);
  }
  return {
    year: targetYear, months, recordCount, ignoredRecords,
    byCurrency: [...byCurrency.values()].sort((a, b) => b.cost - a.cost || a.currency.localeCompare(b.currency)),
    byModel: [...byModel.values()].sort((a, b) => b.cost - a.cost || b.totalTokens - a.totalTokens),
  };
}

export function annualBudgetStatus({ estimatedAnnualCost = 0, annualBudget = 0, alertPercent = 80 } = {}) {
  const cost = nonNegative(estimatedAnnualCost);
  const limit = nonNegative(annualBudget);
  const status = budgetStatus({ monthlyCost: cost, budget: limit, alertPercent, periodLabel: "年度" });
  return { ...status, estimatedAnnualCost: cost, annualBudget: limit, remaining: limit - cost };
}

export function summarizeAnnualCosts({
  items = [], usage = [], year, now = new Date(),
  annualBudget = 0, alertPercent = 80, budgetCurrency = "CNY",
} = {}) {
  const currentYear = now.getFullYear();
  const parsedYear = Math.round(Number(year));
  const targetYear = Number.isFinite(parsedYear) && parsedYear >= 1970 && parsedYear <= 9999 ? parsedYear : currentYear;
  const currency = normalizeCurrency(budgetCurrency);
  const subscriptions = subscriptionAnnualCosts(items, now);
  const usageYear = usageCostsForYear(usage, targetYear);
  const daysInYear = (targetYear % 4 === 0 && targetYear % 100 !== 0) || targetYear % 400 === 0 ? 366 : 365;

  const currencies = new Set([
    ...subscriptions.map((group) => group.currency),
    ...usageYear.byCurrency.map((entry) => entry.currency),
    currency,
  ]);
  const byCurrency = [...currencies].map((code) => {
    const subscription = subscriptions.find((group) => group.currency === code);
    const usageEntry = usageYear.byCurrency.find((entry) => entry.currency === code);
    const monthlySubscription = subscription?.monthlyCost || 0;
    const annualSubscription = subscription?.annualCost || 0;
    const usageCost = usageEntry?.cost || 0;
    const estimatedAnnualCost = annualSubscription + usageCost;
    return {
      currency: code, monthlySubscription, annualSubscription, usageCost, estimatedAnnualCost,
      monthlyAverage: estimatedAnnualCost / 12,
      dailyAverage: estimatedAnnualCost / daysInYear,
      subscriptionSharePercent: estimatedAnnualCost > 0 ? (annualSubscription / estimatedAnnualCost) * 100 : 0,
      usageSharePercent: estimatedAnnualCost > 0 ? (usageCost / estimatedAnnualCost) * 100 : 0,
      paidServiceCount: subscription?.serviceCount || 0,
      usageRecordCount: usageEntry?.recordCount || 0,
    };
  }).sort((a, b) => (a.currency === currency ? -1 : b.currency === currency ? 1 : b.estimatedAnnualCost - a.estimatedAnnualCost));

  const focus = byCurrency.find((entry) => entry.currency === currency);
  const monthsElapsed = targetYear < currentYear ? 12 : targetYear > currentYear ? 0 : now.getMonth() + 1;
  const monthsRemaining = targetYear < currentYear ? 0 : targetYear > currentYear ? 12 : 12 - now.getMonth();
  const budget = annualBudgetStatus({ estimatedAnnualCost: focus.estimatedAnnualCost, annualBudget, alertPercent });
  const activeUsageMonths = usageYear.months.filter((month) => (month.byCurrency[currency] || 0) > 0).length;

  return {
    year: targetYear, isCurrentYear: targetYear === currentYear, daysInYear,
    monthsElapsed, monthsRemaining, budgetCurrency: currency,
    subscriptions, usage: usageYear, byCurrency, focus,
    budget: {
      ...budget,
      monthlyAllowanceRemaining: monthsRemaining > 0 && budget.annualBudget > 0
        ? Math.max(0, budget.remaining) / monthsRemaining : null,
    },
    usageMonthlyAverage: activeUsageMonths > 0 ? focus.usageCost / activeUsageMonths : 0,
    activeUsageMonths,
    topSubscription: subscriptions.find((group) => group.currency === currency)?.services[0] || null,
    topUsageModel: usageYear.byModel.find((entry) => entry.currency === currency) || null,
    expiredPaidServices: items.filter((item) => !isArchived(item) && nonNegative(item.monthlyCost) > 0 && statusFor(item, now).key === "expired").length,
    archivedPaidServices: items.filter((item) => isArchived(item) && nonNegative(item.monthlyCost) > 0).length,
  };
}

export function buildAnnualCostMarkdown(options = {}) {
  const stats = summarizeAnnualCosts(options);
  const amount = (value, code) => `${value.toFixed(2)} ${code}`;
  const lines = [
    `# QuotaWatch ${stats.year} 年度成本与预算`, "",
    "口径：订阅年化 = 当前未过期、未归档服务月费 × 12；用量 = 当年用量记录成本；两者按币种分别统计，不做汇率换算。若用量记录混入订阅付款，合计会重复计算。", "",
    "## 按币种汇总", "",
    ...(stats.byCurrency.some((entry) => entry.estimatedAnnualCost > 0)
      ? stats.byCurrency.filter((entry) => entry.estimatedAnnualCost > 0).map((entry) =>
        `- ${entry.currency}：预计年度总成本 ${amount(entry.estimatedAnnualCost, entry.currency)}`
        + `（订阅年化 ${amount(entry.annualSubscription, entry.currency)} + 用量 ${amount(entry.usageCost, entry.currency)}，`
        + `月均 ${amount(entry.monthlyAverage, entry.currency)}，日均 ${amount(entry.dailyAverage, entry.currency)}）`)
      : ["- 暂无付费订阅或用量记录"]),
    "", `## 年度预算（${stats.budgetCurrency}）`, "",
    stats.budget.annualBudget > 0
      ? `- 预算 ${amount(stats.budget.annualBudget, stats.budgetCurrency)}，已用 ${stats.budget.percent.toFixed(0)}%，剩余 ${amount(stats.budget.remaining, stats.budgetCurrency)}：${stats.budget.label}`
        + (stats.budget.monthlyAllowanceRemaining !== null
          ? `；剩余 ${stats.monthsRemaining} 个月（含本月）月均可用 ${amount(stats.budget.monthlyAllowanceRemaining, stats.budgetCurrency)}` : "")
      : "- 未设置年度预算",
    "", `## 订阅年化排行（${stats.budgetCurrency}）`, "",
  ];
  const focusGroup = stats.subscriptions.find((group) => group.currency === stats.budgetCurrency);
  lines.push(...(focusGroup?.services.length
    ? focusGroup.services.map((service) => `- ${service.name}${service.plan ? `（${service.plan}）` : ""}：月费 ${amount(service.monthlyCost, stats.budgetCurrency)}，年化 ${amount(service.annualCost, stats.budgetCurrency)}（占 ${service.sharePercent.toFixed(0)}%）`)
    : ["- 该币种暂无未过期付费订阅"]));
  lines.push("", `## ${stats.year} 年每月用量（${stats.budgetCurrency}）`, "",
    ...stats.usage.months.map((month) => `- ${month.month} 月：${amount(month.byCurrency[stats.budgetCurrency] || 0, stats.budgetCurrency)}`),
    "");
  return lines.join("\n");
}

// ===== 第 9 次定时迭代：归档与复制服务 =====
// 归档用于收起不再使用的服务（已停订、已换工具、历史套餐）：记录保留、
// 可随时恢复，但不计入服务统计、月费/预算、年度成本、到期通知与报告的
// 当前服务列表。旧数据没有 archived 字段时视为未归档。
export function normalizeArchived(value) {
  return value === true || value === "true" || value === 1 || value === "1" || value === "是";
}

export function normalizeArchivedAt(value) {
  const text = String(value || "").trim();
  return /^\d{4}-\d{2}-\d{2}$/.test(text) && !Number.isNaN(new Date(`${text}T00:00:00`).getTime()) ? text : "";
}

export function isArchived(item) {
  return normalizeArchived(item?.archived);
}

// 归档：记录归档日期；已归档时保留原归档日期，重复操作不改动日期。
export function archiveItem(item, now = new Date()) {
  if (isArchived(item)) return { ...item, archived: true, archivedAt: normalizeArchivedAt(item.archivedAt) };
  return { ...item, archived: true, archivedAt: toDateString(now) };
}

export function unarchiveItem(item) {
  return { ...item, archived: false, archivedAt: "" };
}

// 按归档状态筛选：view 为 "active"（默认，未归档）/ "archived" / "all"；
// 未知值回退到 "active"，避免已归档服务意外混进日常列表。
export function filterItemsByArchive(items = [], view = "active") {
  if (view === "all") return [...items];
  if (view === "archived") return items.filter((item) => isArchived(item));
  return items.filter((item) => !isArchived(item));
}

// 复制服务：新 id、名称自动加「副本」（重名时依次编号），其余字段原样保留
// 供用户改成第二个账号/新套餐。副本始终是未归档状态（复制已归档服务即
// 重新启用一份），上次续期日清空，避免误以为副本已经续过期。
export function duplicateItem(item, existingItems = []) {
  const base = String(item?.name || "").trim() || "未命名服务";
  const taken = new Set(existingItems.map((entry) => String(entry?.name || "").trim()));
  let name = `${base} 副本`;
  for (let n = 2; taken.has(name); n++) name = `${base} 副本 ${n}`;
  return {
    ...item,
    category: serviceCategory(item),
    tags: serviceTags(item),
    id: crypto.randomUUID(),
    name,
    lastRenewedAt: "",
    archived: false,
    archivedAt: "",
  };
}

// ===== 第 10 次定时迭代：导入预览与校验报告 =====
// 以前导入 JSON/CSV/模板/全量备份会直接覆盖本地数据，选错文件或文件有
// 问题时没有挽回机会。现在导入前先生成预览与校验报告：
// - 错误行（非对象、负数、剩余额度超过总额度等）跳过，不进入导入结果；
// - 警告行可导入，问题字段自动修正（非法日期清空、未知续费周期按不续费、
//   非 http/https 链接清空、币种非法按 CNY 等），报告里逐条说明；
// - 空文件 / 没有可导入记录时禁止导入，避免误覆盖清空现有数据；
// - 服务与模板可选择「覆盖」或「合并」（同 id 更新、同名同套餐跳过、其余追加）；
// - 报告只记录字段名与问题说明，不回显未知字段的值，避免把文件里可能
//   混入的 API Key 等敏感内容带进报告、日志或导出。
const SERVICE_IMPORT_FIELDS = ["id", "name", "plan", "category", "tags", "totalCredits", "remainingCredits", "unit",
  "monthlyCost", "currency", "expiresAt", "renewalCycle", "lastRenewedAt", "url", "notes",
  "archived", "archivedAt"];
const TEMPLATE_IMPORT_FIELDS = ["id", "title", "category", "tags", "content"];

const isPlainObject = (value) => Boolean(value) && typeof value === "object" && !Array.isArray(value);
const stripBom = (text) => String(text ?? "").replace(/^\uFEFF/, "");

// 严格校验 YYYY-MM-DD 且是真实存在的日期（2026-02-30 不算）。
function isValidDateString(value) {
  const match = String(value || "").trim().match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!match) return false;
  const date = new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3])));
  return date.getUTCFullYear() === Number(match[1])
    && date.getUTCMonth() === Number(match[2]) - 1
    && date.getUTCDate() === Number(match[3]);
}

function importIssue(row, level, field, message) {
  return { row, level, field, message };
}

function summarizeImportIssues(issues) {
  return {
    errorCount: issues.filter((issue) => issue.level === "error").length,
    warningCount: issues.filter((issue) => issue.level === "warning").length,
  };
}

// 逐行校验服务记录（JSON 对象数组或 CSV 原始行），返回可导入的规范化记录、
// 每行预览状态与问题清单。existingItems 用于提示与现有数据的重复。
function analyzeServiceRows(rows, existingItems = []) {
  const issues = [];
  const items = [];
  const previewRows = [];
  const seenIds = new Set();
  const seenNamePlans = new Map();
  const existingIds = new Set(existingItems.map((item) => String(item?.id || "")).filter(Boolean));
  const existingNamePlans = new Map(existingItems.map((item) => [
    `${String(item?.name || "").trim().toLowerCase()}\u0000${String(item?.plan || "").trim().toLowerCase()}`,
    item,
  ]));
  let duplicateWithinFile = 0, duplicateExisting = 0;

  rows.forEach((raw, index) => {
    const row = index + 1;
    if (!isPlainObject(raw)) {
      issues.push(importIssue(row, "error", "", "不是有效的服务记录（应为对象），已跳过"));
      previewRows.push({ row, name: "（无效记录）", plan: "", status: "error", issueCount: 1 });
      return;
    }
    const rowIssues = [];
    const warn = (field, message) => rowIssues.push(importIssue(row, "warning", field, message));
    const fail = (field, message) => rowIssues.push(importIssue(row, "error", field, message));

    const name = String(raw.name ?? "").trim();
    if (!name) warn("name", "服务名称为空，已填为「未命名服务」");
    const plan = String(raw.plan ?? "").trim();
    if (raw.category !== undefined && raw.category !== null && typeof raw.category === "object") {
      warn("category", "分类不是文本，已按未分类处理");
    }
    const category = normalizeServiceCategory(raw.category);
    if (String(raw.category ?? "").trim().length > 40) warn("category", "分类超过 40 个字符，已截断");
    if (raw.tags !== undefined && raw.tags !== null && typeof raw.tags !== "string" && !Array.isArray(raw.tags)) {
      warn("tags", "标签不是文本或数组，已忽略");
    }
    let tags = (typeof raw.tags === "string" || Array.isArray(raw.tags)) ? normalizeTags(raw.tags) : [];
    if (tags.length > MAX_SERVICE_TAGS) {
      warn("tags", `标签超过 ${MAX_SERVICE_TAGS} 个，只保留前 ${MAX_SERVICE_TAGS} 个`);
      tags = tags.slice(0, MAX_SERVICE_TAGS);
    }
    if (tags.some((tag) => tag.length > 30)) {
      warn("tags", "有标签超过 30 个字符，已截断");
      tags = tags.map((tag) => tag.slice(0, 30));
    }

    const numberField = (field, label) => {
      const value = raw[field];
      if (value === undefined || value === null || value === "") return 0;
      if (typeof value === "boolean" || typeof value === "object") {
        warn(field, `${label}不是数字，已按 0 处理`);
        return 0;
      }
      const number = Number(String(value).replace(/[,\s]/g, ""));
      if (!Number.isFinite(number)) {
        warn(field, `${label}不是数字，已按 0 处理`);
        return 0;
      }
      return number;
    };
    const totalCredits = numberField("totalCredits", "总额度");
    const remainingCredits = numberField("remainingCredits", "剩余额度");
    const monthlyCost = numberField("monthlyCost", "月费");
    if (totalCredits < 0) fail("totalCredits", "总额度为负数，已跳过该行");
    if (remainingCredits < 0) fail("remainingCredits", "剩余额度为负数，已跳过该行");
    if (monthlyCost < 0) fail("monthlyCost", "月费为负数，已跳过该行");
    if (totalCredits > 0 && remainingCredits > totalCredits) {
      fail("remainingCredits", "剩余额度超过总额度，已跳过该行");
    }

    const dateField = (field, label) => {
      const value = String(raw[field] ?? "").trim();
      if (!value) return "";
      if (!isValidDateString(value)) {
        warn(field, `${label}不是有效的 YYYY-MM-DD 日期，已清空`);
        return "";
      }
      return value;
    };
    const expiresAt = dateField("expiresAt", "到期日期");
    const lastRenewedAt = dateField("lastRenewedAt", "上次续期日");

    let renewalCycle = String(raw.renewalCycle ?? "").trim();
    if (renewalCycle && !RENEWAL_CYCLES.some((cycle) => cycle.id === renewalCycle)) {
      warn("renewalCycle", "续费周期不认识，已按「不续费 / 一次性」处理");
      renewalCycle = "none";
    }
    renewalCycle = normalizeRenewalCycle(renewalCycle);

    let currency = String(raw.currency ?? "").trim().toUpperCase();
    if (currency && !/^[A-Z]{3}$/.test(currency)) {
      warn("currency", "币种不是三字母代码，已按 CNY 处理");
      currency = "CNY";
    }
    currency = currency || "CNY";

    let url = String(raw.url ?? "").trim();
    if (url && !safeHttpUrl(url)) {
      warn("url", "官网链接不是 http/https 地址，已清空");
      url = "";
    } else {
      url = safeHttpUrl(url);
    }

    const archivedRaw = raw.archived;
    const archivedKnown = archivedRaw === undefined || archivedRaw === null || archivedRaw === ""
      || [true, false, 1, 0, "true", "false", "1", "0", "是", "否"].includes(archivedRaw);
    if (!archivedKnown) warn("archived", "归档标记不认识，已按未归档处理");
    const archived = normalizeArchived(archivedRaw);
    let archivedAt = "";
    if (archived) {
      archivedAt = dateField("archivedAt", "归档日期");
    } else if (String(raw.archivedAt ?? "").trim()) {
      warn("archivedAt", "未归档服务带有归档日期，已清空");
    }

    let id = String(raw.id ?? "").trim();
    if (id && normalizeRecordId(id) !== id) {
      warn("id", "id 含不安全字符，已生成新 id");
      id = crypto.randomUUID();
    }
    if (id && seenIds.has(id)) {
      warn("id", "与文件内前面的记录 id 重复，已生成新 id");
      id = crypto.randomUUID();
    }
    if (!id) id = crypto.randomUUID();
    seenIds.add(id);

    const namePlanKey = `${(name || "未命名服务").toLowerCase()}\u0000${plan.toLowerCase()}`;
    if (seenNamePlans.has(namePlanKey)) {
      duplicateWithinFile++;
      warn("name", `与文件内第 ${seenNamePlans.get(namePlanKey)} 行同名同套餐，可能是重复记录`);
    } else {
      seenNamePlans.set(namePlanKey, row);
    }
    if (existingIds.has(id)) {
      duplicateExisting++;
      warn("id", "与现有记录 id 相同：合并导入时将更新该记录，覆盖导入时将替换全部现有服务");
    } else if (existingNamePlans.has(namePlanKey)) {
      duplicateExisting++;
      warn("name", "与现有服务同名同套餐：合并导入时将跳过，覆盖导入时将替换全部现有服务");
    }

    issues.push(...rowIssues);
    const hasError = rowIssues.some((issue) => issue.level === "error");
    previewRows.push({
      row, name: name || "未命名服务", plan,
      totalCredits, remainingCredits, unit: String(raw.unit ?? "").trim() || "credits",
      monthlyCost, currency, expiresAt, archived, category, tags,
      status: hasError ? "error" : rowIssues.length ? "warning" : "ok",
      issueCount: rowIssues.length,
    });
    if (!hasError) {
      items.push({
        id, name: name || "未命名服务", plan,
        totalCredits, remainingCredits,
        unit: String(raw.unit ?? "").trim() || "credits",
        monthlyCost, currency, expiresAt, renewalCycle, lastRenewedAt,
        category, tags,
        url, notes: String(raw.notes ?? ""), archived, archivedAt,
      });
    }
  });

  return {
    items, previewRows, issues,
    total: rows.length,
    importable: items.length,
    skipped: rows.length - items.length,
    duplicateWithinFile, duplicateExisting,
    archivedCount: items.filter((item) => item.archived).length,
    currencies: [...new Set(items.map((item) => item.currency))].sort(),
  };
}

function fatalImportPreview(kind, format, message) {
  return {
    kind, format, ok: false, canImport: false, fatalError: message,
    total: 0, importable: 0, skipped: 0,
    issues: [importIssue(0, "error", "", message)],
    errorCount: 1, warningCount: 0,
    items: [], previewRows: [], unknownFields: [],
    duplicateWithinFile: 0, duplicateExisting: 0,
  };
}

// 服务导入预览：format 可为 "json" / "csv"，或用 filename 后缀判断；
// 都没给时按 JSON 解析。文件级问题（解析失败、格式不对、没有可导入记录）
// 不抛错，而是返回 canImport=false 与原因，供界面展示校验报告。
export function previewServiceImport(text, { format = "", filename = "", existingItems = [] } = {}) {
  const resolvedFormat = format || (String(filename).toLowerCase().endsWith(".csv") ? "csv" : "json");
  let rows;
  const fileIssues = [];
  let unknownFields = [];

  if (resolvedFormat === "csv") {
    const table = parseCsvTable(text);
    if (!table.headers.includes("name")) {
      return fatalImportPreview("services", "csv", "CSV 缺少 name 列，无法导入");
    }
    const duplicateHeaders = table.headers.filter((header, index) => header && table.headers.indexOf(header) !== index);
    if (duplicateHeaders.length) {
      fileIssues.push(importIssue(0, "warning", "", `CSV 有重复列（${[...new Set(duplicateHeaders)].join("、")}），后面的列会覆盖前面的列`));
    }
    unknownFields = table.headers.filter((header) => header && !SERVICE_IMPORT_FIELDS.includes(header));
    if (unknownFields.length) {
      fileIssues.push(importIssue(0, "warning", "", `CSV 有不认识的列（${unknownFields.join("、")}），导入时会忽略这些列`));
    }
    const missingColumns = ["plan", "totalCredits", "remainingCredits", "monthlyCost", "expiresAt"]
      .filter((field) => !table.headers.includes(field));
    if (missingColumns.length) {
      fileIssues.push(importIssue(0, "warning", "", `CSV 缺少列（${missingColumns.join("、")}），对应字段将按默认值导入`));
    }
    table.cellCounts.forEach((count, index) => {
      if (count > table.headers.length) {
        fileIssues.push(importIssue(index + 1, "warning", "", "这一行的列数多于表头，多出的内容已忽略"));
      } else if (count < table.headers.length) {
        fileIssues.push(importIssue(index + 1, "warning", "", "这一行的列数少于表头，缺少的字段按默认值导入"));
      }
    });
    rows = table.records;
  } else {
    let data;
    try {
      data = JSON.parse(stripBom(text));
    } catch {
      return fatalImportPreview("services", "json", "文件不是有效的 JSON，无法导入");
    }
    rows = Array.isArray(data) ? data : data?.items;
    if (!Array.isArray(rows)) {
      return fatalImportPreview("services", "json", "导入文件格式不正确：应为服务数组，或包含 items 数组的对象");
    }
    unknownFields = [...new Set(rows.flatMap((row) => isPlainObject(row)
      ? Object.keys(row).filter((key) => !SERVICE_IMPORT_FIELDS.includes(key)) : []))];
    if (unknownFields.length) {
      fileIssues.push(importIssue(0, "warning", "", `文件有不认识的字段（${unknownFields.join("、")}），导入时会忽略这些字段`));
    }
  }

  const analyzed = analyzeServiceRows(rows, existingItems);
  const issues = [...fileIssues, ...analyzed.issues];
  const canImport = analyzed.importable > 0;
  if (!canImport) {
    issues.push(importIssue(0, "error", "", rows.length
      ? "没有可导入的服务记录（全部行都有错误），已阻止导入以免覆盖现有数据"
      : "文件里没有服务记录，已阻止导入以免覆盖清空现有数据"));
  }
  return {
    kind: "services", format: resolvedFormat,
    ok: canImport, canImport, fatalError: canImport ? "" : issues[issues.length - 1].message,
    existingCount: existingItems.length,
    ...analyzed,
    unknownFields, issues, ...summarizeImportIssues(issues),
  };
}

// 合并导入：同 id 更新原记录（保持位置），同名同套餐跳过，其余追加到末尾。
export function mergeImportedItems(existingItems = [], importedItems = []) {
  const items = [...existingItems];
  const byId = new Map(items.map((item, index) => [String(item?.id || ""), index]));
  const namePlanKey = (item) => `${String(item?.name || "").trim().toLowerCase()}\u0000${String(item?.plan || "").trim().toLowerCase()}`;
  const seenNamePlans = new Set(items.map(namePlanKey));
  let added = 0, updated = 0, skippedDuplicates = 0;
  for (const imported of importedItems) {
    const existingIndex = byId.get(String(imported.id || ""));
    if (existingIndex !== undefined && imported.id) {
      seenNamePlans.delete(namePlanKey(items[existingIndex]));
      items[existingIndex] = imported;
      seenNamePlans.add(namePlanKey(imported));
      updated++;
    } else if (seenNamePlans.has(namePlanKey(imported))) {
      skippedDuplicates++;
    } else {
      byId.set(String(imported.id || ""), items.length);
      seenNamePlans.add(namePlanKey(imported));
      items.push(imported);
      added++;
    }
  }
  return { items, added, updated, skippedDuplicates };
}

// Prompt / Skill 模板导入预览，规则与服务导入一致。
export function previewTemplatesImport(text, { existingTemplates = [] } = {}) {
  let data;
  try {
    data = JSON.parse(stripBom(text));
  } catch {
    return fatalImportPreview("templates", "json", "文件不是有效的 JSON，无法导入");
  }
  const rows = Array.isArray(data) ? data : data?.templates;
  if (!Array.isArray(rows)) {
    return fatalImportPreview("templates", "json", "模板文件格式不正确：应为模板数组，或包含 templates 数组的对象");
  }
  const issues = [];
  const unknownFields = [...new Set(rows.flatMap((row) => isPlainObject(row)
    ? Object.keys(row).filter((key) => !TEMPLATE_IMPORT_FIELDS.includes(key)) : []))];
  if (unknownFields.length) {
    issues.push(importIssue(0, "warning", "", `文件有不认识的字段（${unknownFields.join("、")}），导入时会忽略这些字段`));
  }
  const existingKeys = new Set(existingTemplates.map((template) =>
    `${String(template?.title || "").trim().toLowerCase()}\u0000${String(template?.category || "").trim().toLowerCase()}`));
  const existingIds = new Set(existingTemplates.map((template) => String(template?.id || "")).filter(Boolean));
  const seenKeys = new Map();
  const seenIds = new Set();
  const templates = [];
  const previewRows = [];
  let duplicateWithinFile = 0, duplicateExisting = 0;

  rows.forEach((raw, index) => {
    const row = index + 1;
    if (!isPlainObject(raw)) {
      issues.push(importIssue(row, "error", "", "不是有效的模板记录（应为对象），已跳过"));
      previewRows.push({ row, name: "（无效记录）", plan: "", status: "error", issueCount: 1 });
      return;
    }
    const rowIssues = [];
    const title = String(raw.title ?? "").trim();
    if (!title) rowIssues.push(importIssue(row, "warning", "title", "模板标题为空，已填为「未命名模板」"));
    if (!String(raw.content ?? "").trim()) {
      rowIssues.push(importIssue(row, "warning", "content", "模板内容为空，导入后需要补上内容才能使用"));
    }
    let id = String(raw.id ?? "").trim();
    if (id && normalizeRecordId(id) !== id) {
      rowIssues.push(importIssue(row, "warning", "id", "id 含不安全字符，已生成新 id"));
      id = crypto.randomUUID();
    }
    if (id && seenIds.has(id)) {
      rowIssues.push(importIssue(row, "warning", "id", "与文件内前面的记录 id 重复，已生成新 id"));
      id = crypto.randomUUID();
    }
    if (!id) id = crypto.randomUUID();
    seenIds.add(id);
    const template = normalizeTemplate({ ...raw, id, title: title || "未命名模板" });
    const key = `${template.title.toLowerCase()}\u0000${template.category.toLowerCase()}`;
    if (seenKeys.has(key)) {
      duplicateWithinFile++;
      rowIssues.push(importIssue(row, "warning", "title", `与文件内第 ${seenKeys.get(key)} 行同标题同分类，可能是重复模板`));
    } else {
      seenKeys.set(key, row);
    }
    if (existingIds.has(id)) {
      duplicateExisting++;
      rowIssues.push(importIssue(row, "warning", "id", "与现有模板 id 相同：合并导入时将更新该模板，覆盖导入时将替换全部现有模板"));
    } else if (existingKeys.has(key)) {
      duplicateExisting++;
      rowIssues.push(importIssue(row, "warning", "title", "与现有模板同标题同分类：合并导入时将跳过，覆盖导入时将替换全部现有模板"));
    }
    issues.push(...rowIssues);
    templates.push(template);
    previewRows.push({
      row, name: template.title, plan: template.category,
      status: rowIssues.length ? "warning" : "ok", issueCount: rowIssues.length,
    });
  });

  const canImport = templates.length > 0;
  if (!canImport) {
    issues.push(importIssue(0, "error", "", rows.length
      ? "没有可导入的模板（全部行都有错误），已阻止导入以免覆盖现有模板"
      : "文件里没有模板，已阻止导入以免覆盖清空现有模板"));
  }
  return {
    kind: "templates", format: "json",
    ok: canImport, canImport, fatalError: canImport ? "" : issues[issues.length - 1].message,
    total: rows.length, importable: templates.length, skipped: rows.length - templates.length,
    existingCount: existingTemplates.length,
    unknownFields, issues, ...summarizeImportIssues(issues),
    items: templates, templates, previewRows, duplicateWithinFile, duplicateExisting,
  };
}

// 模板合并导入：同 id 更新，同标题同分类跳过，其余追加。
export function mergeImportedTemplates(existingTemplates = [], importedTemplates = []) {
  const templates = [...existingTemplates];
  const byId = new Map(templates.map((template, index) => [String(template?.id || ""), index]));
  const keyOf = (template) => `${String(template?.title || "").trim().toLowerCase()}\u0000${String(template?.category || "").trim().toLowerCase()}`;
  const seenKeys = new Set(templates.map(keyOf));
  let added = 0, updated = 0, skippedDuplicates = 0;
  for (const imported of importedTemplates) {
    const existingIndex = byId.get(String(imported.id || ""));
    if (existingIndex !== undefined && imported.id) {
      seenKeys.delete(keyOf(templates[existingIndex]));
      templates[existingIndex] = imported;
      seenKeys.add(keyOf(imported));
      updated++;
    } else if (seenKeys.has(keyOf(imported))) {
      skippedDuplicates++;
    } else {
      byId.set(String(imported.id || ""), templates.length);
      seenKeys.add(keyOf(imported));
      templates.push(imported);
      added++;
    }
  }
  return { templates, added, updated, skippedDuplicates };
}

const BACKUP_SECTIONS = [
  ["items", "服务"], ["skills", "Skills 收藏"], ["templates", "Prompt / Skill 模板"],
  ["usage", "模型用量记录"], ["modelPrices", "模型价格预设"], ["statusPages", "状态页收藏"],
];

// 全量备份导入预览：逐区统计数量、校验服务行与其余分区的记录形态，
// 返回可直接应用的清理后 data（形态与 parseBackup 一致）。完全为空的
// 备份禁止恢复，避免误覆盖清空全部本地数据。
export function previewBackupImport(text, { existingItems = [], existingCounts = {} } = {}) {
  let data;
  try {
    data = JSON.parse(stripBom(text));
  } catch {
    return { ...fatalImportPreview("backup", "json", "文件不是有效的 JSON，无法导入"), sections: [], data: null };
  }
  if (!isPlainObject(data)) {
    return { ...fatalImportPreview("backup", "json", "备份文件格式不正确：应为包含各分区数组的对象"), sections: [], data: null };
  }
  const issues = [];
  if (data.app !== undefined && data.app !== "quota-watch") {
    issues.push(importIssue(0, "warning", "app", "文件标记的应用不是 QuotaWatch，请确认选对了备份文件"));
  }
  const knownTopLevel = ["app", "version", "appVersion", "exportedAt", "budget", "sortOption", "language", "theme", "backupReminder",
    ...BACKUP_SECTIONS.map(([key]) => key)];
  const unknownFields = Object.keys(data).filter((key) => !knownTopLevel.includes(key));
  if (unknownFields.length) {
    issues.push(importIssue(0, "warning", "", `备份有不认识的顶层字段（${unknownFields.join("、")}），恢复时会忽略`));
  }
  if (data.sortOption !== undefined && !SORT_OPTIONS.some((option) => option.id === data.sortOption)) {
    issues.push(importIssue(0, "warning", "sortOption", "备份里的排序偏好不认识，恢复后将使用默认的紧急程度排序"));
  }
  if (data.language !== undefined && !SUPPORTED_LANGUAGES.some((entry) => entry.id === data.language)) {
    issues.push(importIssue(0, "warning", "language", "备份里的界面语言不认识，恢复后将使用默认中文界面"));
  }
  if (data.theme !== undefined && !THEME_OPTIONS.some((entry) => entry.id === data.theme)) {
    issues.push(importIssue(0, "warning", "theme", "备份里的界面主题不认识，恢复后将跟随系统"));
  }
  if (data.budget !== undefined && data.budget !== null && !isPlainObject(data.budget)) {
    issues.push(importIssue(0, "warning", "budget", "备份里的预算设置格式不正确，恢复时将保留当前预算设置"));
  }
  if (data.backupReminder !== undefined && data.backupReminder !== null && !isPlainObject(data.backupReminder)) {
    issues.push(importIssue(0, "warning", "backupReminder", "备份里的备份提醒设置格式不正确，恢复时将保留当前提醒设置"));
  } else if (isPlainObject(data.backupReminder)
    && data.backupReminder.intervalDays !== undefined
    && !BACKUP_REMINDER_INTERVAL_OPTIONS.includes(Number(data.backupReminder.intervalDays))) {
    issues.push(importIssue(0, "warning", "backupReminder", "备份里的备份提醒周期不认识，恢复后将使用默认的每 30 天提醒"));
  }

  const sections = [];
  const cleaned = {};
  let total = 0, importable = 0;
  for (const [key, label] of BACKUP_SECTIONS) {
    const rawSection = data[key];
    if (rawSection !== undefined && !Array.isArray(rawSection)) {
      issues.push(importIssue(0, "error", key, `备份字段 ${key}（${label}）不是数组，该分区已跳过、恢复后将为空`));
      sections.push({ key, label, total: 0, importable: 0, skipped: 0, existing: existingCounts[key] || 0 });
      cleaned[key] = [];
      continue;
    }
    const rows = rawSection || [];
    total += rows.length;
    if (key === "items") {
      const analyzed = analyzeServiceRows(rows, existingItems);
      issues.push(...analyzed.issues.map((issue) => ({
        ...issue, message: `服务${issue.row ? `第 ${issue.row} 行` : ""}：${issue.message}`,
      })));
      cleaned.items = analyzed.items;
      importable += analyzed.importable;
      sections.push({
        key, label, total: analyzed.total, importable: analyzed.importable,
        skipped: analyzed.skipped, existing: existingCounts[key] ?? existingItems.length,
      });
      continue;
    }
    const validRows = [];
    rows.forEach((raw, index) => {
      if (!isPlainObject(raw)) {
        issues.push(importIssue(index + 1, "error", key, `${label}第 ${index + 1} 条不是有效记录（应为对象），已跳过`));
        return;
      }
      if (key === "skills" && !String(raw.name ?? "").trim()) {
        issues.push(importIssue(index + 1, "warning", key, `Skills 收藏第 ${index + 1} 条名称为空，已填为「未命名 Skill」`));
      }
      if (key === "templates" && !String(raw.content ?? "").trim()) {
        issues.push(importIssue(index + 1, "warning", key, `Prompt / Skill 模板第 ${index + 1} 条内容为空`));
      }
      if (key === "usage" && raw.date && !isValidDateString(raw.date)) {
        issues.push(importIssue(index + 1, "warning", key, `模型用量记录第 ${index + 1} 条日期不是有效的 YYYY-MM-DD，年度统计会忽略它`));
      }
      if (key === "statusPages" && String(raw.url ?? "").trim() && !safeHttpUrl(raw.url)) {
        issues.push(importIssue(index + 1, "warning", key, `状态页收藏第 ${index + 1} 条链接不是 http/https 地址，已清空`));
        validRows.push({ ...raw, url: "" });
        return;
      }
      validRows.push(raw);
    });
    const normalizers = {
      skills: normalizeSkill, templates: normalizeTemplate, usage: normalizeUsage,
      modelPrices: normalizeModelPrice, statusPages: normalizeStatusPage,
    };
    cleaned[key] = validRows.map(normalizers[key]);
    importable += cleaned[key].length;
    sections.push({
      key, label, total: rows.length, importable: cleaned[key].length,
      skipped: rows.length - cleaned[key].length, existing: existingCounts[key] || 0,
    });
  }

  const hasBudget = isPlainObject(data.budget);
  const canImport = importable > 0;
  if (!canImport) {
    issues.push(importIssue(0, "error", "", "备份里没有可恢复的记录，已阻止恢复以免覆盖清空全部本地数据"));
  }
  return {
    kind: "backup", format: "json",
    ok: canImport, canImport, fatalError: canImport ? "" : issues[issues.length - 1].message,
    total, importable, skipped: total - importable,
    exportedAt: String(data.exportedAt || ""), backupVersion: data.version ?? "",
    backupAppVersion: /^\d+\.\d+\.\d+$/.test(String(data.appVersion || "")) ? String(data.appVersion) : "",
    hasBudget, sections, unknownFields,
    issues, ...summarizeImportIssues(issues),
    items: cleaned.items || [], previewRows: [],
    duplicateWithinFile: 0, duplicateExisting: 0,
    data: canImport ? {
      items: cleaned.items || [], skills: cleaned.skills || [], templates: cleaned.templates || [],
      usage: cleaned.usage || [], modelPrices: cleaned.modelPrices || [],
      statusPages: cleaned.statusPages || [],
      budget: hasBudget ? normalizeBudgetSettings(data.budget) : null,
      sortOption: normalizeSortOption(data.sortOption),
      language: normalizeLanguage(data.language),
      theme: normalizeTheme(data.theme),
      // 旧备份无提醒设置时为 null，恢复时保留当前设置。
      backupReminder: isPlainObject(data.backupReminder)
        ? normalizeBackupReminderSettings(data.backupReminder)
        : null,
    } : null,
  };
}

// 把导入预览整理成可复制 / 下载的 Markdown 校验报告。
export function buildImportPreviewMarkdown(preview, { filename = "", now = new Date() } = {}) {
  const titles = { services: "服务导入", templates: "模板导入", backup: "全量备份恢复" };
  const escapeCell = (value) => String(value ?? "").replaceAll("|", "\\|").replaceAll("\n", " ");
  const lines = [
    `# QuotaWatch ${titles[preview.kind] || "导入"}预览与校验报告`, "",
    `- 生成时间：${now.toISOString().slice(0, 10)}`,
    ...(filename ? [`- 文件：${filename}`] : []),
    `- 格式：${String(preview.format || "json").toUpperCase()}`,
    ...(preview.kind === "backup" && preview.exportedAt ? [`- 备份导出时间：${preview.exportedAt}`] : []),
    ...(preview.kind === "backup" && preview.backupAppVersion ? [`- 备份应用版本：QuotaWatch v${preview.backupAppVersion}`] : []),
    `- 记录总数：${preview.total}，可导入：${preview.importable}，跳过（错误）：${preview.skipped}`,
    `- 校验问题：错误 ${preview.errorCount} 条，警告 ${preview.warningCount} 条`,
    ...(preview.kind !== "backup" ? [
      `- 与现有数据重复：${preview.duplicateExisting || 0} 条；文件内重复：${preview.duplicateWithinFile || 0} 条`,
    ] : []),
    `- 结论：${preview.canImport
      ? "可以导入。错误行将被跳过，警告行将按报告说明自动修正后导入。"
      : `不能导入。${preview.fatalError || ""}`}`,
    "",
  ];
  if (preview.kind === "backup" && preview.sections?.length) {
    lines.push("## 各分区数量", "",
      "| 分区 | 备份中 | 可恢复 | 跳过 | 当前本地 |", "| --- | ---: | ---: | ---: | ---: |",
      ...preview.sections.map((section) =>
        `| ${section.label} | ${section.total} | ${section.importable} | ${section.skipped} | ${section.existing} |`),
      "", `- 预算设置：${preview.hasBudget ? "备份中包含，恢复时将覆盖当前预算" : "备份中没有，恢复时保留当前预算"}`, "");
  }
  if (preview.previewRows?.length) {
    lines.push("## 记录预览", "",
      "| 行 | 名称 | 套餐 / 分类 | 状态 | 问题数 |", "| ---: | --- | --- | --- | ---: |",
      ...preview.previewRows.map((row) =>
        `| ${row.row} | ${escapeCell(row.name)} | ${escapeCell(row.plan || "—")} | ${{ ok: "正常", warning: "警告（自动修正）", error: "错误（跳过）" }[row.status] || row.status} | ${row.issueCount} |`),
      "");
  }
  lines.push("## 校验问题", "");
  if (preview.issues?.length) {
    lines.push(...preview.issues.map((issue) =>
      `- [${issue.level === "error" ? "错误" : "警告"}]${issue.row ? ` 第 ${issue.row} 行` : " 文件级"}${issue.field ? ` · ${issue.field}` : ""}：${issue.message}`));
  } else {
    lines.push("- 没有发现问题，全部记录可直接导入。");
  }
  lines.push("", "说明：报告只记录字段名与问题说明，不包含未知字段的值，避免把文件里可能混入的 API Key 等敏感内容带进报告。", "");
  return lines.join("\n");
}

// ===== 第 11 次定时迭代：英文界面切换 =====
// 界面语言只存本地（并随全量备份导出）；默认中文与既有界面完全一致。
// 翻译只作用于界面文案：用户填写的服务名、备注、模板内容与导出报告
// 保持原文，不做机器翻译。未知语言值回退中文，旧备份无字段同样回退。
export const LANGUAGE_KEY = "quota-watch:language:v1";
export const SUPPORTED_LANGUAGES = Object.freeze([
  Object.freeze({ id: "zh-CN", label: "中文" }),
  Object.freeze({ id: "en", label: "English" }),
]);

export function normalizeLanguage(value) {
  const raw = String(value || "").trim().toLowerCase().replace("_", "-");
  if (raw === "en" || raw.startsWith("en-")) return "en";
  if (raw === "zh" || raw.startsWith("zh-")) return "zh-CN";
  return "zh-CN";
}

// 界面文案字典（中文原文 → 英文）。静态 HTML 与动态渲染共用同一份，
// 避免两处文案漂移；查不到的文案原样保留，绝不猜测翻译用户内容。
export const UI_TRANSLATIONS = Object.freeze({
  "QuotaWatch · AI 额度到期管家": "QuotaWatch · AI Quota Expiry Tracker",
  "把 Qoder、OpenRouter、Manus 等 AI 工具的额度、月费和到期日放在一处，别让付费额度悄悄过期。": "Keep quotas, monthly costs, and expiry dates for Qoder, OpenRouter, Manus, and other AI tools in one place, so paid credits never expire unnoticed.",
  "开启到期通知": "Enable expiry notifications",
  "界面主题": "Interface theme",
  "跟随系统": "System",
  "浅色": "Light",
  "深色": "Dark",
  "主题：跟随系统": "Theme: System",
  "主题：浅色": "Theme: Light",
  "主题：深色": "Theme: Dark",
  "导出 JSON": "Export JSON",
  "导出 CSV": "Export CSV",
  "导入 JSON/CSV": "Import JSON/CSV",
  "导入预览与校验报告": "Import preview & validation report",
  "服务导入预览与校验报告": "Service import preview & validation report",
  "模板导入预览与校验报告": "Template import preview & validation report",
  "全量备份恢复预览与校验报告": "Full backup restore preview & validation report",
  "导入前先校验：错误行会跳过，警告行按报告说明自动修正后导入；没有可导入记录时禁止导入，避免选错文件覆盖现有数据。报告只记录字段名与问题说明，不包含未知字段的值。": "Files are validated before import: rows with errors are skipped, rows with warnings are auto-fixed as described, and import is blocked when nothing is importable so the wrong file cannot overwrite your data. Reports record field names and issues only, never values of unknown fields.",
  "覆盖导入": "Replace import",
  "合并导入": "Merge import",
  "取消": "Cancel",
  "复制校验报告": "Copy validation report",
  "下载校验报告 Markdown": "Download validation report (Markdown)",
  "确认恢复（覆盖全部）": "Restore (replace everything)",
  "统计": "Statistics",
  "服务（未归档）": "Services (active)",
  "14 天内到期": "Expiring within 14 days",
  "3 天内到期": "Expiring within 3 days",
  "已过期": "Expired",
  "人民币月费合计": "Total monthly cost (CNY)",
  "添加服务": "Add service",
  "填入示例": "Fill in sample data",
  "快速添加：": "Quick add:",
  "服务预设模板": "Service presets",
  "服务名称*": "Service name*",
  "套餐": "Plan",
  "总额度": "Total credits",
  "剩余额度": "Remaining credits",
  "单位": "Unit",
  "月费": "Monthly cost",
  "币种": "Currency",
  "到期日期": "Expiry date",
  "续费周期": "Renewal cycle",
  "不续费 / 一次性": "No renewal / one-off",
  "每周": "Weekly",
  "每月": "Monthly",
  "每季": "Quarterly",
  "每半年": "Every 6 months",
  "每年": "Yearly",
  "官网链接": "Website URL",
  "备注": "Notes",
  "保存": "Save",
  "清空": "Clear",
  "全部状态（未归档）": "All statuses (active)",
  "正常": "OK",
  "已归档": "Archived",
  "全部（含已归档）": "All (including archived)",
  "搜索服务或套餐…": "Search services or plans…",
  "搜索服务、套餐、分类或标签…": "Search services, plans, categories, or tags…",
  "分类（可自填）": "Category (custom allowed)",
  "标签（逗号分隔）": "Tags (comma-separated)",
  "例如 编程工具": "e.g. Coding tools",
  "例如 编程, 订阅": "e.g. coding, subscription",
  "未分类": "Uncategorized",
  "全部分类": "All categories",
  "全部标签": "All tags",
  "按分类筛选": "Filter by category",
  "按标签筛选": "Filter by tag",
  "批量编辑": "Bulk edit",
  "全选当前列表": "Select visible",
  "取消选择": "Clear selection",
  "批量设分类（留空不改）": "Set category in bulk (empty = no change)",
  "清空分类": "Clear category",
  "批量添加标签": "Add tags in bulk",
  "批量移除标签": "Remove tags in bulk",
  "批量续费周期（不改）": "Bulk renewal cycle (no change)",
  "应用批量编辑": "Apply bulk edit",
  "批量归档": "Archive selected",
  "批量恢复": "Restore selected",
  "批量删除": "Delete selected",
  "分类、标签与批量编辑": "Categories, tags & bulk edit",
  "数据备份提醒": "Data backup reminder",
  "立即导出全量备份": "Export full backup now",
  "延后 7 天提醒": "Snooze for 7 days",
  "备份提醒设置": "Backup reminder settings",
  "启用备份提醒": "Enable backup reminders",
  "提醒周期": "Reminder interval",
  "每 7 天": "Every 7 days",
  "每 14 天": "Every 14 days",
  "每 30 天": "Every 30 days",
  "每 60 天": "Every 60 days",
  "每 90 天": "Every 90 days",
  "标记为已备份": "Mark as backed up",
  "上次全量备份": "Last full backup",
  "从未导出": "Never exported",
  "当前记录": "Current records",
  "数据变化": "Data changes",
  "自上次备份后已变化": "Changed since last backup",
  "与上次备份一致": "Unchanged since last backup",
  "未知（导出一次后可判断）": "Unknown (export once to enable)",
  "提醒状态": "Reminder status",
  "数据只存在当前浏览器里，清除浏览器数据或换设备都会丢失。按周期导出全量备份 JSON 并存到别处；只有全量备份计入提醒，单独导出服务 JSON/CSV 不计。数据与上次备份一致时不会重复催你导出。": "Your data lives only in this browser; clearing browser data or switching devices will lose it. Export a full backup JSON on schedule and keep it elsewhere. Only full backups count toward the reminder; service-only JSON/CSV exports do not. You will not be nagged to re-export when nothing has changed since the last backup.",
  "确认你已经在别处保存了当前数据的全量备份？标记后将按当前数据重新计算提醒周期。": "Confirm you have already saved a full backup of the current data elsewhere? Marking it will restart the reminder cycle from the current data.",
  "选择服务": "Select service",
  "在服务卡片上勾选后，可一次修改多个服务的分类、标签与续费周期，或批量归档 / 恢复 / 删除。批量设分类留空表示不改分类；要清空分类请点「清空分类」。": "Select services on their cards to change category, tags, and renewal cycle for many at once, or archive / restore / delete them in bulk. Leaving the bulk category empty keeps categories unchanged; use “Clear category” to remove them.",
  "请先勾选要批量编辑的服务。": "Select the services to edit in bulk first.",
  "请先填写要批量修改的分类、标签或续费周期。": "Enter a category, tags, or renewal cycle to apply in bulk first.",
  "没有变化：所选服务已经是目标状态。": "No changes: the selected services already match the target state.",
  "按状态筛选": "Filter by status",
  "服务排序方式": "Service sort order",
  "排序方式（月费按金额排序，不做汇率换算；无到期日的服务在到期日排序中排最后）": "Sort order (monthly cost sorts by amount without currency conversion; services without an expiry date sort last in expiry sorts)",
  "例如 Qoder": "e.g. Qoder",
  "例如 Pro": "e.g. Pro",
  "例如：额度只适用于 Bot 任务": "e.g. credits only apply to Bot tasks",
  "未填写套餐": "No plan specified",
  "归档日期": "Archived on",
  "一键续期": "Renew now",
  "复制": "Duplicate",
  "恢复": "Restore",
  "归档": "Archive",
  "编辑": "Edit",
  "删除": "Delete",
  "官网": "Website",
  "无到期日": "No expiry date",
  "还没有已归档的服务。停订或不再使用的服务可以归档收起，记录保留、不计入统计。": "No archived services yet. Archive cancelled or unused services to tuck them away; records are kept and excluded from statistics.",
  "还没有符合条件的服务。添加第一条，或点击“填入示例”看看效果。": "No matching services yet. Add your first one, or click “Fill in sample data” to see how it looks.",
  "Skills 收藏夹": "Skills collection",
  "来源、用途、标签与安装命令": "Source, purpose, tags, and install command",
  "Skill 名称*": "Skill name*",
  "来源链接": "Source URL",
  "用途": "Purpose",
  "标签": "Tags",
  "安装命令": "Install command",
  "当前版本": "Current version",
  "最新版本（检查后填）": "Latest version (after checking)",
  "上次检查日期": "Last checked",
  "检查间隔（天）": "Check interval (days)",
  "保存 Skill": "Save Skill",
  "搜索 Skill、用途或标签…": "Search Skills, purposes, or tags…",
  "例如 photo-retouch-pro": "e.g. photo-retouch-pro",
  "例如 人像精修": "e.g. portrait retouching",
  "图片, 美颜": "images, retouching",
  "例如 npx skills add owner/repo": "e.g. npx skills add owner/repo",
  "例如 1.2.0": "e.g. 1.2.0",
  "例如 1.3.0": "e.g. 1.3.0",
  "Skill 更新检查清单": "Skill update checklist",
  "本地清单 · 不联网抓版本，到来源页核对后填最新版本": "Local checklist · versions are not fetched online; check the source page and enter the latest version",
  "按「有更新 → 已逾期 → 从未检查 → 7 天内到期 → 正常」排序。打开来源核对版本后，在对应 Skill 下填入最新版本并点「标记已检查」；有新版本时可复制按安装方式推导的更新命令，升级完点「已更新到最新版」对齐版本。": "Sorted by: update available → overdue → never checked → due within 7 days → OK. After checking the source, enter the latest version under the Skill and click “Mark as checked”; copy the derived update command when a new version exists, then click “Updated to latest” after upgrading.",
  "全部 Skill": "All Skills",
  "只看有更新": "Updates only",
  "只看待检查（逾期 / 从未检查 / 7 天内到期）": "Due for check only (overdue / never checked / due within 7 days)",
  "只看正常": "OK only",
  "复制 Markdown 清单": "Copy Markdown checklist",
  "下载 Markdown 清单": "Download Markdown checklist",
  "收藏 Skill": "Saved Skills",
  "有新版本": "Update available",
  "待检查": "Due for check",
  "正常 / 已最新": "OK / up to date",
  "标记已检查": "Mark as checked",
  "已更新到最新版": "Updated to latest",
  "复制更新命令": "Copy update command",
  "打开来源核对": "Open source to check",
  "复制安装命令": "Copy install command",
  "来源": "Source",
  "还没有收藏 Skill。": "No Skills saved yet.",
  "大模型调用成本计算器": "LLM API cost calculator",
  "单价按每 100 万 Token": "Prices per 1M tokens",
  "模型": "Model",
  "输入 Token": "Input tokens",
  "输出 Token": "Output tokens",
  "缓存 Token": "Cached tokens",
  "输入单价": "Input price",
  "输出单价": "Output price",
  "缓存单价": "Cached price",
  "每日请求数": "Requests per day",
  "每月天数": "Days per month",
  "单次成本": "Cost per request",
  "每日成本": "Daily cost",
  "月度成本": "Monthly cost",
  "单次总 Token": "Total tokens per request",
  "例如 gpt-5 / Muse / DeepSeek": "e.g. gpt-5 / Muse / DeepSeek",
  "Prompt / Skill 模板库": "Prompt / Skill template library",
  "导出模板": "Export templates",
  "导入模板": "Import templates",
  "标题*": "Title*",
  "分类": "Category",
  "模板内容*": "Template content*",
  "保存模板": "Save template",
  "搜索模板…": "Search templates…",
  "例如 代码审查": "e.g. code review",
  "编程, 审查": "coding, review",
  "把常用 Prompt 或 Skill 调用模板放在这里": "Put frequently used Prompt or Skill templates here",
  "模型调用用量记录": "Model usage records",
  "按模型汇总请求、Token 与成本": "Requests, tokens, and cost grouped by model",
  "日期": "Date",
  "模型*": "Model*",
  "请求数": "Requests",
  "成本": "Cost",
  "添加用量": "Add usage",
  "例如 openrouter/model": "e.g. openrouter/model",
  "OpenRouter 余额与模型信息": "OpenRouter balance & model info",
  "默认关闭 · Key 仅本次查询使用，不保存": "Off by default · key is used for this query only and never saved",
  "启用后才会联网：API Key 只发送给 openrouter.ai 查询余额与 Key 用量，不写入浏览器存储、导出或备份；刷新页面即消失。账户余额接口按官方文档可能需要 Management Key，普通 Key 查不到余额时仍会显示 Key 用量。模型列表为公开接口，无需 Key。": "Network access happens only after enabling: the API key is sent only to openrouter.ai to query balance and key usage, and is never written to browser storage, exports, or backups; it disappears on refresh. Per the official docs, the account balance endpoint may require a Management Key; with a regular key, key usage is still shown. The model list is a public endpoint and needs no key.",
  "启用查询": "Enable queries",
  "OpenRouter API Key（不保存）": "OpenRouter API key (not saved)",
  "查询余额与 Key 用量": "Query balance & key usage",
  "查询模型信息": "Query model info",
  "把余额同步到服务记录": "Sync balance to service record",
  "清除 Key": "Clear key",
  "搜索已查询到的模型（名称或 ID）…": "Search fetched models (name or ID)…",
  "OpenAI-compatible API 连通性测试": "OpenAI-compatible API connectivity test",
  "默认关闭 · Key 默认不保存，仅本次测试使用": "Off by default · key is not saved and is used for this test only",
  "启用测试": "Enable test",
  "服务预设": "Service preset",
  "自定义": "Custom",
  "通义千问（兼容模式）": "Qwen (compatible mode)",
  "Ollama（本地）": "Ollama (local)",
  "LM Studio（本地）": "LM Studio (local)",
  "模型名": "Model name",
  "测试方式": "Test mode",
  "模型列表（/models，不产生费用）": "Model list (/models, no cost)",
  "对话测试（/chat/completions，少量额度）": "Chat test (/chat/completions, small cost)",
  "API Key（不保存，本地服务可留空）": "API key (not saved; leave empty for local services)",
  "对话测试提示词": "Chat test prompt",
  "开始测试": "Run test",
  "把 Base URL / 模型同步到代码生成器": "Sync Base URL / model to code generator",
  "例如 gpt-4o-mini": "e.g. gpt-4o-mini",
  "模型价格预设库": "Model price presets",
  "单价按每 100 万 Token，可套用到成本计算器": "Prices per 1M tokens; can be applied to the cost calculator",
  "模型名*": "Model name*",
  "保存价格预设": "Save price preset",
  "搜索模型…": "Search models…",
  "Token 估算器": "Token estimator",
  "本地启发式估算，中英文均可": "Local heuristic estimate for Chinese and English text",
  "粘贴文本": "Paste text",
  "把要发送给模型的文本粘贴到这里": "Paste the text you plan to send to the model",
  "填入成本计算器输入 Token": "Use as input tokens in cost calculator",
  "API 请求代码生成器": "API request code generator",
  "API Key 只用占位符，不保存真实 Key": "API key is a placeholder only; real keys are never saved",
  "提示词": "Prompt",
  "Skill 安装命令生成器": "Skill install command generator",
  "生成后可复制或存入 Skills 收藏夹": "Copy the generated command or save it to the Skills collection",
  "工具 / 来源": "Tool / source",
  "npx skills add（GitHub 仓库）": "npx skills add (GitHub repo)",
  "git clone（GitHub 仓库）": "git clone (GitHub repo)",
  "npm 包": "npm package",
  "pip 包": "pip package",
  "uv tool 包": "uv tool package",
  "仓库或包名": "Repository or package name",
  "收藏名称": "Collection name",
  "owner/repo 或包名": "owner/repo or package name",
  "保存到收藏夹时用的名称": "Name used when saving to the collection",
  "MCP 配置生成器": "MCP config generator",
  "本地生成 · 密钥默认占位符，不保存表单内容": "Generated locally · secrets use placeholders by default; form contents are not saved",
  "服务器预设": "Server preset",
  "服务器名称*": "Server name*",
  "传输方式": "Transport",
  "stdio（本地命令）": "stdio (local command)",
  "远程 HTTP": "Remote HTTP",
  "密钥用占位符（推荐）": "Use placeholders for secrets (recommended)",
  "启动命令": "Start command",
  "命令参数（每行一个）": "Command arguments (one per line)",
  "环境变量（每行 KEY=VALUE，密钥默认占位符）": "Environment variables (KEY=VALUE per line; secrets use placeholders)",
  "远程 MCP URL": "Remote MCP URL",
  "请求头（每行 名称: 值，鉴权头默认占位符）": "Headers (Name: value per line; auth headers use placeholders)",
  "下载通用 JSON（mcpServers）": "Download generic JSON (mcpServers)",
  "合并到已有配置": "Merge into existing config",
  "通用 mcpServers（Claude Desktop / Cursor / Cline）": "Generic mcpServers (Claude Desktop / Cursor / Cline)",
  "同名时允许覆盖": "Allow replacing same-name server",
  "粘贴已有配置 JSON": "Paste existing config JSON",
  "合并并生成新配置": "Merge and generate config",
  "复制合并结果": "Copy merged result",
  "下载合并结果": "Download merged result",
  "合并结果": "Merged result",
  "例如 filesystem（字母、数字、-、_）": "e.g. filesystem (letters, digits, -, _)",
  "例如 npx / uvx": "e.g. npx / uvx",
  "合并后的完整配置会出现在这里": "The full merged config will appear here",
  "额度耗尽预测": "Quota exhaustion forecast",
  "按每日消耗估算可用天数": "Estimate remaining days from daily usage",
  "每日消耗": "Daily usage",
  "AI 服务状态页收藏": "AI service status pages",
  "服务异常时先看官方状态页": "Check the official status page first when a service misbehaves",
  "服务名*": "Service name*",
  "状态页链接*": "Status page URL*",
  "保存状态页": "Save status page",
  "搜索状态页…": "Search status pages…",
  "例如 OpenAI": "e.g. OpenAI",
  "例如 API 状态": "e.g. API status",
  "预算告警阈值": "Budget alert threshold",
  "按人民币月费合计判断": "Based on total monthly cost in CNY",
  "月度预算（¥）": "Monthly budget (¥)",
  "告警百分比（%）": "Alert percentage (%)",
  "人民币月费": "Monthly cost (CNY)",
  "月度预算": "Monthly budget",
  "预算使用率": "Budget used",
  "状态": "Status",
  "年度成本与预算统计": "Annual cost & budget",
  "订阅年化 + 当年用量记录 · 按币种统计，不换算汇率": "Annualized subscriptions + this year's usage · grouped by currency, no FX conversion",
  "统计年份": "Year",
  "年度预算": "Annual budget",
  "预算币种": "Budget currency",
  "复制年度成本 Markdown": "Copy annual cost Markdown",
  "下载年度成本 Markdown": "Download annual cost Markdown",
  "订阅年化（月费 × 12）": "Annualized subscriptions (monthly × 12)",
  "月均 / 日均": "Monthly / daily average",
  "预算剩余": "Budget remaining",
  "剩余月份月均可用": "Monthly allowance for remaining months",
  "预算状态": "Budget status",
  "有记录月份用量月均": "Average usage in active months",
  "未设置": "Not set",
  "全量备份与恢复": "Full backup & restore",
  "服务、Skills、模板、用量、价格、状态页与预算": "Services, Skills, templates, usage, prices, status pages, and budget",
  "导出全量备份 JSON": "Export full backup JSON",
  "导入全量备份": "Import full backup",
  "Markdown 报告导出": "Markdown report export",
  "报告导出": "Report export",
  "按 Ctrl/Cmd+K 可打开命令面板快速跳转": "Press Ctrl/Cmd+K to open the command palette",
  "下载 Markdown 报告": "Download Markdown report",
  "复制 Markdown 报告": "Copy Markdown report",
  "打印友好的额度与用量报告：本地生成概览、服务额度表与模型用量汇总，打印时只输出报告（也可另存为 PDF）；备注默认不包含。": "Print-friendly quota & usage report: locally generates an overview, service quota table, and model usage summary; printing outputs only the report (or save as PDF). Notes are excluded by default.",
  "用量范围": "Usage range",
  "本月": "This month",
  "近 30 天": "Last 30 days",
  "今年": "This year",
  "全部记录": "All records",
  "包含服务备注": "Include service notes",
  "预览打印报告": "Preview print report",
  "隐藏打印预览": "Hide print preview",
  "打印 / 另存为 PDF": "Print / Save as PDF",
  "打印额度与用量报告": "Print quota & usage report",
  "已打开浏览器打印，可选择打印机或另存为 PDF。": "Browser print dialog opened; choose a printer or save as PDF.",
  "打开命令面板（Ctrl/Cmd+K）": "Open command palette (Ctrl/Cmd+K)",
  "命令面板": "Command palette",
  "搜索板块或动作，↑↓ 选择，Enter 执行，Esc 关闭": "Search sections or actions; ↑↓ to select, Enter to run, Esc to close",
  "没有匹配的命令。": "No matching commands.",
  "数据保存在后端 SQLite 数据库中，多设备打开同一后端即可同步。API Key 查询仍由浏览器直连，不经后端。": "Data is stored in the backend SQLite database and syncs across devices using the same backend. API-key lookups still go directly from the browser, never through the backend.",
  "查看已归档服务": "View archived services",
  "查看未归档服务": "View active services",
  "导入服务（预览校验）": "Import services (preview & validate)",
  "导入模板（预览校验）": "Import templates (preview & validate)",
  "导出全量备份": "Export full backup",
  "切换到英文界面 / Switch to English": "Switch to Chinese",
  "已复制": "Copied",
  "记录总数": "Total records",
  "可导入": "Importable",
  "跳过（错误）": "Skipped (errors)",
  "错误": "Errors",
  "警告": "Warnings",
  "预算设置": "Budget settings",
  "包含（将覆盖）": "Included (will replace)",
  "不包含（保留当前）": "Not included (keep current)",
  "与现有重复": "Duplicates of existing",
  "文件内重复": "Duplicates in file",
  "其中已归档": "Of which archived",
  "警告（自动修正）": "Warning (auto-fixed)",
  "错误（跳过）": "Error (skipped)",
  "校验通过：没有发现问题，全部记录可直接导入。": "Validation passed: no issues found; all records can be imported directly.",
  "覆盖导入将替换全部现有记录；合并导入同 id 更新、同名同套餐跳过、其余追加。": "Replace import overwrites all existing records; merge import updates matching ids, skips same name + plan, and appends the rest.",
  "确认后将覆盖当前全部本地数据。": "Confirming will replace all current local data.",
  "当前浏览器不支持通知": "This browser does not support notifications",
  "通知权限未开启": "Notification permission not granted",
  "未来 14 天没有服务到期": "No services expire in the next 14 days",
  "确定删除这条记录吗？删除后 20 秒内可撤销。": "Delete this record? You can undo within 20 seconds.",
  "撤销删除": "Undo delete",
  "关闭撤销提示": "Dismiss undo notification",
  "没有可撤销的删除。": "There is no deletion to undo.",
  "启用后才会联网：API Key 只发送给你填写的 Base URL，不写入浏览器存储、导出、备份或代码生成结果；刷新页面即消失，关闭开关会自动清除。「模型列表」只请求": "Network access happens only after enabling: the API key is sent only to the Base URL you enter, and is never written to browser storage, exports, backups, or generated code; it disappears on refresh and is cleared when you switch the test off. “Model list” only requests",
  "，不产生推理费用；「对话测试」会向所选模型发一条极短消息，会消耗少量额度。浏览器直连可能被服务商 CORS 策略拦截，失败不一定代表 Key 无效；本地 Ollama / LM Studio 可不填 Key。": ", which costs nothing; “Chat test” sends one very short message to the selected model and uses a small amount of quota. Direct browser requests may be blocked by the provider's CORS policy, so a failure does not necessarily mean the key is invalid; local Ollama / LM Studio needs no key.",
  "填好服务器信息后，一次生成 Claude Desktop / Cursor / Cline 通用 JSON、VS Code（": "Fill in the server details to generate four configs at once: generic JSON for Claude Desktop / Cursor / Cline, VS Code (",
  "）、Codex（": "), Codex (",
  "）与 Claude Code 命令四种配置。环境变量与请求头里疑似密钥的值默认替换为占位符，粘贴到客户端后再填真实密钥；本页不会保存你填写的内容。已有配置可粘贴到下方合并，保留原有服务器。": "), and a Claude Code command. Secret-looking values in environment variables and headers are replaced with placeholders by default; fill in real secrets after pasting into the client. This page does not save what you enter. Paste an existing config below to merge while keeping its servers.",
  "口径：订阅年化成本 = 当前未过期服务的月费 × 12（已过期付费服务不计入预计）；用量成本 = 所选年份「模型调用用量记录」的实际记录。预计年度总成本为两者之和——若用量记录里混入了订阅付款，合计会重复计算。年度预算只针对所选币种判断，其他币种单独列出。": "Method: annualized subscription cost = monthly cost of currently unexpired services × 12 (expired paid services are excluded from the estimate); usage cost = actual “model usage records” for the selected year. Estimated annual total is the sum of both — if subscription payments are mixed into usage records, they will be double-counted. The annual budget applies only to the selected currency; other currencies are listed separately.",
  "日历 .ics 导出": "Calendar (.ics) export",
  "服务到期与 Skill 检查日 · 可导入 Apple / Google / Outlook 日历": "Service expiry and Skill check dates · import into Apple / Google / Outlook Calendar",
  "把未归档服务的到期日生成全天日历事件，并可附带 Skill 下次检查日；默认跳过已过期与已归档服务、无到期日服务不生成事件。下载后在日历应用中导入 .ics 即可，重复导入同一文件时多数日历会按事件 ID 更新而不是重复添加。": "Turn active service expiry dates into all-day calendar events, optionally including Skill check dates. Expired and archived services are skipped by default, and services without an expiry date produce no event. Download and import the .ics file into your calendar app; most calendars update by event ID instead of duplicating on re-import.",
  "提前提醒": "Reminder",
  "不提醒": "No reminder",
  "提前 1 天": "1 day before",
  "提前 3 天（推荐）": "3 days before (recommended)",
  "提前 7 天": "7 days before",
  "提前 14 天": "14 days before",
  "包含 Skill 检查日": "Include Skill check dates",
  "包含已过期服务": "Include expired services",
  "包含已归档服务": "Include archived services",
  "下载日历 .ics": "Download calendar (.ics)",
  "复制 .ics 内容": "Copy .ics content",
  "将生成事件": "Events to generate",
  "服务到期": "Service expiries",
  "Skill 检查": "Skill checks",
  "跳过": "Skipped",
  "没有可生成的事件：请先给服务填写到期日，或勾选包含已过期 / 已归档服务。": "No events to generate: add expiry dates to services, or include expired / archived services.",
  "跳到主要内容": "Skip to main content",
  "搜索服务、套餐、分类或标签": "Search services, plans, categories, or tags",
  "搜索 Skill、用途或标签": "Search Skills, purposes, or tags",
  "搜索模板": "Search templates",
  "搜索模型": "Search models",
  "搜索状态页": "Search status pages",
  "搜索已查询到的模型（名称或 ID）": "Search fetched models (name or ID)",
  "按 Skill 更新状态筛选": "Filter by Skill update status",
  "搜索命令": "Search commands",
  "服务列表": "Service list",
  "剩余额度比例": "Remaining quota",
  "打印报告预览": "Print report preview",
  "键盘快捷键": "Keyboard shortcuts",
  "打开 / 关闭命令面板": "Open / close the command palette",
  "在命令面板中移动选择（Home / End 跳到首尾）": "Move selection in the command palette (Home / End jump to first / last)",
  "执行选中的命令": "Run the selected command",
  "关闭命令面板并回到打开前的位置": "Close the command palette and return focus",
  "聚焦服务搜索框": "Focus the service search box",
  "撤销最近一次删除（输入框内保留文本撤销）": "Undo the latest deletion (text undo is kept inside inputs)",
  "命令面板": "Command palette",
});

// 带数字/名称的动态文案用锚定模式翻译，避免误伤用户填写的内容。
const UI_PATTERNS = [
  [/^(\d+) 天内到期$/, (m) => `Expires within ${m[1]} day${m[1] === "1" ? "" : "s"}`],
  [/^(\d+) 天后到期$/, (m) => `Expires in ${m[1]} day${m[1] === "1" ? "" : "s"}`],
  [/^已归档 (\d+) 个服务（不计入统计、月费与到期通知），在筛选里选「已归档」可查看、恢复或复制。$/,
    (m) => `${m[1]} archived service${m[1] === "1" ? "" : "s"} (excluded from statistics, monthly cost, and expiry notifications). Choose “Archived” in the filter to view, restore, or duplicate.`],
  [/^编辑 (.+)$/, (m) => `Edit ${m[1]}`],
  [/^删除 (.+)$/, (m) => `Delete ${m[1]}`],
  [/^复制 (.+)$/, (m) => `Duplicate ${m[1]}`],
  [/^归档 (.+)$/, (m) => `Archive ${m[1]}`],
  [/^恢复 (.+)$/, (m) => `Restore ${m[1]}`],
  [/^一键续期 (.+)$/, (m) => `Renew ${m[1]} now`],
  [/^官网 (.+)$/, (m) => `Website of ${m[1]}`],
  [/^添加服务 · (.+) 预设$/, (m) => `Add service · ${m[1]} preset`],
  [/^已复制为「(.+)」，请按新账号\/套餐修改额度、月费与到期日。$/,
    (m) => `Copied as “${m[1]}”. Update its credits, monthly cost, and expiry date for the new account/plan.`],
  [/^上次续期 (.+)$/, (m) => `last renewed ${m[1]}`],
  [/^（上次续期 (.+)）$/, (m) => `(last renewed ${m[1]})`],
  [/^未设置(.+)预算$/, (m) => `${m[1] === "年度" ? "Annual" : "Monthly"} budget not set`],
  [/^已超预算 (.+)$/, (m) => `Over budget by ${m[1]}`],
  [/^接近预算，已用 (.+)$/, (m) => `Near budget, ${m[1]} used`],
  [/^预算正常，已用 (.+)$/, (m) => `Within budget, ${m[1]} used`],
  [/^(\d{4}) 年预计总成本（(.+)）$/, (m) => `Estimated total cost in ${m[1]} (${m[2]})`],
  [/^(\d{4}) 年用量记录$/, (m) => `Usage records in ${m[1]}`],
  [/^还有 (\d+) 条记录未在此列出，完整清单见校验报告。$/,
    (m) => `${m[1]} more record${m[1] === "1" ? "" : "s"} not listed here; see the validation report for the full list.`],
  [/^还有 (\d+) 条问题未在此列出，完整清单见校验报告。$/,
    (m) => `${m[1]} more issue${m[1] === "1" ? "" : "s"} not listed here; see the validation report for the full list.`],
  [/^不能导入：(.+)$/, (m) => `Cannot import: ${m[1]}`],
  [/^已下载 (\d+) 个日历事件，导入日历应用即可。$/, (m) => `Downloaded ${m[1]} calendar event${m[1] === "1" ? "" : "s"}; import the file into your calendar app.`],
  [/^已选 (\d+) 个服务$/, (m) => `${m[1]} service${m[1] === "1" ? "" : "s"} selected`],
  [/^已批量更新 (\d+) 个服务。$/, (m) => `Updated ${m[1]} service${m[1] === "1" ? "" : "s"} in bulk.`],
  [/^已批量删除 (\d+) 个服务。$/, (m) => `Deleted ${m[1]} service${m[1] === "1" ? "" : "s"} in bulk.`],
  [/^已恢复 (\d+) 条被删除的记录。$/, (m) => `Restored ${m[1]} deleted record${m[1] === "1" ? "" : "s"}.`],
  [/^已恢复 (\d+) 条记录，另有 (\d+) 条因已存在而跳过。$/,
    (m) => `Restored ${m[1]} record${m[1] === "1" ? "" : "s"}; skipped ${m[2]} that already exist.`],
  [/^(\d+) 条$/, (m) => `${m[1]} record${m[1] === "1" ? "" : "s"}`],
  [/^全量备份已导出，下次提醒：(.+)。$/, (m) => `Full backup exported. Next reminder: ${m[1]}.`],
  [/^已延后备份提醒至 (.+)。$/, (m) => `Backup reminder snoozed until ${m[1]}.`],
  [/^已标记为已备份，下次提醒：(.+)。$/, (m) => `Marked as backed up. Next reminder: ${m[1]}.`],
  [/^(.+)（(\d+)）$/, (m) => `${localizeText(m[1], "en")} (${m[2]})`],
];

// 把一段界面文案按语言本地化：中文原样返回；英文先查字典、再匹配
// 动态模式，都没有则原样保留（用户内容与未覆盖文案不被改写）。
export function localizeText(text, language = "zh-CN") {
  const value = String(text ?? "");
  if (normalizeLanguage(language) !== "en") return value;
  const leading = value.match(/^\s*/)[0];
  const trailing = value.match(/\s*$/)[0];
  const core = value.trim();
  if (!core) return value;
  if (Object.hasOwn(UI_TRANSLATIONS, core)) return `${leading}${UI_TRANSLATIONS[core]}${trailing}`;
  for (const [pattern, replace] of UI_PATTERNS) {
    const match = core.match(pattern);
    if (match) return `${leading}${replace(match)}${trailing}`;
  }
  return value;
}

const RENEWAL_CYCLE_LABELS_EN = Object.freeze({
  none: "No renewal / one-off", weekly: "Weekly", monthly: "Monthly",
  quarterly: "Quarterly", halfYearly: "Every 6 months", yearly: "Yearly",
});
const SORT_OPTION_LABELS_EN = Object.freeze({
  urgency: "Urgency (default)", expiresAsc: "Expiry date, soonest first",
  expiresDesc: "Expiry date, latest first",
  remainingPercentAsc: "Remaining %, lowest first",
  remainingPercentDesc: "Remaining %, highest first",
  remainingAsc: "Remaining amount, lowest first",
  remainingDesc: "Remaining amount, highest first",
  monthlyCostDesc: "Monthly cost, highest first",
  monthlyCostAsc: "Monthly cost, lowest first",
  nameAsc: "Name A → Z", nameDesc: "Name Z → A",
});

// ===== 第 12 次定时迭代：深色 / 浅色主题切换 =====
// 主题偏好只存本地（并随全量备份导出）：system 跟随操作系统（默认，
// 与此前仅靠 prefers-color-scheme 的行为一致）、light / dark 固定深浅。
// 未知值一律回退 system，旧备份无主题字段同样回退。
export const THEME_KEY = "quota-watch:theme:v1";
export const THEME_OPTIONS = Object.freeze([
  Object.freeze({ id: "system", label: "跟随系统" }),
  Object.freeze({ id: "light", label: "浅色" }),
  Object.freeze({ id: "dark", label: "深色" }),
]);

export function normalizeTheme(value) {
  const raw = String(value || "").trim().toLowerCase();
  if (raw === "light" || raw === "dark") return raw;
  // auto / os / default 等常见别名都视为跟随系统，其余未知值同样回退。
  return "system";
}

// 把偏好解析成实际生效的深浅：固定偏好不受系统影响，
// system 时才看操作系统是否处于深色模式。
export function resolveTheme(value, prefersDark = false) {
  const theme = normalizeTheme(value);
  if (theme !== "system") return theme;
  return prefersDark ? "dark" : "light";
}

// 依次循环 跟随系统 → 浅色 → 深色，供快捷切换使用。
export function nextTheme(value) {
  const order = THEME_OPTIONS.map((option) => option.id);
  return order[(order.indexOf(normalizeTheme(value)) + 1) % order.length];
}

const THEME_LABELS_EN = Object.freeze({
  system: "System", light: "Light", dark: "Dark",
});
export function themeLabel(value, language = "zh-CN") {
  const theme = normalizeTheme(value);
  return normalizeLanguage(language) === "en"
    ? THEME_LABELS_EN[theme]
    : THEME_OPTIONS.find((option) => option.id === theme).label;
}


// ===== 第 13 次定时迭代：日历 .ics 导出 =====
// 纯本地生成标准 iCalendar（RFC 5545）全天事件：服务到期日与可选的
// Skill 下次检查日。默认跳过已过期、已归档与无到期日服务；事件 UID
// 由记录 id 稳定生成，重复导入时多数日历按 UID 更新而非重复添加。
export const CALENDAR_REMINDER_OPTIONS = Object.freeze([0, 1, 3, 7, 14]);

export function normalizeCalendarReminderDays(value) {
  const days = Number(value);
  return CALENDAR_REMINDER_OPTIONS.includes(days) ? days : 3;
}

// RFC 5545 文本转义：反斜杠、分号、逗号与换行。
export function escapeIcsText(value = "") {
  return String(value ?? "")
    .replaceAll("\\", "\\\\")
    .replaceAll(";", "\\;")
    .replaceAll(",", "\\,")
    .replace(/\r\n|\r|\n/g, "\\n");
}

const utf8Length = (text) => new TextEncoder().encode(text).length;

// 按 RFC 5545 把长行折成不超过 75 字节的物理行，续行以空格开头；
// 按码点切分，不会把多字节字符或代理对截断。
export function foldIcsLine(line = "") {
  const text = String(line);
  if (utf8Length(text) <= 75) return text;
  const chunks = [];
  let current = "", currentBytes = 0, limit = 75;
  for (const char of text) {
    const bytes = utf8Length(char);
    if (currentBytes + bytes > limit) {
      chunks.push(current);
      current = char; currentBytes = bytes; limit = 74; // 续行前导空格占 1 字节
    } else { current += char; currentBytes += bytes; }
  }
  if (current) chunks.push(current);
  return chunks.join("\r\n ");
}

function parseCalendarDate(value) {
  const text = String(value || "").trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(text)) return null;
  const date = new Date(`${text}T00:00:00`);
  // 拒绝 2026-02-30 这类会被 Date 自动进位的非法日期。
  return Number.isNaN(date.getTime()) || toDateString(date) !== text ? null : text;
}

function nextCalendarDate(dateString) {
  const date = new Date(`${dateString}T00:00:00`);
  date.setDate(date.getDate() + 1);
  return toDateString(date);
}

const safeCalendarUrl = safeHttpUrl;

function calendarUid(kind, record, date) {
  const raw = String(record?.id || `${record?.name || kind}-${date}`);
  const safe = raw.replace(/[^A-Za-z0-9._-]+/g, "-").replace(/^-+|-+$/g, "") || kind;
  return `${kind}-${safe}@quota-watch.local`;
}

// 汇总将生成的事件与跳过原因，供界面预览与导出共用同一口径。
export function buildCalendarEvents({
  items = [], skills = [], now = new Date(),
  includeSkillChecks = true, includeExpired = false, includeArchived = false,
} = {}) {
  const events = [];
  const skipped = { noExpiryDate: 0, expired: 0, archived: 0 };
  for (const item of items) {
    const date = parseCalendarDate(item.expiresAt);
    if (!date) { skipped.noExpiryDate++; continue; }
    if (isArchived(item) && !includeArchived) { skipped.archived++; continue; }
    if (daysUntil(date, now) < 0 && !includeExpired) { skipped.expired++; continue; }
    const description = [
      item.plan ? `套餐：${item.plan}` : "",
      serviceCategory(item) ? `分类：${serviceCategory(item)}` : "",
      serviceTags(item).length ? `标签：${serviceTags(item).join("、")}` : "",
      `剩余额度：${Number(item.remainingCredits) || 0} / ${Number(item.totalCredits) || 0} ${item.unit || "credits"}`,
      Number(item.monthlyCost) > 0 ? `月费：${Number(item.monthlyCost)} ${item.currency || "CNY"}` : "",
      `续费周期：${renewalCycleLabel(item.renewalCycle)}`,
      isArchived(item) ? `已归档${item.archivedAt ? `（${item.archivedAt}）` : ""}` : "",
      item.notes ? `备注：${item.notes}` : "",
      "由 QuotaWatch 导出",
    ].filter(Boolean).join("\n");
    events.push({
      kind: "service", uid: calendarUid("service", item, date), date,
      summary: `QuotaWatch：${item.name || "未命名服务"}${item.plan ? `（${item.plan}）` : ""}到期`,
      description, url: safeCalendarUrl(item.url),
      categories: ["QuotaWatch", "服务到期", serviceCategory(item), ...serviceTags(item)].filter(Boolean),
    });
  }
  if (includeSkillChecks) {
    const today = toDateString(now);
    for (const raw of skills) {
      const skill = normalizeSkill(raw);
      const status = skillUpdateStatus(skill, now);
      // 从未检查或已逾期时安排在今天，而不是生成一个过去的事件。
      const date = status.nextCheckAt && daysUntil(status.nextCheckAt, now) >= 0
        ? status.nextCheckAt : today;
      const description = [
        skill.purpose ? `用途：${skill.purpose}` : "",
        `当前版本：${skill.version || "未知"}${skill.latestVersion ? `，最新版本：${skill.latestVersion}` : ""}`,
        `上次检查：${skill.lastCheckedAt || "从未"}，检查间隔：${skill.checkIntervalDays} 天`,
        status.hasUpdate ? "已有新版本，记得更新" : "到来源页核对是否有新版本",
        "由 QuotaWatch 导出",
      ].filter(Boolean).join("\n");
      events.push({
        kind: "skill", uid: calendarUid("skill", skill, date), date,
        summary: `QuotaWatch：检查 Skill 更新 · ${skill.name}`,
        description, url: safeCalendarUrl(skill.source), categories: ["QuotaWatch", "Skill 检查"],
      });
    }
  }
  events.sort((a, b) => a.date.localeCompare(b.date) || a.summary.localeCompare(b.summary, "zh-CN"));
  return {
    events, skipped,
    serviceCount: events.filter((event) => event.kind === "service").length,
    skillCount: events.filter((event) => event.kind === "skill").length,
  };
}

function icsDate(dateString) { return dateString.replaceAll("-", ""); }
function icsTimestamp(date) {
  const pad = (n) => String(n).padStart(2, "0");
  return `${date.getUTCFullYear()}${pad(date.getUTCMonth() + 1)}${pad(date.getUTCDate())}T${pad(date.getUTCHours())}${pad(date.getUTCMinutes())}${pad(date.getUTCSeconds())}Z`;
}

// 生成完整 .ics 文本（CRLF 换行）并附带事件计数；reminderDays 为
// 0 时不写 VALARM，其余在事件开始前对应天数提醒。
export function buildCalendarExport(options = {}) {
  const now = options.now instanceof Date ? options.now : new Date();
  const reminderDays = normalizeCalendarReminderDays(options.reminderDays ?? 3);
  const { events, skipped, serviceCount, skillCount } = buildCalendarEvents({ ...options, now });
  const lines = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//QuotaWatch//QuotaWatch Calendar Export//ZH-CN",
    "CALSCALE:GREGORIAN",
    "METHOD:PUBLISH",
    `X-WR-CALNAME:${escapeIcsText("QuotaWatch 到期提醒")}`,
  ];
  for (const event of events) {
    lines.push(
      "BEGIN:VEVENT",
      `UID:${event.uid}`,
      `DTSTAMP:${icsTimestamp(now)}`,
      `DTSTART;VALUE=DATE:${icsDate(event.date)}`,
      `DTEND;VALUE=DATE:${icsDate(nextCalendarDate(event.date))}`,
      `SUMMARY:${escapeIcsText(event.summary)}`,
      `DESCRIPTION:${escapeIcsText(event.description)}`,
      `CATEGORIES:${(Array.isArray(event.categories) ? event.categories : [event.categories]).map(escapeIcsText).join(",")}`,
      "STATUS:CONFIRMED",
      "TRANSP:TRANSPARENT",
    );
    if (event.url) lines.push(`URL:${event.url}`);
    if (reminderDays > 0) {
      lines.push(
        "BEGIN:VALARM",
        "ACTION:DISPLAY",
        `DESCRIPTION:${escapeIcsText(event.summary)}`,
        `TRIGGER:-P${reminderDays}D`,
        "END:VALARM",
      );
    }
    lines.push("END:VEVENT");
  }
  lines.push("END:VCALENDAR");
  return {
    ics: `${lines.map(foldIcsLine).join("\r\n")}\r\n`,
    eventCount: events.length, serviceCount, skillCount, skipped, reminderDays,
  };
}

export function buildCalendarIcs(options = {}) {
  return buildCalendarExport(options).ics;
}

// ===== 第 15 次定时迭代：数据备份提醒 =====
// v2.0 数据存后端 SQLite；备份提醒仍用于定期导出全量备份防丢。
// 本地记录上次全量备份导出时间与数据指纹：从未备份、或超过提醒
// 周期且数据已变化时提醒；数据与上次备份一致时不重复催导出。
// 提醒状态存后端 settings，不写进备份文件；
// 只有开关与周期设置随全量备份导出。指纹只是变更检测用的校验和，
// 不是加密，也不能用来恢复数据。
export const BACKUP_REMINDER_KEY = "quota-watch:backup-reminder:v1";
export const BACKUP_REMINDER_INTERVAL_OPTIONS = Object.freeze([7, 14, 30, 60, 90]);
export const BACKUP_REMINDER_DEFAULT_INTERVAL_DAYS = 30;
export const BACKUP_REMINDER_SNOOZE_DAYS = 7;

const BACKUP_DATA_SECTIONS = ["items", "skills", "templates", "usage", "modelPrices", "statusPages"];

export function normalizeBackupReminderSettings(value) {
  const raw = value && typeof value === "object" && !Array.isArray(value) ? value : {};
  const intervalDays = Number(raw.intervalDays);
  return {
    // 默认开启；只有明确关闭（false / "false"）才关闭，未知值不误关。
    enabled: !(raw.enabled === false || raw.enabled === "false"),
    intervalDays: BACKUP_REMINDER_INTERVAL_OPTIONS.includes(intervalDays)
      ? intervalDays
      : BACKUP_REMINDER_DEFAULT_INTERVAL_DAYS,
  };
}

function normalizeBackupTimestamp(value) {
  const text = String(value || "").trim();
  // 只接受 ISO 日期/时间，避免把任意字符串解析成看似合理的日期。
  if (!/^\d{4}-\d{2}-\d{2}([T ]\d{2}:\d{2}(:\d{2}(\.\d+)?)?(Z|[+-]\d{2}:?\d{2})?)?$/.test(text)) return "";
  const date = new Date(text);
  return Number.isNaN(date.getTime()) ? "" : date.toISOString();
}

export function normalizeBackupReminderState(value) {
  const raw = value && typeof value === "object" && !Array.isArray(value) ? value : {};
  const fingerprint = String(raw.lastBackupFingerprint || "").trim().toLowerCase();
  const recordCount = Number(raw.lastBackupRecordCount);
  return {
    ...normalizeBackupReminderSettings(raw),
    lastBackupAt: normalizeBackupTimestamp(raw.lastBackupAt),
    snoozedUntil: normalizeBackupTimestamp(raw.snoozedUntil),
    lastBackupFingerprint: /^[0-9a-f]{8}$/.test(fingerprint) ? fingerprint : "",
    lastBackupRecordCount: Number.isFinite(recordCount) && recordCount > 0 ? Math.floor(recordCount) : 0,
  };
}

function stableStringify(value) {
  if (value === null || typeof value !== "object") return JSON.stringify(value) ?? "null";
  if (Array.isArray(value)) return `[${value.map(stableStringify).join(",")}]`;
  const keys = Object.keys(value).filter((key) => value[key] !== undefined).sort();
  return `{${keys.map((key) => `${JSON.stringify(key)}:${stableStringify(value[key])}`).join(",")}}`;
}

// 对全量备份包含的数据分区（不含语言/主题/排序等偏好）算指纹，
// 键顺序不同但内容相同的数据指纹一致；改主题不会误报数据变化。
export function backupDataFingerprint(data = {}) {
  const payload = {};
  for (const key of BACKUP_DATA_SECTIONS) payload[key] = Array.isArray(data[key]) ? data[key] : [];
  payload.budget = data.budget && typeof data.budget === "object" ? data.budget : null;
  const text = stableStringify(payload);
  let hash = 0x811c9dc5;
  for (const char of text) {
    const code = char.codePointAt(0);
    hash ^= code & 0xff;
    hash = Math.imul(hash, 0x01000193);
    hash ^= (code >> 8) & 0xff;
    hash = Math.imul(hash, 0x01000193);
  }
  return (hash >>> 0).toString(16).padStart(8, "0");
}

export function countBackupRecords(data = {}) {
  return BACKUP_DATA_SECTIONS.reduce(
    (sum, key) => sum + (Array.isArray(data[key]) ? data[key].length : 0), 0);
}

// 判定当前备份提醒状态。due=true 时界面应展示提醒横幅。
// key: disabled 关闭 / empty 无数据 / never 从未备份 /
// overdue 已到期且数据已变化（或变化未知）/ dueSoon 3 天内到期 /
// snoozed 已延后 / ok 无需提醒（含数据未变化）。
export function backupReminderStatus(state, { now = new Date(), data = null } = {}) {
  const normalized = normalizeBackupReminderState(state);
  const at = now instanceof Date && !Number.isNaN(now.getTime()) ? now : new Date();
  const recordCount = data ? countBackupRecords(data) : normalized.lastBackupRecordCount;
  const changedSinceBackup = data && normalized.lastBackupFingerprint
    ? backupDataFingerprint(data) !== normalized.lastBackupFingerprint
    : null;
  const base = {
    enabled: normalized.enabled,
    intervalDays: normalized.intervalDays,
    lastBackupAt: normalized.lastBackupAt,
    snoozedUntil: normalized.snoozedUntil,
    recordCount,
    changedSinceBackup,
    daysSinceBackup: null,
    nextBackupAt: "",
    daysUntilDue: null,
    overdueDays: 0,
    due: false,
  };
  if (!normalized.enabled) return { ...base, key: "disabled" };
  if (recordCount === 0) return { ...base, key: "empty" };
  const snoozed = normalized.snoozedUntil && new Date(normalized.snoozedUntil) > at;
  if (!normalized.lastBackupAt) {
    return snoozed ? { ...base, key: "snoozed" } : { ...base, key: "never", due: true };
  }
  const last = new Date(normalized.lastBackupAt);
  const daysSinceBackup = Math.max(0, Math.floor((at - last) / 86400000));
  const next = new Date(last.getTime() + normalized.intervalDays * 86400000);
  const daysUntilDue = Math.ceil((next - at) / 86400000);
  const timed = {
    ...base, daysSinceBackup,
    nextBackupAt: next.toISOString(), daysUntilDue,
    overdueDays: Math.max(0, daysSinceBackup - normalized.intervalDays),
  };
  // 数据与上次备份一致时，旧备份仍然完整，不重复催导出。
  if (changedSinceBackup === false) return { ...timed, key: "ok" };
  if (daysSinceBackup >= normalized.intervalDays) {
    return snoozed ? { ...timed, key: "snoozed" } : { ...timed, key: "overdue", due: true };
  }
  if (daysUntilDue <= 3) return { ...timed, key: "dueSoon" };
  return { ...timed, key: "ok" };
}

// 导出全量备份（或用户确认已在别处备份）后记录状态并清除延后。
export function markBackupExported(state, data = {}, now = new Date()) {
  const at = now instanceof Date && !Number.isNaN(now.getTime()) ? now : new Date();
  return {
    ...normalizeBackupReminderState(state),
    lastBackupAt: at.toISOString(),
    snoozedUntil: "",
    lastBackupFingerprint: backupDataFingerprint(data),
    lastBackupRecordCount: countBackupRecords(data),
  };
}

export function snoozeBackupReminder(state, days = BACKUP_REMINDER_SNOOZE_DAYS, now = new Date()) {
  const at = now instanceof Date && !Number.isNaN(now.getTime()) ? now : new Date();
  const amount = Number.isFinite(Number(days)) ? Math.min(30, Math.max(1, Math.floor(Number(days)))) : BACKUP_REMINDER_SNOOZE_DAYS;
  return {
    ...normalizeBackupReminderState(state),
    snoozedUntil: new Date(at.getTime() + amount * 86400000).toISOString(),
  };
}

// 把备份时间戳格式化成本地日期，避免 UTC 日期在东八区等时区差一天。
export function backupDateLabel(value) {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "" : toDateString(date);
}

export function backupReminderLabel(status, language = "zh-CN") {
  const en = normalizeLanguage(language) === "en";
  const day = backupDateLabel;
  switch (status?.key) {
    case "disabled": return en ? "Backup reminders are off" : "备份提醒已关闭";
    case "empty": return en ? "No data yet, nothing to back up" : "暂无数据，无需备份";
    case "never": return en ? "No full backup exported yet" : "从未导出全量备份";
    case "overdue": return status.overdueDays > 0
      ? (en ? `Full backup is ${status.overdueDays} day${status.overdueDays === 1 ? "" : "s"} overdue` : `全量备份已逾期 ${status.overdueDays} 天`)
      : (en ? "Time to export a full backup" : "已到全量备份时间");
    case "dueSoon": return en
      ? `Full backup due in ${status.daysUntilDue} day${status.daysUntilDue === 1 ? "" : "s"}`
      : `${status.daysUntilDue} 天后该导出全量备份`;
    case "snoozed": return en
      ? `Backup reminder snoozed until ${day(status.snoozedUntil)}`
      : `备份提醒已延后至 ${day(status.snoozedUntil)}`;
    case "ok": return status.changedSinceBackup === false
      ? (en ? "Data unchanged since last backup" : "数据与上次备份一致，无需重复备份")
      : (en ? `Next backup reminder: ${day(status.nextBackupAt)}` : `下次备份提醒：${day(status.nextBackupAt)}`);
    default: return en ? "Backup reminder" : "数据备份提醒";
  }
}

// ===== 第 16 次定时迭代：打印友好的额度与用量报告 =====
// 报告完全在本地由现有记录生成，不联网、不保存新数据。只读取已知
// 字段，未知字段（例如误混入记录的 API Key）永远不会进入报告；
// 服务备注默认不包含，勾选后才打印。金额按币种分别统计、不换算汇率。
export const PRINT_USAGE_RANGES = Object.freeze([
  Object.freeze({ id: "month", label: "本月" }),
  Object.freeze({ id: "last30", label: "近 30 天" }),
  Object.freeze({ id: "year", label: "今年" }),
  Object.freeze({ id: "all", label: "全部记录" }),
]);
export const PRINT_RECENT_USAGE_LIMIT = 50;

export function normalizePrintReportOptions(options = {}) {
  const source = options && typeof options === "object" ? options : {};
  return {
    usageRange: PRINT_USAGE_RANGES.some((range) => range.id === source.usageRange)
      ? source.usageRange : "last30",
    includeArchived: source.includeArchived === true,
    includeNotes: source.includeNotes === true,
    language: normalizeLanguage(source.language),
  };
}

function printRangeBounds(range, now) {
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  if (range === "month") {
    return { start: new Date(now.getFullYear(), now.getMonth(), 1), end: today };
  }
  if (range === "year") return { start: new Date(now.getFullYear(), 0, 1), end: today };
  if (range === "last30") {
    const start = new Date(today);
    start.setDate(start.getDate() - 29);
    return { start, end: today };
  }
  return { start: null, end: null };
}

function parseUsageDate(value) {
  const match = String(value || "").trim().match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!match) return null;
  const date = new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
  // 拒绝 2026-02-31 这类会被 Date 自动进位的非法日期。
  return date.getFullYear() === Number(match[1])
    && date.getMonth() === Number(match[2]) - 1
    && date.getDate() === Number(match[3]) ? date : null;
}

function printServiceRow(item, now, language, includeNotes) {
  const archived = isArchived(item);
  const status = statusFor(item, now, language);
  return {
    name: String(item.name || "未命名服务"),
    plan: String(item.plan || ""),
    category: serviceCategory(item),
    tags: serviceTags(item),
    totalCredits: nonNegative(item.totalCredits),
    remainingCredits: nonNegative(item.remainingCredits),
    remainingPercent: remainingPercent(item),
    unit: String(item.unit || "credits"),
    monthlyCost: nonNegative(item.monthlyCost),
    currency: normalizeCurrency(item.currency),
    expiresAt: String(item.expiresAt || ""),
    renewalCycle: normalizeRenewalCycle(item.renewalCycle),
    statusKey: archived ? "archived" : status.key,
    statusLabel: archived ? (language === "en" ? "Archived" : "已归档") : status.label,
    daysUntilExpiry: status.days,
    archived,
    archivedAt: archived ? normalizeArchivedAt(item.archivedAt) : "",
    notes: includeNotes ? String(item.notes || "") : "",
  };
}

export function buildPrintReportData({
  items = [], usage = [], skills = [], templates = [], now = new Date(), ...rawOptions
} = {}) {
  const options = normalizePrintReportOptions(rawOptions);
  const summary = summarize(items, now);

  // 当前服务按紧急程度排序，与主列表默认顺序一致；已归档单独成表，
  // 且不计入月费合计与概览统计。
  const currentItems = sortItems(items.filter((item) => !isArchived(item)), now);
  const archivedItems = options.includeArchived
    ? sortItems(items.filter((item) => isArchived(item)), now) : [];
  const services = currentItems.map((item) =>
    printServiceRow(item, now, options.language, options.includeNotes));
  const archivedServices = archivedItems.map((item) =>
    printServiceRow(item, now, options.language, options.includeNotes));

  // 月费按币种分组：只统计未归档、未过期服务的月费，不做汇率换算。
  const monthlyByCurrency = new Map();
  for (const item of currentItems) {
    const monthlyCost = nonNegative(item.monthlyCost);
    if (monthlyCost <= 0 || statusFor(item, now).key === "expired") continue;
    const currency = normalizeCurrency(item.currency);
    const entry = monthlyByCurrency.get(currency)
      || { currency, monthlyCost: 0, serviceCount: 0 };
    entry.monthlyCost += monthlyCost;
    entry.serviceCount++;
    monthlyByCurrency.set(currency, entry);
  }

  const bounds = printRangeBounds(options.usageRange, now);
  let invalidUsageRecords = 0;
  const usageRecords = [];
  for (const raw of usage) {
    const date = parseUsageDate(raw?.date);
    if (!date) { invalidUsageRecords++; continue; }
    if (bounds.start && (date < bounds.start || date > bounds.end)) continue;
    const record = normalizeUsage(raw);
    usageRecords.push({
      date: toDateString(date),
      model: record.model,
      requests: record.requests,
      inputTokens: record.inputTokens,
      outputTokens: record.outputTokens,
      cachedTokens: record.cachedTokens,
      totalTokens: record.inputTokens + record.outputTokens + record.cachedTokens,
      cost: record.cost,
      currency: normalizeCurrency(record.currency),
    });
  }
  usageRecords.sort((a, b) => b.date.localeCompare(a.date)
    || b.cost - a.cost || a.model.localeCompare(b.model, "zh-CN"));

  // 用量按「模型 + 币种」汇总，同一模型的不同币种不混加。
  const usageByModel = new Map();
  const usageByCurrency = new Map();
  for (const record of usageRecords) {
    const key = `${record.model}\u0000${record.currency}`;
    const entry = usageByModel.get(key) || {
      model: record.model, currency: record.currency, recordCount: 0,
      requests: 0, inputTokens: 0, outputTokens: 0, cachedTokens: 0,
      totalTokens: 0, cost: 0,
    };
    entry.recordCount++;
    entry.requests += record.requests;
    entry.inputTokens += record.inputTokens;
    entry.outputTokens += record.outputTokens;
    entry.cachedTokens += record.cachedTokens;
    entry.totalTokens += record.totalTokens;
    entry.cost += record.cost;
    usageByModel.set(key, entry);

    const total = usageByCurrency.get(record.currency) || {
      currency: record.currency, recordCount: 0, requests: 0, totalTokens: 0, cost: 0,
    };
    total.recordCount++;
    total.requests += record.requests;
    total.totalTokens += record.totalTokens;
    total.cost += record.cost;
    usageByCurrency.set(record.currency, total);
  }
  const usageTotals = [...usageByCurrency.values()]
    .sort((a, b) => b.cost - a.cost || a.currency.localeCompare(b.currency));
  const usageModels = [...usageByModel.values()]
    .map((entry) => ({
      ...entry,
      costSharePercent: (() => {
        const total = usageByCurrency.get(entry.currency)?.cost || 0;
        return total > 0 ? (entry.cost / total) * 100 : 0;
      })(),
    }))
    .sort((a, b) => b.cost - a.cost || b.totalTokens - a.totalTokens
      || a.model.localeCompare(b.model, "zh-CN"));

  return {
    options,
    generatedAt: toDateString(now),
    year: now.getFullYear(),
    summary: {
      ...summary,
      skills: skills.length,
      templates: templates.length,
      expiredPaidServices: currentItems.filter((item) =>
        nonNegative(item.monthlyCost) > 0 && statusFor(item, now).key === "expired").length,
    },
    monthlyCosts: [...monthlyByCurrency.values()]
      .sort((a, b) => b.monthlyCost - a.monthlyCost || a.currency.localeCompare(b.currency)),
    annualEstimates: summarizeAnnualCosts({ items, usage, now }).byCurrency
      .filter((entry) => entry.estimatedAnnualCost > 0),
    services,
    archivedServices,
    usageRange: {
      id: options.usageRange,
      start: bounds.start ? toDateString(bounds.start) : "",
      end: bounds.end ? toDateString(bounds.end) : "",
    },
    usageTotals,
    usageModels,
    recentUsage: usageRecords.slice(0, PRINT_RECENT_USAGE_LIMIT),
    usageRecordCount: usageRecords.length,
    truncatedUsageRecords: Math.max(0, usageRecords.length - PRINT_RECENT_USAGE_LIMIT),
    invalidUsageRecords,
  };
}

export function escapePrintHtml(value) {
  return String(value ?? "").replace(/[&<>'"]/g, (char) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", "'": "&#39;", '"': "&quot;",
  }[char]));
}

const PRINT_REPORT_LABELS = {
  "zh-CN": {
    title: "QuotaWatch 额度与用量报告", generated: "生成日期", range: "用量范围",
    ranges: { month: "本月", last30: "近 30 天", year: "今年", all: "全部记录" },
    overview: "概览", services: "服务（未归档）", expiringSoon: "14 天内到期",
    expired: "已过期", archived: "已归档", skills: "Skills 收藏", templates: "模板",
    monthlyCost: "月费合计（未过期服务）", annualEstimate: "年预计总成本",
    annualized: "订阅年化", usageCost: "用量记录", monthlyAverage: "月均",
    noPaid: "暂无未过期付费服务", serviceTable: "服务额度", archivedTable: "已归档服务",
    service: "服务", plan: "套餐", categoryTags: "分类 / 标签", remaining: "剩余 / 总额度",
    status: "状态", expires: "到期日", renewal: "续费周期", monthly: "月费", notes: "备注",
    uncategorized: "未分类", noExpiry: "—", noServices: "暂无未归档服务。",
    noArchived: "暂无已归档服务。", archivedAt: "归档日期",
    usageByModel: "模型用量汇总", model: "模型", records: "记录", requests: "请求",
    input: "输入 Token", output: "输出 Token", cached: "缓存 Token", totalTokens: "总 Token",
    cost: "成本", share: "占该币种", noUsage: "所选范围内暂无用量记录。",
    usageTotals: "用量合计", recentUsage: "近期用量记录", date: "日期",
    truncated: (count) => `另有 ${count} 条较早记录未在此列出，汇总数据仍包含全部所选记录。`,
    invalid: (count) => `${count} 条用量记录日期不合法，未计入本报告。`,
    expiredPaid: (count) => `${count} 个已过期付费服务未计入月费合计与年度预计。`,
    method: "口径：服务按紧急程度排序；月费与年度预计只统计未归档、未过期服务，金额按币种分别列出、不做汇率换算；年度预计 = 订阅年化（月费 × 12）+ 今年用量记录成本。报告在本地生成，只包含已知字段；备注默认不包含，勾选后才打印。",
  },
  en: {
    title: "QuotaWatch Quota & Usage Report", generated: "Generated", range: "Usage range",
    ranges: { month: "This month", last30: "Last 30 days", year: "This year", all: "All records" },
    overview: "Overview", services: "Services (active)", expiringSoon: "Expiring within 14 days",
    expired: "Expired", archived: "Archived", skills: "Saved Skills", templates: "Templates",
    monthlyCost: "Monthly cost (unexpired services)", annualEstimate: "estimated total cost",
    annualized: "annualized subscriptions", usageCost: "usage records", monthlyAverage: "monthly average",
    noPaid: "No unexpired paid services", serviceTable: "Service quotas", archivedTable: "Archived services",
    service: "Service", plan: "Plan", categoryTags: "Category / tags", remaining: "Remaining / total",
    status: "Status", expires: "Expiry", renewal: "Renewal", monthly: "Monthly cost", notes: "Notes",
    uncategorized: "Uncategorized", noExpiry: "—", noServices: "No active services.",
    noArchived: "No archived services.", archivedAt: "Archived on",
    usageByModel: "Usage by model", model: "Model", records: "Records", requests: "Requests",
    input: "Input tokens", output: "Output tokens", cached: "Cached tokens", totalTokens: "Total tokens",
    cost: "Cost", share: "Share of currency", noUsage: "No usage records in the selected range.",
    usageTotals: "Usage totals", recentUsage: "Recent usage records", date: "Date",
    truncated: (count) => `${count} older record${count === 1 ? "" : "s"} not listed here; totals still include every selected record.`,
    invalid: (count) => `${count} usage record${count === 1 ? "" : "s"} with an invalid date excluded from this report.`,
    expiredPaid: (count) => `${count} expired paid service${count === 1 ? "" : "s"} excluded from monthly cost and the annual estimate.`,
    method: "Method: services are sorted by urgency; monthly cost and the annual estimate include only active, unexpired services, listed per currency without exchange-rate conversion; annual estimate = annualized subscriptions (monthly cost × 12) + this year's usage-record cost. This report is generated locally and contains known fields only; notes are excluded unless explicitly included.",
  },
};

// 生成可直接注入页面的报告 HTML；所有用户填写内容都先转义。
export function buildPrintReportHtml(input = {}) {
  const data = buildPrintReportData(input);
  const { language, includeNotes } = data.options;
  const t = PRINT_REPORT_LABELS[language];
  const esc = escapePrintHtml;
  const number = (value, digits = 0) => new Intl.NumberFormat(language, {
    minimumFractionDigits: digits, maximumFractionDigits: digits,
  }).format(Number(value) || 0);
  const amount = (value, currency) => `${number(value, 2)} ${currency}`;
  const rangeText = data.usageRange.start
    ? `${t.ranges[data.usageRange.id]}（${data.usageRange.start} – ${data.usageRange.end}）`
    : t.ranges[data.usageRange.id];

  const serviceRows = (rows) => rows.map((row) => `<tr>
      <td><strong>${esc(row.name)}</strong>${row.plan ? `<div class="print-sub">${esc(row.plan)}</div>` : ""}</td>
      <td>${esc(row.category || t.uncategorized)}${row.tags.length ? `<div class="print-sub">${row.tags.map((tag) => `#${esc(tag)}`).join(" ")}</div>` : ""}</td>
      <td class="print-num">${number(row.remainingCredits, 2)} / ${number(row.totalCredits, 2)} ${esc(row.unit)}
        <div class="print-bar"><i style="width:${row.remainingPercent.toFixed(1)}%"></i></div>
        <div class="print-sub">${row.remainingPercent.toFixed(0)}%</div></td>
      <td>${esc(row.statusLabel)}</td>
      <td>${esc(row.expiresAt || t.noExpiry)}${row.archived ? `<div class="print-sub">${t.archivedAt}: ${esc(row.archivedAt || t.noExpiry)}</div>` : ""}</td>
      <td>${esc(renewalCycleLabel(row.renewalCycle, language))}</td>
      <td class="print-num">${row.monthlyCost > 0 ? amount(row.monthlyCost, row.currency) : t.noExpiry}</td>
      ${includeNotes ? `<td>${esc(row.notes || t.noExpiry)}</td>` : ""}
    </tr>`).join("");
  const serviceTable = (title, rows, emptyText) => `<section class="print-section">
      <h2>${esc(title)}</h2>
      ${rows.length ? `<table class="print-table"><thead><tr>
        <th>${t.service}</th><th>${t.categoryTags}</th><th class="print-num">${t.remaining}</th>
        <th>${t.status}</th><th>${t.expires}</th><th>${t.renewal}</th>
        <th class="print-num">${t.monthly}</th>${includeNotes ? `<th>${t.notes}</th>` : ""}
      </tr></thead><tbody>${serviceRows(rows)}</tbody></table>`
      : `<p class="print-empty">${esc(emptyText)}</p>`}
    </section>`;

  return `<article class="print-report" lang="${language}">
    <header class="print-head">
      <h1>${esc(t.title)}</h1>
      <p>${t.generated}: ${esc(data.generatedAt)} · ${t.range}: ${esc(rangeText)}</p>
    </header>
    <section class="print-section">
      <h2>${t.overview}</h2>
      <div class="print-stats">
        ${[[t.services, data.summary.services], [t.expiringSoon, data.summary.expiringSoon],
          [t.expired, data.summary.expired], [t.archived, data.summary.archived],
          [t.skills, data.summary.skills], [t.templates, data.summary.templates]]
          .map(([label, value]) => `<div><span>${esc(label)}</span><strong>${number(value)}</strong></div>`).join("")}
      </div>
      <ul class="print-lines">
        <li>${t.monthlyCost}: ${data.monthlyCosts.length
          ? data.monthlyCosts.map((entry) => amount(entry.monthlyCost, entry.currency)).join(" · ")
          : esc(t.noPaid)}</li>
        ${data.annualEstimates.map((entry) => `<li>${data.year} ${t.annualEstimate} (${entry.currency}): ${amount(entry.estimatedAnnualCost, entry.currency)} (${t.annualized} ${amount(entry.annualSubscription, entry.currency)} + ${t.usageCost} ${amount(entry.usageCost, entry.currency)}, ${t.monthlyAverage} ${amount(entry.monthlyAverage, entry.currency)})</li>`).join("")}
        ${data.usageTotals.map((entry) => `<li>${t.usageTotals} (${entry.currency}): ${amount(entry.cost, entry.currency)} · ${number(entry.requests)} ${t.requests} · ${number(entry.totalTokens)} Token · ${number(entry.recordCount)} ${t.records}</li>`).join("")}
        ${data.summary.expiredPaidServices ? `<li>${esc(t.expiredPaid(data.summary.expiredPaidServices))}</li>` : ""}
        ${data.invalidUsageRecords ? `<li>${esc(t.invalid(data.invalidUsageRecords))}</li>` : ""}
      </ul>
    </section>
    ${serviceTable(t.serviceTable, data.services, t.noServices)}
    ${data.options.includeArchived ? serviceTable(t.archivedTable, data.archivedServices, t.noArchived) : ""}
    <section class="print-section">
      <h2>${t.usageByModel}</h2>
      ${data.usageModels.length ? `<table class="print-table"><thead><tr>
        <th>${t.model}</th><th class="print-num">${t.records}</th><th class="print-num">${t.requests}</th>
        <th class="print-num">${t.input}</th><th class="print-num">${t.output}</th>
        <th class="print-num">${t.cached}</th><th class="print-num">${t.totalTokens}</th>
        <th class="print-num">${t.cost}</th><th class="print-num">${t.share}</th>
      </tr></thead><tbody>${data.usageModels.map((entry) => `<tr>
        <td><strong>${esc(entry.model)}</strong></td>
        <td class="print-num">${number(entry.recordCount)}</td>
        <td class="print-num">${number(entry.requests)}</td>
        <td class="print-num">${number(entry.inputTokens)}</td>
        <td class="print-num">${number(entry.outputTokens)}</td>
        <td class="print-num">${number(entry.cachedTokens)}</td>
        <td class="print-num">${number(entry.totalTokens)}</td>
        <td class="print-num">${amount(entry.cost, entry.currency)}</td>
        <td class="print-num">${entry.costSharePercent.toFixed(0)}%</td>
      </tr>`).join("")}</tbody></table>` : `<p class="print-empty">${esc(t.noUsage)}</p>`}
    </section>
    ${data.recentUsage.length ? `<section class="print-section">
      <h2>${t.recentUsage}</h2>
      <table class="print-table"><thead><tr>
        <th>${t.date}</th><th>${t.model}</th><th class="print-num">${t.requests}</th>
        <th class="print-num">${t.totalTokens}</th><th class="print-num">${t.cost}</th>
      </tr></thead><tbody>${data.recentUsage.map((record) => `<tr>
        <td>${esc(record.date)}</td><td>${esc(record.model)}</td>
        <td class="print-num">${number(record.requests)}</td>
        <td class="print-num">${number(record.totalTokens)}</td>
        <td class="print-num">${amount(record.cost, record.currency)}</td>
      </tr>`).join("")}</tbody></table>
      ${data.truncatedUsageRecords ? `<p class="print-note">${esc(t.truncated(data.truncatedUsageRecords))}</p>` : ""}
    </section>` : ""}
    <footer class="print-foot">${esc(t.method)}</footer>
  </article>`;
}

// ===== 第 18 次定时迭代：无障碍与键盘操作改进 =====
// 纯逻辑部分：命令面板键盘导航、快捷键守卫、减少动态效果、
// 进度条语义、列表结果播报与颜色对比度校验，供 app.js 与测试共用。

export const KEYBOARD_SHORTCUTS = Object.freeze([
  Object.freeze({ keys: "Ctrl/Cmd + K", action: "打开 / 关闭命令面板" }),
  Object.freeze({ keys: "↑ / ↓ / Home / End", action: "在命令面板中移动选择（Home / End 跳到首尾）" }),
  Object.freeze({ keys: "Enter", action: "执行选中的命令" }),
  Object.freeze({ keys: "Esc", action: "关闭命令面板并回到打开前的位置" }),
  Object.freeze({ keys: "/", action: "聚焦服务搜索框" }),
  Object.freeze({ keys: "Ctrl/Cmd + Z", action: "撤销最近一次删除（输入框内保留文本撤销）" }),
]);

// 命令面板选项 id 与输入框 aria-activedescendant 共用同一生成规则。
export function paletteOptionId(index) {
  return `palette-option-${Math.max(0, Math.trunc(Number(index) || 0))}`;
}

// 命令面板键盘导航：上下循环移动，Home/End 跳首尾，
// PageUp/PageDown 一次跳 10 项；无选项或未知按键时保持钳制后的当前下标。
export function nextPaletteIndex(current, count, key) {
  const total = Math.max(0, Math.trunc(Number(count) || 0));
  if (!total) return 0;
  const index = Math.min(Math.max(0, Math.trunc(Number(current) || 0)), total - 1);
  switch (key) {
    case "ArrowDown": return (index + 1) % total;
    case "ArrowUp": return (index - 1 + total) % total;
    case "Home": return 0;
    case "End": return total - 1;
    case "PageDown": return Math.min(index + 10, total - 1);
    case "PageUp": return Math.max(index - 10, 0);
    default: return index;
  }
}

// 输入框 / 文本域 / 下拉 / 可编辑区域里不拦截单键快捷键，
// 避免打字时误触（例如在备注里输入「/」）。
export function isEditableShortcutTarget(target = {}) {
  if (target?.isContentEditable) return true;
  return ["INPUT", "TEXTAREA", "SELECT"].includes(
    String(target?.tagName || "").toUpperCase());
}

export function shouldHandleSearchShortcut(event = {}, target = {}) {
  return event.key === "/" && !event.ctrlKey && !event.metaKey
    && !event.altKey && !isEditableShortcutTarget(target);
}

// 尊重系统「减少动态效果」：开启时所有程序滚动改为立即跳转。
export function scrollBehaviorForMotion(prefersReducedMotion = false) {
  return prefersReducedMotion ? "auto" : "smooth";
}

// 剩余额度进度条的 ARIA 数值：钳制到 0–100 并取整，
// 读屏播报与视觉宽度使用同一数值。
export function progressBarState(percent) {
  const value = Math.min(100, Math.max(0, Math.round(Number(percent) || 0)));
  return { valueMin: 0, valueMax: 100, valueNow: value, valueText: `${value}%` };
}

// 服务列表结果数播报文案（视觉隐藏的 status 区域使用），
// 代替整表 aria-live，避免每次按键都朗读全部卡片。
export function serviceListResultText(count, language = "zh-CN") {
  const total = Math.max(0, Math.trunc(Number(count) || 0));
  return normalizeLanguage(language) === "en"
    ? `${total} service${total === 1 ? "" : "s"} shown`
    : `当前显示 ${total} 个服务`;
}

// WCAG 相对亮度与对比度（支持 #rgb / #rrggbb），非法颜色返回 null。
function parseHexColor(value) {
  const match = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(String(value || "").trim());
  if (!match) return null;
  const hex = match[1].length === 3
    ? [...match[1]].map((char) => char + char).join("") : match[1];
  return [0, 2, 4].map((offset) => parseInt(hex.slice(offset, offset + 2), 16) / 255);
}

export function relativeLuminance(color) {
  const rgb = parseHexColor(color);
  if (!rgb) return null;
  const [r, g, b] = rgb.map((channel) =>
    channel <= 0.03928 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

export function contrastRatio(foreground, background) {
  const first = relativeLuminance(foreground);
  const second = relativeLuminance(background);
  if (first === null || second === null) return null;
  const [lighter, darker] = first >= second ? [first, second] : [second, first];
  return (lighter + 0.05) / (darker + 0.05);
}

// 与 styles.css 变量保持一致的关键文字配色；测试逐对校验达到
// WCAG AA 正文 4.5:1，避免改色时悄悄跌破可读下限。
export const THEME_CONTRAST_PAIRS = Object.freeze([
  Object.freeze({ label: "浅色正文", foreground: "#172033", background: "#ffffff" }),
  Object.freeze({ label: "浅色次要文字", foreground: "#5b6678", background: "#f6f7fb" }),
  Object.freeze({ label: "浅色主按钮", foreground: "#ffffff", background: "#6d5df6" }),
  Object.freeze({ label: "浅色强调链接", foreground: "#6d5df6", background: "#ffffff" }),
  Object.freeze({ label: "浅色危险徽章", foreground: "#c81e12", background: "#fef3f2" }),
  Object.freeze({ label: "浅色警告徽章", foreground: "#b54708", background: "#fffaeb" }),
  Object.freeze({ label: "浅色正常徽章", foreground: "#067647", background: "#ecfdf3" }),
  Object.freeze({ label: "页眉渐变末端文字", foreground: "#ffffff", background: "#007373" }),
  Object.freeze({ label: "深色正文", foreground: "#f2f4f8", background: "#191e2b" }),
  Object.freeze({ label: "深色次要文字", foreground: "#a7b0c0", background: "#10131c" }),
  Object.freeze({ label: "深色主按钮", foreground: "#17102e", background: "#9b8cff" }),
  Object.freeze({ label: "深色强调链接", foreground: "#9b8cff", background: "#191e2b" }),
  Object.freeze({ label: "深色危险徽章", foreground: "#f97066", background: "#55160c" }),
  Object.freeze({ label: "深色警告徽章", foreground: "#fdb022", background: "#4e2e09" }),
  Object.freeze({ label: "深色正常徽章", foreground: "#32d583", background: "#053321" }),
]);
