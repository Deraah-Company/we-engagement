// WE Engagement — Page 5: Executive Visual Roadmap ("المراحل")
// Visual connected map with glowing active node, start date, duration, live remaining time,
// Edit modal with start-date picker, and "New Month Reset" preserving SPOC directory & notes.

import { STAGE_STATUS, TASK_STATUS, DEFAULT_STAGES } from "./config.js";
import { store } from "./store.js";
import { ICONS, esc, showToast, openModal } from "./ui-helpers.js";

let focusedStageId = null;

function parseDurationHours(st) {
  if (typeof st.durationHours === "number" && Number.isFinite(st.durationHours) && st.durationHours > 0) {
    return st.durationHours;
  }
  const txt = String(st.duration || "");
  const m = txt.match(/(\d+(\.\d+)?)/);
  if (!m) return 24;
  const n = parseFloat(m[1]);
  if (txt.includes("دقيق")) return Math.max(0.25, n / 60);
  if (txt.includes("يوم") || txt.includes("أيام") || txt.includes("day")) return n * 24;
  return n;
}

function formatDurationAr(hours) {
  if (!hours || hours <= 0) return "غير محدد";
  if (hours < 1) return `${Math.round(hours * 60)} دقيقة`;
  if (hours < 24) {
    const h = Number.isInteger(hours) ? hours : hours.toFixed(1);
    return hours === 1 ? "ساعة واحدة" : hours === 2 ? "ساعتين" : `${h} ساعات`;
  }
  const days = Math.floor(hours / 24);
  const remH = Math.round(hours % 24);
  const dLabel = days === 1 ? "يوم" : days === 2 ? "يومين" : `${days} أيام`;
  return remH > 0 ? `${dLabel} و ${remH} س` : dLabel;
}

function formatDateTimeAr(isoStr) {
  if (!isoStr) return "لم يبدأ بعد";
  const d = new Date(isoStr);
  if (Number.isNaN(d.getTime())) return "لم يبدأ بعد";
  return d.toLocaleString("ar-EG", {
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function toDatetimeLocalValue(isoStr) {
  const d = isoStr ? new Date(isoStr) : new Date();
  if (Number.isNaN(d.getTime())) return "";
  const pad = (n) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function computeRemaining(st) {
  const hrs = parseDurationHours(st);
  if (st.status === STAGE_STATUS.DONE) {
    return { text: "مكتملة", tone: "ok", overdue: false, msLeft: 0 };
  }
  if (!st.startedAt) {
    return { text: `المدة: ${formatDurationAr(hrs)}`, tone: "neutral", overdue: false, msLeft: hrs * 3600000 };
  }
  const startMs = new Date(st.startedAt).getTime();
  if (Number.isNaN(startMs)) {
    return { text: `المدة: ${formatDurationAr(hrs)}`, tone: "neutral", overdue: false, msLeft: hrs * 3600000 };
  }
  const endMs = startMs + hrs * 3600000;
  const diffMs = endMs - Date.now();
  const absH = Math.abs(diffMs) / 3600000;

  if (diffMs >= 0) {
    return {
      text: `باقي ${formatDurationAr(absH)}`,
      tone: absH <= 3 ? "warn" : "purple",
      overdue: false,
      msLeft: diffMs,
    };
  }
  return {
    text: `متأخرة ${formatDurationAr(absH)}`,
    tone: "danger",
    overdue: true,
    msLeft: diffMs,
  };
}

export function renderStagesView(container) {
  const { stages, tasks, localRaw, cloudCycle } = store.state;
  const list = (stages.length ? stages : DEFAULT_STAGES).map((s) => ({
    ...s,
    durationHours: parseDurationHours(s),
    // Default realistic start time for active stage if none set yet (shows live countdown immediately)
    startedAt:
      s.startedAt ||
      (s.status === STAGE_STATUS.ACTIVE
        ? new Date(Date.now() - 4 * 3600000).toISOString()
        : s.status === STAGE_STATUS.DONE
        ? new Date(Date.now() - 18 * 3600000).toISOString()
        : ""),
  }));

  const totalStages = list.length;
  const doneCount = list.filter((s) => s.status === STAGE_STATUS.DONE).length;
  const activeStage =
    list.find((s) => s.status === STAGE_STATUS.ACTIVE) ||
    list.find((s) => s.status === STAGE_STATUS.BLOCKED) ||
    list.find((s) => s.status === STAGE_STATUS.PENDING) ||
    list[list.length - 1];

  const selectedStage = list.find((s) => s.id === focusedStageId) || activeStage;
  const overallPct = totalStages ? Math.round((doneCount / totalStages) * 100) : 0;

  const totalTasks = tasks.length;
  const doneTasks = tasks.filter((t) => t.status === TASK_STATUS.COMPLETED).length;
  const outreachPct = totalTasks ? Math.round((doneTasks / totalTasks) * 100) : 0;
  const monthLabel = localRaw?.cycleMeta?.monthLabel || cloudCycle?.monthLabel || "الدورة الحالية";

  const firstStarted = list.find((s) => s.startedAt)?.startedAt || "";
  const totalRemainingHours = list
    .filter((s) => s.status !== STAGE_STATUS.DONE)
    .reduce((sum, s) => {
      const rem = computeRemaining(s);
      return sum + Math.max(0, rem.msLeft / 3600000);
    }, 0);

  const selRem = computeRemaining(selectedStage);
  const selIndex = list.findIndex((s) => s.id === selectedStage.id);

  container.innerHTML = `
    <div class="page-head">
      <div>
        <h1 class="page-title">خريطة المراحل (${esc(monthLabel)})</h1>
        <div class="page-meta-sub">
          ${firstStarted ? `بداية الدورة: <strong>${esc(formatDateTimeAr(firstStarted))}</strong> • ` : ""}
          المتبقي للانتهاء: <strong style="color:var(--we-purple);">${totalRemainingHours > 0 ? formatDurationAr(totalRemainingHours) : "تم الانتهاء"}</strong>
        </div>
      </div>

      <div class="head-actions">
        <button class="btn btn-soft" id="btnNewMonthReset">${ICONS.clock}<span>بدء شهر جديد (مسح الشيتات)</span></button>
        <button class="btn btn-primary" id="btnAddStage">${ICONS.plus}<span>إضافة مرحلة</span></button>
      </div>
    </div>

    <!-- VISUAL CONNECTED ROADMAP (THE MAP) -->
    <div class="panel roadmap-panel">
      <div class="roadmap-top-bar">
        <div style="display:flex;align-items:center;gap:10px;flex-wrap:wrap;">
          <span class="badge badge-purple">الإنجاز العام: <strong class="num">${overallPct}%</strong> (<span class="num ltr">${doneCount} / ${totalStages}</span>)</span>
          ${
            totalTasks > 0
              ? `<span class="badge badge-neutral">حسم التواصل الفعلي: <strong class="num ltr">${doneTasks} / ${totalTasks}</strong> قسم (<span class="num">${outreachPct}%</span>)</span>`
              : ""
          }
        </div>
        <span style="font-size:12px;color:var(--ink-muted);">اضغط على أي مرحلة في الخريطة لعرض تفاصيلها أو تعديلها</span>
      </div>

      <div class="roadmap-track-wrap">
        <div class="roadmap-line-bg">
          <div class="roadmap-line-fill" style="width:${overallPct}%;"></div>
        </div>

        <div class="roadmap-nodes">
          ${list
            .map((st, idx) => {
              const isActive = st.status === STAGE_STATUS.ACTIVE;
              const isDone = st.status === STAGE_STATUS.DONE;
              const isBlocked = st.status === STAGE_STATUS.BLOCKED;
              const isSelected = st.id === selectedStage.id;
              const rem = computeRemaining(st);

              return `
                <div class="roadmap-node${isActive ? " is-active" : isDone ? " is-done" : isBlocked ? " is-blocked" : ""}${isSelected ? " is-selected" : ""}" data-select-stage="${esc(st.id)}">
                  <div class="roadmap-dot">
                    ${isDone ? ICONS.check : `<span class="num">${idx + 1}</span>`}
                  </div>
                  <div class="roadmap-node-title">${esc(st.title)}</div>
                  <div class="roadmap-node-time">
                    <span class="roadmap-dur">${formatDurationAr(st.durationHours)}</span>
                    ${
                      isActive || isBlocked
                        ? `<span class="roadmap-rem ${rem.tone}">${esc(rem.text)}</span>`
                        : isDone
                        ? `<span class="roadmap-rem ok">تمت</span>`
                        : `<span class="roadmap-rem neutral">قادمة</span>`
                    }
                  </div>
                </div>
              `;
            })
            .join("")}
        </div>
      </div>
    </div>

    <!-- FOCUSED ACTIVE / SELECTED STAGE EXECUTIVE CARD -->
    <div class="panel stage-focus-panel${selectedStage.status === STAGE_STATUS.ACTIVE ? " is-active-glow" : ""}">
      <div class="stage-focus-head">
        <div>
          <div style="display:flex;align-items:center;gap:10px;flex-wrap:wrap;">
            <span class="badge badge-purple num">مرحلة ${selIndex + 1} من ${totalStages}</span>
            ${
              selectedStage.status === STAGE_STATUS.ACTIVE
                ? `<span class="badge badge-purple">● جارية الآن</span>`
                : selectedStage.status === STAGE_STATUS.DONE
                ? `<span class="badge badge-ok">✓ مكتملة</span>`
                : selectedStage.status === STAGE_STATUS.BLOCKED
                ? `<span class="badge badge-warn">معلقة / انتظار</span>`
                : `<span class="badge badge-neutral">لم تبدأ</span>`
            }
          </div>
          <h2 class="stage-focus-title">${esc(selectedStage.title)}</h2>
        </div>

        <div class="head-actions">
          ${
            selectedStage.status !== STAGE_STATUS.ACTIVE
              ? `<button class="btn btn-sm btn-soft" id="btnMakeActive">تفعيل كمرحلة حالية الآن</button>`
              : ""
          }
          ${
            selectedStage.status !== STAGE_STATUS.DONE
              ? `<button class="btn btn-sm btn-ok" id="btnMarkStageDone">${ICONS.check}<span>إنهاء والانتقال للتالية</span></button>`
              : ""
          }
          <button class="btn btn-sm btn-primary" id="btnEditFocusedStage">${ICONS.edit}<span>Edit / تعديل</span></button>
          <button class="btn btn-sm" id="btnMoveStagePrev" ${selIndex <= 0 ? "disabled" : ""} title="تقديم">→</button>
          <button class="btn btn-sm" id="btnMoveStageNext" ${selIndex >= list.length - 1 ? "disabled" : ""} title="تأخير">←</button>
          <button class="btn btn-sm btn-danger-ghost" id="btnDeleteFocusedStage" title="حذف المرحلة">${ICONS.trash}</button>
        </div>
      </div>

      <div class="stage-metrics-grid">
        <div class="stage-metric-box">
          <span class="stage-metric-lbl">بدأنا إمتى</span>
          <strong class="stage-metric-val">${esc(formatDateTimeAr(selectedStage.startedAt))}</strong>
        </div>
        <div class="stage-metric-box">
          <span class="stage-metric-lbl">بتاخد قد إيه</span>
          <strong class="stage-metric-val">${formatDurationAr(selectedStage.durationHours)}</strong>
        </div>
        <div class="stage-metric-box ${selRem.tone}">
          <span class="stage-metric-lbl">باقي قد إيه عشان تخلص</span>
          <strong class="stage-metric-val">${esc(selRem.text)}</strong>
        </div>
        <div class="stage-metric-box">
          <span class="stage-metric-lbl">المسؤول</span>
          <strong class="stage-metric-val">${esc(selectedStage.owner || "-")}</strong>
        </div>
      </div>

      ${
        selectedStage.linkOutreach && totalTasks > 0
          ? `
        <div class="stage-live-pill" style="margin-top:14px;">
          <span>الموقف الفعلي من صفحة التواصل: <strong class="num ltr">${doneTasks} / ${totalTasks}</strong> قسم مغلق (<span class="num">${outreachPct}%</span>)</span>
          <button class="btn btn-xs btn-soft" id="btnStageJumpOutreach">فتح التواصل</button>
        </div>
      `
          : ""
      }

      ${
        selectedStage.note
          ? `
        <div style="margin-top:14px;padding:11px 14px;border-radius:10px;background:rgba(255,255,255,0.65);border:1px solid rgba(91,45,144,0.12);font-size:13px;color:var(--ink-secondary);">
          <strong>ملاحظة:</strong> ${esc(selectedStage.note)}
        </div>
      `
          : ""
      }
    </div>
  `;

  bindStagesEvents(container, list, selectedStage, selIndex);
}

function bindStagesEvents(container, list, selectedStage, selIndex) {
  container.querySelectorAll("[data-select-stage]").forEach((node) => {
    node.addEventListener("click", () => {
      focusedStageId = node.dataset.selectStage;
      renderStagesView(container);
    });
  });

  container.querySelector("#btnStageJumpOutreach")?.addEventListener("click", () => {
    window.location.hash = "#/outreach";
    store.setState({ route: "outreach", selectedOwner: null, selectedTaskId: null });
  });

  container.querySelector("#btnAddStage")?.addEventListener("click", () => {
    openStageModal(null, list);
  });

  container.querySelector("#btnEditFocusedStage")?.addEventListener("click", () => {
    openStageModal(selectedStage, list);
  });

  // Set as active right now
  container.querySelector("#btnMakeActive")?.addEventListener("click", async () => {
    const nowIso = new Date().toISOString();
    const next = list.map((s) => {
      if (s.id === selectedStage.id) {
        return { ...s, status: STAGE_STATUS.ACTIVE, startedAt: s.startedAt || nowIso };
      }
      if (s.status === STAGE_STATUS.ACTIVE) {
        return { ...s, status: STAGE_STATUS.PENDING };
      }
      return s;
    });
    await store.saveStages(next);
    showToast(`المرحلة الحالية الآن: ${selectedStage.title}`, "ok");
  });

  // Mark done and auto-activate next stage with current timestamp!
  container.querySelector("#btnMarkStageDone")?.addEventListener("click", async () => {
    const nowIso = new Date().toISOString();
    const nextIdx = selIndex + 1;
    const next = list.map((s, i) => {
      if (s.id === selectedStage.id) return { ...s, status: STAGE_STATUS.DONE };
      if (i === nextIdx && s.status !== STAGE_STATUS.DONE) {
        return { ...s, status: STAGE_STATUS.ACTIVE, startedAt: nowIso };
      }
      return s;
    });
    if (nextIdx < next.length) focusedStageId = next[nextIdx].id;
    await store.saveStages(next);
    showToast("تم إنهاء المرحلة والانتقال للمرحلة التالية", "ok");
  });

  container.querySelector("#btnMoveStagePrev")?.addEventListener("click", async () => {
    if (selIndex <= 0) return;
    const next = [...list];
    [next[selIndex - 1], next[selIndex]] = [next[selIndex], next[selIndex - 1]];
    await store.saveStages(next);
  });

  container.querySelector("#btnMoveStageNext")?.addEventListener("click", async () => {
    if (selIndex >= list.length - 1) return;
    const next = [...list];
    [next[selIndex + 1], next[selIndex]] = [next[selIndex], next[selIndex + 1]];
    await store.saveStages(next);
  });

  container.querySelector("#btnDeleteFocusedStage")?.addEventListener("click", () => {
    if (list.length <= 1) {
      showToast("لا يمكن حذف آخر مرحلة", "danger");
      return;
    }
    openModal({
      title: "حذف مرحلة",
      bodyHtml: `<p style="margin:0;">هل تريد حذف مرحلة <strong>${esc(selectedStage.title)}</strong> من الخريطة؟</p>`,
      footerHtml: `
        <button class="btn" id="cancelDelStg">إلغاء</button>
        <button class="btn btn-primary" style="background:var(--status-danger);border-color:var(--status-danger);" id="confirmDelStg">حذف</button>
      `,
      onMount: (dialog, close) => {
        dialog.querySelector("#cancelDelStg").onclick = close;
        dialog.querySelector("#confirmDelStg").onclick = async () => {
          close();
          const next = list.filter((s) => s.id !== selectedStage.id);
          focusedStageId = next[0]?.id || null;
          await store.saveStages(next);
          showToast("تم حذف المرحلة", "ok");
        };
      },
    });
  });

  // NEW MONTH RESET: Clears all monthly sheets & tasks while 100% preserving SPOCs, Owners, Notes & Stage structure!
  container.querySelector("#btnNewMonthReset")?.addEventListener("click", () => {
    openModal({
      title: "بدء شهر جديد (تصفير الشيتات والمراحل)",
      bodyHtml: `
        <div style="display:flex;flex-direction:column;gap:12px;">
          <div style="padding:10px 13px;border-radius:9px;background:var(--status-danger-bg);border:1px solid var(--status-danger-border);font-size:13px;color:var(--status-danger);">
            <strong>سيتم مسح بيانات الشهر القديم:</strong> شيت الـ Reporting الخام، مهام التواصل، وشيت إيميلات SMC، مع إعادة ضبط المراحل من البداية.
          </div>
          <div style="padding:10px 13px;border-radius:9px;background:var(--status-ok-bg);border:1px solid var(--status-ok-border);font-size:13px;color:var(--status-ok);">
            <strong>سيتم الاحتفاظ بـ 100%:</strong> دليل الـ SPOC بالكامل، المسؤولين (مين بيكلم مين)، التفضيلات والملاحظات، وهيكل المراحل.
          </div>
          <div class="form-field">
            <label class="form-label">تاريخ ووقت بداية الشهر الجديد</label>
            <input type="datetime-local" class="input ltr" id="newMonthStartInput" value="${toDatetimeLocalValue(new Date().toISOString())}" />
          </div>
        </div>
      `,
      footerHtml: `
        <button class="btn" id="cancelNewMonth">إلغاء</button>
        <button class="btn btn-primary" id="confirmNewMonth">تأكيد بدء شهر جديد</button>
      `,
      onMount: (dialog, close) => {
        dialog.querySelector("#cancelNewMonth").onclick = close;
        dialog.querySelector("#confirmNewMonth").onclick = async () => {
          const val = dialog.querySelector("#newMonthStartInput").value;
          const startIso = val ? new Date(val).toISOString() : new Date().toISOString();
          close();
          await store.clearRawAndCycle();
          const resetStages = list.map((s, idx) => ({
            ...s,
            status: idx === 0 ? STAGE_STATUS.ACTIVE : STAGE_STATUS.PENDING,
            startedAt: idx === 0 ? startIso : "",
          }));
          focusedStageId = resetStages[0]?.id || null;
          await store.saveStages(resetStages);
          showToast("تم تصفير الشيتات وبدء شهر جديد مع الاحتفاظ بدليل الـ SPOC", "ok");
        };
      },
    });
  });
}

function openStageModal(existing, list) {
  const s = existing || {
    title: "",
    durationHours: 24,
    owner: "",
    status: STAGE_STATUS.PENDING,
    startedAt: "",
    note: "",
    linkOutreach: false,
  };

  openModal({
    title: existing ? "تعديل المرحلة وتاريخ البدء" : "إضافة مرحلة جديدة",
    bodyHtml: `
      <div class="form-grid">
        <div class="form-field full">
          <label class="form-label">اسم المرحلة *</label>
          <input class="input" id="stTitle" value="${esc(s.title)}" placeholder="مثال: مراجعة المدير قبل الرفع" />
        </div>
        <div class="form-field">
          <label class="form-label">المدة (بالساعات)</label>
          <input type="number" step="0.5" min="0.5" class="input ltr" id="stHours" value="${parseDurationHours(s)}" />
          <div style="display:flex;gap:4px;flex-wrap:wrap;margin-top:4px;">
            <button type="button" class="btn btn-xs quick-dur" data-h="0.5">30 د</button>
            <button type="button" class="btn btn-xs quick-dur" data-h="1">1 س</button>
            <button type="button" class="btn btn-xs quick-dur" data-h="4">4 س</button>
            <button type="button" class="btn btn-xs quick-dur" data-h="24">يوم</button>
            <button type="button" class="btn btn-xs quick-dur" data-h="48">يومين</button>
          </div>
        </div>
        <div class="form-field">
          <label class="form-label">تاريخ ووقت البدء</label>
          <input type="datetime-local" class="input ltr" id="stStart" value="${s.startedAt ? toDatetimeLocalValue(s.startedAt) : ""}" />
          <button type="button" class="btn btn-xs btn-soft" id="btnSetStartNow" style="margin-top:4px;align-self:flex-start;">تحديد وقت الآن</button>
        </div>
        <div class="form-field">
          <label class="form-label">المسؤول</label>
          <input class="input" id="stOwner" value="${esc(s.owner)}" />
        </div>
        <div class="form-field">
          <label class="form-label">الحالة</label>
          <select class="select" id="stStatus">
            <option value="${STAGE_STATUS.PENDING}"${s.status === STAGE_STATUS.PENDING ? " selected" : ""}>لم تبدأ</option>
            <option value="${STAGE_STATUS.ACTIVE}"${s.status === STAGE_STATUS.ACTIVE ? " selected" : ""}>جارية الآن (منوّرة)</option>
            <option value="${STAGE_STATUS.BLOCKED}"${s.status === STAGE_STATUS.BLOCKED ? " selected" : ""}>معلقة / انتظار</option>
            <option value="${STAGE_STATUS.DONE}"${s.status === STAGE_STATUS.DONE ? " selected" : ""}>مكتملة</option>
          </select>
        </div>
        <div class="form-field full">
          <label class="form-label">ملاحظة للمانيجر</label>
          <textarea class="textarea" id="stNote">${esc(s.note)}</textarea>
        </div>
      </div>
    `,
    footerHtml: `
      <button class="btn" id="cancelStgModal">إلغاء</button>
      <button class="btn btn-primary" id="saveStgModal">حفظ</button>
    `,
    onMount: (dialog, close) => {
      dialog.querySelectorAll(".quick-dur").forEach((b) => {
        b.onclick = () => {
          dialog.querySelector("#stHours").value = b.dataset.h;
        };
      });
      dialog.querySelector("#btnSetStartNow").onclick = () => {
        dialog.querySelector("#stStart").value = toDatetimeLocalValue(new Date().toISOString());
      };
      dialog.querySelector("#cancelStgModal").onclick = close;
      dialog.querySelector("#saveStgModal").onclick = async () => {
        const title = dialog.querySelector("#stTitle").value.trim();
        if (!title) {
          showToast("اكتب اسم المرحلة", "danger");
          return;
        }
        const rawStart = dialog.querySelector("#stStart").value;
        const status = dialog.querySelector("#stStatus").value;
        const startedAt = rawStart
          ? new Date(rawStart).toISOString()
          : status === STAGE_STATUS.ACTIVE
          ? new Date().toISOString()
          : "";

        const record = {
          id: existing ? existing.id : `stg_${Date.now()}`,
          title,
          durationHours: Math.max(0.25, parseFloat(dialog.querySelector("#stHours").value) || 1),
          owner: dialog.querySelector("#stOwner").value.trim(),
          status,
          startedAt,
          note: dialog.querySelector("#stNote").value.trim(),
          linkOutreach: Boolean(existing?.linkOutreach),
        };
        const next = existing ? list.map((x) => (x.id === existing.id ? record : x)) : [...list, record];
        focusedStageId = record.id;
        close();
        await store.saveStages(next);
        showToast(existing ? "تم حفظ التعديلات" : "تمت إضافة المرحلة", "ok");
      };
    },
  });
}
