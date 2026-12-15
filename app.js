import { APP_VERSION, BUDGET_KEY, MODEL_PRICES_KEY, SERVICE_PRESETS, SKILLS_KEY, STATUS_PAGES_KEY, STORAGE_KEY, TEMPLATES_KEY, USAGE_KEY, applyOpenRouterBalance, budgetStatus, buildBackup, buildMarkdownReport, calculateModelCost, estimateTokens, expiringItems, fetchOpenRouterAccount, fetchOpenRouterModels, filterCommands, generateApiCode, generateSkillInstallCommand, getPreset, normalizeModelPrice, normalizeSkill, normalizeStatusPage, normalizeTemplate, normalizeUsage, parseBackup, parseCsv, parseImport, parseTemplatesImport, predictExhaustion, presetFormValues, remainingPercent, renewItem, renewalCycleLabel, searchModelPrices, searchOpenRouterModels, searchSkills, searchStatusPages, searchTemplates, SORT_OPTIONS, SORT_PREFERENCE_KEY, normalizeSortOption, sortItemsBy, statusFor, summarize, summarizeUsage, toCsv, validateItem, getOpenAiCompatPreset, isLocalBaseUrl, testOpenAiCompatible, MCP_PRESETS, buildMcpConfigs, getMcpPreset, mergeMcpConfig, applySkillUpdate, buildAnnualCostMarkdown, buildSkillUpdateChecklist, buildSkillUpdateChecklistMarkdown, markSkillChecked, normalizeBudgetSettings, skillUpdateStatus, summarizeAnnualCosts, summarizeSkillUpdateChecks, archiveItem, unarchiveItem, duplicateItem, isArchived, previewServiceImport, previewTemplatesImport, previewBackupImport, mergeImportedItems, mergeImportedTemplates, buildImportPreviewMarkdown, LANGUAGE_KEY, normalizeLanguage, localizeText, sortOptionLabel, THEME_KEY, THEME_OPTIONS, normalizeTheme, resolveTheme, themeLabel, buildCalendarExport, SERVICE_CATEGORY_SUGGESTIONS, UNCATEGORIZED_CATEGORY, applyBulkEdit, collectServiceCategories, collectServiceTags, matchesServiceCategoryTag, normalizeServiceCategory, normalizeTags, serviceCategory, serviceTags, BACKUP_REMINDER_KEY, backupDateLabel, backupReminderLabel, backupReminderStatus, markBackupExported, normalizeBackupReminderState, snoozeBackupReminder, buildPrintReportHtml, deleteRecordsWithUndo, isUndoEntryExpired, pruneUndoStack, restoreDeletedRecords, undoDeleteMessage, KEYBOARD_SHORTCUTS, isEditableShortcutTarget, nextPaletteIndex, paletteOptionId, progressBarState, scrollBehaviorForMotion, serviceListResultText, shouldHandleSearchShortcut, escapeHtml, safeHttpUrl } from "./logic.js";

const $ = (id) => document.getElementById(id);
// 第 18 次定时迭代：无障碍与键盘操作。程序滚动尊重系统「减少动态效果」。
const reducedMotionQuery = matchMedia("(prefers-reduced-motion: reduce)");
const scrollBehavior = () => scrollBehaviorForMotion(reducedMotionQuery.matches);
let items = [];
// 排序偏好只存本地；未知或旧值回退到默认的紧急程度排序。
let sortOption = normalizeSortOption(localStorage.getItem(SORT_PREFERENCE_KEY));
// 第 11 次定时迭代：英文界面切换。语言偏好只存本地并随全量备份导出；
// 翻译只作用于界面文案，用户填写内容与导出报告保持原文。
let language = normalizeLanguage(localStorage.getItem(LANGUAGE_KEY));
// 第 12 次定时迭代：深色 / 浅色主题。默认跟随系统，偏好只存本地
// 并随全量备份导出；固定浅色 / 深色时不再受系统深浅影响。
let themePreference = normalizeTheme(localStorage.getItem(THEME_KEY));
// 第 15 次定时迭代：数据备份提醒。上次备份时间、延后与数据指纹只存
// 本机；只有开关与周期设置随全量备份导出。数据分区变量在后面才
// 初始化，backupReminderReady 置真前不渲染，避免引用未初始化变量。
let backupReminderState = normalizeBackupReminderState({});
let backupReminderReady = false;
function saveBackupReminderState() { persistState(); }
function scheduleBackupReminderRender() {
  if (backupReminderReady) queueMicrotask(renderBackupReminder);
}
const L = (text) => localizeText(text, language);

// ===== v2.0 纯后端：业务数据全部存服务端 SQLite =====
// localStorage 只保留访问令牌与语言/主题/排序首屏缓存；
// 后端不可达时显示横幅且不降级到本地存储，避免数据分叉。
const TOKEN_KEY = "quota-watch:token";
let stateReady = false;
let persistTimer = null;
let persistInFlight = false;
let persistDirty = false;

function backendBanner() {
  let banner = $("backendBanner");
  if (!banner) {
    banner = document.createElement("div");
    banner.id = "backendBanner";
    banner.className = "backend-banner";
    banner.setAttribute("role", "alert");
    banner.hidden = true;
    document.body.prepend(banner);
  }
  return banner;
}
function showBackendBanner(message, retryLabel = "", onRetry = null) {
  const banner = backendBanner();
  banner.replaceChildren();
  const text = document.createElement("span");
  text.textContent = message;
  banner.append(text);
  if (retryLabel && onRetry) {
    const button = document.createElement("button");
    button.type = "button";
    button.textContent = retryLabel;
    button.addEventListener("click", onRetry);
    banner.append(button);
  }
  const close = document.createElement("button");
  close.type = "button";
  close.textContent = "关闭";
  close.addEventListener("click", () => { banner.hidden = true; });
  banner.append(close);
  banner.hidden = false;
}
function hideBackendBanner() { const b = $("backendBanner"); if (b) b.hidden = true; }

async function apiFetch(path, options = {}, retried = false) {
  const token = localStorage.getItem(TOKEN_KEY) || "";
  const response = await fetch(path, {
    ...options,
    headers: { "Content-Type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}), ...(options.headers || {}) },
  });
  if (response.status === 401 && !retried) {
    const entered = prompt("后端已启用访问令牌，请输入令牌：");
    if (entered) {
      localStorage.setItem(TOKEN_KEY, entered.trim());
      return apiFetch(path, options, true);
    }
  }
  if (!response.ok) {
    let detail = "";
    try { detail = (await response.json()).detail || ""; } catch { /* 非 JSON 错误 */ }
    throw new Error(detail || `后端请求失败（HTTP ${response.status}）`);
  }
  return response.status === 204 ? null : response.json();
}

function collectState() {
  return {
    items, skills, templates, usage, modelPrices, statusPages,
    settings: {
      budget: budgetSettings, sortOption, language, theme: themePreference,
      backupReminder: { enabled: backupReminderState.enabled, intervalDays: backupReminderState.intervalDays },
      backupReminderState,
    },
  };
}

async function flushPersist() {
  if (!stateReady || persistInFlight) return;
  persistInFlight = true;
  persistDirty = false;
  try {
    await apiFetch("/api/state", { method: "PUT", body: JSON.stringify(collectState()) });
    hideBackendBanner();
  } catch (error) {
    persistDirty = true; // 内存数据保留，等待重试，不丢修改
    showBackendBanner(`保存到后端失败：${error.message}。修改仍保留在本页，请确认后端运行后重试。`,
      "重试保存", () => flushPersist());
  } finally {
    persistInFlight = false;
    if (persistDirty && stateReady) {
      // 保存期间又有新修改时再发一次；失败时不自动循环，等用户点重试
      if (!backendBanner().hidden) return;
      persistTimer = setTimeout(flushPersist, 400);
    }
  }
}
function persistState() {
  if (!stateReady) return;
  persistDirty = true;
  clearTimeout(persistTimer);
  persistTimer = setTimeout(flushPersist, 400);
}
window.addEventListener("beforeunload", () => {
  if (!stateReady || !persistDirty) return;
  const token = localStorage.getItem(TOKEN_KEY) || "";
  fetch("/api/state", {
    method: "PUT", keepalive: true,
    headers: { "Content-Type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: JSON.stringify(collectState()),
  }).catch(() => {});
});

// 第 14 次定时迭代：分类、标签与批量编辑。勾选状态只存内存，刷新即清空，
// 不写入本地数据；分类/标签随服务记录一起保存与导出。
const selectedItemIds = new Set();
let visibleItemIds = [];

// 第 17 次定时迭代：删除撤销。被删记录只进内存撤销栈（20 秒窗口，
// 不落盘、不进备份/导出，刷新即失效）；可点提示条按钮、命令面板或
// Ctrl/Cmd+Z 恢复到原位置。连续删除时逐次撤销最近一次。
let undoStack = [];
let undoTimer = null;
let undoDismissedEntry = null;
let undoFeedback = null; // { zh, until } 恢复完成后的短暂反馈（存中文模板，渲染时按语言本地化）
function undoCollectionHandlers(collection) {
  switch (collection) {
    case "items": return { get: () => items, set: (v) => { items = v; }, save: () => save(), render: () => render() };
    case "skills": return { get: () => skills, set: (v) => { skills = v; }, save: () => saveList(SKILLS_KEY, skills), render: () => renderSkills() };
    case "templates": return { get: () => templates, set: (v) => { templates = v; }, save: () => saveList(TEMPLATES_KEY, templates), render: () => renderTemplates() };
    case "usage": return { get: () => usage, set: (v) => { usage = v; }, save: () => saveList(USAGE_KEY, usage), render: () => renderUsage() };
    case "modelPrices": return { get: () => modelPrices, set: (v) => { modelPrices = v; }, save: () => saveList(MODEL_PRICES_KEY, modelPrices), render: () => renderModelPrices() };
    case "statusPages": return { get: () => statusPages, set: (v) => { statusPages = v; }, save: () => saveList(STATUS_PAGES_KEY, statusPages), render: () => renderStatusPages() };
    default: return null;
  }
}
function renderUndoToast() {
  const toast = $("undoToast");
  if (!toast) return;
  undoStack = pruneUndoStack(undoStack);
  const entry = undoStack[undoStack.length - 1] || null;
  const feedback = undoFeedback && Date.now() < undoFeedback.until ? undoFeedback : null;
  if (!feedback) undoFeedback = null;
  if (entry && entry !== undoDismissedEntry) {
    toast.hidden = false;
    $("undoMessage").textContent = undoDeleteMessage(entry, language)
      + (undoStack.length > 1 ? (language === "en" ? ` (${undoStack.length} deletions can be undone)` : `（共 ${undoStack.length} 次删除可撤销）`) : "");
    $("undoDeleteBtn").hidden = false;
  } else if (feedback) {
    toast.hidden = false;
    $("undoMessage").textContent = L(feedback.zh);
    $("undoDeleteBtn").hidden = true;
  } else {
    toast.hidden = true;
  }
  if ((entry && entry !== undoDismissedEntry) || feedback) {
    if (!undoTimer) undoTimer = setInterval(renderUndoToast, 500);
  } else if (undoTimer) { clearInterval(undoTimer); undoTimer = null; }
}
function pushUndoEntry(entry) {
  if (!entry) return;
  undoStack = [...pruneUndoStack(undoStack), entry];
  undoDismissedEntry = null;
  undoFeedback = null;
  renderUndoToast();
}
function deleteWithUndo(collection, ids) {
  const handlers = undoCollectionHandlers(collection);
  if (!handlers) return { deleted: 0, undoEntry: null };
  const result = deleteRecordsWithUndo(collection, handlers.get(), ids);
  if (!result.deleted) return result;
  handlers.set(result.records);
  handlers.save();
  handlers.render();
  pushUndoEntry(result.undoEntry);
  // 被删记录的按钮随重渲染消失时焦点会落回 body；此时把焦点移到
  // 撤销按钮，键盘用户可直接回车撤销，不必从页首重新 Tab。
  if (document.activeElement === document.body) $("undoDeleteBtn")?.focus({ preventScroll: true });
  return result;
}
function undoLastDelete() {
  undoStack = pruneUndoStack(undoStack);
  const entry = undoStack.pop();
  if (!entry || isUndoEntryExpired(entry)) {
    undoFeedback = { zh: "没有可撤销的删除。", until: Date.now() + 4000 };
    renderUndoToast();
    return false;
  }
  const handlers = undoCollectionHandlers(entry.collection);
  const result = restoreDeletedRecords(handlers.get(), entry);
  handlers.set(result.records);
  handlers.save();
  handlers.render();
  undoDismissedEntry = null;
  undoFeedback = {
    zh: result.skipped
      ? `已恢复 ${result.restored} 条记录，另有 ${result.skipped} 条因已存在而跳过。`
      : `已恢复 ${result.restored} 条被删除的记录。`,
    until: Date.now() + 4000,
  };
  renderUndoToast();
  return result.restored > 0;
}
$("undoDeleteBtn")?.addEventListener("click", undoLastDelete);
$("undoDismissBtn")?.addEventListener("click", () => {
  // 关闭只隐藏提示，窗口内仍可用 Ctrl/Cmd+Z 或命令面板撤销。
  undoDismissedEntry = undoStack[undoStack.length - 1] || null;
  undoFeedback = null;
  renderUndoToast();
});

function save() { persistState(); scheduleBackupReminderRender(); }
function money(value, currency = "CNY") { try { return new Intl.NumberFormat(language, { style:"currency", currency }).format(Number(value || 0)); } catch { return `${currency} ${Number(value || 0)}`; } }

function renderCategoryTagFilters() {
  const categorySelect = $("categoryFilter");
  const tagSelect = $("tagFilter");
  if (!categorySelect || !tagSelect) return;
  const currentCategory = categorySelect.value;
  const currentTag = tagSelect.value;
  const categories = collectServiceCategories(items);
  categorySelect.innerHTML = `<option value="">${escapeHtml(L("全部分类"))}</option>`
    + categories.map((entry) => entry.category === UNCATEGORIZED_CATEGORY
      ? `<option value="${UNCATEGORIZED_CATEGORY}">${escapeHtml(L(`未分类（${entry.count}）`))}</option>`
      : `<option value="${escapeHtml(entry.category)}">${escapeHtml(entry.category)}（${entry.count}）</option>`).join("");
  categorySelect.value = [...categorySelect.options].some((option) => option.value === currentCategory) ? currentCategory : "";
  const tags = collectServiceTags(items);
  tagSelect.innerHTML = `<option value="">${escapeHtml(L("全部标签"))}</option>`
    + tags.map((entry) => `<option value="${escapeHtml(entry.tag)}">${escapeHtml(entry.tag)}（${entry.count}）</option>`).join("");
  tagSelect.value = [...tagSelect.options].some((option) => option.value === currentTag) ? currentTag : "";
  const suggestions = [...new Set([...SERVICE_CATEGORY_SUGGESTIONS,
    ...categories.map((entry) => entry.category).filter((entry) => entry !== UNCATEGORIZED_CATEGORY)])];
  $("categorySuggestions").innerHTML = suggestions.map((entry) => `<option value="${escapeHtml(entry)}"></option>`).join("");
}
function renderBulkState() {
  const count = selectedItemIds.size;
  if ($("bulkSelectedCount")) $("bulkSelectedCount").textContent = L(`已选 ${count} 个服务`);
  for (const id of ["bulkApplyBtn", "bulkClearCategoryBtn", "bulkArchiveBtn", "bulkRestoreBtn", "bulkDeleteBtn", "bulkClearSelectionBtn"]) {
    if ($(id)) $(id).disabled = count === 0;
  }
  if ($("bulkSelectVisibleBtn")) $("bulkSelectVisibleBtn").disabled = visibleItemIds.length === 0;
}
function render() {
  const summary = summarize(items);
  $("statServices").textContent = summary.services;
  $("statSoon").textContent = summary.expiringSoon;
  $("statExpired").textContent = summary.expired;
  $("statCost").textContent = money(summary.monthlyCost);

  // 记录被删除/导入覆盖后，清掉已不存在的勾选，避免批量操作作用到幽灵 id。
  const existingIds = new Set(items.map((item) => String(item.id)));
  for (const id of [...selectedItemIds]) if (!existingIds.has(id)) selectedItemIds.delete(id);
  renderCategoryTagFilters();
  const query = $("search").value;
  const filter = $("filter").value;
  const visible = sortItemsBy(items, sortOption).filter((item) => {
    const status = statusFor(item, new Date(), language).key;
    const archived = isArchived(item);
    // 已归档服务默认不出现在日常列表与状态筛选里，只在「已归档」/「全部（含已归档）」下可见。
    const matchesFilter = filter === "allWithArchived"
      || (filter === "archived" ? archived
        : !archived && (filter === "all" || status === filter || (filter === "soon" && status === "urgent")));
    return matchesFilter && matchesServiceCategoryTag(item, {
      category: $("categoryFilter").value, tag: $("tagFilter").value, query,
    });
  });
  visibleItemIds = visible.map((item) => String(item.id));
  renderBulkState();
  const resultText = serviceListResultText(visible.length, language);
  if ($("listResultCount") && $("listResultCount").textContent !== resultText) {
    $("listResultCount").textContent = resultText;
  }
  // 重渲染会销毁卡片内当前聚焦的勾选框/按钮（如空格勾选后），
  // 先记下其 data 属性，渲染后把焦点还给等价元素。
  const activeInCards = document.activeElement?.closest?.("#cards") ? document.activeElement : null;
  const focusKey = activeInCards ? Object.entries(activeInCards.dataset || {})[0] : null;
  $("listMessage").dataset.archivedCount = summary.archived;
  if (!$("listMessage").dataset.sticky) {
    $("listMessage").textContent = summary.archived
      ? L(`已归档 ${summary.archived} 个服务（不计入统计、月费与到期通知），在筛选里选「已归档」可查看、恢复或复制。`) : "";
  }

  $("cards").innerHTML = visible.length ? visible.map((item) => {
    const status = statusFor(item, new Date(), language);
    const percent = remainingPercent(item);
    const archived = isArchived(item);
    const category = serviceCategory(item);
    const tags = serviceTags(item);
    const selected = selectedItemIds.has(String(item.id));
    return `<article class="card${archived ? " archived" : ""}${selected ? " selected" : ""}">
      <label class="card-select"><input type="checkbox" data-select-item="${escapeHtml(item.id)}" ${selected ? "checked" : ""} aria-label="${escapeHtml(L("选择服务"))} ${escapeHtml(item.name)}" /> ${L("选择服务")}</label>
      <div class="card-head"><div><h3>${escapeHtml(item.name)}</h3><div class="plan">${escapeHtml(item.plan || L("未填写套餐"))}</div></div><span class="badge ${archived ? "archived" : status.key}">${archived ? L("已归档") : status.label}</span></div>
      <div class="meta"><div><span>${L("分类")}</span><span data-no-i18n>${escapeHtml(category || L("未分类"))}</span></div></div>
      ${tags.length ? `<div class="tags" data-no-i18n>${tags.map((tag) => `<span class="tag">${escapeHtml(tag)}</span>`).join("")}</div>` : ""}
      <div class="progress" role="progressbar" aria-label="${escapeHtml(L("剩余额度比例"))} ${escapeHtml(item.name)}" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${progressBarState(percent).valueNow}" aria-valuetext="${progressBarState(percent).valueText}"><i style="width:${percent}%"></i></div>
      <div>${Number(item.remainingCredits || 0).toLocaleString(language)} / ${Number(item.totalCredits || 0).toLocaleString(language)} ${escapeHtml(item.unit)}（${percent.toFixed(0)}%）</div>
      <div class="meta"><div><span>${L("到期日期")}</span>${escapeHtml(item.expiresAt || "—")}</div><div><span>${L("月费")}</span>${money(item.monthlyCost, item.currency)}</div><div><span>${L("续费周期")}</span>${renewalCycleLabel(item.renewalCycle, language)}${item.lastRenewedAt ? L(`（上次续期 ${item.lastRenewedAt}）`) : ""}</div>${archived ? `<div><span>${L("归档日期")}</span>${escapeHtml(item.archivedAt || "—")}</div>` : ""}</div>
      ${item.notes ? `<p class="notes">${escapeHtml(item.notes)}</p>` : ""}
      <div class="card-actions">${!archived && item.renewalCycle && item.renewalCycle !== "none" ? `<button data-renew="${escapeHtml(item.id)}" aria-label="${escapeHtml(L(`一键续期 ${item.name}`))}">${L("一键续期")}</button>` : ""}<button data-duplicate="${escapeHtml(item.id)}" aria-label="${escapeHtml(L(`复制 ${item.name}`))}">${L("复制")}</button>${archived ? `<button data-unarchive="${escapeHtml(item.id)}" aria-label="${escapeHtml(L(`恢复 ${item.name}`))}">${L("恢复")}</button>` : `<button data-archive="${escapeHtml(item.id)}" aria-label="${escapeHtml(L(`归档 ${item.name}`))}">${L("归档")}</button>`}<button data-edit="${escapeHtml(item.id)}" aria-label="${escapeHtml(L(`编辑 ${item.name}`))}">${L("编辑")}</button><button data-delete="${escapeHtml(item.id)}" aria-label="${escapeHtml(L(`删除 ${item.name}`))}">${L("删除")}</button>${safeHttpUrl(item.url) ? `<a href="${escapeHtml(safeHttpUrl(item.url))}" target="_blank" rel="noreferrer" aria-label="${escapeHtml(L(`官网 ${item.name}`))}">${L("官网")}</a>` : ""}</div>
    </article>`;
  }).join("") : `<div class="empty">${L(filter === "archived" ? "还没有已归档的服务。停订或不再使用的服务可以归档收起，记录保留、不计入统计。" : "还没有符合条件的服务。添加第一条，或点击“填入示例”看看效果。")}</div>`;
  if (focusKey) {
    const [dataName, dataValue] = focusKey;
    const attr = `data-${dataName.replace(/[A-Z]/g, (char) => `-${char.toLowerCase()}`)}`;
    document.querySelector(`#cards [${attr}="${CSS.escape(dataValue)}"]`)?.focus({ preventScroll: true });
  }
}

function readForm() {
  return {
    id: $("id").value || crypto.randomUUID(),
    name: $("name").value.trim(), plan: $("plan").value.trim(),
    category: normalizeServiceCategory($("category").value),
    tags: normalizeTags($("tags").value),
    totalCredits: Number($("totalCredits").value) || 0,
    remainingCredits: Number($("remainingCredits").value) || 0,
    unit: $("unit").value.trim() || "credits",
    monthlyCost: Number($("monthlyCost").value) || 0,
    currency: $("currency").value, expiresAt: $("expiresAt").value,
    renewalCycle: $("renewalCycle").value, lastRenewedAt: $("lastRenewedAt").value,
    url: $("url").value.trim(), notes: $("notes").value.trim(),
    archived: $("archived").value === "true", archivedAt: $("archivedAt").value,
  };
}

$("itemForm").addEventListener("submit", (event) => {
  event.preventDefault();
  const item = readForm();
  const errors = validateItem(item);
  if (errors.length) { $("message").textContent = errors.join("；"); return; }
  const index = items.findIndex((entry) => entry.id === item.id);
  if (index >= 0) items[index] = item; else items.push(item);
  save(); event.target.reset(); $("unit").value = "credits"; $("renewalCycle").value = "none"; $("lastRenewedAt").value = ""; $("archived").value = "false"; $("archivedAt").value = ""; $("id").value = ""; setFormTitle("add"); $("message").textContent = ""; $("presetHint").textContent = ""; render();
});
$("resetBtn").addEventListener("click", () => { $("itemForm").reset(); $("unit").value = "credits"; $("renewalCycle").value = "none"; $("lastRenewedAt").value = ""; $("archived").value = "false"; $("archivedAt").value = ""; $("id").value = ""; setFormTitle("add"); $("presetHint").textContent = ""; });
$("search").addEventListener("input", () => { delete $("listMessage").dataset.sticky; render(); });
$("filter").addEventListener("change", () => { delete $("listMessage").dataset.sticky; render(); });
$("categoryFilter").addEventListener("change", () => { delete $("listMessage").dataset.sticky; render(); });
$("tagFilter").addEventListener("change", () => { delete $("listMessage").dataset.sticky; render(); });
// 排序选项：下拉选项由 logic.js 的 SORT_OPTIONS 生成，与逻辑层保持一致。
function renderSortOptions() {
  $("sortSelect").innerHTML = SORT_OPTIONS.map((option) =>
    `<option value="${option.id}">${language === "en" ? "Sort: " : "排序："}${escapeHtml(sortOptionLabel(option.id, language))}</option>`).join("");
  $("sortSelect").value = sortOption;
}
renderSortOptions();
function applySortOption(value) {
  sortOption = normalizeSortOption(value);
  $("sortSelect").value = sortOption;
  localStorage.setItem(SORT_PREFERENCE_KEY, sortOption); // 首屏缓存，权威值在后端
  persistState();
  render();
}
$("sortSelect").value = sortOption;
$("sortSelect").addEventListener("change", (event) => applySortOption(event.target.value));
$("cards").addEventListener("click", (event) => {
  const renewId = event.target.dataset.renew;
  if (renewId) {
    const index = items.findIndex((entry) => entry.id === renewId);
    const renewed = index >= 0 ? renewItem(items[index]) : null;
    if (renewed && confirm(language === "en"
      ? `Renew “${items[index].name}” (${renewalCycleLabel(renewed.renewalCycle, language)}) until ${renewed.expiresAt} and reset remaining credits to the total?`
      : `将「${items[index].name}」按${renewalCycleLabel(renewed.renewalCycle)}续期到 ${renewed.expiresAt}，并把剩余额度重置为总额度？`)) {
      items[index] = renewed; save(); render();
    }
  }
  const duplicateId = event.target.dataset.duplicate;
  if (duplicateId) {
    const source = items.find((entry) => entry.id === duplicateId);
    if (source) {
      const copy = duplicateItem(source, items);
      items.push(copy); save();
      // 副本是未归档状态：若当前只看已归档，切回全部以便立刻看到并编辑副本。
      if ($("filter").value === "archived") $("filter").value = "all";
      $("listMessage").dataset.sticky = "1";
      $("listMessage").textContent = L(`已复制为「${copy.name}」，请按新账号/套餐修改额度、月费与到期日。`);
      render();
    }
  }
  const archiveId = event.target.dataset.archive;
  if (archiveId) {
    const index = items.findIndex((entry) => entry.id === archiveId);
    if (index >= 0 && confirm(language === "en"
      ? `Archive “${items[index].name}”? The record is kept and can be restored anytime, but it will no longer count toward statistics, monthly cost, or expiry notifications.`
      : `将「${items[index].name}」归档？记录保留、可随时恢复，但不再计入统计、月费与到期通知。`)) {
      items[index] = archiveItem(items[index]); save();
      delete $("listMessage").dataset.sticky; render();
    }
  }
  const unarchiveId = event.target.dataset.unarchive;
  if (unarchiveId) {
    const index = items.findIndex((entry) => entry.id === unarchiveId);
    if (index >= 0) {
      items[index] = unarchiveItem(items[index]); save();
      if ($("filter").value === "archived") $("filter").value = "all";
      delete $("listMessage").dataset.sticky; render();
    }
  }
  const editId = event.target.dataset.edit;
  const deleteId = event.target.dataset.delete;
  if (editId) {
    const item = items.find((entry) => entry.id === editId);
    for (const key of ["id","name","plan","totalCredits","remainingCredits","unit","monthlyCost","currency","expiresAt","renewalCycle","lastRenewedAt","url","notes","archivedAt"]) $(key).value = item[key] ?? "";
    $("category").value = serviceCategory(item);
    $("tags").value = serviceTags(item).join(", ");
    $("archived").value = isArchived(item) ? "true" : "false";
    setFormTitle("edit", item.name); window.scrollTo({ top: 0, behavior: scrollBehavior() }); $("name").focus({ preventScroll: true });
  }
  if (deleteId && confirm(L("确定删除这条记录吗？删除后 20 秒内可撤销。"))) deleteWithUndo("items", [deleteId]);
});

// 批量编辑：勾选只存内存；应用时只改用户明确填写的字段。
$("cards").addEventListener("change", (event) => {
  const id = event.target.dataset?.selectItem;
  if (!id) return;
  if (event.target.checked) selectedItemIds.add(String(id));
  else selectedItemIds.delete(String(id));
  render();
});
function applyBulk(changes, { clearSelection = false } = {}) {
  if (!selectedItemIds.size) { $("bulkMessage").textContent = L("请先勾选要批量编辑的服务。"); return; }
  const result = applyBulkEdit(items, selectedItemIds, changes);
  items = result.items;
  if (clearSelection) selectedItemIds.clear();
  save(); render();
  $("bulkMessage").textContent = result.updated
    ? L(`已批量更新 ${result.updated} 个服务。`)
    : L("没有变化：所选服务已经是目标状态。");
}
$("bulkSelectVisibleBtn").addEventListener("click", () => {
  for (const id of visibleItemIds) selectedItemIds.add(id);
  render();
});
$("bulkClearSelectionBtn").addEventListener("click", () => { selectedItemIds.clear(); render(); });
$("bulkApplyBtn").addEventListener("click", () => {
  const changes = {};
  const category = normalizeServiceCategory($("bulkCategory").value);
  if (category) changes.category = category;
  const addTags = normalizeTags($("bulkAddTags").value);
  const removeTags = normalizeTags($("bulkRemoveTags").value);
  if (addTags.length) changes.addTags = addTags;
  if (removeTags.length) changes.removeTags = removeTags;
  if ($("bulkRenewalCycle").value) changes.renewalCycle = $("bulkRenewalCycle").value;
  if (!Object.keys(changes).length) {
    $("bulkMessage").textContent = L("请先填写要批量修改的分类、标签或续费周期。");
    return;
  }
  applyBulk(changes);
});
$("bulkClearCategoryBtn").addEventListener("click", () => applyBulk({ category: "" }));
$("bulkArchiveBtn").addEventListener("click", () => {
  if (selectedItemIds.size && confirm(language === "en"
    ? `Archive ${selectedItemIds.size} selected service(s)? Records are kept and can be restored.`
    : `将所选 ${selectedItemIds.size} 个服务归档？记录保留、可随时恢复。`)) applyBulk({ archived: true });
});
$("bulkRestoreBtn").addEventListener("click", () => applyBulk({ archived: false }));
$("bulkDeleteBtn").addEventListener("click", () => {
  if (!selectedItemIds.size) { $("bulkMessage").textContent = L("请先勾选要批量编辑的服务。"); return; }
  if (!confirm(language === "en"
    ? `Delete ${selectedItemIds.size} selected service(s)? You can undo within 20 seconds.`
    : `删除所选 ${selectedItemIds.size} 个服务？删除后 20 秒内可撤销。`)) return;
  const ids = [...selectedItemIds];
  selectedItemIds.clear();
  const result = deleteWithUndo("items", ids);
  $("bulkMessage").textContent = L(`已批量删除 ${result.deleted} 个服务。`);
});
$("presetList").innerHTML = SERVICE_PRESETS.map((preset) =>
  `<button type="button" class="preset-btn" data-preset="${preset.id}" title="${escapeHtml(preset.hint)}">${escapeHtml(preset.name)}</button>`).join("");
$("presetList").addEventListener("click", (event) => {
  const values = presetFormValues(event.target.dataset.preset);
  if (!values) return;
  // 预设是新建一条记录：清掉编辑中的 id，避免覆盖已有服务。
  $("id").value = "";
  for (const [key, value] of Object.entries(values)) {
    $(key).value = key === "archived" ? String(value) : key === "tags" ? value.join(", ") : value;
  }
  setFormTitle("preset", values.name);
  $("message").textContent = "";
  $("presetHint").textContent = `${getPreset(event.target.dataset.preset).hint}。已预填名称、套餐、单位与官网，请补上你的额度、月费和到期日后保存。`;
  $("totalCredits").focus();
});
$("sampleBtn").addEventListener("click", () => {
  const inDays = (days) => new Date(Date.now() + days * 86400000).toISOString().slice(0, 10);
  items = [
    { id: crypto.randomUUID(), name:"Qoder", plan:"Bot Credits", totalCredits:1000, remainingCredits:760, unit:"credits", monthlyCost:0, currency:"CNY", expiresAt:inDays(3), renewalCycle:"monthly", lastRenewedAt:"", url:"https://qoder.com", category:"编程工具", tags:["编程", "额度包"], notes:"示例数据：请改成你的真实额度" },
    { id: crypto.randomUUID(), name:"OpenRouter", plan:"API Credits", totalCredits:50, remainingCredits:31.5, unit:"USD", monthlyCost:0, currency:"CNY", expiresAt:"", renewalCycle:"none", lastRenewedAt:"", category:"API 服务", tags:["API", "余额"], url:"https://openrouter.ai", notes:"示例数据" },
    { id: crypto.randomUUID(), name:"Manus", plan:"Pro", totalCredits:4000, remainingCredits:1250, unit:"credits", monthlyCost:140, currency:"CNY", expiresAt:inDays(12), renewalCycle:"monthly", lastRenewedAt:"", category:"AI 助手", tags:["Agent", "订阅"], url:"https://manus.im", notes:"示例数据" },
  ];
  save(); render();
});
$("exportBtn").addEventListener("click", () => {
  const blob = new Blob([JSON.stringify({ version:1, exportedAt:new Date().toISOString(), items }, null, 2)], { type:"application/json" });
  const link = Object.assign(document.createElement("a"), { href:URL.createObjectURL(blob), download:"quota-watch.json" });
  link.click(); URL.revokeObjectURL(link.href);
});
// 第 10 次定时迭代：导入预览与校验报告。服务 / 模板 / 全量备份导入都先
// 在这里预览校验，确认后才写入本地数据；错误行跳过、警告行自动修正，
// 没有可导入记录时禁止导入，避免选错文件覆盖现有数据。
let pendingImport = null;
let importPreviewTrigger = null;
function showImportPreview(preview, filename, apply, { allowMerge = true, replaceLabel = "覆盖导入" } = {}) {
  pendingImport = { preview, filename, apply };
  const titles = { services: "服务导入预览与校验报告", templates: "模板导入预览与校验报告", backup: "全量备份恢复预览与校验报告" };
  $("importPreviewTitle").textContent = titles[preview.kind] || "导入预览与校验报告";
  $("importPreviewFile").textContent = filename;
  const cards = [
    ["记录总数", preview.total], ["可导入", preview.importable], ["跳过（错误）", preview.skipped],
    ["错误", `${preview.errorCount} 条`], ["警告", `${preview.warningCount} 条`],
    ...(preview.kind === "backup"
      ? [["预算设置", preview.hasBudget ? "包含（将覆盖）" : "不包含（保留当前）"]]
      : [["与现有重复", `${preview.duplicateExisting || 0} 条`], ["文件内重复", `${preview.duplicateWithinFile || 0} 条`]]),
    ...(preview.kind === "services" ? [["其中已归档", preview.archivedCount || 0]] : []),
  ];
  $("importPreviewSummary").innerHTML = cards.map(([label, value]) =>
    `<article><span>${escapeHtml(label)}</span><strong>${escapeHtml(value)}</strong></article>`).join("");
  $("importPreviewSections").innerHTML = preview.kind === "backup" && preview.sections?.length
    ? preview.sections.map((section) => `<article class="mini-item"><h3>${escapeHtml(section.label)}</h3><p>备份中 ${section.total} 条，可恢复 ${section.importable} 条，跳过 ${section.skipped} 条；当前本地 ${section.existing} 条（恢复后将被覆盖）</p></article>`).join("")
    : "";
  const statusLabels = { ok: "正常", warning: "警告（自动修正）", error: "错误（跳过）" };
  $("importPreviewRows").innerHTML = preview.previewRows?.length
    ? preview.previewRows.slice(0, 20).map((row) => `<article class="mini-item"><h3>第 ${row.row} 行 · ${escapeHtml(row.name)}${row.plan ? `（${escapeHtml(row.plan)}）` : ""}</h3><p>${statusLabels[row.status] || row.status}${row.issueCount ? ` · ${row.issueCount} 个问题` : ""}${preview.kind === "services" && row.status !== "error" ? ` · 剩余 ${Number(row.remainingCredits || 0).toLocaleString()} / ${Number(row.totalCredits || 0).toLocaleString()} ${escapeHtml(row.unit || "")} · 月费 ${money(row.monthlyCost, row.currency)} · 到期 ${escapeHtml(row.expiresAt || "—")}${row.archived ? " · 已归档" : ""}${row.category ? ` · 分类 ${escapeHtml(row.category)}` : ""}${row.tags?.length ? ` · 标签 ${escapeHtml(row.tags.join("、"))}` : ""}` : ""}</p></article>`).join("")
      + (preview.previewRows.length > 20 ? `<div class="empty">还有 ${preview.previewRows.length - 20} 条记录未在此列出，完整清单见校验报告。</div>` : "")
    : "";
  $("importPreviewIssues").innerHTML = preview.issues?.length
    ? preview.issues.slice(0, 50).map((issue) => `<article class="mini-item"><p>[${issue.level === "error" ? "错误" : "警告"}]${issue.row ? ` 第 ${issue.row} 行` : " 文件级"}${issue.field ? ` · ${escapeHtml(issue.field)}` : ""}：${escapeHtml(issue.message)}</p></article>`).join("")
      + (preview.issues.length > 50 ? `<div class="empty">还有 ${preview.issues.length - 50} 条问题未在此列出，完整清单见校验报告。</div>` : "")
    : `<div class="empty">校验通过：没有发现问题，全部记录可直接导入。</div>`;
  $("importReplaceBtn").textContent = replaceLabel;
  $("importReplaceBtn").disabled = !preview.canImport;
  $("importMergeBtn").hidden = !allowMerge;
  $("importMergeBtn").disabled = !preview.canImport;
  $("importPreviewMessage").textContent = preview.canImport
    ? (allowMerge
      ? "覆盖导入将替换全部现有记录；合并导入同 id 更新、同名同套餐跳过、其余追加。"
      : "确认后将覆盖当前全部本地数据。")
    : `不能导入：${preview.fatalError}`;
  importPreviewTrigger = document.activeElement;
  $("importPreviewPanel").hidden = false;
  $("importPreviewPanel").scrollIntoView({ behavior: scrollBehavior() });
  // 焦点移到预览标题，键盘/读屏用户直接落到校验结果而不是停在文件框。
  $("importPreviewTitle").focus({ preventScroll: true });
}
function hideImportPreview() {
  pendingImport = null; $("importPreviewPanel").hidden = true;
  if (importPreviewTrigger?.isConnected) importPreviewTrigger.focus({ preventScroll: true });
  importPreviewTrigger = null;
}
function applyPendingImport(mode) {
  if (!pendingImport?.preview.canImport) return;
  const message = pendingImport.apply(mode);
  hideImportPreview();
  $("listMessage").dataset.sticky = "1";
  $("listMessage").textContent = message;
  render();
}
$("importReplaceBtn").addEventListener("click", () => applyPendingImport("replace"));
$("importMergeBtn").addEventListener("click", () => applyPendingImport("merge"));
$("importCancelBtn").addEventListener("click", hideImportPreview);
$("importReportCopyBtn").addEventListener("click", (event) => {
  if (pendingImport) copyText(buildImportPreviewMarkdown(pendingImport.preview, { filename: pendingImport.filename }), event.target);
});
$("importReportDownloadBtn").addEventListener("click", () => {
  if (pendingImport) downloadFile("quota-watch-import-report.md",
    buildImportPreviewMarkdown(pendingImport.preview, { filename: pendingImport.filename }), "text/markdown;charset=utf-8");
});
$("importInput").addEventListener("change", async (event) => {
  const file = event.target.files[0]; if (!file) return;
  try {
    const preview = previewServiceImport(await file.text(), { filename: file.name, existingItems: items });
    showImportPreview(preview, file.name, (mode) => {
      if (mode === "merge") {
        const result = mergeImportedItems(items, preview.items);
        items = result.items; save(); render();
        return `服务合并导入完成：新增 ${result.added} 个，更新 ${result.updated} 个，跳过重复 ${result.skippedDuplicates} 个${preview.skipped ? `，另有 ${preview.skipped} 行因错误跳过` : ""}。`;
      }
      items = preview.items; save(); render();
      return `服务覆盖导入完成：共 ${preview.importable} 个${preview.skipped ? `，${preview.skipped} 行因错误跳过` : ""}。`;
    });
  } catch (error) { alert(`导入失败：${error.message}`); }
  event.target.value = "";
});
render();

$("exportCsvBtn").addEventListener("click", () => {
  const blob = new Blob(["\ufeff" + toCsv(items)], { type:"text/csv;charset=utf-8" });
  const link = Object.assign(document.createElement("a"), { href:URL.createObjectURL(blob), download:"quota-watch.csv" });
  link.click(); URL.revokeObjectURL(link.href);
});
$("notifyBtn").addEventListener("click", async () => {
  if (!("Notification" in window)) { alert(L("当前浏览器不支持通知")); return; }
  const permission = await Notification.requestPermission();
  if (permission !== "granted") { alert(L("通知权限未开启")); return; }
  const due = expiringItems(items, 14);
  new Notification(language === "en" ? "QuotaWatch expiry reminder" : "QuotaWatch 到期提醒", { body: due.length ? due.map((item) => `${item.name}: ${statusFor(item, new Date(), language).label}`).join("\n") : L("未来 14 天没有服务到期"), icon:"icon.svg" });
});
$("appVersion").textContent = `QuotaWatch v${APP_VERSION}`;
if ("serviceWorker" in navigator) navigator.serviceWorker.register("sw.js").catch(() => {});


function saveList(key, value) { persistState(); scheduleBackupReminderRender(); }
async function copyText(text, button) {
  try { await navigator.clipboard.writeText(text); const old = button.textContent; button.textContent = "已复制"; setTimeout(() => button.textContent = old, 1200); }
  catch { prompt("复制下面的内容：", text); }
}
function tagsHtml(tags = []) { return tags.length ? `<div class="tags">${tags.map((tag) => `<span class="tag">${escapeHtml(tag)}</span>`).join("")}</div>` : ""; }

// Skills 收藏夹
let skills = [];
function renderSkills() {
  const visible = searchSkills(skills, $("skillSearch").value);
  $("skillList").innerHTML = visible.length ? visible.map((skill) => `<article class="mini-item">
    <h3>${escapeHtml(skill.name)}${skill.version ? ` <span class="hint">${escapeHtml(skill.version)}</span>` : ""}</h3>${skill.purpose ? `<p>${escapeHtml(skill.purpose)}</p>` : ""}${tagsHtml(skill.tags)}
    <p>更新检查：${escapeHtml(skillUpdateStatus(skill).label)}${skill.lastCheckedAt ? ` · 上次检查 ${escapeHtml(skill.lastCheckedAt)}` : ""}（每 ${skill.checkIntervalDays} 天）</p>
    ${skill.installCommand ? `<code>${escapeHtml(skill.installCommand)}</code>` : ""}
    <div class="card-actions">${skill.installCommand ? `<button data-copy-skill="${escapeHtml(skill.id)}">复制安装命令</button>` : ""}${safeHttpUrl(skill.source) ? `<a href="${escapeHtml(safeHttpUrl(skill.source))}" target="_blank" rel="noreferrer">来源</a>` : ""}<button data-edit-skill="${escapeHtml(skill.id)}">编辑</button><button data-delete-skill="${escapeHtml(skill.id)}">删除</button></div>
  </article>`).join("") : `<div class="empty">还没有收藏 Skill。</div>`;
  renderSkillChecklist();
}
$("skillForm").addEventListener("submit", (event) => {
  event.preventDefault();
  const skill = normalizeSkill({ id:$("skillId").value || undefined, name:$("skillName").value, source:$("skillSource").value, purpose:$("skillPurpose").value, tags:$("skillTags").value, installCommand:$("skillInstallCommand").value,
    version:$("skillVersion").value, latestVersion:$("skillLatestVersion").value, lastCheckedAt:$("skillLastCheckedAt").value, checkIntervalDays:$("skillCheckIntervalDays").value });
  const index = skills.findIndex((entry) => entry.id === skill.id);
  if (index >= 0) skills[index] = skill; else skills.unshift(skill);
  saveList(SKILLS_KEY, skills); event.target.reset(); $("skillId").value = ""; $("skillCheckIntervalDays").value = "30"; renderSkills();
});
$("skillResetBtn").addEventListener("click", () => { $("skillForm").reset(); $("skillId").value = ""; $("skillCheckIntervalDays").value = "30"; });
$("skillSearch").addEventListener("input", renderSkills);
$("skillList").addEventListener("click", (event) => {
  const copyId = event.target.dataset.copySkill, editId = event.target.dataset.editSkill, deleteId = event.target.dataset.deleteSkill;
  if (copyId) copyText(skills.find((entry) => entry.id === copyId)?.installCommand || "", event.target);
  if (editId) { const skill = skills.find((entry) => entry.id === editId); $("skillId").value = skill.id; $("skillName").value = skill.name; $("skillSource").value = skill.source; $("skillPurpose").value = skill.purpose; $("skillTags").value = skill.tags.join(", "); $("skillInstallCommand").value = skill.installCommand;
    $("skillVersion").value = skill.version; $("skillLatestVersion").value = skill.latestVersion;
    $("skillLastCheckedAt").value = skill.lastCheckedAt; $("skillCheckIntervalDays").value = skill.checkIntervalDays;
    $("skillsPanel").scrollIntoView({ behavior: scrollBehavior() }); $("skillName").focus({ preventScroll: true }); }
  if (deleteId && confirm("删除这个 Skill 收藏吗？删除后 20 秒内可撤销。")) deleteWithUndo("skills", [deleteId]);
});

// 第 6 次定时迭代：Skill 更新检查清单（本地，不联网；版本由用户核对后填入）
function renderSkillChecklist() {
  const summary = summarizeSkillUpdateChecks(skills);
  $("skillCheckSummary").innerHTML = [
    ["收藏 Skill", summary.total], ["有新版本", summary.updateAvailable],
    ["待检查", summary.due], ["正常 / 已最新", summary.ok],
  ].map(([label, value]) => `<article><span>${label}</span><strong>${value}</strong></article>`).join("");
  const filter = $("skillCheckFilter").value;
  const checklist = buildSkillUpdateChecklist(skills).filter(({ status }) =>
    filter === "all" || status.key === filter
    || (filter === "due" && ["overdue", "never_checked", "due_soon"].includes(status.key)));
  $("skillCheckList").innerHTML = checklist.length ? checklist.map(({ skill, status, updateCommand }) => `<article class="mini-item">
    <h3>${escapeHtml(skill.name)} <span class="badge ${status.key === "update_available" || status.key === "overdue" ? "urgent" : status.key === "ok" ? "" : "soon"}">${escapeHtml(status.label)}</span></h3>
    <p>版本 ${escapeHtml(skill.version || "未知")}${skill.latestVersion ? ` → 最新 ${escapeHtml(skill.latestVersion)}` : ""} · 上次检查 ${escapeHtml(skill.lastCheckedAt || "从未")} · 下次检查 ${escapeHtml(status.nextCheckAt || "立即")}（每 ${skill.checkIntervalDays} 天）</p>
    ${updateCommand ? `<code>${escapeHtml(updateCommand)}</code>` : ""}
    <label>核对到的最新版本<input data-latest-version="${escapeHtml(skill.id)}" value="${escapeHtml(skill.latestVersion)}" placeholder="例如 1.3.0" /></label>
    <div class="card-actions">
      <button data-mark-checked="${escapeHtml(skill.id)}">标记已检查</button>
      ${status.hasUpdate ? `<button data-apply-update="${escapeHtml(skill.id)}">已更新到最新版</button>` : ""}
      ${updateCommand ? `<button data-copy-update-command="${escapeHtml(skill.id)}">复制更新命令</button>` : ""}
      ${safeHttpUrl(skill.source) ? `<a href="${escapeHtml(safeHttpUrl(skill.source))}" target="_blank" rel="noreferrer">打开来源核对</a>` : ""}
    </div>
  </article>`).join("") : `<div class="empty">${skills.length ? "没有符合筛选条件的 Skill。" : "还没有收藏 Skill，先在上方 Skills 收藏夹添加。"}</div>`;
}
$("skillCheckFilter").addEventListener("change", renderSkillChecklist);
$("skillCheckList").addEventListener("click", (event) => {
  const markId = event.target.dataset.markChecked;
  const applyId = event.target.dataset.applyUpdate;
  const copyId = event.target.dataset.copyUpdateCommand;
  const updateSkill = (id, updater, message) => {
    const index = skills.findIndex((entry) => entry.id === id);
    if (index < 0) return;
    skills[index] = updater(skills[index]);
    saveList(SKILLS_KEY, skills); renderSkills();
    $("skillCheckMessage").textContent = message;
  };
  if (markId) {
    const input = document.querySelector(`[data-latest-version="${markId}"]`);
    updateSkill(markId, (skill) => markSkillChecked(skill, { latestVersion: input?.value ?? "" }),
      "已记录本次检查，下次检查日期已按间隔顺延。");
  }
  if (applyId) updateSkill(applyId, (skill) => applySkillUpdate(skill), "已把当前版本对齐到最新版本。");
  if (copyId) {
    const entry = buildSkillUpdateChecklist(skills).find(({ skill }) => skill.id === copyId);
    if (entry?.updateCommand) copyText(entry.updateCommand, event.target);
  }
});
$("skillCheckCopyBtn").addEventListener("click", (event) => copyText(buildSkillUpdateChecklistMarkdown(skills), event.target));
$("skillCheckDownloadBtn").addEventListener("click", () => {
  const blob = new Blob([buildSkillUpdateChecklistMarkdown(skills)], { type:"text/markdown;charset=utf-8" });
  const link = Object.assign(document.createElement("a"), { href:URL.createObjectURL(blob), download:"skill-update-checklist.md" });
  link.click(); URL.revokeObjectURL(link.href);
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
let templates = [];
function renderTemplates() {
  const visible = searchTemplates(templates, $("templateSearch").value);
  $("templateList").innerHTML = visible.length ? visible.map((template) => `<article class="mini-item">
    <h3>${escapeHtml(template.title)}</h3><p>${escapeHtml(template.category)}</p>${tagsHtml(template.tags)}<p>${escapeHtml(template.content)}</p>
    <div class="card-actions"><button data-copy-template="${escapeHtml(template.id)}">复制模板</button><button data-edit-template="${escapeHtml(template.id)}">编辑</button><button data-delete-template="${escapeHtml(template.id)}">删除</button></div>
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
  if (editId) { const template = templates.find((entry) => entry.id === editId); $("templateId").value = template.id; $("templateTitle").value = template.title; $("templateCategory").value = template.category; $("templateTags").value = template.tags.join(", "); $("templateContent").value = template.content; $("templatesPanel").scrollIntoView({ behavior: scrollBehavior() }); $("templateTitle").focus({ preventScroll: true }); }
  if (deleteId && confirm("删除这个模板吗？删除后 20 秒内可撤销。")) deleteWithUndo("templates", [deleteId]);
});
$("templateExportBtn").addEventListener("click", () => {
  const blob = new Blob([JSON.stringify({ version:1, exportedAt:new Date().toISOString(), templates }, null, 2)], { type:"application/json" });
  const link = Object.assign(document.createElement("a"), { href:URL.createObjectURL(blob), download:"quota-watch-templates.json" });
  link.click(); URL.revokeObjectURL(link.href);
});
$("templateImportInput").addEventListener("change", async (event) => {
  const file = event.target.files[0]; if (!file) return;
  try {
    const preview = previewTemplatesImport(await file.text(), { existingTemplates: templates });
    showImportPreview(preview, file.name, (mode) => {
      if (mode === "merge") {
        const result = mergeImportedTemplates(templates, preview.templates);
        templates = result.templates; saveList(TEMPLATES_KEY, templates); renderTemplates();
        return `模板合并导入完成：新增 ${result.added} 个，更新 ${result.updated} 个，跳过重复 ${result.skippedDuplicates} 个${preview.skipped ? `，另有 ${preview.skipped} 行因错误跳过` : ""}。`;
      }
      templates = preview.templates; saveList(TEMPLATES_KEY, templates); renderTemplates();
      return `模板覆盖导入完成：共 ${preview.importable} 个${preview.skipped ? `，${preview.skipped} 行因错误跳过` : ""}。`;
    });
  } catch (error) { alert(`模板导入失败：${error.message}`); }
  event.target.value = "";
});

// 模型调用用量记录
let usage = [];
function renderUsage() {
  const summary = summarizeUsage(usage);
  $("usageSummary").innerHTML = summary.length ? summary.map((entry) => `<article><span>${escapeHtml(entry.model)}</span><strong>${money(entry.cost, entry.currency)}</strong><span>${entry.requests.toLocaleString()} 次请求 · ${entry.totalTokens.toLocaleString()} Token</span></article>`).join("") : "";
  $("usageList").innerHTML = usage.length ? [...usage].reverse().map((record) => `<article class="mini-item">
    <h3>${escapeHtml(record.model)} · ${escapeHtml(record.date)}</h3>
    <p>${record.requests.toLocaleString()} 次请求，输入 ${record.inputTokens.toLocaleString()} / 输出 ${record.outputTokens.toLocaleString()} / 缓存 ${record.cachedTokens.toLocaleString()} Token，成本 ${money(record.cost, record.currency)}</p>
    <div class="card-actions"><button data-delete-usage="${escapeHtml(record.id)}">删除</button></div>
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
  if (deleteId && confirm("删除这条用量记录吗？删除后 20 秒内可撤销。")) deleteWithUndo("usage", [deleteId]);
});

renderSkills(); renderCost(); renderTemplates(); renderUsage();



// 第 3 次定时迭代：OpenRouter 余额与模型信息（默认关闭，Key 仅内存使用、不保存）
let openRouterCredits = null;
let openRouterModels = [];
function renderOpenRouterModels() {
  const visible = searchOpenRouterModels(openRouterModels, $("openRouterModelSearch").value, 30);
  $("openRouterModelList").innerHTML = openRouterModels.length
    ? (visible.length ? visible.map((model) => `<article class="mini-item">
        <h3>${escapeHtml(model.name)}</h3>
        <p><code>${escapeHtml(model.id)}</code>${model.contextLength ? ` · 上下文 ${model.contextLength.toLocaleString()}` : ""} · 输入 $${model.inputPricePerMillion.toFixed(4)} / 输出 $${model.outputPricePerMillion.toFixed(4)}（每百万 Token）</p>
        <div class="card-actions"><button data-apply-openrouter-model="${escapeHtml(model.id)}">套用到成本计算器</button><button data-save-openrouter-price="${escapeHtml(model.id)}">存入价格预设库</button></div>
      </article>`).join("") : `<div class="empty">没有匹配的模型。</div>`)
    : "";
}
function setOpenRouterEnabled() {
  const enabled = $("openRouterEnabled").checked;
  $("openRouterKey").disabled = !enabled;
  $("openRouterQueryBtn").disabled = !enabled;
  $("openRouterModelsBtn").disabled = !enabled;
  if (!enabled) { $("openRouterKey").value = ""; $("openRouterMessage").textContent = "查询已关闭，Key 已清除。"; }
}
$("openRouterEnabled").addEventListener("change", setOpenRouterEnabled);
$("openRouterClearBtn").addEventListener("click", () => { $("openRouterKey").value = ""; $("openRouterMessage").textContent = "Key 已清除。"; });
$("openRouterQueryBtn").addEventListener("click", async () => {
  const button = $("openRouterQueryBtn");
  button.disabled = true; $("openRouterMessage").textContent = "查询中…";
  try {
    const { keyInfo, credits, creditsErrorStatus } = await fetchOpenRouterAccount({
      enabled: $("openRouterEnabled").checked, apiKey: $("openRouterKey").value,
    });
    openRouterCredits = credits;
    $("openRouterSyncBtn").disabled = !credits;
    const usd = (value) => value === null ? "—" : money(value, "USD");
    $("openRouterResult").innerHTML = [
      ["账户余额", credits ? usd(credits.balance) : "未查到"],
      ["累计充值 / 用量", credits ? `${usd(credits.totalCredits)} / ${usd(credits.totalUsage)}` : "—"],
      ["Key 累计用量", usd(keyInfo.usage)],
      ["Key 今日 / 本周 / 本月", `${usd(keyInfo.usageDaily)} / ${usd(keyInfo.usageWeekly)} / ${usd(keyInfo.usageMonthly)}`],
      ["Key 消费上限", keyInfo.limit === null ? "无上限" : usd(keyInfo.limit)],
      ["上限剩余", keyInfo.limitRemaining === null ? "—" : `${usd(keyInfo.limitRemaining)}${keyInfo.limitReset ? `（${escapeHtml(keyInfo.limitReset)} 重置）` : ""}`],
      ["免费层", keyInfo.isFreeTier ? "是" : "否"],
    ].map(([label, value]) => `<article><span>${label}</span><strong>${value}</strong></article>`).join("");
    $("openRouterMessage").textContent = credits
      ? "查询完成，可把余额同步到服务记录。"
      : `Key 用量查询完成；账户余额未查到${creditsErrorStatus ? `（HTTP ${creditsErrorStatus}，余额接口可能需要 Management Key）` : ""}。`;
  } catch (error) {
    $("openRouterMessage").textContent = `查询失败：${error.message}。请检查 Key 与网络后重试。`;
  } finally { button.disabled = !$("openRouterEnabled").checked; }
});
$("openRouterModelsBtn").addEventListener("click", async () => {
  const button = $("openRouterModelsBtn");
  button.disabled = true; $("openRouterMessage").textContent = "查询模型中…";
  try {
    openRouterModels = await fetchOpenRouterModels({ enabled: $("openRouterEnabled").checked });
    renderOpenRouterModels();
    $("openRouterMessage").textContent = `已查询到 ${openRouterModels.length} 个模型，可搜索并套用价格。`;
  } catch (error) {
    $("openRouterMessage").textContent = `模型查询失败：${error.message}。`;
  } finally { button.disabled = !$("openRouterEnabled").checked; }
});
$("openRouterModelSearch").addEventListener("input", renderOpenRouterModels);
$("openRouterModelList").addEventListener("click", (event) => {
  const applyId = event.target.dataset.applyOpenrouterModel;
  const saveId = event.target.dataset.saveOpenrouterPrice;
  const model = openRouterModels.find((entry) => entry.id === (applyId || saveId));
  if (!model) return;
  if (applyId) {
    $("costModel").value = model.id; $("costCurrency").value = "USD";
    $("costInputPrice").value = model.inputPricePerMillion; $("costOutputPrice").value = model.outputPricePerMillion;
    $("costCachedPrice").value = 0; renderCost();
    $("calculatorPanel").scrollIntoView({ behavior: scrollBehavior() });
  }
  if (saveId) {
    modelPrices.unshift(normalizeModelPrice({ model:model.id, currency:"USD",
      inputPricePerMillion:model.inputPricePerMillion, outputPricePerMillion:model.outputPricePerMillion, cachedPricePerMillion:0 }));
    saveList(MODEL_PRICES_KEY, modelPrices); renderModelPrices();
    $("openRouterMessage").textContent = `已把 ${model.id} 存入模型价格预设库。`;
  }
});
$("openRouterSyncBtn").addEventListener("click", () => {
  if (!openRouterCredits) return;
  if (!confirm(`把 OpenRouter 余额 $${openRouterCredits.balance.toFixed(2)}（累计充值 $${openRouterCredits.totalCredits.toFixed(2)}）同步到服务记录？`)) return;
  items = applyOpenRouterBalance(items, openRouterCredits);
  save(); render();
  $("openRouterMessage").textContent = "已同步到服务记录。";
  window.scrollTo({ top:0, behavior: scrollBehavior() });
});

// 第 4 次定时迭代：OpenAI-compatible API 连通性测试（默认关闭，Key 默认不保存、仅内存使用）
const apiTestFieldIds = ["apiTestPreset", "apiTestBaseUrl", "apiTestModel", "apiTestMode", "apiTestKey", "apiTestPrompt"];
function setApiTestEnabled() {
  const enabled = $("apiTestEnabled").checked;
  for (const id of apiTestFieldIds) $(id).disabled = !enabled;
  $("apiTestRunBtn").disabled = !enabled;
  $("apiTestToCodeBtn").disabled = !enabled;
  if (!enabled) { $("apiTestKey").value = ""; $("apiTestMessage").textContent = "测试已关闭，Key 已清除。"; }
}
$("apiTestEnabled").addEventListener("change", setApiTestEnabled);
$("apiTestClearBtn").addEventListener("click", () => { $("apiTestKey").value = ""; $("apiTestMessage").textContent = "Key 已清除。"; });
$("apiTestPreset").addEventListener("change", () => {
  const preset = getOpenAiCompatPreset($("apiTestPreset").value);
  if (!preset) return;
  $("apiTestBaseUrl").value = preset.baseUrl;
  if (preset.model) $("apiTestModel").value = preset.model;
  $("apiTestMessage").textContent = preset.needsKey
    ? `已填入 ${preset.name} 预设，请填写 API Key（不保存）后测试。`
    : `已填入 ${preset.name} 预设，本地服务通常不需要 Key，请确认服务已启动。`;
});
$("apiTestToCodeBtn").addEventListener("click", () => {
  if ($("apiTestBaseUrl").value.trim()) $("apiBaseUrl").value = $("apiTestBaseUrl").value.trim().replace(/\/+$/, "");
  if ($("apiTestModel").value.trim()) $("apiModel").value = $("apiTestModel").value.trim();
  renderApiCode();
  $("apiCodePanel").scrollIntoView({ behavior: scrollBehavior() });
});
$("apiTestRunBtn").addEventListener("click", async () => {
  const button = $("apiTestRunBtn");
  button.disabled = true; $("apiTestMessage").textContent = "测试中…";
  $("apiTestResult").innerHTML = ""; $("apiTestModelList").innerHTML = "";
  try {
    const result = await testOpenAiCompatible({
      enabled: $("apiTestEnabled").checked,
      baseUrl: $("apiTestBaseUrl").value,
      apiKey: $("apiTestKey").value,
      model: $("apiTestModel").value,
      mode: $("apiTestMode").value,
      prompt: $("apiTestPrompt").value,
    });
    const rows = [
      ["结果", result.ok ? "连通成功" : "连通失败"],
      ["Base URL", escapeHtml(result.baseUrl)],
      ["状态码", result.status === null ? "无响应" : `HTTP ${result.status}`],
      ["耗时", `${result.latencyMs} ms`],
    ];
    if (result.ok && result.mode === "models") {
      rows.push(["模型数量", String(result.modelCount)]);
      if (result.modelAvailable !== null) rows.push(["所填模型", result.modelAvailable ? "在模型列表中" : "不在模型列表中，请核对模型名"]);
    }
    if (result.ok && result.mode === "chat") {
      rows.push(["实际模型", escapeHtml(result.model || result.requestedModel || "—")]);
      rows.push(["回复", escapeHtml(result.reply || "（空回复）")]);
      rows.push(["Token（输入/输出/总计）", `${result.promptTokens ?? "—"} / ${result.completionTokens ?? "—"} / ${result.totalTokens ?? "—"}`]);
    }
    if (!result.ok) {
      rows.push(["错误", escapeHtml(result.error)]);
      rows.push(["排查提示", escapeHtml(result.hint)]);
    }
    $("apiTestResult").innerHTML = rows.map(([label, value]) => `<article><span>${label}</span><strong>${value}</strong></article>`).join("");
    if (result.ok && result.mode === "models" && result.models.length) {
      const shown = result.models.slice(0, 50);
      $("apiTestModelList").innerHTML = shown.map((id) => `<article class="mini-item">
        <h3><code>${escapeHtml(id)}</code></h3>
        <div class="card-actions"><button data-use-api-test-model="${escapeHtml(id)}">填入模型名</button></div>
      </article>`).join("") + (result.models.length > shown.length ? `<div class="empty">仅显示前 ${shown.length} 个，共 ${result.models.length} 个模型。</div>` : "");
    }
    $("apiTestMessage").textContent = result.ok
      ? `测试完成${isLocalBaseUrl(result.baseUrl) ? "（本地服务）" : ""}。Key 未保存，可点「清除 Key」立即清除。`
      : "测试未通过，请按排查提示检查后重试。Key 未保存。";
  } catch (error) {
    $("apiTestMessage").textContent = `无法开始测试：${error.message}`;
  } finally { button.disabled = !$("apiTestEnabled").checked; }
});
$("apiTestModelList").addEventListener("click", (event) => {
  const modelId = event.target.dataset.useApiTestModel;
  if (!modelId) return;
  $("apiTestModel").value = modelId;
  $("apiTestMessage").textContent = `已填入模型 ${modelId}，可切换到对话测试再测一次。`;
});

// ===== 手动功能（不计入定时迭代进度）=====
function downloadFile(name, content, type) {
  const blob = new Blob([content], { type });
  const link = Object.assign(document.createElement("a"), { href: URL.createObjectURL(blob), download: name });
  link.click(); URL.revokeObjectURL(link.href);
}

// 1. 模型价格预设库
let modelPrices = [];
function renderModelPrices() {
  const visible = searchModelPrices(modelPrices, $("priceSearch").value);
  $("priceList").innerHTML = visible.length ? visible.map((entry) => `<article class="mini-item">
    <h3>${escapeHtml(entry.model)}</h3>
    <p>输入 ${entry.inputPricePerMillion} / 输出 ${entry.outputPricePerMillion} / 缓存 ${entry.cachedPricePerMillion} ${escapeHtml(entry.currency)}（每百万 Token）</p>
    <div class="card-actions"><button data-apply-price="${escapeHtml(entry.id)}">套用到成本计算器</button><button data-delete-price="${escapeHtml(entry.id)}">删除</button></div>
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
    $("calculatorPanel").scrollIntoView({ behavior: scrollBehavior() });
  }
  if (deleteId && confirm("删除这个价格预设吗？删除后 20 秒内可撤销。")) deleteWithUndo("modelPrices", [deleteId]);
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
  $("calculatorPanel").scrollIntoView({ behavior: scrollBehavior() });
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
    saveList(SKILLS_KEY, skills); renderSkills(); $("skillsPanel").scrollIntoView({ behavior: scrollBehavior() });
  });
}
$("skillInstallForm").addEventListener("input", renderInstallCommand);

// 第 5 次定时迭代：MCP 配置生成器（纯本地生成，不保存表单；密钥默认占位符）
$("mcpPreset").innerHTML = `<option value="">自定义</option>` + MCP_PRESETS.map((preset) =>
  `<option value="${preset.id}">${escapeHtml(preset.name)}</option>`).join("");
function readMcpInput() {
  return {
    name: $("mcpName").value, transport: $("mcpTransport").value,
    command: $("mcpCommand").value, args: $("mcpArgs").value, env: $("mcpEnv").value,
    url: $("mcpUrl").value, headers: $("mcpHeaders").value,
  };
}
function setMcpTransport() {
  const http = $("mcpTransport").value === "http";
  $("mcpCommand").disabled = http; $("mcpArgs").disabled = http; $("mcpEnv").disabled = http;
  $("mcpUrl").disabled = !http; $("mcpHeaders").disabled = !http;
}
function renderMcpConfigs() {
  setMcpTransport();
  const result = buildMcpConfigs(readMcpInput(), { placeholderSecrets: $("mcpPlaceholderSecrets").checked });
  $("mcpDownloadBtn").disabled = !result.ok;
  if (!result.ok) {
    $("mcpResult").innerHTML = `<div class="empty">${result.errors.map(escapeHtml).join("；")}</div>`;
    $("mcpMessage").textContent = "补齐必填项后自动生成四种客户端配置。";
    return result;
  }
  const cards = [
    ["通用 JSON（Claude Desktop / Cursor / Windsurf / Cline）", result.configs.mcpServers],
    ["VS Code（.vscode/mcp.json）", result.configs.vscode],
    ["Codex（~/.codex/config.toml）", result.configs.codexToml],
    ["Claude Code 命令", result.configs.claudeCodeCli],
  ];
  $("mcpResult").innerHTML = cards.map(([label, value], index) => `<article class="mini-item">
    <h3>${label}</h3><pre>${escapeHtml(value)}</pre>
    <div class="card-actions"><button data-copy-mcp="${index}">复制配置</button></div></article>`).join("");
  $("mcpResult").querySelectorAll("[data-copy-mcp]").forEach((button) => {
    button.addEventListener("click", () => copyText(cards[Number(button.dataset.copyMcp)][1], button));
  });
  $("mcpMessage").textContent = result.warnings.length
    ? `已生成。注意：${result.warnings.join("；")}`
    : "已生成四种客户端配置，复制后粘贴到对应客户端即可。";
  return result;
}
$("mcpPreset").addEventListener("change", () => {
  const preset = getMcpPreset($("mcpPreset").value);
  if (!preset) { renderMcpConfigs(); return; }
  $("mcpName").value = preset.serverName;
  $("mcpTransport").value = preset.transport;
  $("mcpCommand").value = preset.command || "";
  $("mcpArgs").value = (preset.args || []).join("\n");
  $("mcpEnv").value = preset.env || "";
  $("mcpUrl").value = preset.url || "";
  $("mcpHeaders").value = preset.headers || "";
  renderMcpConfigs();
  $("mcpMessage").textContent = `${preset.hint}。${$("mcpMessage").textContent}`;
});
$("mcpForm").addEventListener("input", renderMcpConfigs);
$("mcpDownloadBtn").addEventListener("click", () => {
  const result = renderMcpConfigs();
  if (result.ok) downloadFile("mcp.json", result.configs.mcpServers, "application/json");
});
$("mcpMergeBtn").addEventListener("click", () => {
  const result = mergeMcpConfig($("mcpMergeInput").value, readMcpInput(), {
    client: $("mcpMergeClient").value,
    replace: $("mcpMergeReplace").checked,
    placeholderSecrets: $("mcpPlaceholderSecrets").checked,
  });
  $("mcpMergeCopyBtn").disabled = !result.ok;
  $("mcpMergeDownloadBtn").disabled = !result.ok;
  if (!result.ok) {
    $("mcpMergeOutput").value = "";
    $("mcpMergeMessage").textContent = result.errors.join("；");
    return;
  }
  $("mcpMergeOutput").value = result.text;
  $("mcpMergeMessage").textContent = `合并完成${result.conflict ? "（已覆盖同名服务器）" : ""}，原有其他服务器已保留。${result.warnings.length ? `注意：${result.warnings.join("；")}` : ""}`;
});
$("mcpMergeCopyBtn").addEventListener("click", (event) => copyText($("mcpMergeOutput").value, event.target));
$("mcpMergeDownloadBtn").addEventListener("click", () => downloadFile("mcp-merged.json", $("mcpMergeOutput").value, "application/json"));
$("mcpPreset").value = "filesystem";
$("mcpPreset").dispatchEvent(new Event("change"));

// 5. 额度耗尽预测
function renderExhaustion() {
  const result = predictExhaustion({ remaining:$("exhaustRemaining").value, dailyUse:$("exhaustDaily").value });
  $("exhaustResult").innerHTML = [["预计可用天数", result.days === null ? "不限" : result.days.toFixed(1)],
    ["预计耗尽日期", result.date || "—"], ["说明", result.label]]
    .map(([label, value]) => `<article><span>${label}</span><strong>${escapeHtml(value)}</strong></article>`).join("");
}
$("exhaustForm").addEventListener("input", renderExhaustion);

// 6. AI 服务状态页收藏
let statusPages = [];
function renderStatusPages() {
  const visible = searchStatusPages(statusPages, $("statusSearch").value);
  $("statusList").innerHTML = visible.length ? visible.map((entry) => `<article class="mini-item">
    <h3>${escapeHtml(entry.name)}</h3>${entry.notes ? `<p>${escapeHtml(entry.notes)}</p>` : ""}
    <div class="card-actions">${safeHttpUrl(entry.url) ? `<a href="${escapeHtml(safeHttpUrl(entry.url))}" target="_blank" rel="noreferrer">打开状态页</a>` : ""}<button data-delete-status="${escapeHtml(entry.id)}">删除</button></div>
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
  if (deleteId && confirm("删除这个状态页收藏吗？删除后 20 秒内可撤销。")) deleteWithUndo("statusPages", [deleteId]);
});

// 7. 预算告警阈值
let budgetSettings = normalizeBudgetSettings({});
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
  budgetSettings = normalizeBudgetSettings({ ...budgetSettings, budget:Number($("budgetAmount").value) || 0, alertPercent:Number($("budgetAlertPercent").value) || 0 });
  persistState(); renderBudget();
});
new MutationObserver(renderBudget).observe($("statCost"), { childList:true, characterData:true, subtree:true });

// 第 7 次定时迭代：年度成本与预算统计（订阅年化 + 当年用量，按币种不换算）
function syncAnnualCostForm() {
  if (!$("annualYear").value) $("annualYear").value = new Date().getFullYear();
  $("annualBudgetAmount").value = budgetSettings.annualBudget;
  $("annualBudgetCurrency").value = budgetSettings.annualCurrency;
  $("annualAlertPercent").value = budgetSettings.annualAlertPercent;
}
function annualCostOptions() {
  return {
    items, usage,
    year: Number($("annualYear").value) || new Date().getFullYear(),
    annualBudget: budgetSettings.annualBudget,
    alertPercent: budgetSettings.annualAlertPercent,
    budgetCurrency: budgetSettings.annualCurrency,
  };
}
function renderAnnualCosts() {
  const stats = summarizeAnnualCosts(annualCostOptions());
  const code = stats.budgetCurrency;
  const focus = stats.focus;
  $("annualCostResult").innerHTML = [
    [`${stats.year} 年预计总成本（${code}）`, money(focus.estimatedAnnualCost, code)],
    ["订阅年化（月费 × 12）", money(focus.annualSubscription, code)],
    [`${stats.year} 年用量记录`, money(focus.usageCost, code)],
    ["月均 / 日均", `${money(focus.monthlyAverage, code)} / ${money(focus.dailyAverage, code)}`],
    ["年度预算", stats.budget.annualBudget > 0 ? money(stats.budget.annualBudget, code) : "未设置"],
    ["预算使用率", stats.budget.annualBudget > 0 ? `${stats.budget.percent.toFixed(0)}%` : "—"],
    ["预算剩余", stats.budget.annualBudget > 0 ? money(stats.budget.remaining, code) : "—"],
    ["剩余月份月均可用", stats.budget.monthlyAllowanceRemaining === null ? "—" : `${money(stats.budget.monthlyAllowanceRemaining, code)}（剩 ${stats.monthsRemaining} 个月含本月）`],
    ["预算状态", stats.budget.label],
    ["有记录月份用量月均", stats.activeUsageMonths ? `${money(stats.usageMonthlyAverage, code)}（${stats.activeUsageMonths} 个月）` : "—"],
  ].map(([label, value]) => `<article><span>${escapeHtml(label)}</span><strong>${escapeHtml(value)}</strong></article>`).join("");

  const otherCurrencies = stats.byCurrency.filter((entry) => entry.currency !== code && entry.estimatedAnnualCost > 0);
  const focusGroup = stats.subscriptions.find((group) => group.currency === code);
  const maxMonthlyUsage = Math.max(0, ...stats.usage.months.map((month) => month.byCurrency[code] || 0));
  $("annualCostList").innerHTML = `
    <article class="mini-item">
      <h3>订阅年化排行（${code}，未过期付费服务）</h3>
      ${focusGroup?.services.length ? focusGroup.services.map((service) => `
        <p>${escapeHtml(service.name)}${service.plan ? `（${escapeHtml(service.plan)}）` : ""}：月费 ${money(service.monthlyCost, code)} · 年化 ${money(service.annualCost, code)} · 占 ${service.sharePercent.toFixed(0)}% · ${renewalCycleLabel(service.renewalCycle, language)}</p>
        <div class="progress"><i style="width:${Math.min(100, service.sharePercent)}%"></i></div>`).join("")
        : `<p>该币种暂无未过期付费订阅。${stats.expiredPaidServices ? `另有 ${stats.expiredPaidServices} 个已过期付费服务未计入预计。` : ""}${stats.archivedPaidServices ? `另有 ${stats.archivedPaidServices} 个已归档付费服务未计入预计。` : ""}</p>`}
    </article>
    <article class="mini-item">
      <h3>${stats.year} 年每月用量成本（${code}，共 ${stats.usage.recordCount} 条当年记录）</h3>
      ${stats.usage.months.map((month) => {
        const value = month.byCurrency[code] || 0;
        return `<p>${month.month} 月：${money(value, code)}</p><div class="progress"><i style="width:${maxMonthlyUsage > 0 ? (value / maxMonthlyUsage) * 100 : 0}%"></i></div>`;
      }).join("")}
      ${stats.topUsageModel ? `<p>用量成本最高模型：${escapeHtml(stats.topUsageModel.model)}（${money(stats.topUsageModel.cost, code)}，${stats.topUsageModel.requests.toLocaleString()} 次请求）</p>` : ""}
    </article>
    ${otherCurrencies.length ? `<article class="mini-item">
      <h3>其他币种（不与 ${code} 预算合并）</h3>
      ${otherCurrencies.map((entry) => `<p>${entry.currency}：预计年度总成本 ${money(entry.estimatedAnnualCost, entry.currency)}（订阅年化 ${money(entry.annualSubscription, entry.currency)} + 用量 ${money(entry.usageCost, entry.currency)}，月均 ${money(entry.monthlyAverage, entry.currency)}）</p>`).join("")}
    </article>` : ""}`;
}
$("annualCostForm").addEventListener("input", () => {
  budgetSettings = normalizeBudgetSettings({ ...budgetSettings,
    annualBudget: Number($("annualBudgetAmount").value) || 0,
    annualCurrency: $("annualBudgetCurrency").value,
    annualAlertPercent: Number($("annualAlertPercent").value) || 0 });
  persistState();
  renderAnnualCosts();
});
$("annualCopyBtn").addEventListener("click", (event) => copyText(buildAnnualCostMarkdown(annualCostOptions()), event.target));
$("annualDownloadBtn").addEventListener("click", () => {
  downloadFile(`quota-watch-annual-${$("annualYear").value || new Date().getFullYear()}.md`,
    buildAnnualCostMarkdown(annualCostOptions()), "text/markdown;charset=utf-8");
  $("annualCostMessage").textContent = "年度成本 Markdown 已下载。";
});
syncAnnualCostForm();
renderAnnualCosts();
// 服务月费或用量记录变化时同步刷新年度统计
new MutationObserver(renderAnnualCosts).observe($("statCost"), { childList:true, characterData:true, subtree:true });
new MutationObserver(renderAnnualCosts).observe($("usageSummary"), { childList:true, subtree:true });

// 8. 全量备份与恢复
// 第 15 次定时迭代：数据备份提醒。导出全量备份后记录时间与数据指纹；
// 从未备份或超周期且数据已变化时顶部横幅提醒，可延后 7 天。
function currentBackupData() {
  return { items, skills, templates, usage, modelPrices, statusPages, budget:budgetSettings };
}
function renderBackupReminder() {
  if (!backupReminderReady) return;
  const status = backupReminderStatus(backupReminderState, { data: currentBackupData() });
  const label = backupReminderLabel(status, language);
  $("backupReminderBanner").hidden = !status.due;
  $("backupReminderBannerText").textContent = status.changedSinceBackup
    ? `${label} · ${L("自上次备份后已变化")}` : label;
  $("backupReminderEnabled").checked = backupReminderState.enabled;
  $("backupReminderInterval").value = String(backupReminderState.intervalDays);
  const cards = [
    [L("提醒状态"), label],
    [L("上次全量备份"), status.lastBackupAt ? backupDateLabel(status.lastBackupAt) : L("从未导出")],
    [L("当前记录"), L(`${status.recordCount} 条`)],
    [L("数据变化"), status.changedSinceBackup === null
      ? L("未知（导出一次后可判断）")
      : status.changedSinceBackup ? L("自上次备份后已变化") : L("与上次备份一致")],
  ];
  $("backupReminderSummary").innerHTML = cards.map(([name, value]) =>
    `<article><span>${escapeHtml(name)}</span><strong>${escapeHtml(value)}</strong></article>`).join("");
}
function snoozeBackupReminderFromUi() {
  backupReminderState = snoozeBackupReminder(backupReminderState);
  saveBackupReminderState();
  renderBackupReminder();
  $("backupMessage").textContent = L(`已延后备份提醒至 ${backupDateLabel(backupReminderState.snoozedUntil)}。`);
}
$("backupReminderExportBtn").addEventListener("click", () => $("backupExportBtn").click());
$("backupReminderSnoozeBtn").addEventListener("click", snoozeBackupReminderFromUi);
$("backupReminderSnoozePanelBtn").addEventListener("click", snoozeBackupReminderFromUi);
$("backupReminderSettingsBtn").addEventListener("click", () =>
  $("backupPanel").scrollIntoView({ behavior: scrollBehavior() }));
$("backupReminderEnabled").addEventListener("change", (event) => {
  backupReminderState = normalizeBackupReminderState({
    ...backupReminderState, enabled: event.target.checked,
  });
  saveBackupReminderState();
  renderBackupReminder();
});
$("backupReminderInterval").addEventListener("change", (event) => {
  backupReminderState = normalizeBackupReminderState({
    ...backupReminderState, intervalDays: Number(event.target.value),
  });
  saveBackupReminderState();
  renderBackupReminder();
});
$("backupMarkExportedBtn").addEventListener("click", () => {
  if (!confirm(L("确认你已经在别处保存了当前数据的全量备份？标记后将按当前数据重新计算提醒周期。"))) return;
  backupReminderState = markBackupExported(backupReminderState, currentBackupData());
  saveBackupReminderState();
  renderBackupReminder();
  const status = backupReminderStatus(backupReminderState, { data: currentBackupData() });
  $("backupMessage").textContent = L(`已标记为已备份，下次提醒：${backupDateLabel(status.nextBackupAt)}。`);
});
$("backupExportBtn").addEventListener("click", () => {
  downloadFile("quota-watch-backup.json", JSON.stringify(buildBackup({
    items, skills, templates, usage, modelPrices, statusPages, budget:budgetSettings, sortOption, language, theme:themePreference,
    backupReminder: backupReminderState,
  }), null, 2), "application/json");
  backupReminderState = markBackupExported(backupReminderState, currentBackupData());
  saveBackupReminderState();
  renderBackupReminder();
  const status = backupReminderStatus(backupReminderState, { data: currentBackupData() });
  $("backupMessage").textContent = L(`全量备份已导出，下次提醒：${backupDateLabel(status.nextBackupAt)}。`);
});
$("backupImportInput").addEventListener("change", async (event) => {
  const file = event.target.files[0]; if (!file) return;
  try {
    const preview = previewBackupImport(await file.text(), {
      existingItems: items,
      existingCounts: {
        items: items.length, skills: skills.length, templates: templates.length,
        usage: usage.length, modelPrices: modelPrices.length, statusPages: statusPages.length,
      },
    });
    showImportPreview(preview, file.name, () => {
      const data = preview.data;
      items = data.items; skills = data.skills; templates = data.templates; usage = data.usage;
      modelPrices = data.modelPrices; statusPages = data.statusPages;
      if (data.budget) { budgetSettings = normalizeBudgetSettings(data.budget); $("budgetAmount").value = budgetSettings.budget; $("budgetAlertPercent").value = budgetSettings.alertPercent; syncAnnualCostForm(); persistState(); }
      applySortOption(data.sortOption);
      applyLanguage(data.language);
      applyTheme(data.theme);
      save(); saveList(SKILLS_KEY, skills); saveList(TEMPLATES_KEY, templates); saveList(USAGE_KEY, usage);
      saveList(MODEL_PRICES_KEY, modelPrices); saveList(STATUS_PAGES_KEY, statusPages);
      // 恢复后按备份的导出时间与恢复后数据重算提醒：旧备份无提醒
      // 设置时保留当前设置；数据未变化时不会因备份较旧而重复催导出。
      backupReminderState = normalizeBackupReminderState({
        ...markBackupExported(
          data.backupReminder ? { ...backupReminderState, ...data.backupReminder } : backupReminderState,
          currentBackupData()),
        lastBackupAt: preview.exportedAt || backupReminderState.lastBackupAt,
      });
      saveBackupReminderState();
      render(); renderSkills(); renderTemplates(); renderUsage(); renderModelPrices(); renderStatusPages(); renderBudget(); renderAnnualCosts(); renderBackupReminder();
      $("backupMessage").textContent = "全量备份已恢复。";
      return `全量备份已恢复：共 ${preview.importable} 条记录${preview.skipped ? `，${preview.skipped} 条因错误跳过` : ""}。`;
    }, { allowMerge: false, replaceLabel: "确认恢复（覆盖全部）" });
  } catch (error) { alert(`备份导入失败：${error.message}`); }
  event.target.value = "";
});


// 数据分区变量此时都已初始化，可以开始渲染备份提醒；之后数据保存
// 会自动刷新，另每分钟与窗口重新聚焦时按当前时间重算一次。
backupReminderReady = true;
renderBackupReminder();
setInterval(renderBackupReminder, 60000);
window.addEventListener("focus", renderBackupReminder);

// 第 13 次定时迭代：日历 .ics 导出（服务到期 + Skill 检查日，全天事件）
function calendarExportOptions() {
  return {
    items, skills,
    reminderDays: Number($("calendarReminder").value),
    includeSkillChecks: $("calendarIncludeSkills").checked,
    includeExpired: $("calendarIncludeExpired").checked,
    includeArchived: $("calendarIncludeArchived").checked,
  };
}
function renderCalendarSummary() {
  const result = buildCalendarExport(calendarExportOptions());
  const skippedTotal = result.skipped.noExpiryDate + result.skipped.expired + result.skipped.archived;
  $("calendarSummary").innerHTML = [
    ["将生成事件", result.eventCount], ["服务到期", result.serviceCount],
    ["Skill 检查", result.skillCount], ["跳过", skippedTotal],
  ].map(([label, value]) => `<article><span>${L(label)}</span><strong>${value}</strong></article>`).join("");
  $("calendarDownloadBtn").disabled = result.eventCount === 0;
  $("calendarCopyBtn").disabled = result.eventCount === 0;
  return result;
}
$("calendarForm").addEventListener("input", renderCalendarSummary);
$("calendarDownloadBtn").addEventListener("click", () => {
  const result = renderCalendarSummary();
  if (!result.eventCount) { $("calendarMessage").textContent = L("没有可生成的事件：请先给服务填写到期日，或勾选包含已过期 / 已归档服务。"); return; }
  downloadFile("quota-watch-calendar.ics", result.ics, "text/calendar;charset=utf-8");
  $("calendarMessage").textContent = L(`已下载 ${result.eventCount} 个日历事件，导入日历应用即可。`);
});
$("calendarCopyBtn").addEventListener("click", (event) => {
  const result = renderCalendarSummary();
  if (result.eventCount) copyText(result.ics, event.target);
});
// 服务或 Skill 变化时同步刷新将生成的事件数
new MutationObserver(renderCalendarSummary).observe($("cards"), { childList:true });
new MutationObserver(renderCalendarSummary).observe($("skillList"), { childList:true });
renderCalendarSummary();

// 第 16 次定时迭代：打印友好的额度与用量报告。报告在本地生成并注入
// 预览区；打印样式只输出报告本身。备注默认不包含，未知字段不进报告。
function printReportOptions() {
  return {
    usageRange: $("printUsageRange").value,
    includeArchived: $("printIncludeArchived").checked,
    includeNotes: $("printIncludeNotes").checked,
    language,
  };
}
function renderPrintPreview() {
  $("printPreview").innerHTML = buildPrintReportHtml({
    items, usage, skills, templates, ...printReportOptions(),
  });
}
$("printReportForm").addEventListener("input", () => {
  $("printPreviewBtn").textContent = L($("printPreview").hidden ? "预览打印报告" : "隐藏打印预览");
  if (!$("printPreview").hidden) renderPrintPreview();
});
$("printPreviewBtn").addEventListener("click", () => {
  const preview = $("printPreview");
  preview.hidden = !preview.hidden;
  if (!preview.hidden) renderPrintPreview();
  $("printPreviewBtn").setAttribute("aria-expanded", String(!preview.hidden));
  $("printPreviewBtn").textContent = L(preview.hidden ? "预览打印报告" : "隐藏打印预览");
});
$("printReportBtn").addEventListener("click", () => {
  renderPrintPreview();
  $("printMessage").textContent = L("已打开浏览器打印，可选择打印机或另存为 PDF。");
  window.print();
});
// 直接按 Ctrl/Cmd+P 时也只打印报告，并按当前数据与选项重新生成。
window.addEventListener("beforeprint", renderPrintPreview);

// 10. Markdown 报告导出
function currentReport() {
  return buildMarkdownReport({
    items, skills, templates, usage,
    backupReminder: backupReminderState, backupData: currentBackupData(),
  });
}
$("reportDownloadBtn").addEventListener("click", () => downloadFile("quota-watch-report.md", currentReport(), "text/markdown;charset=utf-8"));
$("reportCopyBtn").addEventListener("click", (event) => copyText(currentReport(), event.target));

// 9. 命令面板与快捷键
const paletteCommands = [
  ["添加服务", "servicesPanel form", () => { window.scrollTo({ top:0, behavior: scrollBehavior() }); $("name").focus({ preventScroll: true }); }],
  ["查看已归档服务", "archived archive 归档", () => { $("filter").value = "archived"; render(); $("cards").scrollIntoView({ behavior: scrollBehavior() }); }],
  ["查看未归档服务", "active unarchived 未归档", () => { $("filter").value = "all"; render(); $("cards").scrollIntoView({ behavior: scrollBehavior() }); }],
  ["分类、标签与批量编辑", "category tag bulk edit select 分类 标签 批量 选择", () => $("bulkPanel").scrollIntoView({ behavior: scrollBehavior() })],
  ["撤销删除", "undo delete restore 撤销 删除 恢复", () => undoLastDelete()],
  ["Skills 收藏夹", "skills", () => $("skillsPanel").scrollIntoView({ behavior: scrollBehavior() })],
  ["Skill 更新检查清单", "skill update check version checklist", () => $("skillCheckPanel").scrollIntoView({ behavior: scrollBehavior() })],
  ["大模型调用成本计算器", "cost calculator", () => $("calculatorPanel").scrollIntoView({ behavior: scrollBehavior() })],
  ["Prompt / Skill 模板库", "templates prompt", () => $("templatesPanel").scrollIntoView({ behavior: scrollBehavior() })],
  ["模型调用用量记录", "usage", () => $("usagePanel").scrollIntoView({ behavior: scrollBehavior() })],
  ["OpenRouter 余额与模型信息", "openrouter balance models api key", () => $("openRouterPanel").scrollIntoView({ behavior: scrollBehavior() })],
  ["OpenAI-compatible API 连通性测试", "openai compatible api test connectivity base url models chat", () => $("apiTestPanel").scrollIntoView({ behavior: scrollBehavior() })],
  ["模型价格预设库", "model prices", () => $("modelPricesPanel").scrollIntoView({ behavior: scrollBehavior() })],
  ["Token 估算器", "token", () => $("tokenPanel").scrollIntoView({ behavior: scrollBehavior() })],
  ["API 请求代码生成器", "api code curl python javascript", () => $("apiCodePanel").scrollIntoView({ behavior: scrollBehavior() })],
  ["Skill 安装命令生成器", "install command", () => $("skillInstallPanel").scrollIntoView({ behavior: scrollBehavior() })],
  ["MCP 配置生成器", "mcp config claude desktop cursor vscode codex servers", () => $("mcpPanel").scrollIntoView({ behavior: scrollBehavior() })],
  ["额度耗尽预测", "exhaustion predict", () => $("exhaustPanel").scrollIntoView({ behavior: scrollBehavior() })],
  ["AI 服务状态页收藏", "status pages", () => $("statusPagesPanel").scrollIntoView({ behavior: scrollBehavior() })],
  ["预算告警阈值", "budget", () => $("budgetPanel").scrollIntoView({ behavior: scrollBehavior() })],
  ["年度成本与预算统计", "annual cost budget year yearly", () => $("annualCostPanel").scrollIntoView({ behavior: scrollBehavior() })],
  ["日历 .ics 导出", "calendar ics export reminder expiry 日历 提醒 到期", () => $("calendarPanel").scrollIntoView({ behavior: scrollBehavior() })],
  ["下载日历 .ics", "calendar ics download export 日历 下载", () => $("calendarDownloadBtn").click()],
  ["全量备份与恢复", "backup restore", () => $("backupPanel").scrollIntoView({ behavior: scrollBehavior() })],
  ["导入服务（预览校验）", "import preview validate json csv 导入 预览 校验", () => $("importInput").click()],
  ["导入模板（预览校验）", "import templates preview validate 模板 导入 预览", () => $("templateImportInput").click()],
  ["导出 JSON", "export json", () => $("exportBtn").click()],
  ["导出 CSV", "export csv", () => $("exportCsvBtn").click()],
  ["开启到期通知", "notification", () => $("notifyBtn").click()],
  ["导出全量备份", "backup export", () => $("backupExportBtn").click()],
  ["数据备份提醒", "backup reminder snooze interval 备份 提醒 延后 周期", () => $("backupPanel").scrollIntoView({ behavior: scrollBehavior() })],
  ["延后 7 天提醒", "backup reminder snooze 备份 提醒 延后", () => snoozeBackupReminderFromUi()],
  ["下载 Markdown 报告", "markdown report", () => $("reportDownloadBtn").click()],
  ["打印额度与用量报告", "print report pdf quota usage 打印 报告 额度 用量", () => $("printReportBtn").click()],
  ["预览打印报告", "print preview report pdf 预览 打印 报告", () => { if ($("printPreview").hidden) $("printPreviewBtn").click(); $("reportPanel").scrollIntoView({ behavior: scrollBehavior() }); }],
  ["键盘快捷键", "keyboard shortcuts hotkeys a11y accessibility 快捷键 键盘 无障碍", () => $("shortcutsPanel").scrollIntoView({ behavior: scrollBehavior() })],
  ["切换到英文界面 / Switch to English", "language english chinese i18n 语言 英文 中文 界面", () => applyLanguage(language === "en" ? "zh-CN" : "en")],
  ...THEME_OPTIONS.map((option) => [`主题：${option.label}`,
    `theme dark light system appearance 主题 深色 浅色 跟随系统 ${option.id} ${themeLabel(option.id, "en")}`,
    () => applyTheme(option.id)]),
  ...SORT_OPTIONS.map((option) => [`排序：${option.label}`, `sort order 排序 ${option.id} ${sortOptionLabel(option.id, "en")}`,
    () => { applySortOption(option.id); $("cards").scrollIntoView({ behavior: scrollBehavior() }); }]),
].map(([title, keywords, run]) => ({ title, keywords, run }));
let paletteVisible = [], paletteIndex = 0;
let paletteTrigger = null;
function renderPalette() {
  paletteVisible = filterCommands(paletteCommands, $("paletteInput").value);
  paletteIndex = Math.max(0, Math.min(paletteIndex, paletteVisible.length - 1));
  // combobox 模式：焦点始终在输入框，选项不进 Tab 顺序，
  // 当前项由 aria-activedescendant + aria-selected 告知读屏。
  $("paletteList").innerHTML = paletteVisible.length ? paletteVisible.map((command, index) =>
    `<button type="button" role="option" id="${paletteOptionId(index)}" tabindex="-1" aria-selected="${index === paletteIndex}" class="palette-item${index === paletteIndex ? " active" : ""}" data-palette-index="${index}">${escapeHtml(command.title.startsWith("排序：") ? `${language === "en" ? "Sort: " : "排序："}` + sortOptionLabel(SORT_OPTIONS.find((option) => `排序：${option.label}` === command.title)?.id, language) : L(command.title))}</button>`).join("")
    : `<div class="empty">${L("没有匹配的命令。")}</div>`;
  if (paletteVisible.length) {
    $("paletteInput").setAttribute("aria-activedescendant", paletteOptionId(paletteIndex));
    document.getElementById(paletteOptionId(paletteIndex))?.scrollIntoView({ block: "nearest" });
  } else {
    $("paletteInput").removeAttribute("aria-activedescendant");
  }
}
function openPalette() {
  paletteTrigger = document.activeElement;
  $("commandPalette").hidden = false;
  $("paletteOpenBtn")?.setAttribute("aria-expanded", "true");
  $("paletteInput").value = ""; paletteIndex = 0; renderPalette(); $("paletteInput").focus();
}
function closePalette({ restoreFocus = true } = {}) {
  $("commandPalette").hidden = true;
  $("paletteOpenBtn")?.setAttribute("aria-expanded", "false");
  // Esc / 点遮罩关闭时焦点回到打开前的位置；执行命令时不抢焦点，
  // 让命令本身决定落点（如聚焦表单、打开文件框）。
  if (restoreFocus && paletteTrigger?.isConnected) paletteTrigger.focus({ preventScroll: true });
  paletteTrigger = null;
}
function runPaletteCommand(index) { const command = paletteVisible[index]; if (!command) return; closePalette({ restoreFocus: false }); command.run(); }
function renderShortcuts() {
  if (!$("shortcutList")) return;
  $("shortcutList").innerHTML = KEYBOARD_SHORTCUTS.map((shortcut) =>
    `<li><kbd>${escapeHtml(shortcut.keys)}</kbd>${escapeHtml(L(shortcut.action))}</li>`).join("");
}
renderShortcuts();
$("paletteOpenBtn").addEventListener("click", openPalette);
$("paletteInput").addEventListener("input", () => { paletteIndex = 0; renderPalette(); });
$("paletteList").addEventListener("click", (event) => runPaletteCommand(Number(event.target.dataset.paletteIndex)));
$("commandPalette").addEventListener("click", (event) => { if (event.target === $("commandPalette")) closePalette(); });
document.addEventListener("keydown", (event) => {
  if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "k") { event.preventDefault(); $("commandPalette").hidden ? openPalette() : closePalette(); return; }
  // Ctrl/Cmd+Z 撤销最近一次删除；输入框/文本域里不拦截，保留文本撤销。
  if ((event.ctrlKey || event.metaKey) && !event.shiftKey && event.key.toLowerCase() === "z"
    && pruneUndoStack(undoStack).length
    && !isEditableShortcutTarget(event.target)) {
    event.preventDefault(); undoLastDelete(); return;
  }
  if (!$("commandPalette").hidden) {
    // 模态命令面板：Tab 不离开面板（焦点固定在搜索框，选项用方向键选）。
    if (event.key === "Tab") { event.preventDefault(); $("paletteInput").focus(); return; }
    if (event.key === "Escape") { event.preventDefault(); closePalette(); return; }
    if (["ArrowDown", "ArrowUp", "Home", "End", "PageDown", "PageUp"].includes(event.key)) {
      event.preventDefault();
      paletteIndex = nextPaletteIndex(paletteIndex, paletteVisible.length, event.key);
      renderPalette(); return;
    }
    // 只在搜索框里按 Enter 才执行，避免点选选项后回车重复触发。
    if (event.key === "Enter" && event.target === $("paletteInput")) {
      event.preventDefault(); runPaletteCommand(paletteIndex);
    }
    return;
  }
  // 「/」聚焦服务搜索框（在输入区域内打字时不拦截）。
  if (shouldHandleSearchShortcut(event, event.target)) {
    event.preventDefault(); $("search").focus(); $("search").select();
  }
});

renderModelPrices(); renderTokenEstimate(); renderApiCode(); renderInstallCommand();
renderExhaustion(); renderStatusPages(); renderBudget();

// ===== 英文界面切换：静态文案翻译与语言应用 =====
// 原始中文文案记在 WeakMap 里，切回中文时原样恢复；动态新增节点由
// MutationObserver 补译。代码块、文本域与用户内容不参与翻译。
const originalTextNodes = new WeakMap();
const originalAttributes = new WeakMap();
function translateTextNode(node) {
  const parent = node.parentElement;
  if (!parent || ["SCRIPT", "STYLE", "TEXTAREA", "CODE", "PRE"].includes(parent.tagName)
    || parent.closest("#langToggleBtn, [data-no-i18n]")) return;
  if (!originalTextNodes.has(node)) originalTextNodes.set(node, node.textContent);
  const original = originalTextNodes.get(node);
  const next = localizeText(original, language);
  if (node.textContent !== next) node.textContent = next;
}
function applyStaticLanguage(root) {
  if (!root) return;
  const skipTags = new Set(["SCRIPT", "STYLE", "TEXTAREA", "CODE", "PRE"]);
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, {
    acceptNode(node) {
      const parent = node.parentElement;
      if (!parent || skipTags.has(parent.tagName) || parent.closest("#langToggleBtn, [data-no-i18n]")) {
        return NodeFilter.FILTER_REJECT;
      }
      return NodeFilter.FILTER_ACCEPT;
    },
  });
  const textNodes = [];
  while (walker.nextNode()) textNodes.push(walker.currentNode);
  textNodes.forEach(translateTextNode);
  const elements = root.nodeType === Node.ELEMENT_NODE ? [root, ...root.querySelectorAll("*")] : [];
  for (const element of elements) {
    for (const attr of ["placeholder", "title", "aria-label"]) {
      if (!element.hasAttribute?.(attr)) continue;
      if (!originalAttributes.has(element)) originalAttributes.set(element, new Map());
      const stored = originalAttributes.get(element);
      if (!stored.has(attr)) stored.set(attr, element.getAttribute(attr));
      element.setAttribute(attr, localizeText(stored.get(attr), language));
    }
  }
}
function setFormTitle(kind, name = "") {
  $("formTitle").dataset.titleKind = kind;
  $("formTitle").dataset.titleName = name;
  refreshFormTitle();
}
function refreshFormTitle() {
  const kind = $("formTitle").dataset.titleKind || "add";
  const name = $("formTitle").dataset.titleName || "";
  $("formTitle").textContent = kind === "edit" ? L(`编辑 ${name}`)
    : kind === "preset" ? L(`添加服务 · ${name} 预设`) : L("添加服务");
}
function applyLanguage(value) {
  language = normalizeLanguage(value);
  localStorage.setItem(LANGUAGE_KEY, language); // 首屏缓存，权威值在后端
  persistState();
  document.documentElement.lang = language;
  document.title = L("QuotaWatch · AI 额度到期管家");
  document.querySelector('meta[name="description"]')?.setAttribute("content",
    language === "en"
      ? "A self-hosted tracker for AI subscriptions and credit expiry. Data lives in backend SQLite; API keys never pass through the backend."
      : "自托管的 AI 订阅与额度到期管理工具，数据存后端 SQLite，API Key 不经后端。");
  $("langToggleBtn").textContent = language === "en" ? "中文" : "English";
  $("langToggleBtn").setAttribute("aria-label",
    language === "en" ? "Switch to Chinese" : "切换到英文界面");
  applyStaticLanguage(document.body);
  renderSortOptions();
  refreshFormTitle();
  render();
  renderSkills(); renderTemplates(); renderUsage();
  renderModelPrices(); renderStatusPages(); renderShortcuts();
  renderUndoToast();
  renderBackupReminder();
  if (!$("printPreview").hidden) renderPrintPreview();
  if (!$("commandPalette").hidden) renderPalette();
}
$("langToggleBtn").addEventListener("click", () =>
  applyLanguage(language === "en" ? "zh-CN" : "en"));

// ===== 深色 / 浅色主题应用 =====
// 偏好（system/light/dark）与实际生效深浅分开记录在 <html> 上：
// data-theme-preference 是用户选择，data-theme 是解析后的 light/dark，
// CSS 只认后者；跟随系统时监听系统深浅变化实时切换。
const systemDarkQuery = matchMedia("(prefers-color-scheme: dark)");
function applyTheme(value) {
  themePreference = normalizeTheme(value);
  localStorage.setItem(THEME_KEY, themePreference); // 首屏缓存，权威值在后端
  persistState();
  const resolved = resolveTheme(themePreference, systemDarkQuery.matches);
  document.documentElement.dataset.themePreference = themePreference;
  document.documentElement.dataset.theme = resolved;
  $("themeSelect").value = themePreference;
  document.querySelector('meta[name="theme-color"]')?.setAttribute("content",
    resolved === "dark" ? "#10131c" : "#6d5df6");
}
$("themeSelect").addEventListener("change", (event) => applyTheme(event.target.value));
systemDarkQuery.addEventListener?.("change", () => {
  if (themePreference === "system") applyTheme(themePreference);
});
applyTheme(themePreference);
new MutationObserver((mutations) => {
  for (const mutation of mutations) {
    for (const node of mutation.addedNodes) {
      if (node.nodeType === Node.TEXT_NODE) translateTextNode(node);
      else if (node.nodeType === Node.ELEMENT_NODE) applyStaticLanguage(node);
    }
  }
}).observe(document.body, { childList: true, subtree: true });
applyLanguage(language);


// ===== 启动：从后端加载全部数据；空库时迁移旧版 localStorage 数据 =====
function legacyLocalState() {
  const read = (key) => { try { return JSON.parse(localStorage.getItem(key)); } catch { return null; } };
  const legacyItems = read(STORAGE_KEY);
  const legacy = {
    items: Array.isArray(legacyItems) ? parseImport(JSON.stringify({ items: legacyItems })) : [],
    skills: (read(SKILLS_KEY) || []).map(normalizeSkill),
    templates: (read(TEMPLATES_KEY) || []).map(normalizeTemplate),
    usage: (read(USAGE_KEY) || []).map(normalizeUsage),
    modelPrices: (read(MODEL_PRICES_KEY) || []).map(normalizeModelPrice),
    statusPages: (read(STATUS_PAGES_KEY) || []).map(normalizeStatusPage),
    settings: {},
  };
  const budget = read(BUDGET_KEY);
  if (budget) legacy.settings.budget = normalizeBudgetSettings(budget);
  if (localStorage.getItem(SORT_PREFERENCE_KEY)) legacy.settings.sortOption = sortOption;
  if (localStorage.getItem(LANGUAGE_KEY)) legacy.settings.language = language;
  if (localStorage.getItem(THEME_KEY)) legacy.settings.theme = themePreference;
  const reminder = read(BACKUP_REMINDER_KEY);
  if (reminder) legacy.settings.backupReminderState = normalizeBackupReminderState(reminder);
  const hasData = ["items", "skills", "templates", "usage", "modelPrices", "statusPages"]
    .some((key) => legacy[key].length > 0);
  return hasData ? legacy : null;
}

async function initBackend() {
  let state;
  try {
    state = await apiFetch("/api/state");
  } catch (error) {
    showBackendBanner(`无法连接 QuotaWatch 后端：${error.message}。v2.0 为纯后端版，请先启动后端（python -m backend.app 或 docker compose up）再刷新本页。`,
      "重新连接", () => initBackend());
    return;
  }
  const serverEmpty = ["items", "skills", "templates", "usage", "modelPrices", "statusPages"]
    .every((key) => !(state[key] || []).length)
    && !Object.keys(state.settings || {}).length;
  let migrated = false;
  if (serverEmpty) {
    const legacy = legacyLocalState();
    if (legacy) {
      try {
        await apiFetch("/api/state", { method: "PUT", body: JSON.stringify(legacy) });
        state = legacy;
        migrated = true;
        for (const key of [STORAGE_KEY, SKILLS_KEY, TEMPLATES_KEY, USAGE_KEY,
          MODEL_PRICES_KEY, STATUS_PAGES_KEY, BUDGET_KEY, BACKUP_REMINDER_KEY]) {
          localStorage.removeItem(key);
        }
      } catch (error) {
        showBackendBanner(`检测到旧版浏览器数据，但迁移到后端失败：${error.message}。旧数据仍保留在浏览器中，未删除。`,
          "重试", () => initBackend());
        return;
      }
    }
  }
  items = state.items || [];
  skills = (state.skills || []).map(normalizeSkill);
  templates = (state.templates || []).map(normalizeTemplate);
  usage = (state.usage || []).map(normalizeUsage);
  modelPrices = (state.modelPrices || []).map(normalizeModelPrice);
  statusPages = (state.statusPages || []).map(normalizeStatusPage);
  const settings = state.settings || {};
  if (settings.budget) budgetSettings = normalizeBudgetSettings(settings.budget);
  if (settings.backupReminderState) backupReminderState = normalizeBackupReminderState(settings.backupReminderState);
  else if (settings.backupReminder) backupReminderState = normalizeBackupReminderState(settings.backupReminder);
  $("budgetAmount").value = budgetSettings.budget;
  $("budgetAlertPercent").value = budgetSettings.alertPercent;
  syncAnnualCostForm();
  if (settings.sortOption) applySortOption(settings.sortOption);
  if (settings.theme) applyTheme(settings.theme);
  applyLanguage(settings.language || language);
  renderAnnualCosts();
  renderBackupReminder();
  stateReady = true;
  if (migrated) {
    showBackendBanner("已把旧版浏览器中的数据迁移到后端 SQLite，旧业务数据已从浏览器清除。");
  } else {
    hideBackendBanner();
  }
}
initBackend();
