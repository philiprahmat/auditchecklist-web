/**
 * Lapisan render UI murni berbasis DOM API (textContent aman) dengan
 * pelacakan revisi per bagian agar tidak melakukan render ulang yang tidak perlu.
 */

import { ITEM_STATUS, READINESS_STATUS } from "../core/constants.js";
import {
  calculateScoreDelta,
  formatScore,
  formatWeight,
} from "../core/scoring.js";
import {
  byId,
  createEl,
  createSvgIcon,
  formatDateTime,
} from "./dom.js";

const DUPLICATE_ICON_PATHS = [
  "M8 8H5a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h9a2 2 0 0 0 2-2v-3",
  "M10 3h9a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2h-9a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2z",
];

const MOVE_CAT_ICON_PATHS = [
  "M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z",
  "M12 11v6",
  "M9 14l3-3 3 3",
];

const EDIT_ICON_PATHS = [
  "M12 20h9",
  "M16.5 3.5a2.121 2.121 0 0 1 3 3L7 19l-4 1 1-4L16.5 3.5z",
];

const DELETE_ICON_PATHS = [
  "M3 6h18",
  "M8 6V4a1 1 0 0 1 1-1h6a1 1 0 0 1 1 1v2",
  "M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6",
];

/**
 * Map kode status kesiapan ke nama kelas CSS.
 * @param {string} statusCode
 * @returns {string}
 */
function statusClass(statusCode) {
  switch (statusCode) {
    case READINESS_STATUS.READY: return "ready";
    case READINESS_STATUS.CONDITIONAL: return "conditional";
    case READINESS_STATUS.BLOCKED: return "blocked";
    case READINESS_STATUS.NOT_READY: return "not-ready";
    default: return "no-active";
  }
}

export class AuditRenderer {
  constructor() {
    this.refs = {
      storageWarning: byId("storage-warning"),
      storageWarningText: byId("storage-warning-text"),
      templateSelect: byId("template-select"),
      sessionNameInput: byId("session-name-input"),
      btnRenameTemplate: byId("btn-rename-template"),
      btnDeleteTemplate: byId("btn-delete-template"),
      templateLockHint: byId("template-lock-hint"),
      whatifTargetInput: byId("whatif-target-input"),
      whatifResult: byId("whatif-result"),
      printSessionTitle: byId("print-session-title"),
      printSessionMeta: byId("print-session-meta"),
      kpiScoreValue: byId("kpi-score-value"),
      kpiWeightMeta: byId("kpi-weight-meta"),
      kpiDelta: byId("kpi-delta"),
      kpiProgressBar: byId("kpi-progress-bar"),
      kpiProgressFill: byId("kpi-progress-fill"),
      kpiStatusBadge: byId("kpi-status-badge"),
      kpiStatusReason: byId("kpi-status-reason"),
      kpiCriticalCard: byId("kpi-critical-card"),
      kpiCriticalCount: byId("kpi-critical-count"),
      kpiCriticalMeta: byId("kpi-critical-meta"),
      kpiCriticalNote: byId("kpi-critical-note"),
      kpiCountPass: byId("kpi-count-pass"),
      kpiCountFail: byId("kpi-count-fail"),
      kpiCountNa: byId("kpi-count-na"),
      kpiTotalMeta: byId("kpi-total-meta"),
      checklistCountLabel: byId("checklist-count-label"),
      checklistContainer: byId("checklist-container"),
      categoryFilter: byId("category-filter"),
      categorySuggestions: byId("category-suggestions"),
      statusFilterGroup: byId("status-filter-group"),
      searchInput: byId("search-input"),
      btnResetFilters: byId("btn-reset-filters"),
      priorityCountBadge: byId("priority-count-badge"),
      priorityList: byId("priority-list"),
      categoryBreakdownList: byId("category-breakdown-list"),
      historySubtitle: byId("history-subtitle"),
      btnClearHistory: byId("btn-clear-history"),
      historyList: byId("history-list"),
    };

    // Simpan revisi terakhir per bagian agar render ulang hanya terjadi saat data berubah
    this.lastRendered = {
      templatesKey: "",
      kpiKey: "",
      whatIfKey: "",
      checklistKey: "",
      filtersKey: "",
      historyKey: "",
    };
  }

  /**
   * Sinkronkan seluruh bagian UI yang benar-benar berubah.
   * @param {object} snapshot
   */
  render(snapshot) {
    this._renderStorageWarning(snapshot.storageWarning);

    const templatesKey = `${snapshot.revisions.templates}|${snapshot.templateId}`;
    if (templatesKey !== this.lastRendered.templatesKey) {
      this.lastRendered.templatesKey = templatesKey;
      this._renderTemplateBar(snapshot);
    }

    const sessionNameInput = this.refs.sessionNameInput;
    if (sessionNameInput && document.activeElement !== sessionNameInput) {
      if (sessionNameInput.value !== snapshot.sessionName) {
        sessionNameInput.value = snapshot.sessionName;
      }
    }

    const latestHistoryId = snapshot.history[0] ? snapshot.history[0].id : "none";
    const kpiKey = `${snapshot.revisions.session}|${latestHistoryId}`;
    if (kpiKey !== this.lastRendered.kpiKey) {
      this.lastRendered.kpiKey = kpiKey;
      this._renderKpiDashboard(snapshot);
      this._renderPriorityList(snapshot.evaluation);
      this._renderCategoryBreakdown(snapshot.evaluation);
      this._renderPrintHeader(snapshot);
    }

    const whatIfKey = `${snapshot.revisions.session}|${snapshot.revisions.simulation}`;
    if (whatIfKey !== this.lastRendered.whatIfKey) {
      this.lastRendered.whatIfKey = whatIfKey;
      this._renderWhatIf(snapshot);
    }

    const filtersKey = `${snapshot.revisions.filters}|${snapshot.revisions.session}`;
    if (filtersKey !== this.lastRendered.filtersKey) {
      this.lastRendered.filtersKey = filtersKey;
      this._renderFilterControls(snapshot);
    }

    const checklistKey = `${snapshot.revisions.session}|${snapshot.revisions.filters}`;
    if (checklistKey !== this.lastRendered.checklistKey) {
      this.lastRendered.checklistKey = checklistKey;
      this._renderChecklist(snapshot);
    }

    const historyKey = `${snapshot.revisions.history}`;
    if (historyKey !== this.lastRendered.historyKey) {
      this.lastRendered.historyKey = historyKey;
      this._renderHistory(snapshot.history);
    }
  }

  _renderStorageWarning(warning) {
    const { storageWarning, storageWarningText } = this.refs;
    if (!storageWarning || !storageWarningText) return;
    if (warning) {
      storageWarningText.textContent = warning;
      storageWarning.hidden = false;
    } else {
      storageWarning.hidden = true;
    }
  }

  _renderTemplateBar(snapshot) {
    const { templateSelect, btnRenameTemplate, btnDeleteTemplate, templateLockHint } = this.refs;
    if (!templateSelect) return;

    const fragment = document.createDocumentFragment();
    const builtIn = snapshot.templates.filter((t) => t.builtIn);
    const custom = snapshot.templates.filter((t) => !t.builtIn);

    if (!snapshot.templateId) {
      fragment.appendChild(
        createEl("option", { value: "", text: "— Sesi Kustom / Impor —", selected: true })
      );
    }

    if (builtIn.length > 0) {
      const groupBuiltIn = createEl("optgroup", { attrs: { label: "Template Bawaan" } });
      for (const tpl of builtIn) {
        groupBuiltIn.appendChild(
          createEl("option", {
            value: tpl.id,
            text: tpl.name,
            selected: tpl.id === snapshot.templateId,
          })
        );
      }
      fragment.appendChild(groupBuiltIn);
    }

    if (custom.length > 0) {
      const groupCustom = createEl("optgroup", { attrs: { label: "Template Kustom" } });
      for (const tpl of custom) {
        groupCustom.appendChild(
          createEl("option", {
            value: tpl.id,
            text: tpl.name,
            selected: tpl.id === snapshot.templateId,
          })
        );
      }
      fragment.appendChild(groupCustom);
    }

    templateSelect.replaceChildren(fragment);

    const activeTpl = snapshot.activeTemplate;
    const isCustomActive = Boolean(activeTpl && !activeTpl.builtIn);

    if (btnRenameTemplate) {
      btnRenameTemplate.setAttribute("aria-disabled", isCustomActive ? "false" : "true");
      btnRenameTemplate.classList.toggle("is-locked", !isCustomActive);
      btnRenameTemplate.title = isCustomActive
        ? "Ubah nama template kustom aktif"
        : "Terkunci untuk template bawaan/sesi sementara — ubah nama sesi di kolom Nama Sesi Audit atau simpan sebagai template kustom.";
    }
    if (btnDeleteTemplate) {
      btnDeleteTemplate.setAttribute("aria-disabled", isCustomActive ? "false" : "true");
      btnDeleteTemplate.classList.toggle("is-locked", !isCustomActive);
      btnDeleteTemplate.title = isCustomActive
        ? "Hapus template kustom aktif"
        : "Template bawaan tidak dapat dihapus.";
    }
    if (templateLockHint) {
      if (isCustomActive) {
        templateLockHint.textContent = `Template kustom "${activeTpl.name}" aktif — dapat diubah namanya atau dihapus.`;
      } else if (activeTpl && activeTpl.builtIn) {
        templateLockHint.textContent = `Template bawaan "${activeTpl.name}" terkunci (tidak dapat diubah nama atau dihapus). Klik "Jadikan Template" untuk membuat salinan kustom.`;
      } else {
        templateLockHint.textContent = "Sesi aktif belum tersimpan sebagai template. Klik \"Jadikan Template\" jika ingin menyimpannya.";
      }
    }
  }

  _renderKpiDashboard(snapshot) {
    const ev = snapshot.evaluation;
    const cls = statusClass(ev.statusCode);
    const {
      kpiScoreValue,
      kpiWeightMeta,
      kpiDelta,
      kpiProgressBar,
      kpiProgressFill,
      kpiStatusBadge,
      kpiStatusReason,
      kpiCriticalCard,
      kpiCriticalCount,
      kpiCriticalMeta,
      kpiCriticalNote,
      kpiCountPass,
      kpiCountFail,
      kpiCountNa,
      kpiTotalMeta,
    } = this.refs;

    if (kpiScoreValue) kpiScoreValue.textContent = formatScore(ev.score, ev.hasEvaluableItems);
    if (kpiWeightMeta) {
      kpiWeightMeta.textContent = `${formatWeight(ev.passedWeight)} / ${formatWeight(ev.totalWeight)} bobot`;
    }

    if (kpiDelta) {
      const delta = calculateScoreDelta(ev.score, ev.hasEvaluableItems, snapshot.history[0]);
      if (delta.available) {
        kpiDelta.textContent = delta.label;
        kpiDelta.className = `delta-pill is-${delta.direction}`;
        kpiDelta.hidden = false;
      } else {
        kpiDelta.hidden = true;
      }
    }

    const barWidth = ev.hasEvaluableItems ? ev.score : 0;
    if (kpiProgressBar) kpiProgressBar.setAttribute("aria-valuenow", String(barWidth));
    if (kpiProgressFill) {
      kpiProgressFill.style.width = `${barWidth}%`;
      kpiProgressFill.className = `progress-fill is-${cls}`;
    }

    if (kpiStatusBadge) {
      kpiStatusBadge.textContent = ev.statusLabel;
      kpiStatusBadge.className = `status-badge status-${cls}`;
    }
    if (kpiStatusReason) kpiStatusReason.textContent = ev.statusReason;

    if (kpiCriticalCard) {
      kpiCriticalCard.classList.toggle("is-critical-alert", ev.criticalFailCount > 0);
    }
    if (kpiCriticalCount) kpiCriticalCount.textContent = String(ev.criticalFailCount);
    if (kpiCriticalMeta) kpiCriticalMeta.textContent = `dari ${ev.criticalActiveCount} kritis aktif`;
    if (kpiCriticalNote) {
      kpiCriticalNote.textContent = ev.criticalFailCount > 0
        ? "Blokir rilis aktif — selesaikan item kritis gagal."
        : "Tidak ada item kritis yang gagal.";
    }

    if (kpiCountPass) kpiCountPass.textContent = String(ev.passCount);
    if (kpiCountFail) kpiCountFail.textContent = String(ev.failCount);
    if (kpiCountNa) kpiCountNa.textContent = String(ev.naCount);
    if (kpiTotalMeta) kpiTotalMeta.textContent = `Total ${ev.totalCount} butir pemeriksaan`;
  }

  _renderFilterControls(snapshot) {
    const { categoryFilter, categorySuggestions, statusFilterGroup, searchInput, btnResetFilters } = this.refs;

    if (categoryFilter) {
      const frag = document.createDocumentFragment();
      frag.appendChild(createEl("option", { value: "all", text: "Semua Kategori" }));
      for (const cat of snapshot.categories) {
        frag.appendChild(
          createEl("option", {
            value: cat,
            text: cat,
            selected: snapshot.filters.category === cat,
          })
        );
      }
      categoryFilter.replaceChildren(frag);
      categoryFilter.value = snapshot.filters.category;
    }

    if (categorySuggestions) {
      const frag = document.createDocumentFragment();
      for (const cat of snapshot.categories) {
        frag.appendChild(createEl("option", { value: cat }));
      }
      categorySuggestions.replaceChildren(frag);
    }

    if (statusFilterGroup) {
      const buttons = statusFilterGroup.querySelectorAll("[data-filter-status]");
      for (const btn of buttons) {
        const isActive = btn.dataset.filterStatus === snapshot.filters.status;
        btn.classList.toggle("is-active", isActive);
        btn.setAttribute("aria-selected", isActive ? "true" : "false");
      }
    }

    if (searchInput && document.activeElement !== searchInput && searchInput.value !== snapshot.filters.search) {
      searchInput.value = snapshot.filters.search;
    }

    if (btnResetFilters) {
      const hasActiveFilter =
        snapshot.filters.search.trim() !== "" ||
        snapshot.filters.category !== "all" ||
        snapshot.filters.status !== "all";
      btnResetFilters.hidden = !hasActiveFilter;
    }
  }

  _renderChecklist(snapshot) {
    const { checklistContainer, checklistCountLabel } = this.refs;
    if (!checklistContainer) return;

    const total = snapshot.items.length;
    const shown = snapshot.filteredItems.length;

    if (checklistCountLabel) {
      checklistCountLabel.textContent = shown === total
        ? `Menampilkan ${total} item`
        : `Menampilkan ${shown} dari ${total} item`;
    }

    if (total === 0) {
      checklistContainer.replaceChildren(
        createEl("div", { className: "empty-state" }, [
          createEl("strong", { text: "Belum ada butir audit" }),
          "Klik tombol \"Tambah Item\" atau pilih template untuk memulai evaluasi.",
        ])
      );
      return;
    }

    if (shown === 0) {
      checklistContainer.replaceChildren(
        createEl("div", { className: "empty-state" }, [
          createEl("strong", { text: "Tidak ada item yang cocok dengan filter" }),
          "Ubah kata kunci pencarian atau klik Reset Filter untuk melihat seluruh item.",
        ])
      );
      return;
    }

    // Kelompokkan item berdasarkan kategori sesuai urutan kemunculan
    const groups = new Map();
    for (const item of snapshot.filteredItems) {
      const cat = item.category || "Umum";
      if (!groups.has(cat)) groups.set(cat, []);
      groups.get(cat).push(item);
    }

    const fragment = document.createDocumentFragment();
    for (const [catName, catItems] of groups.entries()) {
      const groupPass = catItems.filter((i) => i.status === ITEM_STATUS.PASS).length;
      const groupActive = catItems.filter((i) => i.status !== ITEM_STATUS.NA).length;

      const groupEl = createEl("div", { className: "category-group" }, [
        createEl("div", { className: "category-group-header" }, [
          createEl("h3", { className: "category-group-title", text: catName }),
          createEl("span", {
            className: "category-group-meta tabular",
            text: `${groupPass}/${groupActive} aktif lolos`,
          }),
        ]),
      ]);

      for (const item of catItems) {
        groupEl.appendChild(this._buildAuditItemCard(item));
      }

      fragment.appendChild(groupEl);
    }

    checklistContainer.replaceChildren(fragment);
  }

  _buildAuditItemCard(item) {
    const classes = ["audit-item", `status-${item.status}`];
    if (item.isCritical) classes.push("is-critical");

    const metaTop = createEl("div", { className: "audit-item-meta-top" }, [
      createEl("span", { className: "chip chip-id", text: item.id }),
      createEl("span", { className: "chip chip-weight tabular", text: `Bobot ${formatWeight(item.weight)}` }),
      item.isCritical ? createEl("span", { className: "chip chip-critical", text: "Kritis" }) : null,
    ]);

    const mainCol = createEl("div", { className: "audit-item-main" }, [
      metaTop,
      createEl("h4", { className: "audit-item-title", text: item.title }),
      item.note ? createEl("p", { className: "audit-item-note", text: item.note }) : null,
    ]);

    const segGroup = createEl("div", {
      className: "status-segmented",
      attrs: { role: "group", "aria-label": `Status untuk ${item.title}` },
    }, [
      this._buildStatusSegBtn(item.id, ITEM_STATUS.PASS, "Lolos", item.status === ITEM_STATUS.PASS),
      this._buildStatusSegBtn(item.id, ITEM_STATUS.FAIL, "Belum", item.status === ITEM_STATUS.FAIL),
      this._buildStatusSegBtn(item.id, ITEM_STATUS.NA, "N/A", item.status === ITEM_STATUS.NA),
    ]);

    const duplicateBtn = createEl("button", {
      type: "button",
      className: "icon-btn",
      dataset: { action: "duplicate-item", itemId: item.id },
      attrs: { title: "Duplikasi item", "aria-label": `Duplikasi item ${item.title}` },
    }, [createSvgIcon(DUPLICATE_ICON_PATHS, 15)]);

    const moveCatBtn = createEl("button", {
      type: "button",
      className: "icon-btn",
      dataset: { action: "move-category", itemId: item.id },
      attrs: { title: "Pindah kategori cepat", "aria-label": `Pindah kategori item ${item.title}` },
    }, [createSvgIcon(MOVE_CAT_ICON_PATHS, 15)]);

    const editBtn = createEl("button", {
      type: "button",
      className: "icon-btn",
      dataset: { action: "edit-item", itemId: item.id },
      attrs: { title: "Edit item", "aria-label": `Edit item ${item.title}` },
    }, [createSvgIcon(EDIT_ICON_PATHS, 15)]);

    const deleteBtn = createEl("button", {
      type: "button",
      className: "icon-btn is-danger",
      dataset: { action: "delete-item", itemId: item.id },
      attrs: { title: "Hapus item", "aria-label": `Hapus item ${item.title}` },
    }, [createSvgIcon(DELETE_ICON_PATHS, 15)]);

    const controlsCol = createEl("div", { className: "audit-item-controls" }, [
      segGroup,
      createEl("div", { className: "item-action-btns" }, [duplicateBtn, moveCatBtn, editBtn, deleteBtn]),
    ]);

    return createEl("article", {
      className: classes.join(" "),
      dataset: { itemId: item.id },
    }, [mainCol, controlsCol]);
  }

  _buildStatusSegBtn(itemId, statusValue, label, isActive) {
    return createEl("button", {
      type: "button",
      className: isActive ? "status-seg-btn is-active" : "status-seg-btn",
      text: label,
      dataset: {
        action: "set-status",
        itemId,
        setStatus: statusValue,
      },
      attrs: { "aria-pressed": isActive ? "true" : "false" },
    });
  }

  _renderPriorityList(ev) {
    const { priorityList, priorityCountBadge } = this.refs;
    if (!priorityList) return;

    const list = ev.priorityRemediation;
    if (priorityCountBadge) {
      priorityCountBadge.textContent = String(list.length);
      priorityCountBadge.classList.toggle("has-danger", ev.criticalFailCount > 0);
    }

    if (list.length === 0) {
      const isSuccess = ev.hasEvaluableItems;
      priorityList.replaceChildren(
        createEl("div", { className: isSuccess ? "empty-state is-success" : "empty-state" }, [
          createEl("strong", { text: isSuccess ? "Semua item aktif lolos" : "Belum ada item gagal" }),
          isSuccess
            ? "Tidak ada perbaikan yang diperlukan saat ini."
            : "Tambahkan atau aktifkan item untuk melihat prioritas perbaikan.",
        ])
      );
      return;
    }

    const fragment = document.createDocumentFragment();
    list.forEach((item, index) => {
      const card = createEl("div", {
        className: item.isCritical ? "priority-item is-critical" : "priority-item",
      }, [
        createEl("div", { className: "priority-item-top" }, [
          createEl("span", {
            className: "priority-rank",
            text: item.isCritical ? `#${index + 1} · KRITIS (Hard-Fail)` : `#${index + 1} · Prioritas Bobot`,
          }),
          createEl("span", {
            className: "chip chip-weight tabular",
            text: `Bobot ${formatWeight(item.weight)}`,
          }),
        ]),
        createEl("p", { className: "priority-item-title", text: item.title }),
        createEl("span", { className: "priority-item-meta", text: `${item.category} · ID: ${item.id}` }),
      ]);
      fragment.appendChild(card);
    });

    priorityList.replaceChildren(fragment);
  }

  _renderCategoryBreakdown(ev) {
    const { categoryBreakdownList } = this.refs;
    if (!categoryBreakdownList) return;

    if (!ev.categoryBreakdown || ev.categoryBreakdown.length === 0) {
      categoryBreakdownList.replaceChildren(
        createEl("div", { className: "empty-state", text: "Belum ada kategori untuk ditampilkan." })
      );
      return;
    }

    const fragment = document.createDocumentFragment();
    for (const cat of ev.categoryBreakdown) {
      const cls = statusClass(cat.statusCode);
      const fill = createEl("div", { className: `cat-bar-fill is-${cls}` });
      fill.style.width = `${cat.hasEvaluableItems ? cat.score : 0}%`;

      fragment.appendChild(
        createEl("div", { className: "cat-bar-row" }, [
          createEl("div", { className: "cat-bar-head" }, [
            createEl("span", { className: "cat-bar-name", text: cat.category }),
            createEl("span", {
              className: "cat-bar-score tabular",
              text: `${formatScore(cat.score, cat.hasEvaluableItems)} (${cat.passCount}/${cat.passCount + cat.failCount})`,
            }),
          ]),
          createEl("div", { className: "cat-bar-track" }, [fill]),
        ])
      );
    }

    categoryBreakdownList.replaceChildren(fragment);
  }

  _renderHistory(historyList) {
    const { historyList: container, historySubtitle, btnClearHistory } = this.refs;
    if (!container) return;

    if (historySubtitle) {
      historySubtitle.textContent = `${historyList.length} snapshot tersimpan`;
    }
    if (btnClearHistory) {
      btnClearHistory.disabled = historyList.length === 0;
    }

    if (historyList.length === 0) {
      container.replaceChildren(
        createEl("div", { className: "empty-state" }, [
          createEl("strong", { text: "Riwayat masih kosong" }),
          "Klik \"Simpan Snapshot\" untuk merekam progres dan membandingkan skor antar evaluasi.",
        ])
      );
      return;
    }

    const fragment = document.createDocumentFragment();
    historyList.forEach((entry, idx) => {
      const previous = historyList[idx + 1] || null;
      const delta = calculateScoreDelta(entry.score, entry.hasEvaluableItems, previous);
      const cls = statusClass(entry.statusCode);

      const header = createEl("div", { className: "history-entry-head" }, [
        createEl("div", {}, [
          createEl("h3", { className: "history-title", text: entry.sessionName }),
          createEl("div", {
            className: "history-time",
            text: `${formatDateTime(entry.savedAt)}${entry.templateName ? ` · ${entry.templateName}` : ""}`,
          }),
        ]),
        createEl("button", {
          type: "button",
          className: "icon-btn is-danger",
          dataset: { action: "delete-history", historyId: entry.id },
          attrs: { title: "Hapus snapshot ini", "aria-label": `Hapus riwayat ${entry.sessionName}` },
        }, [createSvgIcon(DELETE_ICON_PATHS, 14)]),
      ]);

      const metrics = createEl("div", { className: "history-metrics" }, [
        createEl("span", {
          className: "history-score tabular",
          text: formatScore(entry.score, entry.hasEvaluableItems),
        }),
        createEl("span", { className: `status-badge status-${cls}`, text: entry.statusLabel }),
        delta.available
          ? createEl("span", {
              className: `delta-pill is-${delta.direction}`,
              text: delta.label.replace(" vs sebelumnya", ""),
            })
          : null,
      ]);

      const countsText = `${entry.passCount} Lolos · ${entry.failCount} Belum · ${entry.naCount} N/A · ${entry.criticalFailCount} Kritis Gagal`;
      const card = createEl("article", { className: "history-entry" }, [
        header,
        metrics,
        createEl("div", { className: "history-counts tabular", text: countsText }),
        entry.note
          ? createEl("p", { className: "history-note", text: entry.note })
          : null,
        entry.failedSummary.length > 0
          ? createEl("p", {
              className: "history-failed-summary",
              text: `Gagal: ${entry.failedSummary.join("; ")}`,
            })
          : null,
      ]);

      fragment.appendChild(card);
    });

    container.replaceChildren(fragment);
  }

  _renderWhatIf(snapshot) {
    const { whatifTargetInput, whatifResult } = this.refs;
    if (!whatifResult) return;

    const sim = snapshot.whatIfSimulation;
    if (whatifTargetInput && document.activeElement !== whatifTargetInput) {
      whatifTargetInput.value = String(sim.targetScore);
    }

    document.querySelectorAll("[data-whatif-preset]").forEach((btn) => {
      const val = Number(btn.getAttribute("data-whatif-preset"));
      btn.classList.toggle("is-active", val === sim.targetScore);
    });

    if (!sim.hasEvaluableItems) {
      whatifResult.replaceChildren(
        createEl("div", { className: "empty-state", text: "Aktifkan minimal 1 item untuk menjalankan simulasi target." })
      );
      return;
    }

    if (sim.alreadyMeetsTarget) {
      whatifResult.replaceChildren(
        createEl("div", { className: "whatif-summary-box is-achievable" }, [
          createEl("div", { className: "whatif-summary-row" }, [
            createEl("span", { className: "whatif-score-arrow tabular", text: `Skor saat ini ${formatScore(sim.currentScore, true)} >= Target ${sim.targetScore}%` }),
            createEl("span", { className: `status-badge status-${statusClass(sim.projectedStatusCode)}`, text: sim.projectedStatusLabel }),
          ]),
          createEl("p", { className: "whatif-note", text: "Target tercapai dan seluruh item kritis sudah lolos." }),
        ])
      );
      return;
    }

    const cls = statusClass(sim.projectedStatusCode);
    const summaryBox = createEl("div", {
      className: sim.achievable ? "whatif-summary-box is-achievable" : "whatif-summary-box",
    }, [
      createEl("div", { className: "whatif-summary-row" }, [
        createEl("span", {
          className: "whatif-score-arrow tabular",
          text: `${formatScore(sim.currentScore, true)} → ${formatScore(sim.projectedScore, true)} (Target ${sim.targetScore}%)`,
        }),
        createEl("span", { className: `status-badge status-${cls}`, text: sim.projectedStatusLabel }),
      ]),
      createEl("p", {
        className: "whatif-note",
        text: sim.achievable
          ? `Loloskan ${sim.recommendedItems.length} item berikut untuk mencapai target tanpa hambatan kritis:`
          : "Bahkan jika seluruh item gagal diloloskan, target belum tercapai atau masih ada kendala.",
      }),
    ]);

    const listEl = createEl("div", { className: "whatif-item-list" });
    for (const item of sim.recommendedItems) {
      listEl.appendChild(
        createEl("div", { className: "whatif-item" }, [
          createEl("div", { className: "whatif-item-info" }, [
            createEl("p", {
              className: "whatif-item-title",
              text: `${item.isCritical ? "[KRITIS] " : ""}${item.title}`,
            }),
            createEl("span", {
              className: "whatif-item-meta tabular",
              text: `${item.category} · Bobot ${formatWeight(item.weight)} (+${item.scoreGain}%)`,
            }),
          ]),
          createEl("button", {
            type: "button",
            className: "btn btn-secondary btn-xs",
            text: "Loloskan",
            dataset: { action: "whatif-pass", itemId: item.id },
          }),
        ])
      );
    }

    const children = [summaryBox, listEl];
    if (sim.recommendedItems.length > 1) {
      children.push(
        createEl("button", {
          type: "button",
          id: "btn-apply-whatif-all",
          className: "btn btn-primary btn-xs",
          text: `Terapkan Semua (${sim.recommendedItems.length} item)`,
          dataset: { action: "whatif-apply-all" },
        })
      );
    }

    whatifResult.replaceChildren(...children);
  }

  _renderPrintHeader(snapshot) {
    const { printSessionTitle, printSessionMeta } = this.refs;
    if (!printSessionTitle || !printSessionMeta) return;
    const ev = snapshot.evaluation;
    const dateStr = new Intl.DateTimeFormat("id-ID", {
      dateStyle: "long",
      timeStyle: "short",
    }).format(new Date());

    printSessionTitle.textContent = `Laporan AuditChecklist — ${snapshot.sessionName || "Sesi Audit"}`;
    printSessionMeta.textContent = `Dicetak: ${dateStr} · Status: ${ev.statusLabel} · Skor: ${formatScore(ev.score, ev.hasEvaluableItems)} (${ev.passCount} Lolos, ${ev.failCount} Belum, ${ev.naCount} N/A, ${ev.criticalFailCount} Kritis Gagal)`;
  }
}
