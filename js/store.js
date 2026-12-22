// WE Engagement — Central Reactive Store

import { TASK_STATUS } from "./config.js";
import { firebaseService } from "./firebase-service.js";
import { saveLocalData, loadLocalData, deleteLocalData } from "./local-db.js";
import { matchSpocForDepartment, normalizeKey } from "./excel-service.js";

const LOCAL_KEYS = {
  RAW_DATASET: "raw_reporting_dataset",
  SMC_DATASET: "smc_email_dataset",
  MANUAL_OVERRIDES: "vlookup_manual_overrides",
};

class AppStore {
  constructor() {
    this.state = {
      route: "upload", // upload | outreach | vlookup | spocs
      ready: false,

      // Cloud-synced (Firebase Firestore)
      spocs: [],
      teamMembers: [],
      cloudCycle: null,
      tasks: [],
      stages: [],

      // Local-only (IndexedDB on coordinator's browser)
      localRaw: null,
      localSmc: null,
      manualOverrides: {},

      // UI state
      selectedOwner: null,     // selected team member in Outreach
      selectedTaskId: null,    // focused single department in Outreach
      outreachShowCompleted: false,
      uploadTab: "conflicts",
      uploadSearch: "",
      uploadOwnerFilter: "all",
      uploadStatusFilter: "all",
      vlookupKeyMode: "auto",
      vlookupSearch: "",
      vlookupFilterStatus: "all",
      vlookupCsrOnly: false,
      vlookupDeptFilter: "all",
      vlookupPage: 1,
      spocSearch: "",
      spocOwnerFilter: "all",
      spocDetailOwner: null,   // owner whose full SPOC table is open
    };

    this.listeners = new Set();
  }

  subscribe(fn) {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  emit() {
    this.listeners.forEach((fn) => fn(this.state));
  }

  setState(patch) {
    Object.assign(this.state, patch);
    this.emit();
  }

  openTaskInOutreach(task) {
    const ownerKey = this.getTaskOwner(task) || "__unassigned__";
    if (window.location.hash !== "#/outreach") {
      window.location.hash = "#/outreach";
    }
    this.setState({
      route: "outreach",
      selectedOwner: ownerKey,
      selectedTaskId: task.id,
    });
  }

  async init() {
    const [localRaw, localSmc, manualOverrides] = await Promise.all([
      loadLocalData(LOCAL_KEYS.RAW_DATASET),
      loadLocalData(LOCAL_KEYS.SMC_DATASET),
      loadLocalData(LOCAL_KEYS.MANUAL_OVERRIDES),
    ]);

    this.state.localRaw = localRaw;
    this.state.localSmc = localSmc;
    this.state.manualOverrides = manualOverrides || {};

    firebaseService.init();

    let loadedSpocs = false;
    let loadedTasks = false;

    firebaseService.subscribeSpocs(({ spocs, teamMembers }) => {
      this.state.spocs = spocs || [];
      const mergedOwners = new Set(teamMembers || []);
      for (const s of this.state.spocs) {
        if (s.owner) mergedOwners.add(s.owner);
      }
      this.state.teamMembers = Array.from(mergedOwners);
      loadedSpocs = true;
      if (loadedSpocs && loadedTasks) this.state.ready = true;
      this.emit();
    });

    firebaseService.subscribeCycle((cycle) => {
      this.state.cloudCycle = cycle;
      this.emit();
    });

    firebaseService.subscribeStages((stages) => {
      this.state.stages = stages || [];
      this.emit();
    });

    firebaseService.subscribeTasks((tasks) => {
      this.state.tasks = tasks || [];
      loadedTasks = true;
      if (loadedSpocs && loadedTasks) this.state.ready = true;
      this.emit();
    });

    setTimeout(() => {
      if (!this.state.ready) {
        this.state.ready = true;
        this.emit();
      }
    }, 900);
  }

  async ingestRawDataset(parsed, publishToCloud = true) {
    const localPayload = {
      cycleMeta: parsed.cycleMeta,
      rows: parsed.rows,
      autoQualifiedRows: parsed.autoQualifiedRows || [],
      cleanDepartments: parsed.cleanDepartments,
    };
    this.state.localRaw = localPayload;
    this.state.manualOverrides = {};
    this.state.selectedOwner = null;
    this.state.selectedTaskId = null;

    await Promise.all([
      saveLocalData(LOCAL_KEYS.RAW_DATASET, localPayload),
      saveLocalData(LOCAL_KEYS.MANUAL_OVERRIDES, {}),
    ]);

    let result = { synced: false, localOnly: true };
    if (publishToCloud) {
      result = await firebaseService.publishConflictCycle(parsed.cycleMeta, parsed.conflictTasks);
      this.state.cloudCycle = parsed.cycleMeta;
      this.state.tasks = parsed.conflictTasks;
    }
    this.emit();
    return result;
  }

  async resyncCurrentTasksToCloud() {
    if (!this.state.cloudCycle && !this.state.localRaw) return { synced: false };
    const meta = this.state.localRaw?.cycleMeta || this.state.cloudCycle;
    // Refresh each task's owner from current SPOC directory before syncing
    const refreshedTasks = this.state.tasks.map((t) => {
      const spoc = this.resolveSpocForTask(t);
      return {
        ...t,
        spocId: spoc?.id || t.spocId || "",
        spocName: spoc?.spocName || t.spocName || "",
        owner: spoc?.owner || t.owner || "",
      };
    });
    this.state.tasks = refreshedTasks;
    return await firebaseService.publishConflictCycle(meta, refreshedTasks);
  }

  async clearRawAndCycle() {
    this.state.localRaw = null;
    this.state.localSmc = null;
    this.state.manualOverrides = {};
    this.state.cloudCycle = null;
    this.state.tasks = [];
    this.state.selectedOwner = null;
    this.state.selectedTaskId = null;
    await Promise.all([
      deleteLocalData(LOCAL_KEYS.RAW_DATASET),
      deleteLocalData(LOCAL_KEYS.SMC_DATASET),
      deleteLocalData(LOCAL_KEYS.MANUAL_OVERRIDES),
      firebaseService.clearActiveCycle(),
    ]);
    this.emit();
  }

  async saveSmcDataset(smcData) {
    this.state.localSmc = smcData;
    this.state.vlookupPage = 1;
    await saveLocalData(LOCAL_KEYS.SMC_DATASET, smcData);
    this.emit();
  }

  async clearSmcDataset() {
    this.state.localSmc = null;
    await deleteLocalData(LOCAL_KEYS.SMC_DATASET);
    this.emit();
  }

  async updateManualOverride(empKey, patch) {
    const current = this.state.manualOverrides[empKey] || {};
    this.state.manualOverrides = {
      ...this.state.manualOverrides,
      [empKey]: { ...current, ...patch },
    };
    await saveLocalData(LOCAL_KEYS.MANUAL_OVERRIDES, this.state.manualOverrides);
    this.emit();
  }

  resolveSpocForTask(task) {
    const spocs = this.state.spocs;
    if (task.spocId) {
      const exact = spocs.find((s) => s.id === task.spocId);
      if (exact) return exact;
    }
    return matchSpocForDepartment(task.accountTitle, task.manager, spocs);
  }

  getTaskOwner(task) {
    const spoc = this.resolveSpocForTask(task);
    if (spoc) return spoc.owner || "";
    return task.owner || "";
  }

  async updateTaskProgress(taskId, { selectedKeys, note, status }) {
    const patch = {
      selectedKeys: Array.isArray(selectedKeys) ? selectedKeys : [],
      note: note ?? "",
      status: status || TASK_STATUS.PENDING,
      completedAt: status === TASK_STATUS.COMPLETED ? new Date().toISOString() : null,
    };
    this.state.tasks = this.state.tasks.map((t) =>
      t.id === taskId ? { ...t, ...patch } : t
    );
    this.emit();
    return await firebaseService.updateTask(taskId, patch);
  }

  async saveStages(nextStages) {
    this.state.stages = nextStages;
    this.emit();
    return await firebaseService.saveStages(nextStages);
  }

  async saveSpocs(nextSpocs, nextTeamMembers = null) {
    const owners = new Set(nextTeamMembers ?? this.state.teamMembers);
    for (const s of nextSpocs) {
      if (s.owner) owners.add(s.owner);
    }
    const teamArr = Array.from(owners).filter(Boolean);
    this.state.spocs = nextSpocs;
    this.state.teamMembers = teamArr;
    this.emit();
    return await firebaseService.saveSpocDirectory(nextSpocs, teamArr);
  }

  getFinalWinners() {
    const winners = [];

    // 1. Auto-qualified winners (all clean depts + strictly-above-cutoff winners from boundary-tie depts)
    if (Array.isArray(this.state.localRaw?.autoQualifiedRows)) {
      for (const r of this.state.localRaw.autoQualifiedRows) {
        const ov = this.state.manualOverrides[r.empKey] || {};
        winners.push({
          ...r,
          sourceType: "clean",
          spocNote: "",
          manualEmailPrimary: ov.emailPrimary,
          manualEmailSecondary: ov.emailSecondary,
          manualOnSite: ov.onSite,
        });
      }
    } else if (this.state.localRaw?.rows?.length) {
      // Backward compatibility for datasets stored before autoQualifiedRows existed
      const conflictGroupKeys = new Set(this.state.tasks.map((t) => normalizeKey(t.accountTitle)));
      for (const r of this.state.localRaw.rows) {
        if (!conflictGroupKeys.has(normalizeKey(r.accountTitle))) {
          const ov = this.state.manualOverrides[r.empKey] || {};
          winners.push({
            ...r,
            sourceType: "clean",
            spocNote: "",
            manualEmailPrimary: ov.emailPrimary,
            manualEmailSecondary: ov.emailSecondary,
            manualOnSite: ov.onSite,
          });
        }
      }
    }

    for (const task of this.state.tasks) {
      if (task.status !== TASK_STATUS.COMPLETED) continue;
      const selectedSet = new Set(task.selectedKeys || []);
      for (const c of task.candidates || []) {
        if (selectedSet.has(c.empKey)) {
          const ov = this.state.manualOverrides[c.empKey] || {};
          winners.push({
            empKey: c.empKey,
            month: c.month || task.month,
            accountTitle: task.accountTitle,
            prmId: c.prmId,
            tempId: c.tempId,
            login: c.login,
            employeeName: c.employeeName,
            manager: c.manager || task.manager,
            kpis: c.kpis,
            activeHC: c.activeHC || task.activeHC,
            actual2: c.actual2 || task.quota,
            site: c.site || task.site,
            sourceType: "conflict",
            spocNote: task.note || "",
            manualEmailPrimary: ov.emailPrimary,
            manualEmailSecondary: ov.emailSecondary,
            manualOnSite: ov.onSite,
          });
        }
      }
    }

    return winners;
  }

  getOwnerSummaries() {
    const map = new Map();
    const UNASSIGNED = "__unassigned__";

    for (const task of this.state.tasks) {
      const ownerName = this.getTaskOwner(task) || UNASSIGNED;
      if (!map.has(ownerName)) {
        map.set(ownerName, {
          key: ownerName,
          name: ownerName === UNASSIGNED ? "غير معيّن" : ownerName,
          isUnassigned: ownerName === UNASSIGNED,
          total: 0,
          pending: [],
          waiting: [],
          completed: [],
          remainingSpots: 0,
        });
      }
      const bucket = map.get(ownerName);
      bucket.total += 1;
      if (task.status === TASK_STATUS.COMPLETED) {
        bucket.completed.push(task);
      } else {
        bucket.remainingSpots += task.quota || 0;
        if (task.status === TASK_STATUS.WAITING) {
          bucket.waiting.push(task);
        } else {
          bucket.pending.push(task);
        }
      }
    }

    const list = Array.from(map.values()).map((b) => ({
      ...b,
      openTasks: [...b.pending, ...b.waiting],
      openCount: b.pending.length + b.waiting.length,
    }));

    list.sort((a, b) => {
      if (a.isUnassigned !== b.isUnassigned) return a.isUnassigned ? 1 : -1;
      return b.openCount - a.openCount || a.name.localeCompare(b.name, "ar");
    });

    return list;
  }
}

export const store = new AppStore();
