import test from "node:test";
import assert from "node:assert/strict";
import { SERVICE_PRESETS, expiringItems, getPreset, parseCsv, parseImport, presetFormValues, remainingPercent, sortItems, statusFor, summarize, toCsv, validateItem } from "../logic.js";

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
