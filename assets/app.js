const TIER_RANK = { "S": 5, "A+": 4, "A": 3, "B+": 2, "B": 1 };
const TIER_CLASS = { "S": "tier-S", "A+": "tier-Ap", "A": "tier-A", "B+": "tier-Bp", "B": "tier-B" };
const ROI_CLASS = {
  "核心推荐": "roi-core",
  "优先推荐": "roi-good",
  "工程实践": "roi-eng",
  "基础入门": "roi-good",
  "高门槛": "roi-hard",
  "谨慎申报": "roi-warn",
  "已停办": "roi-mute"
};
const ROI_RANK = {
  "核心推荐": 6,
  "优先推荐": 5,
  "工程实践": 4,
  "基础入门": 3,
  "高门槛": 2,
  "谨慎申报": 1,
  "已停办": 0
};
const AWARD_LABELS = { special: "特等", first: "一等", second: "二等", third: "三等", awarded: "获奖", selected: "入选", oPrize: "O奖" };
const TIMELINE_MONTHS = [
  "2026-12", "2027-01", "2027-02", "2027-03", "2027-04", "2027-05",
  "2027-06", "2027-07", "2027-08", "2027-09", "2027-10", "2027-11", "2027-12"
];
const STATUS_LABELS = { confirmed: "已公布日期", soon90: "90日内截止", recommended: "重点推荐", fav: "已收藏" };
const DIFF_LABELS = { both: "两院共有", "scs-only": "仅计算机院", "scss-only": "仅网安院" };

const state = {
  competitions: [],
  categories: [],
  meta: {},
  policies: {},
  policyId: "scs_2026",
  teamSize: 1,
  tier: "all",
  category: "all",
  status: "all",
  compareDiff: "all",
  showInactive: false,
  search: "",
  sort: "deadline",
  view: "list",
  activeDrawerId: null,
  lastRenderedList: [],
  favorites: new Set(JSON.parse(localStorage.getItem("bupt_comp_ddl_favs") || "[]"))
};

let toastTimer = null;
let lastTriggerEl = null;

function esc(s) {
  return String(s ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

function showToast(msg) {
  const el = document.getElementById("toast");
  el.textContent = msg;
  el.classList.remove("hidden");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.add("hidden"), 2200);
}

function initTheme() {
  const saved = localStorage.getItem("bupt_comp_ddl_theme");
  const prefersDark = window.matchMedia("(prefers-color-scheme: dark)").matches;
  document.documentElement.setAttribute("data-theme", saved || (prefersDark ? "dark" : "light"));
  document.getElementById("theme-toggle").addEventListener("click", () => {
    const next = document.documentElement.getAttribute("data-theme") === "dark" ? "light" : "dark";
    document.documentElement.setAttribute("data-theme", next);
    localStorage.setItem("bupt_comp_ddl_theme", next);
  });
}

function syncUrl() {
  const params = new URLSearchParams();
  if (state.policyId !== "scs_2026") params.set("policy", state.policyId);
  if (state.teamSize !== 1) params.set("team", String(state.teamSize));
  if (state.view !== "list") params.set("view", state.view);
  if (state.activeDrawerId) params.set("comp", state.activeDrawerId);
  const qs = params.toString();
  const nextUrl = qs ? `${location.pathname}?${qs}` : location.pathname;
  history.replaceState(null, "", nextUrl);
}

function restoreFromUrl() {
  const params = new URLSearchParams(location.search);
  const pol = params.get("policy");
  if (pol && (pol === "compare" || state.policies[pol])) state.policyId = pol;
  const team = Number(params.get("team"));
  if (team >= 1 && team <= 6) state.teamSize = team;
  const view = params.get("view");
  if (["list", "cards", "timeline"].includes(view)) state.view = view;

  document.querySelectorAll("#policy-switcher .nav-pill").forEach(b => {
    const on = b.dataset.policy === state.policyId;
    b.classList.toggle("active", on);
    b.setAttribute("aria-selected", String(on));
  });
  syncTeamButtons();
  document.querySelectorAll("#view-switcher .seg-btn").forEach(b => {
    b.classList.toggle("active", b.dataset.view === state.view);
  });

  const comp = params.get("comp");
  return comp && state.competitions.some(c => c.id === comp) ? comp : null;
}

function syncTeamButtons() {
  document.querySelectorAll("#team-size-switcher .seg-btn, .drawer-team-mini .seg-btn").forEach(b => {
    b.classList.toggle("active", Number(b.dataset.size) === state.teamSize);
  });
}

function calcTeamPerPerson(soloScore, teamSize, comp, tierObj) {
  if (teamSize <= 1 || comp.teamType === "individual" || tierObj.noTeamFormula) return soloScore;
  const x = Math.min(Math.max(teamSize, 1), 6);
  return Math.round(((soloScore * (1 + (x - 1) * 0.6)) / x) * 100) / 100;
}

function fmtNum(v) {
  return Number.isInteger(v) ? String(v) : v.toFixed(2).replace(/0$/, "");
}

function formatCompactScore(tierObj, comp, teamSize) {
  if (tierObj.noTeamFormula && tierObj.maxSolo) return "国金 4/3/2.5/2分";
  if (!tierObj.awards) return "视当年奖项";
  const vals = [];
  for (const k of ["special", "first", "second", "third", "awarded", "selected", "oPrize"]) {
    if (tierObj.awards[k] != null) {
      const s = calcTeamPerPerson(tierObj.awards[k], teamSize, comp, tierObj);
      if (k === "oPrize" || k === "awarded" || k === "selected" || k === "special") {
        vals.push(`${AWARD_LABELS[k]}${fmtNum(s)}`);
      } else {
        vals.push(fmtNum(s));
      }
    }
  }
  const unit = teamSize > 1 && comp.teamType !== "individual" && !tierObj.noTeamFormula ? "分/人" : "分";
  return `${vals.join("/")} ${unit}`;
}

function formatDetailedAwards(tierObj, comp, teamSize) {
  if (tierObj.customRule && !tierObj.awards) return tierObj.customRule;
  const parts = [];
  for (const k of ["special", "first", "second", "third", "awarded", "selected", "oPrize"]) {
    if (tierObj.awards && tierObj.awards[k] != null) {
      const s = calcTeamPerPerson(tierObj.awards[k], teamSize, comp, tierObj);
      parts.push(`${AWARD_LABELS[k]} ${fmtNum(s)}`);
    }
  }
  const unit = teamSize > 1 && comp.teamType !== "individual" && !tierObj.noTeamFormula ? "分/人" : "分";
  return parts.length ? `${parts.join(" / ")}${unit}` : (tierObj.customRule || "");
}

function getShortDateText(comp) {
  if (comp.dateStatus === "inactive") return "近年无公开赛";
  if (comp.dateStatus === "confirmed") {
    const d = comp.nextDeadline;
    const hm = d.slice(11, 16);
    return `${d.slice(0, 10)}${hm !== "23:59" ? " " + hm : ""} 截`;
  }
  if (comp.dateStatus === "closed-season") return `下季约 ${comp.nextDeadline.slice(0, 7)}`;
  return `预计 ${comp.nextDeadline.slice(0, 7)}`;
}

function getCountdown(comp, nowMs) {
  const targetMs = new Date(comp.nextDeadline).getTime();
  const diff = targetMs - nowMs;
  const days = Math.floor(diff / 86400000);
  const hours = Math.floor((diff % 86400000) / 3600000);
  const mins = Math.floor((diff % 3600000) / 60000);
  const secs = Math.floor((diff % 60000) / 1000);

  if (comp.dateStatus === "inactive") {
    return { cls: "inactive", main: "已停办", sub: "近年无公开赛", diff: Number.MAX_SAFE_INTEGER, isUrgent: false };
  }
  if (comp.dateStatus === "confirmed") {
    if (diff <= 0) return { cls: "closed-season", main: "本轮已截", sub: "待下阶段", diff, isUrgent: false };
    const pad = n => String(n).padStart(2, "0");
    const isUrgent = days <= 10;
    const main = days >= 15 ? `${days}天 ${pad(hours)}h` : `${days}天 ${pad(hours)}:${pad(mins)}:${pad(secs)}`;
    return { cls: isUrgent ? "urgent" : "confirmed", main, sub: getShortDateText(comp), diff, isUrgent };
  }
  if (comp.dateStatus === "closed-season") {
    return { cls: "closed-season", main: diff > 0 ? `下季 ~${days}天` : "本季已截", sub: getShortDateText(comp), diff, isUrgent: false };
  }
  return { cls: "estimated", main: diff > 0 ? `约 ${days} 天` : "近期留意", sub: getShortDateText(comp), diff, isUrgent: false };
}

function getEffectiveEntry(comp) {
  if (state.policyId === "compare") {
    const scs = state.policies.scs_2026?.entries[comp.id] || null;
    const scss = state.policies.scss_2023?.entries[comp.id] || null;
    if (!scs && !scss) return null;
    const highestTier = [scs?.highestTier, scss?.highestTier]
      .filter(Boolean)
      .sort((a, b) => TIER_RANK[b] - TIER_RANK[a])[0];
    return { highestTier, scs, scss };
  }
  return state.policies[state.policyId]?.entries[comp.id] || null;
}

function catLabel(id) {
  return state.categories.find(c => c.id === id)?.label || id;
}

function getShortTeam(comp) {
  if (comp.teamType === "individual") return "个人";
  const m = comp.teamSize.match(/(\d+(?:[-至]\d+)?)[人名]/);
  if (m) return `${m[1]}人`;
  const m2 = comp.teamSize.match(/(?:<=?|不超过|最多|至多)(\d+)人/);
  if (m2) return `不超过${m2[1]}人`;
  return "团队";
}

function isRecommendedComp(comp) {
  return comp.roiTag === "核心推荐" || comp.roiTag === "优先推荐";
}

function getFilteredList() {
  const nowMs = Date.now();
  const q = state.search.trim().toLowerCase();

  const list = state.competitions
    .map(comp => ({ comp, entry: getEffectiveEntry(comp) }))
    .filter(({ comp, entry }) => {
      if (!entry) return false;
      if (!state.showInactive && comp.dateStatus === "inactive") return false;

      if (state.policyId === "compare") {
        if (state.compareDiff === "both" && !(entry.scs && entry.scss)) return false;
        if (state.compareDiff === "scs-only" && !(entry.scs && !entry.scss)) return false;
        if (state.compareDiff === "scss-only" && !(!entry.scs && entry.scss)) return false;
      }

      if (state.tier !== "all") {
        const tiers = state.policyId === "compare"
          ? [...(entry.scs?.tiers || []).map(t => t.tier), ...(entry.scss?.tiers || []).map(t => t.tier)]
          : entry.tiers.map(t => t.tier);
        if (!tiers.includes(state.tier)) return false;
      }

      if (state.category !== "all" && comp.category !== state.category) return false;

      const diff = new Date(comp.nextDeadline).getTime() - nowMs;
      if (state.status === "confirmed" && comp.dateStatus !== "confirmed") return false;
      if (state.status === "soon90" && !(comp.dateStatus !== "inactive" && diff > 0 && diff <= 90 * 86400000)) return false;
      if (state.status === "recommended" && !isRecommendedComp(comp)) return false;
      if (state.status === "fav" && !state.favorites.has(comp.id)) return false;

      if (q) {
        const hay = [
          comp.name, comp.shortName, ...(comp.aliases || []),
          comp.oneLiner, comp.roiTag, comp.recommendedGrades,
          comp.buptChannel, comp.deliverable, comp.notes, comp.timeline2027,
          comp.mentorAdvice, ...(comp.pitfalls || [])
        ].join(" ").toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

  list.sort((a, b) => {
    const ai = a.comp.dateStatus === "inactive" ? 1 : 0;
    const bi = b.comp.dateStatus === "inactive" ? 1 : 0;
    if (ai !== bi) return ai - bi;

    if (state.sort === "tier") {
      const tr = (TIER_RANK[b.entry.highestTier] || 0) - (TIER_RANK[a.entry.highestTier] || 0);
      if (tr !== 0) return tr;
    }
    if (state.sort === "roi") {
      const rr = (ROI_RANK[b.comp.roiTag] ?? 3) - (ROI_RANK[a.comp.roiTag] ?? 3);
      if (rr !== 0) return rr;
      const tr = (TIER_RANK[b.entry.highestTier] || 0) - (TIER_RANK[a.entry.highestTier] || 0);
      if (tr !== 0) return tr;
    }
    if (state.sort === "name") return a.comp.name.localeCompare(b.comp.name, "zh-CN");

    const da = new Date(a.comp.nextDeadline).getTime() - nowMs;
    const db = new Date(b.comp.nextDeadline).getTime() - nowMs;
    if ((da <= 0) !== (db <= 0)) return da <= 0 ? 1 : -1;
    return da - db;
  });

  return list;
}

function renderRoiBadge(comp) {
  if (!comp.roiTag) return "";
  const cls = ROI_CLASS[comp.roiTag] || "roi-mute";
  return `<span class="roi-tag ${cls}">${esc(comp.roiTag)}</span>`;
}

function renderScoreSummary(comp, entry) {
  if (state.policyId === "compare") {
    const s1 = entry.scs ? `<span class="tier-badge ${TIER_CLASS[entry.scs.highestTier]}">计 ${entry.scs.highestTier}</span>` : `<span class="tier-badge tier-none">计 无</span>`;
    const s2 = entry.scss ? `<span class="tier-badge ${TIER_CLASS[entry.scss.highestTier]}">网 ${entry.scss.highestTier}</span>` : `<span class="tier-badge tier-none">网 无</span>`;
    const refTier = (entry.scs || entry.scss).tiers[0];
    return `
      <div class="row-score">${s1}${s2}</div>
      <span class="row-score-sub">${formatCompactScore(refTier, comp, state.teamSize)}</span>
    `;
  }
  const top = entry.tiers[0];
  const extra = entry.tiers.length > 1 ? ` · 含${entry.tiers.slice(1).map(t => t.tier).join("/")}` : "";
  return `
    <div class="row-score">${formatCompactScore(top, comp, state.teamSize)}</div>
    <span class="row-score-sub">${esc(top.scope)}${extra}</span>
  `;
}

function renderBadges(entry) {
  if (state.policyId === "compare") {
    if (entry.scs && entry.scss) return `<span class="tier-badge tier-Bp">两院共有</span>`;
    if (entry.scs) return `<span class="tier-badge tier-A">仅计院</span>`;
    return `<span class="tier-badge tier-Ap">仅网安</span>`;
  }
  return `<span class="tier-badge ${TIER_CLASS[entry.highestTier]}">${entry.highestTier}</span>`;
}

function renderList(list) {
  const nowMs = Date.now();
  const el = document.getElementById("list-view");
  el.innerHTML = list.map(({ comp, entry }) => {
    const cd = getCountdown(comp, nowMs);
    const fav = state.favorites.has(comp.id);
    const activeCls = state.activeDrawerId === comp.id ? "is-active-drawer" : "";
    const metaParts = [
      catLabel(comp.category),
      getShortTeam(comp),
      comp.recommendedGrades ? `推荐 ${comp.recommendedGrades}` : null,
      comp.difficulty ? `难度 ${comp.difficulty}` : null
    ].filter(Boolean);

    return `
      <div class="comp-row ${cd.isUrgent ? "is-urgent" : ""} ${comp.dateStatus === "inactive" ? "is-inactive" : ""} ${activeCls}" data-open="${comp.id}" tabindex="0" role="button">
        <button class="fav-btn ${fav ? "faved" : ""}" data-fav="${comp.id}" type="button" aria-label="收藏">${fav ? "★" : "☆"}</button>
        <div class="row-main">
          <div class="row-title-line">
            ${renderBadges(entry)}
            ${renderRoiBadge(comp)}
            <span class="row-title">${esc(comp.name)}</span>
          </div>
          ${comp.oneLiner ? `<p class="row-oneliner">${esc(comp.oneLiner)}</p>` : ""}
          <div class="row-meta">${metaParts.map(m => `<span>${esc(m)}</span>`).join("")}</div>
        </div>
        <div class="row-score-wrap">${renderScoreSummary(comp, entry)}</div>
        <div class="row-ddl">
          <div class="ddl-main ${cd.cls}" data-cd-id="${comp.id}">${cd.isUrgent ? '<span class="pulse-dot"></span>' : ""}${cd.main}</div>
          <div class="ddl-sub">${cd.sub}</div>
        </div>
        <div class="row-actions">
          <a class="ext-btn" href="${esc(comp.website)}" target="_blank" rel="noopener" data-stop="1">官网 ↗</a>
        </div>
      </div>
    `;
  }).join("");
}

function renderCards(list) {
  const nowMs = Date.now();
  const el = document.getElementById("cards-view");
  el.innerHTML = list.map(({ comp, entry }) => {
    const cd = getCountdown(comp, nowMs);
    const fav = state.favorites.has(comp.id);
    const activeCls = state.activeDrawerId === comp.id ? "is-active-drawer" : "";
    return `
      <article class="card ${cd.isUrgent ? "is-urgent" : ""} ${comp.dateStatus === "inactive" ? "is-inactive" : ""} ${activeCls}" data-open="${comp.id}" tabindex="0" role="button">
        <div class="card-top">
          <div class="card-badges">
            ${renderBadges(entry)}
            ${renderRoiBadge(comp)}
            <span class="cat-tag">${esc(catLabel(comp.category))}</span>
          </div>
          <button class="fav-btn ${fav ? "faved" : ""}" data-fav="${comp.id}" type="button" aria-label="收藏">${fav ? "★" : "☆"}</button>
        </div>
        <h2 class="card-title">${esc(comp.name)}</h2>
        ${comp.oneLiner ? `<p class="card-oneliner">${esc(comp.oneLiner)}</p>` : ""}
        <div class="card-metrics ${cd.cls}">
          <div>
            <div class="ddl-main ${cd.cls}" data-cd-id="${comp.id}">${cd.isUrgent ? '<span class="pulse-dot"></span>' : ""}${cd.main}</div>
            <div class="ddl-sub">${cd.sub}</div>
          </div>
          <div style="text-align:right;">${renderScoreSummary(comp, entry)}</div>
        </div>
        <div class="card-foot">
          <span>${esc(getShortTeam(comp))}${comp.recommendedGrades ? " · " + esc(comp.recommendedGrades) : ""}</span>
          <a class="ext-btn" href="${esc(comp.website)}" target="_blank" rel="noopener" data-stop="1">官网 ↗</a>
        </div>
      </article>
    `;
  }).join("");
}

function renderTimeline(list) {
  const el = document.getElementById("timeline-view");
  const nowYm = new Date().toISOString().slice(0, 7);
  el.innerHTML = TIMELINE_MONTHS.map(ym => {
    const hits = list.filter(({ comp }) => (comp.months || []).includes(ym));
    const [y, m] = ym.split("-");
    const isNow = ym === nowYm || (nowYm > "2026-12" ? false : ym === "2026-12");
    const chips = hits.length
      ? hits.map(({ comp, entry }) => `
          <button class="t-chip ${comp.dateStatus === "confirmed" ? "confirmed" : ""}" data-open="${comp.id}" type="button">
            <span class="tier-badge ${TIER_CLASS[entry.highestTier]}">${entry.highestTier}</span>
            <span>${esc(comp.shortName)}</span>
          </button>
        `).join("")
      : `<span class="month-empty">无主要节点</span>`;
    return `
      <div class="month-row ${isNow ? "is-current-month" : ""}">
        <div class="month-label">
          <div class="month-label-top">${y}.${m}${isNow ? '<span class="month-now-tag">当前</span>' : ""}</div>
          <span class="month-count">${hits.length} 项赛事</span>
        </div>
        <div class="month-items">${chips}</div>
      </div>
    `;
  }).join("");
}

function renderActiveFilters() {
  const container = document.getElementById("active-filters");
  const pills = [];
  if (state.tier !== "all") pills.push({ key: "tier", label: `等级: ${state.tier}` });
  if (state.status !== "all") pills.push({ key: "status", label: STATUS_LABELS[state.status] || state.status });
  if (state.policyId === "compare" && state.compareDiff !== "all") {
    pills.push({ key: "compareDiff", label: DIFF_LABELS[state.compareDiff] || state.compareDiff });
  }
  if (state.category !== "all") pills.push({ key: "category", label: `方向: ${catLabel(state.category)}` });
  if (state.search.trim()) pills.push({ key: "search", label: `搜索: ${state.search.trim()}` });

  container.classList.toggle("hidden", pills.length === 0);
  container.innerHTML = pills.map(p => `<button class="active-pill" data-remove-filter="${p.key}" type="button">${esc(p.label)} ✕</button>`).join("");
  document.getElementById("clear-filters-inline").classList.toggle("hidden", pills.length === 0);
}

function updateCounts() {
  const nowMs = Date.now();
  const inScope = state.competitions.filter(c => getEffectiveEntry(c) !== null);
  const activeScope = inScope.filter(c => c.dateStatus !== "inactive");
  const inactiveCount = inScope.length - activeScope.length;
  const confirmed = activeScope.filter(c => c.dateStatus === "confirmed" && new Date(c.nextDeadline).getTime() > nowMs).length;
  const soon90 = activeScope.filter(c => {
    const d = new Date(c.nextDeadline).getTime() - nowMs;
    return d > 0 && d <= 90 * 86400000;
  }).length;
  const recommended = activeScope.filter(isRecommendedComp).length;

  document.getElementById("cnt-confirmed").textContent = String(confirmed);
  document.getElementById("cnt-soon90").textContent = String(soon90);
  document.getElementById("cnt-recommended").textContent = String(recommended);
  document.getElementById("cnt-fav").textContent = String(state.favorites.size);
  document.getElementById("inactive-toggle-label").textContent = `显示 ${inactiveCount} 项停办赛事`;

  // Update per-category counts dynamically for current policy
  const baseForCat = state.showInactive ? inScope : activeScope;
  const catCounts = {};
  for (const c of baseForCat) catCounts[c.category] = (catCounts[c.category] || 0) + 1;
  document.querySelectorAll("#cat-chips .chip").forEach(btn => {
    const cat = btn.dataset.cat;
    if (cat === "all") {
      btn.innerHTML = `全方向 <span class="chip-count">${baseForCat.length}</span>`;
    } else {
      btn.innerHTML = `${esc(catLabel(cat))} <span class="chip-count">${catCounts[cat] || 0}</span>`;
    }
  });

  const isCompare = state.policyId === "compare";
  document.getElementById("compare-row").classList.toggle("hidden", !isCompare);

  const formulaNote = document.getElementById("team-formula-note");
  if (state.teamSize > 1) {
    formulaNote.classList.remove("hidden");
    formulaNote.textContent = `${state.teamSize}人主力均分（×${fmtNum(1 + (state.teamSize - 1) * 0.6)}÷${state.teamSize}）`;
  } else {
    formulaNote.classList.add("hidden");
  }

  const hasSearch = state.search.length > 0;
  document.getElementById("search-clear").classList.toggle("hidden", !hasSearch);
  document.getElementById("search-kbd").classList.toggle("hidden", hasSearch);

  renderActiveFilters();
}

function render() {
  updateCounts();
  const list = getFilteredList();
  state.lastRenderedList = list;
  document.getElementById("results-count").textContent = `共 ${list.length} 项竞赛`;

  const emptyEl = document.getElementById("empty-state");
  const listEl = document.getElementById("list-view");
  const cardsEl = document.getElementById("cards-view");
  const timeEl = document.getElementById("timeline-view");

  if (!list.length) {
    emptyEl.classList.remove("hidden");
    listEl.classList.add("hidden");
    cardsEl.classList.add("hidden");
    timeEl.classList.add("hidden");
    return;
  }

  emptyEl.classList.add("hidden");
  listEl.classList.toggle("hidden", state.view !== "list");
  cardsEl.classList.toggle("hidden", state.view !== "cards");
  timeEl.classList.toggle("hidden", state.view !== "timeline");

  if (state.view === "list") renderList(list);
  else if (state.view === "cards") renderCards(list);
  else renderTimeline(list);
}

function downloadICS(comp) {
  const dt = new Date(comp.nextDeadline);
  const pad = n => String(n).padStart(2, "0");
  const utc = d => `${d.getUTCFullYear()}${pad(d.getUTCMonth() + 1)}${pad(d.getUTCDate())}T${pad(d.getUTCHours())}${pad(d.getUTCMinutes())}00Z`;
  const start = new Date(dt.getTime() - 3600000);
  const ics = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//BUPT CompDDL//CN",
    "BEGIN:VEVENT",
    `UID:${comp.id}-2027@bupt-comp-ddl`,
    `DTSTAMP:${utc(new Date())}`,
    `DTSTART:${utc(start)}`,
    `DTEND:${utc(dt)}`,
    `SUMMARY:[截稿] ${comp.name} - ${comp.nextDeadlineLabel}`,
    `DESCRIPTION:官网: ${comp.website}\\n通道: ${comp.buptChannel}`,
    `URL:${comp.website}`,
    "END:VEVENT",
    "END:VCALENDAR"
  ].join("\r\n");
  const blob = new Blob([ics], { type: "text/calendar;charset=utf-8" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = `${comp.id}-deadline.ics`;
  a.click();
  URL.revokeObjectURL(a.href);
  showToast("已导出日历文件 (.ics)");
}

function renderMilestones(comp) {
  if (Array.isArray(comp.milestones) && comp.milestones.length) {
    return `
      <div class="milestone-list">
        ${comp.milestones.map(m => `
          <div class="milestone-item">
            <span class="milestone-dot ${esc(m.status || "estimated")}"></span>
            <span class="milestone-stage">${esc(m.stage)}</span>
            <span class="milestone-time">${esc(m.time)}</span>
          </div>
        `).join("")}
      </div>
    `;
  }
  return `<div class="kv-list"><div class="kv-item">${esc(comp.timeline2027)}</div></div>`;
}

function openDrawer(compId, triggerEl = null) {
  const comp = state.competitions.find(c => c.id === compId);
  if (!comp) return;
  if (triggerEl) lastTriggerEl = triggerEl;
  state.activeDrawerId = compId;
  syncUrl();

  const cd = getCountdown(comp, Date.now());
  const fav = state.favorites.has(comp.id);

  const idx = state.lastRenderedList.findIndex(x => x.comp.id === compId);
  const posEl = document.getElementById("drawer-pos");
  posEl.textContent = idx >= 0 ? `${idx + 1} / ${state.lastRenderedList.length}` : "";

  const favBtn = document.getElementById("drawer-fav");
  favBtn.textContent = fav ? "★" : "☆";
  favBtn.classList.toggle("faved", fav);

  const scs = state.policies.scs_2026?.entries[comp.id] || null;
  const scss = state.policies.scss_2023?.entries[comp.id] || null;

  const renderPolicyRows = (name, pol) => {
    if (!pol) return `<tr><td>${name}</td><td colspan="2" style="color:var(--muted);">未列入本院加分名录</td></tr>`;
    return pol.tiers.map((t, i) => `
      <tr>
        ${i === 0 ? `<td rowspan="${pol.tiers.length}"><strong>${name}</strong></td>` : ""}
        <td><span class="tier-badge ${TIER_CLASS[t.tier]}">${t.tier}</span> ${esc(t.scope)}</td>
        <td><strong>${formatDetailedAwards(t, comp, state.teamSize)}</strong></td>
      </tr>
    `).join("");
  };

  const pitfallsHtml = Array.isArray(comp.pitfalls) && comp.pitfalls.length
    ? `
      <div class="pitfall-box">
        <div class="pitfall-box-title">注意事项</div>
        <ul class="pitfall-list">${comp.pitfalls.map(p => `<li>${esc(p)}</li>`).join("")}</ul>
      </div>
    `
    : "";

  const mentorHtml = comp.mentorAdvice
    ? `
      <div class="mentor-box">
        <div class="mentor-box-title">参赛建议</div>
        <p>${esc(comp.mentorAdvice)}</p>
      </div>
    `
    : "";

  const body = document.getElementById("drawer-body");
  body.innerHTML = `
    <div>
      <div class="card-badges">
        ${renderRoiBadge(comp)}
        <span class="meta-pill">${esc(catLabel(comp.category))}</span>
        ${comp.difficulty ? `<span class="meta-pill">难度: ${esc(comp.difficulty)}</span>` : ""}
        ${comp.recommendedGrades ? `<span class="meta-pill">推荐: ${esc(comp.recommendedGrades)}</span>` : ""}
        <span class="meta-pill">${esc(comp.teamSize)}</span>
      </div>
      <h2 class="drawer-title" id="drawer-title">${esc(comp.name)}</h2>
      ${comp.oneLiner ? `<p class="drawer-oneliner">${esc(comp.oneLiner)}</p>` : ""}
    </div>

    <div class="drawer-ddl-card ${cd.cls}">
      <div>
        <div class="drawer-ddl-label">${esc(comp.nextDeadlineLabel)}</div>
        <div class="drawer-ddl-date">${comp.dateStatus === "confirmed" ? comp.nextDeadline.slice(0, 16).replace("T", " ") + " (北京时间)" : esc(comp.prevSchedule)}</div>
      </div>
      <div class="ddl-main ${cd.cls}">${cd.main}</div>
    </div>

    <div>
      <div class="drawer-section-head">
        <h3 class="drawer-section-title">两院推免加分明细（${state.teamSize === 1 ? "个人" : state.teamSize + "人主力均分"}）</h3>
        <div class="segmented drawer-team-mini" id="drawer-team-switcher" role="group" aria-label="切换主力人数试算">
          ${[1, 2, 3, 4, 5, 6].map(n => `<button class="seg-btn ${state.teamSize === n ? "active" : ""}" data-size="${n}" type="button">${n}人</button>`).join("")}
        </div>
      </div>
      <table class="score-table">
        <thead><tr><th>学院</th><th>级别与范围</th><th>认定分值</th></tr></thead>
        <tbody>
          ${renderPolicyRows("计算机学院", scs)}
          ${renderPolicyRows("网安学院", scss)}
        </tbody>
      </table>
    </div>

    ${mentorHtml}
    ${pitfallsHtml}

    <div>
      <div class="drawer-section-head">
        <h3 class="drawer-section-title">2027 赛季日程安排</h3>
      </div>
      ${renderMilestones(comp)}
    </div>

    <div class="kv-list">
      <div class="kv-item"><strong>校内报名与选拔通道</strong>${esc(comp.buptChannel)}</div>
      <div class="kv-item"><strong>提交材料与考核形式</strong>${esc(comp.deliverable)}</div>
      <div class="kv-item"><strong>往届赛程参考</strong>${esc(comp.prevSchedule)}</div>
    </div>

    ${comp.notes ? `<div class="drawer-note">${esc(comp.notes)}</div>` : ""}

    <div class="drawer-cta">
      <a class="btn-primary" href="${esc(comp.website)}" target="_blank" rel="noopener">前往竞赛官网 ↗</a>
      ${comp.dateStatus === "confirmed" ? `<button class="ghost-btn" id="drawer-ics-btn" type="button">加入日历 (.ics)</button>` : ""}
      <button class="ghost-btn" id="drawer-copy-channel" type="button">复制报名通道</button>
    </div>

    <div class="drawer-meta-foot">数据核验日期: ${esc(comp.lastVerified)}${comp.verificationNote ? " · " + esc(comp.verificationNote) : ""}</div>
  `;

  document.getElementById("drawer-team-switcher").addEventListener("click", e => {
    const btn = e.target.closest("[data-size]");
    if (!btn) return;
    state.teamSize = Number(btn.dataset.size);
    syncTeamButtons();
    syncUrl();
    render();
    openDrawer(compId);
  });

  const icsBtn = document.getElementById("drawer-ics-btn");
  if (icsBtn) icsBtn.addEventListener("click", () => downloadICS(comp));

  document.getElementById("drawer-copy-channel").addEventListener("click", async () => {
    const text = `${comp.name}\n官网: ${comp.website}\n北邮通道: ${comp.buptChannel}`;
    try {
      await navigator.clipboard.writeText(text);
      showToast("已复制官网与北邮报名通道");
    } catch {
      showToast("复制失败，请手动选中复制");
    }
  });

  document.getElementById("drawer-backdrop").classList.remove("hidden");
  document.getElementById("detail-drawer").classList.remove("hidden");

  // Highlight active row in background list/cards
  document.querySelectorAll(".is-active-drawer").forEach(n => n.classList.remove("is-active-drawer"));
  const activeNode = document.querySelector(`[data-open="${compId}"]`);
  if (activeNode) activeNode.classList.add("is-active-drawer");
}

function closeDrawer() {
  if (!state.activeDrawerId) return;
  state.activeDrawerId = null;
  syncUrl();
  document.getElementById("drawer-backdrop").classList.add("hidden");
  document.getElementById("detail-drawer").classList.add("hidden");
  document.querySelectorAll(".is-active-drawer").forEach(n => n.classList.remove("is-active-drawer"));
  if (lastTriggerEl && document.contains(lastTriggerEl)) lastTriggerEl.focus();
}

function stepDrawer(delta) {
  if (!state.activeDrawerId || !state.lastRenderedList.length) return;
  const idx = state.lastRenderedList.findIndex(x => x.comp.id === state.activeDrawerId);
  if (idx < 0) return;
  const nextIdx = (idx + delta + state.lastRenderedList.length) % state.lastRenderedList.length;
  openDrawer(state.lastRenderedList[nextIdx].comp.id);
}

function openRulesModal() {
  const noteEl = document.getElementById("modal-policy-note");
  if (state.policyId === "compare") {
    noteEl.innerHTML = "<strong>当前口径：跨院对比（计算机学院 2026 推免标准与网络空间安全学院现行标准）</strong><br/>跨学院组队建议优先选择两院共同认定的赛事，以免出现单一学院不予认定的情况。";
  } else {
    const p = state.policies[state.policyId];
    noteEl.innerHTML = `<strong>当前口径：${esc(p.fullName)}</strong><br/>${esc(p.sourceNote)}`;
  }
  document.getElementById("rules-modal-backdrop").classList.remove("hidden");
}

function closeRulesModal() {
  document.getElementById("rules-modal-backdrop").classList.add("hidden");
}

function toggleFav(id) {
  const adding = !state.favorites.has(id);
  if (adding) state.favorites.add(id);
  else state.favorites.delete(id);
  localStorage.setItem("bupt_comp_ddl_favs", JSON.stringify([...state.favorites]));
  render();
  if (state.activeDrawerId === id) {
    const favBtn = document.getElementById("drawer-fav");
    favBtn.textContent = adding ? "★" : "☆";
    favBtn.classList.toggle("faved", adding);
  }
  showToast(adding ? "已加入收藏" : "已取消收藏");
}

function resetSingleFilter(key) {
  if (key === "tier") {
    state.tier = "all";
    document.querySelectorAll("#tier-chips .chip").forEach((c, i) => c.classList.toggle("active", i === 0));
  } else if (key === "status") {
    state.status = "all";
    document.querySelectorAll("#status-chips .chip").forEach((c, i) => c.classList.toggle("active", i === 0));
  } else if (key === "compareDiff") {
    state.compareDiff = "all";
    document.querySelectorAll("#compare-chips .chip").forEach((c, i) => c.classList.toggle("active", i === 0));
  } else if (key === "category") {
    state.category = "all";
    document.querySelectorAll("#cat-chips .chip").forEach((c, i) => c.classList.toggle("active", i === 0));
  } else if (key === "search") {
    state.search = "";
    document.getElementById("search-input").value = "";
  }
  render();
}

function resetFilters() {
  state.tier = "all";
  state.category = "all";
  state.status = "all";
  state.compareDiff = "all";
  state.search = "";
  document.getElementById("search-input").value = "";
  for (const sel of ["#tier-chips", "#cat-chips", "#status-chips", "#compare-chips"]) {
    document.querySelectorAll(`${sel} .chip`).forEach((c, i) => c.classList.toggle("active", i === 0));
  }
  render();
}

function tickCountdowns() {
  if (state.view === "timeline") return;
  const nowMs = Date.now();
  for (const comp of state.competitions) {
    if (comp.dateStatus !== "confirmed") continue;
    const el = document.querySelector(`[data-cd-id="${comp.id}"]`);
    if (!el) continue;
    const cd = getCountdown(comp, nowMs);
    el.innerHTML = `${cd.isUrgent ? '<span class="pulse-dot"></span>' : ""}${cd.main}`;
  }
}

function bindEvents() {
  document.getElementById("policy-switcher").addEventListener("click", e => {
    const btn = e.target.closest("[data-policy]");
    if (!btn) return;
    document.querySelectorAll("#policy-switcher .nav-pill").forEach(b => {
      const on = b === btn;
      b.classList.toggle("active", on);
      b.setAttribute("aria-selected", String(on));
    });
    state.policyId = btn.dataset.policy;
    syncUrl();
    render();
  });

  document.getElementById("team-size-switcher").addEventListener("click", e => {
    const btn = e.target.closest("[data-size]");
    if (!btn) return;
    state.teamSize = Number(btn.dataset.size);
    syncTeamButtons();
    syncUrl();
    render();
    if (state.activeDrawerId) openDrawer(state.activeDrawerId);
  });

  document.getElementById("view-switcher").addEventListener("click", e => {
    const btn = e.target.closest("[data-view]");
    if (!btn) return;
    document.querySelectorAll("#view-switcher .seg-btn").forEach(b => b.classList.remove("active"));
    btn.classList.add("active");
    state.view = btn.dataset.view;
    syncUrl();
    render();
  });

  const bindChipGroup = (id, key, attr) => {
    document.getElementById(id).addEventListener("click", e => {
      const btn = e.target.closest(`[data-${attr}]`);
      if (!btn) return;
      document.querySelectorAll(`#${id} .chip`).forEach(b => b.classList.remove("active"));
      btn.classList.add("active");
      state[key] = btn.dataset[attr];
      render();
    });
  };
  bindChipGroup("tier-chips", "tier", "tier");
  bindChipGroup("cat-chips", "category", "cat");
  bindChipGroup("status-chips", "status", "status");
  bindChipGroup("compare-chips", "compareDiff", "diff");

  const searchInput = document.getElementById("search-input");
  searchInput.addEventListener("input", e => {
    state.search = e.target.value;
    render();
  });
  document.getElementById("search-clear").addEventListener("click", () => {
    resetSingleFilter("search");
    searchInput.focus();
  });

  document.getElementById("active-filters").addEventListener("click", e => {
    const btn = e.target.closest("[data-remove-filter]");
    if (btn) resetSingleFilter(btn.dataset.removeFilter);
  });

  document.getElementById("sort-select").addEventListener("change", e => {
    state.sort = e.target.value;
    render();
  });
  document.getElementById("show-inactive-toggle").addEventListener("change", e => {
    state.showInactive = e.target.checked;
    render();
  });
  document.getElementById("reset-filters-btn").addEventListener("click", resetFilters);
  document.getElementById("clear-filters-inline").addEventListener("click", resetFilters);

  for (const id of ["list-view", "cards-view", "timeline-view"]) {
    const el = document.getElementById(id);
    el.addEventListener("click", e => {
      if (e.target.closest("[data-stop]")) return;
      const favBtn = e.target.closest("[data-fav]");
      if (favBtn) {
        e.stopPropagation();
        toggleFav(favBtn.dataset.fav);
        return;
      }
      const opener = e.target.closest("[data-open]");
      if (opener) openDrawer(opener.dataset.open, opener);
    });
    el.addEventListener("keydown", e => {
      if (e.key === "Enter" || e.key === " ") {
        const opener = e.target.closest("[data-open]");
        if (opener && !e.target.closest("a, button")) {
          e.preventDefault();
          openDrawer(opener.dataset.open, opener);
        }
      }
    });
  }

  document.getElementById("drawer-close").addEventListener("click", closeDrawer);
  document.getElementById("drawer-backdrop").addEventListener("click", closeDrawer);
  document.getElementById("drawer-prev").addEventListener("click", () => stepDrawer(-1));
  document.getElementById("drawer-next").addEventListener("click", () => stepDrawer(1));
  document.getElementById("drawer-fav").addEventListener("click", () => {
    if (state.activeDrawerId) toggleFav(state.activeDrawerId);
  });
  document.getElementById("drawer-share").addEventListener("click", async () => {
    try {
      await navigator.clipboard.writeText(location.href);
      showToast("已复制直达链接");
    } catch {
      showToast("复制失败，请从地址栏复制");
    }
  });

  document.getElementById("open-rules-btn").addEventListener("click", openRulesModal);
  document.getElementById("close-rules-btn").addEventListener("click", closeRulesModal);
  document.getElementById("rules-modal-backdrop").addEventListener("click", e => {
    if (e.target.id === "rules-modal-backdrop") closeRulesModal();
  });

  document.addEventListener("keydown", e => {
    if (e.key === "Escape") {
      closeDrawer();
      closeRulesModal();
    } else if (e.key === "/" && document.activeElement.tagName !== "INPUT") {
      e.preventDefault();
      searchInput.focus();
    } else if (state.activeDrawerId && e.key === "ArrowLeft") {
      stepDrawer(-1);
    } else if (state.activeDrawerId && e.key === "ArrowRight") {
      stepDrawer(1);
    }
  });
}

async function boot() {
  initTheme();
  const [compRes, polIdxRes] = await Promise.all([
    fetch("data/competitions.json"),
    fetch("data/policies/index.json")
  ]);
  const compDoc = await compRes.json();
  const polIdx = await polIdxRes.json();

  state.meta = compDoc.meta;
  state.categories = compDoc.meta.categories;
  state.competitions = compDoc.competitions;
  document.getElementById("last-updated-pill").textContent = `核验 ${state.meta.lastUpdated}`;

  document.getElementById("cat-chips").innerHTML = [
    `<button class="chip active" data-cat="all" type="button">全方向</button>`,
    ...state.categories.map(c => `<button class="chip" data-cat="${c.id}" type="button">${esc(c.label)}</button>`)
  ].join("");

  const polDocs = await Promise.all(
    polIdx.policies.map(async p => [p.id, await (await fetch(p.file)).json()])
  );
  for (const [id, doc] of polDocs) state.policies[id] = doc;

  bindEvents();
  const deepCompId = restoreFromUrl();
  render();
  if (deepCompId) openDrawer(deepCompId);
  setInterval(tickCountdowns, 1000);
}

boot().catch(err => {
  document.getElementById("results-count").textContent = "加载失败：" + err.message;
});
