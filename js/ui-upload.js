// WE Engagement — Page 1: Monthly Sheet Upload & Minimal Direct-to-Outreach Cards

import { TASK_STATUS } from "./config.js";
import { store } from "./store.js";
import {
  parseRawReportingExcel,
  exportDuplicatedWorkbook,
  exportFinalReportingExcel,
  normalizeKey,
} from "./excel-service.js";
import { ICONS, esc, showToast, openModal } from "./ui-helpers.js";

export function renderUploadView(container) {
  const { localRaw, cloudCycle, tasks, teamMembers, uploadTab, uploadSearch, uploadOwnerFilter, uploadStatusFilter } =
    store.state;

  const activeMeta = localRaw?.cycleMeta || cloudCycle;
  const hasData = Boolean(activeMeta || tasks.length);

  if (!hasData) {
    container.innerHTML = `
      <div class="page-head">
        <h1 class="page-title">شيت الشهر</h1>
      </div>

      <div class="dropzone" id="rawDropzone">
        <input type="file" id="rawFileInput" accept=".xlsx,.xls,.csv" class="hidden" />
        <div class="dropzone-icon">${ICONS.upload}</div>
        <div class="dropzone-title">ارفع شيت الـ Reporting الخام <span class="ltr">(.xlsx)</span></div>
        <div class="dropzone-sub">يتم فرز الأقسام الجاهزة ومهام التواصل ومزامنتها تلقائياً مع الفريق</div>
      </div>
    `;
    bindDropzone(container);
    return;
  }

  const totalRows = activeMeta?.totalRows ?? tasks.reduce((s, t) => s + (t.candidateCount || 0), 0);
  const cleanDepts = localRaw?.cleanDepartments || [];
  const cleanDeptCount = activeMeta?.cleanDepartmentCount ?? cleanDepts.length;
  const cleanEmpCount = activeMeta?.cleanEmployeeCount ?? 0;
  const conflictCount = tasks.length;
  const completedCount = tasks.filter((t) => t.status === TASK_STATUS.COMPLETED).length;
  const waitingCount = tasks.filter((t) => t.status === TASK_STATUS.WAITING).length;
  const progressPct = conflictCount ? Math.round((completedCount / conflictCount) * 100) : 100;
  const totalQuotaNeeded = tasks.reduce((s, t) => s + (t.quota || 0), 0);

  const searchLower = normalizeKey(uploadSearch);

  const filteredConflicts = tasks.filter((t) => {
    const owner = store.getTaskOwner(t);
    if (uploadOwnerFilter === "__unassigned__" && owner) return false;
    if (uploadOwnerFilter !== "all" && uploadOwnerFilter !== "__unassigned__" && owner !== uploadOwnerFilter) {
      return false;
    }
    if (uploadStatusFilter !== "all" && t.status !== uploadStatusFilter) return false;
    if (searchLower) {
      const hay = [
        t.accountTitle,
        t.manager,
        owner,
        ...(t.candidates || []).map((c) => `${c.employeeName} ${c.login} ${c.prmId}`),
      ]
        .join(" ")
        .toLowerCase();
      if (!hay.includes(searchLower)) return false;
    }
    return true;
  });

  const filteredClean = cleanDepts.filter((d) => {
    if (!searchLower) return true;
    return `${d.accountTitle} ${d.manager} ${d.site}`.toLowerCase().includes(searchLower);
  });

  const ownerOptions = [
    `<option value="all"${uploadOwnerFilter === "all" ? " selected" : ""}>كل المسؤولين</option>`,
    ...teamMembers.map(
      (m) => `<option value="${esc(m)}"${uploadOwnerFilter === m ? " selected" : ""}>${esc(m)}</option>`
    ),
    `<option value="__unassigned__"${uploadOwnerFilter === "__unassigned__" ? " selected" : ""}>غير معيّن</option>`,
  ].join("");

  container.innerHTML = `
    <div class="page-head">
      <h1 class="page-title">شيت الشهر</h1>
      <div class="head-actions">
        <input type="file" id="rawFileInput" accept=".xlsx,.xls,.csv" class="hidden" />
        <button class="btn" id="btnUploadNew">${ICONS.upload}<span>رفع شيت جديد</span></button>
        <button class="btn" id="btnSyncCloud">${ICONS.cloud}<span>مزامنة للفريق</span></button>
        ${
          localRaw
            ? `<button class="btn" id="btnExportDup">${ICONS.download}<span>شيت Duplicated</span></button>`
            : ""
        }
        <button class="btn btn-primary" id="btnGoOutreach">${ICONS.users}<span>فتح التواصل</span></button>
      </div>
    </div>

    <div class="kpi-grid">
      <div class="kpi-card">
        <span class="kpi-label">إجمالي الموظفين</span>
        <div class="kpi-value-row">
          <span class="kpi-value num">${totalRows.toLocaleString("en-US")}</span>
          <span class="kpi-sub">${activeMeta?.totalDepartments ?? cleanDeptCount + conflictCount} قسم</span>
        </div>
      </div>
      <div class="kpi-card accent-ok">
        <span class="kpi-label">أقسام جاهزة مباشرة</span>
        <div class="kpi-value-row">
          <span class="kpi-value num">${cleanDeptCount}</span>
          <span class="kpi-sub num">${cleanEmpCount.toLocaleString("en-US")} موظف</span>
        </div>
      </div>
      <div class="kpi-card accent-danger">
        <span class="kpi-label">أقسام تحتاج تواصل</span>
        <div class="kpi-value-row">
          <span class="kpi-value num">${conflictCount}</span>
          <span class="kpi-sub">المطلوب <span class="num">${totalQuotaNeeded}</span></span>
        </div>
      </div>
      <div class="kpi-card accent-purple">
        <span class="kpi-label">نسبة الحسم</span>
        <div class="kpi-value-row">
          <span class="kpi-value num">${progressPct}%</span>
          <span class="kpi-sub"><span class="num ltr">${completedCount} / ${conflictCount}</span>${waitingCount ? ` • ${waitingCount} انتظار` : ""}</span>
        </div>
      </div>
    </div>

    <div class="file-bar">
      <div class="file-bar-info">
        <div class="file-icon-box">${ICONS.file}</div>
        <div>
          <div style="font-weight:600;" class="ltr">${esc(activeMeta?.fileName || "دورة نشطة")}</div>
          <div style="font-size:12px;color:var(--ink-muted);">
            الشهر: <strong class="ltr">${esc(activeMeta?.monthLabel || "-")}</strong>
          </div>
        </div>
      </div>
      <div class="head-actions">
        <button class="btn btn-sm" id="btnExportWinnersQuick">${ICONS.download}<span>الشيت النهائي (${store.getFinalWinners().length})</span></button>
        <button class="btn btn-sm btn-danger-ghost" id="btnClearCycle">${ICONS.trash}<span>مسح الدورة</span></button>
      </div>
    </div>

    <div class="toolbar">
      <div class="seg-tabs">
        <button class="seg-tab${uploadTab === "conflicts" ? " active" : ""}" data-tab="conflicts">
          أقسام تحتاج تواصل <span class="badge badge-danger num">${conflictCount}</span>
        </button>
        <button class="seg-tab${uploadTab === "clean" ? " active" : ""}" data-tab="clean">
          الأقسام الجاهزة <span class="badge badge-ok num">${cleanDeptCount}</span>
        </button>
      </div>

      <div class="toolbar-group">
        <input
          type="search"
          class="input input-sm"
          id="uploadSearchInput"
          placeholder="بحث بالقسم أو موظف..."
          value="${esc(uploadSearch)}"
          style="min-width:210px;"
        />
        ${
          uploadTab === "conflicts"
            ? `
          <select class="select select-sm" id="uploadOwnerSelect">${ownerOptions}</select>
          <select class="select select-sm" id="uploadStatusSelect">
            <option value="all"${uploadStatusFilter === "all" ? " selected" : ""}>كل الحالات</option>
            <option value="${TASK_STATUS.PENDING}"${uploadStatusFilter === TASK_STATUS.PENDING ? " selected" : ""}>لم يبدأ</option>
            <option value="${TASK_STATUS.WAITING}"${uploadStatusFilter === TASK_STATUS.WAITING ? " selected" : ""}>بانتظار الرد</option>
            <option value="${TASK_STATUS.COMPLETED}"${uploadStatusFilter === TASK_STATUS.COMPLETED ? " selected" : ""}>تم الحسم</option>
          </select>
        `
            : ""
        }
      </div>
    </div>

    ${
      uploadTab === "conflicts"
        ? renderConflictCards(filteredConflicts)
        : renderCleanTable(filteredClean, Boolean(localRaw))
    }
  `;

  bindUploadEvents(container);
}

// Clean minimal cards: Department Name + Candidates vs Quota + Owner tag -> Click opens Outreach directly!
function renderConflictCards(list) {
  if (!list.length) {
    return `
      <div class="empty-box">
        <p class="empty-title">لا توجد أقسام مطابقة</p>
      </div>
    `;
  }

  return `
    <div class="cards-grid">
      ${list
        .map((task) => {
          const owner = store.getTaskOwner(task);
          const selectedCount = (task.selectedKeys || []).length;
          const isDone = task.status === TASK_STATUS.COMPLETED;
          const isWaiting = task.status === TASK_STATUS.WAITING;

          const statusBadge = isDone
            ? `<span class="badge badge-ok">تم الحسم (${selectedCount}/${task.quota})</span>`
            : isWaiting
            ? `<span class="badge badge-warn">بانتظار الرد</span>`
            : `<span class="badge badge-danger">مطلوب تواصل</span>`;

          return `
            <div class="dept-card${isDone ? " is-completed" : isWaiting ? " is-waiting" : ""}" data-direct-task="${esc(task.id)}">
              <div class="dept-card-top">
                <div class="dept-name ltr">${esc(task.accountTitle)}</div>
                ${statusBadge}
              </div>

              <div class="dept-ratio-row">
                <div class="ratio-box">
                  <span class="ratio-box-lbl">الموجودين</span>
                  <span class="ratio-box-val">${task.candidateCount}</span>
                </div>
                <div class="ratio-box ${isDone ? "ok" : "highlight"}">
                  <span class="ratio-box-lbl">المطلوب</span>
                  <span class="ratio-box-val">${task.quota}</span>
                </div>
              </div>

              <div class="dept-card-foot">
                <span>${owner ? esc(owner) : `<span style="color:var(--status-warn);">غير معيّن بالدليل</span>`}</span>
                <span class="dept-card-arrow">تواصل ${ICONS.chevronLeft}</span>
              </div>
            </div>
          `;
        })
        .join("")}
    </div>
  `;
}

function renderCleanTable(list, hasLocalRaw) {
  if (!hasLocalRaw) {
    return `
      <div class="empty-box">
        <p class="empty-title">الشيت الخام غير مرفوع على هذا الجهاز</p>
      </div>
    `;
  }
  if (!list.length) {
    return `
      <div class="empty-box">
        <p class="empty-title">لا توجد أقسام جاهزة مطابقة</p>
      </div>
    `;
  }

  return `
    <div class="table-wrap">
      <table class="data-table">
        <thead>
          <tr>
            <th class="col-right">القسم (Account_Title)</th>
            <th class="col-right">المدير (Manager)</th>
            <th class="col-center">الموقع (Site)</th>
            <th class="col-center">Active HC</th>
            <th class="col-center">Actual 2%</th>
            <th class="col-center">المرشحين</th>
            <th class="col-center">الحالة</th>
          </tr>
        </thead>
        <tbody>
          ${list
            .map(
              (d) => `
            <tr>
              <td class="col-right ltr" style="font-weight:600;">${esc(d.accountTitle)}</td>
              <td class="col-right">${esc(d.manager || "-")}</td>
              <td class="col-center ltr">${esc(d.site || "-")}</td>
              <td class="col-center num">${d.activeHC || "-"}</td>
              <td class="col-center num">${d.quota}</td>
              <td class="col-center num">${d.candidateCount}</td>
              <td class="col-center"><span class="badge badge-ok">جاهز</span></td>
            </tr>
          `
            )
            .join("")}
        </tbody>
      </table>
    </div>
  `;
}

function bindDropzone(container) {
  const dz = container.querySelector("#rawDropzone");
  const input = container.querySelector("#rawFileInput");
  if (!dz || !input) return;

  dz.addEventListener("click", () => input.click());
  dz.addEventListener("dragover", (e) => {
    e.preventDefault();
    dz.classList.add("dragover");
  });
  dz.addEventListener("dragleave", () => dz.classList.remove("dragover"));
  dz.addEventListener("drop", (e) => {
    e.preventDefault();
    dz.classList.remove("dragover");
    const file = e.dataTransfer?.files?.[0];
    if (file) handleRawFile(file);
  });
  input.addEventListener("change", (e) => {
    const file = e.target.files?.[0];
    if (file) handleRawFile(file);
  });
}

async function handleRawFile(file) {
  try {
    showToast("جاري تحليل الشيت...");
    const parsed = await parseRawReportingExcel(file, store.state.spocs);
    const syncRes = await store.ingestRawDataset(parsed, true);
    const msg = syncRes.synced
      ? `تم تحليل ${parsed.cycleMeta.totalRows.toLocaleString("en-US")} صف ومزامنة ${parsed.conflictTasks.length} قسم`
      : `تم تحليل ${parsed.cycleMeta.totalRows.toLocaleString("en-US")} صف`;
    showToast(msg, "ok");
  } catch (err) {
    console.error(err);
    showToast(err.message || "حدث خطأ أثناء قراءة الملف", "danger");
  }
}

function bindUploadEvents(container) {
  const input = container.querySelector("#rawFileInput");
  container.querySelector("#btnUploadNew")?.addEventListener("click", () => input?.click());
  input?.addEventListener("change", (e) => {
    const file = e.target.files?.[0];
    if (file) handleRawFile(file);
  });

  container.querySelector("#btnSyncCloud")?.addEventListener("click", async () => {
    const res = await store.resyncCurrentTasksToCloud();
    if (res.synced) {
      showToast("تمت مزامنة المهام للفريق على Firebase", "ok");
    } else if (res.errorCode === "permission-denied") {
      showToast("محتاج تنشر قواعد Firestore Rules في Firebase Console", "danger");
    } else {
      showToast("تعذرت المزامنة — تأكد من الاتصال وصلاحيات Firebase", "danger");
    }
  });

  container.querySelector("#btnGoOutreach")?.addEventListener("click", () => {
    window.location.hash = "#/outreach";
    store.setState({ route: "outreach", selectedOwner: null, selectedTaskId: null });
  });

  container.querySelector("#btnExportDup")?.addEventListener("click", () => {
    const { localRaw, tasks } = store.state;
    if (!localRaw) return;
    exportDuplicatedWorkbook(
      localRaw.rows,
      tasks,
      `WE_Duplicated_${localRaw.cycleMeta.monthLabel || "Report"}.xlsx`,
      localRaw.cycleMeta.monthLabel
    );
    showToast("تم تحميل شيت Duplicated", "ok");
  });

  container.querySelector("#btnExportWinnersQuick")?.addEventListener("click", () => {
    const winners = store.getFinalWinners();
    if (!winners.length) {
      showToast("لا يوجد موظفين جاهزين للتصدير حالياً", "danger");
      return;
    }
    const label = store.state.localRaw?.cycleMeta?.monthLabel || store.state.cloudCycle?.monthLabel || "Final";
    exportFinalReportingExcel(winners, `WE_Final_Winners_${label}.xlsx`, label);
    showToast(`تم تصدير ${winners.length} موظف`, "ok");
  });

  container.querySelector("#btnClearCycle")?.addEventListener("click", () => {
    openModal({
      title: "مسح الدورة الحالية",
      bodyHtml: `<p style="margin:0;color:var(--ink-secondary);">سيتم مسح الشيت الحالي ومهام التواصل لبدء شهر جديد. دليل الـ SPOC سيبقى محفوظاً.</p>`,
      footerHtml: `
        <button class="btn" id="cancelClearBtn">إلغاء</button>
        <button class="btn btn-primary" style="background:var(--status-danger);border-color:var(--status-danger);" id="confirmClearBtn">مسح الدورة</button>
      `,
      onMount: (dialog, close) => {
        dialog.querySelector("#cancelClearBtn").onclick = close;
        dialog.querySelector("#confirmClearBtn").onclick = async () => {
          close();
          await store.clearRawAndCycle();
          showToast("تم مسح الدورة الحالية", "ok");
        };
      },
    });
  });

  container.querySelectorAll(".seg-tab").forEach((btn) => {
    btn.addEventListener("click", () => {
      store.setState({ uploadTab: btn.dataset.tab });
    });
  });

  const searchInput = container.querySelector("#uploadSearchInput");
  searchInput?.addEventListener("input", (e) => {
    const pos = e.target.selectionStart;
    store.setState({ uploadSearch: e.target.value });
    const next = document.querySelector("#uploadSearchInput");
    if (next) {
      next.focus();
      next.setSelectionRange(pos, pos);
    }
  });

  container.querySelector("#uploadOwnerSelect")?.addEventListener("change", (e) => {
    store.setState({ uploadOwnerFilter: e.target.value });
  });

  container.querySelector("#uploadStatusSelect")?.addEventListener("change", (e) => {
    store.setState({ uploadStatusFilter: e.target.value });
  });

  // Clicking ANY conflict card opens directly into that department's Outreach workspace!
  container.querySelectorAll("[data-direct-task]").forEach((card) => {
    card.addEventListener("click", () => {
      const task = store.state.tasks.find((t) => t.id === card.dataset.directTask);
      if (task) store.openTaskInOutreach(task);
    });
  });
}
