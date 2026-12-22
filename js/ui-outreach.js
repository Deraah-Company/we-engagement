// WE Engagement — Page 2: Team Outreach (3-Level Clean Flow + Clickable Glowing Rows)
// Level 1: Owner Cards -> Level 2: Member's Department Cards -> Level 3: Focused Department Workspace

import { TASK_STATUS } from "./config.js";
import { store } from "./store.js";
import {
  ICONS,
  esc,
  getInitials,
  formatPhoneForWhatsApp,
  buildOutreachMessage,
  copyToClipboard,
  channelLabel,
  showToast,
  openModal,
} from "./ui-helpers.js";

const draftSelections = new Map();
const draftNotes = new Map();
const cardCandidateSearch = new Map();
let ownerSubTab = "open"; // open | completed

function getDraftSet(task) {
  if (!draftSelections.has(task.id)) {
    draftSelections.set(task.id, new Set(task.selectedKeys || []));
  }
  return draftSelections.get(task.id);
}

function getDraftNote(task) {
  if (!draftNotes.has(task.id)) {
    draftNotes.set(task.id, task.note || "");
  }
  return draftNotes.get(task.id);
}

export function renderOutreachView(container) {
  const { tasks, selectedOwner, selectedTaskId, outreachShowCompleted } = store.state;

  if (!tasks.length) {
    container.innerHTML = `
      <div class="page-head">
        <h1 class="page-title">التواصل</h1>
      </div>
      <div class="empty-box">
        <p class="empty-title">لا توجد مهام تواصل نشطة حالياً</p>
        <p class="empty-sub">ارفع شيت الشهر من صفحة "شيت الشهر" لتظهر هنا كروت الفريق والأقسام.</p>
        <button class="btn btn-primary" id="btnEmptyGoUpload">${ICONS.upload}<span>رفع شيت الشهر</span></button>
      </div>
    `;
    container.querySelector("#btnEmptyGoUpload")?.addEventListener("click", () => {
      window.location.hash = "#/upload";
      store.setState({ route: "upload" });
    });
    return;
  }

  const summaries = store.getOwnerSummaries();

  // Level 3: Single Focused Department Workspace
  if (selectedTaskId) {
    const task = tasks.find((t) => t.id === selectedTaskId);
    if (task) {
      const ownerKey = selectedOwner || store.getTaskOwner(task) || "__unassigned__";
      const ownerObj = summaries.find((o) => o.key === ownerKey);
      renderSingleTaskWorkspace(container, task, ownerObj);
      return;
    }
    store.setState({ selectedTaskId: null });
    return;
  }

  // Level 2: Selected Owner's Department Cards Grid
  if (selectedOwner) {
    const ownerObj = summaries.find((o) => o.key === selectedOwner);
    if (!ownerObj) {
      store.setState({ selectedOwner: null });
      return;
    }
    renderOwnerDepartmentsGrid(container, ownerObj);
    return;
  }

  // Level 1: Team Members Cards Grid
  const totalConflicts = tasks.length;
  const totalOpen = tasks.filter((t) => t.status !== TASK_STATUS.COMPLETED).length;
  const visibleOwners = outreachShowCompleted
    ? summaries
    : summaries.filter((o) => o.openCount > 0);

  container.innerHTML = `
    <div class="page-head">
      <div>
        <h1 class="page-title">التواصل</h1>
        <div class="page-meta-sub">
          متبقي <strong class="num">${totalOpen}</strong> من أصل <strong class="num">${totalConflicts}</strong> قسم
        </div>
      </div>
      <div class="head-actions">
        <div class="seg-tabs">
          <button class="seg-tab${!outreachShowCompleted ? " active" : ""}" id="btnShowActiveOwners">المتبقي فقط</button>
          <button class="seg-tab${outreachShowCompleted ? " active" : ""}" id="btnShowAllOwners">الكل (${summaries.length})</button>
        </div>
      </div>
    </div>

    ${
      visibleOwners.length === 0
        ? `
      <div class="empty-box">
        <div style="width:48px;height:48px;border-radius:12px;background:var(--status-ok-bg);color:var(--status-ok);display:flex;align-items:center;justify-content:center;margin:0 auto 14px;">
          ${ICONS.check}
        </div>
        <p class="empty-title">تم إغلاق جميع أقسام التواصل بالكامل</p>
        <p class="empty-sub">القائمة النهائية جاهزة الآن في صفحة الإيميلات والـ VLOOKUP.</p>
        <div style="display:flex;gap:10px;justify-content:center;flex-wrap:wrap;">
          <button class="btn btn-primary" id="btnAllDoneGoVlookup">${ICONS.table}<span>الذهاب للإيميلات والتصدير</span></button>
          <button class="btn" id="btnAllDoneShowCompleted">مراجعة المكتملين</button>
        </div>
      </div>
    `
        : `
      <div class="owner-grid">
        ${visibleOwners
          .map((o) => {
            const pct = o.total ? Math.round((o.completed.length / o.total) * 100) : 100;
            const isAllDone = o.openCount === 0;
            const previewDepts = (isAllDone ? o.completed : o.openTasks).slice(0, 5);
            const extraCount = (isAllDone ? o.completed.length : o.openTasks.length) - previewDepts.length;

            return `
              <div class="owner-card${o.isUnassigned ? " unassigned" : ""}" data-owner-key="${esc(o.key)}">
                <div class="owner-head">
                  <div class="owner-identity">
                    <div class="owner-avatar">${esc(getInitials(o.name))}</div>
                    <div>
                      <div class="owner-name">${esc(o.name)}</div>
                      <div style="font-size:12px;color:var(--ink-muted);">
                        ${
                          isAllDone
                            ? `<span style="color:var(--status-ok);font-weight:600;">مكتمل بالكامل</span>`
                            : `مطلوب اختيار <span class="num">${o.remainingSpots}</span> موظف${o.waiting.length ? ` • ${o.waiting.length} انتظار` : ""}`
                        }
                      </div>
                    </div>
                  </div>
                  <div class="owner-count-pill">
                    <div class="owner-count-num">${o.openCount}</div>
                    <div class="owner-count-lbl">${isAllDone ? "مغلق" : "أقسام"}</div>
                  </div>
                </div>

                <div class="chip-list">
                  ${previewDepts
                    .map((t) => `<span class="dept-chip ltr">${esc(t.accountTitle)}</span>`)
                    .join("")}
                  ${extraCount > 0 ? `<span class="dept-chip">+${extraCount}</span>` : ""}
                </div>

                <div>
                  <div style="display:flex;justify-content:space-between;font-size:11.5px;color:var(--ink-muted);margin-bottom:5px;">
                    <span>الإنجاز</span>
                    <span class="num ltr">${o.completed.length} / ${o.total}</span>
                  </div>
                  <div class="progress-track">
                    <div class="progress-fill" style="width:${pct}%;"></div>
                  </div>
                </div>
              </div>
            `;
          })
          .join("")}
      </div>
    `
    }
  `;

  container.querySelector("#btnShowActiveOwners")?.addEventListener("click", () => {
    store.setState({ outreachShowCompleted: false });
  });
  container.querySelector("#btnShowAllOwners")?.addEventListener("click", () => {
    store.setState({ outreachShowCompleted: true });
  });
  container.querySelector("#btnAllDoneGoVlookup")?.addEventListener("click", () => {
    window.location.hash = "#/vlookup";
    store.setState({ route: "vlookup" });
  });
  container.querySelector("#btnAllDoneShowCompleted")?.addEventListener("click", () => {
    store.setState({ outreachShowCompleted: true });
  });

  container.querySelectorAll(".owner-card").forEach((card) => {
    card.addEventListener("click", () => {
      ownerSubTab = "open";
      store.setState({ selectedOwner: card.dataset.ownerKey, selectedTaskId: null });
    });
  });
}

// ============================================================
// LEVEL 2: MEMBER'S ORGANIZED DEPARTMENT CARDS GRID
// ============================================================
function renderOwnerDepartmentsGrid(container, ownerObj) {
  const openTasks = ownerObj.openTasks;
  const completedTasks = ownerObj.completed;
  const list = ownerSubTab === "completed" ? completedTasks : openTasks;

  container.innerHTML = `
    <div class="page-head">
      <div style="display:flex;align-items:center;gap:12px;flex-wrap:wrap;">
        <button class="btn btn-sm" id="btnBackOwners">${ICONS.arrowRight}<span>الفريق</span></button>
        <div>
          <h1 class="page-title">${esc(ownerObj.name)}</h1>
          <div class="page-meta-sub">
            متبقي <strong class="num">${openTasks.length}</strong> أقسام • مغلق <strong class="num">${completedTasks.length}</strong> من <strong class="num">${ownerObj.total}</strong>
          </div>
        </div>
      </div>

      <div class="seg-tabs">
        <button class="seg-tab${ownerSubTab === "open" ? " active" : ""}" id="btnTabOpenTasks">
          المتبقي <span class="badge ${openTasks.length ? "badge-danger" : "badge-ok"} num">${openTasks.length}</span>
        </button>
        <button class="seg-tab${ownerSubTab === "completed" ? " active" : ""}" id="btnTabDoneTasks">
          المغلق <span class="badge badge-ok num">${completedTasks.length}</span>
        </button>
      </div>
    </div>

    ${
      list.length === 0
        ? `
      <div class="empty-box">
        <p class="empty-title">${ownerSubTab === "open" ? "لا توجد أقسام متبقية — تم إغلاق كل مهامك" : "لا توجد أقسام مغلقة بعد"}</p>
        <button class="btn btn-primary" id="btnEmptyBack">${ICONS.arrowRight}<span>العودة لقائمة الفريق</span></button>
      </div>
    `
        : `
      <div class="cards-grid">
        ${list
          .map((task) => {
            const spoc = store.resolveSpocForTask(task);
            const isDone = task.status === TASK_STATUS.COMPLETED;
            const isWaiting = task.status === TASK_STATUS.WAITING;
            const selectedCount = (task.selectedKeys || []).length;

            const badge = isDone
              ? `<span class="badge badge-ok">تم الحسم (${selectedCount}/${task.quota})</span>`
              : isWaiting
              ? `<span class="badge badge-warn">بانتظار الرد</span>`
              : `<span class="badge badge-danger">مطلوب تواصل</span>`;

            return `
              <div class="dept-card${isDone ? " is-completed" : isWaiting ? " is-waiting" : ""}" data-open-task="${esc(task.id)}">
                <div class="dept-card-top">
                  <div class="dept-name ltr">${esc(task.accountTitle)}</div>
                  ${badge}
                </div>

                <div class="dept-ratio-row">
                  <div class="ratio-box">
                    <span class="ratio-box-lbl">المتساويين</span>
                    <span class="ratio-box-val">${task.candidateCount}</span>
                  </div>
                  <div class="ratio-box ${isDone ? "ok" : "highlight"}">
                    <span class="ratio-box-lbl">المطلوب اختياره</span>
                    <span class="ratio-box-val">${task.quota}</span>
                  </div>
                </div>

                <div class="dept-card-foot">
                  <span>${spoc ? esc(spoc.spocName) : "بدون SPOC"}${spoc?.preferredChannel ? ` • ${channelLabel(spoc.preferredChannel)}` : ""}</span>
                  <span class="dept-card-arrow">فتح القسم ${ICONS.chevronLeft}</span>
                </div>
              </div>
            `;
          })
          .join("")}
      </div>
    `
    }
  `;

  container.querySelector("#btnBackOwners")?.addEventListener("click", () => {
    store.setState({ selectedOwner: null, selectedTaskId: null });
  });
  container.querySelector("#btnEmptyBack")?.addEventListener("click", () => {
    store.setState({ selectedOwner: null, selectedTaskId: null });
  });
  container.querySelector("#btnTabOpenTasks")?.addEventListener("click", () => {
    ownerSubTab = "open";
    renderOwnerDepartmentsGrid(container, ownerObj);
  });
  container.querySelector("#btnTabDoneTasks")?.addEventListener("click", () => {
    ownerSubTab = "completed";
    renderOwnerDepartmentsGrid(container, ownerObj);
  });

  container.querySelectorAll("[data-open-task]").forEach((card) => {
    card.addEventListener("click", () => {
      store.setState({ selectedTaskId: card.dataset.openTask });
    });
  });
}

// ============================================================
// LEVEL 3: FOCUSED SINGLE DEPARTMENT WORKSPACE (CLICKABLE GLOWING ROWS)
// ============================================================
function renderSingleTaskWorkspace(container, task, ownerObj) {
  const isCompletedView = task.status === TASK_STATUS.COMPLETED;
  const spoc = store.resolveSpocForTask(task);
  const selectedSet = isCompletedView ? new Set(task.selectedKeys || []) : getDraftSet(task);
  const currentNote = isCompletedView ? task.note || "" : getDraftNote(task);
  const candQuery = (cardCandidateSearch.get(task.id) || "").toLowerCase();

  const candidates = task.candidates || [];
  const filteredCands = candQuery
    ? candidates.filter((c) =>
        `${c.employeeName} ${c.login} ${c.prmId} ${c.tempId} ${c.manager}`.toLowerCase().includes(candQuery)
      )
    : candidates;

  const waDigits = formatPhoneForWhatsApp(spoc?.phone);
  const outreachMsg = buildOutreachMessage(task, spoc);
  const waHref = waDigits ? `https://wa.me/${waDigits}?text=${encodeURIComponent(outreachMsg)}` : "";
  const mailHref = spoc?.email
    ? `mailto:${encodeURIComponent(spoc.email)}?subject=${encodeURIComponent(
        `WE Monthly Recognition — ${task.accountTitle} (${task.month || ""})`
      )}&body=${encodeURIComponent(outreachMsg)}`
    : "";

  const isWaiting = task.status === TASK_STATUS.WAITING;
  const selCount = selectedSet.size;
  const countBadgeClass =
    selCount === task.quota ? "badge-ok" : selCount > task.quota ? "badge-danger" : "badge-purple";

  container.innerHTML = `
    <div class="page-head">
      <div style="display:flex;align-items:center;gap:10px;flex-wrap:wrap;">
        <button class="btn btn-sm" id="btnBackToOwnerDepts">${ICONS.arrowRight}<span>${esc(ownerObj?.name || "الأقسام")}</span></button>
        <button class="btn btn-sm" id="btnBackToAllOwners">كل الفريق</button>
      </div>
      <div class="task-requirement-banner">
        <span>المطلوب:</span>
        <strong class="num">اختيار ${task.quota} من أصل ${task.candidateCount}${task.tiedKpiLabel ? ` (متساويين على ${esc(task.tiedKpiLabel)})` : ""}</strong>
      </div>
    </div>

    <div class="task-card">
      <div class="task-card-header">
        <div>
          <div style="display:flex;align-items:center;gap:10px;flex-wrap:wrap;">
            <span class="dept-name ltr" style="font-size:18px;">${esc(task.accountTitle)}</span>
            ${isWaiting ? `<span class="badge badge-warn">${ICONS.clock} بانتظار الرد</span>` : ""}
            ${isCompletedView ? `<span class="badge badge-ok">${ICONS.check} تم الإغلاق</span>` : ""}
          </div>
          <div class="dept-meta">
            ${task.manager ? `<span>المدير: <strong>${esc(task.manager)}</strong></span>` : ""}
            ${task.site ? `<span>• <span class="ltr">${esc(task.site)}</span></span>` : ""}
            ${task.activeHC ? `<span>• Active HC: <span class="num">${task.activeHC}</span></span>` : ""}
          </div>
        </div>
        <span class="badge ${countBadgeClass} num" id="liveSelCounter" style="font-size:13px;padding:5px 13px;">
          تم اختيار ${selCount} / ${task.quota}
        </span>
      </div>

      <div class="spoc-contact-bar">
        <div style="flex:1;min-width:260px;">
          <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;margin-bottom:8px;">
            <span style="font-weight:700;font-size:15px;">
              ${spoc ? esc(spoc.spocName) : `<span style="color:var(--status-warn);">لا يوجد SPOC مربوط بهذا القسم</span>`}
            </span>
            ${spoc?.title ? `<span style="font-weight:500;color:var(--ink-muted);font-size:12.5px;">— ${esc(spoc.title)}</span>` : ""}
            ${spoc?.preferredChannel ? `<span class="badge badge-purple">المفضّل: ${channelLabel(spoc.preferredChannel)}</span>` : ""}
          </div>

          <!-- Clear Manual View + 1-Click Copy for Phone & Email -->
          <div class="spoc-manual-chips">
            ${
              spoc?.phone
                ? `
              <div class="contact-copy-chip">
                <span class="contact-chip-icon">${ICONS.phone}</span>
                <span class="contact-chip-val ltr">${esc(spoc.phone)}</span>
                <button class="contact-chip-copy btn-copy-val" data-copy="${esc(spoc.phone)}" data-copy-label="تم نسخ الرقم" title="نسخ الرقم">${ICONS.copy}</button>
              </div>
            `
                : ""
            }
            ${
              spoc?.email
                ? `
              <div class="contact-copy-chip">
                <span class="contact-chip-icon">${ICONS.mail}</span>
                <span class="contact-chip-val ltr">${esc(spoc.email)}</span>
                <button class="contact-chip-copy btn-copy-val" data-copy="${esc(spoc.email)}" data-copy-label="تم نسخ الإيميل" title="نسخ الإيميل">${ICONS.copy}</button>
              </div>
            `
                : ""
            }
          </div>
        </div>

        <div class="head-actions">
          ${
            waHref
              ? `<a href="${waHref}" target="_blank" rel="noopener" class="btn btn-sm btn-whatsapp">${ICONS.whatsapp}<span>واتساب بالأسماء</span></a>`
              : ""
          }
          ${mailHref ? `<a href="${mailHref}" class="btn btn-sm">${ICONS.mail}<span>إيميل تلقائي</span></a>` : ""}
          <button class="btn btn-sm" id="btnCopyOutreachMsg">${ICONS.copy}<span>نسخ الرسالة</span></button>
        </div>
      </div>

      ${
        spoc?.notes
          ? `
        <div class="spoc-pref-callout">
          ${ICONS.alert}
          <span>تفضيل القسم: ${esc(spoc.notes)}</span>
        </div>
      `
          : ""
      }

      <div class="task-candidates-wrap">
        <div style="display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:10px;margin-bottom:12px;">
          <span style="font-weight:600;font-size:13px;color:var(--ink-secondary);">
            ${isCompletedView ? "الأسماء المختارة للتكريم" : "اضغط على اسم الموظف للاختيار"}
          </span>
          ${
            candidates.length > 6
              ? `<input type="search" class="input input-sm" id="candSearchInput" placeholder="بحث داخل القسم..." value="${esc(candQuery)}" style="width:220px;" />`
              : ""
          }
        </div>

        <div class="table-wrap">
          <table class="data-table">
            <thead>
              <tr>
                <th class="col-right">اسم الموظف</th>
                <th class="col-center">Login</th>
                <th class="col-center">PRM ID</th>
                <th class="col-center">Temp ID</th>
                <th class="col-right">المدير</th>
                <th class="col-center">KPIs%</th>
                <th class="col-center">Site</th>
              </tr>
            </thead>
            <tbody>
              ${filteredCands
                .map((c) => {
                  const isSel = selectedSet.has(c.empKey);
                  return `
                    <tr class="${isCompletedView ? "" : "selectable-row"}${isSel ? " is-selected" : ""}" data-emp-key="${esc(c.empKey)}">
                      <td class="col-right">
                        <span class="select-pill">${ICONS.check}</span>
                        <span style="font-weight:600;">${esc(c.employeeName)}</span>
                      </td>
                      <td class="col-center num">${esc(c.login || "-")}</td>
                      <td class="col-center num">${esc(c.prmId || "-")}</td>
                      <td class="col-center num">${esc(c.tempId || "-")}</td>
                      <td class="col-right">${esc(c.manager || "-")}</td>
                      <td class="col-center num">${esc(c.kpis || "-")}</td>
                      <td class="col-center ltr">${esc(c.site || "-")}</td>
                    </tr>
                  `;
                })
                .join("")}
            </tbody>
          </table>
        </div>
      </div>

      <div class="task-footer">
        ${
          isCompletedView
            ? `
          <div style="font-size:13px;color:var(--ink-secondary);">
            ${currentNote ? `<strong>ملاحظة:</strong> ${esc(currentNote)}` : `<span style="color:var(--ink-muted);">بدون ملاحظات</span>`}
          </div>
          <button class="btn btn-sm" id="btnReopenTask">إعادة فتح للتعديل</button>
        `
            : `
          <div class="note-input-wrap">
            <input
              type="text"
              class="input"
              id="taskNoteInput"
              placeholder="ملاحظة (اختياري)..."
              value="${esc(currentNote)}"
            />
          </div>
          <div class="head-actions">
            <button class="btn btn-warn-soft" id="btnMarkWaiting">
              ${ICONS.clock}<span>بانتظار الرد</span>
            </button>
            <button class="btn btn-ok" id="btnCompleteTask">
              ${ICONS.check}<span>تأكيد وإغلاق القسم</span>
            </button>
          </div>
        `
        }
      </div>
    </div>
  `;

  // Navigation events
  container.querySelector("#btnBackToOwnerDepts")?.addEventListener("click", () => {
    store.setState({ selectedTaskId: null });
  });
  container.querySelector("#btnBackToAllOwners")?.addEventListener("click", () => {
    store.setState({ selectedOwner: null, selectedTaskId: null });
  });

  // Contact copy events
  container.querySelectorAll(".btn-copy-val").forEach((btn) => {
    btn.addEventListener("click", () => copyToClipboard(btn.dataset.copy, btn.dataset.copyLabel));
  });
  container.querySelector("#btnCopyOutreachMsg")?.addEventListener("click", () => {
    copyToClipboard(outreachMsg, "تم نسخ رسالة التواصل");
  });

  // Search within candidates
  const searchInp = container.querySelector("#candSearchInput");
  searchInp?.addEventListener("input", (e) => {
    const pos = e.target.selectionStart;
    cardCandidateSearch.set(task.id, e.target.value);
    renderSingleTaskWorkspace(container, task, ownerObj);
    const next = container.querySelector("#candSearchInput");
    if (next) {
      next.focus();
      next.setSelectionRange(pos, pos);
    }
  });

  // Clickable glowing row toggle (no checkboxes!)
  if (!isCompletedView) {
    container.querySelectorAll("tr.selectable-row").forEach((row) => {
      row.addEventListener("click", () => {
        const empKey = row.dataset.empKey;
        const set = getDraftSet(task);
        if (set.has(empKey)) {
          set.delete(empKey);
          row.classList.remove("is-selected");
        } else {
          set.add(empKey);
          row.classList.add("is-selected");
        }
        const badge = container.querySelector("#liveSelCounter");
        if (badge) {
          badge.textContent = `تم اختيار ${set.size} / ${task.quota}`;
          badge.className = `badge num ${
            set.size === task.quota ? "badge-ok" : set.size > task.quota ? "badge-danger" : "badge-purple"
          }`;
        }
      });
    });

    container.querySelector("#taskNoteInput")?.addEventListener("input", (e) => {
      draftNotes.set(task.id, e.target.value);
    });

    container.querySelector("#btnMarkWaiting")?.addEventListener("click", async () => {
      await store.updateTaskProgress(task.id, {
        selectedKeys: Array.from(getDraftSet(task)),
        note: getDraftNote(task).trim(),
        status: TASK_STATUS.WAITING,
      });
      showToast("تم الحفظ: بانتظار الرد", "ok");
      store.setState({ selectedTaskId: null });
    });

    container.querySelector("#btnCompleteTask")?.addEventListener("click", async () => {
      const selectedKeys = Array.from(getDraftSet(task));
      const note = getDraftNote(task).trim();

      if (selectedKeys.length === 0) {
        showToast("اضغط على اسم موظف واحد على الأقل للاختيار", "danger");
        return;
      }

      const finish = async () => {
        draftSelections.delete(task.id);
        draftNotes.delete(task.id);
        const remainingBefore = ownerObj?.openCount ?? 1;
        await store.updateTaskProgress(task.id, {
          selectedKeys,
          note,
          status: TASK_STATUS.COMPLETED,
        });
        showToast(`تم إغلاق قسم ${task.accountTitle}`, "ok");
        if (remainingBefore <= 1) {
          store.setState({ selectedOwner: null, selectedTaskId: null });
        } else {
          store.setState({ selectedTaskId: null });
        }
      };

      if (selectedKeys.length !== task.quota) {
        openModal({
          title: "تأكيد عدد المختارين",
          bodyHtml: `<p style="margin:0;">المطلوب لهذا القسم هو <strong class="num">${task.quota}</strong> لكنك اخترت <strong class="num">${selectedKeys.length}</strong>. هل تريد تأكيد الإغلاق؟</p>`,
          footerHtml: `
            <button class="btn" id="cancelMismatch">مراجعة</button>
            <button class="btn btn-primary" id="confirmMismatch">تأكيد وإغلاق</button>
          `,
          onMount: (dialog, close) => {
            dialog.querySelector("#cancelMismatch").onclick = close;
            dialog.querySelector("#confirmMismatch").onclick = async () => {
              close();
              await finish();
            };
          },
        });
      } else {
        await finish();
      }
    });
  } else {
    container.querySelector("#btnReopenTask")?.addEventListener("click", async () => {
      draftSelections.set(task.id, new Set(task.selectedKeys || []));
      draftNotes.set(task.id, task.note || "");
      await store.updateTaskProgress(task.id, {
        selectedKeys: task.selectedKeys || [],
        note: task.note || "",
        status: TASK_STATUS.PENDING,
      });
      showToast("تم إعادة فتح القسم للتعديل", "ok");
    });
  }
}
