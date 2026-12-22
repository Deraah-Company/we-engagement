// WE Engagement — Firebase Firestore Real-Time Sync Service
// Includes deep undefined sanitizer + long-polling for reliable syncing across networks.

import { initializeApp } from "https://www.gstatic.com/firebasejs/11.1.0/firebase-app.js";
import {
  initializeFirestore,
  doc,
  collection,
  setDoc,
  updateDoc,
  getDocs,
  onSnapshot,
  writeBatch,
  serverTimestamp,
} from "https://www.gstatic.com/firebasejs/11.1.0/firebase-firestore.js";
import {
  FIREBASE_CONFIG,
  FIRESTORE_PATHS,
  SAMPLE_SPOCS,
  SAMPLE_TEAM_MEMBERS,
  DEFAULT_STAGES,
} from "./config.js";

const LOCAL_FALLBACK_KEYS = {
  SPOCS: "we_eng_spocs_fallback_v1",
  CYCLE: "we_eng_cycle_fallback_v1",
  TASKS: "we_eng_tasks_fallback_v1",
  STAGES: "we_eng_stages_fallback_v1",
};

// Recursively remove undefined values (Firestore rejects undefined fields)
function sanitizeForFirestore(value) {
  if (value === undefined) return null;
  if (value === null || typeof value !== "object") return value;
  if (Array.isArray(value)) return value.map((v) => sanitizeForFirestore(v));
  const out = {};
  for (const [k, v] of Object.entries(value)) {
    if (v !== undefined) {
      out[k] = sanitizeForFirestore(v);
    }
  }
  return out;
}

class FirebaseService {
  constructor() {
    this.db = null;
    this.connected = false;
    this.lastError = null;
    this.unsubscribers = [];
  }

  init() {
    try {
      const app = initializeApp(FIREBASE_CONFIG);
      this.db = initializeFirestore(app, {
        experimentalForceLongPolling: true,
        useFetchStreams: false,
      });
      this.connected = true;
      return true;
    } catch (err) {
      console.warn("[Firebase] Init failed:", err);
      this.connected = false;
      this.lastError = err?.message || "init_failed";
      return false;
    }
  }

  subscribeSpocs(onData) {
    const fallback = this.readLocal(LOCAL_FALLBACK_KEYS.SPOCS, {
      spocs: SAMPLE_SPOCS,
      teamMembers: SAMPLE_TEAM_MEMBERS,
    });

    if (!this.db) {
      onData(fallback);
      return () => {};
    }

    const ref = doc(this.db, FIRESTORE_PATHS.META_COLLECTION, FIRESTORE_PATHS.SPOC_DOC);
    const unsub = onSnapshot(
      ref,
      async (snap) => {
        this.connected = true;
        this.lastError = null;
        if (snap.exists()) {
          const data = snap.data();
          const payload = {
            spocs: Array.isArray(data.spocs) ? data.spocs : [],
            teamMembers: Array.isArray(data.teamMembers) ? data.teamMembers : [],
          };
          this.writeLocal(LOCAL_FALLBACK_KEYS.SPOCS, payload);
          onData(payload);
        } else {
          const initial = {
            spocs: SAMPLE_SPOCS,
            teamMembers: SAMPLE_TEAM_MEMBERS,
            updatedAt: new Date().toISOString(),
          };
          try {
            await setDoc(ref, sanitizeForFirestore(initial));
          } catch (e) {
            console.warn("[Firebase] Seed SPOCs skipped:", e?.code || e?.message);
          }
          this.writeLocal(LOCAL_FALLBACK_KEYS.SPOCS, initial);
          onData(initial);
        }
      },
      (err) => {
        console.warn("[Firebase] SPOC listener error:", err?.code, err?.message);
        this.connected = false;
        this.lastError = err?.code || err?.message;
        onData(fallback);
      }
    );
    this.unsubscribers.push(unsub);
    return unsub;
  }

  subscribeStages(onData) {
    const fallback = this.readLocal(LOCAL_FALLBACK_KEYS.STAGES, DEFAULT_STAGES);

    if (!this.db) {
      onData(fallback);
      return () => {};
    }

    const ref = doc(this.db, FIRESTORE_PATHS.META_COLLECTION, FIRESTORE_PATHS.STAGES_DOC);
    const unsub = onSnapshot(
      ref,
      async (snap) => {
        this.connected = true;
        if (snap.exists()) {
          const data = snap.data();
          const stages = Array.isArray(data.stages) ? data.stages : DEFAULT_STAGES;
          this.writeLocal(LOCAL_FALLBACK_KEYS.STAGES, stages);
          onData(stages);
        } else {
          try {
            await setDoc(ref, sanitizeForFirestore({ stages: DEFAULT_STAGES, updatedAt: new Date().toISOString() }));
          } catch (e) {
            console.warn("[Firebase] Seed stages skipped:", e?.code || e?.message);
          }
          this.writeLocal(LOCAL_FALLBACK_KEYS.STAGES, DEFAULT_STAGES);
          onData(DEFAULT_STAGES);
        }
      },
      (err) => {
        console.warn("[Firebase] Stages listener error:", err?.code, err?.message);
        this.connected = false;
        this.lastError = err?.code || err?.message;
        onData(fallback);
      }
    );
    this.unsubscribers.push(unsub);
    return unsub;
  }

  subscribeCycle(onData) {
    const fallback = this.readLocal(LOCAL_FALLBACK_KEYS.CYCLE, null);
    if (!this.db) {
      onData(fallback);
      return () => {};
    }

    const ref = doc(this.db, FIRESTORE_PATHS.META_COLLECTION, FIRESTORE_PATHS.CYCLE_DOC);
    const unsub = onSnapshot(
      ref,
      (snap) => {
        this.connected = true;
        const data = snap.exists() ? snap.data() : null;
        this.writeLocal(LOCAL_FALLBACK_KEYS.CYCLE, data);
        onData(data);
      },
      (err) => {
        console.warn("[Firebase] Cycle listener error:", err?.code, err?.message);
        this.connected = false;
        this.lastError = err?.code || err?.message;
        onData(fallback);
      }
    );
    this.unsubscribers.push(unsub);
    return unsub;
  }

  subscribeTasks(onData) {
    const fallback = this.readLocal(LOCAL_FALLBACK_KEYS.TASKS, []);
    if (!this.db) {
      onData(fallback);
      return () => {};
    }

    const colRef = collection(this.db, FIRESTORE_PATHS.TASKS_COLLECTION);
    const unsub = onSnapshot(
      colRef,
      (snap) => {
        this.connected = true;
        const tasks = [];
        snap.forEach((docSnap) => {
          tasks.push({ id: docSnap.id, ...docSnap.data() });
        });
        tasks.sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
        this.writeLocal(LOCAL_FALLBACK_KEYS.TASKS, tasks);
        onData(tasks);
      },
      (err) => {
        console.warn("[Firebase] Tasks listener error:", err?.code, err?.message);
        this.connected = false;
        this.lastError = err?.code || err?.message;
        onData(fallback);
      }
    );
    this.unsubscribers.push(unsub);
    return unsub;
  }

  async saveSpocDirectory(spocs, teamMembers) {
    const payload = sanitizeForFirestore({
      spocs,
      teamMembers,
      updatedAt: new Date().toISOString(),
    });
    this.writeLocal(LOCAL_FALLBACK_KEYS.SPOCS, payload);
    if (!this.db) return false;
    try {
      const ref = doc(this.db, FIRESTORE_PATHS.META_COLLECTION, FIRESTORE_PATHS.SPOC_DOC);
      await setDoc(ref, { ...payload, serverUpdatedAt: serverTimestamp() });
      this.connected = true;
      this.lastError = null;
      return true;
    } catch (err) {
      console.warn("[Firebase] saveSpocDirectory failed:", err?.code, err?.message);
      this.connected = false;
      this.lastError = err?.code || err?.message;
      return false;
    }
  }

  async saveStages(stages) {
    const cleanStages = sanitizeForFirestore(stages);
    this.writeLocal(LOCAL_FALLBACK_KEYS.STAGES, cleanStages);
    if (!this.db) return false;
    try {
      const ref = doc(this.db, FIRESTORE_PATHS.META_COLLECTION, FIRESTORE_PATHS.STAGES_DOC);
      await setDoc(ref, {
        stages: cleanStages,
        updatedAt: new Date().toISOString(),
        serverUpdatedAt: serverTimestamp(),
      });
      this.connected = true;
      this.lastError = null;
      return true;
    } catch (err) {
      console.warn("[Firebase] saveStages failed:", err?.code, err?.message);
      this.connected = false;
      this.lastError = err?.code || err?.message;
      return false;
    }
  }

  async publishConflictCycle(cycleMeta, conflictTasks) {
    const cleanMeta = sanitizeForFirestore(cycleMeta);
    const cleanTasks = sanitizeForFirestore(conflictTasks);
    this.writeLocal(LOCAL_FALLBACK_KEYS.CYCLE, cleanMeta);
    this.writeLocal(LOCAL_FALLBACK_KEYS.TASKS, cleanTasks);

    if (!this.db) return { synced: false, errorCode: "no_db" };

    try {
      const colRef = collection(this.db, FIRESTORE_PATHS.TASKS_COLLECTION);
      const existingSnap = await getDocs(colRef);

      const ops = [];
      existingSnap.forEach((d) => {
        ops.push({ type: "delete", ref: d.ref });
      });
      cleanTasks.forEach((task) => {
        ops.push({
          type: "set",
          ref: doc(this.db, FIRESTORE_PATHS.TASKS_COLLECTION, task.id),
          data: task,
        });
      });

      const cycleRef = doc(this.db, FIRESTORE_PATHS.META_COLLECTION, FIRESTORE_PATHS.CYCLE_DOC);
      ops.push({
        type: "set",
        ref: cycleRef,
        data: { ...cleanMeta, serverUpdatedAt: serverTimestamp() },
      });

      const CHUNK = 400;
      for (let i = 0; i < ops.length; i += CHUNK) {
        const batch = writeBatch(this.db);
        const slice = ops.slice(i, i + CHUNK);
        for (const op of slice) {
          if (op.type === "delete") batch.delete(op.ref);
          else batch.set(op.ref, op.data);
        }
        await batch.commit();
      }

      this.connected = true;
      this.lastError = null;
      return { synced: true };
    } catch (err) {
      console.warn("[Firebase] publishConflictCycle failed:", err?.code, err?.message);
      this.connected = false;
      this.lastError = err?.code || err?.message;
      return { synced: false, errorCode: err?.code, error: err?.message };
    }
  }

  async updateTask(taskId, patch) {
    const cleanPatch = sanitizeForFirestore({
      ...patch,
      updatedAt: new Date().toISOString(),
    });

    const cached = this.readLocal(LOCAL_FALLBACK_KEYS.TASKS, []);
    const next = cached.map((t) => (t.id === taskId ? { ...t, ...cleanPatch } : t));
    this.writeLocal(LOCAL_FALLBACK_KEYS.TASKS, next);

    if (!this.db) return false;
    try {
      const ref = doc(this.db, FIRESTORE_PATHS.TASKS_COLLECTION, taskId);
      await updateDoc(ref, cleanPatch);
      this.connected = true;
      return true;
    } catch {
      try {
        const ref = doc(this.db, FIRESTORE_PATHS.TASKS_COLLECTION, taskId);
        await setDoc(ref, cleanPatch, { merge: true });
        this.connected = true;
        return true;
      } catch (err2) {
        console.warn("[Firebase] updateTask failed:", err2?.code, err2?.message);
        this.connected = false;
        this.lastError = err2?.code || err2?.message;
        return false;
      }
    }
  }

  async clearActiveCycle() {
    this.writeLocal(LOCAL_FALLBACK_KEYS.CYCLE, null);
    this.writeLocal(LOCAL_FALLBACK_KEYS.TASKS, []);
    if (!this.db) return false;
    try {
      const colRef = collection(this.db, FIRESTORE_PATHS.TASKS_COLLECTION);
      const snap = await getDocs(colRef);
      const batch = writeBatch(this.db);
      snap.forEach((d) => batch.delete(d.ref));
      batch.delete(doc(this.db, FIRESTORE_PATHS.META_COLLECTION, FIRESTORE_PATHS.CYCLE_DOC));
      await batch.commit();
      return true;
    } catch (err) {
      console.warn("[Firebase] clearActiveCycle failed:", err?.code, err?.message);
      return false;
    }
  }

  readLocal(key, defaultVal) {
    try {
      const raw = localStorage.getItem(key);
      return raw ? JSON.parse(raw) : defaultVal;
    } catch {
      return defaultVal;
    }
  }

  writeLocal(key, val) {
    try {
      localStorage.setItem(key, JSON.stringify(val));
    } catch (err) {
      console.warn("[LocalFallback] write failed:", err);
    }
  }
}

export const firebaseService = new FirebaseService();
