/**
 * Konstanta global aplikasi AuditChecklist.
 * Menjadi single source of truth untuk enum, ambang batas skor, dan kunci penyimpanan.
 */

export const SCHEMA_VERSION = 1;

export const STORAGE_KEYS = Object.freeze({
  STATE: "auditchecklist_state_v1",
  TEMPLATES: "auditchecklist_custom_templates_v1",
  HISTORY: "auditchecklist_history_v1",
});

export const ITEM_STATUS = Object.freeze({
  PASS: "pass",
  FAIL: "fail",
  NA: "na",
});

export const VALID_STATUSES = Object.freeze([
  ITEM_STATUS.PASS,
  ITEM_STATUS.FAIL,
  ITEM_STATUS.NA,
]);

export const STATUS_LABELS = Object.freeze({
  [ITEM_STATUS.PASS]: "Lolos",
  [ITEM_STATUS.FAIL]: "Belum",
  [ITEM_STATUS.NA]: "N/A",
});

export const READINESS_STATUS = Object.freeze({
  READY: "ready",
  CONDITIONAL: "conditional",
  BLOCKED: "blocked",
  NOT_READY: "not_ready",
  NO_ACTIVE: "no_active",
});

export const READINESS_LABELS = Object.freeze({
  [READINESS_STATUS.READY]: "Siap",
  [READINESS_STATUS.CONDITIONAL]: "Siap Bersyarat",
  [READINESS_STATUS.BLOCKED]: "Tertahan Item Kritis",
  [READINESS_STATUS.NOT_READY]: "Belum Siap",
  [READINESS_STATUS.NO_ACTIVE]: "Belum Dinilai",
});

export const SCORE_THRESHOLDS = Object.freeze({
  READY: 85,
  CONDITIONAL: 65,
});

export const LIMITS = Object.freeze({
  MAX_ITEMS: 300,
  MAX_HISTORY: 50,
  MAX_CUSTOM_TEMPLATES: 40,
  MAX_TITLE_LENGTH: 160,
  MAX_CATEGORY_LENGTH: 60,
  MAX_ID_LENGTH: 48,
  MAX_NOTE_LENGTH: 320,
  MAX_SNAPSHOT_NOTE_LENGTH: 200,
  MAX_SESSION_NAME_LENGTH: 100,
  MAX_TEMPLATE_NAME_LENGTH: 80,
  MAX_TEMPLATE_DESC_LENGTH: 160,
  MAX_WEIGHT: 100,
  MIN_WEIGHT: 0.01,
  MAX_HASH_WARNING_LENGTH: 4000,
  MAX_HASH_LENGTH: 32768,
  MAX_IMPORT_JSON_LENGTH: 524288,
});
