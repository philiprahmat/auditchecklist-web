/**
 * Adaptor penyimpanan lokal (localStorage) yang aman.
 * Menangani kondisi QuotaExceededError, private mode / storage diblokir, dan JSON korup.
 */

const memoryFallback = new Map();

/**
 * Periksa apakah localStorage tersedia dan dapat ditulis.
 * @returns {boolean}
 */
export function isLocalStorageAvailable() {
  try {
    const testKey = "__auditchecklist_probe__";
    window.localStorage.setItem(testKey, "1");
    window.localStorage.removeItem(testKey);
    return true;
  } catch {
    return false;
  }
}

/**
 * Baca data JSON dari localStorage secara aman.
 * @template T
 * @param {string} key
 * @param {T} fallbackValue
 * @returns {{ ok: boolean, data: T, corrupted: boolean, unavailable: boolean }}
 */
export function safeReadJson(key, fallbackValue) {
  if (typeof window === "undefined" || !isLocalStorageAvailable()) {
    if (memoryFallback.has(key)) {
      return { ok: true, data: memoryFallback.get(key), corrupted: false, unavailable: true };
    }
    return { ok: false, data: fallbackValue, corrupted: false, unavailable: true };
  }

  try {
    const raw = window.localStorage.getItem(key);
    if (raw === null) {
      return { ok: true, data: fallbackValue, corrupted: false, unavailable: false };
    }
    const parsed = JSON.parse(raw);
    return { ok: true, data: parsed, corrupted: false, unavailable: false };
  } catch {
    return { ok: false, data: fallbackValue, corrupted: true, unavailable: false };
  }
}

/**
 * Tulis data JSON ke localStorage dengan penanganan error kapasitas penuh / akses diblokir.
 * @param {string} key
 * @param {unknown} value
 * @returns {{ ok: boolean, errorCode: null | "quota" | "unavailable" | "error", message: string }}
 */
export function safeWriteJson(key, value) {
  memoryFallback.set(key, value);

  if (typeof window === "undefined" || !isLocalStorageAvailable()) {
    return {
      ok: false,
      errorCode: "unavailable",
      message: "Penyimpanan lokal tidak tersedia. Perubahan hanya disimpan sementara di memori tab ini.",
    };
  }

  try {
    window.localStorage.setItem(key, JSON.stringify(value));
    return { ok: true, errorCode: null, message: "" };
  } catch (err) {
    const isQuota =
      err &&
      (err.name === "QuotaExceededError" ||
        err.name === "NS_ERROR_DOM_QUOTA_REACHED" ||
        err.code === 22 ||
        err.code === 1014);

    if (isQuota) {
      return {
        ok: false,
        errorCode: "quota",
        message: "Kapasitas penyimpanan browser penuh. Hapus sebagian riwayat lama agar data baru dapat tersimpan.",
      };
    }

    return {
      ok: false,
      errorCode: "error",
      message: "Gagal menyimpan data ke penyimpanan lokal browser.",
    };
  }
}

/**
 * Hapus kunci dari localStorage secara aman.
 * @param {string} key
 */
export function safeRemove(key) {
  memoryFallback.delete(key);
  try {
    if (typeof window !== "undefined" && isLocalStorageAvailable()) {
      window.localStorage.removeItem(key);
    }
  } catch {
    // Abaikan jika storage tidak dapat diakses
  }
}
