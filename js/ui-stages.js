// WE Engagement — Page 5: Manager Workflow Stages Tracker ("المراحل")
// Lets managers see live where the monthly recognition cycle stands,
// how long each stage takes, and lets the team add, edit, reorder, or remove stages.

import { STAGE_STATUS, TASK_STATUS, DEFAULT_STAGES } from "./config.js";
import { store } from "./store.js";
import { ICONS, esc, showToast, openModal } from "./ui-helpers.js";

const STATUS_META = {
  [STAGE_STATUS.PENDING]: { label: "لم تبدأ", cls: "badge-neutral" },
  [STAGE_STATUS.ACTIVE]: { label: "جارية الآن", cls: "badge-purple" },
  [STAGE_STATUS.BLOCKED]: { label: "معلقة / انتظار", cls: "badge-warn" },
  [STAGE_STATUS.DONE]: { label: "مكتملة", cls: "badge-ok" },
};

export function renderStagesView(container) {
  const { stages, tasks, localRaw, cloudCycle } = store.state;
  const list = stages.length ? stages : DEFAULT_STAGES;

  const totalStages = list.length;
  const doneCount = list.filter((s) => s.status === STAGE_STATUS.DONE).length;
  const activeStage =
    list.find((s) => s.status === STAGE_STATUS.ACTIVE) ||
    list.find((s) => s.status === STAGE_STATUS.BLOCKED) ||
    list.find((s) => s.status === STAGE_STATUS.PENDING) ||
    null;
  const overallPct = totalStages ? Math.round((doneCount / totalStages) * 100) : 0;

  const totalTasks = tasks.length;
  const doneTasks = tasks.filter((t) => t.status === TASK_STATUS.COMPLETED).length;
  const outreachPct = totalTasks ? Math.round((doneTasks / totalTasks) * 100) : 0;
  const monthLabel = localRaw?.cycleMeta?.monthLabel || cloudCycle?.monthLabel || "الدورة الحالية";

  container.innerHTML = `
    <div class="page-head">
      <div>
        <h1 class="page-title">متابعة المراحل (${esc(monthLabel)})</h1>
        <div class="page-meta-sub">
          ${
            activeStage
              ? `المرحلة الحالية: <strong style="color:var(--we-purple);">${esc(activeStage.title)}</strong>`
              : `تم إنهاء جميع المراحل بنجاح`
          }
        </div>
      </div>

      <div class="head-actions">
        <button class="btn" id="btnResetDefaultStages">إعادة الضبط الافتراضي</button>
        <button class="btn btn-primary" id="btnAddStage">${ICONS.plus}<span>إضافة مرحلة</span></button>
      </div>
    </div>

    <!-- Manager Executive Overview Strip -->
    <div class="kpi-grid" style="grid-template-columns:repeat(3,minmax(0,1fr));">
      <div class="kpi-card accent-purple">
        <span class="kpi-label">المرحلة الحالية الآن</span>
        <div style="font-size:15.5px;font-weight:700;color:var(--we-purple-deep);margin-top:2px;">
          ${activeStage ? esc(activeStage.title) : "جميع المراحل مكتملة"}
        </div>
        <span class="kpi-sub">${activeStage?.duration ? `المدة المسجلة: ${esc(activeStage.duration)}` : "جاهز للإغلاق"}</span>
      </div>

      <div class="kpi-card accent-ok">
        <span class="kpi-label">إنجاز المراحل</span>
        <div class="kpi-value-row">
          <span class="kpi-value num">${overallPct}%</span>
          <span class="kpi-sub num ltr">${doneCount} / ${totalStages}</span>
        </div>
        <div class="progress-track" style="margin-top:4px;">
          <div class="progress-fill" style="width:${overallPct}%;"></div>
        </div>
      </div>

      <div class="kpi-card">
        <span class="kpi-label">موقف التواصل الفعلي (SPOCs)</span>
        <div class="kpi-value-row">
          <span class="kpi-value num">${totalTasks ? `${outreachPct}%` : "—"}</span>
          <span class="kpi-sub">${totalTasks ? `<span class="num ltr">${doneTasks} / ${totalTasks}</span> قسم` : "لم يبدأ بعد"}</span>
        </div>
        <div class="progress-track" style="margin-top:4px;">
          <div class="progress-fill" style="width:${outreachPct}%;"></div>
        </div>
      </div>
    </div>

    <!-- Stages List -->
    <div class="stages-timeline">
      ${list
        .map((st, idx) => {
          const meta = STATUS_META[st.status] || STATUS_META[STAGE_STATUS.PENDING];
          const isActive = st.status === STAGE_STATUS.ACTIVE;
          const isDone = st.status === STAGE_STATUS.DONE;
          const isBlocked = st.status === STAGE_STATUS.BLOCKED;

          return `
            <div class="stage-card${isActive ? " is-active" : isDone ? " is-done" : isBlocked ? " is-blocked" : ""}">
              <div class="stage-step-num">
                ${isDone ? ICONS.check : `<span class="num">${idx + 1}</span>`}
              </div>

              <div class="stage-body">
                <div class="stage-top-row">
                  <div>
                    <div class="stage-title">${esc(st.title)}</div>
                    <div class="stage-sub-meta">
                      ${st.owner ? `<span>المسؤول: <strong>${esc(st.owner)}</strong></span>` : ""}
                      ${st.duration ? `<span>• المدة: <strong style="color:var(--we-purple);">${esc(st.duration)}</strong></span>` : ""}
                    </div>
                  </div>

                  <div class="stage-controls">
                    <select class="select select-sm stage-status-select" data-stage-id="${esc(st.id)}" aria-label="حالة المرحلة">
                      <option value="${STAGE_STATUS.PENDING}"${st.status === STAGE_STATUS.PENDING ? " selected" : ""}>لم تبدأ</option>
                      <option value="${STAGE_STATUS.ACTIVE}"${st.status === STAGE_STATUS.ACTIVE ? " selected" : ""}>جارية الآن</option>
                      <option value="${STAGE_STATUS.BLOCKED}"${st.status === STAGE_STATUS.BLOCKED ? " selected" : ""}>معلقة / انتظار</option>
                      <option value="${STAGE_STATUS.DONE}"${st.status === STAGE_STATUS.DONE ? " selected" : ""}>مكتملة</option>
                    </select>

                    <button class="btn btn-xs btn-stage-up" data-idx="${idx}" ${idx === 0 ? "disabled" : ""} title="لأعلى">↑</button>
                    <button class="btn btn-xs btn-stage-down" data-idx="${idx}" ${idx === list.length - 1 ? "disabled" : ""} title="لأسفل">↓</button>
                    <button class="btn btn-xs btn-edit-stage" data-stage-id="${esc(st.id)}" title="تعديل">${ICONS.edit}</button>
                    <button class="btn btn-xs btn-danger-ghost btn-del-stage" data-stage-id="${esc(st.id)}" title="حذف">${ICONS.trash}</button>
                  </div>
                </div>

                ${
                  st.linkOutreach && totalTasks > 0
                    ? `
                  <div class="stage-live-pill">
                    <span>التقدم المباشر من صفحة التواصل: <strong class="num ltr">${doneTasks} / ${totalTasks}</strong> قسم (<span class="num">${outreachPct}%</span>)</span>
                    <button class="btn btn-xs btn-soft btn-stage-open-outreach">فتح التواصل</button>
                  </div>
                `
                    : ""
                }

                <div class="stage-inline-fields">
                  <div class="stage-inline-field">
                    <span class="stage-field-lbl">المدة:</span>
                    <input
                      type="text"
                      class="input input-sm stage-duration-inp"
                      data-stage-id="${esc(st.id)}"
                      value="${esc(st.duration || "")}"
                      placeholder="مثال: يومين / 3 ساعات"
                    />
                  </div>
                  <div class="stage-inline-field grow">
                    <span class="stage-field-lbl">ملاحظة للمانيجر:</span>
                    <input
                      type="text"
                      class="input input-sm stage-note-inp"
                      data-stage-id="${esc(st.id)}"
                      value="${esc(st.note || "")}"
                      placeholder="اكتب آخر تحديث أو سبب التأخير..."
                    />
                  </div>
                  <span class="badge ${meta.cls}">${meta.label}</span>
                </div>
              </div>
            </div>
          `;
        })
        .join("")}
    </div>
  `;

  bindStagesEvents(container, list);
}

function bindStagesEvents(container, list) {
  container.querySelector("#btnAddStage")?.addEventListener("click", () => {
    openStageModal(null, list);
  });

  container.querySelector("#btnResetDefaultStages")?.addEventListener("click", () => {
    openModal({
      title: "إعادة ضبط المراحل الافتراضية",
      bodyHtml: `<p style="margin:0;">سيتم استعادة الـ 6 مراحل الافتراضية لعملية التكريم الشهري.</p>`,
      footerHtml: `
        <button class="btn" id="cancelResetStg">إلغاء</button>
        <button class="btn btn-primary" id="confirmResetStg">إعادة الضبط</button>
      `,
      onMount: (dialog, close) => {
        dialog.querySelector("#cancelResetStg").onclick = close;
        dialog.querySelector("#confirmResetStg").onclick = async () => {
          close();
          await store.saveStages(DEFAULT_STAGES.map((s) => ({ ...s })));
          showToast("تمت استعادة المراحل الافتراضية", "ok");
        };
      },
    });
  });

  container.querySelectorAll(".btn-stage-open-outreach").forEach((btn) => {
    btn.addEventListener("click", () => {
      window.location.hash = "#/outreach";
      store.setState({ route: "outreach", selectedOwner: null, selectedTaskId: null });
    });
  });

  container.querySelectorAll(".stage-status-select").forEach((sel) => {
    sel.addEventListener("change", async () => {
      const id = sel.dataset.stageId;
      const next = list.map((s) => (s.id === id ? { ...s, status: sel.value } : s));
      await store.saveStages(next);
      showToast("تم تحديث حالة المرحلة", "ok");
    });
  });

  container.querySelectorAll(".stage-duration-inp").forEach((inp) => {
    inp.addEventListener("change", async () => {
      const id = inp.dataset.stageId;
      const next = list.map((s) => (s.id === id ? { ...s, duration: inp.value.trim() } : s));
      await store.saveStages(next);
      showToast("تم حفظ المدة", "ok");
    });
  });

  container.querySelectorAll(".stage-note-inp").forEach((inp) => {
    inp.addEventListener("change", async () => {
      const id = inp.dataset.stageId;
      const next = list.map((s) => (s.id === id ? { ...s, note: inp.value.trim() } : s));
      await store.saveStages(next);
      showToast("تم حفظ التحديث", "ok");
    });
  });

  container.querySelectorAll(".btn-stage-up").forEach((btn) => {
    btn.addEventListener("click", async () => {
      const idx = Number(btn.dataset.idx);
      if (idx <= 0) return;
      const next = [...list];
      [next[idx - 1], next[idx]] = [next[idx], next[idx - 1]];
      await store.saveStages(next);
    });
  });

  container.querySelectorAll(".btn-stage-down").forEach((btn) => {
    btn.addEventListener("click", async () => {
      const idx = Number(btn.dataset.idx);
      if (idx >= list.length - 1) return;
      const next = [...list];
      [next[idx + 1], next[idx]] = [next[idx], next[idx + 1]];
      await store.saveStages(next);
    });
  });

  container.querySelectorAll(".btn-edit-stage").forEach((btn) => {
    btn.addEventListener("click", () => {
      const st = list.find((s) => s.id === btn.dataset.stageId);
      if (st) openStageModal(st, list);
    });
  });

  container.querySelectorAll(".btn-del-stage").forEach((btn) => {
    btn.addEventListener("click", () => {
      const id = btn.dataset.stageId;
      const st = list.find((s) => s.id === id);
      if (!st) return;
      openModal({
        title: "حذف مرحلة",
        bodyHtml: `<p style="margin:0;">هل تريد حذف مرحلة <strong>${esc(st.title)}</strong>؟</p>`,
        footerHtml: `
          <button class="btn" id="cancelDelStg">إلغاء</button>
          <button class="btn btn-primary" style="background:var(--status-danger);border-color:var(--status-danger);" id="confirmDelStg">حذف</button>
        `,
        onMount: (dialog, close) => {
          dialog.querySelector("#cancelDelStg").onclick = close;
          dialog.querySelector("#confirmDelStg").onclick = async () => {
            close();
            await store.saveStages(list.filter((s) => s.id !== id));
            showToast("تم حذف المرحلة", "ok");
          };
        },
      });
    });
  });
}

function openStageModal(existing, list) {
  const s = existing || {
    title: "",
    duration: "يوم عمل",
    owner: "",
    status: STAGE_STATUS.PENDING,
    note: "",
    linkOutreach: false,
  };

  openModal({
    title: existing ? "تعديل المرحلة" : "إضافة مرحلة جديدة",
    bodyHtml: `
      <div class="form-grid">
        <div class="form-field full">
          <label class="form-label">اسم المرحلة *</label>
          <input class="input" id="stTitle" value="${esc(s.title)}" placeholder="مثال: مراجعة المدير قبل الرفع على الـ Tool" />
        </div>
        <div class="form-field">
          <label class="form-label">المدة المتوقعة / الفعلية</label>
          <input class="input" id="stDuration" value="${esc(s.duration)}" placeholder="مثال: يومين / 4 ساعات" />
        </div>
        <div class="form-field">
          <label class="form-label">المسؤول عن المرحلة</label>
          <input class="input" id="stOwner" value="${esc(s.owner)}" placeholder="فريق التواصل / SMC / المنسق" />
        </div>
        <div class="form-field full">
          <label class="form-label">الحالة</label>
          <select class="select" id="stStatus">
            <option value="${STAGE_STATUS.PENDING}"${s.status === STAGE_STATUS.PENDING ? " selected" : ""}>لم تبدأ</option>
            <option value="${STAGE_STATUS.ACTIVE}"${s.status === STAGE_STATUS.ACTIVE ? " selected" : ""}>جارية الآن</option>
            <option value="${STAGE_STATUS.BLOCKED}"${s.status === STAGE_STATUS.BLOCKED ? " selected" : ""}>معلقة / انتظار</option>
            <option value="${STAGE_STATUS.DONE}"${s.status === STAGE_STATUS.DONE ? " selected" : ""}>مكتملة</option>
          </select>
        </div>
        <div class="form-field full">
          <label class="form-label">ملاحظات للمانيجر</label>
          <textarea class="textarea" id="stNote">${esc(s.note)}</textarea>
        </div>
      </div>
    `,
    footerHtml: `
      <button class="btn" id="cancelStgModal">إلغاء</button>
      <button class="btn btn-primary" id="saveStgModal">حفظ</button>
    `,
    onMount: (dialog, close) => {
      dialog.querySelector("#cancelStgModal").onclick = close;
      dialog.querySelector("#saveStgModal").onclick = async () => {
        const title = dialog.querySelector("#stTitle").value.trim();
        if (!title) {
          showToast("اكتب اسم المرحلة", "danger");
          return;
        }
        const record = {
          id: existing ? existing.id : `stg_${Date.now()}`,
          title,
          duration: dialog.querySelector("#stDuration").value.trim(),
          owner: dialog.querySelector("#stOwner").value.trim(),
          status: dialog.querySelector("#stStatus").value,
          note: dialog.querySelector("#stNote").value.trim(),
          linkOutreach: Boolean(existing?.linkOutreach),
        };
        const next = existing ? list.map((x) => (x.id === existing.id ? record : x)) : [...list, record];
        close();
        await store.saveStages(next);
        showToast(existing ? "تم تعديل المرحلة" : "تمت إضافة المرحلة", "ok");
      };
    },
  });
}
