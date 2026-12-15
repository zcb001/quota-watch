import test from "node:test";
import { existsSync, readFileSync } from "node:fs";
import assert from "node:assert/strict";
import { SERVICE_PRESETS, calculateModelCost, expiringItems, getPreset, normalizeSkill, normalizeTemplate, parseCsv, parseImport, parseTemplatesImport, presetFormValues, remainingPercent, addRenewalCycle, normalizeRenewalCycle, renewItem, renewalCycleLabel, searchSkills, searchTemplates, sortItems, statusFor, summarize, summarizeUsage, toCsv, validateItem, budgetStatus, buildBackup, buildMarkdownReport, estimateTokens, filterCommands, generateApiCode, generateSkillInstallCommand, normalizeModelPrice, normalizeStatusPage, parseBackup, predictExhaustion, searchModelPrices, searchStatusPages, OPENROUTER_API_BASE, applyOpenRouterBalance, fetchOpenRouterAccount, fetchOpenRouterModels, parseOpenRouterCredits, parseOpenRouterKeyInfo, parseOpenRouterModels, searchOpenRouterModels, OPENAI_COMPAT_PRESETS, apiErrorHint, getOpenAiCompatPreset, isLocalBaseUrl, normalizeBaseUrl, parseChatCompletion, parseModelIds, sanitizeApiErrorText, testOpenAiCompatible, MCP_PRESETS, applySecretPlaceholders, buildMcpConfigs, getMcpPreset, isSecretName, mergeMcpConfig, normalizeMcpServer, parseKeyValueLines, parseMcpArgs, applySkillUpdate, buildSkillUpdateChecklist, buildSkillUpdateChecklistMarkdown, compareVersions, generateSkillUpdateCommand, markSkillChecked, skillUpdateStatus, summarizeSkillUpdateChecks, annualBudgetStatus, buildAnnualCostMarkdown, normalizeBudgetSettings, subscriptionAnnualCosts, summarizeAnnualCosts, usageCostsForYear, SORT_OPTIONS, normalizeSortOption, sortItemsBy, sortOptionLabel, archiveItem, unarchiveItem, duplicateItem, filterItemsByArchive, isArchived, normalizeArchived, previewServiceImport, previewTemplatesImport, previewBackupImport, mergeImportedItems, mergeImportedTemplates, buildImportPreviewMarkdown, LANGUAGE_KEY, SUPPORTED_LANGUAGES, UI_TRANSLATIONS, localizeText, normalizeLanguage, THEME_KEY, THEME_OPTIONS, nextTheme, normalizeTheme, resolveTheme, themeLabel, buildCalendarEvents, buildCalendarExport, buildCalendarIcs, escapeIcsText, foldIcsLine, normalizeCalendarReminderDays, SERVICE_CATEGORY_SUGGESTIONS, UNCATEGORIZED_CATEGORY, applyBulkEdit, bulkDeleteItems, collectServiceCategories, collectServiceTags, filterItemsByCategoryTag, matchesServiceCategoryTag, normalizeServiceCategory, normalizeTags, serviceCategory, serviceTags, BACKUP_REMINDER_KEY, BACKUP_REMINDER_INTERVAL_OPTIONS, backupDataFingerprint, backupDateLabel, backupReminderLabel, backupReminderStatus, countBackupRecords, markBackupExported, normalizeBackupReminderSettings, normalizeBackupReminderState, snoozeBackupReminder, PRINT_USAGE_RANGES, PRINT_RECENT_USAGE_LIMIT, normalizePrintReportOptions, buildPrintReportData, buildPrintReportHtml, escapePrintHtml, UNDO_DELETE_WINDOW_MS, UNDO_DELETE_COLLECTIONS, captureDeletedRecords, deleteRecordsWithUndo, isUndoEntryExpired, pruneUndoStack, restoreDeletedRecords, undoDeleteMessage, KEYBOARD_SHORTCUTS, THEME_CONTRAST_PAIRS, contrastRatio, isEditableShortcutTarget, nextPaletteIndex, paletteOptionId, progressBarState, relativeLuminance, scrollBehaviorForMotion, serviceListResultText, shouldHandleSearchShortcut, escapeHtml, normalizeRecordId, safeHttpUrl, APP_VERSION } from "../logic.js";

const now = new Date("2026-12-14T12:00:00");
const item = (overrides = {}) => ({ id:"1", name:"Qoder", totalCredits:1000, remainingCredits:250, monthlyCost:20, expiresAt:"2026-12-17", ...overrides });

test("statusFor marks items expiring within three days as urgent", () => {
  assert.equal(statusFor(item(), now).key, "urgent");
  assert.equal(statusFor(item({ expiresAt:"2026-12-13" }), now).key, "expired");
  assert.equal(statusFor(item({ expiresAt:"" }), now).key, "none");
});

test("remainingPercent clamps values", () => {
  assert.equal(remainingPercent(item()), 25);
  assert.equal(remainingPercent(item({ remainingCredits:2000 })), 100);
  assert.equal(remainingPercent(item({ totalCredits:0 })), 0);
});

test("summarize excludes expired services from active cost", () => {
  const summary = summarize([item(), item({ id:"2", expiresAt:"2026-12-01", monthlyCost:99 })], now);
  assert.deepEqual(summary, { services:2, archived:0, expiringSoon:1, expired:1, monthlyCost:20, remainingCredits:250 });
});

test("sortItems puts expired and urgent items first", () => {
  const sorted = sortItems([item({ id:"ok", expiresAt:"2027-02-01" }), item({ id:"urgent" }), item({ id:"expired", expiresAt:"2026-12-01" })], now);
  assert.deepEqual(sorted.map((entry) => entry.id), ["expired", "urgent", "ok"]);
});

test("validateItem catches impossible credit values", () => {
  assert.ok(validateItem(item({ remainingCredits:1001 })).length > 0);
  assert.equal(validateItem(item()).length, 0);
});

test("parseImport normalizes exported data", () => {
  const [parsed] = parseImport(JSON.stringify({ items:[{ name:"OpenRouter", totalCredits:"50", remainingCredits:"12" }] }));
  assert.equal(parsed.name, "OpenRouter");
  assert.equal(parsed.totalCredits, 50);
  assert.ok(parsed.id);
});

test("CSV export and import round-trip quoted text", () => {
  const csv = toCsv([item({ plan:"Pro, Team", notes:'say "hi"', currency:"USD" })]);
  const [parsed] = parseCsv(csv);
  assert.equal(parsed.plan, "Pro, Team");
  assert.equal(parsed.notes, 'say "hi"');
  assert.equal(parsed.currency, "USD");
});

test("expiringItems returns only upcoming items within the window", () => {
  const result = expiringItems([item(), item({ id:"later", expiresAt:"2027-02-01" }), item({ id:"old", expiresAt:"2026-12-01" })], 14, now);
  assert.deepEqual(result.map((entry) => entry.id), ["1"]);
});

test("service presets cover Qoder, OpenRouter, Manus, Cursor and ChatGPT", () => {
  assert.deepEqual(SERVICE_PRESETS.map((preset) => preset.name), ["Qoder", "OpenRouter", "Manus", "Cursor", "ChatGPT"]);
  for (const preset of SERVICE_PRESETS) {
    assert.ok(preset.plan && preset.unit && preset.currency && preset.hint, `${preset.id} preset is complete`);
    assert.match(preset.url, /^https:\/\//);
    assert.deepEqual(validateItem({ ...presetFormValues(preset.id), totalCredits: 100, remainingCredits: 50 }), []);
  }
});

test("presetFormValues leaves credits and cost for the user and isolates mutations", () => {
  const values = presetFormValues("openrouter");
  assert.equal(values.name, "OpenRouter");
  assert.equal(values.unit, "USD");
  assert.equal(values.totalCredits, 0);
  assert.equal(values.monthlyCost, 0);
  values.name = "Changed";
  assert.equal(getPreset("openrouter").name, "OpenRouter");
  assert.equal(presetFormValues("unknown"), null);
  assert.equal(getPreset("unknown"), null);
});


test("skills normalize tags and search by purpose or tag", () => {
  const skill = normalizeSkill({ name:"photo-retouch-pro", purpose:"人像精修", tags:"图片, 美颜，图片", installCommand:"npx skills add robyboy888/photo-retouch-pro" });
  assert.deepEqual(skill.tags, ["图片", "美颜"]);
  assert.equal(searchSkills([skill], "精修").length, 1);
  assert.equal(searchSkills([skill], "不存在").length, 0);
});

test("model cost calculator includes cached tokens and monthly projection", () => {
  const result = calculateModelCost({ inputTokens:10000, outputTokens:2000, cachedTokens:5000,
    inputPricePerMillion:2, outputPricePerMillion:8, cachedPricePerMillion:0.5, requestsPerDay:100, daysPerMonth:30 });
  assert.equal(result.perRequest, 0.0385);
  assert.equal(result.monthly, 115.5);
  assert.equal(result.totalTokens, 17000);
});

test("templates search and import round-trip", () => {
  const template = normalizeTemplate({ title:"代码审查", category:"Skill", tags:["编程"], content:"请审查这段代码" });
  assert.equal(searchTemplates([template], "审查").length, 1);
  assert.equal(parseTemplatesImport(JSON.stringify({ templates:[template] }))[0].title, "代码审查");
});

test("usage summary groups requests tokens and cost by model", () => {
  const summary = summarizeUsage([
    { model:"model-a", requests:2, inputTokens:100, outputTokens:50, cachedTokens:10, cost:0.2, currency:"USD" },
    { model:"model-a", requests:3, inputTokens:200, outputTokens:100, cachedTokens:0, cost:0.3, currency:"USD" },
    { model:"model-b", requests:1, inputTokens:10, outputTokens:5, cost:0.1, currency:"USD" },
  ]);
  assert.equal(summary[0].model, "model-a");
  assert.equal(summary[0].requests, 5);
  assert.equal(summary[0].totalTokens, 460);
  assert.equal(summary[0].cost, 0.5);
});

test("renewal cycles add months with month-end clamping and weeks by days", () => {
  assert.equal(addRenewalCycle("2026-01-31", "monthly"), "2026-02-28");
  assert.equal(addRenewalCycle("2026-12-17", "quarterly"), "2027-03-17");
  assert.equal(addRenewalCycle("2026-12-14", "weekly"), "2026-12-21");
  assert.equal(addRenewalCycle("2026-12-14", "yearly"), "2027-12-14");
  assert.equal(addRenewalCycle("2026-12-14", "none"), null);
  assert.equal(normalizeRenewalCycle("bogus"), "none");
  assert.equal(renewalCycleLabel("monthly"), "每月");
});

test("renewItem extends from expiry when active, from today when expired, and resets credits", () => {
  const active = renewItem(item({ renewalCycle:"monthly", remainingCredits:10 }), now);
  assert.equal(active.expiresAt, "2027-01-17");
  assert.equal(active.remainingCredits, 1000);
  assert.equal(active.lastRenewedAt, "2026-12-14");
  const expired = renewItem(item({ renewalCycle:"monthly", expiresAt:"2026-11-01" }), now);
  assert.equal(expired.expiresAt, "2027-01-14");
  assert.equal(renewItem(item({ renewalCycle:"none" }), now), null);
  assert.ok(validateItem(item({ renewalCycle:"bogus" })).length > 0);
});

test("renewal fields survive JSON and CSV round-trips and presets carry a cycle", () => {
  const [parsed] = parseImport(JSON.stringify({ items:[{ name:"Manus", renewalCycle:"yearly", lastRenewedAt:"2026-12-01" }] }));
  assert.equal(parsed.renewalCycle, "yearly");
  assert.equal(parsed.lastRenewedAt, "2026-12-01");
  const [csvParsed] = parseCsv(toCsv([item({ renewalCycle:"quarterly", lastRenewedAt:"2026-12-02" })]));
  assert.equal(csvParsed.renewalCycle, "quarterly");
  assert.equal(csvParsed.lastRenewedAt, "2026-12-02");
  assert.equal(presetFormValues("chatgpt").renewalCycle, "monthly");
  assert.equal(presetFormValues("openrouter").renewalCycle, "none");
});


// 手动功能（不计入定时迭代进度）
test("model price presets normalize and search", () => {
  const entry = normalizeModelPrice({ model:"gpt-4o-mini", inputPricePerMillion:"0.15", outputPricePerMillion:0.6, cachedPricePerMillion:-1 });
  assert.equal(entry.cachedPricePerMillion, 0);
  assert.equal(searchModelPrices([entry], "4O").length, 1);
  assert.equal(searchModelPrices([entry], "claude").length, 0);
});

test("token estimator counts CJK, words and characters", () => {
  const result = estimateTokens("你好 world 你好");
  assert.equal(result.cjkCharacters, 4);
  assert.equal(result.words, 1);
  assert.ok(result.tokens >= 5);
  assert.equal(estimateTokens("").tokens, 0);
});

test("api code generator uses placeholder key only", () => {
  const code = generateApiCode({ baseUrl:"https://example.com/v1/", model:"m1", prompt:"hi" });
  assert.match(code.curl, /example\.com\/v1\/chat\/completions/);
  assert.match(code.curl, /\$API_KEY/);
  assert.match(code.python, /os\.environ\["API_KEY"\]/);
  assert.match(code.javascript, /process\.env\.API_KEY/);
});

test("skill install command generator supports tools", () => {
  assert.equal(generateSkillInstallCommand({ tool:"skills", source:"https://github.com/owner/repo.git" }), "npx skills add owner/repo");
  assert.equal(generateSkillInstallCommand({ tool:"git", source:"owner/repo" }), "git clone https://github.com/owner/repo.git");
  assert.equal(generateSkillInstallCommand({ tool:"pip", source:"some-pkg" }), "pip install some-pkg");
  assert.equal(generateSkillInstallCommand({ tool:"npm", source:"" }), "");
});

test("exhaustion prediction computes days and date", () => {
  const result = predictExhaustion({ remaining:100, dailyUse:30, now:new Date("2026-12-14T12:00:00") });
  assert.ok(Math.abs(result.days - 100 / 30) < 1e-9);
  assert.equal(result.date, "2026-12-18");
  assert.equal(predictExhaustion({ remaining:100, dailyUse:0 }).days, null);
});

test("status pages normalize and search", () => {
  const entry = normalizeStatusPage({ name:"OpenAI", url:"https://status.openai.com", notes:"API" });
  assert.equal(searchStatusPages([entry], "openai").length, 1);
  assert.equal(searchStatusPages([entry], "anthropic").length, 0);
});

test("budget status flags near and over budget", () => {
  assert.equal(budgetStatus({ monthlyCost:50, budget:100, alertPercent:80 }).key, "ok");
  assert.equal(budgetStatus({ monthlyCost:85, budget:100, alertPercent:80 }).key, "near");
  assert.equal(budgetStatus({ monthlyCost:120, budget:100, alertPercent:80 }).key, "over");
  assert.equal(budgetStatus({ monthlyCost:10, budget:0 }).key, "none");
});

test("full backup round-trips and validates shape", () => {
  const backup = buildBackup({
    items:[{ name:"Qoder", totalCredits:100, remainingCredits:50 }],
    skills:[{ name:"s1" }], templates:[{ title:"t1", content:"c" }],
    usage:[{ model:"m1", requests:1 }], modelPrices:[{ model:"m1" }],
    statusPages:[{ name:"OpenAI", url:"https://status.openai.com" }],
    budget:{ budget:200, alertPercent:90 },
  });
  const restored = parseBackup(JSON.stringify(backup));
  assert.equal(restored.items[0].name, "Qoder");
  assert.equal(restored.skills.length, 1);
  assert.equal(restored.budget.budget, 200);
  assert.throws(() => parseBackup(JSON.stringify({ items:"nope" })), /不是数组/);
  assert.throws(() => parseBackup("[]"), /格式不正确/);
});

test("command filter matches title and keywords", () => {
  const commands = [{ title:"导出 JSON", keywords:"export" }, { title:"预算", keywords:"budget" }];
  assert.equal(filterCommands(commands, "export")[0].title, "导出 JSON");
  assert.equal(filterCommands(commands, "").length, 2);
});

test("markdown report includes services skills and usage", () => {
  const report = buildMarkdownReport({
    items:[{ name:"Qoder", plan:"Pro", totalCredits:100, remainingCredits:50, unit:"credits", monthlyCost:10, currency:"CNY", expiresAt:"2027-01-01" }],
    skills:[{ name:"s1", purpose:"测试" }], templates:[{ title:"t1" }],
    usage:[{ model:"m1", requests:2, inputTokens:10, outputTokens:5, cost:0.1, currency:"USD" }],
    now:new Date("2026-12-14T12:00:00"),
  });
  assert.match(report, /# QuotaWatch 报告/);
  assert.match(report, /Qoder/);
  assert.match(report, /Skills 收藏：1/);
  assert.match(report, /m1：2 次请求/);
});


// 第 3 次定时迭代：OpenRouter 余额与模型信息查询
test("openrouter key info and credits parsing", () => {
  const info = parseOpenRouterKeyInfo({ data:{ label:"sk-or-…abc", usage:12.5, usage_daily:1.2, usage_weekly:3, usage_monthly:9, limit:50, limit_remaining:37.5, limit_reset:"monthly", is_free_tier:false } });
  assert.equal(info.usage, 12.5);
  assert.equal(info.usageMonthly, 9);
  assert.equal(info.limitRemaining, 37.5);
  assert.equal(info.isFreeTier, false);
  const uncapped = parseOpenRouterKeyInfo({ data:{ usage:1, limit:null, limit_remaining:null } });
  assert.equal(uncapped.limit, null);
  assert.equal(uncapped.limitRemaining, null);
  assert.deepEqual(parseOpenRouterCredits({ data:{ total_credits:100, total_usage:62.5 } }),
    { totalCredits:100, totalUsage:62.5, balance:37.5 });
  assert.equal(parseOpenRouterCredits({ data:{} }), null);
});

test("openrouter models convert per-token pricing to per-million and search", () => {
  const models = parseOpenRouterModels({ data:[
    { id:"openai/gpt-4o-mini", name:"GPT-4o mini", context_length:128000, pricing:{ prompt:"0.00000015", completion:"0.0000006" } },
    { id:"deepseek/deepseek-chat", name:"DeepSeek Chat", context_length:64000, pricing:{ prompt:"0.00000027", completion:"0.0000011" } },
    { name:"missing id" },
  ]});
  assert.equal(models.length, 2);
  assert.ok(Math.abs(models[0].inputPricePerMillion - 0.15) < 1e-9);
  assert.ok(Math.abs(models[0].outputPricePerMillion - 0.6) < 1e-9);
  assert.equal(searchOpenRouterModels(models, "deepseek")[0].id, "deepseek/deepseek-chat");
  assert.equal(searchOpenRouterModels(models, "", 1).length, 1);
});

test("applyOpenRouterBalance updates existing record or creates one without mutating input", () => {
  const credits = { totalCredits:100, totalUsage:62.5, balance:37.5 };
  const existing = [{ id:"1", name:"OpenRouter", totalCredits:50, remainingCredits:10, unit:"USD" }, { id:"2", name:"Qoder" }];
  const updated = applyOpenRouterBalance(existing, credits);
  assert.equal(updated[0].totalCredits, 100);
  assert.equal(updated[0].remainingCredits, 37.5);
  assert.equal(existing[0].remainingCredits, 10);
  const created = applyOpenRouterBalance([{ id:"2", name:"Qoder" }], credits);
  assert.equal(created.length, 2);
  assert.equal(created[1].name, "OpenRouter");
  assert.equal(created[1].currency, "USD");
  assert.equal(applyOpenRouterBalance(existing, null).length, 2);
});

test("openrouter fetch is off by default and never sends a request when disabled", async () => {
  let calls = 0;
  const fetchFn = async () => { calls++; throw new Error("should not be called"); };
  await assert.rejects(() => fetchOpenRouterAccount({ apiKey:"sk-or-test", fetchFn }), /未启用/);
  await assert.rejects(() => fetchOpenRouterModels({ fetchFn }), /未启用/);
  await assert.rejects(() => fetchOpenRouterAccount({ enabled:true, apiKey:"  ", fetchFn }), /API Key/);
  assert.equal(calls, 0);
});

test("openrouter account fetch uses bearer key only in header and degrades when credits is forbidden", async () => {
  const seen = [];
  const fetchFn = async (url, options) => {
    seen.push({ url, auth: options.headers.Authorization });
    if (url.endsWith("/key")) return { ok:true, json:async () => ({ data:{ usage:5, limit:null, limit_remaining:null, is_free_tier:true } }) };
    return { ok:false, status:403, json:async () => ({}) };
  };
  const result = await fetchOpenRouterAccount({ enabled:true, apiKey:"sk-or-test", fetchFn });
  assert.equal(result.keyInfo.usage, 5);
  assert.equal(result.keyInfo.isFreeTier, true);
  assert.equal(result.credits, null);
  assert.equal(result.creditsErrorStatus, 403);
  assert.deepEqual(seen.map((entry) => entry.url), [`${OPENROUTER_API_BASE}/key`, `${OPENROUTER_API_BASE}/credits`]);
  assert.ok(seen.every((entry) => entry.auth === "Bearer sk-or-test"));
  assert.ok(!JSON.stringify(result).includes("sk-or-test"));
});

test("openrouter models fetch needs no key", async () => {
  let auth;
  const fetchFn = async (url, options) => {
    auth = options.headers.Authorization;
    assert.equal(url, `${OPENROUTER_API_BASE}/models`);
    return { ok:true, json:async () => ({ data:[{ id:"a/b", name:"A B", pricing:{ prompt:"0.000001", completion:"0.000002" } }] }) };
  };
  const models = await fetchOpenRouterModels({ enabled:true, fetchFn });
  assert.equal(auth, undefined);
  assert.equal(models[0].inputPricePerMillion, 1);
});

// 第 4 次定时迭代：OpenAI-compatible API 连通性测试
test("normalizeBaseUrl cleans pasted endpoint URLs and rejects unsafe input", () => {
  assert.equal(normalizeBaseUrl("https://api.openai.com/v1/"), "https://api.openai.com/v1");
  assert.equal(normalizeBaseUrl("api.deepseek.com/v1"), "https://api.deepseek.com/v1");
  assert.equal(normalizeBaseUrl("https://api.example.com/v1/chat/completions"), "https://api.example.com/v1");
  assert.equal(normalizeBaseUrl("http://localhost:11434/v1/models?x=1"), "http://localhost:11434/v1");
  assert.throws(() => normalizeBaseUrl(""), /Base URL/);
  assert.throws(() => normalizeBaseUrl("ftp://example.com/v1"), /http/);
  assert.throws(() => normalizeBaseUrl("https://user:pass@example.com/v1"), /账号或密码/);
  assert.equal(isLocalBaseUrl("http://localhost:11434/v1"), true);
  assert.equal(isLocalBaseUrl("https://api.openai.com/v1"), false);
});

test("openai-compatible presets cover cloud and local services", () => {
  assert.ok(OPENAI_COMPAT_PRESETS.length >= 8);
  assert.equal(getOpenAiCompatPreset("deepseek").baseUrl, "https://api.deepseek.com/v1");
  assert.equal(getOpenAiCompatPreset("ollama").needsKey, false);
  assert.equal(getOpenAiCompatPreset("missing"), null);
  for (const preset of OPENAI_COMPAT_PRESETS) assert.equal(normalizeBaseUrl(preset.baseUrl), preset.baseUrl);
});

test("parseModelIds and parseChatCompletion handle compatible payload shapes", () => {
  assert.deepEqual(parseModelIds({ data:[{ id:"a" }, { id:"b" }, { id:"a" }, {}] }), ["a", "b"]);
  assert.deepEqual(parseModelIds([{ id:"x" }]), ["x"]);
  const completion = parseChatCompletion({
    model:"gpt-4o-mini",
    choices:[{ message:{ content:[{ type:"text", text:"po" }, { type:"text", text:"ng" }] }, finish_reason:"stop" }],
    usage:{ prompt_tokens:8, completion_tokens:1, total_tokens:9 },
  });
  assert.equal(completion.reply, "pong");
  assert.equal(completion.totalTokens, 9);
  assert.equal(parseChatCompletion({ choices:[{ message:{ content:" hi " } }] }).reply, "hi");
});

test("connectivity test is off by default and validates before any request", async () => {
  let calls = 0;
  const fetchFn = async () => { calls++; throw new Error("should not be called"); };
  await assert.rejects(() => testOpenAiCompatible({ baseUrl:"https://api.openai.com/v1", apiKey:"sk-test", fetchFn }), /未启用/);
  await assert.rejects(() => testOpenAiCompatible({ enabled:true, baseUrl:"", fetchFn }), /Base URL/);
  await assert.rejects(() => testOpenAiCompatible({ enabled:true, baseUrl:"https://api.openai.com/v1", mode:"chat", model:" ", fetchFn }), /模型名/);
  assert.equal(calls, 0);
});

test("models mode sends key only in header and reports model availability", async () => {
  const seen = [];
  let tick = 1000;
  const fetchFn = async (url, options) => {
    seen.push({ url, method:options.method, auth:options.headers.Authorization, body:options.body });
    return { ok:true, status:200, json:async () => ({ data:[{ id:"gpt-4o-mini" }, { id:"gpt-4o" }] }) };
  };
  const result = await testOpenAiCompatible({
    enabled:true, baseUrl:"https://api.openai.com/v1/", apiKey:"sk-secret-test",
    model:"gpt-4o-mini", fetchFn, nowFn:() => (tick += 25),
  });
  assert.equal(result.ok, true);
  assert.equal(result.modelCount, 2);
  assert.equal(result.modelAvailable, true);
  assert.equal(result.latencyMs, 25);
  assert.deepEqual(seen, [{ url:"https://api.openai.com/v1/models", method:"GET", auth:"Bearer sk-secret-test", body:undefined }]);
  assert.ok(!JSON.stringify(result).includes("sk-secret-test"));
});

test("chat mode posts a tiny completion and local services may omit the key", async () => {
  const seen = [];
  const fetchFn = async (url, options) => {
    seen.push({ url, auth:options.headers.Authorization, body:JSON.parse(options.body) });
    return { ok:true, status:200, json:async () => ({
      model:"llama3.1", choices:[{ message:{ content:"pong" }, finish_reason:"stop" }],
      usage:{ prompt_tokens:10, completion_tokens:1, total_tokens:11 },
    }) };
  };
  const result = await testOpenAiCompatible({
    enabled:true, baseUrl:"http://localhost:11434/v1", model:"llama3.1", mode:"chat", fetchFn,
  });
  assert.equal(result.ok, true);
  assert.equal(result.reply, "pong");
  assert.equal(result.totalTokens, 11);
  assert.equal(seen[0].url, "http://localhost:11434/v1/chat/completions");
  assert.equal(seen[0].auth, undefined);
  assert.equal(seen[0].body.max_tokens, 16);
  assert.equal(seen[0].body.stream, false);
});

test("http and network failures return sanitized errors with hints", async () => {
  const unauthorized = await testOpenAiCompatible({
    enabled:true, baseUrl:"https://api.example.com/v1", apiKey:"sk-secret-test", fetchFn:async () => ({
      ok:false, status:401, json:async () => ({ error:{ message:"Invalid key sk-secret-test (Bearer sk-secret-test)" } }),
    }),
  });
  assert.equal(unauthorized.ok, false);
  assert.equal(unauthorized.status, 401);
  assert.match(unauthorized.hint, /鉴权失败/);
  assert.ok(!JSON.stringify(unauthorized).includes("sk-secret-test"));
  assert.match(apiErrorHint(429), /限流|额度/);
  assert.match(apiErrorHint(404), /Base URL/);
  assert.equal(sanitizeApiErrorText("Bearer abc.def-123 failed", ""), "Bearer *** failed");

  const offline = await testOpenAiCompatible({
    enabled:true, baseUrl:"https://api.example.com/v1",
    fetchFn:async () => { throw new TypeError("Failed to fetch"); },
  });
  assert.equal(offline.ok, false);
  assert.equal(offline.status, null);
  assert.match(offline.hint, /CORS/);
});

// ===== 第 5 次定时迭代：MCP 配置生成器 =====
test("mcp presets cover stdio and remote servers without real secrets", () => {
  assert.ok(MCP_PRESETS.length >= 8);
  assert.equal(getMcpPreset("filesystem").command, "npx");
  assert.equal(getMcpPreset("remote-http").transport, "http");
  assert.equal(getMcpPreset("nope"), null);
  for (const preset of MCP_PRESETS) {
    assert.doesNotMatch(`${preset.env || ""} ${preset.headers || ""}`, /sk-[A-Za-z0-9]/);
  }
});

test("parseMcpArgs keeps one arg per line and strips quotes", () => {
  assert.deepEqual(parseMcpArgs("-y\n@scope/pkg\n'/path/with space'\n\n"), ["-y", "@scope/pkg", "/path/with space"]);
  assert.deepEqual(parseMcpArgs([" a ", ""]), ["a"]);
});

test("parseKeyValueLines parses env and headers and reports bad lines", () => {
  const env = parseKeyValueLines("# comment\nAPI_KEY=abc\nEMPTY=\nBAD LINE\n1BAD=x\nAPI_KEY=def");
  assert.equal(env.entries.API_KEY, "def");
  assert.equal(env.entries.EMPTY, "");
  assert.equal(env.errors.length, 3);
  const headers = parseKeyValueLines("Authorization: Bearer xyz\nX-Custom=value", "headers");
  assert.deepEqual(headers.entries, { Authorization: "Bearer xyz", "X-Custom": "value" });
  assert.deepEqual(headers.errors, []);
});

test("secret placeholders hide key-like values by default only", () => {
  assert.equal(isSecretName("OPENAI_API_KEY"), true);
  assert.equal(isSecretName("Authorization"), true);
  assert.equal(isSecretName("REGION"), false);
  const masked = applySecretPlaceholders({ API_KEY: "sk-real", REGION: "cn", Authorization: "Bearer tok" });
  assert.deepEqual(masked, { API_KEY: "<YOUR_API_KEY>", REGION: "cn", Authorization: "Bearer <YOUR_TOKEN>" });
  assert.equal(applySecretPlaceholders({ API_KEY: "sk-real" }, false).API_KEY, "sk-real");
});

test("buildMcpConfigs generates all client formats for stdio without leaking secrets", () => {
  const result = buildMcpConfigs({
    name: "context7", transport: "stdio", command: "npx",
    args: "-y\n@upstash/context7-mcp", env: "CONTEXT7_API_KEY=sk-secret-value\nREGION=cn",
  });
  assert.equal(result.ok, true);
  const generic = JSON.parse(result.configs.mcpServers);
  assert.deepEqual(generic.mcpServers.context7, {
    command: "npx", args: ["-y", "@upstash/context7-mcp"],
    env: { CONTEXT7_API_KEY: "<YOUR_CONTEXT7_API_KEY>", REGION: "cn" },
  });
  const vscode = JSON.parse(result.configs.vscode);
  assert.equal(vscode.servers.context7.type, "stdio");
  assert.match(result.configs.codexToml, /\[mcp_servers\.context7\]/);
  assert.match(result.configs.codexToml, /args = \["-y", "@upstash\/context7-mcp"\]/);
  assert.match(result.configs.codexToml, /\[mcp_servers\.context7\.env\]/);
  assert.match(result.configs.claudeCodeCli, /^claude mcp add --transport stdio context7 /);
  assert.match(result.configs.claudeCodeCli, /-- npx -y @upstash\/context7-mcp$/);
  for (const text of Object.values(result.configs)) assert.doesNotMatch(text, /sk-secret-value/);
});

test("buildMcpConfigs generates remote http configs with masked auth header", () => {
  const result = buildMcpConfigs({
    name: "remote-mcp", transport: "http", url: "https://example.com/mcp",
    headers: "Authorization: Bearer real-token\nX-Team: dev",
  });
  assert.equal(result.ok, true);
  const generic = JSON.parse(result.configs.mcpServers);
  assert.deepEqual(generic.mcpServers["remote-mcp"], {
    url: "https://example.com/mcp",
    headers: { Authorization: "Bearer <YOUR_TOKEN>", "X-Team": "dev" },
  });
  assert.equal(JSON.parse(result.configs.vscode).servers["remote-mcp"].type, "http");
  assert.match(result.configs.codexToml, /url = "https:\/\/example\.com\/mcp"/);
  assert.match(result.configs.codexToml, /\[mcp_servers\.remote-mcp\.http_headers\]/);
  assert.match(result.configs.claudeCodeCli, /--transport http remote-mcp https:\/\/example\.com\/mcp/);
  for (const text of Object.values(result.configs)) assert.doesNotMatch(text, /real-token/);
});

test("normalizeMcpServer validates name, command and url safety", () => {
  assert.match(normalizeMcpServer({ name: "bad name", command: "npx" }).errors.join(" "), /只能包含/);
  assert.match(normalizeMcpServer({ name: "ok", transport: "stdio" }).errors.join(" "), /启动命令/);
  assert.match(normalizeMcpServer({ name: "ok", transport: "http", url: "https://user:pass@example.com/mcp" }).errors.join(" "), /不能内嵌/);
  assert.match(normalizeMcpServer({ name: "ok", transport: "http", url: "ftp://example.com" }).errors.join(" "), /只支持 http/);
  const warned = normalizeMcpServer({ name: "fs", command: "npx", args: "/path/to/dir" });
  assert.deepEqual(warned.errors, []);
  assert.match(warned.warnings.join(" "), /占位路径/);
  const failed = buildMcpConfigs({ name: "", command: "npx" });
  assert.equal(failed.ok, false);
  assert.equal(failed.configs, null);
});

test("mergeMcpConfig preserves existing servers and guards conflicts", () => {
  const existing = JSON.stringify({ mcpServers: { old: { command: "uvx", args: ["x"] } }, other: true });
  const merged = mergeMcpConfig(existing, { name: "memory", command: "npx", args: "-y\n@modelcontextprotocol/server-memory" });
  assert.equal(merged.ok, true);
  const parsed = JSON.parse(merged.text);
  assert.equal(parsed.other, true);
  assert.equal(parsed.mcpServers.old.command, "uvx");
  assert.equal(parsed.mcpServers.memory.command, "npx");

  const conflict = mergeMcpConfig(existing, { name: "old", command: "npx" });
  assert.equal(conflict.ok, false);
  assert.equal(conflict.conflict, true);
  assert.equal(conflict.text, null);
  const replaced = mergeMcpConfig(existing, { name: "old", command: "npx" }, { replace: true });
  assert.equal(JSON.parse(replaced.text).mcpServers.old.command, "npx");

  const vscode = mergeMcpConfig("{}", { name: "memory", command: "npx" }, { client: "vscode" });
  assert.equal(JSON.parse(vscode.text).servers.memory.type, "stdio");
  assert.match(mergeMcpConfig("{bad json", { name: "a", command: "npx" }).errors.join(" "), /不是合法 JSON/);
});

// ===== 第 6 次定时迭代：Skill 更新检查清单 =====
test("normalizeSkill keeps version check fields with safe defaults", () => {
  const skill = normalizeSkill({ name: "a", version: " 1.2.0 ", latestVersion: "1.3.0", lastCheckedAt: "2026-12-01", checkIntervalDays: 14 });
  assert.equal(skill.version, "1.2.0");
  assert.equal(skill.latestVersion, "1.3.0");
  assert.equal(skill.lastCheckedAt, "2026-12-01");
  assert.equal(skill.checkIntervalDays, 14);
  const fallback = normalizeSkill({ name: "b", lastCheckedAt: "not-a-date", checkIntervalDays: 0 });
  assert.equal(fallback.lastCheckedAt, "");
  assert.equal(fallback.checkIntervalDays, 30);
  assert.equal(normalizeSkill({ name: "c", checkIntervalDays: 9999 }).checkIntervalDays, 365);
  // 旧数据（无新字段）与全量备份往返都不丢字段
  const restored = parseBackup(JSON.stringify(buildBackup({ skills: [skill] }))).skills[0];
  assert.equal(restored.latestVersion, "1.3.0");
  assert.equal(restored.checkIntervalDays, 14);
});

test("compareVersions compares numeric segments and ignores v prefix", () => {
  assert.equal(compareVersions("v1.10.0", "1.9.9"), 1);
  assert.equal(compareVersions("1.2", "1.2.0"), 0);
  assert.equal(compareVersions("2.0.0-beta", "2.0.0"), 0);
  assert.equal(compareVersions("", "1.0.0"), null);
  assert.equal(compareVersions("1.0.0", ""), null);
});

test("skillUpdateStatus prioritizes available updates over schedule", () => {
  const status = skillUpdateStatus({ name: "a", version: "1.0.0", latestVersion: "1.1.0", lastCheckedAt: "2026-12-14" }, now);
  assert.equal(status.key, "update_available");
  assert.equal(status.hasUpdate, true);
  assert.match(status.label, /1\.1\.0/);
  const upToDate = skillUpdateStatus({ name: "a", version: "1.1.0", latestVersion: "1.1.0", lastCheckedAt: "2026-12-14", checkIntervalDays: 30 }, now);
  assert.equal(upToDate.key, "ok");
  assert.equal(upToDate.nextCheckAt, "2027-01-13");
});

test("skillUpdateStatus covers never checked, overdue, due soon and ok", () => {
  assert.equal(skillUpdateStatus({ name: "a" }, now).key, "never_checked");
  const overdue = skillUpdateStatus({ name: "a", lastCheckedAt: "2026-11-01", checkIntervalDays: 30 }, now);
  assert.equal(overdue.key, "overdue");
  assert.equal(overdue.nextCheckAt, "2026-12-01");
  assert.equal(overdue.dueInDays, -13);
  assert.equal(skillUpdateStatus({ name: "a", lastCheckedAt: "2026-11-20", checkIntervalDays: 30 }, now).key, "due_soon");
  assert.equal(skillUpdateStatus({ name: "a", lastCheckedAt: "2026-12-14", checkIntervalDays: 30 }, now).key, "ok");
});

test("checklist sorts by urgency and summary counts each state", () => {
  const skills = [
    { id: "ok", name: "ok-skill", version: "1.0.0", latestVersion: "1.0.0", lastCheckedAt: "2026-12-14" },
    { id: "never", name: "never-skill" },
    { id: "update", name: "update-skill", version: "1.0.0", latestVersion: "2.0.0", lastCheckedAt: "2026-12-14" },
    { id: "overdue", name: "overdue-skill", lastCheckedAt: "2026-10-01", checkIntervalDays: 30 },
  ];
  assert.deepEqual(buildSkillUpdateChecklist(skills, now).map((entry) => entry.skill.id),
    ["update", "overdue", "never", "ok"]);
  const summary = summarizeSkillUpdateChecks(skills, now);
  assert.deepEqual(summary, { total: 4, updateAvailable: 1, overdue: 1, neverChecked: 1, dueSoon: 0, ok: 1, due: 2 });
});

test("markSkillChecked and applySkillUpdate update dates and versions", () => {
  const checked = markSkillChecked({ name: "a", version: "1.0.0", latestVersion: "1.0.0" }, { latestVersion: " 1.2.0 ", now });
  assert.equal(checked.lastCheckedAt, "2026-12-14");
  assert.equal(checked.latestVersion, "1.2.0");
  assert.equal(skillUpdateStatus(checked, now).key, "update_available");
  const kept = markSkillChecked(checked, { now });
  assert.equal(kept.latestVersion, "1.2.0");
  const applied = applySkillUpdate(checked, now);
  assert.equal(applied.version, "1.2.0");
  assert.equal(skillUpdateStatus(applied, now).key, "ok");
});

test("generateSkillUpdateCommand derives upgrade commands per install method", () => {
  assert.equal(generateSkillUpdateCommand({ name: "a", installCommand: "npx skills add owner/repo" }), "npx skills add owner/repo");
  assert.equal(generateSkillUpdateCommand({ name: "a", installCommand: "git clone https://github.com/owner/my-skill.git" }), "git -C my-skill pull");
  assert.equal(generateSkillUpdateCommand({ name: "a", installCommand: "npm install -g @scope/pkg@1.0.0" }), "npm update -g @scope/pkg");
  assert.equal(generateSkillUpdateCommand({ name: "a", installCommand: "pip install some-pkg" }), "pip install --upgrade some-pkg");
  assert.equal(generateSkillUpdateCommand({ name: "a", installCommand: "uv tool install some-pkg" }), "uv tool upgrade some-pkg");
  assert.equal(generateSkillUpdateCommand({ name: "a", source: "https://github.com/owner/repo" }), "npx skills add owner/repo");
  assert.equal(generateSkillUpdateCommand({ name: "a" }), "");
});

test("skill checklist markdown lists status, versions and update commands", () => {
  const markdown = buildSkillUpdateChecklistMarkdown([
    { name: "photo-retouch-pro", version: "1.0.0", latestVersion: "1.1.0", source: "https://github.com/owner/repo", installCommand: "npx skills add owner/repo" },
  ], now);
  assert.match(markdown, /# Skill 更新检查清单/);
  assert.match(markdown, /有更新 1/);
  assert.match(markdown, /- \[ \] photo-retouch-pro：有新版本 1\.1\.0，版本 1\.0\.0 → 最新 1\.1\.0/);
  assert.match(markdown, /更新命令：`npx skills add owner\/repo`/);
  assert.match(buildSkillUpdateChecklistMarkdown([], now), /暂无收藏 Skill/);
  assert.match(buildMarkdownReport({ skills: [{ name: "a", version: "1.0.0", latestVersion: "2.0.0" }], now }), /有更新 1/);
});

// ===== 第 7 次定时迭代：年度成本与预算统计 =====
test("normalizeBudgetSettings keeps monthly budget and adds annual defaults", () => {
  assert.deepEqual(normalizeBudgetSettings({ budget: 200, alertPercent: 90 }),
    { budget: 200, alertPercent: 90, annualBudget: 0, annualCurrency: "CNY", annualAlertPercent: 90 });
  const full = normalizeBudgetSettings({ budget: -5, annualBudget: 3000, annualCurrency: "usd", annualAlertPercent: 150 });
  assert.equal(full.budget, 0);
  assert.equal(full.annualBudget, 3000);
  assert.equal(full.annualCurrency, "USD");
  assert.equal(full.annualAlertPercent, 100);
  assert.equal(normalizeBudgetSettings({ annualCurrency: "人民币" }).annualCurrency, "CNY");
  // 全量备份往返保留年度预算字段，旧备份自动补默认值
  const restored = parseBackup(JSON.stringify(buildBackup({ budget: full }))).budget;
  assert.equal(restored.annualBudget, 3000);
  assert.equal(restored.annualCurrency, "USD");
  assert.equal(parseBackup(JSON.stringify({ budget: { budget: 100, alertPercent: 80 } })).budget.annualBudget, 0);
});

test("subscriptionAnnualCosts annualizes active paid services per currency", () => {
  const groups = subscriptionAnnualCosts([
    item({ id: "a", name: "Manus", monthlyCost: 140, currency: "CNY" }),
    item({ id: "b", name: "Qoder", monthlyCost: 60, currency: "CNY" }),
    item({ id: "c", name: "Cursor", monthlyCost: 20, currency: "USD" }),
    item({ id: "d", name: "Expired", monthlyCost: 999, currency: "CNY", expiresAt: "2026-12-01" }),
    item({ id: "e", name: "Free", monthlyCost: 0, currency: "CNY" }),
  ], now);
  assert.equal(groups.length, 2);
  const cny = groups.find((group) => group.currency === "CNY");
  assert.equal(cny.monthlyCost, 200);
  assert.equal(cny.annualCost, 2400);
  assert.deepEqual(cny.services.map((service) => service.name), ["Manus", "Qoder"]);
  assert.equal(cny.services[0].annualCost, 1680);
  assert.equal(cny.services[0].sharePercent, 70);
  assert.equal(groups.find((group) => group.currency === "USD").annualCost, 240);
});

test("usageCostsForYear aggregates by month, currency and model", () => {
  const result = usageCostsForYear([
    { date: "2026-01-05", model: "gpt-x", requests: 10, inputTokens: 100, outputTokens: 50, cost: 12.5, currency: "USD" },
    { date: "2026-01-20", model: "gpt-x", requests: 5, cost: 7.5, currency: "USD" },
    { date: "2026-12-01", model: "qwen", cost: 30, currency: "CNY" },
    { date: "2025-06-01", model: "old", cost: 999, currency: "USD" },
    { date: "not-a-date", model: "bad", cost: 999, currency: "USD" },
  ], 2026);
  assert.equal(result.recordCount, 3);
  assert.equal(result.ignoredRecords, 1);
  assert.equal(result.months[0].byCurrency.USD, 20);
  assert.equal(result.months[11].byCurrency.CNY, 30);
  assert.equal(result.byCurrency.find((entry) => entry.currency === "USD").cost, 20);
  const top = result.byModel[0];
  assert.equal(top.model, "qwen");
  assert.equal(result.byModel.find((entry) => entry.model === "gpt-x").requests, 15);
});

test("annualBudgetStatus flags near, over and unset annual budgets", () => {
  assert.equal(annualBudgetStatus({ estimatedAnnualCost: 500, annualBudget: 1000, alertPercent: 80 }).key, "ok");
  assert.equal(annualBudgetStatus({ estimatedAnnualCost: 850, annualBudget: 1000, alertPercent: 80 }).key, "near");
  const over = annualBudgetStatus({ estimatedAnnualCost: 1200, annualBudget: 1000, alertPercent: 80 });
  assert.equal(over.key, "over");
  assert.equal(over.remaining, -200);
  assert.match(annualBudgetStatus({ estimatedAnnualCost: 10, annualBudget: 0 }).label, /未设置年度预算/);
  assert.match(budgetStatus({ monthlyCost: 10, budget: 0 }).label, /未设置月度预算/);
});

test("summarizeAnnualCosts combines subscription annualization and yearly usage", () => {
  const stats = summarizeAnnualCosts({
    items: [
      item({ id: "a", name: "Manus", monthlyCost: 140, currency: "CNY" }),
      item({ id: "b", name: "Cursor", monthlyCost: 20, currency: "USD" }),
      item({ id: "c", name: "Expired", monthlyCost: 50, currency: "CNY", expiresAt: "2026-01-01" }),
    ],
    usage: [
      { date: "2026-03-01", model: "qwen", cost: 120, currency: "CNY" },
      { date: "2026-12-01", model: "qwen", cost: 60, currency: "CNY" },
      { date: "2026-05-01", model: "gpt-x", cost: 10, currency: "USD" },
    ],
    year: 2026, now, annualBudget: 2000, alertPercent: 80, budgetCurrency: "CNY",
  });
  assert.equal(stats.focus.annualSubscription, 1680);
  assert.equal(stats.focus.usageCost, 180);
  assert.equal(stats.focus.estimatedAnnualCost, 1860);
  assert.equal(stats.focus.monthlyAverage, 155);
  assert.equal(stats.budget.key, "near");
  assert.equal(stats.budget.remaining, 140);
  assert.equal(stats.monthsRemaining, 1); // 2026-12，含本月
  assert.equal(stats.budget.monthlyAllowanceRemaining, 140);
  assert.equal(stats.activeUsageMonths, 2);
  assert.equal(stats.usageMonthlyAverage, 90);
  assert.equal(stats.topSubscription.name, "Manus");
  assert.equal(stats.topUsageModel.model, "qwen");
  assert.equal(stats.expiredPaidServices, 1);
  const usd = stats.byCurrency.find((entry) => entry.currency === "USD");
  assert.equal(usd.estimatedAnnualCost, 250); // 20×12 + 10，不与 CNY 预算混合
});

test("summarizeAnnualCosts handles past years and empty data", () => {
  const past = summarizeAnnualCosts({ items: [], usage: [], year: 2024, now, annualBudget: 1000 });
  assert.equal(past.isCurrentYear, false);
  assert.equal(past.daysInYear, 366);
  assert.equal(past.monthsRemaining, 0);
  assert.equal(past.budget.monthlyAllowanceRemaining, null);
  assert.equal(past.focus.estimatedAnnualCost, 0);
  assert.equal(summarizeAnnualCosts({ now }).year, 2026);
  assert.equal(summarizeAnnualCosts({ year: "bad", now }).year, 2026);
});

test("annual cost markdown and main report include the yearly summary", () => {
  const options = {
    items: [item({ name: "Manus", monthlyCost: 140, currency: "CNY" })],
    usage: [{ date: "2026-03-01", model: "qwen", cost: 120, currency: "CNY" }],
    year: 2026, now, annualBudget: 2000, budgetCurrency: "CNY",
  };
  const markdown = buildAnnualCostMarkdown(options);
  assert.match(markdown, /# QuotaWatch 2026 年度成本与预算/);
  assert.match(markdown, /预计年度总成本 1800\.00 CNY（订阅年化 1680\.00 CNY \+ 用量 120\.00 CNY/);
  assert.match(markdown, /- Manus：月费 140\.00 CNY，年化 1680\.00 CNY（占 100%）/);
  assert.match(markdown, /- 3 月：120\.00 CNY/);
  assert.match(buildAnnualCostMarkdown({ now }), /暂无付费订阅或用量记录/);
  assert.match(buildMarkdownReport({ items: options.items, usage: options.usage, now }),
    /2026 年预计总成本（CNY）：1800\.00/);
});

// ===== 第 8 次定时迭代：排序选项 =====
const sortFixture = () => [
  item({ id: "manus", name: "Manus", totalCredits: 4000, remainingCredits: 1000, monthlyCost: 140, expiresAt: "2026-12-26" }),
  item({ id: "qoder", name: "Qoder", totalCredits: 1000, remainingCredits: 760, monthlyCost: 0, expiresAt: "2026-12-17" }),
  item({ id: "openrouter", name: "OpenRouter", totalCredits: 50, remainingCredits: 10, monthlyCost: 20, expiresAt: "" }),
  item({ id: "cursor", name: "Cursor", totalCredits: 500, remainingCredits: 450, monthlyCost: 140, expiresAt: "2026-12-10" }),
];
const ids = (list) => list.map((entry) => entry.id);

test("normalizeSortOption falls back to urgency for unknown values", () => {
  assert.equal(normalizeSortOption("monthlyCostDesc"), "monthlyCostDesc");
  assert.equal(normalizeSortOption("bogus"), "urgency");
  assert.equal(normalizeSortOption(undefined), "urgency");
  assert.equal(normalizeSortOption(null), "urgency");
  assert.equal(sortOptionLabel("expiresAsc"), "到期日从近到远");
  assert.equal(sortOptionLabel("bogus"), "紧急程度（默认）");
  assert.equal(new Set(SORT_OPTIONS.map((option) => option.id)).size, SORT_OPTIONS.length);
});

test("sortItemsBy urgency matches the original sortItems order", () => {
  const items = sortFixture();
  assert.deepEqual(ids(sortItemsBy(items, "urgency", now)), ids(sortItems(items, now)));
  assert.deepEqual(ids(sortItemsBy(items, "unknown-option", now)), ids(sortItems(items, now)));
  assert.deepEqual(ids(sortItemsBy(items, undefined, now)), ids(sortItems(items, now)));
});

test("sortItemsBy orders by expiry date with no-expiry items last", () => {
  const items = sortFixture();
  // 已过期（12-10）在从近到远时最前；无到期日两种方向都最后。
  assert.deepEqual(ids(sortItemsBy(items, "expiresAsc", now)), ["cursor", "qoder", "manus", "openrouter"]);
  assert.deepEqual(ids(sortItemsBy(items, "expiresDesc", now)), ["manus", "qoder", "cursor", "openrouter"]);
});

test("sortItemsBy orders by remaining percent and remaining amount", () => {
  const items = sortFixture();
  // 比例：OpenRouter 20% < Manus 25% < Qoder 76% < Cursor 90%
  assert.deepEqual(ids(sortItemsBy(items, "remainingPercentAsc", now)), ["openrouter", "manus", "qoder", "cursor"]);
  assert.deepEqual(ids(sortItemsBy(items, "remainingPercentDesc", now)), ["cursor", "qoder", "manus", "openrouter"]);
  assert.deepEqual(ids(sortItemsBy(items, "remainingAsc", now)), ["openrouter", "cursor", "qoder", "manus"]);
  assert.deepEqual(ids(sortItemsBy(items, "remainingDesc", now)), ["manus", "qoder", "cursor", "openrouter"]);
});

test("sortItemsBy orders by monthly cost and name with name tie-breaks", () => {
  const items = sortFixture();
  // Manus 与 Cursor 月费同为 140，按名称 Cursor 在前。
  assert.deepEqual(ids(sortItemsBy(items, "monthlyCostDesc", now)), ["cursor", "manus", "openrouter", "qoder"]);
  assert.deepEqual(ids(sortItemsBy(items, "monthlyCostAsc", now)), ["qoder", "openrouter", "cursor", "manus"]);
  assert.deepEqual(ids(sortItemsBy(items, "nameAsc", now)), ["cursor", "manus", "openrouter", "qoder"]);
  assert.deepEqual(ids(sortItemsBy(items, "nameDesc", now)), ["qoder", "openrouter", "manus", "cursor"]);
});

test("sortItemsBy does not mutate the input and tolerates missing fields", () => {
  const items = sortFixture();
  const before = ids(items);
  sortItemsBy(items, "monthlyCostDesc", now);
  assert.deepEqual(ids(items), before);
  const sparse = [{ id: "b", name: "B" }, { id: "a", name: "A", monthlyCost: "x", expiresAt: "not-a-date" }];
  assert.deepEqual(ids(sortItemsBy(sparse, "monthlyCostDesc", now)), ["a", "b"]);
  assert.deepEqual(ids(sortItemsBy(sparse, "expiresAsc", now)), ["a", "b"]);
  assert.deepEqual(sortItemsBy([], "nameAsc", now), []);
});

test("backup round-trips the sort preference and old backups default to urgency", () => {
  const backup = buildBackup({ items: sortFixture(), sortOption: "remainingPercentAsc" });
  assert.equal(backup.sortOption, "remainingPercentAsc");
  assert.equal(parseBackup(JSON.stringify(backup)).sortOption, "remainingPercentAsc");
  assert.equal(buildBackup({ sortOption: "bogus" }).sortOption, "urgency");
  const legacy = JSON.stringify({ app: "quota-watch", version: 2, items: [] });
  assert.equal(parseBackup(legacy).sortOption, "urgency");
});

// ===== 第 9 次定时迭代：归档与复制服务 =====
test("archiveItem records the date once and unarchiveItem clears it", () => {
  const archived = archiveItem(item(), now);
  assert.equal(archived.archived, true);
  assert.equal(archived.archivedAt, "2026-12-14");
  // 重复归档保留原归档日期；原对象不被修改。
  assert.equal(archiveItem(archived, new Date("2027-01-01T12:00:00")).archivedAt, "2026-12-14");
  assert.equal(item().archived, undefined);
  const restored = unarchiveItem(archived);
  assert.equal(restored.archived, false);
  assert.equal(restored.archivedAt, "");
  assert.equal(isArchived({ archived: "true" }), true);
  assert.equal(isArchived({}), false);
  assert.equal(normalizeArchived("是"), true);
  assert.equal(normalizeArchived("false"), false);
});

test("filterItemsByArchive defaults to active and falls back on unknown views", () => {
  const items = [item({ id: "a" }), item({ id: "b", archived: true, archivedAt: "2026-12-01" })];
  assert.deepEqual(filterItemsByArchive(items).map((e) => e.id), ["a"]);
  assert.deepEqual(filterItemsByArchive(items, "archived").map((e) => e.id), ["b"]);
  assert.deepEqual(filterItemsByArchive(items, "all").map((e) => e.id), ["a", "b"]);
  assert.deepEqual(filterItemsByArchive(items, "bogus").map((e) => e.id), ["a"]);
});

test("duplicateItem copies fields with a new id and a unique 副本 name", () => {
  const source = item({ plan: "Pro", renewalCycle: "monthly", lastRenewedAt: "2026-12-01", archived: true, archivedAt: "2026-12-02" });
  const copy = duplicateItem(source, [source]);
  assert.notEqual(copy.id, source.id);
  assert.equal(copy.name, "Qoder 副本");
  assert.equal(copy.plan, "Pro");
  assert.equal(copy.monthlyCost, source.monthlyCost);
  // 副本始终未归档（复制已归档服务即重新启用一份），上次续期日清空。
  assert.equal(copy.archived, false);
  assert.equal(copy.archivedAt, "");
  assert.equal(copy.lastRenewedAt, "");
  const third = duplicateItem(source, [source, copy]);
  assert.equal(third.name, "Qoder 副本 2");
  assert.equal(duplicateItem({ name: "  " }, []).name, "未命名服务 副本");
});

test("summarize and expiringItems exclude archived services", () => {
  const items = [
    item(),
    item({ id: "arch", name: "Old", monthlyCost: 99, remainingCredits: 500, archived: true, archivedAt: "2026-12-01" }),
  ];
  assert.deepEqual(summarize(items, now),
    { services: 1, archived: 1, expiringSoon: 1, expired: 0, monthlyCost: 20, remainingCredits: 250 });
  assert.deepEqual(expiringItems(items, 14, now).map((e) => e.id), ["1"]);
});

test("archived services cannot renew and OpenRouter sync skips archived records", () => {
  assert.equal(renewItem(item({ renewalCycle: "monthly", archived: true }), now), null);
  const archivedOnly = [item({ id: "old", name: "OpenRouter", archived: true, archivedAt: "2026-12-01" })];
  const synced = applyOpenRouterBalance(archivedOnly, { totalCredits: 50, totalUsage: 20, balance: 30 });
  assert.equal(synced.length, 2);
  assert.equal(synced[0].remainingCredits, 250); // 已归档记录原样保留
  assert.equal(synced[1].archived, false);
  assert.equal(synced[1].remainingCredits, 30);
});

test("annual costs exclude archived paid services and count them separately", () => {
  const items = [
    item({ id: "a", name: "Manus", monthlyCost: 140, currency: "CNY", expiresAt: "2027-06-01" }),
    item({ id: "b", name: "OldTool", monthlyCost: 100, currency: "CNY", expiresAt: "2027-06-01", archived: true, archivedAt: "2026-12-01" }),
  ];
  const stats = summarizeAnnualCosts({ items, usage: [], year: 2026, now, budgetCurrency: "CNY" });
  assert.equal(stats.focus.annualSubscription, 1680);
  assert.equal(stats.archivedPaidServices, 1);
  assert.equal(subscriptionAnnualCosts(items, now)[0].services.length, 1);
});

test("archive fields round-trip through JSON, CSV and full backup; old data defaults to active", () => {
  const archived = item({ archived: true, archivedAt: "2026-12-01" });
  const [fromJson] = parseImport(JSON.stringify({ items: [archived] }));
  assert.equal(fromJson.archived, true);
  assert.equal(fromJson.archivedAt, "2026-12-01");
  const [fromCsv] = parseCsv(toCsv([archived]));
  assert.equal(fromCsv.archived, true);
  assert.equal(fromCsv.archivedAt, "2026-12-01");
  const [fromBackup] = parseBackup(JSON.stringify(buildBackup({ items: [archived] }))).items;
  assert.equal(fromBackup.archived, true);
  const [legacy] = parseImport(JSON.stringify({ items: [{ name: "Legacy" }] }));
  assert.equal(legacy.archived, false);
  assert.equal(legacy.archivedAt, "");
  // 未归档时不保留残留归档日期，非法日期被清掉。
  const [cleaned] = parseImport(JSON.stringify({ items: [{ name: "X", archived: false, archivedAt: "2026-12-01" }] }));
  assert.equal(cleaned.archivedAt, "");
  const [badDate] = parseImport(JSON.stringify({ items: [{ name: "X", archived: true, archivedAt: "not-a-date" }] }));
  assert.equal(badDate.archivedAt, "");
});

test("markdown report lists archived services separately from current ones", () => {
  const report = buildMarkdownReport({
    items: [item(), item({ id: "b", name: "OldTool", archived: true, archivedAt: "2026-12-01" })],
    now,
  });
  assert.match(report, /服务：1 个（14 天内到期 1，已过期 0，已归档 1）/);
  assert.match(report, /## 已归档服务\n\n- OldTool：归档于 2026-12-01/);
  const currentSection = report.split("## 已归档服务")[0];
  assert.doesNotMatch(currentSection.split("## 服务")[1], /OldTool/);
  assert.doesNotMatch(buildMarkdownReport({ items: [item()], now }), /已归档服务/);
});

// ===== 第 10 次定时迭代：导入预览与校验报告 =====
test("previewServiceImport accepts a clean JSON export without issues", () => {
  const preview = previewServiceImport(JSON.stringify({ items: [
    { id: "a", name: "Qoder", plan: "Pro", totalCredits: 100, remainingCredits: 40, monthlyCost: 20, currency: "CNY", expiresAt: "2027-01-01", renewalCycle: "monthly" },
    { id: "b", name: "Old", archived: true, archivedAt: "2026-12-01" },
  ] }));
  assert.equal(preview.canImport, true);
  assert.equal(preview.total, 2);
  assert.equal(preview.importable, 2);
  assert.equal(preview.skipped, 0);
  assert.equal(preview.errorCount, 0);
  assert.equal(preview.warningCount, 0);
  assert.equal(preview.archivedCount, 1);
  assert.deepEqual(preview.items.map((entry) => entry.id), ["a", "b"]);
  assert.deepEqual(preview.previewRows.map((row) => row.status), ["ok", "ok"]);
});

test("previewServiceImport blocks empty and malformed files instead of wiping data", () => {
  for (const text of ["[]", JSON.stringify({ items: [] }), "not json", JSON.stringify({ nope: 1 })]) {
    const preview = previewServiceImport(text);
    assert.equal(preview.canImport, false, text);
    assert.equal(preview.importable, 0);
    assert.ok(preview.fatalError);
  }
  const csv = previewServiceImport("plan,totalCredits\nPro,100", { filename: "x.csv" });
  assert.equal(csv.canImport, false);
  assert.match(csv.fatalError, /name/);
});

test("previewServiceImport skips error rows and auto-fixes warning rows", () => {
  const preview = previewServiceImport(JSON.stringify({ items: [
    { name: "Good", totalCredits: "1,000", remainingCredits: 10 },
    { name: "TooMuch", totalCredits: 10, remainingCredits: 11 },
    { name: "Negative", monthlyCost: -5 },
    "not-an-object",
    { totalCredits: "abc", expiresAt: "2026-02-30", renewalCycle: "daily", currency: "RMB!", url: "javascript:alert(1)", archivedAt: "2026-12-01" },
  ] }));
  assert.equal(preview.canImport, true);
  assert.equal(preview.total, 5);
  assert.equal(preview.importable, 2);
  assert.equal(preview.skipped, 3);
  assert.equal(preview.items[0].totalCredits, 1000);
  const fixed = preview.items[1];
  assert.equal(fixed.name, "未命名服务");
  assert.equal(fixed.totalCredits, 0);
  assert.equal(fixed.expiresAt, "");
  assert.equal(fixed.renewalCycle, "none");
  assert.equal(fixed.currency, "CNY");
  assert.equal(fixed.url, "");
  assert.equal(fixed.archivedAt, "");
  assert.deepEqual(preview.previewRows.map((row) => row.status),
    ["ok", "error", "error", "error", "warning"]);
  assert.ok(preview.errorCount >= 3 && preview.warningCount >= 5);
});

test("previewServiceImport reports unknown fields without echoing their values", () => {
  const preview = previewServiceImport(JSON.stringify({ items: [
    { name: "Qoder", apiKey: "sk-super-secret-value" },
  ] }));
  assert.deepEqual(preview.unknownFields, ["apiKey"]);
  assert.equal(preview.warningCount, 1);
  const report = buildImportPreviewMarkdown(preview, { filename: "services.json", now });
  assert.match(report, /apiKey/);
  assert.doesNotMatch(report, /sk-super-secret-value/);
  assert.match(report, /可导入：1/);
});

test("previewServiceImport validates CSV columns, duplicates and row widths", () => {
  const csv = [
    "name,plan,totalCredits,remainingCredits,extraCol",
    "Qoder,Pro,100,40,x",
    "Qoder,Pro,100,40,x,overflow",
    "Manus",
  ].join("\n");
  const preview = previewServiceImport(csv, { filename: "services.csv" });
  assert.equal(preview.format, "csv");
  assert.equal(preview.canImport, true);
  assert.equal(preview.importable, 3);
  assert.deepEqual(preview.unknownFields, ["extraCol"]);
  assert.equal(preview.duplicateWithinFile, 1);
  const messages = preview.issues.map((issue) => issue.message).join("\n");
  assert.match(messages, /不认识的列/);
  assert.match(messages, /缺少列/);
  assert.match(messages, /列数多于表头/);
  assert.match(messages, /列数少于表头/);
  assert.match(messages, /同名同套餐/);
});

test("previewServiceImport flags duplicates against existing data and duplicate ids", () => {
  const existing = [item({ id: "same-id", name: "Qoder", plan: "Pro" }), item({ id: "other", name: "Manus", plan: "Pro" })];
  const preview = previewServiceImport(JSON.stringify({ items: [
    { id: "same-id", name: "Qoder", plan: "Pro" },
    { id: "new", name: "Manus", plan: "Pro" },
    { id: "new", name: "Cursor", plan: "Pro" },
  ] }), { existingItems: existing });
  assert.equal(preview.duplicateExisting, 2);
  assert.notEqual(preview.items[2].id, "new");
  assert.match(preview.issues.map((issue) => issue.message).join("\n"), /id 重复/);
});

test("mergeImportedItems updates by id, skips name-plan duplicates and appends new", () => {
  const existing = [item({ id: "1", name: "Qoder", plan: "Pro", remainingCredits: 1 }),
    item({ id: "2", name: "Manus", plan: "Pro" })];
  const imported = [
    item({ id: "1", name: "Qoder", plan: "Pro", remainingCredits: 99 }),
    item({ id: "3", name: "manus", plan: "pro" }),
    item({ id: "4", name: "Cursor", plan: "Pro" }),
    item({ id: "5", name: "Cursor", plan: "Pro" }),
  ];
  const result = mergeImportedItems(existing, imported);
  assert.equal(result.updated, 1);
  assert.equal(result.added, 1);
  assert.equal(result.skippedDuplicates, 2);
  assert.deepEqual(result.items.map((entry) => entry.id), ["1", "2", "4"]);
  assert.equal(result.items[0].remainingCredits, 99);
  assert.equal(existing[0].remainingCredits, 1);
});

test("previewTemplatesImport and mergeImportedTemplates mirror service rules", () => {
  const existing = [{ id: "t1", title: "代码审查", category: "Prompt", tags: [], content: "old" }];
  const preview = previewTemplatesImport(JSON.stringify({ templates: [
    { id: "t1", title: "代码审查", category: "Prompt", content: "new" },
    { title: "空内容", category: "Skill", content: "" },
    42,
  ] }), { existingTemplates: existing });
  assert.equal(preview.canImport, true);
  assert.equal(preview.importable, 2);
  assert.equal(preview.skipped, 1);
  assert.equal(preview.duplicateExisting, 1);
  assert.match(preview.issues.map((issue) => issue.message).join("\n"), /内容为空/);
  const merged = mergeImportedTemplates(existing, preview.templates);
  assert.deepEqual([merged.updated, merged.added, merged.skippedDuplicates], [1, 1, 0]);
  assert.equal(merged.templates[0].content, "new");
  assert.equal(previewTemplatesImport(JSON.stringify({ templates: [] })).canImport, false);
});

test("previewBackupImport counts sections, cleans bad rows and blocks empty backups", () => {
  const backup = buildBackup({
    items: [item({ id: "1" }), { name: "Bad", totalCredits: 1, remainingCredits: 2 }],
    skills: [{ name: "s" }, null],
    templates: [{ title: "t", content: "" }],
    usage: [{ date: "2026-13-01", model: "m", cost: 1 }],
    statusPages: [{ name: "p", url: "ftp://example.com" }],
    budget: { budget: 100 },
    sortOption: "bogus",
  });
  backup.mystery = "sk-should-not-leak";
  const preview = previewBackupImport(JSON.stringify(backup), {
    existingCounts: { items: 3, skills: 2 },
  });
  assert.equal(preview.canImport, true);
  assert.equal(preview.hasBudget, true);
  assert.deepEqual(preview.unknownFields, ["mystery"]);
  const byKey = Object.fromEntries(preview.sections.map((section) => [section.key, section]));
  assert.deepEqual([byKey.items.total, byKey.items.importable, byKey.items.existing], [2, 1, 3]);
  assert.deepEqual([byKey.skills.total, byKey.skills.importable], [2, 1]);
  assert.equal(preview.data.items.length, 1);
  assert.equal(preview.data.statusPages[0].url, "");
  assert.equal(preview.data.sortOption, "urgency");
  assert.equal(preview.data.budget.budget, 100);
  const report = buildImportPreviewMarkdown(preview, { filename: "backup.json", now });
  assert.match(report, /各分区数量/);
  assert.doesNotMatch(report, /sk-should-not-leak/);

  const empty = previewBackupImport(JSON.stringify(buildBackup({})));
  assert.equal(empty.canImport, false);
  assert.equal(empty.data, null);
  assert.equal(previewBackupImport("[]").canImport, false);
  const badSection = previewBackupImport(JSON.stringify({ items: "nope", skills: [{ name: "s" }] }));
  assert.equal(badSection.canImport, true);
  assert.deepEqual(badSection.data.items, []);
  assert.match(badSection.issues.map((issue) => issue.message).join("\n"), /不是数组/);
});

test("normalizeLanguage accepts en/zh variants and falls back to Chinese", () => {
  assert.equal(normalizeLanguage("en"), "en");
  assert.equal(normalizeLanguage("en-US"), "en");
  assert.equal(normalizeLanguage("EN_gb"), "en");
  assert.equal(normalizeLanguage("zh"), "zh-CN");
  assert.equal(normalizeLanguage("zh-CN"), "zh-CN");
  assert.equal(normalizeLanguage("fr"), "zh-CN");
  assert.equal(normalizeLanguage(""), "zh-CN");
  assert.equal(normalizeLanguage(undefined), "zh-CN");
  assert.deepEqual(SUPPORTED_LANGUAGES.map((entry) => entry.id), ["zh-CN", "en"]);
  assert.equal(LANGUAGE_KEY, "quota-watch:language:v1");
});

test("localizeText translates UI copy, keeps Chinese and user content intact", () => {
  assert.equal(localizeText("添加服务", "en"), "Add service");
  assert.equal(localizeText("添加服务", "zh-CN"), "添加服务");
  assert.equal(localizeText("  保存  ", "en"), "  Save  ");
  assert.equal(localizeText("我的自定义备注", "en"), "我的自定义备注");
  assert.equal(localizeText("", "en"), "");
  assert.equal(localizeText("3 天内到期", "en"), "Expiring within 3 days");
  assert.equal(localizeText("5 天后到期", "en"), "Expires in 5 days");
  assert.equal(localizeText("1 天内到期", "en"), "Expires within 1 day");
  assert.match(localizeText("已归档 2 个服务（不计入统计、月费与到期通知），在筛选里选「已归档」可查看、恢复或复制。", "en"), /^2 archived services/);
  assert.equal(localizeText("编辑 Qoder", "en"), "Edit Qoder");
  assert.equal(localizeText("添加服务 · Qoder 预设", "en"), "Add service · Qoder preset");
  for (const [zh, en] of Object.entries(UI_TRANSLATIONS)) {
    assert.ok(zh && en, "translation entries are non-empty");
    assert.doesNotMatch(en, /[\u4e00-\u9fff]/, `English copy has no Chinese: ${zh}`);
  }
});

test("status, renewal and sort labels localize with Chinese as default", () => {
  assert.equal(statusFor(item(), now).label, "3 天内到期");
  assert.equal(statusFor(item(), now, "en").label, "Expires within 3 days");
  assert.equal(statusFor(item({ expiresAt: "" }), now, "en").label, "No expiry date");
  assert.equal(statusFor(item({ expiresAt: "2026-12-01" }), now, "en").label, "Expired");
  assert.equal(statusFor(item({ expiresAt: "2026-12-20" }), now, "en").label, "Expires in 6 days");
  assert.equal(renewalCycleLabel("monthly"), "每月");
  assert.equal(renewalCycleLabel("monthly", "en"), "Monthly");
  assert.equal(renewalCycleLabel("bogus", "en"), "No renewal / one-off");
  assert.equal(sortOptionLabel("expiresAsc"), "到期日从近到远");
  assert.equal(sortOptionLabel("expiresAsc", "en"), "Expiry date, soonest first");
  assert.equal(sortOptionLabel("bogus", "en"), "Urgency (default)");
});

test("language preference round-trips through backup with old-backup fallback", () => {
  const backup = buildBackup({ items: [item()], language: "en" });
  assert.equal(backup.language, "en");
  assert.equal(parseBackup(JSON.stringify(backup)).language, "en");
  assert.equal(buildBackup({}).language, "zh-CN");
  const legacy = { items: [item()] };
  assert.equal(parseBackup(JSON.stringify(legacy)).language, "zh-CN");
  const preview = previewBackupImport(JSON.stringify({ items: [item()], language: "en" }));
  assert.equal(preview.data.language, "en");
  assert.deepEqual(preview.unknownFields, []);
  const bad = previewBackupImport(JSON.stringify({ items: [item()], language: "fr" }));
  assert.equal(bad.data.language, "zh-CN");
  assert.match(bad.issues.map((issue) => issue.message).join("\n"), /界面语言不认识/);
});

test("normalizeTheme keeps light/dark and falls back to system", () => {
  assert.equal(normalizeTheme("light"), "light");
  assert.equal(normalizeTheme("dark"), "dark");
  assert.equal(normalizeTheme(" DARK "), "dark");
  assert.equal(normalizeTheme("system"), "system");
  assert.equal(normalizeTheme("auto"), "system");
  assert.equal(normalizeTheme("sepia"), "system");
  assert.equal(normalizeTheme(""), "system");
  assert.equal(normalizeTheme(undefined), "system");
  assert.deepEqual(THEME_OPTIONS.map((option) => option.id), ["system", "light", "dark"]);
  assert.equal(THEME_KEY, "quota-watch:theme:v1");
});

test("resolveTheme follows the OS only for the system preference", () => {
  assert.equal(resolveTheme("system", true), "dark");
  assert.equal(resolveTheme("system", false), "light");
  assert.equal(resolveTheme("light", true), "light");
  assert.equal(resolveTheme("dark", false), "dark");
  assert.equal(resolveTheme("bogus", true), "dark");
  assert.equal(resolveTheme(undefined), "light");
});

test("nextTheme cycles system, light, dark and labels localize", () => {
  assert.equal(nextTheme("system"), "light");
  assert.equal(nextTheme("light"), "dark");
  assert.equal(nextTheme("dark"), "system");
  assert.equal(nextTheme("bogus"), "light");
  assert.equal(themeLabel("system"), "跟随系统");
  assert.equal(themeLabel("dark"), "深色");
  assert.equal(themeLabel("dark", "en"), "Dark");
  assert.equal(themeLabel("bogus", "en"), "System");
  assert.equal(localizeText("主题：深色", "en"), "Theme: Dark");
});

test("theme preference round-trips through backup with old-backup fallback", () => {
  const backup = buildBackup({ items: [item()], theme: "dark" });
  assert.equal(backup.theme, "dark");
  assert.equal(parseBackup(JSON.stringify(backup)).theme, "dark");
  assert.equal(buildBackup({}).theme, "system");
  assert.equal(parseBackup(JSON.stringify({ items: [item()] })).theme, "system");
  const preview = previewBackupImport(JSON.stringify({ items: [item()], theme: "light" }));
  assert.equal(preview.data.theme, "light");
  assert.deepEqual(preview.unknownFields, []);
  const bad = previewBackupImport(JSON.stringify({ items: [item()], theme: "sepia" }));
  assert.equal(bad.data.theme, "system");
  assert.match(bad.issues.map((issue) => issue.message).join("\n"), /界面主题不认识/);
});


test("calendar events skip expired, archived and dateless services by default", () => {
  const result = buildCalendarEvents({ now, skills: [], items: [
    item({ id: "a", name: "Qoder", plan: "Pro", expiresAt: "2026-12-20" }),
    item({ id: "b", name: "Old", expiresAt: "2026-12-01" }),
    item({ id: "c", name: "Gone", expiresAt: "2026-12-25", archived: true, archivedAt: "2026-12-10" }),
    item({ id: "d", name: "NoDate", expiresAt: "" }),
    item({ id: "e", name: "BadDate", expiresAt: "2026-02-30" }),
  ]});
  assert.equal(result.serviceCount, 1);
  assert.equal(result.events[0].summary, "QuotaWatch：Qoder（Pro）到期");
  assert.equal(result.events[0].uid, "service-a@quota-watch.local");
  assert.deepEqual(result.skipped, { noExpiryDate: 2, expired: 1, archived: 1 });
  const all = buildCalendarEvents({ now, skills: [], includeExpired: true, includeArchived: true, items: [
    item({ id: "b", expiresAt: "2026-12-01" }),
    item({ id: "c", expiresAt: "2026-12-25", archived: true, archivedAt: "2026-12-10" }),
  ]});
  assert.equal(all.serviceCount, 2);
  assert.match(all.events[1].description, /已归档（2026-12-10）/);
});

test("calendar skill checks use next check date and schedule overdue checks today", () => {
  const result = buildCalendarEvents({ now, items: [], skills: [
    normalizeSkill({ id: "s1", name: "alpha", lastCheckedAt: "2026-12-01", checkIntervalDays: 30, version: "1.0.0" }),
    normalizeSkill({ id: "s2", name: "beta", lastCheckedAt: "2026-10-01", checkIntervalDays: 30 }),
    normalizeSkill({ id: "s3", name: "gamma" }),
  ]});
  assert.equal(result.skillCount, 3);
  const byName = Object.fromEntries(result.events.map((event) => [event.summary, event.date]));
  assert.equal(byName["QuotaWatch：检查 Skill 更新 · alpha"], "2026-12-31");
  assert.equal(byName["QuotaWatch：检查 Skill 更新 · beta"], "2026-12-14");
  assert.equal(byName["QuotaWatch：检查 Skill 更新 · gamma"], "2026-12-14");
  assert.equal(buildCalendarEvents({ now, items: [], includeSkillChecks: false,
    skills: [normalizeSkill({ name: "alpha" })] }).skillCount, 0);
});

test("buildCalendarIcs emits all-day events with alarm, stable uid and safe url", () => {
  const ics = buildCalendarIcs({ now, reminderDays: 7, skills: [], items: [
    item({ id: "a", name: "Qoder", plan: "Pro", expiresAt: "2026-12-31", url: "https://qoder.com", notes: "优先使用" }),
    item({ id: "x", name: "Evil", expiresAt: "2026-12-20", url: "javascript:alert(1)" }),
  ]});
  assert.match(ics, /^BEGIN:VCALENDAR\r\nVERSION:2\.0\r\n/);
  assert.match(ics, /DTSTART;VALUE=DATE:20261231\r\nDTEND;VALUE=DATE:20270101/);
  assert.match(ics, /UID:service-a@quota-watch\.local/);
  assert.match(ics, /TRIGGER:-P7D/);
  assert.match(ics, /URL:https:\/\/qoder\.com\//);
  assert.doesNotMatch(ics, /javascript:/);
  assert.ok(ics.endsWith("END:VCALENDAR\r\n"));
  assert.doesNotMatch(ics.replaceAll("\r\n", ""), /\n/);
  const noAlarm = buildCalendarExport({ now, reminderDays: 0, skills: [], items: [item()] });
  assert.equal(noAlarm.eventCount, 1);
  assert.doesNotMatch(noAlarm.ics, /VALARM/);
});

test("ics text escaping, line folding and reminder normalization", () => {
  assert.equal(escapeIcsText("a;b,c\\d\ne"), "a\\;b\\,c\\\\d\\ne");
  assert.equal(normalizeCalendarReminderDays(14), 14);
  assert.equal(normalizeCalendarReminderDays(5), 3);
  assert.equal(normalizeCalendarReminderDays("x"), 3);
  const folded = foldIcsLine(`SUMMARY:${"额度到期提醒".repeat(30)}`);
  for (const physical of folded.split("\r\n")) {
    assert.ok(new TextEncoder().encode(physical).length <= 75);
  }
  assert.match(folded, /\r\n /);
  const ics = buildCalendarIcs({ now, skills: [], items: [
    item({ name: "A;B,C", notes: "第一行\n第二行" }),
  ]});
  assert.match(ics, /SUMMARY:QuotaWatch：A\\;B\\,C到期/);
  assert.match(ics, /第一行\\n第二行/);
});


test("service category and tags normalize, collect and filter", () => {
  assert.equal(normalizeServiceCategory("  编程   工具 "), "编程 工具");
  assert.equal(normalizeServiceCategory({}), "");
  assert.deepEqual(normalizeTags("编程, 订阅；编程、API|订阅"), ["编程", "订阅", "API"]);
  assert.deepEqual(normalizeTags(["Code", "code", " 订阅 "]), ["Code", "订阅"]);
  const items = [
    item({ id: "a", category: "编程工具", tags: ["编程", "订阅"] }),
    item({ id: "b", name: "OpenRouter", category: "API 服务", tags: ["api", "余额"] }),
    item({ id: "c", name: "Old", category: "编程工具", tags: ["编程"] }),
    item({ id: "d", name: "Misc" }),
  ];
  assert.deepEqual(collectServiceCategories(items), [
    { category: "编程工具", count: 2 },
    { category: "API 服务", count: 1 },
    { category: UNCATEGORIZED_CATEGORY, count: 1 },
  ]);
  assert.deepEqual(collectServiceTags(items).slice(0, 2), [
    { tag: "编程", count: 2 }, { tag: "订阅", count: 1 },
  ]);
  assert.deepEqual(filterItemsByCategoryTag(items, { category: "编程工具", tag: "订阅" }).map((e) => e.id), ["a"]);
  assert.deepEqual(filterItemsByCategoryTag(items, { category: UNCATEGORIZED_CATEGORY }).map((e) => e.id), ["d"]);
  assert.equal(matchesServiceCategoryTag(items[1], { query: "余额" }), true);
  assert.equal(matchesServiceCategoryTag(items[1], { tag: "API" }), true);
  assert.ok(SERVICE_CATEGORY_SUGGESTIONS.includes("API 服务"));
  assert.equal(serviceCategory({}), "");
  assert.deepEqual(serviceTags({ tags: "a，b" }), ["a", "b"]);
});

test("presets and samples carry category and tags without sharing arrays", () => {
  const values = presetFormValues("qoder");
  assert.equal(values.category, "编程工具");
  assert.deepEqual(values.tags, ["编程", "额度包"]);
  values.tags.push("mutated");
  assert.deepEqual(presetFormValues("qoder").tags, ["编程", "额度包"]);
  assert.equal(presetFormValues("openrouter").category, "API 服务");
});

test("applyBulkEdit changes only selected services and explicit fields", () => {
  const items = [
    item({ id: "a", category: "旧分类", tags: ["订阅", "编程"], renewalCycle: "monthly" }),
    item({ id: "b", name: "B", category: "旧分类", tags: ["订阅"] }),
    item({ id: "c", name: "C", category: "其他", tags: [] }),
  ];
  const result = applyBulkEdit(items, ["a", "b", "missing"], {
    category: "编程工具", addTags: "团队, 编程", removeTags: ["订阅"], renewalCycle: "yearly",
  }, now);
  assert.equal(result.updated, 2);
  assert.deepEqual(result.changedIds, ["a", "b"]);
  assert.equal(result.items[0].category, "编程工具");
  assert.deepEqual(result.items[0].tags, ["编程", "团队"]);
  assert.equal(result.items[0].renewalCycle, "yearly");
  assert.deepEqual(result.items[1].tags, ["团队", "编程"]);
  assert.equal(result.items[2], items[2]);
  // 入参不被修改
  assert.equal(items[0].category, "旧分类");
  assert.deepEqual(items[0].tags, ["订阅", "编程"]);
  // 未传字段不改；清空分类是显式 ""；非法续费周期忽略
  const cleared = applyBulkEdit(result.items, ["a"], { category: "", renewalCycle: "bogus" }, now);
  assert.equal(cleared.items[0].category, "");
  assert.deepEqual(cleared.items[0].tags, ["编程", "团队"]);
  assert.equal(cleared.items[0].renewalCycle, "yearly");
  // 已是目标状态时不计为更新
  assert.equal(applyBulkEdit(result.items, ["a"], { category: "编程工具", addTags: ["编程"] }, now).updated, 0);
  assert.equal(applyBulkEdit(items, [], { category: "x" }, now).updated, 0);
});

test("applyBulkEdit archives and restores in bulk, bulkDeleteItems removes selected", () => {
  const items = [
    item({ id: "a" }),
    item({ id: "b", name: "B", archived: true, archivedAt: "2026-01-01" }),
    item({ id: "c", name: "C" }),
  ];
  const archived = applyBulkEdit(items, ["a", "b"], { archived: true }, now);
  assert.equal(archived.updated, 1);
  assert.equal(archived.items[0].archivedAt, "2026-12-14");
  assert.equal(archived.items[1].archivedAt, "2026-01-01");
  const restored = applyBulkEdit(archived.items, ["a", "b"], { archived: false }, now);
  assert.equal(restored.updated, 2);
  assert.ok(restored.items.every((entry) => !entry.archived && !entry.archivedAt));
  const deleted = bulkDeleteItems(items, ["a", "c", "missing"]);
  assert.equal(deleted.deleted, 2);
  assert.deepEqual(deleted.items.map((entry) => entry.id), ["b"]);
});

test("category and tags round-trip through JSON, CSV, import preview and backup", () => {
  const source = item({ category: "编程工具", tags: ["编程", "团队"] });
  const [parsed] = parseImport(JSON.stringify({ items: [source] }));
  assert.equal(parsed.category, "编程工具");
  assert.deepEqual(parsed.tags, ["编程", "团队"]);
  const csv = toCsv([source]);
  assert.match(csv.split("\n")[0], /category,tags/);
  const [fromCsv] = parseCsv(csv);
  assert.equal(fromCsv.category, "编程工具");
  assert.deepEqual(fromCsv.tags, ["编程", "团队"]);
  const preview = previewServiceImport(JSON.stringify({ items: [source] }), { filename: "x.json" });
  assert.equal(preview.canImport, true);
  assert.equal(preview.items[0].category, "编程工具");
  assert.deepEqual(preview.previewRows[0].tags, ["编程", "团队"]);
  const backup = parseBackup(JSON.stringify(buildBackup({ items: [source] })));
  assert.equal(backup.items[0].category, "编程工具");
  assert.deepEqual(backup.items[0].tags, ["编程", "团队"]);
  // 旧数据无分类/标签字段时视为未分类、无标签
  const [legacy] = parseImport(JSON.stringify({ items: [{ name: "Old" }] }));
  assert.equal(legacy.category, "");
  assert.deepEqual(legacy.tags, []);
});

test("import preview warns and truncates overlong category and tags", () => {
  const preview = previewServiceImport(JSON.stringify({ items: [{
    name: "X", category: "类".repeat(50),
    tags: Array.from({ length: 15 }, (_, i) => `t${i}`),
  }, { name: "Y", category: {}, tags: 42 }] }), { filename: "x.json" });
  assert.equal(preview.canImport, true);
  assert.equal(preview.items[0].category.length, 40);
  assert.equal(preview.items[0].tags.length, 12);
  assert.equal(preview.items[1].category, "");
  assert.deepEqual(preview.items[1].tags, []);
  assert.ok(preview.issues.some((issue) => issue.field === "category"));
  assert.ok(preview.issues.some((issue) => issue.field === "tags"));
  assert.ok(validateItem(item({ tags: Array.from({ length: 13 }, (_, i) => `t${i}`) })).length > 0);
});

test("markdown report and calendar export include category and tags", () => {
  const items = [item({ category: "编程工具", tags: ["编程", "订阅"] })];
  const report = buildMarkdownReport({ items, now });
  assert.match(report, /分类：编程工具 1/);
  assert.match(report, /【编程工具】 #编程 #订阅/);
  const ics = buildCalendarIcs({ now, skills: [], items });
  assert.match(ics, /分类：编程工具/);
  assert.match(ics, /标签：编程、订阅/);
  assert.match(ics, /CATEGORIES:QuotaWatch,服务到期,编程工具,编程,订阅/);
  const copy = duplicateItem(items[0], items);
  assert.equal(copy.category, "编程工具");
  assert.deepEqual(copy.tags, ["编程", "订阅"]);
  copy.tags.push("x");
  assert.deepEqual(items[0].tags, ["编程", "订阅"]);
  assert.equal(localizeText("已选 2 个服务", "en"), "2 services selected");
  assert.equal(localizeText("分类、标签与批量编辑", "en"), "Categories, tags & bulk edit");
});

// ===== 第 15 次定时迭代：数据备份提醒 =====
const backupData = (overrides = {}) => ({
  items: [item()], skills: [{ id: "s1", name: "Skill" }], templates: [],
  usage: [], modelPrices: [], statusPages: [], budget: { budget: 100, alertPercent: 80 },
  ...overrides,
});

test("backup reminder settings default to enabled every 30 days", () => {
  assert.deepEqual(normalizeBackupReminderSettings(), { enabled: true, intervalDays: 30 });
  assert.deepEqual(normalizeBackupReminderSettings({ enabled: false, intervalDays: 14 }),
    { enabled: false, intervalDays: 14 });
  assert.deepEqual(normalizeBackupReminderSettings({ enabled: "false", intervalDays: "7" }),
    { enabled: false, intervalDays: 7 });
  // 未知周期回退默认，未知 enabled 值不误关提醒
  assert.deepEqual(normalizeBackupReminderSettings({ enabled: "yes", intervalDays: 45 }),
    { enabled: true, intervalDays: 30 });
  assert.deepEqual(BACKUP_REMINDER_INTERVAL_OPTIONS, [7, 14, 30, 60, 90]);
  assert.equal(BACKUP_REMINDER_KEY, "quota-watch:backup-reminder:v1");
});

test("backup reminder state drops invalid timestamps and fingerprints", () => {
  const state = normalizeBackupReminderState({
    lastBackupAt: "not-a-date", snoozedUntil: "2026-13-40T00:00:00Z",
    lastBackupFingerprint: "XYZ", lastBackupRecordCount: -3,
  });
  assert.equal(state.lastBackupAt, "");
  assert.equal(state.snoozedUntil, "");
  assert.equal(state.lastBackupFingerprint, "");
  assert.equal(state.lastBackupRecordCount, 0);
  const valid = normalizeBackupReminderState({
    lastBackupAt: "2026-12-01T12:00:00", lastBackupFingerprint: "ABCDEF12",
    lastBackupRecordCount: 4.9,
  });
  assert.ok(valid.lastBackupAt.endsWith("Z"));
  assert.equal(valid.lastBackupFingerprint, "abcdef12");
  assert.equal(valid.lastBackupRecordCount, 4);
  assert.equal(backupDateLabel(new Date(2026, 11, 15, 0, 30).toISOString()), "2026-12-15");
  assert.equal(backupDateLabel("bogus"), "");
});

test("backup fingerprint ignores key order and preferences but detects data changes", () => {
  const a = backupData();
  const reordered = {
    budget: { alertPercent: 80, budget: 100 }, statusPages: [], modelPrices: [],
    usage: [], templates: [], skills: [{ name: "Skill", id: "s1" }],
    items: [Object.fromEntries(Object.entries(item()).reverse())],
    language: "en", theme: "dark", sortOption: "nameAsc",
  };
  assert.equal(backupDataFingerprint(a), backupDataFingerprint(reordered));
  assert.match(backupDataFingerprint(a), /^[0-9a-f]{8}$/);
  assert.notEqual(backupDataFingerprint(a),
    backupDataFingerprint(backupData({ items: [item({ remainingCredits: 1 })] })));
  assert.notEqual(backupDataFingerprint(a),
    backupDataFingerprint(backupData({ budget: { budget: 200, alertPercent: 80 } })));
  assert.equal(countBackupRecords(a), 2);
  assert.equal(countBackupRecords({ items: "nope", skills: [{}] }), 1);
  assert.equal(countBackupRecords(), 0);
});

test("backupReminderStatus flags never-backed-up and overdue changed data", () => {
  const never = backupReminderStatus({}, { now, data: backupData() });
  assert.equal(never.key, "never");
  assert.equal(never.due, true);
  assert.equal(never.recordCount, 2);
  assert.equal(backupReminderLabel(never), "从未导出全量备份");
  assert.equal(backupReminderLabel(never, "en"), "No full backup exported yet");

  const exported = markBackupExported({}, backupData(), new Date("2026-11-01T12:00:00"));
  const changed = backupData({ items: [item({ name: "Changed" })] });
  const overdue = backupReminderStatus(exported, { now, data: changed });
  assert.equal(overdue.key, "overdue");
  assert.equal(overdue.due, true);
  assert.equal(overdue.daysSinceBackup, 43);
  assert.equal(overdue.overdueDays, 13);
  assert.equal(overdue.changedSinceBackup, true);
  assert.equal(backupReminderLabel(overdue), "全量备份已逾期 13 天");
  assert.match(backupReminderLabel(overdue, "en"), /13 days overdue/);
});

test("backupReminderStatus stays quiet for empty, disabled, snoozed and unchanged data", () => {
  assert.equal(backupReminderStatus({}, { now, data: backupData({ items: [], skills: [] }) }).key, "empty");
  const disabled = backupReminderStatus({ enabled: false }, { now, data: backupData() });
  assert.equal(disabled.key, "disabled");
  assert.equal(disabled.due, false);

  const exported = markBackupExported({}, backupData(), new Date("2026-11-01T12:00:00"));
  // 超过周期但数据未变化：旧备份仍完整，不重复催导出
  const unchanged = backupReminderStatus(exported, { now, data: backupData() });
  assert.equal(unchanged.key, "ok");
  assert.equal(unchanged.due, false);
  assert.equal(unchanged.changedSinceBackup, false);
  assert.match(backupReminderLabel(unchanged), /无需重复备份/);

  const changed = backupData({ items: [item({ name: "Changed" })] });
  const snoozed = backupReminderStatus(snoozeBackupReminder(exported, 7, now), { now, data: changed });
  assert.equal(snoozed.key, "snoozed");
  assert.equal(snoozed.due, false);
  assert.match(backupReminderLabel(snoozed), /已延后至 2026-12-21/);
  // 延后到期后恢复逾期提醒
  const afterSnooze = backupReminderStatus(snoozeBackupReminder(exported, 7, now),
    { now: new Date("2026-12-22T12:00:00"), data: changed });
  assert.equal(afterSnooze.key, "overdue");
  assert.equal(afterSnooze.due, true);
});

test("backupReminderStatus reports due-soon and ok windows", () => {
  const exported = markBackupExported({ intervalDays: 14 }, backupData(),
    new Date("2026-12-03T12:00:00"));
  const changed = backupData({ items: [item({ name: "Changed" })] });
  const dueSoon = backupReminderStatus(exported, { now, data: changed });
  assert.equal(dueSoon.key, "dueSoon");
  assert.equal(dueSoon.due, false);
  assert.equal(dueSoon.daysUntilDue, 3);
  assert.equal(backupReminderLabel(dueSoon), "3 天后该导出全量备份");

  const fresh = markBackupExported({}, backupData(), new Date("2026-12-14T12:00:00"));
  const ok = backupReminderStatus(fresh, { now, data: changed });
  assert.equal(ok.key, "ok");
  assert.equal(ok.daysSinceBackup, 0);
  assert.match(backupReminderLabel(ok), /下次备份提醒：2027-01-13/);
  // 恰好到周期当天即到期
  const exact = backupReminderStatus(
    markBackupExported({}, backupData(), new Date("2026-11-14T12:00:00")),
    { now, data: changed });
  assert.equal(exact.key, "overdue");
  assert.equal(exact.overdueDays, 0);
  assert.equal(backupReminderLabel(exact), "已到全量备份时间");
});

test("markBackupExported records fingerprint and clears snooze; snooze clamps days", () => {
  const snoozed = snoozeBackupReminder({ intervalDays: 7 }, 999, now);
  assert.equal(snoozed.snoozedUntil, new Date(now.getTime() + 30 * 86400000).toISOString());
  assert.equal(snoozeBackupReminder({}, 0, now).snoozedUntil,
    new Date(now.getTime() + 86400000).toISOString());
  const marked = markBackupExported(snoozed, backupData(), now);
  assert.equal(marked.intervalDays, 7);
  assert.equal(marked.snoozedUntil, "");
  assert.equal(marked.lastBackupAt, now.toISOString());
  assert.equal(marked.lastBackupFingerprint, backupDataFingerprint(backupData()));
  assert.equal(marked.lastBackupRecordCount, 2);
});

test("backup reminder settings round-trip through backup without local state", () => {
  const backup = buildBackup({
    items: [item()],
    backupReminder: {
      enabled: false, intervalDays: 14, lastBackupAt: "2026-12-01T00:00:00Z",
      snoozedUntil: "2026-12-20T00:00:00Z", lastBackupFingerprint: "abcdef12",
    },
  });
  // 只导出开关与周期，本机状态不进备份文件
  assert.deepEqual(backup.backupReminder, { enabled: false, intervalDays: 14 });
  assert.deepEqual(parseBackup(JSON.stringify(backup)).backupReminder,
    { enabled: false, intervalDays: 14 });
  assert.deepEqual(buildBackup({}).backupReminder, { enabled: true, intervalDays: 30 });
  // 旧备份无该字段时为 null，恢复时保留当前设置
  assert.equal(parseBackup(JSON.stringify({ items: [item()] })).backupReminder, null);
  const preview = previewBackupImport(JSON.stringify(backup));
  assert.deepEqual(preview.unknownFields, []);
  assert.deepEqual(preview.data.backupReminder, { enabled: false, intervalDays: 14 });
  const bad = previewBackupImport(JSON.stringify({
    items: [item()], backupReminder: { intervalDays: 45 },
  }));
  assert.deepEqual(bad.data.backupReminder, { enabled: true, intervalDays: 30 });
  assert.match(bad.issues.map((issue) => issue.message).join("\n"), /备份提醒周期不认识/);
  const malformed = previewBackupImport(JSON.stringify({
    items: [item()], backupReminder: "weekly",
  }));
  assert.equal(malformed.data.backupReminder, null);
  assert.match(malformed.issues.map((issue) => issue.message).join("\n"), /备份提醒设置格式不正确/);
});

test("markdown report and UI copy include backup reminder status", () => {
  const exported = markBackupExported({}, backupData(), new Date("2026-11-01T12:00:00"));
  const report = buildMarkdownReport({
    items: [item()], now, backupReminder: exported,
    backupData: backupData({ items: [item({ name: "Changed" })] }),
  });
  assert.match(report, /全量备份：上次 2026-11-01（43 天前），全量备份已逾期 13 天，自上次备份后数据已变化/);
  assert.doesNotMatch(buildMarkdownReport({ items: [item()], now }), /全量备份：/);
  assert.equal(localizeText("数据备份提醒", "en"), "Data backup reminder");
  assert.equal(localizeText("延后 7 天提醒", "en"), "Snooze for 7 days");
  assert.equal(localizeText("2 条", "en"), "2 records");
  assert.equal(localizeText("已延后备份提醒至 2026-12-21。", "en"),
    "Backup reminder snoozed until 2026-12-21.");
});

// ===== 第 16 次定时迭代：打印友好的额度与用量报告 =====
const printUsage = (overrides = {}) => ({
  id: "u1", date: "2026-12-14", model: "gpt-x", requests: 2,
  inputTokens: 100, outputTokens: 50, cachedTokens: 10, cost: 1.5, currency: "USD",
  ...overrides,
});

test("normalizePrintReportOptions defaults to last 30 days without archived or notes", () => {
  assert.deepEqual(normalizePrintReportOptions(), {
    usageRange: "last30", includeArchived: false, includeNotes: false, language: "zh-CN",
  });
  assert.deepEqual(normalizePrintReportOptions({
    usageRange: "bogus", includeArchived: "yes", includeNotes: 1, language: "en-US",
  }), { usageRange: "last30", includeArchived: false, includeNotes: false, language: "en" });
  assert.deepEqual(PRINT_USAGE_RANGES.map((range) => range.id),
    ["month", "last30", "year", "all"]);
});

test("print report usage ranges filter by local date and reject invalid dates", () => {
  const usage = [
    printUsage({ id: "today" }),
    printUsage({ id: "edge", date: "2026-11-15" }), // 近 30 天含今天共 30 天的起点
    printUsage({ id: "before", date: "2026-11-14" }),
    printUsage({ id: "future", date: "2026-12-20" }),
    printUsage({ id: "bad", date: "2026-02-31" }),
    printUsage({ id: "bad2", date: "not-a-date" }),
  ];
  const last30 = buildPrintReportData({ usage, now });
  assert.equal(last30.usageRecordCount, 2);
  assert.deepEqual(last30.usageRange, { id: "last30", start: "2026-11-15", end: "2026-12-14" });
  assert.equal(last30.invalidUsageRecords, 2);
  assert.equal(buildPrintReportData({ usage, now, usageRange: "month" }).usageRecordCount, 1);
  assert.equal(buildPrintReportData({ usage, now, usageRange: "year" }).usageRecordCount, 3);
  // 全部记录包含未来日期，但日期不合法的仍排除
  assert.equal(buildPrintReportData({ usage, now, usageRange: "all" }).usageRecordCount, 4);
});

test("print report groups monthly cost and usage by currency without mixing", () => {
  const data = buildPrintReportData({
    items: [
      item({ monthlyCost: 20, currency: "CNY" }),
      item({ id: "2", name: "Cursor", monthlyCost: 20, currency: "USD", expiresAt: "2027-01-01" }),
      item({ id: "3", name: "Old", monthlyCost: 99, currency: "CNY", expiresAt: "2026-12-01" }),
      item({ id: "4", name: "Gone", monthlyCost: 88, currency: "CNY", archived: true, archivedAt: "2026-12-10" }),
    ],
    usage: [
      printUsage({ cost: 3, currency: "USD" }),
      printUsage({ id: "u2", cost: 7, currency: "CNY" }),
      printUsage({ id: "u3", model: "claude-y", cost: 1, currency: "USD" }),
    ],
    now,
  });
  assert.deepEqual(data.monthlyCosts, [
    { currency: "CNY", monthlyCost: 20, serviceCount: 1 },
    { currency: "USD", monthlyCost: 20, serviceCount: 1 },
  ]);
  assert.equal(data.summary.expiredPaidServices, 1);
  // 同一模型两种币种分开汇总，占比按各自币种计算
  const gptRows = data.usageModels.filter((entry) => entry.model === "gpt-x");
  assert.equal(gptRows.length, 2);
  assert.equal(gptRows.find((entry) => entry.currency === "USD").costSharePercent, 75);
  assert.equal(gptRows.find((entry) => entry.currency === "CNY").costSharePercent, 100);
  assert.deepEqual(data.usageTotals.map((entry) => [entry.currency, entry.cost]),
    [["CNY", 7], ["USD", 4]]);
});

test("print report sorts services by urgency and gates archived and notes", () => {
  const items = [
    item({ id: "ok", name: "Later", expiresAt: "2027-03-01", notes: "secret-note" }),
    item({ id: "urgent", name: "Soon", notes: "urgent-note" }),
    item({ id: "arch", name: "ArchivedOne", archived: true, archivedAt: "2026-12-10", notes: "arch-note" }),
  ];
  const plain = buildPrintReportData({ items, now });
  assert.deepEqual(plain.services.map((row) => row.name), ["Soon", "Later"]);
  assert.deepEqual(plain.archivedServices, []);
  assert.ok(plain.services.every((row) => row.notes === ""));

  const full = buildPrintReportData({ items, now, includeArchived: true, includeNotes: true });
  assert.deepEqual(full.archivedServices.map((row) => row.name), ["ArchivedOne"]);
  assert.equal(full.archivedServices[0].statusLabel, "已归档");
  assert.equal(full.services[0].notes, "urgent-note");
  assert.equal(full.summary.archived, 1);
});

test("print report html escapes user content and never leaks unknown fields", () => {
  const html = buildPrintReportHtml({
    items: [item({
      name: '<script>alert(1)</script>', plan: '"><img src=x>',
      notes: "private-note", apiKey: "sk-should-not-appear",
    })],
    usage: [printUsage({ model: "<b>model</b>", apiKey: "sk-usage-secret" })],
    now,
  });
  assert.doesNotMatch(html, /<script>/);
  assert.match(html, /&lt;script&gt;/);
  assert.match(html, /&lt;b&gt;model&lt;\/b&gt;/);
  assert.doesNotMatch(html, /sk-should-not-appear|sk-usage-secret/);
  // 备注默认不打印
  assert.doesNotMatch(html, /private-note/);
  const withNotes = buildPrintReportHtml({
    items: [item({ notes: "private-note" })], now, includeNotes: true,
  });
  assert.match(withNotes, /private-note/);
  assert.equal(escapePrintHtml(`<a href="x">'&`), "&lt;a href=&quot;x&quot;&gt;&#39;&amp;");
});

test("print report html covers empty states and English labels", () => {
  const empty = buildPrintReportHtml({ now });
  assert.match(empty, /QuotaWatch 额度与用量报告/);
  assert.match(empty, /暂无未归档服务/);
  assert.match(empty, /所选范围内暂无用量记录/);
  assert.match(empty, /近 30 天（2026-11-15 – 2026-12-14）/);

  const en = buildPrintReportHtml({
    items: [item()], usage: [printUsage()], now, language: "en",
  });
  assert.match(en, /QuotaWatch Quota &amp; Usage Report/);
  assert.match(en, /Usage by model/);
  assert.match(en, /Last 30 days/);
  assert.equal(localizeText("打印 / 另存为 PDF", "en"), "Print / Save as PDF");
  assert.equal(localizeText("预览打印报告", "en"), "Preview print report");
});

test("print report caps recent usage rows but totals include every record", () => {
  const usage = Array.from({ length: PRINT_RECENT_USAGE_LIMIT + 5 }, (_, index) =>
    printUsage({ id: `u${index}`, date: "2026-12-14", cost: 1 }));
  const data = buildPrintReportData({ usage, now });
  assert.equal(data.usageRecordCount, PRINT_RECENT_USAGE_LIMIT + 5);
  assert.equal(data.recentUsage.length, PRINT_RECENT_USAGE_LIMIT);
  assert.equal(data.truncatedUsageRecords, 5);
  assert.equal(data.usageTotals[0].cost, PRINT_RECENT_USAGE_LIMIT + 5);
  assert.match(buildPrintReportHtml({ usage, now }), /另有 5 条较早记录未在此列出/);
});

// ===== 第 17 次定时迭代：删除撤销 =====
test("undo delete restores a record to its original position with a deep copy", () => {
  const records = [
    item({ id: "a", name: "A", tags: ["x"] }),
    item({ id: "b", name: "B" }),
    item({ id: "c", name: "C" }),
  ];
  const t0 = 1_700_000_000_000;
  const { records: remaining, deleted, undoEntry } =
    deleteRecordsWithUndo("items", records, ["a"], t0);
  assert.equal(deleted, 1);
  assert.deepEqual(remaining.map((entry) => entry.id), ["b", "c"]);
  // 入参不被修改；删除后改原对象也不影响撤销快照
  assert.equal(records.length, 3);
  records[0].name = "mutated";
  records[0].tags.push("y");
  const restored = restoreDeletedRecords(remaining, undoEntry, t0 + 1000);
  assert.deepEqual(restored.records.map((entry) => entry.id), ["a", "b", "c"]);
  assert.equal(restored.records[0].name, "A");
  assert.deepEqual(restored.records[0].tags, ["x"]);
  assert.equal(restored.restored, 1);
  assert.equal(restored.skipped, 0);
  // 恢复结果与快照互不影响
  restored.records[0].tags.push("z");
  assert.deepEqual(undoEntry.records[0].record.tags, ["x"]);
});

test("undo delete handles bulk deletion order and clamps out-of-range indexes", () => {
  const records = ["a", "b", "c", "d"].map((id) => item({ id, name: id.toUpperCase() }));
  const t0 = 1_700_000_000_000;
  const { records: remaining, deleted, undoEntry } =
    deleteRecordsWithUndo("items", records, new Set(["d", "b"]), t0);
  assert.equal(deleted, 2);
  assert.deepEqual(remaining.map((entry) => entry.id), ["a", "c"]);
  const restored = restoreDeletedRecords(remaining, undoEntry, t0 + 500);
  assert.deepEqual(restored.records.map((entry) => entry.id), ["a", "b", "c", "d"]);
  // 期间列表变短时下标钳制到末尾，不丢记录
  const shrunk = restoreDeletedRecords([records[0]], undoEntry, t0 + 500);
  assert.deepEqual(shrunk.records.map((entry) => entry.id), ["a", "b", "d"]);
});

test("undo delete rejects unknown collections and empty matches", () => {
  assert.deepEqual([...UNDO_DELETE_COLLECTIONS],
    ["items", "skills", "templates", "usage", "modelPrices", "statusPages"]);
  assert.equal(captureDeletedRecords("secrets", [item()], ["1"]), null);
  assert.equal(captureDeletedRecords("items", [item()], ["missing"]), null);
  const result = deleteRecordsWithUndo("items", [item()], ["missing"]);
  assert.equal(result.deleted, 0);
  assert.equal(result.undoEntry, null);
  assert.equal(result.records.length, 1);
  // 各分区都能捕获，展示名取 name / title / model
  assert.equal(captureDeletedRecords("templates", [{ id: "t", title: "审查" }], ["t"]).displayName, "审查");
  assert.equal(captureDeletedRecords("usage", [{ id: "u", model: "gpt-x" }], ["u"]).displayName, "gpt-x");
  assert.equal(captureDeletedRecords("skills", [{ id: "s", name: "Skill A" }], ["s"]).count, 1);
});

test("undo entries expire after the window and are pruned from the stack", () => {
  const t0 = 1_700_000_000_000;
  assert.equal(UNDO_DELETE_WINDOW_MS, 20000);
  const entry = captureDeletedRecords("items", [item()], ["1"], t0);
  assert.equal(entry.expiresAt, t0 + UNDO_DELETE_WINDOW_MS);
  assert.equal(isUndoEntryExpired(entry, t0 + UNDO_DELETE_WINDOW_MS - 1), false);
  assert.equal(isUndoEntryExpired(entry, t0 + UNDO_DELETE_WINDOW_MS), true);
  assert.equal(isUndoEntryExpired(null, t0), true);
  assert.deepEqual(pruneUndoStack([entry], t0 + UNDO_DELETE_WINDOW_MS), []);
  assert.equal(pruneUndoStack([entry], t0 + 1000).length, 1);
  const expired = restoreDeletedRecords([], entry, t0 + UNDO_DELETE_WINDOW_MS);
  assert.deepEqual(expired, { records: [], restored: 0, skipped: 1, expired: true });
});

test("undo restore skips records whose id already exists again", () => {
  const t0 = 1_700_000_000_000;
  const records = [item({ id: "a", name: "A" }), item({ id: "b", name: "B" })];
  const { undoEntry } = deleteRecordsWithUndo("items", records, ["a", "b"], t0);
  // 删除后又导入了同 id 的 a：只恢复 b，不产生重复 a
  const current = [item({ id: "a", name: "A-imported" })];
  const result = restoreDeletedRecords(current, undoEntry, t0 + 1000);
  assert.deepEqual(result.records.map((entry) => entry.name), ["A-imported", "B"]);
  assert.equal(result.restored, 1);
  assert.equal(result.skipped, 1);
  assert.equal(current.length, 1); // 入参不被修改
});

test("undo delete message names single records, counts bulk, and localizes", () => {
  const t0 = 1_700_000_000_000;
  const single = captureDeletedRecords("items", [item({ name: "Qoder" })], ["1"], t0);
  assert.equal(undoDeleteMessage(single, "zh-CN", t0),
    "已删除服务「Qoder」，20 秒内可撤销。");
  assert.equal(undoDeleteMessage(single, "zh-CN", t0 + 7500),
    "已删除服务「Qoder」，13 秒内可撤销。");
  assert.equal(undoDeleteMessage(single, "en", t0),
    "Deleted service “Qoder”. Undo within 20s.");
  const bulk = captureDeletedRecords("items",
    [item({ id: "a" }), item({ id: "b" }), item({ id: "c" })], ["a", "b", "c"], t0);
  assert.equal(undoDeleteMessage(bulk, "zh-CN", t0), "已删除 3 个服务，20 秒内可撤销。");
  assert.equal(undoDeleteMessage(bulk, "en", t0), "Deleted 3 services. Undo within 20s.");
  assert.equal(undoDeleteMessage(null), "");
  assert.equal(localizeText("撤销删除", "en"), "Undo delete");
  assert.equal(localizeText("确定删除这条记录吗？删除后 20 秒内可撤销。", "en"),
    "Delete this record? You can undo within 20 seconds.");
  assert.equal(localizeText("已恢复 2 条被删除的记录。", "en"),
    "Restored 2 deleted records.");
});

// ===== 第 18 次定时迭代：无障碍与键盘操作改进 =====
test("palette keyboard navigation wraps and jumps to first/last", () => {
  assert.equal(nextPaletteIndex(0, 5, "ArrowDown"), 1);
  assert.equal(nextPaletteIndex(4, 5, "ArrowDown"), 0);
  assert.equal(nextPaletteIndex(0, 5, "ArrowUp"), 4);
  assert.equal(nextPaletteIndex(3, 5, "Home"), 0);
  assert.equal(nextPaletteIndex(1, 5, "End"), 4);
  assert.equal(nextPaletteIndex(0, 30, "PageDown"), 10);
  assert.equal(nextPaletteIndex(25, 30, "PageDown"), 29);
  assert.equal(nextPaletteIndex(25, 30, "PageUp"), 15);
  assert.equal(nextPaletteIndex(9, 5, "ArrowDown"), 0); // 越界先钳制再移动
  assert.equal(nextPaletteIndex(2, 0, "ArrowDown"), 0);
  assert.equal(nextPaletteIndex(2, 5, "x"), 2);
  assert.equal(paletteOptionId(3), "palette-option-3");
  assert.equal(paletteOptionId(-1), "palette-option-0");
});

test("single-key shortcuts never fire while typing in editable fields", () => {
  for (const tagName of ["INPUT", "TEXTAREA", "SELECT", "input"]) {
    assert.equal(isEditableShortcutTarget({ tagName }), true);
  }
  assert.equal(isEditableShortcutTarget({ tagName: "DIV", isContentEditable: true }), true);
  assert.equal(isEditableShortcutTarget({ tagName: "BUTTON" }), false);
  assert.equal(isEditableShortcutTarget(), false);
  assert.equal(shouldHandleSearchShortcut({ key: "/" }, { tagName: "BODY" }), true);
  assert.equal(shouldHandleSearchShortcut({ key: "/" }, { tagName: "INPUT" }), false);
  assert.equal(shouldHandleSearchShortcut({ key: "/", ctrlKey: true }, { tagName: "BODY" }), false);
  assert.equal(shouldHandleSearchShortcut({ key: "k" }, { tagName: "BODY" }), false);
});

test("reduced motion disables smooth scrolling and progress state clamps", () => {
  assert.equal(scrollBehaviorForMotion(true), "auto");
  assert.equal(scrollBehaviorForMotion(false), "smooth");
  assert.deepEqual(progressBarState(37.6),
    { valueMin: 0, valueMax: 100, valueNow: 38, valueText: "38%" });
  assert.equal(progressBarState(140).valueNow, 100);
  assert.equal(progressBarState(-5).valueNow, 0);
  assert.equal(progressBarState("x").valueNow, 0);
  assert.equal(serviceListResultText(3), "当前显示 3 个服务");
  assert.equal(serviceListResultText(1, "en"), "1 service shown");
  assert.equal(serviceListResultText(0, "en"), "0 services shown");
});

test("theme text color pairs meet WCAG AA contrast in both themes", () => {
  assert.equal(contrastRatio("#000000", "#ffffff"), 21);
  assert.equal(contrastRatio("#fff", "#000"), 21);
  assert.equal(relativeLuminance("not-a-color"), null);
  assert.equal(contrastRatio("red", "#ffffff"), null);
  for (const pair of THEME_CONTRAST_PAIRS) {
    assert.ok(contrastRatio(pair.foreground, pair.background) >= 4.5,
      `${pair.label} 对比度不足 4.5:1`);
  }
  // 深色主按钮不能再用白字（旧配色只有约 2.77:1）
  assert.ok(contrastRatio("#ffffff", "#9b8cff") < 4.5);
});

test("keyboard shortcut list is complete, unique, and localized", () => {
  const keys = KEYBOARD_SHORTCUTS.map((shortcut) => shortcut.keys);
  assert.equal(new Set(keys).size, keys.length);
  for (const shortcut of KEYBOARD_SHORTCUTS) {
    assert.notEqual(localizeText(shortcut.action, "en"), shortcut.action);
  }
  assert.equal(localizeText("跳到主要内容", "en"), "Skip to main content");
  assert.equal(localizeText("删除 Qoder", "en"), "Delete Qoder");
  assert.equal(localizeText("一键续期 Qoder", "en"), "Renew Qoder now");
  assert.equal(localizeText("键盘快捷键", "en"), "Keyboard shortcuts");
});

test("page markup keeps keyboard and screen-reader affordances", () => {
  const html = readFileSync(new URL("../index.html", import.meta.url), "utf8");
  const css = readFileSync(new URL("../styles.css", import.meta.url), "utf8");
  const app = readFileSync(new URL("../app.js", import.meta.url), "utf8");
  // 跳过链接与主内容落点
  assert.match(html, /class="skip-link" href="#mainContent"/);
  assert.match(html, /<main id="mainContent" tabindex="-1">/);
  // 文件导入键盘可达：输入框不能用 hidden 藏掉
  assert.doesNotMatch(html, /type="file"[^>]*hidden/);
  assert.equal(html.match(/class="file-input"/g).length, 3);
  // 只有 placeholder 的搜索框都补了 aria-label
  for (const id of ["search", "skillSearch", "templateSearch", "priceSearch",
    "statusSearch", "openRouterModelSearch", "skillCheckFilter", "paletteInput"]) {
    assert.match(html, new RegExp(`id="${id}"[^>]*aria-label=`), `${id} 缺 aria-label`);
  }
  // 命令面板 combobox 语义与整表 aria-live 移除
  assert.match(html, /id="paletteInput"[^>]*role="combobox"[^>]*aria-controls="paletteList"/);
  assert.doesNotMatch(html, /id="cards"[^>]*aria-live/);
  assert.match(html, /id="listResultCount" class="sr-only" role="status"/);
  // 焦点样式、减少动态效果与高对比度适配
  assert.match(css, /:focus-visible \{ outline:3px solid var\(--focus\)/);
  assert.match(css, /\.file-label:focus-within/);
  assert.match(css, /@media \(prefers-reduced-motion: reduce\)/);
  assert.match(css, /@media \(forced-colors: active\)/);
  assert.match(css, /--accent-ink:#17102e/);
  // 程序滚动统一走 scrollBehavior()，不再硬编码 smooth
  assert.doesNotMatch(app, /behavior: ?"smooth"/);
  assert.match(app, /aria-activedescendant/);
  assert.match(app, /role="progressbar"/);
});

test("safeHttpUrl only allows http/https without embedded credentials", () => {
  assert.equal(safeHttpUrl("https://qoder.com"), "https://qoder.com/");
  assert.equal(safeHttpUrl(" http://localhost:11434/v1 "), "http://localhost:11434/v1");
  for (const bad of ["javascript:alert(1)", "data:text/html,<script>1</script>", "ftp://example.com",
    "https://user:pass@example.com", "//example.com", "example.com", "", null, undefined]) {
    assert.equal(safeHttpUrl(bad), "", String(bad));
  }
});

test("normalizeRecordId keeps safe ids and regenerates unsafe ones", () => {
  assert.equal(normalizeRecordId("550e8400-e29b-41d4-a716-446655440000"), "550e8400-e29b-41d4-a716-446655440000");
  assert.equal(normalizeRecordId("qoder_1.2"), "qoder_1.2");
  for (const bad of ['x" onmouseover="alert(1)', "<script>", "a b", "", null, {}, "x".repeat(65)]) {
    const id = normalizeRecordId(bad);
    assert.match(id, /^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/);
    assert.notEqual(id, bad);
  }
});

test("escapeHtml neutralizes markup and attribute breakouts", () => {
  assert.equal(escapeHtml('<img src=x onerror="alert(1)">'),
    "&lt;img src=x onerror=&quot;alert(1)&quot;&gt;");
  assert.equal(escapeHtml("a & b's"), "a &amp; b&#39;s");
  assert.equal(escapeHtml(null), "");
});

test("imports drop script links and unsafe ids instead of storing them", () => {
  const [parsed] = parseImport(JSON.stringify({ items: [
    { id: 'x" onclick="alert(1)', name: "Evil", url: "javascript:alert(1)" },
  ] }));
  assert.equal(parsed.url, "");
  assert.match(parsed.id, /^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/);
  assert.equal(normalizeStatusPage({ name: "p", url: "javascript:alert(1)" }).url, "");
  assert.ok(validateItem(item({ url: "javascript:alert(1)" })).length > 0);
  assert.equal(validateItem(item({ url: "https://qoder.com" })).length, 0);
  const preview = previewServiceImport(JSON.stringify([
    { id: 'a"><script>alert(1)</script>', name: "Evil", url: "https://user:pass@example.com" },
  ]));
  assert.equal(preview.items[0].url, "");
  assert.match(preview.items[0].id, /^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/);
  assert.match(preview.issues.map((issue) => issue.message).join("\n"), /不安全字符/);
});

test("CSV export neutralizes spreadsheet formulas and import restores text", () => {
  const csv = toCsv([item({ name: "=2+5+cmd|' /C calc'!A0", plan: "@SUM(1+1)", notes: "-2+3" })]);
  assert.match(csv, /'=2\+5/);
  assert.match(csv, /'@SUM/);
  assert.match(csv, /'-2\+3/);
  const [restored] = parseCsv(csv);
  assert.equal(restored.name, "=2+5+cmd|' /C calc'!A0");
  assert.equal(restored.plan, "@SUM(1+1)");
  assert.equal(restored.notes, "-2+3");
  assert.equal(parseCsv(toCsv([item({ name: "Qoder" })]))[0].name, "Qoder");
});

test("MCP generator rejects prototype-polluting names and keys", () => {
  assert.match(normalizeMcpServer({ name: "__proto__", command: "npx" }).errors.join(" "), /保留名/);
  assert.match(normalizeMcpServer({ name: "constructor", command: "npx" }).errors.join(" "), /保留名/);
  const env = parseKeyValueLines("__proto__=polluted\nSAFE=1", "env");
  assert.match(env.errors.join(" "), /保留名/);
  assert.equal({}.polluted, undefined);
  const merged = mergeMcpConfig("{}", { name: "__proto__", command: "npx" });
  assert.equal(merged.ok, false);
  assert.equal({}.polluted, undefined);
});

test("page ships a CSP and referrer policy, app escapes record ids", () => {
  const html = readFileSync(new URL("../index.html", import.meta.url), "utf8");
  assert.match(html, /http-equiv="Content-Security-Policy"/);
  assert.match(html, /default-src 'self'/);
  assert.match(html, /object-src 'none'/);
  assert.match(html, /base-uri 'none'/);
  assert.match(html, /name="referrer" content="no-referrer"/);
  assert.doesNotMatch(html, /script-src[^;"]*'unsafe-inline'/);
  const app = readFileSync(new URL("../app.js", import.meta.url), "utf8");
  assert.doesNotMatch(app, /data-[a-z-]+="\$\{(item|skill|template|record|entry)\.id\}"/);
  assert.doesNotMatch(app, /href="\$\{escapeHtml\((item\.url|skill\.source|entry\.url)\)\}"/);
});

// ===== 第 20 次定时迭代：v1.0 发布打磨与完整回归 =====
const readProjectFile = (name) => readFileSync(new URL(`../${name}`, import.meta.url), "utf8");

test("v1.0 version is consistent across package, service worker, changelog and page", () => {
  assert.equal(APP_VERSION, "1.0.0");
  assert.equal(JSON.parse(readProjectFile("package.json")).version, APP_VERSION);
  assert.match(readProjectFile("sw.js"), new RegExp(`quota-watch-v${APP_VERSION.replaceAll(".", "\\.")}`));
  assert.match(readProjectFile("CHANGELOG.md"), new RegExp(`^## v${APP_VERSION.replaceAll(".", "\\.")} `, "m"));
  assert.match(readProjectFile("index.html"), /id="appVersion"/);
  assert.match(readProjectFile("app.js"), /QuotaWatch v\$\{APP_VERSION\}/);
  assert.match(buildMarkdownReport({ items: [item()], now }), /QuotaWatch v1\.0\.0/);
});

test("full backup carries appVersion and old backups without it still restore", () => {
  const backup = buildBackup({ items: [item()] });
  assert.equal(backup.appVersion, APP_VERSION);
  const preview = previewBackupImport(JSON.stringify(backup));
  assert.equal(preview.backupAppVersion, APP_VERSION);
  assert.equal(preview.unknownFields.includes("appVersion"), false);
  assert.match(buildImportPreviewMarkdown(preview, { now }), /备份应用版本：QuotaWatch v1\.0\.0/);
  const legacy = { ...backup }; delete legacy.appVersion;
  assert.equal(parseBackup(JSON.stringify(legacy)).appVersion, "");
  assert.equal(previewBackupImport(JSON.stringify(legacy)).backupAppVersion, "");
  const forged = { ...backup, appVersion: '"><script>alert(1)</script>' };
  assert.equal(parseBackup(JSON.stringify(forged)).appVersion, "");
});

test("every element id app.js looks up exists in the page or its own templates", () => {
  const html = readProjectFile("index.html");
  const app = readProjectFile("app.js");
  const pageIds = [...html.matchAll(/ id="([^"]+)"/g)].map((match) => match[1]);
  assert.equal(new Set(pageIds).size, pageIds.length, "index.html has no duplicate ids");
  const known = new Set([...pageIds, ...[...app.matchAll(/ id="([^"]+)"/g)].map((match) => match[1])]);
  const missing = [...app.matchAll(/\$\("([A-Za-z0-9_]+)"\)/g)].map((match) => match[1])
    .filter((id) => !known.has(id));
  assert.deepEqual([...new Set(missing)], []);
  for (const match of html.matchAll(/ (?:for|aria-controls)="([^"]+)"/g)) {
    assert.ok(pageIds.includes(match[1]), `${match[1]} reference resolves`);
  }
});

test("every named import in app.js is exported by logic.js", () => {
  const app = readProjectFile("app.js");
  const logic = readProjectFile("logic.js");
  const imports = app.match(/import \{([^}]+)\} from "\.\/logic\.js"/s)[1]
    .split(",").map((name) => name.trim()).filter(Boolean);
  const exported = new Set([...logic.matchAll(/export (?:async function|function|const|let|class) ([A-Za-z0-9_]+)/g)]
    .map((match) => match[1]));
  assert.deepEqual(imports.filter((name) => !exported.has(name)), []);
});

test("PWA manifest and service worker only cache existing same-origin assets", () => {
  const manifest = JSON.parse(readProjectFile("manifest.webmanifest"));
  assert.equal(manifest.name, "QuotaWatch · AI 额度到期管家");
  assert.equal(manifest.display, "standalone");
  assert.ok(manifest.start_url && manifest.icons.length > 0);
  for (const icon of manifest.icons) assert.ok(existsSync(new URL(`../${icon.src}`, import.meta.url)), icon.src);
  const sw = readProjectFile("sw.js");
  const assets = sw.match(/const ASSETS = \[([^\]]+)\]/)[1]
    .split(",").map((entry) => entry.trim().replaceAll('"', "")).filter((entry) => entry && entry !== "./");
  for (const asset of assets) assert.ok(existsSync(new URL(`../${asset}`, import.meta.url)), asset);
  assert.match(sw, /skipWaiting/);
  assert.match(sw, /clients\.claim/);
  assert.match(sw, /url\.origin !== self\.location\.origin/);
  assert.match(sw, /request\.mode === "navigate"/);
});

test("v1.0 end-to-end: full backup round-trips every collection unchanged", () => {
  const data = {
    items: [item({ category: "编程工具", tags: ["编程", "额度包"], currency: "CNY", url: "https://qoder.com" })],
    skills: [{ id: "s1", name: "photo-retouch", version: "1.0.0", latestVersion: "1.1.0" }],
    templates: [{ id: "t1", title: "周报", category: "Prompt", tags: ["写作"], content: "总结本周进展" }],
    usage: [{ id: "u1", date: "2026-12-01", model: "gpt-x", requests: 2, inputTokens: 100, outputTokens: 50, cachedTokens: 10, cost: 1.5, currency: "USD" }],
    modelPrices: [{ id: "p1", model: "gpt-x", inputPricePerMillion: 2, outputPricePerMillion: 8, cachedPricePerMillion: 0.5, currency: "USD" }],
    statusPages: [{ id: "sp1", name: "OpenAI", url: "https://status.openai.com", notes: "" }],
    budget: { monthlyBudget: 200, currency: "CNY", alertPercent: 80 },
    sortOption: "expiresAsc", language: "en", theme: "dark",
  };
  const text = JSON.stringify(buildBackup(data));
  const preview = previewBackupImport(text);
  assert.equal(preview.canImport, true);
  assert.equal(preview.errorCount, 0);
  const restored = parseBackup(text);
  assert.equal(restored.appVersion, APP_VERSION);
  assert.equal(restored.items[0].name, "Qoder");
  assert.deepEqual(restored.items[0].tags, ["编程", "额度包"]);
  assert.equal(restored.skills[0].latestVersion, "1.1.0");
  assert.equal(restored.templates[0].content, "总结本周进展");
  assert.equal(restored.usage[0].cost, 1.5);
  assert.equal(restored.modelPrices[0].outputPricePerMillion, 8);
  assert.equal(restored.statusPages[0].url, "https://status.openai.com/");
  assert.equal(restored.language, "en");
  assert.equal(restored.theme, "dark");
  assert.equal(restored.sortOption, "expiresAsc");
  assert.doesNotMatch(text, /api[_-]?key/i);
});
