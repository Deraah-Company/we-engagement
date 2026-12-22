// WE Engagement — Page 4: SPOC Directory (Owner Drop-Target Cards + Draggable Department Cards + Detail Table)

import { CHANNELS } from "./config.js";
import { store } from "./store.js";
import { parseSpocExcel, exportSpocDirectoryExcel, normalizeKey, slugify } from "./excel-service.js";
import { ICONS, esc, getInitials, channelLabel, showToast, openModal } from "./ui-helpers.js";

let draggedSpocId = null;

export function renderSpocsView(container) {
  const { spocs, teamMembers, spocSearch, spocOwnerFilter, spocDetailOwner } = store.state;

  // If user clicked "التفاصيل" on a specific Owner Card -> show that Owner's Full Table View
  if (spocDetailOwner !== null) {
    renderOwnerSpocDetailTable(container, spocDetailOwner);
    return;
  }

  const q = normalizeKey(spocSearch);
  const filteredDepts = spocs.filter((s) => {
    if (spocOwnerFilter === "__unassigned__" && s.owner) return false;
    if (spocOwnerFilter !== "all" && spocOwnerFilter !== "__unassigned__" && s.owner !== spocOwnerFilter) {
      return false;
    }
    if (q) {
      const hay = `${s.lob} ${(s.aliases || []).join(" ")} ${s.manager} ${s.spocName} ${s.phone} ${s.owner}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });

  const unassignedCount = spocs.filter((s) => !s.owner).length;

  container.innerHTML = `
    <div class="page-head">
      <div>
        <h1 class="page-title">دليل الـ SPOC وتوزيع الأقسام</h1>
        <div class="page-meta-sub">اسحب أي قسم بالماوس وأفلته داخل كارت المسؤول — أو اضغط تفاصيل لعرض جدوله</div>
      </div>

      <div class="head-actions">
        <input type="file" id="spocFileInput" accept=".xlsx,.xls,.csv" class="hidden" />
        <button class="btn btn-soft" id="btnAddOwnerQuick">${ICONS.plus}<span>إضافة مسؤول</span></button>
        <button class="btn btn-primary" id="btnAddSpoc">${ICONS.plus}<span>إضافة قسم</span></button>
        <button class="btn" id="btnSpocUpload">${ICONS.upload}<span>رفع شيت</span></button>
        <button class="btn" id="btnSpocTemplate">${ICONS.download}<span>نموذج</span></button>
        <button class="btn" id="btnSpocExport">${ICONS.download}<span>تصدير</span></button>
      </div>
    </div>

    <!-- TOP: TEAM MEMBER DROP-TARGET CARDS -->
    <div class="section-label-row">
      <span class="section-label">المسؤولين (<span class="num">${teamMembers.length}</span>)</span>
      ${
        unassignedCount > 0
          ? `<span class="badge badge-warn">يوجد ${unassignedCount} قسم غير معيّن</span>`
          : ""
      }
    </div>

    <div class="spoc-owners-grid">
      ${teamMembers
        .map((ownerName) => {
          const owned = spocs.filter((s) => s.owner === ownerName);
          return `
            <div class="spoc-owner-card" data-drop-owner="${esc(ownerName)}">
              <div class="spoc-owner-head">
                <div class="owner-identity">
                  <div class="owner-avatar" style="width:40px;height:40px;font-size:14px;">${esc(getInitials(ownerName))}</div>
                  <div>
                    <div style="font-size:15.5px;font-weight:700;">${esc(ownerName)}</div>
                    <div style="font-size:12px;color:var(--ink-muted);"><span class="num">${owned.length}</span> قسم</div>
                  </div>
                </div>
                <div style="display:flex;gap:4px;">
                  <button class="btn btn-xs btn-rename-owner" data-owner="${esc(ownerName)}" title="تعديل الاسم">${ICONS.edit}</button>
                  <button class="btn btn-xs btn-danger-ghost btn-remove-owner" data-owner="${esc(ownerName)}" title="حذف المسؤول">${ICONS.trash}</button>
                </div>
              </div>

              <div class="spoc-owner-chips">
                ${
                  owned.length
                    ? owned
                        .map(
                          (s) =>
                            `<span class="spoc-mini-chip ltr" draggable="true" data-drag-spoc="${esc(s.id)}">${esc(s.lob)}</span>`
                        )
                        .join("")
                    : `<span style="font-size:12px;color:var(--ink-muted);">اسحب الأقسام هنا</span>`
                }
              </div>

              <div class="spoc-owner-foot">
                <span style="font-size:11.5px;color:var(--ink-muted);">منطقة إفلات للأقسام</span>
                <button class="btn btn-sm btn-soft btn-open-owner-detail" data-owner="${esc(ownerName)}">
                  <span>التفاصيل</span>${ICONS.chevronLeft}
                </button>
              </div>
            </div>
          `;
        })
        .join("")}
    </div>

    <!-- BOTTOM: DRAGGABLE DEPARTMENT CARDS -->
    <div class="toolbar">
      <div class="toolbar-group">
        <span class="section-label">الأقسام (<span class="num">${filteredDepts.length}</span>)</span>
        <input
          type="search"
          class="input input-sm"
          id="spocSearchInput"
          placeholder="بحث بالقسم أو الـ SPOC..."
          value="${esc(spocSearch)}"
          style="min-width:220px;"
        />
        <select class="select select-sm" id="spocOwnerFilter">
          <option value="all"${spocOwnerFilter === "all" ? " selected" : ""}>كل الأقسام</option>
          <option value="__unassigned__"${spocOwnerFilter === "__unassigned__" ? " selected" : ""}>غير معيّن فقط (${unassignedCount})</option>
          ${teamMembers
            .map((m) => `<option value="${esc(m)}"${spocOwnerFilter === m ? " selected" : ""}>${esc(m)}</option>`)
            .join("")}
        </select>
      </div>

      <div class="unassigned-drop-zone" id="unassignDropZone" data-drop-owner="">
        <span style="font-size:12px;color:var(--ink-secondary);">أفلت قسماً هنا لإلغاء تعيينه</span>
      </div>
    </div>

    <div class="spoc-depts-grid">
      ${
        filteredDepts.length === 0
          ? `<div class="empty-box" style="grid-column:1/-1;"><p class="empty-title">لا توجد أقسام مطابقة</p></div>`
          : filteredDepts
              .map(
                (s) => `
          <div class="draggable-dept-card" draggable="true" data-drag-spoc="${esc(s.id)}">
            <div style="display:flex;align-items:flex-start;justify-content:space-between;gap:8px;">
              <div style="display:flex;align-items:center;gap:6px;min-width:0;">
                <span class="drag-grip">${ICONS.grip}</span>
                <span class="ltr" style="font-weight:700;font-size:14px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${esc(s.lob)}</span>
              </div>
              <button class="btn btn-xs btn-edit-spoc" data-spoc-id="${esc(s.id)}" title="تعديل">${ICONS.edit}</button>
            </div>

            <div style="font-size:12px;color:var(--ink-muted);display:flex;justify-content:space-between;gap:6px;">
              <span>${esc(s.spocName || "بدون SPOC")}</span>
              <span>${esc(s.manager || "")}</span>
            </div>

            <div style="display:flex;align-items:center;justify-content:space-between;gap:6px;margin-top:2px;">
              ${
                s.owner
                  ? `<span class="badge badge-purple">${esc(s.owner)}</span>`
                  : `<span class="badge badge-warn">غير معيّن</span>`
              }
              <span class="badge badge-neutral">${channelLabel(s.preferredChannel)}</span>
            </div>
          </div>
        `
              )
              .join("")
      }
    </div>
  `;

  bindSpocBoardEvents(container);
}

// ============================================================
// OWNER DETAIL TABLE VIEW (Clicked "التفاصيل" on an Owner Card)
// ============================================================
function renderOwnerSpocDetailTable(container, ownerName) {
  const owned = store.state.spocs.filter((s) => s.owner === ownerName);

  container.innerHTML = `
    <div class="page-head">
      <div style="display:flex;align-items:center;gap:12px;flex-wrap:wrap;">
        <button class="btn btn-sm" id="btnBackSpocBoard">${ICONS.arrowRight}<span>الرجوع للدليل</span></button>
        <div>
          <h1 class="page-title">${esc(ownerName)}</h1>
          <div class="page-meta-sub"><strong class="num">${owned.length}</strong> قسم تابع له</div>
        </div>
      </div>
      <div class="head-actions">
        <button class="btn btn-primary" id="btnAddSpocForOwner">${ICONS.plus}<span>إضافة قسم لـ ${esc(ownerName)}</span></button>
      </div>
    </div>

    <div class="table-wrap">
      <table class="data-table">
        <thead>
          <tr>
            <th class="col-right">القسم (LOB)</th>
            <th class="col-right">المدير (Manager)</th>
            <th class="col-right">الـ SPOC</th>
            <th class="col-center">رقم التواصل</th>
            <th class="col-center">الإيميل</th>
            <th class="col-right">التفضيل والملاحظات</th>
            <th class="col-center">المسؤول</th>
            <th class="col-center">إجراء</th>
          </tr>
        </thead>
        <tbody>
          ${
            owned.length === 0
              ? `<tr><td colspan="8" class="col-center" style="padding:36px;color:var(--ink-muted);">لا توجد أقسام معينة لـ ${esc(ownerName)} حالياً — اسحب أقساماً لكارته من الدليل أو أضف قسماً جديداً.</td></tr>`
              : owned
                  .map(
                    (s) => `
            <tr>
              <td class="col-right">
                <div class="ltr" style="font-weight:700;">${esc(s.lob)}</div>
                ${s.aliases?.length ? `<div class="ltr" style="font-size:11.5px;color:var(--ink-muted);">${esc(s.aliases.join(" • "))}</div>` : ""}
              </td>
              <td class="col-right">${esc(s.manager || "-")}</td>
              <td class="col-right">
                <div style="font-weight:600;">${esc(s.spocName || "-")}</div>
                ${s.title ? `<div style="font-size:11.5px;color:var(--ink-muted);">${esc(s.title)}</div>` : ""}
              </td>
              <td class="col-center num">${esc(s.phone || "-")}</td>
              <td class="col-center ltr" style="font-size:12.5px;">${esc(s.email || "-")}</td>
              <td class="col-right" style="max-width:250px;">
                <span class="badge badge-neutral" style="margin-bottom:3px;">${channelLabel(s.preferredChannel)}</span>
                ${s.notes ? `<div style="font-size:12px;color:var(--ink-secondary);">${esc(s.notes)}</div>` : ""}
              </td>
              <td class="col-center">
                <select class="select select-sm spoc-move-owner" data-spoc-id="${esc(s.id)}">
                  <option value="">غير معيّن</option>
                  ${store.state.teamMembers
                    .map((m) => `<option value="${esc(m)}"${s.owner === m ? " selected" : ""}>${esc(m)}</option>`)
                    .join("")}
                </select>
              </td>
              <td class="col-center">
                <div style="display:inline-flex;gap:4px;">
                  <button class="btn btn-xs btn-edit-spoc" data-spoc-id="${esc(s.id)}">${ICONS.edit}</button>
                  <button class="btn btn-xs btn-danger-ghost btn-del-spoc" data-spoc-id="${esc(s.id)}">${ICONS.trash}</button>
                </div>
              </td>
            </tr>
          `
                  )
                  .join("")
          }
        </tbody>
      </table>
    </div>
  `;

  container.querySelector("#btnBackSpocBoard")?.addEventListener("click", () => {
    store.setState({ spocDetailOwner: null });
  });

  container.querySelector("#btnAddSpocForOwner")?.addEventListener("click", () => {
    openSpocFormModal(null, ownerName);
  });

  container.querySelectorAll(".spoc-move-owner").forEach((sel) => {
    sel.addEventListener("change", async () => {
      const id = sel.dataset.spocId;
      const next = store.state.spocs.map((s) => (s.id === id ? { ...s, owner: sel.value } : s));
      await store.saveSpocs(next);
      showToast("تم نقل القسم", "ok");
    });
  });

  bindEditDeleteSpocButtons(container);
}

// ============================================================
// DRAG & DROP + BOARD INTERACTIONS
// ============================================================
function bindSpocBoardEvents(container) {
  // Search & Filter
  const searchInp = container.querySelector("#spocSearchInput");
  searchInp?.addEventListener("input", (e) => {
    const pos = e.target.selectionStart;
    store.setState({ spocSearch: e.target.value });
    const next = document.querySelector("#spocSearchInput");
    if (next) {
      next.focus();
      next.setSelectionRange(pos, pos);
    }
  });

  container.querySelector("#spocOwnerFilter")?.addEventListener("change", (e) => {
    store.setState({ spocOwnerFilter: e.target.value });
  });

  // Add Owner Modal
  container.querySelector("#btnAddOwnerQuick")?.addEventListener("click", () => {
    openModal({
      title: "إضافة مسؤول جديد",
      bodyHtml: `
        <div class="form-field">
          <label class="form-label">اسم المسؤول</label>
          <input class="input" id="addOwnerNameInput" placeholder="مثال: ندى أحمد" />
        </div>
      `,
      footerHtml: `
        <button class="btn" id="cancelAddOwner">إلغاء</button>
        <button class="btn btn-primary" id="saveAddOwner">إضافة</button>
      `,
      onMount: (dialog, close) => {
        const inp = dialog.querySelector("#addOwnerNameInput");
        inp.focus();
        dialog.querySelector("#cancelAddOwner").onclick = close;
        const submit = async () => {
          const val = inp.value.trim();
          if (!val) return;
          if (store.state.teamMembers.includes(val)) {
            showToast("الاسم موجود بالفعل", "danger");
            return;
          }
          close();
          await store.saveSpocs(store.state.spocs, [...store.state.teamMembers, val]);
          showToast(`تمت إضافة ${val}`, "ok");
        };
        dialog.querySelector("#saveAddOwner").onclick = submit;
        inp.addEventListener("keydown", (e) => {
          if (e.key === "Enter") submit();
        });
      },
    });
  });

  // Rename / Delete Owner
  container.querySelectorAll(".btn-rename-owner").forEach((btn) => {
    btn.addEventListener("click", (e) => {
      e.stopPropagation();
      const oldName = btn.dataset.owner;
      openModal({
        title: "تعديل اسم المسؤول",
        bodyHtml: `<input class="input" id="renameOwnerInp" value="${esc(oldName)}" style="width:100%;" />`,
        footerHtml: `
          <button class="btn" id="cancelRen">إلغاء</button>
          <button class="btn btn-primary" id="saveRen">حفظ</button>
        `,
        onMount: (dialog, close) => {
          const inp = dialog.querySelector("#renameOwnerInp");
          inp.focus();
          dialog.querySelector("#cancelRen").onclick = close;
          dialog.querySelector("#saveRen").onclick = async () => {
            const newName = inp.value.trim();
            if (!newName || newName === oldName) {
              close();
              return;
            }
            close();
            const nextTeam = store.state.teamMembers.map((m) => (m === oldName ? newName : m));
            const nextSpocs = store.state.spocs.map((s) => (s.owner === oldName ? { ...s, owner: newName } : s));
            await store.saveSpocs(nextSpocs, nextTeam);
            showToast("تم تعديل الاسم", "ok");
          };
        },
      });
    });
  });

  container.querySelectorAll(".btn-remove-owner").forEach((btn) => {
    btn.addEventListener("click", (e) => {
      e.stopPropagation();
      const name = btn.dataset.owner;
      openModal({
        title: "حذف مسؤول",
        bodyHtml: `<p style="margin:0;">سيتم حذف <strong>${esc(name)}</strong> وتحويل أقسامه إلى "غير معيّن".</p>`,
        footerHtml: `
          <button class="btn" id="cancelRemOwner">إلغاء</button>
          <button class="btn btn-primary" style="background:var(--status-danger);border-color:var(--status-danger);" id="confirmRemOwner">حذف</button>
        `,
        onMount: (dialog, close) => {
          dialog.querySelector("#cancelRemOwner").onclick = close;
          dialog.querySelector("#confirmRemOwner").onclick = async () => {
            close();
            const nextTeam = store.state.teamMembers.filter((m) => m !== name);
            const nextSpocs = store.state.spocs.map((s) => (s.owner === name ? { ...s, owner: "" } : s));
            await store.saveSpocs(nextSpocs, nextTeam);
            showToast("تم حذف المسؤول", "ok");
          };
        },
      });
    });
  });

  // Open Owner Detail Table ("التفاصيل")
  container.querySelectorAll(".btn-open-owner-detail").forEach((btn) => {
    btn.addEventListener("click", () => {
      store.setState({ spocDetailOwner: btn.dataset.owner });
    });
  });

  // Add SPOC, Template, Export, Upload
  container.querySelector("#btnAddSpoc")?.addEventListener("click", () => openSpocFormModal(null));
  container.querySelector("#btnSpocTemplate")?.addEventListener("click", () => {
    exportSpocDirectoryExcel([], "WE_SPOC_Directory_Template.xlsx", true);
    showToast("تم تحميل نموذج شيت الـ SPOC", "ok");
  });
  container.querySelector("#btnSpocExport")?.addEventListener("click", () => {
    exportSpocDirectoryExcel(store.state.spocs, "WE_SPOC_Directory_Backup.xlsx", false);
    showToast("تم تصدير الدليل", "ok");
  });

  const fileInput = container.querySelector("#spocFileInput");
  container.querySelector("#btnSpocUpload")?.addEventListener("click", () => fileInput?.click());
  fileInput?.addEventListener("change", async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    e.target.value = "";
    try {
      const parsed = await parseSpocExcel(file);
      openModal({
        title: "رفع شيت الـ SPOC",
        bodyHtml: `<p style="margin:0;">تم قراءة <strong class="num">${parsed.spocs.length}</strong> قسم و <strong class="num">${parsed.owners.length}</strong> مسؤول.</p>`,
        footerHtml: `
          <button class="btn" id="btnMergeSpocs">دمج مع الحالي</button>
          <button class="btn btn-primary" id="btnReplaceSpocs">استبدال بالكامل</button>
        `,
        onMount: (dialog, close) => {
          dialog.querySelector("#btnReplaceSpocs").onclick = async () => {
            close();
            await store.saveSpocs(parsed.spocs, parsed.owners);
            showToast(`تم تحديث الدليل (${parsed.spocs.length} قسم)`, "ok");
          };
          dialog.querySelector("#btnMergeSpocs").onclick = async () => {
            close();
            const map = new Map(store.state.spocs.map((s) => [normalizeKey(s.lob), s]));
            for (const item of parsed.spocs) map.set(normalizeKey(item.lob), item);
            const merged = Array.from(map.values());
            const owners = Array.from(new Set([...store.state.teamMembers, ...parsed.owners]));
            await store.saveSpocs(merged, owners);
            showToast(`تم دمج الدليل (${merged.length} قسم)`, "ok");
          };
        },
      });
    } catch (err) {
      showToast(err.message || "تعذر قراءة الملف", "danger");
    }
  });

  bindEditDeleteSpocButtons(container);

  // Drag & Drop Wiring (Draggable Department Cards + Owner Mini-Chips -> Drop onto Owner Cards or Unassign Zone)
  container.querySelectorAll("[data-drag-spoc]").forEach((el) => {
    el.addEventListener("dragstart", (e) => {
      draggedSpocId = el.dataset.dragSpoc;
      e.dataTransfer.setData("text/plain", draggedSpocId);
      e.dataTransfer.effectAllowed = "move";
      el.classList.add("is-dragging");
    });
    el.addEventListener("dragend", () => {
      draggedSpocId = null;
      el.classList.remove("is-dragging");
      container.querySelectorAll(".drag-over").forEach((z) => z.classList.remove("drag-over"));
    });
  });

  container.querySelectorAll("[data-drop-owner]").forEach((zone) => {
    zone.addEventListener("dragover", (e) => {
      e.preventDefault();
      e.dataTransfer.dropEffect = "move";
      zone.classList.add("drag-over");
    });
    zone.addEventListener("dragleave", (e) => {
      if (!zone.contains(e.relatedTarget)) {
        zone.classList.remove("drag-over");
      }
    });
    zone.addEventListener("drop", async (e) => {
      e.preventDefault();
      zone.classList.remove("drag-over");
      const spocId = e.dataTransfer.getData("text/plain") || draggedSpocId;
      const targetOwner = zone.dataset.dropOwner;
      if (!spocId) return;

      const item = store.state.spocs.find((s) => s.id === spocId);
      if (!item || item.owner === targetOwner) return;

      const nextSpocs = store.state.spocs.map((s) =>
        s.id === spocId ? { ...s, owner: targetOwner } : s
      );
      await store.saveSpocs(nextSpocs);
      showToast(
        targetOwner ? `تم نقل ${item.lob} إلى ${targetOwner}` : `تم إلغاء تعيين ${item.lob}`,
        "ok"
      );
    });
  });
}

function bindEditDeleteSpocButtons(container) {
  container.querySelectorAll(".btn-edit-spoc").forEach((btn) => {
    btn.addEventListener("click", (e) => {
      e.stopPropagation();
      const item = store.state.spocs.find((s) => s.id === btn.dataset.spocId);
      if (item) openSpocFormModal(item);
    });
  });

  container.querySelectorAll(".btn-del-spoc").forEach((btn) => {
    btn.addEventListener("click", (e) => {
      e.stopPropagation();
      const id = btn.dataset.spocId;
      const item = store.state.spocs.find((s) => s.id === id);
      if (!item) return;
      openModal({
        title: "حذف قسم",
        bodyHtml: `<p style="margin:0;">هل تريد حذف <strong>${esc(item.lob)}</strong>؟</p>`,
        footerHtml: `
          <button class="btn" id="cancelDel">إلغاء</button>
          <button class="btn btn-primary" style="background:var(--status-danger);border-color:var(--status-danger);" id="confirmDel">حذف</button>
        `,
        onMount: (dialog, close) => {
          dialog.querySelector("#cancelDel").onclick = close;
          dialog.querySelector("#confirmDel").onclick = async () => {
            close();
            await store.saveSpocs(store.state.spocs.filter((s) => s.id !== id));
            showToast("تم الحذف", "ok");
          };
        },
      });
    });
  });
}

function openSpocFormModal(existing, defaultOwner = "") {
  const s = existing || {
    lob: "",
    aliases: [],
    manager: "",
    spocName: "",
    title: "",
    phone: "",
    email: "",
    owner: defaultOwner || "",
    preferredChannel: "whatsapp",
    notes: "",
  };

  openModal({
    title: existing ? "تعديل القسم والـ SPOC" : "إضافة قسم جديد",
    wide: true,
    bodyHtml: `
      <div class="form-grid">
        <div class="form-field">
          <label class="form-label">اسم القسم (LOB / Account_Title) *</label>
          <input class="input ltr" id="fLob" value="${esc(s.lob)}" placeholder="GSM Prepaid" />
        </div>
        <div class="form-field">
          <label class="form-label">المدير (Manager)</label>
          <input class="input" id="fManager" value="${esc(s.manager)}" />
        </div>
        <div class="form-field">
          <label class="form-label">اسم الـ SPOC</label>
          <input class="input" id="fSpocName" value="${esc(s.spocName)}" />
        </div>
        <div class="form-field">
          <label class="form-label">المسمى الوظيفي (Title)</label>
          <input class="input" id="fTitle" value="${esc(s.title)}" />
        </div>
        <div class="form-field">
          <label class="form-label">رقم التواصل</label>
          <input class="input ltr" id="fPhone" value="${esc(s.phone)}" />
        </div>
        <div class="form-field">
          <label class="form-label">البريد الإلكتروني</label>
          <input class="input ltr" id="fEmail" value="${esc(s.email)}" />
        </div>
        <div class="form-field">
          <label class="form-label">المسؤول (Owner)</label>
          <select class="select" id="fOwner">
            <option value="">غير معيّن</option>
            ${store.state.teamMembers
              .map((m) => `<option value="${esc(m)}"${s.owner === m ? " selected" : ""}>${esc(m)}</option>`)
              .join("")}
          </select>
        </div>
        <div class="form-field">
          <label class="form-label">وسيلة التواصل المفضلة</label>
          <select class="select" id="fChannel">
            ${CHANNELS.map(
              (c) => `<option value="${c.id}"${s.preferredChannel === c.id ? " selected" : ""}>${c.short} (${c.label})</option>`
            ).join("")}
          </select>
        </div>
        <div class="form-field full">
          <label class="form-label">أسماء بديلة للقسم في الـ Reporting (مفصولة بفاصلة)</label>
          <input class="input ltr" id="fAliases" value="${esc((s.aliases || []).join(", "))}" />
        </div>
        <div class="form-field full">
          <label class="form-label">ملاحظات وتفضيلات التواصل</label>
          <textarea class="textarea" id="fNotes">${esc(s.notes)}</textarea>
        </div>
      </div>
    `,
    footerHtml: `
      <button class="btn" id="btnCancelSpoc">إلغاء</button>
      <button class="btn btn-primary" id="btnSaveSpoc">حفظ</button>
    `,
    onMount: (dialog, close) => {
      dialog.querySelector("#btnCancelSpoc").onclick = close;
      dialog.querySelector("#btnSaveSpoc").onclick = async () => {
        const lob = dialog.querySelector("#fLob").value.trim();
        if (!lob) {
          showToast("اكتب اسم القسم", "danger");
          return;
        }
        const aliases = dialog
          .querySelector("#fAliases")
          .value.split(",")
          .map((x) => x.trim())
          .filter(Boolean);

        const record = {
          id: existing ? existing.id : `spoc_${slugify(lob)}_${Date.now()}`,
          lob,
          aliases,
          manager: dialog.querySelector("#fManager").value.trim(),
          spocName: dialog.querySelector("#fSpocName").value.trim(),
          title: dialog.querySelector("#fTitle").value.trim(),
          phone: dialog.querySelector("#fPhone").value.trim(),
          email: dialog.querySelector("#fEmail").value.trim(),
          owner: dialog.querySelector("#fOwner").value.trim(),
          preferredChannel: dialog.querySelector("#fChannel").value,
          notes: dialog.querySelector("#fNotes").value.trim(),
        };

        const nextSpocs = existing
          ? store.state.spocs.map((x) => (x.id === existing.id ? record : x))
          : [record, ...store.state.spocs];

        close();
        await store.saveSpocs(nextSpocs);
        showToast(existing ? "تم حفظ التعديلات" : "تمت إضافة القسم", "ok");
      };
    },
  });
}
