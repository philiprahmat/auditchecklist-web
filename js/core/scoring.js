/**
 * Mesin evaluasi skor berbobot, aturan hard-fail item kritis, dan prioritas perbaikan.
 * Murni (pure functions) tanpa ketergantungan DOM atau storage.
 */

import {
  ITEM_STATUS,
  READINESS_LABELS,
  READINESS_STATUS,
  SCORE_THRESHOLDS,
} from "./constants.js";

/**
 * Pembulatan aman 1 angka desimal (bebas NaN / Infinity).
 * @param {number} value
 * @returns {number}
 */
function roundOneDecimal(value) {
  if (!Number.isFinite(value)) return 0;
  return Math.round(value * 10) / 10;
}

/**
 * Format angka bobot agar rapi (tanpa trailing .0).
 * @param {number} weight
 * @returns {string}
 */
export function formatWeight(weight) {
  if (!Number.isFinite(weight)) return "0";
  return Number.isInteger(weight) ? String(weight) : String(Math.round(weight * 100) / 100);
}

/**
 * Format skor persentase yang aman.
 * @param {number} score
 * @param {boolean} hasEvaluableItems
 * @returns {string}
 */
export function formatScore(score, hasEvaluableItems = true) {
  if (!hasEvaluableItems || !Number.isFinite(score)) return "—";
  const rounded = roundOneDecimal(score);
  return `${Number.isInteger(rounded) ? rounded : rounded.toFixed(1)}%`;
}

/**
 * Evaluasi daftar item audit secara menyeluruh.
 * - Item "na" diabaikan dari total bobot aktif.
 * - Jika total bobot aktif = 0, skor aman = 0 tanpa NaN/Infinity.
 * - Aturan hard-fail: >= 1 item kritis gagal -> status "blocked" ("Tertahan Item Kritis").
 *
 * @param {Array<object>} items
 * @returns {object} hasil evaluasi lengkap
 */
export function evaluateAudit(items = []) {
  const safeItems = Array.isArray(items) ? items : [];

  let totalWeight = 0;
  let passedWeight = 0;
  let passCount = 0;
  let failCount = 0;
  let naCount = 0;
  let criticalActiveCount = 0;
  let criticalFailCount = 0;

  const failedItems = [];
  const categoryMap = new Map();

  for (const item of safeItems) {
    if (!item || typeof item !== "object") continue;

    const weight = Number(item.weight);
    const validWeight = Number.isFinite(weight) && weight > 0 ? weight : 0;
    const status = item.status === ITEM_STATUS.PASS || item.status === ITEM_STATUS.NA
      ? item.status
      : ITEM_STATUS.FAIL;
    const isCritical = Boolean(item.isCritical);
    const category = typeof item.category === "string" && item.category.trim()
      ? item.category.trim()
      : "Umum";

    if (!categoryMap.has(category)) {
      categoryMap.set(category, {
        category,
        totalWeight: 0,
        passedWeight: 0,
        passCount: 0,
        failCount: 0,
        naCount: 0,
        criticalFailCount: 0,
      });
    }
    const cat = categoryMap.get(category);

    if (status === ITEM_STATUS.NA) {
      naCount += 1;
      cat.naCount += 1;
      continue;
    }

    totalWeight += validWeight;
    cat.totalWeight += validWeight;

    if (isCritical) {
      criticalActiveCount += 1;
    }

    if (status === ITEM_STATUS.PASS) {
      passCount += 1;
      passedWeight += validWeight;
      cat.passCount += 1;
      cat.passedWeight += validWeight;
    } else {
      failCount += 1;
      cat.failCount += 1;
      if (isCritical) {
        criticalFailCount += 1;
        cat.criticalFailCount += 1;
      }
      failedItems.push({
        id: item.id,
        title: item.title,
        category,
        weight: validWeight,
        isCritical,
        note: item.note || "",
      });
    }
  }

  const hasEvaluableItems = totalWeight > 0;
  const rawScore = hasEvaluableItems ? (passedWeight / totalWeight) * 100 : 0;
  const score = roundOneDecimal(Math.max(0, Math.min(100, rawScore)));

  let statusCode = READINESS_STATUS.NO_ACTIVE;
  let statusReason = "Tidak ada item aktif untuk dinilai (semua item N/A atau daftar kosong).";

  if (hasEvaluableItems) {
    if (criticalFailCount > 0) {
      statusCode = READINESS_STATUS.BLOCKED;
      statusReason = `${criticalFailCount} item kritis belum lolos. Rilis/eksekusi tertahan meskipun skor ${formatScore(score, true)}.`;
    } else if (score >= SCORE_THRESHOLDS.READY) {
      statusCode = READINESS_STATUS.READY;
      statusReason = `Skor memenuhi ambang kesiapan (${SCORE_THRESHOLDS.READY}%) dan seluruh item kritis lolos.`;
    } else if (score >= SCORE_THRESHOLDS.CONDITIONAL) {
      statusCode = READINESS_STATUS.CONDITIONAL;
      statusReason = `Tidak ada item kritis gagal, namun skor masih di bawah ${SCORE_THRESHOLDS.READY}%. Selesaikan item berbobot besar.`;
    } else {
      statusCode = READINESS_STATUS.NOT_READY;
      statusReason = `Skor masih di bawah ${SCORE_THRESHOLDS.CONDITIONAL}%. Prioritaskan perbaikan sebelum melanjutkan.`;
    }
  }

  // Urutkan prioritas perbaikan: kritis gagal dahulu, lalu bobot terbesar, lalu kategori/judul
  const priorityRemediation = failedItems.sort((a, b) => {
    if (a.isCritical !== b.isCritical) return a.isCritical ? -1 : 1;
    if (b.weight !== a.weight) return b.weight - a.weight;
    const catCmp = a.category.localeCompare(b.category, "id");
    if (catCmp !== 0) return catCmp;
    return String(a.title || "").localeCompare(String(b.title || ""), "id");
  });

  const categoryBreakdown = Array.from(categoryMap.values()).map((cat) => {
    const catHasActive = cat.totalWeight > 0;
    const catScore = catHasActive
      ? roundOneDecimal(Math.max(0, Math.min(100, (cat.passedWeight / cat.totalWeight) * 100)))
      : 0;

    let catStatus = READINESS_STATUS.NO_ACTIVE;
    if (catHasActive) {
      if (cat.criticalFailCount > 0) catStatus = READINESS_STATUS.BLOCKED;
      else if (catScore >= SCORE_THRESHOLDS.READY) catStatus = READINESS_STATUS.READY;
      else if (catScore >= SCORE_THRESHOLDS.CONDITIONAL) catStatus = READINESS_STATUS.CONDITIONAL;
      else catStatus = READINESS_STATUS.NOT_READY;
    }

    return {
      ...cat,
      totalWeight: Math.round(cat.totalWeight * 100) / 100,
      passedWeight: Math.round(cat.passedWeight * 100) / 100,
      hasEvaluableItems: catHasActive,
      score: catScore,
      statusCode: catStatus,
    };
  });

  return {
    score,
    hasEvaluableItems,
    totalWeight: Math.round(totalWeight * 100) / 100,
    passedWeight: Math.round(passedWeight * 100) / 100,
    totalCount: safeItems.length,
    activeCount: passCount + failCount,
    passCount,
    failCount,
    naCount,
    criticalActiveCount,
    criticalFailCount,
    statusCode,
    statusLabel: READINESS_LABELS[statusCode],
    statusReason,
    priorityRemediation,
    categoryBreakdown,
  };
}

/**
 * Hitung selisih skor dibanding evaluasi sebelumnya secara aman.
 * @param {number} currentScore
 * @param {boolean} currentHasEvaluable
 * @param {object | null | undefined} previousSnapshot
 * @returns {{ available: boolean, diff: number, label: string, direction: "up" | "down" | "flat" }}
 */
export function calculateScoreDelta(currentScore, currentHasEvaluable, previousSnapshot) {
  if (
    !currentHasEvaluable ||
    !previousSnapshot ||
    !previousSnapshot.hasEvaluableItems ||
    !Number.isFinite(Number(previousSnapshot.score))
  ) {
    return { available: false, diff: 0, label: "", direction: "flat" };
  }

  const diff = roundOneDecimal(Number(currentScore) - Number(previousSnapshot.score));
  const absStr = Number.isInteger(Math.abs(diff)) ? String(Math.abs(diff)) : Math.abs(diff).toFixed(1);

  if (diff > 0) {
    return { available: true, diff, label: `+${absStr}% vs sebelumnya`, direction: "up" };
  }
  if (diff < 0) {
    return { available: true, diff, label: `-${absStr}% vs sebelumnya`, direction: "down" };
  }
  return { available: true, diff: 0, label: "0% (stabil)", direction: "flat" };
}

/**
 * Simulasi "What-If" terhadap target persentase kesiapan (misal 85%).
 * Memprioritaskan item kritis gagal terlebih dahulu agar aturan hard-fail terpenuhi,
 * lalu memilih item gagal dengan bobot terbesar hingga target tercapai.
 *
 * @param {Array<object>} items
 * @param {number} [targetPercent]
 * @returns {object}
 */
export function simulateWhatIf(items = [], targetPercent = SCORE_THRESHOLDS.READY) {
  const parsedTarget = Number(targetPercent);
  const targetScore = Number.isFinite(parsedTarget)
    ? roundOneDecimal(Math.max(1, Math.min(100, parsedTarget)))
    : SCORE_THRESHOLDS.READY;

  const currentEval = evaluateAudit(items);
  if (!currentEval.hasEvaluableItems || currentEval.totalWeight <= 0) {
    return {
      targetScore,
      hasEvaluableItems: false,
      currentScore: 0,
      projectedScore: 0,
      alreadyMeetsTarget: false,
      achievable: false,
      blockedByCritical: false,
      recommendedItems: [],
      projectedStatusCode: READINESS_STATUS.NO_ACTIVE,
      projectedStatusLabel: READINESS_LABELS[READINESS_STATUS.NO_ACTIVE],
    };
  }

  const alreadyMeetsScore = currentEval.score >= targetScore;
  const blockedByCritical = currentEval.criticalFailCount > 0;

  if (alreadyMeetsScore && !blockedByCritical) {
    return {
      targetScore,
      hasEvaluableItems: true,
      currentScore: currentEval.score,
      projectedScore: currentEval.score,
      alreadyMeetsTarget: true,
      achievable: true,
      blockedByCritical: false,
      recommendedItems: [],
      projectedStatusCode: currentEval.statusCode,
      projectedStatusLabel: currentEval.statusLabel,
    };
  }

  // priorityRemediation sudah terurut: kritis gagal dahulu, lalu bobot terbesar
  const candidates = currentEval.priorityRemediation;
  const recommendedItems = [];
  let simulatedPassedWeight = currentEval.passedWeight;
  let remainingCriticalFails = currentEval.criticalFailCount;

  for (const item of candidates) {
    const currentProjected = roundOneDecimal((simulatedPassedWeight / currentEval.totalWeight) * 100);
    if (remainingCriticalFails === 0 && currentProjected >= targetScore) {
      break;
    }

    const prevProjected = currentProjected;
    simulatedPassedWeight += item.weight;
    if (item.isCritical) {
      remainingCriticalFails = Math.max(0, remainingCriticalFails - 1);
    }
    const nextProjected = roundOneDecimal(Math.min(100, (simulatedPassedWeight / currentEval.totalWeight) * 100));

    recommendedItems.push({
      id: item.id,
      title: item.title,
      category: item.category,
      weight: item.weight,
      isCritical: item.isCritical,
      scoreGain: roundOneDecimal(Math.max(0, nextProjected - prevProjected)),
    });
  }

  const projectedScore = roundOneDecimal(
    Math.min(100, (simulatedPassedWeight / currentEval.totalWeight) * 100)
  );
  const achievable = remainingCriticalFails === 0 && projectedScore >= targetScore;

  let projectedStatusCode = READINESS_STATUS.NOT_READY;
  if (remainingCriticalFails > 0) {
    projectedStatusCode = READINESS_STATUS.BLOCKED;
  } else if (projectedScore >= SCORE_THRESHOLDS.READY) {
    projectedStatusCode = READINESS_STATUS.READY;
  } else if (projectedScore >= SCORE_THRESHOLDS.CONDITIONAL) {
    projectedStatusCode = READINESS_STATUS.CONDITIONAL;
  }

  return {
    targetScore,
    hasEvaluableItems: true,
    currentScore: currentEval.score,
    projectedScore,
    alreadyMeetsTarget: false,
    achievable,
    blockedByCritical,
    recommendedItems,
    projectedStatusCode,
    projectedStatusLabel: READINESS_LABELS[projectedStatusCode],
  };
}
