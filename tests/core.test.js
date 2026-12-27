import test from "node:test";
import assert from "node:assert/strict";

import {
  ITEM_STATUS,
  READINESS_LABELS,
  READINESS_STATUS,
} from "../js/core/constants.js";
import {
  calculateScoreDelta,
  evaluateAudit,
  formatScore,
  simulateWhatIf,
} from "../js/core/scoring.js";
import { AuditStore } from "../js/state/store.js";
import {
  validateAuditItem,
  validateAuditItemsList,
} from "../js/core/validation.js";
import { getBuiltInTemplates } from "../js/core/templates.js";
import {
  decodeSessionFromHash,
  encodeSessionToHash,
  formatSummaryText,
  parseAndValidateImportJson,
  serializeSessionToJson,
} from "../js/core/portability.js";

test("Mesin skor berbobot mengabaikan item N/A dari total bobot aktif", () => {
  const result = evaluateAudit([
    { id: "a", title: "Item A", category: "Cat", weight: 4, status: ITEM_STATUS.PASS, isCritical: false },
    { id: "b", title: "Item B", category: "Cat", weight: 1, status: ITEM_STATUS.FAIL, isCritical: false },
    { id: "c", title: "Item C", category: "Cat", weight: 5, status: ITEM_STATUS.NA, isCritical: true },
  ]);

  assert.equal(result.hasEvaluableItems, true);
  assert.equal(result.totalWeight, 5);
  assert.equal(result.passedWeight, 4);
  assert.equal(result.score, 80);
  assert.equal(result.naCount, 1);
  assert.equal(result.criticalFailCount, 0);
  assert.equal(result.statusCode, READINESS_STATUS.CONDITIONAL);
});

test("Mesin skor menangani total bobot aktif = 0 tanpa NaN atau Infinity", () => {
  const allNa = evaluateAudit([
    { id: "a", title: "Item A", category: "Cat", weight: 5, status: ITEM_STATUS.NA, isCritical: false },
  ]);
  assert.equal(allNa.hasEvaluableItems, false);
  assert.equal(allNa.score, 0);
  assert.equal(Number.isFinite(allNa.score), true);
  assert.equal(formatScore(allNa.score, allNa.hasEvaluableItems), "—");
  assert.equal(allNa.statusCode, READINESS_STATUS.NO_ACTIVE);

  const empty = evaluateAudit([]);
  assert.equal(empty.hasEvaluableItems, false);
  assert.equal(empty.score, 0);
  assert.equal(empty.statusCode, READINESS_STATUS.NO_ACTIVE);
});

test("Aturan hard-fail menahan status meskipun skor persentase tinggi", () => {
  const result = evaluateAudit([
    { id: "a", title: "Bonus 1", category: "UX", weight: 19, status: ITEM_STATUS.PASS, isCritical: false },
    { id: "crit", title: "Celah XSS", category: "Keamanan", weight: 1, status: ITEM_STATUS.FAIL, isCritical: true },
  ]);

  assert.equal(result.score, 95);
  assert.equal(result.criticalFailCount, 1);
  assert.equal(result.statusCode, READINESS_STATUS.BLOCKED);
  assert.equal(result.statusLabel, READINESS_LABELS[READINESS_STATUS.BLOCKED]);
});

test("Status Siap tercapai jika skor >= 85% dan tidak ada item kritis gagal", () => {
  const result = evaluateAudit([
    { id: "a", title: "Keamanan OK", category: "Keamanan", weight: 5, status: ITEM_STATUS.PASS, isCritical: true },
    { id: "b", title: "UX OK", category: "UX", weight: 4, status: ITEM_STATUS.PASS, isCritical: false },
    { id: "c", title: "Minor", category: "Docs", weight: 1, status: ITEM_STATUS.FAIL, isCritical: false },
  ]);

  assert.equal(result.score, 90);
  assert.equal(result.statusCode, READINESS_STATUS.READY);
});

test("Daftar Prioritas Perbaikan mengurutkan kritis gagal dahulu lalu bobot terbesar", () => {
  const result = evaluateAudit([
    { id: "f1", title: "Minor fail", category: "Docs", weight: 2, status: ITEM_STATUS.FAIL, isCritical: false },
    { id: "f2", title: "Major fail", category: "Perf", weight: 5, status: ITEM_STATUS.FAIL, isCritical: false },
    { id: "c1", title: "Critical small", category: "Sec", weight: 1, status: ITEM_STATUS.FAIL, isCritical: true },
    { id: "c2", title: "Critical big", category: "Sec", weight: 4, status: ITEM_STATUS.FAIL, isCritical: true },
    { id: "p1", title: "Passed crit", category: "Sec", weight: 5, status: ITEM_STATUS.PASS, isCritical: true },
  ]);

  assert.deepEqual(
    result.priorityRemediation.map((item) => item.id),
    ["c2", "c1", "f2", "f1"]
  );
});

test("Perhitungan delta skor terhadap snapshot sebelumnya", () => {
  assert.deepEqual(
    calculateScoreDelta(80, true, { score: 65.5, hasEvaluableItems: true }),
    { available: true, diff: 14.5, label: "+14.5% vs sebelumnya", direction: "up" }
  );
  assert.deepEqual(
    calculateScoreDelta(60, true, { score: 75, hasEvaluableItems: true }),
    { available: true, diff: -15, label: "-15% vs sebelumnya", direction: "down" }
  );
  assert.equal(calculateScoreDelta(80, true, null).available, false);
});

test("Validasi item mencegah judul kosong, bobot <= 0 / NaN, dan duplikasi ID", () => {
  assert.equal(validateAuditItem({ title: "   ", weight: 3, status: "pass" }).ok, false);
  assert.equal(validateAuditItem({ title: "Valid", weight: 0, status: "pass" }).ok, false);
  assert.equal(validateAuditItem({ title: "Valid", weight: -2, status: "pass" }).ok, false);
  assert.equal(validateAuditItem({ title: "Valid", weight: "abc", status: "pass" }).ok, false);
  assert.equal(
    validateAuditItem({ id: "dup", title: "Valid", weight: 3, status: "pass" }, { existingIds: ["dup"] }).ok,
    false
  );

  // Edit diri sendiri dengan ID yang sama harus diizinkan
  const selfEdit = validateAuditItem(
    { id: "dup", title: "Diperbarui", weight: 4, status: "pass" },
    { existingIds: ["dup"], ignoreId: "dup" }
  );
  assert.equal(selfEdit.ok, true);
  assert.equal(selfEdit.item.title, "Diperbarui");
});

test("Minimal 3 template bawaan valid dan bebas duplikasi ID", () => {
  const templates = getBuiltInTemplates();
  assert.ok(templates.length >= 3);

  for (const tpl of templates) {
    const check = validateAuditItemsList(tpl.items);
    assert.equal(check.ok, true, `Template "${tpl.name}" tidak valid: ${check.ok ? "" : check.error}`);
  }
});

test("Portabilitas: JSON export/import ketat & ringkasan teks", () => {
  const session = {
    sessionName: "Rilis Web v2.0",
    templateId: "builtin-web-release",
    items: [
      { id: "sec-1", title: "Uji XSS", category: "Keamanan", weight: 5, status: "fail", isCritical: true, note: "Cek DOM" },
      { id: "ux-1", title: "Uji HP", category: "UX", weight: 3, status: "pass", isCritical: false, note: "" },
    ],
  };

  const json = serializeSessionToJson(session);
  const imported = parseAndValidateImportJson(json);
  assert.equal(imported.ok, true);
  assert.equal(imported.data.sessionName, "Rilis Web v2.0");
  assert.equal(imported.data.items.length, 2);

  // JSON rusak / tidak valid harus ditolak
  assert.equal(parseAndValidateImportJson("{invalid").ok, false);
  assert.equal(parseAndValidateImportJson(JSON.stringify({ version: 99, items: [] })).ok, false);
  assert.equal(
    parseAndValidateImportJson(JSON.stringify({
      version: 1,
      items: [{ id: "dup", title: "A", weight: 1, status: "pass" }, { id: "dup", title: "B", weight: 1, status: "fail" }],
    })).ok,
    false
  );

  const summary = formatSummaryText(session, evaluateAudit(session.items));
  assert.ok(summary.includes("Tertahan Item Kritis"));
  assert.ok(summary.includes("[KRITIS] Uji XSS"));
});

test("Portabilitas: Encode/decode URL hash UTF-8 aman & tangani hash rusak", () => {
  const session = {
    sessionName: "Audit Rilis — Produksi 🚀",
    items: [
      { id: "id-1", title: "Validasi UTF-8: café, naïve, 日本語", category: "I18n", weight: 3, status: "pass", isCritical: false, note: "Catatan ✓" },
      { id: "id-2", title: "Keamanan Kritis", category: "Keamanan", weight: 5, status: "fail", isCritical: true, note: "" },
    ],
  };

  const hash = encodeSessionToHash(session);
  assert.ok(hash.startsWith("#data="));

  const decoded = decodeSessionFromHash(hash);
  assert.equal(decoded.ok, true);
  assert.equal(decoded.data.sessionName, session.sessionName);
  assert.equal(decoded.data.items[0].title, session.items[0].title);
  assert.equal(decoded.data.items[1].isCritical, true);

  // Tanpa hash data -> null
  assert.equal(decodeSessionFromHash("#section-1"), null);
  assert.equal(decodeSessionFromHash(""), null);

  // Hash rusak -> error aman tanpa throw
  assert.equal(decodeSessionFromHash("#data=!!!bukan-base64!!!").ok, false);
  assert.equal(decodeSessionFromHash("#data=").ok, false);

  // Hash melebihi batas ukuran aman -> ditolak
  const oversizedHash = "#data=" + "A".repeat(40000);
  assert.equal(decodeSessionFromHash(oversizedHash).ok, false);
});

test("Simulasi What-If memperhitungkan aturan hard-fail dan memilih bobot terbesar", () => {
  const items = [
    { id: "p1", title: "Sudah lolos", category: "UX", weight: 7, status: ITEM_STATUS.PASS, isCritical: false },
    { id: "c1", title: "Kritis gagal", category: "Keamanan", weight: 1, status: ITEM_STATUS.FAIL, isCritical: true },
    { id: "f1", title: "Gagal kecil", category: "Docs", weight: 1, status: ITEM_STATUS.FAIL, isCritical: false },
    { id: "f2", title: "Gagal besar", category: "Perf", weight: 1, status: ITEM_STATUS.FAIL, isCritical: false },
  ];
  // Total weight = 10, passed = 7 (70%). Target = 85%.
  // Harus memilih c1 (kritis -> 80%) lalu f1/f2 (1 bobot -> 90% >= 85%).
  const sim = simulateWhatIf(items, 85);
  assert.equal(sim.alreadyMeetsTarget, false);
  assert.equal(sim.blockedByCritical, true);
  assert.equal(sim.achievable, true);
  assert.equal(sim.recommendedItems[0].id, "c1");
  assert.equal(sim.recommendedItems.length, 2);
  assert.ok(sim.projectedScore >= 85);
  assert.equal(sim.projectedStatusCode, READINESS_STATUS.READY);

  // Jika skor sudah 90% tapi masih ada kritis gagal, alreadyMeetsTarget harus false
  const blockedHigh = simulateWhatIf([
    { id: "a", title: "A", category: "UX", weight: 9, status: ITEM_STATUS.PASS, isCritical: false },
    { id: "b", title: "B", category: "Sec", weight: 1, status: ITEM_STATUS.FAIL, isCritical: true },
  ], 85);
  assert.equal(blockedHigh.alreadyMeetsTarget, false);
  assert.equal(blockedHigh.recommendedItems[0].id, "b");
});

test("Validasi item mengembalikan nama field spesifik untuk umpan balik inline", () => {
  const emptyTitle = validateAuditItem({ title: "", weight: 3, status: "pass" });
  assert.equal(emptyTitle.ok, false);
  assert.equal(emptyTitle.field, "title");

  const badWeight = validateAuditItem({ title: "OK", weight: 0, status: "pass" });
  assert.equal(badWeight.ok, false);
  assert.equal(badWeight.field, "weight");

  const dupId = validateAuditItem({ id: "x", title: "OK", weight: 2, status: "pass" }, { existingIds: ["x"] });
  assert.equal(dupId.ok, false);
  assert.equal(dupId.field, "id");
});

test("AuditStore: duplikasi item, pindah kategori cepat, catatan snapshot, dan terapkan simulasi", () => {
  const store = new AuditStore();
  const firstId = store.state.items[0].id;

  const dupRes = store.duplicateItem(firstId);
  assert.equal(dupRes.ok, true);
  assert.ok(dupRes.item.title.endsWith("(Salinan)"));
  assert.notEqual(dupRes.item.id, firstId);

  const moveRes = store.moveItemCategory(dupRes.item.id, "Kategori Baru");
  assert.equal(moveRes.ok, true);
  assert.equal(moveRes.item.category, "Kategori Baru");

  const snapRes = store.saveHistorySnapshot("Snapshot uji coba");
  assert.equal(snapRes.ok, true);
  assert.equal(snapRes.entry.note, "Snapshot uji coba");

  assert.equal(store.setWhatIfTarget(90), true);
  assert.equal(store.state.whatIfTarget, 90);
});
