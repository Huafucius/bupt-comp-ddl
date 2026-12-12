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
  search: "",
  sort: "deadline",
  view: "cards",
  favorites: new Set(JSON.parse(localStorage.getItem("bupt_comp_ddl_favs") || "[]"))
};

function initTheme() {
  const saved = localStorage.getItem("bupt_comp_ddl_theme");
  const prefersDark = window.matchMedia("(prefers-color-scheme: dark)").matches;
  const theme = saved || (prefersDark ? "dark" : "light");
  document.documentElement.setAttribute("data-theme", theme);
  document.getElementById("theme-toggle").addEventListener("click", () => {
    const next = document.documentElement.getAttribute("data-theme") === "dark" ? "light" : "dark";
    document.documentElement.setAttribute("data-theme", next);
    localStorage.setItem("bupt_comp_ddl_theme", next);
  });
}

function calcTeamPerPerson(soloScore, teamSize, comp, tierObj) {
  if (teamSize <= 1 || comp.teamType === "individual" || tierObj.noTeamFormula) {
    return soloScore;
  }
  const x = Math.min(Math.max(teamSize, 1), 6);
  const total = soloScore * (1 + (x - 1) * 0.6);
  return Math.round((total / x) * 100) / 100;
}

function formatScore(val) {
  return Number.isInteger(val) ? String(val) : val.toFixed(2).replace(/0$/, "");
}

function formatAwards(tierObj, comp, teamSize) {
  if (tierObj.customRule && !tierObj.awards) {
    return tierObj.customRule;
  }
  const parts = [];
  for (const key of ["special", "first", "second", "third", "awarded", "selected", "oPrize"]) {
    if (tierObj.awards && tierObj.awards[key] != null) {
      const s = calcTeamPerPerson(tierObj.awards[key], teamSize, comp, tierObj);
      parts.push(`${AWARD_LABELS[key]} ${formatScore(s)}`);
    }
  }
  const suffix = teamSize > 1 && comp.teamType !== "individual" && !tierObj.noTeamFormula ? "分/人" : "分";
  if (tierObj.customRule && parts.length) {
    return `${parts.join(" / ")}${suffix}（${tierObj.customRule}）`;
  }
  return parts.length ? `${parts.join(" / ")}${suffix}` : "";
}

function getCountdownInfo(comp, nowMs) {
  const targetMs = new Date(comp.nextDeadline).getTime();
  const diff = targetMs - nowMs;
  const days = Math.floor(diff / 86400000);
  const hours = Math.floor((diff % 86400000) / 3600000);
  const mins = Math.floor((diff % 3600000) / 60000);
  const secs = Math.floor((diff % 60000) / 1000);

  if (comp.dateStatus === "confirmed") {
    if (diff <= 0) {
      return { boxClass: "closed-season", main: "已截止", tag: "待更新下阶段", diff, isUrgent: false };
    }
    const pad = n => String(n).padStart(2, "0");
    const isUrgent = days <= 10;
    return {
      boxClass: isUrgent ? "urgent" : "confirmed",
      main: `${days}天 ${pad(hours)}:${pad(mins)}:${pad(secs)}`,
      tag: isUrgent ? "即将截稿 · 已官宣" : "已官宣确切时间",
      diff,
      isUrgent
    };
  }
  if (comp.dateStatus === "inactive") {
    return {
      boxClass: "inactive",
      main: "近年无赛",
      tag: "疑似停办 · 勿作主力",
      diff: Number.MAX_SAFE_INTEGER,
      isUrgent: false
    };
  }
  if (comp.dateStatus === "closed-season") {
    return {
      boxClass: "closed-season",
      main: diff > 0 ? `下季约 ${days} 天后` : "本季已截",
      tag: "本季刚截 · 等下届",
      diff,
      isUrgent: false
    };
  }
  return {
    boxClass: "estimated",
    main: diff > 0 ? `约 ${days} 天后` : "近期留意官网",
    tag: "按上届周期预估",
    diff,
    isUrgent: false
  };
}

function getEffectiveEntry(comp) {
  if (state.policyId === "compare") {
    const scs = state.policies.scs_2026?.entries[comp.id] || null;
    const scss = state.policies.scss_2023?.entries[comp.id] || null;
    if (!scs && !scss) return null;
    const bestTier = [scs?.highestTier, scss?.highestTier]
      .filter(Boolean)
      .sort((a, b) => TIER_RANK[b] - TIER_RANK[a])[0];
    return { highestTier: bestTier, scs, scss };
  }
  return state.policies[state.policyId]?.entries[comp.id] || null;
}

function getFilteredList() {
  const nowMs = Date.now();
  const q = state.search.trim().toLowerCase();

  const list = state.competitions
    .map(comp => ({ comp, entry: getEffectiveEntry(comp) }))
    .filter(({ comp, entry }) => {
      if (!entry) return false;

      if (state.policyId === "compare") {
        if (state.compareDiff === "both" && !(entry.scs && entry.scss)) return false;
        if (state.compareDiff === "scs-only" && !(entry.scs && !entry.scss)) return false;
        if (state.compareDiff === "scss-only" && !(!entry.scs && entry.scss)) return false;
      }

      if (state.tier !== "all") {
        if (state.policyId === "compare") {
          const allTiers = [
            ...(entry.scs?.tiers || []).map(t => t.tier),
            ...(entry.scss?.tiers || []).map(t => t.tier)
          ];
          if (!allTiers.includes(state.tier)) return false;
        } else {
          const tiers = entry.tiers.map(t => t.tier);
          if (!tiers.includes(state.tier)) return false;
        }
      }

      if (state.category !== "all" && comp.category !== state.category) return false;

      const diff = new Date(comp.nextDeadline).getTime() - nowMs;
      if (state.status === "confirmed" && comp.dateStatus !== "confirmed") return false;
      if (state.status === "estimated" && comp.dateStatus !== "estimated") return false;
      if (state.status === "inactive" && comp.dateStatus !== "inactive") return false;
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
    if (state.sort === "name") {
      return a.comp.name.localeCompare(b.comp.name, "zh-CN");
    }
    // Inactive always last in deadline sort
    const aInact = a.comp.dateStatus === "inactive" ? 1 : 0;
    const bInact = b.comp.dateStatus === "inactive" ? 1 : 0;
    if (aInact !== bInact) return aInact - bInact;
    const da = new Date(a.comp.nextDeadline).getTime() - nowMs;
    const db = new Date(b.comp.nextDeadline).getTime() - nowMs;
    const aPast = da <= 0 ? 1 : 0;
    const bPast = db <= 0 ? 1 : 0;
    if (aPast !== bPast) return aPast - bPast;
    return da - db;
  });

  return list;
}

function catLabel(catId) {
  return state.categories.find(c => c.id === catId)?.label || catId;
}

function renderPolicyBanner() {
  const banner = document.getElementById("policy-banner");
  const compareGroup = document.getElementById("compare-filter-group");

  if (state.policyId === "compare") {
    compareGroup.classList.remove("hidden");
    banner.innerHTML = `<strong>跨院对比模式（计算机学院 2026 推免 vs 网络空间安全学院现行细则）</strong>：S / A+ / B+ 为北邮校级全专业通用；A / B 级各院自主遴选（不超过 30 项）。跨院组队优先选“两院共有”赛事，避免队友一方无法加分。`;
  } else {
    compareGroup.classList.add("hidden");
    const p = state.policies[state.policyId];
    banner.innerHTML = `<strong>${p.fullName}</strong>：${p.sourceNote}`;
  }
}

function renderKPIs() {
  const nowMs = Date.now();
  const inScope = state.competitions.filter(c => getEffectiveEntry(c) !== null);
  const confirmed = inScope.filter(c => c.dateStatus === "confirmed" && new Date(c.nextDeadline).getTime() > nowMs).length;
  const soon90 = inScope.filter(c => {
    if (c.dateStatus === "inactive") return false;
    const d = new Date(c.nextDeadline).getTime() - nowMs;
    return d > 0 && d <= 90 * 86400000;
  }).length;

  document.getElementById("kpi-total").textContent = String(inScope.length);
  document.getElementById("kpi-confirmed").textContent = String(confirmed);
  document.getElementById("kpi-90d").textContent = String(soon90);
  document.getElementById("kpi-fav").textContent = String(state.favorites.size);
}

function renderScoreBlock(comp, entry) {
  if (state.policyId === "compare") {
    const renderOne = (label, polEntry) => {
      if (!polEntry) {
        return `<div class="compare-col"><div class="col-name">${label}</div><span class="tier-badge tier-none">未列入本院名录</span></div>`;
      }
      const lines = polEntry.tiers.map(t =>
        `<div style="margin-top:4px;"><span class="tier-badge ${TIER_CLASS[t.tier]}">${t.tier}</span> <span>${t.scope}</span><div style="color:var(--accent-text);font-weight:700;margin-top:2px;">${formatAwards(t, comp, state.teamSize)}</div></div>`
      ).join("");
      return `<div class="compare-col"><div class="col-name">${label}</div>${lines}</div>`;
    };
    return `<div class="compare-grid">${renderOne("计算机学院（2026）", entry.scs)}${renderOne("网安学院（现行）", entry.scss)}</div>`;
  }

  return `<div class="scores-list">${entry.tiers.map(t => `
    <div class="score-row">
      <span class="score-scope"><span class="tier-badge ${TIER_CLASS[t.tier]}">${t.tier}</span> ${t.scope}</span>
      <span class="score-vals">${formatAwards(t, comp, state.teamSize)}</span>
    </div>
  `).join("")}</div>`;
}

function renderCards(list) {
  const nowMs = Date.now();
  const container = document.getElementById("cards-view");
  container.innerHTML = list.map(({ comp, entry }) => {
    const cd = getCountdownInfo(comp, nowMs);
    const isFav = state.favorites.has(comp.id);
    const topTiers = state.policyId === "compare"
      ? [
          entry.scs && entry.scss ? `<span class="tier-badge tier-Bp">两院共有</span>` :
          entry.scs ? `<span class="tier-badge tier-A">仅计算机</span>` :
          `<span class="tier-badge tier-Ap">仅网安</span>`
        ]
      : [...new Set(entry.tiers.map(t => t.tier))].map(t => `<span class="tier-badge ${TIER_CLASS[t]}">${t} 级</span>`);

    const dateStr = comp.dateStatus === "confirmed"
      ? comp.nextDeadline.slice(0, 16).replace("T", " ") + " (北京时间)"
      : comp.prevSchedule;

    return `
      <article class="card ${cd.isUrgent ? "card-urgent" : ""} ${comp.dateStatus === "inactive" ? "card-inactive" : ""}" data-id="${comp.id}">
        <div class="card-head">
          <div class="badges">
            ${topTiers.join("")}
            <span class="cat-pill">${catLabel(comp.category)}</span>
          </div>
          <button class="fav-btn ${isFav ? "faved" : ""}" data-fav="${comp.id}" type="button" title="${isFav ? "取消收藏" : "收藏盯防"}">${isFav ? "★" : "☆"}</button>
        </div>

        <h2 class="card-title">${comp.name}<span class="card-short">${comp.shortName}</span></h2>

        <div class="ddl-box ${cd.boxClass}">
          <div>
            <div class="ddl-label">${comp.nextDeadlineLabel}</div>
            <div class="ddl-date">${dateStr}</div>
          </div>
          <div class="countdown">
            <div class="countdown-main" data-cd-id="${comp.id}">${cd.main}</div>
            <div class="countdown-tag">${cd.tag}</div>
          </div>
        </div>

        ${renderScoreBlock(comp, entry)}

        <div class="info-list">
          <div><strong>2027 节奏：</strong>${comp.timeline2027}</div>
          <div><strong>报名通道：</strong>${comp.buptChannel}</div>
          <div><strong>提交形式：</strong>${comp.deliverable}</div>
        </div>

        ${comp.notes ? `<div class="note-box">${comp.notes}</div>` : ""}

        <div class="card-foot">
          <span class="team-meta">组队：${comp.teamSize}</span>
          <a class="official-link" href="${comp.website}" target="_blank" rel="noopener">赛事官网 &rarr;</a>
        </div>
      </article>
    `;
  }).join("");
}

function renderTimeline(list) {
  const wrap = document.getElementById("timeline-view");
  wrap.innerHTML = TIMELINE_MONTHS.map(ym => {
    const hits = list.filter(({ comp }) => (comp.months || []).includes(ym));
    const [y, m] = ym.split("-");
    const itemsHtml = hits.length
      ? hits.map(({ comp, entry }) => `
          <a class="t-chip ${comp.dateStatus === "confirmed" ? "confirmed" : ""}" href="${comp.website}" target="_blank" rel="noopener" title="${comp.timeline2027}">
            <span class="tier-badge ${TIER_CLASS[entry.highestTier]}">${entry.highestTier}</span>
            <span>${comp.shortName}</span>
          </a>
        `).join("")
      : `<span style="font-size:12.5px;color:var(--muted);">当前筛选下本月无主要报名/截稿节点</span>`;
    return `
      <div class="month-row">
        <div class="month-label">${y}年${Number(m)}月<span>${hits.length} 项活跃</span></div>
        <div class="month-items">${itemsHtml}</div>
      </div>
    `;
  }).join("");
}

function render() {
  renderPolicyBanner();
  renderKPIs();
  const list = getFilteredList();
  document.getElementById("results-count").textContent =
    `共显示 ${list.length} 项竞赛（团队换算：${state.teamSize === 1 ? "个人标准" : `${state.teamSize}人主力均分`}）`;

  const emptyEl = document.getElementById("empty-state");
  const cardsEl = document.getElementById("cards-view");
  const timeEl = document.getElementById("timeline-view");

  if (!list.length) {
    emptyEl.classList.remove("hidden");
    cardsEl.classList.add("hidden");
    timeEl.classList.add("hidden");
    return;
  }

  emptyEl.classList.add("hidden");
  if (state.view === "cards") {
    cardsEl.classList.remove("hidden");
    timeEl.classList.add("hidden");
    renderCards(list);
  } else {
    cardsEl.classList.add("hidden");
    timeEl.classList.remove("hidden");
    renderTimeline(list);
  }
}

function tickCountdowns() {
  if (state.view !== "cards") return;
  const nowMs = Date.now();
  for (const comp of state.competitions) {
    if (comp.dateStatus !== "confirmed") continue;
    const el = document.querySelector(`[data-cd-id="${comp.id}"]`);
    if (el) {
      el.textContent = getCountdownInfo(comp, nowMs).main;
    }
  }
}

function bindEvents() {
  document.getElementById("policy-switcher").addEventListener("click", e => {
    const btn = e.target.closest("[data-policy]");
    if (!btn) return;
    document.querySelectorAll("#policy-switcher .seg-btn").forEach(b => b.classList.remove("active"));
    btn.classList.add("active");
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
  });

  document.getElementById("view-switcher").addEventListener("click", e => {
    const btn = e.target.closest("[data-view]");
    if (!btn) return;
    document.querySelectorAll("#view-switcher .seg-btn").forEach(b => b.classList.remove("active"));
    btn.classList.add("active");
    state.view = btn.dataset.view;
    render();
  });

  document.getElementById("tier-chips").addEventListener("click", e => {
    const btn = e.target.closest("[data-tier]");
    if (!btn) return;
    document.querySelectorAll("#tier-chips .chip").forEach(b => b.classList.remove("active"));
    btn.classList.add("active");
    state.tier = btn.dataset.tier;
    render();
  });

  document.getElementById("cat-chips").addEventListener("click", e => {
    const btn = e.target.closest("[data-cat]");
    if (!btn) return;
    document.querySelectorAll("#cat-chips .chip").forEach(b => b.classList.remove("active"));
    btn.classList.add("active");
    state.category = btn.dataset.cat;
    render();
  });

  document.getElementById("status-chips").addEventListener("click", e => {
    const btn = e.target.closest("[data-status]");
    if (!btn) return;
    document.querySelectorAll("#status-chips .chip").forEach(b => b.classList.remove("active"));
    btn.classList.add("active");
    state.status = btn.dataset.status;
    render();
  });

  document.getElementById("compare-chips").addEventListener("click", e => {
    const btn = e.target.closest("[data-diff]");
    if (!btn) return;
    document.querySelectorAll("#compare-chips .chip").forEach(b => b.classList.remove("active"));
    btn.classList.add("active");
    state.compareDiff = btn.dataset.diff;
    render();
  });

  document.getElementById("search-input").addEventListener("input", e => {
    state.search = e.target.value;
    render();
  });

  document.getElementById("sort-select").addEventListener("change", e => {
    state.sort = e.target.value;
    render();
  });

  document.getElementById("cards-view").addEventListener("click", e => {
    const btn = e.target.closest("[data-fav]");
    if (!btn) return;
    const id = btn.dataset.fav;
    if (state.favorites.has(id)) state.favorites.delete(id);
    else state.favorites.add(id);
    localStorage.setItem("bupt_comp_ddl_favs", JSON.stringify([...state.favorites]));
    render();
  });

  document.getElementById("reset-filters-btn").addEventListener("click", () => {
    state.tier = "all";
    state.category = "all";
    state.status = "all";
    state.compareDiff = "all";
    state.search = "";
    document.getElementById("search-input").value = "";
    for (const sel of ["#tier-chips", "#cat-chips", "#status-chips", "#compare-chips"]) {
      const chips = document.querySelectorAll(`${sel} .chip`);
      chips.forEach((c, i) => c.classList.toggle("active", i === 0));
    }
    render();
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
  document.getElementById("last-updated-pill").textContent = `数据核验：${state.meta.lastUpdated}`;

  const catChips = document.getElementById("cat-chips");
  catChips.innerHTML = [
    `<button class="chip active" data-cat="all" type="button">全部</button>`,
    ...state.categories.map(c => `<button class="chip" data-cat="${c.id}" type="button">${c.label}</button>`)
  ].join("");

  const polDocs = await Promise.all(
    polIdx.policies.map(async p => [p.id, await (await fetch(p.file)).json()])
  );
  for (const [id, doc] of polDocs) {
    state.policies[id] = doc;
  }

  bindEvents();
  render();
  setInterval(tickCountdowns, 1000);
}

boot().catch(err => {
  document.getElementById("results-count").textContent = "数据加载失败：" + err.message;
});
