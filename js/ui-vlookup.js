// WE Engagement — Page 3: SMC Email VLOOKUP & Final Tool Template Export

import { TASK_STATUS } from "./config.js";
import { store } from "./store.js";
import {
  parseSmcEmailExcel,
  runVlookup,
  exportToolTemplateExcel,
  exportFinalReportingExcel,
  normalizeKey,
} from "./excel-service.js";
import { ICONS, esc, showToast, openModal } from "./ui-helpers.js";

const PAGE_SIZE = 50;
let smcExportScope = "all"; // all | winners

export function renderVlookupView(container) {
  const {
    localRaw,
    localSmc,
    tasks,
    vlookupKeyMode,
    vlookupSearch,
    vlookupFilterStatus,
    vlookupCsrOnly,
    vlookupDeptFilter,
    vlookupPage,
  } = store.state;

  const rawRows = localRaw?.rows || [];
  const winnersBase = store.getFinalWinners();
  const pendingConflicts = tasks.filter((t) => t.status !== TASK_STATUS.COMPLETED);

  // Run O(1) VLOOKUP on finalized winners ONLY
  const joinedWinners = runVlookup(winnersBase, localSmc, vlookupKeyMode);
  const matchedCount = joinedWinners.filter((w) => w.emailPrimary).length;
  const missingCount = joinedWinners.length - matchedCount;

  // Unique departments for filter
  const depts = Array.from(new Set(joinedWinners.map((w) => w.accountTitle))).sort();

  // Apply table filters
  const q = normalizeKey(vlookupSearch);
  const filtered = joinedWinners.filter((w) => {
    if (vlookupFilterStatus === "matched" && !w.emailPrimary) return false;
    if (vlookupFilterStatus === "missing" && w.emailPrimary) return false;
    if (vlookupCsrOnly && !String(w.accountTitle || "").toLowerCase().includes("csr")) return false;
    if (vlookupDeptFilter !== "all" && w.accountTitle !== vlookupDeptFilter) return false;
    if (q) {
      const hay = `${w.employeeName} ${w.login} ${w.prmId} ${w.tempId} ${w.emailPrimary} ${w.accountTitle}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const safePage = Math.min(Math.max(1, vlookupPage), totalPages);
  const startIdx = (safePage - 1) * PAGE_SIZE;
  const pageRows = filtered.slice(startIdx, startIdx + PAGE_SIZE);

  container.innerHTML = `
    <div class="page-head">
      <div>
        <h1 class="page-title">الإيميلات والتصدير (VLOOKUP)</h1>
      </div>
      <div class="head-actions">
        <button class="btn" id="btnExportReportFinal" ${filtered.length ? "" : "disabled"}>
          ${ICONS.download}<span>شيت Reporting النهائي</span>
        </button>
        <button class="btn btn-primary" id="btnExportToolFinal" ${filtered.length ? "" : "disabled"}>
          ${ICONS.download}<span>تصدير شيت الـ Tool النهائي (${filtered.length})</span>
        </button>
      </div>
    </div>

    ${
      pendingConflicts.length > 0
        ? `
      <div class="alert-bar warn">
        <div style="display:flex;align-items:center;gap:8px;">
          ${ICONS.alert}
          <span>يوجد <strong class="num">${pendingConflicts.length}</strong> قسم ما زال مفتوحاً في التواصل — الجدول أدناه يعرض الجاهزين والأقسام المغلقة فقط.</span>
        </div>
        <button class="btn btn-sm btn-warn-soft" id="btnJumpOutreach">استكمال التواصل</button>
      </div>
    `
        : winnersBase.length > 0
        ? `
      <div class="alert-bar ok">
        <div style="display:flex;align-items:center;gap:8px;">
          ${ICONS.check}
          <span>جميع الأقسام محسومة — القائمة النهائية تحتوي على المكرمين فقط (<strong class="num">${winnersBase.length}</strong> موظف).</span>
        </div>
      </div>
    `
        : ""
    }

    <div class="split-grid">
      <!-- Stage 1: Export Template to SMC -->
      <div class="panel panel-pad">
        <div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:12px;">
          <strong style="font-size:15px;">1. تجهيز ملف SMC (لجلب الإيميلات)</strong>
          <span class="badge badge-neutral">Tool Template</span>
        </div>
        <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;margin-bottom:14px;">
          <div class="seg-tabs">
            <button class="seg-tab${smcExportScope === "all" ? " active" : ""}" data-smc-scope="all">
              كل الشيت الخام (${rawRows.length})
            </button>
            <button class="seg-tab${smcExportScope === "winners" ? " active" : ""}" data-smc-scope="winners">
              المكرمين فقط (${winnersBase.length})
            </button>
          </div>
        </div>
        <button class="btn btn-soft" id="btnDownloadSmcRequest" ${
          (smcExportScope === "all" ? rawRows.length : winnersBase.length) ? "" : "disabled"
        }>
          ${ICONS.download}<span>تحميل شيت فارغ لإرساله لـ SMC</span>
        </button>
      </div>

      <!-- Stage 2: Upload SMC Return File -->
      <div class="panel panel-pad">
        <div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:12px;">
          <strong style="font-size:15px;">2. رفع رد SMC (VLOOKUP تلقائي)</strong>
          ${
            localSmc
              ? `<span class="badge badge-ok num">${localSmc.rowCount.toLocaleString("en-US")} صف</span>`
              : `<span class="badge badge-neutral">غير مرفوع</span>`
          }
        </div>
        <input type="file" id="smcFileInput" accept=".xlsx,.xls,.csv" class="hidden" />
        ${
          localSmc
            ? `
          <div style="display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap;margin-bottom:12px;">
            <span class="ltr" style="font-size:13px;font-weight:600;color:var(--ink-secondary);">${esc(localSmc.fileName)}</span>
            <div style="display:flex;gap:6px;">
              <button class="btn btn-xs" id="btnSmcColumns">ربط الأعمدة</button>
              <button class="btn btn-xs" id="btnUploadSmc">تغيير الملف</button>
              <button class="btn btn-xs btn-danger-ghost" id="btnClearSmc">${ICONS.trash}</button>
            </div>
          </div>
          <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
            <span style="font-size:12.5px;color:var(--ink-muted);">مفتاح المطابقة:</span>
            <select class="select select-sm" id="vlookupKeySelect">
              <option value="auto"${vlookupKeyMode === "auto" ? " selected" : ""}>تلقائي (Login ← PRM ← Temp)</option>
              <option value="login"${vlookupKeyMode === "login" ? " selected" : ""}>Login فقط</option>
              <option value="prmId"${vlookupKeyMode === "prmId" ? " selected" : ""}>PRM ID فقط</option>
              <option value="tempId"${vlookupKeyMode === "tempId" ? " selected" : ""}>Temp ID فقط</option>
            </select>
          </div>
        `
            : `
          <div style="display:flex;align-items:center;gap:10px;flex-wrap:wrap;">
            <button class="btn btn-primary" id="btnUploadSmc">${ICONS.upload}<span>رفع شيت الإيميلات من SMC</span></button>
            <span style="font-size:12.5px;color:var(--ink-muted);">يتم دمج الإيميلات تلقائياً للمكرمين فقط</span>
          </div>
        `
        }
      </div>
    </div>

    ${
      winnersBase.length === 0
        ? `
      <div class="empty-box">
        <p class="empty-title">لا توجد بيانات مكرمين بعد</p>
        <p class="empty-sub">ارفع شيت الشهر أولاً أو أغلق أقسام التواصل لتظهر هنا القائمة النهائية.</p>
      </div>
    `
        : `
      <div class="kpi-grid" style="grid-template-columns:repeat(3,minmax(0,1fr));">
        <div class="kpi-card accent-purple">
          <span class="kpi-label">المكرمين النهائيين</span>
          <div class="kpi-value-row">
            <span class="kpi-value num">${joinedWinners.length.toLocaleString("en-US")}</span>
            <span class="kpi-sub">بعد استبعاد غير المختارين</span>
          </div>
        </div>
        <div class="kpi-card accent-ok">
          <span class="kpi-label">تم مطابقة الإيميل</span>
          <div class="kpi-value-row">
            <span class="kpi-value num">${matchedCount.toLocaleString("en-US")}</span>
            <span class="kpi-sub num">${joinedWinners.length ? Math.round((matchedCount / joinedWinners.length) * 100) : 0}%</span>
          </div>
        </div>
        <div class="kpi-card ${missingCount ? "accent-danger" : ""}">
          <span class="kpi-label">بدون إيميل</span>
          <div class="kpi-value-row">
            <span class="kpi-value num">${missingCount.toLocaleString("en-US")}</span>
            <span class="kpi-sub">${missingCount ? "يمكن التعديل مباشرة بالجدول" : "مكتمل"}</span>
          </div>
        </div>
      </div>

      <div class="toolbar">
        <div class="toolbar-group">
          <input
            type="search"
            class="input input-sm"
            id="vlookupSearchInput"
            placeholder="بحث بالاسم، Login، PRM ID، أو الإيميل..."
            value="${esc(vlookupSearch)}"
            style="min-width:240px;"
          />
          <select class="select select-sm" id="vlookupDeptSelect">
            <option value="all"${vlookupDeptFilter === "all" ? " selected" : ""}>كل الأقسام (${depts.length})</option>
            ${depts
              .map(
                (d) => `<option value="${esc(d)}"${vlookupDeptFilter === d ? " selected" : ""}>${esc(d)}</option>`
              )
              .join("")}
          </select>
          <select class="select select-sm" id="vlookupStatusSelect">
            <option value="all"${vlookupFilterStatus === "all" ? " selected" : ""}>الكل (${joinedWinners.length})</option>
            <option value="matched"${vlookupFilterStatus === "matched" ? " selected" : ""}>بإيميل (${matchedCount})</option>
            <option value="missing"${vlookupFilterStatus === "missing" ? " selected" : ""}>بدون إيميل (${missingCount})</option>
          </select>
        </div>

        <label style="display:inline-flex;align-items:center;gap:7px;font-size:13px;font-weight:600;cursor:pointer;">
          <input type="checkbox" class="cand-checkbox" id="vlookupCsrToggle" ${vlookupCsrOnly ? "checked" : ""} />
          <span>فلتر CSR فقط</span>
        </label>
      </div>

      <div class="table-wrap">
        <table class="data-table">
          <thead>
            <tr>
              <th class="col-center">Login</th>
              <th class="col-center">PRM ID</th>
              <th class="col-right">Employee Name</th>
              <th class="col-center">Email (primary corporate)</th>
              <th class="col-center">Email (secondary corporate)</th>
              <th class="col-right">Department / LOB</th>
              <th class="col-center">on site</th>
              <th class="col-center">المصدر</th>
            </tr>
          </thead>
          <tbody>
            ${pageRows
              .map(
                (r) => `
              <tr>
                <td class="col-center num" style="font-weight:600;">${esc(r.login || "-")}</td>
                <td class="col-center num">${esc(r.prmId || "-")}</td>
                <td class="col-right" style="font-weight:600;">${esc(r.employeeName)}</td>
                <td class="col-center">
                  <input
                    type="text"
                    class="inline-edit-input v-edit-primary"
                    data-emp-key="${esc(r.empKey)}"
                    value="${esc(r.emailPrimary || "")}"
                    placeholder="— بدون إيميل —"
                  />
                </td>
                <td class="col-center">
                  <input
                    type="text"
                    class="inline-edit-input v-edit-secondary"
                    data-emp-key="${esc(r.empKey)}"
                    value="${esc(r.emailSecondary || "")}"
                    placeholder=""
                  />
                </td>
                <td class="col-right ltr">${esc(r.accountTitle)}</td>
                <td class="col-center">
                  <select class="select select-sm v-edit-onsite ltr" data-emp-key="${esc(r.empKey)}">
                    <option value="1"${String(r.onSite) === "1" ? " selected" : ""}>1</option>
                    <option value="0"${String(r.onSite) === "0" ? " selected" : ""}>0</option>
                  </select>
                </td>
                <td class="col-center">
                  ${
                    r.sourceType === "conflict"
                      ? `<span class="badge badge-purple">SPOC</span>`
                      : `<span class="badge badge-ok">مباشر</span>`
                  }
                </td>
              </tr>
            `
              )
              .join("")}
          </tbody>
        </table>

        <div class="pagination-bar">
          <span>عرض <strong class="num">${filtered.length ? startIdx + 1 : 0}–${Math.min(startIdx + PAGE_SIZE, filtered.length)}</strong> من <strong class="num">${filtered.length.toLocaleString("en-US")}</strong></span>
          <div style="display:flex;gap:6px;align-items:center;">
            <button class="btn btn-xs" id="btnPrevPage" ${safePage <= 1 ? "disabled" : ""}>السابق</button>
            <span class="num">${safePage} / ${totalPages}</span>
            <button class="btn btn-xs" id="btnNextPage" ${safePage >= totalPages ? "disabled" : ""}>التالي</button>
          </div>
        </div>
      </div>
    `
    }
  `;

  bindVlookupEvents(container, filtered, safePage, totalPages);
}

function bindVlookupEvents(container, filteredRows, currentPage, totalPages) {
  container.querySelector("#btnJumpOutreach")?.addEventListener("click", () => {
    store.setState({ route: "outreach", selectedOwner: null });
  });

  container.querySelectorAll("[data-smc-scope]").forEach((btn) => {
    btn.addEventListener("click", () => {
      smcExportScope = btn.dataset.smcScope;
      renderVlookupView(container);
    });
  });

  container.querySelector("#btnDownloadSmcRequest")?.addEventListener("click", () => {
    const rows = smcExportScope === "all" ? store.state.localRaw?.rows || [] : store.getFinalWinners();
    if (!rows.length) return;
    const label = store.state.localRaw?.cycleMeta?.monthLabel || store.state.cloudCycle?.monthLabel || "Month";
    exportToolTemplateExcel(rows, `WE_SMC_Email_Request_${label}.xlsx`, true);
    showToast(`تم تصدير شيت طلب الإيميلات (${rows.length} صف)`, "ok");
  });

  const smcInput = container.querySelector("#smcFileInput");
  container.querySelector("#btnUploadSmc")?.addEventListener("click", () => smcInput?.click());
  smcInput?.addEventListener("change", async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      showToast("جاري قراءة شيت SMC وتشغيل VLOOKUP...");
      const smcData = await parseSmcEmailExcel(file);
      await store.saveSmcDataset(smcData);
      showToast(`تم ربط شيت SMC (${smcData.rowCount.toLocaleString("en-US")} صف)`, "ok");
    } catch (err) {
      showToast(err.message || "خطأ في قراءة شيت SMC", "danger");
    }
  });

  container.querySelector("#btnClearSmc")?.addEventListener("click", async () => {
    await store.clearSmcDataset();
    showToast("تمت إزالة شيت SMC");
  });

  container.querySelector("#btnSmcColumns")?.addEventListener("click", () => {
    const smc = store.state.localSmc;
    if (!smc) return;
    const opts = (selected) =>
      `<option value="-1"${selected === -1 ? " selected" : ""}>— غير مستخدم —</option>` +
      smc.headers
        .map((h, i) => `<option value="${i}"${selected === i ? " selected" : ""}>${esc(h || `Col ${i + 1}`)}</option>`)
        .join("");

    openModal({
      title: "تعديل ربط أعمدة شيت SMC",
      bodyHtml: `
        <div class="form-grid">
          <div class="form-field"><label class="form-label">عمود Login</label><select class="select" id="mapLogin">${opts(smc.mapping.login)}</select></div>
          <div class="form-field"><label class="form-label">عمود PRM ID</label><select class="select" id="mapPrm">${opts(smc.mapping.prmId)}</select></div>
          <div class="form-field"><label class="form-label">عمود Temp ID</label><select class="select" id="mapTemp">${opts(smc.mapping.tempId)}</select></div>
          <div class="form-field"><label class="form-label">عمود on site</label><select class="select" id="mapOnSite">${opts(smc.mapping.onSite)}</select></div>
          <div class="form-field full"><label class="form-label">Email (primary corporate)</label><select class="select" id="mapMail1">${opts(smc.mapping.emailPrimary)}</select></div>
          <div class="form-field full"><label class="form-label">Email (secondary corporate)</label><select class="select" id="mapMail2">${opts(smc.mapping.emailSecondary)}</select></div>
        </div>
      `,
      footerHtml: `
        <button class="btn" id="cancelMapBtn">إلغاء</button>
        <button class="btn btn-primary" id="saveMapBtn">تطبيق VLOOKUP</button>
      `,
      onMount: (dialog, close) => {
        dialog.querySelector("#cancelMapBtn").onclick = close;
        dialog.querySelector("#saveMapBtn").onclick = async () => {
          const nextSmc = {
            ...smc,
            mapping: {
              ...smc.mapping,
              login: Number(dialog.querySelector("#mapLogin").value),
              prmId: Number(dialog.querySelector("#mapPrm").value),
              tempId: Number(dialog.querySelector("#mapTemp").value),
              onSite: Number(dialog.querySelector("#mapOnSite").value),
              emailPrimary: Number(dialog.querySelector("#mapMail1").value),
              emailSecondary: Number(dialog.querySelector("#mapMail2").value),
            },
          };
          close();
          await store.saveSmcDataset(nextSmc);
          showToast("تم تحديث ربط الأعمدة", "ok");
        };
      },
    });
  });

  container.querySelector("#vlookupKeySelect")?.addEventListener("change", (e) => {
    store.setState({ vlookupKeyMode: e.target.value, vlookupPage: 1 });
  });

  const searchInp = container.querySelector("#vlookupSearchInput");
  searchInp?.addEventListener("input", (e) => {
    const pos = e.target.selectionStart;
    store.setState({ vlookupSearch: e.target.value, vlookupPage: 1 });
    const next = document.querySelector("#vlookupSearchInput");
    if (next) {
      next.focus();
      next.setSelectionRange(pos, pos);
    }
  });

  container.querySelector("#vlookupDeptSelect")?.addEventListener("change", (e) => {
    store.setState({ vlookupDeptFilter: e.target.value, vlookupPage: 1 });
  });

  container.querySelector("#vlookupStatusSelect")?.addEventListener("change", (e) => {
    store.setState({ vlookupFilterStatus: e.target.value, vlookupPage: 1 });
  });

  container.querySelector("#vlookupCsrToggle")?.addEventListener("change", (e) => {
    store.setState({ vlookupCsrOnly: e.target.checked, vlookupPage: 1 });
  });

  // Inline email & on-site edits
  container.querySelectorAll(".v-edit-primary").forEach((inp) => {
    inp.addEventListener("change", () => {
      store.updateManualOverride(inp.dataset.empKey, { emailPrimary: inp.value.trim() });
    });
  });
  container.querySelectorAll(".v-edit-secondary").forEach((inp) => {
    inp.addEventListener("change", () => {
      store.updateManualOverride(inp.dataset.empKey, { emailSecondary: inp.value.trim() });
    });
  });
  container.querySelectorAll(".v-edit-onsite").forEach((sel) => {
    sel.addEventListener("change", () => {
      store.updateManualOverride(sel.dataset.empKey, { onSite: sel.value });
    });
  });

  container.querySelector("#btnPrevPage")?.addEventListener("click", () => {
    if (currentPage > 1) store.setState({ vlookupPage: currentPage - 1 });
  });
  container.querySelector("#btnNextPage")?.addEventListener("click", () => {
    if (currentPage < totalPages) store.setState({ vlookupPage: currentPage + 1 });
  });

  // Exports
  container.querySelector("#btnExportToolFinal")?.addEventListener("click", () => {
    if (!filteredRows.length) return;
    const label = store.state.localRaw?.cycleMeta?.monthLabel || store.state.cloudCycle?.monthLabel || "Final";
    exportToolTemplateExcel(filteredRows, `WE_Final_Recognition_Tool_${label}.xlsx`, false);
    showToast(`تم تصدير شيت الـ Tool النهائي (${filteredRows.length} مكرم)`, "ok");
  });

  container.querySelector("#btnExportReportFinal")?.addEventListener("click", () => {
    if (!filteredRows.length) return;
    const label = store.state.localRaw?.cycleMeta?.monthLabel || store.state.cloudCycle?.monthLabel || "Final";
    exportFinalReportingExcel(filteredRows, `WE_Final_Winners_Report_${label}.xlsx`, label);
    showToast(`تم تصدير الشيت النهائي (${filteredRows.length} مكرم)`, "ok");
  });
}
