const TIER_RANK = { "S": 5, "A+": 4, "A": 3, "B+": 2, "B": 1 };
const TIER_CLASS = { "S": "tier-S", "A+": "tier-Ap", "A": "tier-A", "B+": "tier-Bp", "B": "tier-B" };
const AWARD_LABELS = { special: "特等", first: "一等", second: "二等", third: "三等", awarded: "获奖", selected: "入选", oPrize: "O奖" };
const TIMELINE_MONTHS = [
  "2026-12", "2027-01", "2027-02", "2027-03", "2027-04", "2027-05",
  "2027-06", "2027-07", "2027-08", "2027-09", "2027-10", "2027-11", "2027-12"
];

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

function calcTeamPerPerson(soloScore, teamSize, comp, tierObj) {
  if (teamSize <= 1 || comp.teamType === "individual" || tierObj.noTeamFormula) return soloScore;
  const x = Math.min(Math.max(teamSize, 1), 6);
  return Math.round(((soloScore * (1 + (x - 1) * 0.6)) / x) * 100) / 100;
}

function fmtNum(v) {
  return Number.isInteger(v) ? String(v) : v.toFixed(2).replace(/0$/, "");
}

function formatCompactScore(tierObj, comp, teamSize) {
  if (tierObj.noTeamFormula && tierObj.maxSolo) {
    return "国金 4/3/2.5/2分";
  }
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
  if (comp.dateStatus === "inactive") return "2018-2020 后无公开赛";
  if (comp.dateStatus === "confirmed") {
    const d = comp.nextDeadline;
    const hm = d.slice(11, 16);
    return `${d.slice(0, 10)}${hm !== "23:59" ? " " + hm : ""} 截`;
  }
  if (comp.dateStatus === "closed-season") {
    return `下季约 ${comp.nextDeadline.slice(0, 7)}`;
  }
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
    return { cls: "inactive", main: "近年无赛", sub: "疑似停办", diff: Number.MAX_SAFE_INTEGER, isUrgent: false };
  }
  if (comp.dateStatus === "confirmed") {
    if (diff <= 0) return { cls: "closed-season", main: "已截止", sub: "待下阶段", diff, isUrgent: false };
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
  const m = comp.teamSize.match(/(\d+(?:-\d+)?人|<=?\d+人)/);
  return m ? m[1] : "团队";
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
      if (state.status === "fav" && !state.favorites.has(comp.id)) return false;

      if (q) {
        const hay = [
          comp.name, comp.shortName, ...(comp.aliases || []),
          comp.buptChannel, comp.deliverable, comp.notes, comp.timeline2027
        ].join(" ").toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

  list.sort((a, b) => {
    if (state.sort === "tier") {
      const tr = (TIER_RANK[b.entry.highestTier] || 0) - (TIER_RANK[a.entry.highestTier] || 0);
      if (tr !== 0) return tr;
    }
    if (state.sort === "name") return a.comp.name.localeCompare(b.comp.name, "zh-CN");
    const ai = a.comp.dateStatus === "inactive" ? 1 : 0;
    const bi = b.comp.dateStatus === "inactive" ? 1 : 0;
    if (ai !== bi) return ai - bi;
    const da = new Date(a.comp.nextDeadline).getTime() - nowMs;
    const db = new Date(b.comp.nextDeadline).getTime() - nowMs;
    if ((da <= 0) !== (db <= 0)) return da <= 0 ? 1 : -1;
    return da - db;
  });

  return list;
}

function renderScoreSummary(comp, entry) {
  if (state.policyId === "compare") {
    const s1 = entry.scs ? `<span class="tier-badge ${TIER_CLASS[entry.scs.highestTier]}">计 ${entry.scs.highestTier}</span>` : `<span class="tier-badge tier-none">计 无</span>`;
    const s2 = entry.scss ? `<span class="tier-badge ${TIER_CLASS[entry.scss.highestTier]}">网 ${entry.scss.highestTier}</span>` : `<span class="tier-badge tier-none">网 无</span>`;
    const refTier = (entry.scs || entry.scss).tiers[0];
    return `
      <div class="row-score">${s1} ${s2}</div>
      <span class="row-score-sub">${formatCompactScore(refTier, comp, state.teamSize)}</span>
    `;
  }
  const top = entry.tiers[0];
  const extra = entry.tiers.length > 1 ? ` · 含${entry.tiers.slice(1).map(t => t.tier).join("/")}` : "";
  return `
    <div class="row-score">${formatCompactScore(top, comp, state.teamSize)}</div>
    <span class="row-score-sub">${top.scope}${extra}</span>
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
    return `
      <div class="comp-row ${cd.isUrgent ? "is-urgent" : ""} ${comp.dateStatus === "inactive" ? "is-inactive" : ""}" data-open="${comp.id}" tabindex="0" role="button">
        <button class="fav-btn ${fav ? "faved" : ""}" data-fav="${comp.id}" type="button" aria-label="收藏">${fav ? "★" : "☆"}</button>
        <div class="row-main">
          <div class="row-title-line">
            ${renderBadges(entry)}
            <span class="row-title">${comp.name}</span>
          </div>
          <div class="row-meta">
            <span>${catLabel(comp.category)}</span>
            <span>·</span>
            <span>${getShortTeam(comp)}</span>
            ${comp.dateStatus === "confirmed" ? `<span>·</span><span>${comp.nextDeadlineLabel.replace(/（.*?）/g, "").slice(0, 18)}</span>` : ""}
          </div>
        </div>
        <div class="row-score-wrap">${renderScoreSummary(comp, entry)}</div>
        <div class="row-ddl">
          <div class="ddl-main ${cd.cls}" data-cd-id="${comp.id}">${cd.isUrgent ? '<span class="pulse-dot"></span>' : ""}${cd.main}</div>
          <div class="ddl-sub">${cd.sub}</div>
        </div>
        <div class="row-actions">
          <a class="ext-btn" href="${comp.website}" target="_blank" rel="noopener" data-stop="1">官网 ↗</a>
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
    return `
      <article class="card ${cd.isUrgent ? "is-urgent" : ""} ${comp.dateStatus === "inactive" ? "is-inactive" : ""}" data-open="${comp.id}" tabindex="0" role="button">
        <div class="card-top">
          <div class="card-badges">
            ${renderBadges(entry)}
            <span class="cat-tag">${catLabel(comp.category)}</span>
          </div>
          <button class="fav-btn ${fav ? "faved" : ""}" data-fav="${comp.id}" type="button" aria-label="收藏">${fav ? "★" : "☆"}</button>
        </div>
        <h2 class="card-title">${comp.name}</h2>
        <div class="card-metrics ${cd.cls}">
          <div>
            <div class="ddl-main ${cd.cls}" data-cd-id="${comp.id}">${cd.isUrgent ? '<span class="pulse-dot"></span>' : ""}${cd.main}</div>
            <div class="ddl-sub">${cd.sub}</div>
          </div>
          <div style="text-align:right;">${renderScoreSummary(comp, entry)}</div>
        </div>
        <div class="card-foot">
          <span>${getShortTeam(comp)} · 点击看详情</span>
          <a class="ext-btn" href="${comp.website}" target="_blank" rel="noopener" data-stop="1">官网 ↗</a>
        </div>
      </article>
    `;
  }).join("");
}

function renderTimeline(list) {
  const el = document.getElementById("timeline-view");
  el.innerHTML = TIMELINE_MONTHS.map(ym => {
    const hits = list.filter(({ comp }) => (comp.months || []).includes(ym));
    const [y, m] = ym.split("-");
    const chips = hits.length
      ? hits.map(({ comp, entry }) => `
          <button class="t-chip ${comp.dateStatus === "confirmed" ? "confirmed" : ""}" data-open="${comp.id}" type="button">
            <span class="tier-badge ${TIER_CLASS[entry.highestTier]}">${entry.highestTier}</span>
            <span>${comp.shortName}</span>
          </button>
        `).join("")
      : `<span style="font-size:12px;color:var(--muted);">无主要节点</span>`;
    return `
      <div class="month-row">
        <div class="month-label">${y}.${m}<span>${hits.length} 项</span></div>
        <div class="month-items">${chips}</div>
      </div>
    `;
  }).join("");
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

  document.getElementById("cnt-confirmed").textContent = String(confirmed);
  document.getElementById("cnt-soon90").textContent = String(soon90);
  document.getElementById("cnt-fav").textContent = String(state.favorites.size);
  document.getElementById("inactive-toggle-label").textContent = `显示 ${inactiveCount} 项停办赛事`;

  const isCompare = state.policyId === "compare";
  document.getElementById("compare-chips").classList.toggle("hidden", !isCompare);
  document.getElementById("compare-divider").classList.toggle("hidden", !isCompare);

  const formulaNote = document.getElementById("team-formula-note");
  if (state.teamSize > 1) {
    formulaNote.classList.remove("hidden");
    formulaNote.textContent = `${state.teamSize}人主力均分（×${fmtNum(1 + (state.teamSize - 1) * 0.6)}÷${state.teamSize}）`;
  } else {
    formulaNote.classList.add("hidden");
  }

  const hasFilter = state.tier !== "all" || state.category !== "all" || state.status !== "all" || state.compareDiff !== "all" || state.search.trim() !== "";
  document.getElementById("clear-filters-inline").classList.toggle("hidden", !hasFilter);
}

function render() {
  updateCounts();
  const list = getFilteredList();
  state.lastRenderedList = list;
  document.getElementById("results-count").textContent = `显示 ${list.length} 项竞赛`;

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
}

function openDrawer(compId) {
  const comp = state.competitions.find(c => c.id === compId);
  if (!comp) return;
  state.activeDrawerId = compId;
  const cd = getCountdown(comp, Date.now());
  const fav = state.favorites.has(comp.id);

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
        <td><span class="tier-badge ${TIER_CLASS[t.tier]}">${t.tier}</span> ${t.scope}</td>
        <td><strong>${formatDetailedAwards(t, comp, state.teamSize)}</strong></td>
      </tr>
    `).join("");
  };

  const body = document.getElementById("drawer-body");
  body.innerHTML = `
    <div>
      <div class="card-badges">
        <span class="cat-tag">${catLabel(comp.category)}</span>
        <span class="cat-tag">${comp.teamSize}</span>
      </div>
      <h2 class="drawer-title" id="drawer-title">${comp.name}</h2>
    </div>

    <div class="drawer-ddl-card ${cd.cls}">
      <div>
        <div style="font-size:12.5px;font-weight:700;">${comp.nextDeadlineLabel}</div>
        <div style="font-size:12px;color:var(--muted);margin-top:2px;">${comp.dateStatus === "confirmed" ? comp.nextDeadline.slice(0, 16).replace("T", " ") + " (北京时间)" : comp.prevSchedule}</div>
      </div>
      <div class="ddl-main ${cd.cls}">${cd.main}</div>
    </div>

    <div>
      <h3 class="drawer-section-title">两院推免加分明细（当前：${state.teamSize === 1 ? "个人" : state.teamSize + "人主力均分"}）</h3>
      <table class="score-table">
        <thead><tr><th>学院</th><th>级别与范围</th><th>认定分值</th></tr></thead>
        <tbody>
          ${renderPolicyRows("计算机学院", scs)}
          ${renderPolicyRows("网安学院", scss)}
        </tbody>
      </table>
    </div>

    <div class="kv-list">
      <div class="kv-item"><strong>2027 赛季节奏</strong>${comp.timeline2027}</div>
      <div class="kv-item"><strong>北邮报名通道</strong>${comp.buptChannel}</div>
      <div class="kv-item"><strong>作品与考核形式</strong>${comp.deliverable}</div>
      <div class="kv-item"><strong>上届参考</strong>${comp.prevSchedule}</div>
    </div>

    ${comp.notes ? `<div class="drawer-note">${comp.notes}</div>` : ""}

    <div class="drawer-cta">
      <a class="btn-primary" href="${comp.website}" target="_blank" rel="noopener">前往竞赛官网 ↗</a>
      ${comp.dateStatus === "confirmed" ? `<button class="ghost-btn" id="drawer-ics-btn" type="button">加入日历 (.ics)</button>` : ""}
    </div>
  `;

  const icsBtn = document.getElementById("drawer-ics-btn");
  if (icsBtn) icsBtn.addEventListener("click", () => downloadICS(comp));

  document.getElementById("drawer-backdrop").classList.remove("hidden");
  document.getElementById("detail-drawer").classList.remove("hidden");
}

function closeDrawer() {
  state.activeDrawerId = null;
  document.getElementById("drawer-backdrop").classList.add("hidden");
  document.getElementById("detail-drawer").classList.add("hidden");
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
    noteEl.innerHTML = "<strong>当前口径：跨院对比（计算机学院 2026 vs 网安学院现行）</strong>。跨院组队请优先选“两院共有”赛事。";
  } else {
    const p = state.policies[state.policyId];
    noteEl.innerHTML = `<strong>当前口径：${p.fullName}</strong><br/>${p.sourceNote}`;
  }
  document.getElementById("rules-modal-backdrop").classList.remove("hidden");
}

function closeRulesModal() {
  document.getElementById("rules-modal-backdrop").classList.add("hidden");
}

function toggleFav(id) {
  if (state.favorites.has(id)) state.favorites.delete(id);
  else state.favorites.add(id);
  localStorage.setItem("bupt_comp_ddl_favs", JSON.stringify([...state.favorites]));
  render();
  if (state.activeDrawerId === id) {
    const favBtn = document.getElementById("drawer-fav");
    const isFav = state.favorites.has(id);
    favBtn.textContent = isFav ? "★" : "☆";
    favBtn.classList.toggle("faved", isFav);
  }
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
    render();
  });

  document.getElementById("team-size-switcher").addEventListener("click", e => {
    const btn = e.target.closest("[data-size]");
    if (!btn) return;
    document.querySelectorAll("#team-size-switcher .seg-btn").forEach(b => b.classList.remove("active"));
    btn.classList.add("active");
    state.teamSize = Number(btn.dataset.size);
    render();
    if (state.activeDrawerId) openDrawer(state.activeDrawerId);
  });

  document.getElementById("view-switcher").addEventListener("click", e => {
    const btn = e.target.closest("[data-view]");
    if (!btn) return;
    document.querySelectorAll("#view-switcher .seg-btn").forEach(b => b.classList.remove("active"));
    btn.classList.add("active");
    state.view = btn.dataset.view;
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

  document.getElementById("search-input").addEventListener("input", e => {
    state.search = e.target.value;
    render();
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

  // Delegated clicks for list / cards / timeline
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
      if (opener) openDrawer(opener.dataset.open);
    });
    el.addEventListener("keydown", e => {
      if (e.key === "Enter" || e.key === " ") {
        const opener = e.target.closest("[data-open]");
        if (opener && !e.target.closest("a, button")) {
          e.preventDefault();
          openDrawer(opener.dataset.open);
        }
      }
    });
  }

  // Drawer & Rules Modal
  document.getElementById("drawer-close").addEventListener("click", closeDrawer);
  document.getElementById("drawer-backdrop").addEventListener("click", closeDrawer);
  document.getElementById("drawer-prev").addEventListener("click", () => stepDrawer(-1));
  document.getElementById("drawer-next").addEventListener("click", () => stepDrawer(1));
  document.getElementById("drawer-fav").addEventListener("click", () => {
    if (state.activeDrawerId) toggleFav(state.activeDrawerId);
  });

  document.getElementById("open-rules-btn").addEventListener("click", openRulesModal);
  document.getElementById("close-rules-btn").addEventListener("click", closeRulesModal);
  document.getElementById("rules-modal-backdrop").addEventListener("click", e => {
    if (e.target.id === "rules-modal-backdrop") closeRulesModal();
  });

  // Keyboard shortcuts
  document.addEventListener("keydown", e => {
    if (e.key === "Escape") {
      closeDrawer();
      closeRulesModal();
    } else if (e.key === "/" && document.activeElement.tagName !== "INPUT") {
      e.preventDefault();
      document.getElementById("search-input").focus();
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
    ...state.categories.map(c => `<button class="chip" data-cat="${c.id}" type="button">${c.label}</button>`)
  ].join("");

  const polDocs = await Promise.all(
    polIdx.policies.map(async p => [p.id, await (await fetch(p.file)).json()])
  );
  for (const [id, doc] of polDocs) state.policies[id] = doc;

  bindEvents();
  render();
  setInterval(tickCountdowns, 1000);
}

boot().catch(err => {
  document.getElementById("results-count").textContent = "加载失败：" + err.message;
});
