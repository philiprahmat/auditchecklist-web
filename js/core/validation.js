/**
 * Modul validasi input, normalisasi teks, dan pembuatan ID unik yang aman.
 */

import {
  ITEM_STATUS,
  LIMITS,
  VALID_STATUSES,
} from "./constants.js";

/**
 * Normalisasi string aman (hapus spasi berlebih di awal/akhir dan potong panjang).
 * @param {unknown} value
 * @param {number} maxLength
 * @returns {string}
 */
export function sanitizeText(value, maxLength = 200) {
  if (typeof value !== "string") return "";
  return value.trim().slice(0, maxLength);
}

/**
 * Normalisasi ID item menjadi format aman (huruf kecil, angka, strip, underscore).
 * @param {string} raw
 * @returns {string}
 */
export function normalizeItemId(raw) {
  return String(raw || "")
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, "-")
    .replace(/-+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, LIMITS.MAX_ID_LENGTH);
}

/**
 * Buat ID unik berdasarkan judul/prefix dan daftar ID yang sudah ada.
 * @param {string} seed
 * @param {Iterable<string>} existingIds
 * @returns {string}
 */
export function generateUniqueId(seed, existingIds = []) {
  const taken = new Set(Array.from(existingIds, (id) => String(id).toLowerCase()));
  const baseSlug = normalizeItemId(seed).slice(0, 24) || "item";

  let candidate = baseSlug;
  let counter = 1;
  while (taken.has(candidate.toLowerCase())) {
    counter += 1;
    candidate = `${baseSlug}-${counter}`.slice(0, LIMITS.MAX_ID_LENGTH);
  }
  return candidate;
}

/**
 * Validasi satu butir audit dari form atau sumber eksternal.
 * @param {unknown} raw
 * @param {object} [options]
 * @param {Iterable<string>} [options.existingIds]
 * @param {string} [options.ignoreId] - ID lama yang sedang diedit
 * @returns {{ ok: true, item: object } | { ok: false, error: string }}
 */
export function validateAuditItem(raw, options = {}) {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    return { ok: false, field: "form", error: "Data item audit harus berupa objek." };
  }

  const title = sanitizeText(raw.title, LIMITS.MAX_TITLE_LENGTH);
  if (!title) {
    return { ok: false, field: "title", error: "Judul pemeriksaan wajib diisi dan tidak boleh kosong." };
  }

  const rawCategory = typeof raw.category === "string" ? raw.category.trim() : "";
  if (options.requireCategory && !rawCategory) {
    return { ok: false, field: "category", error: "Kategori / bagian wajib diisi." };
  }
  const category = sanitizeText(rawCategory, LIMITS.MAX_CATEGORY_LENGTH) || "Umum";

  const weightNum = typeof raw.weight === "string" && raw.weight.trim() === ""
    ? NaN
    : Number(raw.weight);

  if (!Number.isFinite(weightNum) || Number.isNaN(weightNum) || weightNum <= 0) {
    return { ok: false, field: "weight", error: "Bobot harus berupa angka positif lebih besar dari 0." };
  }

  if (weightNum > LIMITS.MAX_WEIGHT) {
    return { ok: false, field: "weight", error: `Bobot maksimal adalah ${LIMITS.MAX_WEIGHT}.` };
  }

  const roundedWeight = Math.round(weightNum * 100) / 100;

  const status = raw.status === undefined ? ITEM_STATUS.FAIL : String(raw.status).trim().toLowerCase();
  if (!VALID_STATUSES.includes(status)) {
    return { ok: false, field: "status", error: `Status tidak valid ("${status}"). Gunakan pass, fail, atau na.` };
  }

  const rawId = sanitizeText(raw.id, LIMITS.MAX_ID_LENGTH);
  let id = "";
  const existingSet = new Set(
    Array.from(options.existingIds || [], (existing) => String(existing).toLowerCase())
  );
  if (options.ignoreId) {
    existingSet.delete(String(options.ignoreId).toLowerCase());
  }

  if (rawId) {
    id = normalizeItemId(rawId);
    if (!id) {
      return {
        ok: false,
        field: "id",
        error: "ID item hanya boleh berisi huruf, angka, tanda strip (-), atau underscore (_).",
      };
    }
    if (existingSet.has(id.toLowerCase())) {
      return {
        ok: false,
        field: "id",
        error: `ID "${id}" sudah digunakan oleh item lain. Gunakan ID yang unik.`,
      };
    }
  } else {
    id = generateUniqueId(title, existingSet);
  }

  const note = sanitizeText(raw.note, LIMITS.MAX_NOTE_LENGTH);
  const isCritical = Boolean(raw.isCritical);

  return {
    ok: true,
    item: {
      id,
      title,
      category,
      weight: roundedWeight,
      status,
      isCritical,
      note,
    },
  };
}

/**
 * Validasi daftar item audit secara ketat (misal saat impor JSON atau hash).
 * Mencegah duplikasi ID dan struktur data rusak.
 * @param {unknown} rawItems
 * @returns {{ ok: true, items: Array<object> } | { ok: false, error: string }}
 */
export function validateAuditItemsList(rawItems) {
  if (!Array.isArray(rawItems)) {
    return { ok: false, error: "Properti 'items' harus berupa array." };
  }

  if (rawItems.length === 0) {
    return { ok: false, error: "Daftar item tidak boleh kosong." };
  }

  if (rawItems.length > LIMITS.MAX_ITEMS) {
    return { ok: false, error: `Jumlah item melebihi batas maksimal (${LIMITS.MAX_ITEMS}).` };
  }

  const validated = [];
  const seenIds = new Set();

  for (let i = 0; i < rawItems.length; i += 1) {
    const entry = rawItems[i];
    if (!entry || typeof entry !== "object" || Array.isArray(entry)) {
      return { ok: false, error: `Item ke-${i + 1} bukan objek yang valid.` };
    }

    const res = validateAuditItem(entry, { existingIds: seenIds });
    if (!res.ok) {
      return { ok: false, error: `Item ke-${i + 1}: ${res.error}` };
    }

    seenIds.add(res.item.id.toLowerCase());
    validated.push(res.item);
  }

  return { ok: true, items: validated };
}

/**
 * Validasi nama template kustom.
 * @param {unknown} name
 * @returns {{ ok: true, name: string } | { ok: false, error: string }}
 */
export function validateTemplateName(name) {
  const cleaned = sanitizeText(name, LIMITS.MAX_TEMPLATE_NAME_LENGTH);
  if (!cleaned) {
    return { ok: false, error: "Nama template tidak boleh kosong." };
  }
  return { ok: true, name: cleaned };
}
