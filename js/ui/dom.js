/**
 * Helper DOM aman berbasis textContent, pengecekan null, toast, dan clipboard.
 */

/**
 * Ambil elemen berdasarkan ID dengan fallback null aman.
 * @param {string} id
 * @returns {HTMLElement | null}
 */
export function byId(id) {
  return typeof document !== "undefined" ? document.getElementById(id) : null;
}

/**
 * Buat elemen DOM secara aman tanpa innerHTML.
 * @param {string} tag
 * @param {object} [props]
 * @param {Array<Node | string | null | undefined | false>} [children]
 * @returns {HTMLElement}
 */
export function createEl(tag, props = {}, children = []) {
  const el = document.createElement(tag);

  if (props && typeof props === "object") {
    for (const [key, value] of Object.entries(props)) {
      if (value === undefined || value === null || value === false) continue;

      if (key === "className") {
        el.className = String(value);
      } else if (key === "text") {
        el.textContent = String(value);
      } else if (key === "dataset" && typeof value === "object") {
        for (const [dataKey, dataVal] of Object.entries(value)) {
          if (dataVal !== undefined && dataVal !== null) {
            el.dataset[dataKey] = String(dataVal);
          }
        }
      } else if (key === "attrs" && typeof value === "object") {
        for (const [attrKey, attrVal] of Object.entries(value)) {
          if (attrVal !== undefined && attrVal !== null && attrVal !== false) {
            el.setAttribute(attrKey, attrVal === true ? "" : String(attrVal));
          }
        }
      } else if (key in el && key !== "list" && key !== "form") {
        try {
          el[key] = value;
        } catch {
          el.setAttribute(key, String(value));
        }
      } else {
        el.setAttribute(key, value === true ? "" : String(value));
      }
    }
  }

  for (const child of children) {
    if (child === null || child === undefined || child === false) continue;
    if (typeof child === "string" || typeof child === "number") {
      el.appendChild(document.createTextNode(String(child)));
    } else if (child instanceof Node) {
      el.appendChild(child);
    }
  }

  return el;
}

/**
 * Buat ikon SVG sederhana secara aman dengan createElementNS.
 * @param {Array<string>} pathDataList
 * @param {number} [size]
 * @returns {SVGElement}
 */
export function createSvgIcon(pathDataList, size = 16) {
  const ns = "http://www.w3.org/2000/svg";
  const svg = document.createElementNS(ns, "svg");
  svg.setAttribute("viewBox", "0 0 24 24");
  svg.setAttribute("width", String(size));
  svg.setAttribute("height", String(size));
  svg.setAttribute("fill", "none");
  svg.setAttribute("stroke", "currentColor");
  svg.setAttribute("stroke-width", "2");
  svg.setAttribute("stroke-linecap", "round");
  svg.setAttribute("stroke-linejoin", "round");
  svg.setAttribute("aria-hidden", "true");

  for (const d of pathDataList) {
    const path = document.createElementNS(ns, "path");
    path.setAttribute("d", d);
    svg.appendChild(path);
  }
  return svg;
}

/**
 * Tampilkan notifikasi toast yang tidak mengganggu.
 * @param {string} message
 * @param {"info" | "success" | "warning" | "error"} [variant]
 * @param {number} [durationMs]
 */
export function showToast(message, variant = "info", durationMs = 3400) {
  const region = byId("toast-region");
  if (!region) return;

  const toast = createEl("div", {
    className: `toast is-${variant}`,
    attrs: { role: variant === "error" ? "alert" : "status" },
  }, [
    createEl("span", { text: message }),
  ]);

  region.appendChild(toast);

  // Batasi maksimal 3 toast agar layar tetap bersih
  while (region.children.length > 3) {
    region.removeChild(region.firstElementChild);
  }

  window.setTimeout(() => {
    toast.classList.add("is-leaving");
    window.setTimeout(() => {
      if (toast.parentNode === region) {
        region.removeChild(toast);
      }
    }, 220);
  }, durationMs);
}

/**
 * Salin teks ke clipboard dengan fallback execCommand yang aman.
 * @param {string} text
 * @returns {Promise<boolean>}
 */
export async function copyToClipboard(text) {
  if (typeof navigator !== "undefined" && navigator.clipboard && window.isSecureContext) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      // Lanjut ke fallback textarea
    }
  }

  try {
    const textarea = document.createElement("textarea");
    textarea.value = text;
    textarea.setAttribute("readonly", "");
    textarea.style.position = "fixed";
    textarea.style.top = "-9999px";
    textarea.style.left = "-9999px";
    document.body.appendChild(textarea);
    textarea.focus();
    textarea.select();
    const ok = document.execCommand("copy");
    document.body.removeChild(textarea);
    return ok;
  } catch {
    return false;
  }
}

/**
 * Buka dialog modal native dengan fallback atribut open.
 * @param {HTMLDialogElement | null} dialog
 */
export function openModal(dialog) {
  if (!dialog) return;
  if (typeof dialog.showModal === "function") {
    if (!dialog.open) dialog.showModal();
  } else {
    dialog.setAttribute("open", "");
  }
}

/**
 * Tutup dialog modal native dengan aman.
 * @param {HTMLDialogElement | null} dialog
 */
export function closeModal(dialog) {
  if (!dialog) return;
  if (typeof dialog.close === "function") {
    if (dialog.open) dialog.close();
  } else {
    dialog.removeAttribute("open");
  }
}

/**
 * Format timestamp ISO menjadi tanggal & waktu lokal Indonesia.
 * @param {string} isoString
 * @returns {string}
 */
export function formatDateTime(isoString) {
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) return isoString || "";
  return new Intl.DateTimeFormat("id-ID", {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(date);
}
