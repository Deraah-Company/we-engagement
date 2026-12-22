// WE Engagement — Main Application Entry & Router

import { TASK_STATUS } from "./config.js";
import { store } from "./store.js";
import { ICONS } from "./ui-helpers.js";
import { renderUploadView } from "./ui-upload.js";
import { renderOutreachView } from "./ui-outreach.js";
import { renderVlookupView } from "./ui-vlookup.js";
import { renderSpocsView } from "./ui-spocs.js";
import { renderStagesView } from "./ui-stages.js";

const VALID_ROUTES = ["upload", "outreach", "vlookup", "spocs", "stages"];

function readRouteFromHash() {
  const raw = window.location.hash.replace(/^#\/?/, "").trim();
  return VALID_ROUTES.includes(raw) ? raw : "upload";
}

function hydrateStaticIcons() {
  document.querySelectorAll("[data-icon]").forEach((el) => {
    const key = el.dataset.icon;
    if (ICONS[key]) el.innerHTML = ICONS[key];
  });
}

function updateHeader(state) {
  document.querySelectorAll(".nav-btn").forEach((btn) => {
    btn.classList.toggle("active", btn.dataset.route === state.route);
  });

  const openCount = state.tasks.filter((t) => t.status !== TASK_STATUS.COMPLETED).length;
  const badge = document.getElementById("navOutreachBadge");
  if (badge) {
    if (openCount > 0) {
      badge.textContent = String(openCount);
      badge.classList.remove("hidden");
    } else {
      badge.classList.add("hidden");
    }
  }

  const cyclePill = document.getElementById("headerCyclePill");
  const monthLabel = state.localRaw?.cycleMeta?.monthLabel || state.cloudCycle?.monthLabel;
  if (cyclePill) {
    if (monthLabel) {
      cyclePill.textContent = monthLabel;
      cyclePill.classList.remove("hidden");
    } else {
      cyclePill.classList.add("hidden");
    }
  }
}

function renderApp(state) {
  updateHeader(state);
  const main = document.getElementById("appMain");
  if (!main) return;

  if (!state.ready) {
    main.innerHTML = `<div class="loading-shell"><div class="spinner"></div></div>`;
    return;
  }

  switch (state.route) {
    case "outreach":
      renderOutreachView(main);
      break;
    case "vlookup":
      renderVlookupView(main);
      break;
    case "spocs":
      renderSpocsView(main);
      break;
    case "stages":
      renderStagesView(main);
      break;
    case "upload":
    default:
      renderUploadView(main);
      break;
  }
}

function bindNavigation() {
  document.querySelectorAll(".nav-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      const route = btn.dataset.route;
      if (!VALID_ROUTES.includes(route)) return;
      if (window.location.hash !== `#/${route}`) {
        window.location.hash = `#/${route}`;
      }
      store.setState({ route, selectedOwner: null, selectedTaskId: null, spocDetailOwner: null });
    });
  });

  document.getElementById("brandHome")?.addEventListener("click", () => {
    window.location.hash = "#/upload";
    store.setState({ route: "upload", selectedOwner: null, selectedTaskId: null, spocDetailOwner: null });
  });

  window.addEventListener("hashchange", () => {
    const route = readRouteFromHash();
    if (route !== store.state.route) {
      store.setState({ route, selectedOwner: null, selectedTaskId: null, spocDetailOwner: null });
    }
  });
}

async function boot() {
  hydrateStaticIcons();
  bindNavigation();
  store.state.route = readRouteFromHash();
  store.subscribe(renderApp);
  await store.init();
  renderApp(store.state);
}

boot();
