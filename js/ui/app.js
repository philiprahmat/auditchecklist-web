/**
 * Pengendali interaksi UI (controller) yang menghubungkan event pengguna,
 * AuditStore, AuditRenderer, clipboard, dialog modal, dan pemuatan URL hash.
 */

import { LIMITS } from "../core/constants.js";
import {
  decodeSessionFromHash,
  encodeSessionToHash,
  formatSummaryText,
  parseAndValidateImportJson,
  serializeSessionToJson,
} from "../core/portability.js";
import { formatScore } from "../core/scoring.js";
import { AuditStore } from "../state/store.js";
import {
  byId,
  closeModal,
  copyToClipboard,
  createEl,
  openModal,
  showToast,
} from "./dom.js";
import { AuditRenderer } from "./render.js";

export class AuditApp {
  constructor() {
    this.store = new AuditStore();
    this.renderer = new AuditRenderer();
    this.templateModalMode = "create"; // "create" | "rename"
    this.confirmCallback = null;
    this.unsubscribe = null;
  }

  init() {
    this._checkInitialHash();
    this._bindEvents();

    this.unsubscribe = this.store.subscribe((snapshot) => {
      this.renderer.render(snapshot);
    });

    // Render perdana
    this.renderer.render(this.store.getSnapshot());
  }

  _showHashBanner(message) {
    const banner = byId("hash-banner");
    const textEl = byId("hash-banner-text");
    if (!banner || !textEl) return;
    textEl.textContent = message;
    banner.hidden = false;
  }

  _checkInitialHash() {
    if (typeof window === "undefined" || !window.location.hash) return;

    const decoded = decodeSessionFromHash(window.location.hash);
    if (decoded === null) return;

    if (!decoded.ok) {
      this._showHashBanner(`Tautan berbagi tidak dapat dimuat: ${decoded.error} Menampilkan sesi lokal Anda.`);
      showToast("Tautan berbagi rusak atau tidak valid.", "warning", 4600);
      return;
    }

    const res = this.store.loadExternalSession(decoded.data);
    if (res.ok) {
      this._showHashBanner(`Berhasil memuat sesi "${decoded.data.sessionName}" (${decoded.data.items.length} item) dari tautan berbagi.`);
      showToast("Sesi dari tautan berhasil dimuat.", "success");
    }
  }

  _bindEvents() {
    // Banner close
    byId("btn-dismiss-hash-banner")?.addEventListener("click", () => {
      const banner = byId("hash-banner");
      if (banner) banner.hidden = true;
    });

    // Header actions
    byId("btn-copy-summary")?.addEventListener("click", () => this._handleCopySummary());
    byId("btn-copy-link")?.addEventListener("click", () => this._handleCopyLink());
    byId("btn-copy-json")?.addEventListener("click", () => this._handleCopyJson());
    byId("btn-open-import")?.addEventListener("click", () => this._openImportModal());
    byId("btn-print-report")?.addEventListener("click", () => this._handlePrintReport());
    byId("btn-save-snapshot")?.addEventListener("click", () => this._openSnapshotModal());

    // Template bar
    byId("template-select")?.addEventListener("change", (ev) => {
      const target = ev.currentTarget;
      if (!target || !target.value) return;
      const res = this.store.loadTemplate(target.value);
      if (res.ok) {
        showToast(`Template "${res.template.name}" dimuat.`, "success");
      } else {
        showToast(res.error || "Gagal memuat template.", "error");
      }
    });

    byId("session-name-input")?.addEventListener("input", (ev) => {
      const target = ev.currentTarget;
      if (target) this.store.setSessionName(target.value);
    });

    byId("btn-save-as-template")?.addEventListener("click", () => this._openTemplateModal("create"));
    byId("btn-rename-template")?.addEventListener("click", () => {
      const activeTpl = this.store.findTemplateById(this.store.state.templateId);
      if (!activeTpl || activeTpl.builtIn) {
        const msg = activeTpl && activeTpl.builtIn
          ? `Template bawaan "${activeTpl.name}" terkunci. Gunakan kolom Nama Sesi Audit untuk mengganti nama sesi, atau klik "Jadikan Template" untuk membuat salinan kustom.`
          : "Sesi aktif belum disimpan sebagai template. Ubah nama di kolom Nama Sesi Audit atau klik \"Jadikan Template\".";
        showToast(msg, "info", 4500);
        byId("session-name-input")?.focus();
        return;
      }
      this._openTemplateModal("rename");
    });
    byId("btn-delete-template")?.addEventListener("click", () => this._handleDeleteTemplate());
    byId("btn-reset-defaults")?.addEventListener("click", () => this._handleResetDefaults());

    // What-If simulator controls
    byId("whatif-target-input")?.addEventListener("input", (ev) => {
      const val = ev.currentTarget?.value;
      if (val !== undefined && val !== "") {
        this.store.setWhatIfTarget(val);
      }
    });
    document.querySelectorAll("[data-whatif-preset]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const preset = btn.getAttribute("data-whatif-preset");
        if (preset) this.store.setWhatIfTarget(preset);
      });
    });
    byId("whatif-result")?.addEventListener("click", (ev) => {
      const target = ev.target instanceof Element ? ev.target.closest("[data-action]") : null;
      if (!target) return;
      const action = target.dataset.action;
      if (action === "whatif-pass") {
        const itemId = target.dataset.itemId || "";
        if (itemId) {
          this.store.setItemStatus(itemId, "pass");
          showToast("Item ditandai Lolos sesuai simulasi.", "success");
        }
      } else if (action === "whatif-apply-all") {
        const sim = this.store.getWhatIfSimulation();
        const ids = sim.recommendedItems.map((i) => i.id);
        const res = this.store.applyRecommendedPass(ids);
        if (res.ok && res.changedCount > 0) {
          showToast(`${res.changedCount} item simulasi diterapkan menjadi Lolos.`, "success");
        }
      }
    });

    // Checklist add button
    byId("btn-open-add-item")?.addEventListener("click", () => this._openItemModal(null));

    // Filters & search
    byId("search-input")?.addEventListener("input", (ev) => {
      const target = ev.currentTarget;
      if (target) this.store.setFilter({ search: target.value });
    });

    byId("category-filter")?.addEventListener("change", (ev) => {
      const target = ev.currentTarget;
      if (target) this.store.setFilter({ category: target.value });
    });

    byId("status-filter-group")?.addEventListener("click", (ev) => {
      const btn = ev.target instanceof Element ? ev.target.closest("[data-filter-status]") : null;
      if (!btn) return;
      this.store.setFilter({ status: btn.dataset.filterStatus || "all" });
    });

    byId("btn-reset-filters")?.addEventListener("click", () => {
      this.store.resetFilters();
    });

    // Delegated actions on checklist container
    byId("checklist-container")?.addEventListener("click", (ev) => {
      const target = ev.target instanceof Element ? ev.target.closest("[data-action]") : null;
      if (!target) return;

      const action = target.dataset.action;
      const itemId = target.dataset.itemId || "";
      if (!itemId) return;

      if (action === "set-status") {
        const nextStatus = target.dataset.setStatus || "";
        const res = this.store.setItemStatus(itemId, nextStatus);
        if (!res.ok) showToast(res.error || "Gagal mengubah status.", "error");
      } else if (action === "duplicate-item") {
        const res = this.store.duplicateItem(itemId);
        if (res.ok) showToast(`Item "${res.item.title}" dibuat.`, "success");
        else showToast(res.error || "Gagal menduplikasi item.", "error");
      } else if (action === "move-category") {
        const item = this.store.state.items.find((i) => i.id === itemId);
        if (item) this._openMoveCategoryModal(item);
      } else if (action === "edit-item") {
        const item = this.store.state.items.find((i) => i.id === itemId);
        if (item) this._openItemModal(item);
      } else if (action === "delete-item") {
        const item = this.store.state.items.find((i) => i.id === itemId);
        if (!item) return;
        this._openConfirm(
          "Hapus Item Audit",
          `Hapus butir "${item.title}" dari checklist aktif?`,
          () => {
            const res = this.store.deleteItem(itemId);
            if (res.ok) showToast("Item dihapus.", "info");
          }
        );
      }
    });

    // Delegated actions on history list
    byId("history-list")?.addEventListener("click", (ev) => {
      const target = ev.target instanceof Element ? ev.target.closest("[data-action='delete-history']") : null;
      if (!target) return;
      const historyId = target.dataset.historyId || "";
      if (!historyId) return;

      this._openConfirm(
        "Hapus Riwayat",
        "Hapus snapshot evaluasi ini dari riwayat lokal?",
        () => {
          const res = this.store.deleteHistoryEntry(historyId);
          if (res.ok) showToast("Snapshot riwayat dihapus.", "info");
        }
      );
    });

    byId("btn-clear-history")?.addEventListener("click", () => {
      this._openConfirm(
        "Bersihkan Semua Riwayat",
        "Seluruh snapshot riwayat evaluasi lokal akan dihapus permanen. Lanjutkan?",
        () => {
          const res = this.store.clearHistory();
          if (res.ok) showToast("Seluruh riwayat berhasil dibersihkan.", "info");
        }
      );
    });

    // Modal close buttons
    document.querySelectorAll("[data-close-modal]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const modalId = btn.getAttribute("data-close-modal");
        if (modalId) closeModal(byId(modalId));
      });
    });

    // Close modal when clicking backdrop
    document.querySelectorAll("dialog.modal").forEach((dialog) => {
      dialog.addEventListener("click", (ev) => {
        if (ev.target === dialog) closeModal(dialog);
      });
    });

    // Form submissions
    byId("item-form")?.addEventListener("submit", (ev) => this._handleItemFormSubmit(ev));
    byId("template-form")?.addEventListener("submit", (ev) => this._handleTemplateFormSubmit(ev));
    byId("import-form")?.addEventListener("submit", (ev) => this._handleImportFormSubmit(ev));
    byId("move-category-form")?.addEventListener("submit", (ev) => this._handleMoveCategorySubmit(ev));
    byId("snapshot-form")?.addEventListener("submit", (ev) => this._handleSnapshotSubmit(ev));

    // Inline error clearing on input
    [
      ["item-title-input", "item-title-error"],
      ["item-category-input", "item-category-error"],
      ["item-id-input", "item-id-error"],
      ["item-weight-input", "item-weight-error"],
      ["template-name-input", "template-name-error"],
      ["import-textarea", "import-json-error"],
      ["move-category-input", "move-category-error"],
    ].forEach(([inputId, errId]) => {
      byId(inputId)?.addEventListener("input", () => this._setFieldError(inputId, errId, ""));
    });

    byId("move-category-chips")?.addEventListener("click", (ev) => {
      const btn = ev.target instanceof Element ? ev.target.closest("[data-pick-category]") : null;
      if (!btn) return;
      const input = byId("move-category-input");
      if (input) {
        input.value = btn.getAttribute("data-pick-category") || "";
        this._setFieldError("move-category-input", "move-category-error", "");
      }
    });

    byId("import-file-input")?.addEventListener("change", (ev) => this._handleImportFileSelected(ev));

    byId("confirm-modal-ok")?.addEventListener("click", () => {
      const fn = this.confirmCallback;
      this.confirmCallback = null;
      closeModal(byId("confirm-modal"));
      if (typeof fn === "function") fn();
    });

    // Hash change listener (when user pastes another share link in same tab)
    window.addEventListener("hashchange", () => this._checkInitialHash());
  }

  /* ---------- Handlers Portabilitas & Riwayat ---------- */

  async _handleCopySummary() {
    const snap = this.store.getSnapshot();
    const summary = formatSummaryText(snap, snap.evaluation);
    const ok = await copyToClipboard(summary);
    showToast(
      ok ? "Ringkasan audit berhasil disalin." : "Gagal menyalin ringkasan ke clipboard.",
      ok ? "success" : "error"
    );
  }

  async _handleCopyLink() {
    const snap = this.store.getSnapshot();
    if (snap.items.length === 0) {
      showToast("Tidak ada item untuk dibagikan melalui tautan.", "warning");
      return;
    }

    try {
      const hash = encodeSessionToHash(snap);
      if (hash.length > LIMITS.MAX_HASH_LENGTH) {
        showToast(
          "Data checklist terlalu besar untuk URL tautan. Gunakan \"Salin JSON\" agar data tetap utuh.",
          "warning",
          5000
        );
        return;
      }

      const baseUrl = window.location.href.split("#")[0];
      const fullUrl = `${baseUrl}${hash}`;
      const ok = await copyToClipboard(fullUrl);

      if (ok) {
        const isLong = fullUrl.length > LIMITS.MAX_HASH_WARNING_LENGTH;
        showToast(
          isLong
            ? "Link disalin (cukup panjang; pertimbangkan Salin JSON jika terpotong di aplikasi chat)."
            : "Tautan berbagi berhasil disalin ke clipboard.",
          isLong ? "warning" : "success",
          isLong ? 4500 : 3200
        );
      } else {
        showToast("Gagal menyalin tautan ke clipboard.", "error");
      }
    } catch {
      showToast("Gagal membuat tautan berbagi.", "error");
    }
  }

  async _handleCopyJson() {
    const snap = this.store.getSnapshot();
    const json = serializeSessionToJson(snap);
    const ok = await copyToClipboard(json);
    showToast(
      ok ? "Data JSON berhasil disalin." : "Gagal menyalin JSON ke clipboard.",
      ok ? "success" : "error"
    );
  }

  _handlePrintReport() {
    this.renderer._renderPrintHeader(this.store.getSnapshot());
    window.print();
  }

  _openSnapshotModal() {
    const snap = this.store.getSnapshot();
    const preview = byId("snapshot-preview-text");
    const noteInput = byId("snapshot-note-input");
    if (preview) {
      preview.textContent = `Sesi "${snap.sessionName || "Sesi Audit"}" — Skor ${formatScore(snap.evaluation.score, snap.evaluation.hasEvaluableItems)} (${snap.evaluation.statusLabel}).`;
    }
    if (noteInput) noteInput.value = "";
    openModal(byId("snapshot-modal"));
    window.setTimeout(() => noteInput?.focus(), 40);
  }

  _handleSnapshotSubmit(ev) {
    ev.preventDefault();
    const note = byId("snapshot-note-input")?.value || "";
    const res = this.store.saveHistorySnapshot(note);
    closeModal(byId("snapshot-modal"));

    if (!res.ok) {
      showToast("Gagal menyimpan snapshot.", "error");
      return;
    }
    if (res.persist && !res.persist.ok) {
      showToast(res.persist.message, "warning", 5000);
    } else {
      showToast(`Snapshot "${res.entry.sessionName}" tersimpan ke riwayat.`, "success");
    }
  }

  _setFieldError(inputId, errorId, message) {
    const input = byId(inputId);
    const errEl = byId(errorId);
    if (input) {
      if (message) input.setAttribute("aria-invalid", "true");
      else input.removeAttribute("aria-invalid");
    }
    if (errEl) {
      errEl.textContent = message || "";
      errEl.hidden = !message;
    }
  }

  _clearItemFieldErrors() {
    this._setFieldError("item-title-input", "item-title-error", "");
    this._setFieldError("item-category-input", "item-category-error", "");
    this._setFieldError("item-id-input", "item-id-error", "");
    this._setFieldError("item-weight-input", "item-weight-error", "");
    const formErr = byId("item-form-error");
    if (formErr) {
      formErr.hidden = true;
      formErr.textContent = "";
    }
  }

  /* ---------- Modals ---------- */

  _openItemModal(item) {
    const modal = byId("item-modal");
    const titleEl = byId("item-modal-title");
    const originalIdInput = byId("item-editing-original-id");
    const titleInput = byId("item-title-input");
    const categoryInput = byId("item-category-input");
    const idInput = byId("item-id-input");
    const weightInput = byId("item-weight-input");
    const statusInput = byId("item-status-input");
    const criticalInput = byId("item-critical-input");
    const noteInput = byId("item-note-input");
    const errorEl = byId("item-form-error");
    const submitBtn = byId("item-submit-btn");

    this._clearItemFieldErrors();

    if (item) {
      if (titleEl) titleEl.textContent = "Edit Item Audit";
      if (submitBtn) submitBtn.textContent = "Simpan Perubahan";
      if (originalIdInput) originalIdInput.value = item.id;
      if (titleInput) titleInput.value = item.title;
      if (categoryInput) categoryInput.value = item.category;
      if (idInput) idInput.value = item.id;
      if (weightInput) weightInput.value = String(item.weight);
      if (statusInput) statusInput.value = item.status;
      if (criticalInput) criticalInput.checked = Boolean(item.isCritical);
      if (noteInput) noteInput.value = item.note || "";
    } else {
      if (titleEl) titleEl.textContent = "Tambah Item Audit";
      if (submitBtn) submitBtn.textContent = "Tambah Item";
      if (originalIdInput) originalIdInput.value = "";
      if (titleInput) titleInput.value = "";
      if (categoryInput) {
        const filterCat = this.store.state.filters.category;
        categoryInput.value = filterCat !== "all" ? filterCat : "";
      }
      if (idInput) idInput.value = "";
      if (weightInput) weightInput.value = "3";
      if (statusInput) statusInput.value = "fail";
      if (criticalInput) criticalInput.checked = false;
      if (noteInput) noteInput.value = "";
    }

    openModal(modal);
    window.setTimeout(() => titleInput?.focus(), 40);
  }

  _handleItemFormSubmit(ev) {
    ev.preventDefault();
    this._clearItemFieldErrors();

    const originalId = byId("item-editing-original-id")?.value || "";
    const rawItem = {
      title: byId("item-title-input")?.value || "",
      category: byId("item-category-input")?.value || "",
      id: byId("item-id-input")?.value || "",
      weight: byId("item-weight-input")?.value ?? "",
      status: byId("item-status-input")?.value || "fail",
      isCritical: Boolean(byId("item-critical-input")?.checked),
      note: byId("item-note-input")?.value || "",
    };

    const res = originalId
      ? this.store.updateItem(originalId, rawItem)
      : this.store.addItem(rawItem);

    if (!res.ok) {
      const fieldMap = {
        title: ["item-title-input", "item-title-error"],
        category: ["item-category-input", "item-category-error"],
        id: ["item-id-input", "item-id-error"],
        weight: ["item-weight-input", "item-weight-error"],
      };
      const targetPair = res.field && fieldMap[res.field];
      if (targetPair) {
        this._setFieldError(targetPair[0], targetPair[1], res.error);
        byId(targetPair[0])?.focus();
      } else {
        const errorEl = byId("item-form-error");
        if (errorEl) {
          errorEl.textContent = res.error;
          errorEl.hidden = false;
        }
      }
      return;
    }

    closeModal(byId("item-modal"));
    if (res.unchanged) {
      showToast("Tidak ada perubahan pada item.", "info");
    } else {
      showToast(originalId ? "Item berhasil diperbarui." : "Item baru ditambahkan.", "success");
    }
  }

  _openTemplateModal(mode) {
    this.templateModalMode = mode;
    const modal = byId("template-modal");
    const titleEl = byId("template-modal-title");
    const nameInput = byId("template-name-input");
    const descInput = byId("template-desc-input");
    const submitBtn = byId("template-submit-btn");
    const errorEl = byId("template-form-error");

    this._setFieldError("template-name-input", "template-name-error", "");
    if (errorEl) {
      errorEl.hidden = true;
      errorEl.textContent = "";
    }

    if (mode === "rename") {
      const activeTpl = this.store.findTemplateById(this.store.state.templateId);
      if (!activeTpl || activeTpl.builtIn) {
        showToast("Pilih template kustom untuk diubah namanya.", "warning");
        return;
      }
      if (titleEl) titleEl.textContent = "Ubah Nama Template";
      if (submitBtn) submitBtn.textContent = "Simpan Nama";
      if (nameInput) nameInput.value = activeTpl.name;
      if (descInput) descInput.value = activeTpl.description || "";
    } else {
      if (titleEl) titleEl.textContent = "Jadikan Template Baru";
      if (submitBtn) submitBtn.textContent = "Simpan Template";
      if (nameInput) nameInput.value = this.store.state.sessionName || "";
      if (descInput) descInput.value = "";
    }

    openModal(modal);
    window.setTimeout(() => nameInput?.focus(), 40);
  }

  _handleTemplateFormSubmit(ev) {
    ev.preventDefault();
    const name = byId("template-name-input")?.value || "";
    const description = byId("template-desc-input")?.value || "";
    const errorEl = byId("template-form-error");

    const res = this.templateModalMode === "rename"
      ? this.store.renameCustomTemplate(this.store.state.templateId, name, description)
      : this.store.createTemplateFromActive(name, description);

    if (!res.ok) {
      this._setFieldError("template-name-input", "template-name-error", res.error);
      byId("template-name-input")?.focus();
      return;
    }

    closeModal(byId("template-modal"));
    showToast(
      this.templateModalMode === "rename"
        ? `Nama template diperbarui ke "${res.template.name}".`
        : `Template kustom "${res.template.name}" berhasil disimpan.`,
      "success"
    );
  }

  _handleDeleteTemplate() {
    const activeTpl = this.store.findTemplateById(this.store.state.templateId);
    if (!activeTpl || activeTpl.builtIn) {
      const msg = activeTpl && activeTpl.builtIn
        ? `Template bawaan "${activeTpl.name}" tidak dapat dihapus. Klik "Jadikan Template" untuk membuat versi kustom yang bisa dihapus.`
        : "Tidak ada template kustom yang sedang aktif untuk dihapus.";
      showToast(msg, "warning", 4500);
      return;
    }

    this._openConfirm(
      "Hapus Template Kustom",
      `Hapus template "${activeTpl.name}"? Item pada checklist aktif saat ini tidak akan hilang.`,
      () => {
        const res = this.store.deleteCustomTemplate(activeTpl.id);
        if (res.ok) showToast(`Template "${activeTpl.name}" dihapus.`, "info");
      }
    );
  }

  _handleResetDefaults() {
    this._openConfirm(
      "Kembalikan Template Bawaan",
      "Checklist aktif akan dimuat ulang ke setelan awal template bawaan pertama. Template kustom dan riwayat Anda tetap aman. Lanjutkan?",
      () => {
        const res = this.store.resetBuiltInTemplates();
        if (res.ok) showToast("Template bawaan dikembalikan ke setelan awal.", "success");
      }
    );
  }

  _openImportModal() {
    const textarea = byId("import-textarea");
    const fileInput = byId("import-file-input");
    const errorEl = byId("import-form-error");
    if (textarea) textarea.value = "";
    if (fileInput) fileInput.value = "";
    this._setFieldError("import-textarea", "import-json-error", "");
    if (errorEl) {
      errorEl.hidden = true;
      errorEl.textContent = "";
    }
    openModal(byId("import-modal"));
    window.setTimeout(() => textarea?.focus(), 40);
  }

  _handleImportFileSelected(ev) {
    const file = ev.currentTarget?.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const textarea = byId("import-textarea");
      if (textarea && typeof reader.result === "string") {
        textarea.value = reader.result;
      }
    };
    reader.onerror = () => {
      const errorEl = byId("import-form-error");
      if (errorEl) {
        errorEl.textContent = "Gagal membaca file yang dipilih.";
        errorEl.hidden = false;
      }
    };
    reader.readAsText(file, "UTF-8");
  }

  _handleImportFormSubmit(ev) {
    ev.preventDefault();
    const rawJson = byId("import-textarea")?.value || "";
    const mode = byId("import-mode-select")?.value || "replace-session";
    this._setFieldError("import-textarea", "import-json-error", "");

    const parsed = parseAndValidateImportJson(rawJson);
    if (!parsed.ok) {
      this._setFieldError("import-textarea", "import-json-error", parsed.error);
      byId("import-textarea")?.focus();
      return;
    }

    const res = this.store.loadExternalSession(parsed.data, {
      saveAsTemplate: mode === "save-template",
    });

    if (!res.ok) {
      this._setFieldError("import-textarea", "import-json-error", res.error);
      byId("import-textarea")?.focus();
      return;
    }

    closeModal(byId("import-modal"));
    showToast(
      res.createdTemplate
        ? `Berhasil mengimpor "${parsed.data.sessionName}" & menyimpannya sebagai template.`
        : `Berhasil mengimpor ${parsed.data.items.length} item ke checklist aktif.`,
      "success"
    );
  }

  _openMoveCategoryModal(item) {
    const idInput = byId("move-category-item-id");
    const labelEl = byId("move-category-item-label");
    const catInput = byId("move-category-input");
    const chipsContainer = byId("move-category-chips");

    if (idInput) idInput.value = item.id;
    if (labelEl) labelEl.textContent = `Item: "${item.title}" (saat ini: ${item.category})`;
    if (catInput) catInput.value = item.category;
    this._setFieldError("move-category-input", "move-category-error", "");

    if (chipsContainer) {
      const cats = this.store.getCategories();
      const frag = document.createDocumentFragment();
      for (const cat of cats) {
        frag.appendChild(
          createEl("button", {
            type: "button",
            className: "filter-chip chip-sm",
            text: cat,
            attrs: { "data-pick-category": cat },
          })
        );
      }
      chipsContainer.replaceChildren(frag);
    }

    openModal(byId("move-category-modal"));
    window.setTimeout(() => catInput?.focus(), 40);
  }

  _handleMoveCategorySubmit(ev) {
    ev.preventDefault();
    const itemId = byId("move-category-item-id")?.value || "";
    const nextCategory = byId("move-category-input")?.value || "";

    const res = this.store.moveItemCategory(itemId, nextCategory);
    if (!res.ok) {
      this._setFieldError("move-category-input", "move-category-error", res.error);
      byId("move-category-input")?.focus();
      return;
    }

    closeModal(byId("move-category-modal"));
    if (res.unchanged) {
      showToast("Item sudah berada pada kategori tersebut.", "info");
    } else {
      showToast(`Item dipindahkan ke kategori "${res.item.category}".`, "success");
    }
  }

  _openConfirm(title, message, onConfirm) {
    const titleEl = byId("confirm-modal-title");
    const msgEl = byId("confirm-modal-message");
    if (titleEl) titleEl.textContent = title;
    if (msgEl) msgEl.textContent = message;
    this.confirmCallback = onConfirm;
    openModal(byId("confirm-modal"));
  }
}
