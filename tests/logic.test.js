import test from "node:test";
import assert from "node:assert/strict";
import { SERVICE_PRESETS, calculateModelCost, expiringItems, getPreset, normalizeSkill, normalizeTemplate, parseCsv, parseImport, parseTemplatesImport, presetFormValues, remainingPercent, addRenewalCycle, normalizeRenewalCycle, renewItem, renewalCycleLabel, searchSkills, searchTemplates, sortItems, statusFor, summarize, summarizeUsage, toCsv, validateItem } from "../logic.js";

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
  assert.deepEqual(summary, { services:2, expiringSoon:1, expired:1, monthlyCost:20, remainingCredits:250 });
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
