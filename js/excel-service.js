// WE Engagement — Excel Parsing, Conflict Analysis, SPOC Matching, VLOOKUP & Export Engine
// Uses SheetJS (XLSX global loaded via CDN in index.html)

import { TASK_STATUS } from "./config.js";

export function normalizeText(val) {
  return String(val ?? "")
    .replace(/\u00A0/g, " ")
    .trim();
}

export function normalizeKey(val) {
  return normalizeText(val)
    .toLowerCase()
    .replace(/\s+/g, " ");
}

export function normalizeId(val) {
  let s = normalizeText(val);
  // Strip trailing ".0" if Excel turned an integer ID into float text
  if (/^\d+\.0+$/.test(s)) s = s.replace(/\.0+$/, "");
  return s.toLowerCase();
}

export function slugify(val) {
  const base = normalizeKey(val)
    .replace(/[^a-z0-9\u0600-\u06FF]+/g, "_")
    .replace(/^_+|_+$/g, "");
  return base || "dept";
}

function hashString(str) {
  let h = 5381;
  for (let i = 0; i < str.length; i++) {
    h = (h * 33) ^ str.charCodeAt(i);
  }
  return (h >>> 0).toString(36);
}

// Expand merged cells in a worksheet so every cell in a merged range gets the top-left value
function expandMerges(ws) {
  const merges = ws["!merges"] || [];
  for (const merge of merges) {
    const startRef = XLSX.utils.encode_cell(merge.s);
    const sourceCell = ws[startRef];
    if (!sourceCell) continue;
    for (let r = merge.s.r; r <= merge.e.r; r++) {
      for (let c = merge.s.c; c <= merge.e.c; c++) {
        if (r === merge.s.r && c === merge.s.c) continue;
        const targetRef = XLSX.utils.encode_cell({ r, c });
        if (!ws[targetRef] || ws[targetRef].v === undefined || ws[targetRef].v === "") {
          ws[targetRef] = { ...sourceCell };
        }
      }
    }
  }
}

function readSheetMatrix(ws) {
  expandMerges(ws);
  return XLSX.utils.sheet_to_json(ws, {
    header: 1,
    raw: false,
    defval: "",
    blankrows: false,
  });
}

function findHeaderCol(headers, candidates) {
  const normHeaders = headers.map((h) => normalizeKey(h));
  for (const cand of candidates) {
    const idx = normHeaders.findIndex((h) => h === cand);
    if (idx !== -1) return idx;
  }
  for (const cand of candidates) {
    const idx = normHeaders.findIndex((h) => h.includes(cand));
    if (idx !== -1) return idx;
  }
  return -1;
}

function parsePositiveInt(val) {
  const cleaned = normalizeText(val).replace(/,/g, "");
  if (!cleaned) return 0;
  const num = parseFloat(cleaned);
  if (!Number.isFinite(num) || num <= 0) return 0;
  return Math.round(num);
}

// Parse KPIs% string into a comparable numeric score (e.g. "100.00%" -> 100, "98.5%" -> 98.5)
// Returns null if blank/non-numeric so we safely treat missing KPIs as tied.
function parseKpiScore(val) {
  const txt = normalizeText(val).replace(/,/g, "");
  if (!txt) return null;
  const hasPct = txt.includes("%");
  const num = parseFloat(txt.replace(/%/g, ""));
  if (!Number.isFinite(num)) return null;
  if (hasPct) return num;
  // Raw decimal ratio like 0.985 or 1 -> normalize to percentage scale
  return num <= 1 && num >= 0 ? num * 100 : num;
}

// Match an Account_Title (and optional Manager) to the best SPOC entry
export function matchSpocForDepartment(accountTitle, manager, spocs) {
  if (!Array.isArray(spocs) || !spocs.length) return null;
  const targetLob = normalizeKey(accountTitle);
  const targetMgr = normalizeKey(manager);

  // 1. Exact LOB match
  let found = spocs.find((s) => normalizeKey(s.lob) === targetLob);
  if (found) return found;

  // 2. Exact alias match
  found = spocs.find(
    (s) => Array.isArray(s.aliases) && s.aliases.some((a) => normalizeKey(a) === targetLob)
  );
  if (found) return found;

  // 3. Partial containment (LOB in Account_Title or vice-versa, ignoring very short < 3 chars)
  found = spocs.find((s) => {
    const lob = normalizeKey(s.lob);
    if (lob.length < 3) return false;
    return targetLob.includes(lob) || lob.includes(targetLob);
  });
  if (found) return found;

  // 4. Alias partial containment
  found = spocs.find(
    (s) =>
      Array.isArray(s.aliases) &&
      s.aliases.some((a) => {
        const na = normalizeKey(a);
        return na.length >= 3 && (targetLob.includes(na) || na.includes(targetLob));
      })
  );
  if (found) return found;

  // 5. Fallback: exact Manager match
  if (targetMgr && targetMgr.length >= 3) {
    found = spocs.find((s) => normalizeKey(s.manager) === targetMgr);
    if (found) return found;
  }

  return null;
}

// ============================================================
// 1. PARSE RAW REPORTING EXCEL (Workbook 1 — Top Performance)
// ============================================================
export async function parseRawReportingExcel(file, spocs = []) {
  const buffer = await file.arrayBuffer();
  const wb = XLSX.read(buffer, { type: "array", cellDates: false });

  // Prefer the first sheet that contains Account_Title or Employee Name (skip Sheet2/Duplicated if first matches)
  let chosenSheetName = wb.SheetNames[0];
  let matrix = [];
  for (const name of wb.SheetNames) {
    const ws = wb.Sheets[name];
    const m = readSheetMatrix(ws);
    if (m.length >= 2) {
      const hdr = m[0].map((c) => normalizeKey(c));
      if (hdr.some((h) => h.includes("account") || h.includes("employee") || h.includes("prm"))) {
        chosenSheetName = name;
        matrix = m;
        break;
      }
    }
  }
  if (!matrix.length) {
    matrix = readSheetMatrix(wb.Sheets[chosenSheetName]);
  }
  if (matrix.length < 2) {
    throw new Error("الملف لا يحتوي على صفوف بيانات صالحة.");
  }

  const headers = matrix[0].map((h) => normalizeText(h));
  const idx = {
    month: findHeaderCol(headers, ["month", "الشهر"]),
    accountTitle: findHeaderCol(headers, ["account_title", "account title", "account", "lob", "department_name", "department"]),
    prmId: findHeaderCol(headers, ["prm id", "prmid", "prm"]),
    tempId: findHeaderCol(headers, ["temp id", "tempid", "temp"]),
    login: findHeaderCol(headers, ["login", "login id", "username", "user id"]),
    employeeName: findHeaderCol(headers, ["employee name", "emp name", "agent name", "name"]),
    manager: findHeaderCol(headers, ["manager", "mgr", "department manager"]),
    kpis: findHeaderCol(headers, ["kpis%", "kpi%", "kpis", "kpi", "score"]),
    activeHC: findHeaderCol(headers, ["active hc", "activehc", "hc", "headcount"]),
    actual2: findHeaderCol(headers, ["actual 2%", "actual2%", "actual", "quota", "target", "required"]),
    site: findHeaderCol(headers, ["site", "location", "on site"]),
  };

  if (idx.accountTitle === -1 || idx.employeeName === -1) {
    throw new Error(
      "لم يتم العثور على الأعمدة الأساسية (Account_Title و Employee Name). تأكد من رفع شيت الـ Reporting الصحيح."
    );
  }

  const rows = [];
  let lastMonth = chosenSheetName;
  const seenKeyCounts = new Map();

  for (let r = 1; r < matrix.length; r++) {
    const line = matrix[r];
    const empName = normalizeText(line[idx.employeeName]);
    const accountTitle = normalizeText(line[idx.accountTitle]);
    const login = idx.login !== -1 ? normalizeText(line[idx.login]) : "";
    const prmId = idx.prmId !== -1 ? normalizeText(line[idx.prmId]) : "";
    const tempId = idx.tempId !== -1 ? normalizeText(line[idx.tempId]) : "";

    // Skip empty trailing rows
    if (!empName && !login && !prmId) continue;
    if (!accountTitle) continue;

    const monthVal = idx.month !== -1 ? normalizeText(line[idx.month]) : "";
    if (monthVal) lastMonth = monthVal;

    const baseKey =
      normalizeId(login) || normalizeId(prmId) || normalizeId(tempId) || `${normalizeKey(accountTitle)}_${r}`;
    const dupCount = (seenKeyCounts.get(baseKey) || 0) + 1;
    seenKeyCounts.set(baseKey, dupCount);
    const empKey = dupCount === 1 ? baseKey : `${baseKey}_${dupCount}`;

    rows.push({
      empKey,
      rowIndex: r + 1,
      month: monthVal || lastMonth,
      accountTitle,
      prmId,
      tempId,
      login,
      employeeName: empName,
      manager: idx.manager !== -1 ? normalizeText(line[idx.manager]) : "",
      kpis: idx.kpis !== -1 ? normalizeText(line[idx.kpis]) : "",
      activeHC: idx.activeHC !== -1 ? parsePositiveInt(line[idx.activeHC]) : 0,
      actual2: idx.actual2 !== -1 ? parsePositiveInt(line[idx.actual2]) : 0,
      site: idx.site !== -1 ? normalizeText(line[idx.site]) : "",
    });
  }

  if (!rows.length) {
    throw new Error("لم يتم العثور على أي موظفين داخل الشيت.");
  }

  // Group by Account_Title
  const groupMap = new Map();
  for (const row of rows) {
    const gk = normalizeKey(row.accountTitle);
    if (!groupMap.has(gk)) {
      groupMap.set(gk, {
        groupKey: gk,
        accountTitle: row.accountTitle,
        month: row.month,
        managers: new Set(),
        sites: new Set(),
        activeHC: 0,
        actual2: 0,
        rows: [],
      });
    }
    const g = groupMap.get(gk);
    g.rows.push(row);
    if (row.manager) g.managers.add(row.manager);
    if (row.site) g.sites.add(row.site);
    if (row.activeHC > g.activeHC) g.activeHC = row.activeHC;
    if (row.actual2 > g.actual2) g.actual2 = row.actual2;
  }

  const cleanDepartments = [];
  const conflictTasks = [];
  const autoQualifiedRows = [];
  let excludedBelowCutoffCount = 0;
  const cycleId = `cycle_${Date.now()}`;
  let order = 0;

  for (const [, g] of groupMap) {
    // Quota is Actual 2%; fallback to 2% of Active HC if blank, or candidate count if both blank
    let quota = g.actual2;
    if (quota <= 0) {
      quota = g.activeHC > 0 ? Math.max(1, Math.round(g.activeHC * 0.02)) : g.rows.length;
    }

    const managersList = Array.from(g.managers);
    const sitesList = Array.from(g.sites);
    const primaryManager = managersList[0] || "";
    const matchedSpoc = matchSpocForDepartment(g.accountTitle, primaryManager, spocs);
    const taskId = `task_${hashString(g.groupKey)}`;

    // Case 1: Fewer or equal candidates than quota -> Everyone qualifies directly
    if (g.rows.length <= quota) {
      autoQualifiedRows.push(...g.rows);
      cleanDepartments.push({
        id: taskId,
        accountTitle: g.accountTitle,
        groupKey: g.groupKey,
        month: g.month || chosenSheetName,
        manager: managersList.join(" / "),
        site: sitesList.join(" / "),
        activeHC: g.activeHC,
        quota,
        totalInDept: g.rows.length,
        candidateCount: g.rows.length,
        spocId: matchedSpoc?.id || "",
        owner: matchedSpoc?.owner || "",
      });
      continue;
    }

    // Case 2: More rows than quota -> Rank by KPIs% descending and check ONLY for a real tie at the cutoff!
    const scored = g.rows.map((r) => ({ row: r, kpiNum: parseKpiScore(r.kpis) }));
    const hasAnyKpi = scored.some((x) => x.kpiNum !== null);

    let strictlyAbove = [];
    let tiedAtCutoff = [];
    let strictlyBelow = [];
    let cutoffKpiLabel = "";

    if (!hasAnyKpi) {
      // No KPI values provided at all -> treat all rows as tied
      tiedAtCutoff = g.rows;
    } else {
      scored.sort((a, b) => (b.kpiNum ?? -Infinity) - (a.kpiNum ?? -Infinity));
      const cutoffItem = scored[quota - 1];
      const cutoffVal = cutoffItem.kpiNum;
      cutoffKpiLabel = cutoffItem.row.kpis || (cutoffVal !== null ? `${cutoffVal}%` : "");
      const EPS = 1e-6;

      for (const item of scored) {
        if (cutoffVal === null) {
          if (item.kpiNum !== null) strictlyAbove.push(item.row);
          else tiedAtCutoff.push(item.row);
        } else if (item.kpiNum !== null && item.kpiNum > cutoffVal + EPS) {
          strictlyAbove.push(item.row);
        } else if (item.kpiNum !== null && Math.abs(item.kpiNum - cutoffVal) <= EPS) {
          tiedAtCutoff.push(item.row);
        } else {
          strictlyBelow.push(item.row);
        }
      }
    }

    const remainingSpots = quota - strictlyAbove.length;
    excludedBelowCutoffCount += strictlyBelow.length;

    if (tiedAtCutoff.length <= remainingSpots) {
      // NO TIE at the cutoff! Top `quota` employees are clearly determined by highest KPIs%.
      const winners = [...strictlyAbove, ...tiedAtCutoff];
      autoQualifiedRows.push(...winners);
      cleanDepartments.push({
        id: taskId,
        accountTitle: g.accountTitle,
        groupKey: g.groupKey,
        month: g.month || chosenSheetName,
        manager: managersList.join(" / "),
        site: sitesList.join(" / "),
        activeHC: g.activeHC,
        quota,
        totalInDept: g.rows.length,
        candidateCount: winners.length,
        spocId: matchedSpoc?.id || "",
        owner: matchedSpoc?.owner || "",
      });
    } else {
      // REAL TIE at the cutoff!
      // Any employees strictly above the cutoff are guaranteed auto-qualified winners.
      if (strictlyAbove.length) {
        autoQualifiedRows.push(...strictlyAbove);
      }
      // ONLY the tied candidates at the cutoff score go to the SPOC for the remaining spots!
      conflictTasks.push({
        id: taskId,
        cycleId,
        order: order++,
        accountTitle: g.accountTitle,
        groupKey: g.groupKey,
        month: g.month || chosenSheetName,
        manager: managersList.join(" / "),
        site: sitesList.join(" / "),
        activeHC: g.activeHC,
        totalQuota: quota,
        autoQualifiedCount: strictlyAbove.length,
        quota: remainingSpots,
        tiedKpiLabel: cutoffKpiLabel,
        candidateCount: tiedAtCutoff.length,
        spocId: matchedSpoc?.id || "",
        spocName: matchedSpoc?.spocName || "",
        owner: matchedSpoc?.owner || "",
        status: TASK_STATUS.PENDING,
        selectedKeys: [],
        note: "",
        candidates: tiedAtCutoff.map((r) => ({
          empKey: r.empKey,
          employeeName: r.employeeName,
          login: r.login,
          prmId: r.prmId,
          tempId: r.tempId,
          manager: r.manager,
          kpis: r.kpis,
          site: r.site,
          month: r.month,
          activeHC: r.activeHC,
          actual2: r.actual2,
        })),
        updatedAt: new Date().toISOString(),
      });
    }
  }

  // Sort conflicts by candidate excess descending so biggest ties appear first
  conflictTasks.sort((a, b) => b.candidateCount - b.quota - (a.candidateCount - a.quota));
  conflictTasks.forEach((t, i) => (t.order = i));

  const cycleMeta = {
    cycleId,
    fileName: file.name,
    sheetName: chosenSheetName,
    monthLabel: rows[0]?.month || chosenSheetName,
    uploadedAt: new Date().toISOString(),
    totalRows: rows.length,
    totalDepartments: groupMap.size,
    cleanDepartmentCount: cleanDepartments.length,
    cleanEmployeeCount: autoQualifiedRows.length,
    excludedBelowCutoffCount,
    conflictDepartmentCount: conflictTasks.length,
    conflictCandidateCount: conflictTasks.reduce((s, t) => s + t.candidateCount, 0),
    conflictQuotaTotal: conflictTasks.reduce((s, t) => s + t.quota, 0),
  };

  return {
    cycleMeta,
    rows,
    autoQualifiedRows,
    cleanDepartments,
    conflictTasks,
  };
}

// ============================================================
// 2. PARSE SPOC EXCEL (Supports Merged Cells & Unlabeled Col G)
// ============================================================
export async function parseSpocExcel(file) {
  const buffer = await file.arrayBuffer();
  const wb = XLSX.read(buffer, { type: "array" });

  // Prefer sheet named SPOCS / SPOC, else first sheet
  const targetName =
    wb.SheetNames.find((n) => normalizeKey(n).includes("spoc")) || wb.SheetNames[0];
  const ws = wb.Sheets[targetName];
  const matrix = readSheetMatrix(ws);

  if (matrix.length < 2) {
    throw new Error("شيت الـ SPOC فارغ أو لا يحتوي على صفوف.");
  }

  const headers = matrix[0].map((h) => normalizeText(h));
  const idx = {
    name: findHeaderCol(headers, ["name", "spoc name", "spoc", "الاسم"]),
    title: findHeaderCol(headers, ["title", "position", "المسمى"]),
    email: findHeaderCol(headers, ["email", "mail", "الإيميل"]),
    phone: findHeaderCol(headers, ["contact number", "phone", "mobile", "contact", "رقم"]),
    lob: findHeaderCol(headers, ["lob", "account_title", "department", "account", "القسم"]),
    manager: findHeaderCol(headers, ["manager", "mgr", "المدير"]),
    owner: findHeaderCol(headers, ["owner", "assignee", "engagement owner", "responsible", "المسؤول"]),
    channel: findHeaderCol(headers, ["preferred channel", "channel", "وسيلة التواصل"]),
    notes: findHeaderCol(headers, ["notes", "note", "preferences", "ملاحظات"]),
  };

  // Match their real screenshot layout where Column G (index 6) has no header and holds Owner!
  if (idx.owner === -1 && headers.length >= 6) {
    // Check if column 6 has text values in body rows
    const hasCol6Data = matrix.slice(1, 15).some((row) => normalizeText(row[6]));
    if (hasCol6Data) idx.owner = 6;
  }

  if (idx.lob === -1 && idx.name === -1) {
    throw new Error("لم يتم التعرف على أعمدة شيت الـ SPOC (تأكد من وجود عمود LOB و Name).");
  }

  const spocs = [];
  const ownersSet = new Set();

  for (let r = 1; r < matrix.length; r++) {
    const row = matrix[r];
    const lob = idx.lob !== -1 ? normalizeText(row[idx.lob]) : "";
    const spocName = idx.name !== -1 ? normalizeText(row[idx.name]) : "";
    const email = idx.email !== -1 ? normalizeText(row[idx.email]) : "";
    const phone = idx.phone !== -1 ? normalizeText(row[idx.phone]) : "";

    // Skip footer/banner notes that have neither LOB nor Name+Contact
    if (!lob && !spocName) continue;
    if (!lob) continue;

    const owner = idx.owner !== -1 ? normalizeText(row[idx.owner]) : "";
    if (owner) ownersSet.add(owner);

    const rawChannel = idx.channel !== -1 ? normalizeKey(row[idx.channel]) : "";
    let preferredChannel = "whatsapp";
    if (rawChannel.includes("email") || rawChannel.includes("mail") || rawChannel.includes("إيميل")) {
      preferredChannel = "email";
    } else if (rawChannel.includes("phone") || rawChannel.includes("call") || rawChannel.includes("مكالم")) {
      preferredChannel = "phone";
    } else if (rawChannel.includes("any") || rawChannel.includes("أي")) {
      preferredChannel = "any";
    }

    spocs.push({
      id: `spoc_${slugify(lob)}_${r}`,
      lob,
      aliases: [],
      manager: idx.manager !== -1 ? normalizeText(row[idx.manager]) : "",
      spocName,
      title: idx.title !== -1 ? normalizeText(row[idx.title]) : "",
      email,
      phone,
      owner,
      preferredChannel,
      notes: idx.notes !== -1 ? normalizeText(row[idx.notes]) : "",
    });
  }

  if (!spocs.length) {
    throw new Error("لم يتم استخراج أي أقسام من الملف.");
  }

  return {
    spocs,
    owners: Array.from(ownersSet),
  };
}

// ============================================================
// 3. PARSE SMC EMAIL RETURN EXCEL & RUN VLOOKUP
// ============================================================
export async function parseSmcEmailExcel(file) {
  const buffer = await file.arrayBuffer();
  const wb = XLSX.read(buffer, { type: "array" });
  const ws = wb.Sheets[wb.SheetNames[0]];
  const matrix = readSheetMatrix(ws);

  if (matrix.length < 2) {
    throw new Error("ملف SMC لا يحتوي على بيانات.");
  }

  const headers = matrix[0].map((h) => normalizeText(h));
  const mapping = {
    login: findHeaderCol(headers, ["login", "login id", "username"]),
    prmId: findHeaderCol(headers, ["prm id", "prmid", "prm"]),
    tempId: findHeaderCol(headers, ["temp id", "tempid"]),
    employeeName: findHeaderCol(headers, ["employee name", "name"]),
    emailPrimary: findHeaderCol(headers, ["email (primary corporate)", "primary email", "email 1", "email1", "email"]),
    emailSecondary: findHeaderCol(headers, ["email (secondary corporate)", "secondary email", "email 2", "email2"]),
    department: findHeaderCol(headers, ["department_name", "department", "lob", "account_title"]),
    onSite: findHeaderCol(headers, ["on site", "onsite", "site"]),
  };

  // Fallback for secondary email if two email columns exist
  if (mapping.emailSecondary === -1 || mapping.emailSecondary === mapping.emailPrimary) {
    const secondMailIdx = headers.findIndex(
      (h, i) => i !== mapping.emailPrimary && normalizeKey(h).includes("email")
    );
    mapping.emailSecondary = secondMailIdx;
  }

  const rows = [];
  for (let r = 1; r < matrix.length; r++) {
    const line = matrix[r];
    if (!line.some((c) => normalizeText(c))) continue;
    rows.push(line.map((c) => normalizeText(c)));
  }

  return {
    fileName: file.name,
    uploadedAt: new Date().toISOString(),
    headers,
    mapping,
    rowCount: rows.length,
    rows,
  };
}

export function runVlookup(winners, smcDataset, lookupKeyMode = "auto", customMapping = null) {
  if (!smcDataset || !smcDataset.rows?.length) {
    return winners.map((w) => ({
      ...w,
      emailPrimary: w.emailPrimary || "",
      emailSecondary: w.emailSecondary || "",
      onSite: w.onSite ?? inferOnSite(w.site),
      matchedBy: null,
    }));
  }

  const map = customMapping || smcDataset.mapping;
  const byLogin = new Map();
  const byPrm = new Map();
  const byTemp = new Map();
  const byName = new Map();

  for (const row of smcDataset.rows) {
    const rec = {
      emailPrimary: map.emailPrimary >= 0 ? row[map.emailPrimary] || "" : "",
      emailSecondary: map.emailSecondary >= 0 ? row[map.emailSecondary] || "" : "",
      onSite: map.onSite >= 0 ? row[map.onSite] || "" : "",
    };
    const l = map.login >= 0 ? normalizeId(row[map.login]) : "";
    const p = map.prmId >= 0 ? normalizeId(row[map.prmId]) : "";
    const t = map.tempId >= 0 ? normalizeId(row[map.tempId]) : "";
    const n = map.employeeName >= 0 ? normalizeKey(row[map.employeeName]) : "";

    if (l && !byLogin.has(l)) byLogin.set(l, rec);
    if (p && !byPrm.has(p)) byPrm.set(p, rec);
    if (t && !byTemp.has(t)) byTemp.set(t, rec);
    if (n && !byName.has(n)) byName.set(n, rec);
  }

  return winners.map((w) => {
    const wl = normalizeId(w.login);
    const wp = normalizeId(w.prmId);
    const wt = normalizeId(w.tempId);
    const wn = normalizeKey(w.employeeName);

    let hit = null;
    let matchedBy = null;

    if (lookupKeyMode === "login") {
      if (wl && byLogin.has(wl)) { hit = byLogin.get(wl); matchedBy = "Login"; }
    } else if (lookupKeyMode === "prmId") {
      if (wp && byPrm.has(wp)) { hit = byPrm.get(wp); matchedBy = "PRM ID"; }
    } else if (lookupKeyMode === "tempId") {
      if (wt && byTemp.has(wt)) { hit = byTemp.get(wt); matchedBy = "Temp ID"; }
    } else {
      // Smart Cascade: Login -> PRM ID -> Temp ID -> Name
      if (wl && byLogin.has(wl)) { hit = byLogin.get(wl); matchedBy = "Login"; }
      else if (wp && byPrm.has(wp)) { hit = byPrm.get(wp); matchedBy = "PRM ID"; }
      else if (wt && byTemp.has(wt)) { hit = byTemp.get(wt); matchedBy = "Temp ID"; }
      else if (wn && byName.has(wn)) { hit = byName.get(wn); matchedBy = "Name"; }
    }

    return {
      ...w,
      emailPrimary: w.manualEmailPrimary ?? (hit?.emailPrimary || ""),
      emailSecondary: w.manualEmailSecondary ?? (hit?.emailSecondary || ""),
      onSite: w.manualOnSite ?? (hit?.onSite !== "" && hit?.onSite !== undefined ? hit.onSite : inferOnSite(w.site)),
      matchedBy,
    };
  });
}

export function inferOnSite(siteVal) {
  const s = normalizeKey(siteVal);
  if (!s) return "1";
  if (s === "0" || s.includes("wfh") || s.includes("home") || s.includes("remote") || s.includes("off")) {
    return "0";
  }
  return "1";
}

// ============================================================
// 4. EXCEL EXPORTS
// ============================================================
function setColWidths(ws, widths) {
  ws["!cols"] = widths.map((wch) => ({ wch }));
}

export function exportToolTemplateExcel(rows, fileName = "WE_Tool_Template_Final.xlsx", blankEmails = false) {
  const headers = [
    "Login",
    "PRM ID ",
    "Employee Name",
    "Email (primary corporate)",
    "Email (secondary corporate)",
    "Department_name - Department / LOB",
    "on site",
  ];
  const data = [
    headers,
    ...rows.map((r) => [
      r.login || "",
      r.prmId || "",
      r.employeeName || "",
      blankEmails ? "" : r.emailPrimary || "",
      blankEmails ? "" : r.emailSecondary || "",
      r.accountTitle || "",
      r.onSite ?? inferOnSite(r.site),
    ]),
  ];
  const wb = XLSX.utils.book_new();
  const ws = XLSX.utils.aoa_to_sheet(data);
  setColWidths(ws, [14, 14, 28, 32, 32, 34, 10]);
  XLSX.utils.book_append_sheet(wb, ws, "Sheet1");
  XLSX.writeFile(wb, fileName);
}

export function exportFinalReportingExcel(rows, fileName = "WE_Final_Winners_Report.xlsx", monthLabel = "Final") {
  const headers = [
    "Month",
    "Account_Title",
    "PRM ID ",
    "Temp ID ",
    "Login",
    "Employee Name",
    "Manager ",
    "KPIs%",
    "Active HC",
    "Actual 2%",
    "Site",
    "Resolution Status",
    "SPOC Note",
  ];
  const data = [
    headers,
    ...rows.map((r) => [
      r.month || monthLabel,
      r.accountTitle || "",
      r.prmId || "",
      r.tempId || "",
      r.login || "",
      r.employeeName || "",
      r.manager || "",
      r.kpis || "",
      r.activeHC || "",
      r.actual2 || "",
      r.site || "",
      r.sourceType === "conflict" ? "SPOC Selected" : "Auto-Qualified",
      r.spocNote || "",
    ]),
  ];
  const wb = XLSX.utils.book_new();
  const ws = XLSX.utils.aoa_to_sheet(data);
  setColWidths(ws, [12, 30, 12, 12, 12, 28, 22, 10, 11, 11, 14, 16, 32]);
  XLSX.utils.book_append_sheet(wb, ws, String(monthLabel || "Final").slice(0, 30));
  XLSX.writeFile(wb, fileName);
}

export function exportDuplicatedWorkbook(allRows, conflictTasks, fileName = "WE_Top_Performance_Duplicated.xlsx", monthLabel = "Report") {
  const wb = XLSX.utils.book_new();
  const mainHeaders = [
    "Month",
    "Account_Title",
    "PRM ID ",
    "Temp ID ",
    "Login",
    "Employee Name",
    "Manager ",
    "KPIs%",
    "Active HC",
    "Actual 2%",
    "Site",
  ];
  const mainData = [
    mainHeaders,
    ...allRows.map((r) => [
      r.month, r.accountTitle, r.prmId, r.tempId, r.login,
      r.employeeName, r.manager, r.kpis, r.activeHC, r.actual2, r.site,
    ]),
  ];
  const ws1 = XLSX.utils.aoa_to_sheet(mainData);
  setColWidths(ws1, [12, 30, 12, 12, 12, 28, 22, 10, 11, 11, 14]);
  XLSX.utils.book_append_sheet(wb, ws1, String(monthLabel || "Report").slice(0, 30));

  const dupHeaders = [...mainHeaders, "Owner", "SPOC", "Selected", "Note"];
  const dupData = [dupHeaders];
  for (const task of conflictTasks) {
    const selectedSet = new Set(task.selectedKeys || []);
    for (const c of task.candidates || []) {
      dupData.push([
        c.month || task.month,
        task.accountTitle,
        c.prmId,
        c.tempId,
        c.login,
        c.employeeName,
        c.manager || task.manager,
        c.kpis,
        c.activeHC || task.activeHC,
        c.actual2 || task.quota,
        c.site || task.site,
        task.owner || "",
        task.spocName || "",
        selectedSet.has(c.empKey) ? "YES" : "",
        task.note || "",
      ]);
    }
  }
  const ws2 = XLSX.utils.aoa_to_sheet(dupData);
  setColWidths(ws2, [12, 30, 12, 12, 12, 28, 22, 10, 11, 11, 14, 18, 20, 10, 30]);
  XLSX.utils.book_append_sheet(wb, ws2, "Duplicated");
  XLSX.writeFile(wb, fileName);
}

export function exportSpocDirectoryExcel(spocs, fileName = "WE_SPOC_Directory.xlsx", blankTemplate = false) {
  const headers = [
    "Name",
    "Title",
    "Email",
    "Contact Number",
    "LOB",
    "Manager",
    "Owner",
    "Preferred Channel",
    "Notes",
  ];
  const rows = blankTemplate
    ? [
        [
          "أحمد محمد",
          "Supervisor",
          "spoc.example@te.eg",
          "01500000000",
          "GSM Prepaid",
          "Ayman Karam",
          "سارة محمود",
          "WhatsApp",
          "بيرد سريع على الواتساب",
        ],
        [
          "مريم علي",
          "Team Leader",
          "spoc2.example@te.eg",
          "01500000001",
          "Technical VIP",
          "Hossam Helmy",
          "أحمد سامي",
          "Email",
          "بيفضل الإيميل الرسمي فقط",
        ],
      ]
    : spocs.map((s) => [
        s.spocName || "",
        s.title || "",
        s.email || "",
        s.phone || "",
        s.lob || "",
        s.manager || "",
        s.owner || "",
        s.preferredChannel || "whatsapp",
        s.notes || "",
      ]);

  const wb = XLSX.utils.book_new();
  const ws = XLSX.utils.aoa_to_sheet([headers, ...rows]);
  setColWidths(ws, [24, 18, 30, 20, 30, 22, 18, 16, 36]);
  XLSX.utils.book_append_sheet(wb, ws, "SPOCS");
  XLSX.writeFile(wb, fileName);
}
