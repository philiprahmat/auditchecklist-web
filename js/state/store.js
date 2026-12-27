/**
 * Store terpusat AuditChecklist.
 * Memisahkan manajemen state, template kustom, riwayat evaluasi, filter, dan persistensi lokal.
 * Menggunakan mekanisme versi/tanda tangan (version counters per slice) agar UI dapat
 * menghindari render ulang yang tidak perlu.
 */

import {
  ITEM_STATUS,
  LIMITS,
  SCORE_THRESHOLDS,
  STORAGE_KEYS,
  VALID_STATUSES,
} from "../core/constants.js";
import { evaluateAudit, simulateWhatIf } from "../core/scoring.js";
import {
  cloneItems,
  getBuiltInTemplates,
  getDefaultTemplate,
} from "../core/templates.js";
import {
  generateUniqueId,
  sanitizeText,
  validateAuditItem,
  validateAuditItemsList,
  validateTemplateName,
} from "../core/validation.js";
import {
  safeReadJson,
  safeWriteJson,
} from "./storage.js";

/**
 * Buat ID unik untuk entitas template/riwayat.
 * @param {string} prefix
 * @returns {string}
 */
function createEntityId(prefix) {
  const ts = Date.now().toString(36);
  const rand = Math.random().toString(36).slice(2, 7);
  return `${prefix}-${ts}-${rand}`;
}

/**
 * Validasi daftar template kustom yang dimuat dari storage.
 * @param {unknown} raw
 * @returns {Array<object>}
 */
function sanitizeLoadedTemplates(raw) {
  if (!Array.isArray(raw)) return [];
  const result = [];
  const seenIds = new Set();

  for (const tpl of raw) {
    if (!tpl || typeof tpl !== "object" || Array.isArray(tpl)) continue;
    const id = sanitizeText(tpl.id, 80);
    const name = sanitizeText(tpl.name, LIMITS.MAX_TEMPLATE_NAME_LENGTH);
    if (!id || !name || id.startsWith("builtin-") || seenIds.has(id)) continue;

    const itemsRes = validateAuditItemsList(tpl.items);
    if (!itemsRes.ok) continue;

    seenIds.add(id);
    result.push({
      id,
      name,
      description: sanitizeText(tpl.description, LIMITS.MAX_TEMPLATE_DESC_LENGTH),
      builtIn: false,
      items: itemsRes.items,
    });
  }

  return result.slice(0, LIMITS.MAX_CUSTOM_TEMPLATES);
}

/**
 * Validasi daftar riwayat yang dimuat dari storage.
 * @param {unknown} raw
 * @returns {Array<object>}
 */
function sanitizeLoadedHistory(raw) {
  if (!Array.isArray(raw)) return [];
  const result = [];

  for (const entry of raw) {
    if (!entry || typeof entry !== "object" || Array.isArray(entry)) continue;
    const id = sanitizeText(entry.id, 80);
    const savedAt = sanitizeText(entry.savedAt, 40);
    if (!id || !savedAt) continue;

    const score = Number(entry.score);
    result.push({
      id,
      savedAt,
      sessionName: sanitizeText(entry.sessionName, LIMITS.MAX_SESSION_NAME_LENGTH) || "Sesi Audit",
      templateName: sanitizeText(entry.templateName, LIMITS.MAX_TEMPLATE_NAME_LENGTH) || "",
      score: Number.isFinite(score) ? Math.max(0, Math.min(100, score)) : 0,
      hasEvaluableItems: Boolean(entry.hasEvaluableItems),
      passCount: Math.max(0, Number(entry.passCount) || 0),
      failCount: Math.max(0, Number(entry.failCount) || 0),
      naCount: Math.max(0, Number(entry.naCount) || 0),
      criticalFailCount: Math.max(0, Number(entry.criticalFailCount) || 0),
      totalCount: Math.max(0, Number(entry.totalCount) || 0),
      statusCode: sanitizeText(entry.statusCode, 30) || "no_active",
      statusLabel: sanitizeText(entry.statusLabel, 40) || "Belum Dinilai",
      note: sanitizeText(entry.note, LIMITS.MAX_SNAPSHOT_NOTE_LENGTH),
      failedSummary: Array.isArray(entry.failedSummary)
        ? entry.failedSummary
            .slice(0, 6)
            .map((s) => sanitizeText(s, 140))
            .filter(Boolean)
        : [],
    });
  }

  return result.slice(0, LIMITS.MAX_HISTORY);
}

export class AuditStore {
  constructor() {
    this.listeners = new Set();
    this.storageWarning = "";
    this.builtInTemplates = getBuiltInTemplates();

    // Muat template kustom
    const tplLoad = safeReadJson(STORAGE_KEYS.TEMPLATES, []);
    this.customTemplates = sanitizeLoadedTemplates(tplLoad.data);
    if (tplLoad.unavailable) {
      this.storageWarning = "Penyimpanan lokal browser tidak tersedia. Data hanya bertahan selama halaman ini terbuka.";
    }

    // Muat riwayat
    const historyLoad = safeReadJson(STORAGE_KEYS.HISTORY, []);
    this.history = sanitizeLoadedHistory(historyLoad.data);

    // Muat sesi aktif
    const stateLoad = safeReadJson(STORAGE_KEYS.STATE, null);
    const defaultTpl = getDefaultTemplate();
    let initialTemplateId = defaultTpl.id;
    let initialSessionName = defaultTpl.name;
    let initialItems = cloneItems(defaultTpl.items);

    if (stateLoad.ok && stateLoad.data && typeof stateLoad.data === "object") {
      const saved = stateLoad.data;
      const itemsCheck = validateAuditItemsList(saved.items);
      if (itemsCheck.ok) {
        initialItems = itemsCheck.items;
        initialSessionName = sanitizeText(saved.sessionName, LIMITS.MAX_SESSION_NAME_LENGTH) || defaultTpl.name;
        const candidateTplId = sanitizeText(saved.templateId, 80);
        initialTemplateId = this.findTemplateById(candidateTplId) ? candidateTplId : "";
      }
    }

    this.state = {
      templateId: initialTemplateId,
      sessionName: initialSessionName,
      items: initialItems,
      filters: {
        search: "",
        category: "all",
        status: "all", // all | pass | fail | critical | na
      },
      whatIfTarget: SCORE_THRESHOLDS.READY,
    };

    // Counter revisi per bagian untuk mencegah re-render yang tidak perlu
    this.revisions = {
      session: 1,
      filters: 1,
      templates: 1,
      history: 1,
      simulation: 1,
    };

    this._evaluationCache = {
      revision: -1,
      value: null,
    };
  }

  subscribe(listener) {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  _notify(changedSlices) {
    for (const slice of changedSlices) {
      if (slice in this.revisions) {
        this.revisions[slice] += 1;
      }
    }
    const snapshot = this.getSnapshot();
    for (const listener of this.listeners) {
      listener(snapshot, changedSlices);
    }
  }

  _persistState() {
    const res = safeWriteJson(STORAGE_KEYS.STATE, {
      templateId: this.state.templateId,
      sessionName: this.state.sessionName,
      items: this.state.items,
    });
    if (!res.ok) {
      this.storageWarning = res.message;
    }
    return res;
  }

  _persistTemplates() {
    const res = safeWriteJson(STORAGE_KEYS.TEMPLATES, this.customTemplates);
    if (!res.ok) {
      this.storageWarning = res.message;
    }
    return res;
  }

  _persistHistory() {
    const res = safeWriteJson(STORAGE_KEYS.HISTORY, this.history);
    if (!res.ok) {
      this.storageWarning = res.message;
    }
    return res;
  }

  getAllTemplates() {
    return [...this.builtInTemplates, ...this.customTemplates];
  }

  findTemplateById(id) {
    if (!id) return null;
    return this.getAllTemplates().find((tpl) => tpl.id === id) || null;
  }

  getEvaluation() {
    if (this._evaluationCache.revision !== this.revisions.session) {
      this._evaluationCache = {
        revision: this.revisions.session,
        value: evaluateAudit(this.state.items),
      };
    }
    return this._evaluationCache.value;
  }

  getWhatIfSimulation() {
    return simulateWhatIf(this.state.items, this.state.whatIfTarget);
  }

  getCategories() {
    const set = new Set();
    for (const item of this.state.items) {
      if (item && item.category) set.add(item.category);
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b, "id"));
  }

  getFilteredItems() {
    const { search, category, status } = this.state.filters;
    const query = search.trim().toLowerCase();

    return this.state.items.filter((item) => {
      if (category !== "all" && item.category !== category) {
        return false;
      }

      if (status === "critical") {
        if (!item.isCritical) return false;
      } else if (status !== "all" && item.status !== status) {
        return false;
      }

      if (query) {
        const hay = `${item.id} ${item.title} ${item.category} ${item.note || ""}`.toLowerCase();
        if (!hay.includes(query)) return false;
      }

      return true;
    });
  }

  getSnapshot() {
    return {
      templateId: this.state.templateId,
      sessionName: this.state.sessionName,
      items: this.state.items,
      filters: { ...this.state.filters },
      templates: this.getAllTemplates(),
      activeTemplate: this.findTemplateById(this.state.templateId),
      history: this.history,
      evaluation: this.getEvaluation(),
      whatIfTarget: this.state.whatIfTarget,
      whatIfSimulation: this.getWhatIfSimulation(),
      categories: this.getCategories(),
      filteredItems: this.getFilteredItems(),
      storageWarning: this.storageWarning,
      revisions: { ...this.revisions },
    };
  }

  /* ---------- Manajemen Sesi & Filter ---------- */

  setSessionName(name) {
    const cleaned = sanitizeText(name, LIMITS.MAX_SESSION_NAME_LENGTH);
    if (cleaned === this.state.sessionName) return false;
    this.state.sessionName = cleaned;
    this._persistState();
    this._notify(["session"]);
    return true;
  }

  setFilter(partial) {
    const next = {
      search: partial.search !== undefined ? String(partial.search) : this.state.filters.search,
      category: partial.category !== undefined ? String(partial.category) : this.state.filters.category,
      status: partial.status !== undefined ? String(partial.status) : this.state.filters.status,
    };

    if (
      next.search === this.state.filters.search &&
      next.category === this.state.filters.category &&
      next.status === this.state.filters.status
    ) {
      return false; // Hindari re-render saat filter tidak berubah
    }

    this.state.filters = next;
    this._notify(["filters"]);
    return true;
  }

  resetFilters() {
    return this.setFilter({ search: "", category: "all", status: "all" });
  }

  setWhatIfTarget(targetPercent) {
    const num = Number(targetPercent);
    const clamped = Number.isFinite(num)
      ? Math.round(Math.max(1, Math.min(100, num)) * 10) / 10
      : SCORE_THRESHOLDS.READY;
    if (clamped === this.state.whatIfTarget) return false;
    this.state.whatIfTarget = clamped;
    this._notify(["simulation"]);
    return true;
  }

  /* ---------- CRUD Item Audit ---------- */

  addItem(rawItem) {
    if (this.state.items.length >= LIMITS.MAX_ITEMS) {
      return { ok: false, error: `Jumlah item sudah mencapai batas maksimal (${LIMITS.MAX_ITEMS}).` };
    }

    const existingIds = this.state.items.map((item) => item.id);
    const res = validateAuditItem(rawItem, { existingIds });
    if (!res.ok) return res;

    this.state.items = [...this.state.items, res.item];
    const persist = this._persistState();
    this._notify(["session", "filters"]);
    return { ok: true, item: res.item, persist };
  }

  updateItem(originalId, rawItem) {
    const idx = this.state.items.findIndex((item) => item.id === originalId);
    if (idx === -1) {
      return { ok: false, error: "Item yang akan diubah tidak ditemukan." };
    }

    const existingIds = this.state.items.map((item) => item.id);
    const res = validateAuditItem(rawItem, { existingIds, ignoreId: originalId });
    if (!res.ok) return res;

    const current = this.state.items[idx];
    if (
      current.id === res.item.id &&
      current.title === res.item.title &&
      current.category === res.item.category &&
      current.weight === res.item.weight &&
      current.status === res.item.status &&
      current.isCritical === res.item.isCritical &&
      current.note === res.item.note
    ) {
      return { ok: true, item: current, unchanged: true };
    }

    const nextItems = [...this.state.items];
    nextItems[idx] = res.item;
    this.state.items = nextItems;

    const persist = this._persistState();
    this._notify(["session", "filters"]);
    return { ok: true, item: res.item, persist };
  }

  setItemStatus(id, nextStatus) {
    if (!VALID_STATUSES.includes(nextStatus)) {
      return { ok: false, error: "Status tidak valid." };
    }
    const idx = this.state.items.findIndex((item) => item.id === id);
    if (idx === -1) {
      return { ok: false, error: "Item tidak ditemukan." };
    }
    if (this.state.items[idx].status === nextStatus) {
      return { ok: true, unchanged: true };
    }

    const nextItems = [...this.state.items];
    nextItems[idx] = { ...nextItems[idx], status: nextStatus };
    this.state.items = nextItems;

    const persist = this._persistState();
    this._notify(["session", "filters"]);
    return { ok: true, persist };
  }

  duplicateItem(id) {
    if (this.state.items.length >= LIMITS.MAX_ITEMS) {
      return { ok: false, error: `Jumlah item sudah mencapai batas maksimal (${LIMITS.MAX_ITEMS}).` };
    }

    const idx = this.state.items.findIndex((item) => item.id === id);
    if (idx === -1) {
      return { ok: false, error: "Item yang akan diduplikasi tidak ditemukan." };
    }

    const source = this.state.items[idx];
    const existingIds = this.state.items.map((item) => item.id);
    const copyTitle = sanitizeText(`${source.title} (Salinan)`, LIMITS.MAX_TITLE_LENGTH);
    const newId = generateUniqueId(`${source.id}-copy`, existingIds);

    const duplicated = {
      ...source,
      id: newId,
      title: copyTitle,
    };

    const nextItems = [...this.state.items];
    nextItems.splice(idx + 1, 0, duplicated);
    this.state.items = nextItems;

    const persist = this._persistState();
    this._notify(["session", "filters"]);
    return { ok: true, item: duplicated, persist };
  }

  moveItemCategory(id, nextCategory) {
    const cleaned = sanitizeText(nextCategory, LIMITS.MAX_CATEGORY_LENGTH);
    if (!cleaned) {
      return { ok: false, error: "Nama kategori tujuan tidak boleh kosong." };
    }

    const idx = this.state.items.findIndex((item) => item.id === id);
    if (idx === -1) {
      return { ok: false, error: "Item tidak ditemukan." };
    }

    if (this.state.items[idx].category === cleaned) {
      return { ok: true, unchanged: true, item: this.state.items[idx] };
    }

    const nextItems = [...this.state.items];
    nextItems[idx] = { ...nextItems[idx], category: cleaned };
    this.state.items = nextItems;

    const remainingCategories = new Set(nextItems.map((item) => item.category));
    if (this.state.filters.category !== "all" && !remainingCategories.has(this.state.filters.category)) {
      this.state.filters.category = "all";
    }

    const persist = this._persistState();
    this._notify(["session", "filters"]);
    return { ok: true, item: nextItems[idx], persist };
  }

  applyRecommendedPass(itemIds = []) {
    const idSet = new Set(Array.isArray(itemIds) ? itemIds : []);
    if (idSet.size === 0) return { ok: true, changedCount: 0 };

    let changedCount = 0;
    const nextItems = this.state.items.map((item) => {
      if (idSet.has(item.id) && item.status !== ITEM_STATUS.PASS) {
        changedCount += 1;
        return { ...item, status: ITEM_STATUS.PASS };
      }
      return item;
    });

    if (changedCount === 0) return { ok: true, changedCount: 0 };

    this.state.items = nextItems;
    const persist = this._persistState();
    this._notify(["session", "filters"]);
    return { ok: true, changedCount, persist };
  }

  deleteItem(id) {
    const nextItems = this.state.items.filter((item) => item.id !== id);
    if (nextItems.length === this.state.items.length) {
      return { ok: false, error: "Item tidak ditemukan." };
    }

    this.state.items = nextItems;

    // Jika kategori yang sedang difilter kini kosong, kembalikan ke "all"
    const remainingCategories = new Set(nextItems.map((item) => item.category));
    if (this.state.filters.category !== "all" && !remainingCategories.has(this.state.filters.category)) {
      this.state.filters.category = "all";
    }

    const persist = this._persistState();
    this._notify(["session", "filters"]);
    return { ok: true, persist };
  }

  duplicateItem(id) {
    if (this.state.items.length >= LIMITS.MAX_ITEMS) {
      return { ok: false, error: `Jumlah item sudah mencapai batas maksimal (${LIMITS.MAX_ITEMS}).` };
    }

    const idx = this.state.items.findIndex((item) => item.id === id);
    if (idx === -1) {
      return { ok: false, error: "Item yang akan diduplikasi tidak ditemukan." };
    }

    const source = this.state.items[idx];
    const existingIds = this.state.items.map((item) => item.id);
    const copyTitle = sanitizeText(`${source.title} (Salinan)`, LIMITS.MAX_TITLE_LENGTH);
    const newId = generateUniqueId(`${source.id}-copy`, existingIds);

    const duplicated = {
      ...source,
      id: newId,
      title: copyTitle,
    };

    const nextItems = [...this.state.items];
    nextItems.splice(idx + 1, 0, duplicated);
    this.state.items = nextItems;

    const persist = this._persistState();
    this._notify(["session", "filters"]);
    return { ok: true, item: duplicated, persist };
  }

  moveItemCategory(id, nextCategory) {
    const cleaned = sanitizeText(nextCategory, LIMITS.MAX_CATEGORY_LENGTH);
    if (!cleaned) {
      return { ok: false, error: "Nama kategori tujuan tidak boleh kosong." };
    }

    const idx = this.state.items.findIndex((item) => item.id === id);
    if (idx === -1) {
      return { ok: false, error: "Item tidak ditemukan." };
    }

    if (this.state.items[idx].category === cleaned) {
      return { ok: true, unchanged: true, item: this.state.items[idx] };
    }

    const nextItems = [...this.state.items];
    nextItems[idx] = { ...nextItems[idx], category: cleaned };
    this.state.items = nextItems;

    const remainingCategories = new Set(nextItems.map((item) => item.category));
    if (this.state.filters.category !== "all" && !remainingCategories.has(this.state.filters.category)) {
      this.state.filters.category = "all";
    }

    const persist = this._persistState();
    this._notify(["session", "filters"]);
    return { ok: true, item: nextItems[idx], persist };
  }

  applyRecommendedPass(itemIds = []) {
    const idSet = new Set(Array.isArray(itemIds) ? itemIds : []);
    if (idSet.size === 0) return { ok: true, changedCount: 0 };

    let changedCount = 0;
    const nextItems = this.state.items.map((item) => {
      if (idSet.has(item.id) && item.status !== ITEM_STATUS.PASS) {
        changedCount += 1;
        return { ...item, status: ITEM_STATUS.PASS };
      }
      return item;
    });

    if (changedCount === 0) return { ok: true, changedCount: 0 };

    this.state.items = nextItems;
    const persist = this._persistState();
    this._notify(["session", "filters"]);
    return { ok: true, changedCount, persist };
  }

  /* ---------- Manajemen Template ---------- */

  loadTemplate(templateId) {
    const tpl = this.findTemplateById(templateId);
    if (!tpl) {
      return { ok: false, error: "Template tidak ditemukan." };
    }

    this.state.templateId = tpl.id;
    this.state.sessionName = tpl.name;
    this.state.items = cloneItems(tpl.items);
    this.state.filters = { search: "", category: "all", status: "all" };

    const persist = this._persistState();
    this._notify(["session", "filters", "templates"]);
    return { ok: true, template: tpl, persist };
  }

  createTemplateFromActive(name, description = "") {
    const nameRes = validateTemplateName(name);
    if (!nameRes.ok) return nameRes;

    if (this.state.items.length === 0) {
      return { ok: false, error: "Checklist aktif kosong. Tambahkan minimal 1 item terlebih dahulu." };
    }

    if (this.customTemplates.length >= LIMITS.MAX_CUSTOM_TEMPLATES) {
      return { ok: false, error: `Batas maksimal template kustom (${LIMITS.MAX_CUSTOM_TEMPLATES}) tercapai.` };
    }

    const newTpl = {
      id: createEntityId("custom"),
      name: nameRes.name,
      description: sanitizeText(description, LIMITS.MAX_TEMPLATE_DESC_LENGTH),
      builtIn: false,
      items: cloneItems(this.state.items),
    };

    this.customTemplates = [...this.customTemplates, newTpl];
    this.state.templateId = newTpl.id;
    this.state.sessionName = newTpl.name;

    const persistTpl = this._persistTemplates();
    this._persistState();
    this._notify(["templates", "session"]);
    return { ok: true, template: newTpl, persist: persistTpl };
  }

  renameCustomTemplate(templateId, newName, newDescription) {
    const idx = this.customTemplates.findIndex((tpl) => tpl.id === templateId);
    if (idx === -1) {
      return { ok: false, error: "Hanya template kustom yang dapat diubah namanya." };
    }

    const nameRes = validateTemplateName(newName);
    if (!nameRes.ok) return nameRes;

    const updated = {
      ...this.customTemplates[idx],
      name: nameRes.name,
      description:
        newDescription !== undefined
          ? sanitizeText(newDescription, LIMITS.MAX_TEMPLATE_DESC_LENGTH)
          : this.customTemplates[idx].description,
    };

    const nextList = [...this.customTemplates];
    nextList[idx] = updated;
    this.customTemplates = nextList;

    if (this.state.templateId === templateId) {
      this.state.sessionName = nameRes.name;
      this._persistState();
    }

    const persist = this._persistTemplates();
    this._notify(["templates", "session"]);
    return { ok: true, template: updated, persist };
  }

  deleteCustomTemplate(templateId) {
    const target = this.customTemplates.find((tpl) => tpl.id === templateId);
    if (!target) {
      return { ok: false, error: "Template bawaan tidak dapat dihapus." };
    }

    this.customTemplates = this.customTemplates.filter((tpl) => tpl.id !== templateId);
    const slices = ["templates"];

    if (this.state.templateId === templateId) {
      this.state.templateId = "";
      this._persistState();
      slices.push("session");
    }

    const persist = this._persistTemplates();
    this._notify(slices);
    return { ok: true, deleted: target, persist };
  }

  resetBuiltInTemplates() {
    this.builtInTemplates = getBuiltInTemplates();
    const defaultTpl = this.builtInTemplates[0];
    this.state.templateId = defaultTpl.id;
    this.state.sessionName = defaultTpl.name;
    this.state.items = cloneItems(defaultTpl.items);
    this.state.filters = { search: "", category: "all", status: "all" };

    const persist = this._persistState();
    this._notify(["templates", "session", "filters"]);
    return { ok: true, template: defaultTpl, persist };
  }

  loadExternalSession(sessionData, options = {}) {
    const itemsRes = validateAuditItemsList(sessionData.items);
    if (!itemsRes.ok) return itemsRes;

    const sessionName = sanitizeText(sessionData.sessionName, LIMITS.MAX_SESSION_NAME_LENGTH) || "Sesi Impor";
    this.state.items = itemsRes.items;
    this.state.sessionName = sessionName;
    this.state.templateId = "";
    this.state.filters = { search: "", category: "all", status: "all" };

    const slices = ["session", "filters", "templates"];
    let createdTemplate = null;

    if (options.saveAsTemplate) {
      const tplName = sanitizeText(sessionName, LIMITS.MAX_TEMPLATE_NAME_LENGTH) || "Template Impor";
      if (this.customTemplates.length < LIMITS.MAX_CUSTOM_TEMPLATES) {
        createdTemplate = {
          id: createEntityId("custom"),
          name: tplName,
          description: "Diimpor dari file/teks JSON.",
          builtIn: false,
          items: cloneItems(itemsRes.items),
        };
        this.customTemplates = [...this.customTemplates, createdTemplate];
        this.state.templateId = createdTemplate.id;
        this._persistTemplates();
      }
    }

    const persist = this._persistState();
    this._notify(slices);
    return { ok: true, createdTemplate, persist };
  }

  /* ---------- Riwayat Evaluasi ---------- */

  saveHistorySnapshot(note = "") {
    const evaluation = this.getEvaluation();
    const activeTpl = this.findTemplateById(this.state.templateId);
    const sessionName = sanitizeText(this.state.sessionName, LIMITS.MAX_SESSION_NAME_LENGTH) || "Sesi Audit";
    const cleanedNote = sanitizeText(note, LIMITS.MAX_SNAPSHOT_NOTE_LENGTH);

    const failedSummary = evaluation.priorityRemediation
      .slice(0, 5)
      .map((item) => `${item.isCritical ? "[Kritis] " : ""}${item.title}`);

    const entry = {
      id: createEntityId("hist"),
      savedAt: new Date().toISOString(),
      sessionName,
      templateName: activeTpl ? activeTpl.name : "Kustom",
      score: evaluation.score,
      hasEvaluableItems: evaluation.hasEvaluableItems,
      passCount: evaluation.passCount,
      failCount: evaluation.failCount,
      naCount: evaluation.naCount,
      criticalFailCount: evaluation.criticalFailCount,
      totalCount: evaluation.totalCount,
      statusCode: evaluation.statusCode,
      statusLabel: evaluation.statusLabel,
      note: cleanedNote,
      failedSummary,
    };

    this.history = [entry, ...this.history].slice(0, LIMITS.MAX_HISTORY);
    const persist = this._persistHistory();
    this._notify(["history"]);
    return { ok: true, entry, persist };
  }

  deleteHistoryEntry(id) {
    const next = this.history.filter((entry) => entry.id !== id);
    if (next.length === this.history.length) return { ok: false };

    this.history = next;
    const persist = this._persistHistory();
    this._notify(["history"]);
    return { ok: true, persist };
  }

  clearHistory() {
    if (this.history.length === 0) return { ok: true, unchanged: true };
    this.history = [];
    const persist = this._persistHistory();
    this._notify(["history"]);
    return { ok: true, persist };
  }
}
