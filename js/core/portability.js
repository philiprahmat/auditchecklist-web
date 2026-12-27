/**
 * Modul portabilitas data:
 * - Format ringkasan teks siap kirim
 * - Ekspor / impor JSON dengan validasi struktur ketat
 * - Encode / decode tautan URL hash (#data=...) menggunakan JSON + Base64 UTF-8 aman
 */

import {
  LIMITS,
  SCHEMA_VERSION,
  STATUS_LABELS,
} from "./constants.js";
import {
  evaluateAudit,
  formatScore,
  formatWeight,
} from "./scoring.js";
import {
  sanitizeText,
  validateAuditItemsList,
} from "./validation.js";

const HASH_PREFIX = "#data=";

/**
 * Encode string UTF-8 menjadi Base64URL aman untuk URL hash.
 * Bekerja baik di browser maupun Node.js.
 * @param {string} str
 * @returns {string}
 */
export function encodeUtf8ToBase64(str) {
  const bytes = new TextEncoder().encode(str);
  let binary = "";
  for (let i = 0; i < bytes.length; i += 1) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary)
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "");
}

/**
 * Decode Base64 / Base64URL menjadi string UTF-8 aman.
 * @param {string} base64
 * @returns {string}
 */
export function decodeBase64ToUtf8(base64) {
  const normalized = String(base64 || "")
    .trim()
    .replace(/-/g, "+")
    .replace(/_/g, "/");

  if (!normalized || !/^[A-Za-z0-9+/=]+$/.test(normalized)) {
    throw new Error("Format Base64 tidak valid.");
  }

  const padded = normalized.padEnd(Math.ceil(normalized.length / 4) * 4, "=");
  const binary = atob(padded);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
}

/**
 * Buat objek ekspor JSON standar untuk sesi aktif.
 * @param {object} session
 * @param {string} session.sessionName
 * @param {string} session.templateId
 * @param {Array<object>} session.items
 * @returns {object}
 */
export function buildExportPayload(session) {
  const evaluation = evaluateAudit(session.items);
  return {
    app: "AuditChecklist",
    version: SCHEMA_VERSION,
    exportedAt: new Date().toISOString(),
    sessionName: sanitizeText(session.sessionName, LIMITS.MAX_SESSION_NAME_LENGTH) || "Sesi Audit",
    templateId: sanitizeText(session.templateId, 80) || "",
    summary: {
      score: evaluation.score,
      hasEvaluableItems: evaluation.hasEvaluableItems,
      statusCode: evaluation.statusCode,
      statusLabel: evaluation.statusLabel,
      passCount: evaluation.passCount,
      failCount: evaluation.failCount,
      naCount: evaluation.naCount,
      criticalFailCount: evaluation.criticalFailCount,
    },
    items: session.items.map((item) => ({
      id: item.id,
      title: item.title,
      category: item.category,
      weight: item.weight,
      status: item.status,
      isCritical: Boolean(item.isCritical),
      note: item.note || "",
    })),
  };
}

/**
 * Serialize payload ekspor menjadi teks JSON rapi.
 * @param {object} session
 * @returns {string}
 */
export function serializeSessionToJson(session) {
  return JSON.stringify(buildExportPayload(session), null, 2);
}

/**
 * Parse dan validasi ketat string JSON hasil impor.
 * @param {string} rawJson
 * @returns {{ ok: true, data: { sessionName: string, items: Array<object> } } | { ok: false, error: string }}
 */
export function parseAndValidateImportJson(rawJson) {
  if (typeof rawJson !== "string" || !rawJson.trim()) {
    return { ok: false, error: "Teks JSON kosong. Tempel data JSON terlebih dahulu." };
  }

  if (rawJson.length > LIMITS.MAX_IMPORT_JSON_LENGTH) {
    return {
      ok: false,
      error: `Ukuran JSON terlalu besar (maksimal ${Math.round(LIMITS.MAX_IMPORT_JSON_LENGTH / 1024)} KB).`,
    };
  }

  let parsed;
  try {
    parsed = JSON.parse(rawJson);
  } catch {
    return { ok: false, error: "Format JSON tidak valid. Periksa tanda kurung, koma, atau kutip." };
  }

  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    return { ok: false, error: "Struktur akar JSON harus berupa objek ({ ... })." };
  }

  if (parsed.version !== undefined && parsed.version !== SCHEMA_VERSION) {
    return {
      ok: false,
      error: `Versi skema JSON (${String(parsed.version)}) tidak didukung. Versi saat ini: ${SCHEMA_VERSION}.`,
    };
  }

  const itemsResult = validateAuditItemsList(parsed.items);
  if (!itemsResult.ok) {
    return itemsResult;
  }

  const sessionName = sanitizeText(
    parsed.sessionName || parsed.name || "Sesi Impor",
    LIMITS.MAX_SESSION_NAME_LENGTH
  ) || "Sesi Impor";

  return {
    ok: true,
    data: {
      sessionName,
      items: itemsResult.items,
    },
  };
}

/**
 * Encode sesi aktif ke format URL hash #data=... yang ringkas.
 * @param {object} session
 * @returns {string} string hash diawali "#data="
 */
export function encodeSessionToHash(session) {
  const compact = {
    v: SCHEMA_VERSION,
    n: sanitizeText(session.sessionName, LIMITS.MAX_SESSION_NAME_LENGTH) || "Sesi Audit",
    i: session.items.map((item) => [
      item.id,
      item.title,
      item.category,
      item.weight,
      item.status,
      item.isCritical ? 1 : 0,
      item.note || "",
    ]),
  };

  const json = JSON.stringify(compact);
  return `${HASH_PREFIX}${encodeUtf8ToBase64(json)}`;
}

/**
 * Decode dan validasi data sesi dari URL hash (#data=...).
 * Mengembalikan null bila tidak ada hash data, atau { ok: false, error } bila rusak.
 * @param {string} hashString
 * @returns {null | { ok: true, data: { sessionName: string, items: Array<object> } } | { ok: false, error: string }}
 */
export function decodeSessionFromHash(hashString) {
  if (typeof hashString !== "string" || !hashString.startsWith(HASH_PREFIX)) {
    return null;
  }

  if (hashString.length > LIMITS.MAX_HASH_LENGTH) {
    return { ok: false, error: "Ukuran data pada tautan berbagi melebihi batas aman browser." };
  }

  const encoded = hashString.slice(HASH_PREFIX.length);
  if (!encoded) {
    return { ok: false, error: "Tautan berbagi kosong atau terpotong." };
  }

  let parsed;
  try {
    const jsonStr = decodeBase64ToUtf8(encoded);
    parsed = JSON.parse(jsonStr);
  } catch {
    return { ok: false, error: "Tautan berbagi rusak atau tidak dapat dibaca (Base64/JSON tidak valid)." };
  }

  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    return { ok: false, error: "Struktur data pada tautan berbagi tidak valid." };
  }

  if (parsed.v !== SCHEMA_VERSION || !Array.isArray(parsed.i)) {
    return { ok: false, error: "Versi atau isi data tautan berbagi tidak sesuai." };
  }

  const expandedItems = parsed.i.map((row) => {
    if (!Array.isArray(row) || row.length < 5) return null;
    return {
      id: row[0],
      title: row[1],
      category: row[2],
      weight: row[3],
      status: row[4],
      isCritical: Boolean(row[5]),
      note: typeof row[6] === "string" ? row[6] : "",
    };
  });

  const itemsResult = validateAuditItemsList(expandedItems);
  if (!itemsResult.ok) {
    return { ok: false, error: `Data tautan tidak valid: ${itemsResult.error}` };
  }

  return {
    ok: true,
    data: {
      sessionName: sanitizeText(parsed.n, LIMITS.MAX_SESSION_NAME_LENGTH) || "Sesi dari Tautan",
      items: itemsResult.items,
    },
  };
}

/**
 * Buat ringkasan teks rapi siap dikirim ke WhatsApp / Slack / Email.
 * @param {object} session
 * @param {object} evaluation - hasil dari evaluateAudit()
 * @returns {string}
 */
export function formatSummaryText(session, evaluation) {
  const title = sanitizeText(session.sessionName, LIMITS.MAX_SESSION_NAME_LENGTH) || "Sesi Audit";
  const dateStr = new Intl.DateTimeFormat("id-ID", {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(new Date());

  const lines = [
    `LAPORAN AUDITCHECKLIST — ${title}`,
    `Waktu: ${dateStr}`,
    `Status Kesiapan: ${evaluation.statusLabel}`,
    `Skor Berbobot: ${formatScore(evaluation.score, evaluation.hasEvaluableItems)} (${formatWeight(evaluation.passedWeight)}/${formatWeight(evaluation.totalWeight)} bobot)`,
    `Ringkasan: ${evaluation.passCount} Lolos | ${evaluation.failCount} Belum | ${evaluation.naCount} N/A | ${evaluation.criticalFailCount} Kritis Gagal`,
  ];

  if (evaluation.priorityRemediation.length > 0) {
    lines.push("");
    lines.push("Prioritas Perbaikan:");
    const topItems = evaluation.priorityRemediation.slice(0, 8);
    topItems.forEach((item, idx) => {
      const tag = item.isCritical ? "[KRITIS] " : "";
      lines.push(`${idx + 1}. ${tag}${item.title} (${item.category}, bobot ${formatWeight(item.weight)})`);
    });
    if (evaluation.priorityRemediation.length > topItems.length) {
      lines.push(`...dan ${evaluation.priorityRemediation.length - topItems.length} item lainnya.`);
    }
  } else if (evaluation.hasEvaluableItems) {
    lines.push("");
    lines.push("Seluruh item aktif telah terpenuhi.");
  }

  // Ringkasan singkat item per status bila sedikit atau berguna sebagai bukti
  if (session.items.length > 0 && session.items.length <= 15) {
    lines.push("");
    lines.push("Rincian:");
    for (const item of session.items) {
      const crit = item.isCritical ? " [Kritis]" : "";
      lines.push(`- [${STATUS_LABELS[item.status] || item.status}] ${item.title}${crit}`);
    }
  }

  return lines.join("\n");
}
