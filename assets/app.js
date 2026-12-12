const TIER_RANK = { "S": 5, "A+": 4, "A": 3, "B+": 2, "B": 1 };
const TIER_CLASS = { "S": "tier-S", "A+": "tier-Ap", "A": "tier-A", "B+": "tier-Bp", "B": "tier-B" };
const AI_RANK = { "AI 重点推荐": 4, "AI 常规推荐": 3, "AI 专项选报": 2, "AI 谨慎申报": 1, "已停办": 0 };
const AI_CLASS = {
  "AI 重点推荐": "ai-top",
  "AI 常规推荐": "ai-normal",
  "AI 专项选报": "ai-special",
  "AI 谨慎申报": "ai-caution",
  "已停办": "ai-inactive"
};
const MODE_META = {
  individual: {
    short: "个人赛",
    label: "个人赛（纯个人功底考核）",
    cls: "mode-individual",
    explain: "个人闭卷、机试或演讲独立计分，不适用团队折算公式；完全取决于个人单科功底，无法借助团队分工或项目成果整合弥补短板，不宜短期跨界突击。"
  },
  "team-project": {
    short: "团队项目",
    label: "团队项目赛（支持依托既有项目迭代）",
    cls: "mode-team-project",
    explain: "以软硬件原型、方案报告与答辩评审为核心，支持跨年级、跨专业协作分工；可依托既有大创、科研课题或高年级团队成熟项目持续迭代申报（须符合赛事原创性与完成时间规定）。"
  },
  "team-contest": {
    short: "团队竞技",
    label: "团队竞技赛（限时/现场实操对抗）",
    cls: "mode-team-contest",
    explain: "虽为多人组队参赛，但以限时解题、现场硬件调试或实时攻防对抗为核心，高度依赖队员现场实操能力互补，难以仅靠前期材料整合参赛。"
  },
  mixed: {
    short: "混合赛道",
    label: "混合多赛道（含个人/竞技与项目赛道）",
    cls: "mode-mixed",
    explain: "同一竞赛下并行设置多类赛道，既有侧重即时能力考核的个人或竞技赛项，也有支持依托既有项目协作迭代的作品赛项，申报时宜按自身优势选定对应赛道。"
  }
};

const AWARD_LABELS = { special: "特等", first: "一等", second: "二等", third: "三等", awarded: "获奖", selected: "入选", oPrize: "O奖" };
const STATUS_TEXT = { confirmed: "已公布日期", estimated: "按往届周期预估", "closed-season": "本季已截止", inactive: "近年无公开赛" };
const MS_STATUS_LABEL = { confirmed: "已公布", estimated: "预计", past: "已结束" };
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
  competeMode: "all",
  tier: "all",
  category: "all",
  status: "active",
  compareDiff: "all",
  search: "",
  sort: "deadline",
  view: "directory",
  selectedId: null,
  mobileDetailOpen: false,
  cameFromTimeline: false,
  lastRenderedList: [],
  favorites: new Set(JSON.parse(localStorage.getItem("bupt_comp_ddl_favs") || "[]"))
};

let toastTimer = null;

function esc(s) {
  return String(s ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

function richText(s) {
  let out = esc(s);
  out = out.replace(/(https?:\/\/[^\s)），。；、]+)/g, url =>
    `<a class="inline-link" href="${url}" target="_blank" rel="noopener">${url}</a>`
  );
  out = out.replace(/([a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,})/g, email =>
    `<button class="email-chip" data-copy-text="${email}" type="button" title="点击复制邮箱">${email}</button>`
  );
  return out;
}

function isMobileLayout() {
  return window.innerWidth < 1024;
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
  const mql = window.matchMedia("(prefers-color-scheme: dark)");
  document.documentElement.setAttribute("data-theme", saved || (mql.matches ? "dark" : "light"));
  mql.addEventListener("change", e => {
    if (!localStorage.getItem("bupt_comp_ddl_theme")) {
      document.documentElement.setAttribute("data-theme", e.matches ? "dark" : "light");
    }
  });
  document.getElementById("theme-toggle").addEventListener("click", () => {
    document.documentElement.classList.add("no-transition");
    const next = document.documentElement.getAttribute("data-theme") === "dark" ? "light" : "dark";
    document.documentElement.setAttribute("data-theme", next);
    localStorage.setItem("bupt_comp_ddl_theme", next);
    void document.documentElement.offsetHeight;
    requestAnimationFrame(() => document.documentElement.classList.remove("no-transition"));
  });
}

function syncUrl() {
  const params = new URLSearchParams();
  if (state.policyId !== "scs_2026") params.set("policy", state.policyId);
  if (state.teamSize !== 1) params.set("team", String(state.teamSize));
  if (state.view !== "directory") params.set("view", state.view);
  if (state.selectedId) params.set("comp", state.selectedId);
  const qs = params.toString();
  history.replaceState(null, "", qs ? `${location.pathname}?${qs}` : location.pathname);
}

function restoreFromUrl() {
  const params = new URLSearchParams(location.search);
  const pol = params.get("policy");
  if (pol && (pol === "compare" || state.policies[pol])) state.policyId = pol;
  const team = Number(params.get("team"));
  if (team >= 1 && team <= 6) state.teamSize = team;
  const view = params.get("view");
  if (view === "timeline" || view === "directory") state.view = view;
  const comp = params.get("comp");
  if (comp && state.competitions.some(c => c.id === comp)) {
    state.selectedId = comp;
    if (isMobileLayout()) state.mobileDetailOpen = true;
  }
  syncHeaderTabs();
  syncToolbarTeamButtons();
}

function syncHeaderTabs() {
  document.querySelectorAll("#policy-switcher .tab-btn").forEach(b => {
    const on = b.dataset.policy === state.policyId;
    b.classList.toggle("active", on);
    b.setAttribute("aria-selected", String(on));
  });
  document.querySelectorAll("#view-switcher .mode-btn").forEach(b => {
    b.classList.toggle("active", b.dataset.view === state.view);
  });
}

function syncToolbarTeamButtons() {
  document.querySelectorAll("#toolbar-team-group .tp-btn").forEach(b => {
    b.classList.toggle("active", Number(b.dataset.size) === state.teamSize);
  });
}

function getEffectiveDeadlineInfo(comp) {
  const override = comp.deadlinesByPolicy?.[state.policyId];
  if (override) {
    return {
      nextDeadline: override.nextDeadline,
      nextDeadlineLabel: override.nextDeadlineLabel
    };
  }
  return {
    nextDeadline: comp.nextDeadline,
    nextDeadlineLabel: comp.nextDeadlineLabel
  };
}

function getEffectiveTeamSizeForComp(comp, desiredSize) {
  const maxAllowed = comp.maxTeamSize || (comp.competeMode === "individual" ? 1 : 6);
  return Math.min(Math.max(desiredSize, 1), maxAllowed);
}

function calcTeamPerPerson(soloScore, teamSize, comp, tierObj) {
  if (comp.competeMode === "individual" || comp.teamType === "individual" || tierObj.noTeamFormula) return soloScore;
  const eff = getEffectiveTeamSizeForComp(comp, teamSize);
  if (eff <= 1) return soloScore;
  return Math.round(((soloScore * (1 + (eff - 1) * 0.6)) / eff) * 100) / 100;
}

function fmtNum(v) {
  return Number.isInteger(v) ? String(v) : v.toFixed(2).replace(/0$/, "");
}

function formatCompactScore(tierObj, comp, teamSize) {
  if (tierObj.noTeamFormula && tierObj.maxSolo) return "4/3/2.5/2 分";
  if (!tierObj.awards) return "视当年奖项";
  const eff = getEffectiveTeamSizeForComp(comp, teamSize);
  const vals = [];
  for (const k of ["special", "first", "second", "third", "awarded", "selected", "oPrize"]) {
    if (tierObj.awards[k] != null) {
      const s = calcTeamPerPerson(tierObj.awards[k], eff, comp, tierObj);
      if (k === "oPrize" || k === "awarded" || k === "selected" || k === "special") {
        vals.push(`${AWARD_LABELS[k]}${fmtNum(s)}`);
      } else {
        vals.push(fmtNum(s));
      }
    }
  }
  const isSplit = eff > 1 && comp.competeMode !== "individual" && !tierObj.noTeamFormula;
  const unit = isSplit ? "分/人" : "分";
  return `${vals.join("/")} ${unit}`;
}

function getShortEventLabel(comp) {
  if (comp.dateStatus === "inactive") return "已停办";
  const { nextDeadline, nextDeadlineLabel } = getEffectiveDeadlineInfo(comp);
  if (comp.dateStatus === "confirmed") {
    const md = nextDeadline.slice(5, 10);
    const shortLbl = nextDeadlineLabel
      .replace(/^第[一二三四五六七八九十百0-9]+届/, "")
      .replace(/（.*?）/g, "")
      .replace(/报名截止|截止报名|截止/g, "")
      .trim()
      .slice(0, 8);
    return shortLbl ? `${shortLbl} ${md}` : `${md} 截`;
  }
  if (comp.dateStatus === "closed-season") return `下季约 ${nextDeadline.slice(0, 7)}`;
  return `预计 ${nextDeadline.slice(0, 7)}`;
}

function getCountdown(comp, nowMs) {
  const { nextDeadline } = getEffectiveDeadlineInfo(comp);
  const targetMs = new Date(nextDeadline).getTime();
  const diff = targetMs - nowMs;
  const days = Math.floor(diff / 86400000);
  const hours = Math.floor((diff % 86400000) / 3600000);
  const mins = Math.floor((diff % 3600000) / 60000);
  const secs = Math.floor((diff % 60000) / 1000);

  if (comp.dateStatus === "inactive") return { cls: "inactive", main: "已停办", isUrgent: false };
  if (comp.dateStatus === "confirmed") {
    if (diff <= 0) return { cls: "closed-season", main: "本轮已截", isUrgent: false };
    const pad = n => String(n).padStart(2, "0");
    const isUrgent = days <= 10;
    const main = days >= 15 ? `${days}天 ${pad(hours)}h` : `${days}天 ${pad(hours)}:${pad(mins)}:${pad(secs)}`;
    return { cls: isUrgent ? "urgent" : "confirmed", main, isUrgent };
  }
  if (comp.dateStatus === "closed-season") {
    return { cls: "closed-season", main: diff > 0 ? `下季约${days}天` : "本季已截", isUrgent: false };
  }
  return { cls: "estimated", main: diff > 0 ? `约 ${days} 天` : "近期留意", isUrgent: false };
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

function getSearchHitSnippet(comp, q) {
  if (!q) return null;
  if (comp.name.toLowerCase().includes(q) || comp.shortName.toLowerCase().includes(q)) return null;
  const fields = [
    ["别名", (comp.aliases || []).join("、")],
    ["定位", comp.oneLiner],
    ["AI理由", comp.aiReason],
    ["建议", comp.mentorAdvice],
    ["通道", comp.buptChannel],
    ["注意", (comp.pitfalls || []).join(" ")]
  ];
  for (const [lbl, text] of fields) {
    const idx = String(text || "").toLowerCase().indexOf(q);
    if (idx >= 0) {
      const start = Math.max(0, idx - 8);
      const end = Math.min(text.length, idx + q.length + 16);
      const prefix = start > 0 ? "…" : "";
      const suffix = end < text.length ? "…" : "";
      return `命中${lbl}：${prefix}${text.slice(start, end)}${suffix}`;
    }
  }
  return null;
}

function getFilteredList() {
  const nowMs = Date.now();
  const q = state.search.trim().toLowerCase();

  const list = state.competitions
    .map(comp => ({ comp, entry: getEffectiveEntry(comp) }))
    .filter(({ comp, entry }) => {
      if (!entry) return false;
      if (state.status !== "all-with-inactive" && state.status !== "fav" && comp.dateStatus === "inactive") {
        return false;
      }
      if (state.competeMode !== "all" && comp.competeMode !== state.competeMode) return false;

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

      const { nextDeadline } = getEffectiveDeadlineInfo(comp);
      const diff = new Date(nextDeadline).getTime() - nowMs;
      if (state.status === "confirmed" && comp.dateStatus !== "confirmed") return false;
      if (state.status === "soon90" && !(diff > 0 && diff <= 90 * 86400000)) return false;
      if (state.status === "ai-top" && comp.aiRecommend !== "AI 重点推荐") return false;
      if (state.status === "ai-good" && !(comp.aiRecommend === "AI 重点推荐" || comp.aiRecommend === "AI 常规推荐")) return false;
      if (state.status === "fav" && !state.favorites.has(comp.id)) return false;

      if (q) {
        const hay = [
          comp.name, comp.shortName, ...(comp.aliases || []),
          comp.oneLiner, comp.aiRecommend, comp.aiReason, comp.recommendedGrades,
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
    if (state.sort === "ai") {
      const ar = (AI_RANK[b.comp.aiRecommend] ?? 0) - (AI_RANK[a.comp.aiRecommend] ?? 0);
      if (ar !== 0) return ar;
      const tr = (TIER_RANK[b.entry.highestTier] || 0) - (TIER_RANK[a.entry.highestTier] || 0);
      if (tr !== 0) return tr;
    }
    if (state.sort === "name") return a.comp.name.localeCompare(b.comp.name, "zh-CN");

    const da = new Date(getEffectiveDeadlineInfo(a.comp).nextDeadline).getTime() - nowMs;
    const db = new Date(getEffectiveDeadlineInfo(b.comp).nextDeadline).getTime() - nowMs;
    if ((da <= 0) !== (db <= 0)) return da <= 0 ? 1 : -1;
    return da - db;
  });

  return list;
}

function renderListBadge(entry) {
  if (state.policyId === "compare") {
    if (entry.scs && entry.scss) return `<span class="tier-badge tier-Bp">共有</span>`;
    if (entry.scs) return `<span class="tier-badge tier-A">计院</span>`;
    return `<span class="tier-badge tier-Ap">网安</span>`;
  }
  return `<span class="tier-badge ${TIER_CLASS[entry.highestTier]}">${entry.highestTier}</span>`;
}

function renderListScore(comp, entry) {
  if (state.policyId === "compare") {
    const s1 = entry.scs ? `计${entry.scs.highestTier}` : "计无";
    const s2 = entry.scss ? `网${entry.scss.highestTier}` : "网无";
    const ref = (entry.scs || entry.scss).tiers[0];
    return `${s1}/${s2} · ${formatCompactScore(ref, comp, state.teamSize)}`;
  }
  const top = entry.tiers[0];
  let scope = top.scope.replace(/（各院遴选适用）/g, "").replace(/北京市赛\/北京赛区/g, "北京市赛");
  let scoreStr = formatCompactScore(top, comp, state.teamSize);
  if (scope.includes("O奖")) scoreStr = scoreStr.replace(/^O奖/, "");
  if (scope.includes("特等")) scoreStr = scoreStr.replace(/^特等/, "");
  const capHint = state.teamSize > comp.maxTeamSize
    ? (comp.maxTeamSize === 1 ? " (个人固定)" : ` (限${comp.maxTeamSize}人)`)
    : "";
  return `${scope} ${scoreStr}${capHint}`;
}

function hasActiveFilters() {
  const isCompare = state.policyId === "compare";
  return state.competeMode !== "all" || state.tier !== "all" || state.category !== "all" ||
    state.status !== "active" || (isCompare && state.compareDiff !== "all") ||
    state.search.trim() !== "" || state.teamSize !== 1;
}

function updateFilterUI() {
  const isCompare = state.policyId === "compare";
  const isTimeline = state.view === "timeline";

  document.getElementById("diff-select").classList.toggle("hidden", !isCompare);
  document.querySelectorAll(".dir-only").forEach(el => el.classList.toggle("hidden", isTimeline));

  const inScope = state.competitions.filter(c => getEffectiveEntry(c) !== null && (state.status === "all-with-inactive" || c.dateStatus !== "inactive"));
  const catCounts = {};
  for (const c of inScope) catCounts[c.category] = (catCounts[c.category] || 0) + 1;
  const catSel = document.getElementById("cat-select");
  catSel.innerHTML = [
    `<option value="all">全部方向 (${inScope.length})</option>`,
    ...state.categories.map(c => `<option value="${c.id}">${esc(c.label)} (${catCounts[c.id] || 0})</option>`)
  ].join("");
  catSel.value = state.category;

  document.getElementById("mode-select").value = state.competeMode;
  document.getElementById("tier-select").value = state.tier;
  document.getElementById("status-select").value = state.status;
  document.getElementById("diff-select").value = state.compareDiff;
  document.getElementById("sort-select").value = state.sort;

  document.getElementById("mode-select").classList.toggle("is-filtered", state.competeMode !== "all");
  document.getElementById("tier-select").classList.toggle("is-filtered", state.tier !== "all");
  catSel.classList.toggle("is-filtered", state.category !== "all");
  document.getElementById("status-select").classList.toggle("is-filtered", state.status !== "active");
  document.getElementById("diff-select").classList.toggle("is-filtered", isCompare && state.compareDiff !== "all");

  // Mobile quick chips active state
  document.querySelectorAll("#mobile-quick-chips .q-chip").forEach(btn => {
    const m = btn.dataset.qmode;
    const s = btn.dataset.qstatus;
    const active = (m && state.competeMode === m) || (s && state.status === s);
    btn.classList.toggle("active", Boolean(active));
  });

  const hasSearch = state.search.length > 0;
  document.getElementById("search-clear").classList.toggle("hidden", !hasSearch);
  document.getElementById("search-kbd").classList.toggle("hidden", hasSearch);

  const activeAny = hasActiveFilters();
  document.getElementById("reset-filters-inline").classList.toggle("hidden", !activeAny);
  document.getElementById("mobile-filter-dot").classList.toggle("hidden", !activeAny);

  syncToolbarTeamButtons();

  const formulaEl = document.getElementById("team-formula-note");
  if (state.teamSize > 1) {
    formulaEl.textContent = `${state.teamSize}人主力均分 (×${fmtNum(1 + (state.teamSize - 1) * 0.6)}÷${state.teamSize})`;
    formulaEl.classList.add("is-active");
  } else {
    formulaEl.textContent = "";
    formulaEl.classList.remove("is-active");
  }
}

function renderDirectoryList(list) {
  const nowMs = Date.now();
  const q = state.search.trim().toLowerCase();
  const listEl = document.getElementById("dir-list");
  const emptyEl = document.getElementById("empty-state");

  document.getElementById("results-count").textContent = `共 ${list.length} 项竞赛`;

  if (!list.length) {
    listEl.innerHTML = "";
    listEl.classList.add("hidden");
    emptyEl.classList.remove("hidden");
    state.selectedId = null;
    document.getElementById("detail-content").innerHTML = `
      <div class="doc-card" style="text-align:center;padding:56px 24px;">
        <p class="empty-title">当前筛选条件下无匹配竞赛</p>
        <p class="empty-sub">请调整上方或左侧筛选条件，或重置筛选查看完整目录。</p>
        <button class="btn-outline" id="detail-empty-reset" type="button">重置全部筛选</button>
      </div>
    `;
    document.getElementById("detail-empty-reset").addEventListener("click", resetFilters);
    return;
  }

  listEl.classList.remove("hidden");
  emptyEl.classList.add("hidden");

  if (!state.selectedId || !list.some(x => x.comp.id === state.selectedId)) {
    state.selectedId = list[0].comp.id;
  }

  listEl.innerHTML = list.map(({ comp, entry }) => {
    const cd = getCountdown(comp, nowMs);
    const selected = comp.id === state.selectedId;
    const fav = state.favorites.has(comp.id);
    const modeInfo = MODE_META[comp.competeMode] || MODE_META["team-project"];
    const hitSnippet = getSearchHitSnippet(comp, q);
    return `
      <div class="dir-item ${selected ? "is-selected" : ""} ${comp.dateStatus === "inactive" ? "is-inactive" : ""}"
           data-select="${comp.id}" role="option" aria-selected="${selected}" tabindex="0">
        <div class="dir-top">
          <div class="dir-title-wrap">
            ${renderListBadge(entry)}<span class="dir-title">${esc(comp.name)}</span>${fav ? '<span class="dir-fav-mark" title="已收藏">★</span>' : ""}
          </div>
          <div class="dir-ddl ${cd.cls}" data-cd-id="${comp.id}">${cd.isUrgent ? '<span class="pulse-dot"></span>' : ""}${cd.main}</div>
        </div>
        <div class="dir-sub">
          <div class="dir-sub-left">
            <span class="mode-micro ${modeInfo.cls}">${modeInfo.short}</span>
            <span class="dir-score">${esc(renderListScore(comp, entry))}</span>
          </div>
          <span class="dir-event">${esc(getShortEventLabel(comp))}</span>
        </div>
        ${hitSnippet ? `<div class="dir-hit-note">${esc(hitSnippet)}</div>` : ""}
      </div>
    `;
  }).join("");
}

function renderAwardChips(tierObj, comp, effSize) {
  if (tierObj.noTeamFormula && tierObj.maxSolo) {
    return `
      <span class="award-chip">第1名 <b>4</b>分</span>
      <span class="award-chip">第2名 <b>3</b>分</span>
      <span class="award-chip">第3名 <b>2.5</b>分</span>
      <span class="award-chip">第4至6名 <b>2</b>分</span>
    `;
  }
  if (!tierObj.awards) {
    return `<span class="award-chip">${esc(tierObj.customRule || "视当年奖项设置")}</span>`;
  }
  const isSplit = effSize > 1 && comp.competeMode !== "individual" && !tierObj.noTeamFormula;
  const unit = isSplit ? "分/人" : "分";
  const chips = [];
  for (const k of ["special", "first", "second", "third", "awarded", "selected", "oPrize"]) {
    if (tierObj.awards[k] != null) {
      const s = calcTeamPerPerson(tierObj.awards[k], effSize, comp, tierObj);
      chips.push(`<span class="award-chip">${AWARD_LABELS[k]} <b>${fmtNum(s)}</b>${unit}</span>`);
    }
  }
  return chips.join("");
}

function renderScoreSection(comp) {
  const scs = state.policies.scs_2026?.entries[comp.id] || null;
  const scss = state.policies.scss_2023?.entries[comp.id] || null;
  const school = state.policies.bupt_school_2021?.entries[comp.id] || null;

  const maxAllowed = comp.maxTeamSize || 6;
  const effSize = getEffectiveTeamSizeForComp(comp, state.teamSize);

  const samePolicy = scs && scss && JSON.stringify(scs.tiers) === JSON.stringify(scss.tiers);

  const renderBlock = (title, pol, badgeText = "") => {
    if (!pol) {
      return `
        <div class="score-block">
          <div class="score-block-head">
            <span class="score-college-name">${esc(title)}</span>
            <span class="score-none-text">未列入本院推免加分目录</span>
          </div>
        </div>
      `;
    }
    return `
      <div class="score-block">
        <div class="score-block-head">
          <span class="score-college-name">${esc(title)}</span>
          ${badgeText ? `<span class="score-same-pill">${esc(badgeText)}</span>` : ""}
        </div>
        ${pol.tiers.map(t => `
          <div class="score-tier-row">
            <div class="score-tier-scope">
              <span class="tier-badge ${TIER_CLASS[t.tier]}" style="margin-right:0;">${t.tier}</span>
              <span>${esc(t.scope)}</span>
            </div>
            <div class="score-chips">${renderAwardChips(t, comp, effSize)}</div>
          </div>
        `).join("")}
      </div>
    `;
  };

  let blocksHtml = "";
  if (state.policyId === "bupt_school_2021" && school) {
    const colStatus = scs && scss ? "计院、网安两院均已纳入"
      : scs ? "计算机学院已纳入，网安学院未纳入"
      : scss ? "网安学院已纳入，计算机学院未纳入" : "校级目录";
    blocksHtml = renderBlock("校级认定框架（校发〔2021〕51号）", school, colStatus);
    if (!samePolicy) {
      blocksHtml += renderBlock("计算机学院（2026 推免）", scs);
      blocksHtml += renderBlock("网络空间安全学院（现行）", scss);
    }
  } else if (samePolicy) {
    blocksHtml = renderBlock("计算机学院 / 网络空间安全学院", scs, "两院同标准");
  } else {
    blocksHtml = renderBlock("计算机学院（2026 推免）", scs) + renderBlock("网络空间安全学院（现行）", scss);
  }

  let capNote = "";
  if (comp.competeMode === "individual") {
    capNote = "该赛事为个人赛，获奖分值由本人独享，不适用团队主力折算公式。";
  } else if (state.teamSize > maxAllowed) {
    capNote = `当前全局测算为 ${state.teamSize} 人，但该赛制单队上限为 ${maxAllowed} 人，已自动按上限 ${maxAllowed} 人折算。`;
  } else if (comp.id === "ciiic") {
    capNote = "国创赛全国金奖按团队排位直认（第1至6名分别为 4 / 3 / 2.5 / 2 分），不适用常规系数；银奖、铜奖及市赛按主力人数折算。";
  }

  const sectionHeading = state.policyId === "bupt_school_2021"
    ? "校级认定框架与两院对照"
    : "两院推免认定分值";

  const teamBtns = [1, 2, 3, 4, 5, 6].map(n => {
    const disabled = n > maxAllowed;
    const active = effSize === n;
    const tip = disabled ? `该赛事单队上限为 ${maxAllowed} 人` : `按 ${n} 人主力测算`;
    return `<button class="inline-team-btn ${active ? "active" : ""}" data-size="${n}" type="button" ${disabled ? "disabled" : ""} title="${tip}">${n}人</button>`;
  }).join("");

  return `
    <section class="doc-card">
      <div class="sec-head">
        <h3 class="sec-title">${sectionHeading}（${effSize === 1 ? "个人基础分" : effSize + "人主力均分"}）</h3>
        <div class="inline-team-switch" id="detail-team-switch" role="group" aria-label="按主力人数测算">${teamBtns}</div>
      </div>
      ${capNote ? `<div class="team-cap-note">${esc(capNote)}</div>` : ""}
      <div class="score-blocks">${blocksHtml}</div>
    </section>
  `;
}

function renderDetailPane() {
  const comp = state.competitions.find(c => c.id === state.selectedId);
  const pane = document.getElementById("detail-pane");
  pane.classList.toggle("is-mobile-open", state.mobileDetailOpen && isMobileLayout());
  if (!comp) return;

  const entry = getEffectiveEntry(comp);
  const cd = getCountdown(comp, Date.now());
  const { nextDeadline, nextDeadlineLabel } = getEffectiveDeadlineInfo(comp);
  const fav = state.favorites.has(comp.id);
  const modeInfo = MODE_META[comp.competeMode] || MODE_META["team-project"];
  const aiCls = AI_CLASS[comp.aiRecommend] || "ai-special";

  // Update mobile thumb bar
  const mFav = document.getElementById("mobile-fav-btn");
  mFav.textContent = fav ? "★ 已收藏" : "☆ 收藏";
  mFav.classList.toggle("faved", fav);
  document.getElementById("mobile-website-btn").href = comp.website;

  const milestonesHtml = (comp.milestones || []).map(m => `
    <tr>
      <td class="ms-stage">${esc(m.stage)}</td>
      <td class="ms-time">${esc(m.time)}</td>
      <td class="ms-status"><span class="ms-badge ${esc(m.status || "estimated")}">${MS_STATUS_LABEL[m.status] || "预计"}</span></td>
    </tr>
  `).join("");

  const rightBannerAction = comp.dateStatus === "confirmed"
    ? `<button class="btn-outline" id="detail-ics-btn" type="button" style="height:32px;font-size:13px;">导出日历 (.ics)</button>`
    : `<button class="btn-outline" id="detail-jump-prev" type="button" style="height:32px;font-size:13px;">查看往届日程 ↓</button>`;

  const container = document.getElementById("detail-content");
  container.innerHTML = `
    ${state.cameFromTimeline ? `
      <div class="return-timeline-bar">
        <button class="btn-outline" id="back-to-timeline-btn" type="button">← 返回月历排期</button>
      </div>
    ` : ""}

    <article class="doc-card">
      <div class="doc-header-row">
        <div class="doc-title-block">
          <h2 class="doc-title">
            ${entry ? `<span class="tier-badge ${TIER_CLASS[entry.highestTier]}" style="font-size:13px;padding:4px 8px;vertical-align:3px;">${entry.highestTier}</span>` : ""}
            ${esc(comp.name)}
          </h2>
          <p class="doc-oneliner">${esc(comp.oneLiner)}</p>
          <div class="doc-meta-line">
            <span class="mode-micro ${modeInfo.cls}">${modeInfo.short}</span>
            <span class="doc-meta-sep">·</span>
            <span>${esc(catLabel(comp.category))}</span>
            <span class="doc-meta-sep">·</span>
            <span>难度 ${esc(comp.difficulty)}</span>
            <span class="doc-meta-sep">·</span>
            <span>适用 ${esc(comp.recommendedGrades)}</span>
            <span class="doc-meta-sep">·</span>
            <span>${esc(comp.teamSize)}</span>
          </div>
        </div>
        <div class="doc-actions">
          <button class="btn-outline ${fav ? "faved" : ""}" id="detail-fav-btn" type="button">${fav ? "★ 已收藏" : "☆ 收藏"}</button>
          <button class="btn-outline" id="detail-share-btn" type="button">复制链接</button>
          <a class="btn-primary" href="${esc(comp.website)}" target="_blank" rel="noopener">竞赛官网 ↗</a>
        </div>
      </div>

      <div class="ddl-banner ${cd.cls}">
        <div>
          <div class="ddl-kicker">${STATUS_TEXT[comp.dateStatus] || "当前节点"}</div>
          <div class="ddl-label">${esc(nextDeadlineLabel)}</div>
          <div class="ddl-date">${comp.dateStatus === "confirmed" ? nextDeadline.slice(0, 16).replace("T", " ") + "（北京时间）" : esc(comp.prevSchedule)}</div>
        </div>
        <div class="ddl-right">
          <div class="ddl-timer ${cd.cls}" data-cd-detail="${comp.id}">${cd.main}</div>
          ${rightBannerAction}
        </div>
      </div>
    </article>

    <section class="doc-card ai-card">
      <div class="ai-card-head">
        <div class="ai-badge-group">
          <span class="ai-badge ${aiCls}">${esc(comp.aiRecommend)}</span>
          <span class="mode-micro ${modeInfo.cls}" style="font-size:12.5px;padding:3px 8px;">${modeInfo.label}</span>
        </div>
        <span class="ai-disclaimer">由 AI 综合评定，仅供参考</span>
      </div>
      <p class="ai-reason">${esc(comp.aiReason)}</p>
      <div class="mode-explain"><strong>赛制特点：</strong>${esc(modeInfo.explain)}</div>
    </section>

    ${renderScoreSection(comp)}

    <section class="doc-card" id="detail-schedule-card">
      <div class="sec-head">
        <h3 class="sec-title">2027 赛季日程安排</h3>
      </div>
      <table class="milestone-table">
        <tbody>${milestonesHtml}</tbody>
      </table>
    </section>

    <section class="doc-card" id="detail-spec-card">
      <div class="sec-head">
        <h3 class="sec-title">校内通道与考核规格</h3>
        <button class="btn-outline" id="detail-copy-channel" type="button" style="height:30px;font-size:13px;padding:0 10px;">复制通道信息</button>
      </div>
      <div class="spec-grid">
        <div class="spec-label">组队规模</div>
        <div class="spec-val">${esc(comp.teamSize)}</div>
        <div class="spec-label">校内报名与选拔</div>
        <div class="spec-val">${richText(comp.buptChannel)}</div>
        <div class="spec-label">提交与考核形式</div>
        <div class="spec-val">${richText(comp.deliverable)}</div>
        <div class="spec-label">往届赛程参考</div>
        <div class="spec-val">${esc(comp.prevSchedule)}</div>
        ${comp.notes ? `<div class="spec-label">政策补充说明</div><div class="spec-val">${richText(comp.notes)}</div>` : ""}
      </div>
    </section>

    <section class="doc-card">
      <div class="sec-head"><h3 class="sec-title">参赛建议</h3></div>
      <div class="advice-block">${esc(comp.mentorAdvice)}</div>
      <div class="sec-head" style="margin-top:20px;"><h3 class="sec-title">注意事项</h3></div>
      <ol class="notice-list">
        ${(comp.pitfalls || []).map(p => `<li>${esc(p)}</li>`).join("")}
      </ol>
    </section>

    <footer class="doc-footer">
      <span>核验日期：${esc(comp.lastVerified)}${comp.verificationNote ? " · " + esc(comp.verificationNote) : ""}</span>
      <span>最终认定以学院当年正式通知为准</span>
    </footer>
  `;

  document.getElementById("detail-scroll").scrollTop = 0;

  const backTlBtn = document.getElementById("back-to-timeline-btn");
  if (backTlBtn) {
    backTlBtn.addEventListener("click", () => {
      state.cameFromTimeline = false;
      state.view = "timeline";
      state.mobileDetailOpen = false;
      syncHeaderTabs();
      syncUrl();
      render();
    });
  }

  document.getElementById("detail-fav-btn").addEventListener("click", () => toggleFav(comp.id));
  document.getElementById("detail-share-btn").addEventListener("click", async () => {
    try {
      await navigator.clipboard.writeText(location.href);
      showToast("已复制当前赛事直达链接");
    } catch {
      showToast("复制失败，请从地址栏复制");
    }
  });
  document.getElementById("detail-copy-channel").addEventListener("click", async () => {
    const text = `${comp.name}\n官网：${comp.website}\n校内报名通道：${comp.buptChannel}`;
    try {
      await navigator.clipboard.writeText(text);
      showToast("已复制官网与校内报名通道");
    } catch {
      showToast("复制失败，请手动选中复制");
    }
  });
  const icsBtn = document.getElementById("detail-ics-btn");
  if (icsBtn) icsBtn.addEventListener("click", () => downloadICS(comp));
  const jumpPrevBtn = document.getElementById("detail-jump-prev");
  if (jumpPrevBtn) {
    jumpPrevBtn.addEventListener("click", () => {
      document.getElementById("detail-spec-card")?.scrollIntoView({ behavior: "smooth", block: "start" });
    });
  }

  document.getElementById("detail-team-switch").addEventListener("click", e => {
    const btn = e.target.closest("[data-size]:not(:disabled)");
    if (!btn) return;
    state.teamSize = Number(btn.dataset.size);
    syncUrl();
    render();
  });

  container.querySelectorAll("[data-copy-text]").forEach(btn => {
    btn.addEventListener("click", async () => {
      try {
        await navigator.clipboard.writeText(btn.dataset.copyText);
        showToast(`已复制 ${btn.dataset.copyText}`);
      } catch {
        showToast("复制失败");
      }
    });
  });
}

function extractMilestoneMonths(m) {
  const txt = m.time || "";
  const results = [];
  // Match explicit YYYY-MM-DD or YYYY年M月D日
  const isoMatch = txt.match(/(202[67])-(\d{2})(?:-(\d{2}))?/);
  if (isoMatch) {
    const ym = `${isoMatch[1]}-${isoMatch[2]}`;
    const day = isoMatch[3] ? `${isoMatch[2]}-${isoMatch[3]}` : `${Number(isoMatch[2])}月`;
    if (TIMELINE_MONTHS.includes(ym)) return [{ ym, dayLabel: day, sortDay: Number(isoMatch[3] || 32) }];
  }
  const zhDate = txt.match(/(202[67])年(\d{1,2})月(?:(\d{1,2})日)?/);
  if (zhDate) {
    const mm = String(zhDate[2]).padStart(2, "0");
    const ym = `${zhDate[1]}-${mm}`;
    const day = zhDate[3] ? `${mm}-${String(zhDate[3]).padStart(2, "0")}` : `${zhDate[2]}月`;
    if (TIMELINE_MONTHS.includes(ym)) return [{ ym, dayLabel: day, sortDay: Number(zhDate[3] || 32) }];
  }
  // Match month ranges without explicit year (assume 2027 unless 12月)
  const monOnly = txt.match(/(\d{1,2})月(?:(\d{1,2})日)?/);
  if (monOnly) {
    const mNum = Number(monOnly[1]);
    const y = txt.includes("2026") ? "2026" : "2027";
    const mm = String(mNum).padStart(2, "0");
    const ym = `${y}-${mm}`;
    const day = monOnly[2] ? `${mm}-${String(monOnly[2]).padStart(2, "0")}` : `${mNum}月`;
    if (TIMELINE_MONTHS.includes(ym)) return [{ ym, dayLabel: day, sortDay: Number(monOnly[2] || 32) }];
  }
  return results;
}

function renderTimeline(list) {
  const el = document.getElementById("timeline-list");
  const sub = document.getElementById("timeline-sub");

  const monthBuckets = {};
  for (const ym of TIMELINE_MONTHS) monthBuckets[ym] = [];

  for (const { comp, entry } of list) {
    if (comp.dateStatus === "inactive") continue;
    let placedAny = false;
    for (const m of (comp.milestones || [])) {
      const hits = extractMilestoneMonths(m);
      for (const h of hits) {
        monthBuckets[h.ym].push({
          comp, entry,
          stage: m.stage,
          dayLabel: h.dayLabel,
          sortDay: h.sortDay,
          status: m.status === "confirmed" ? "confirmed" : "estimated",
          fullTime: m.time
        });
        placedAny = true;
      }
    }
    if (!placedAny) {
      const ym = getEffectiveDeadlineInfo(comp).nextDeadline.slice(0, 7);
      if (monthBuckets[ym]) {
        monthBuckets[ym].push({
          comp, entry,
          stage: getShortEventLabel(comp),
          dayLabel: `${Number(ym.slice(5))}月`,
          sortDay: 32,
          status: comp.dateStatus === "confirmed" ? "confirmed" : "estimated",
          fullTime: comp.timeline2027
        });
      }
    }
  }

  const totalEvents = Object.values(monthBuckets).reduce((acc, arr) => acc + arr.length, 0);
  sub.textContent = `当前筛选共 ${list.length} 项竞赛、${totalEvents} 个阶段节点。点击任意节点可直接定位至目录详情。`;

  el.innerHTML = TIMELINE_MONTHS.map(ym => {
    const events = monthBuckets[ym].sort((a, b) => {
      if ((a.status === "confirmed") !== (b.status === "confirmed")) return a.status === "confirmed" ? -1 : 1;
      return a.sortDay - b.sortDay;
    });
    const [y, m] = ym.split("-");
    const isNow = ym === "2026-12";
    const itemsHtml = events.length
      ? events.map(ev => `
          <button class="t-event ${ev.status}" data-jump="${ev.comp.id}" type="button"
                  title="${esc(ev.comp.name)} · ${esc(ev.stage)} (${esc(ev.fullTime)})">
            <span class="t-dot ${ev.status}"></span>
            <span class="t-date">${esc(ev.dayLabel)}</span>
            <span class="tier-badge ${TIER_CLASS[ev.entry.highestTier]}" style="margin-right:0;">${ev.entry.highestTier}</span>
            <span>${esc(ev.comp.shortName)}</span>
            <span class="t-stage">${esc(ev.stage)}</span>
          </button>
        `).join("")
      : `<span class="month-empty">本月无主要公开阶段节点</span>`;
    return `
      <div class="month-row ${isNow ? "is-current-month" : ""}">
        <div class="month-label">
          ${y}.${m}${isNow ? '<span class="month-now">本月</span>' : ""}
          <span class="month-count">${events.length} 个节点</span>
        </div>
        <div class="month-items">${itemsHtml}</div>
      </div>
    `;
  }).join("");
}

function render() {
  updateFilterUI();
  const list = getFilteredList();
  state.lastRenderedList = list;

  const isDir = state.view === "directory";
  document.getElementById("directory-view").classList.toggle("hidden", !isDir);
  document.getElementById("timeline-view").classList.toggle("hidden", isDir);

  if (isDir) {
    renderDirectoryList(list);
    renderDetailPane();
  } else {
    renderTimeline(list);
  }
}

function selectCompetition(compId, openOnMobile = false) {
  state.selectedId = compId;
  state.cameFromTimeline = false;
  if (openOnMobile && isMobileLayout()) state.mobileDetailOpen = true;
  syncUrl();
  document.querySelectorAll(".dir-item").forEach(el => {
    const on = el.dataset.select === compId;
    el.classList.toggle("is-selected", on);
    el.setAttribute("aria-selected", String(on));
  });
  renderDetailPane();
}

function stepSelection(delta) {
  if (!state.lastRenderedList.length) return;
  const idx = state.lastRenderedList.findIndex(x => x.comp.id === state.selectedId);
  const nextIdx = idx < 0 ? 0 : (idx + delta + state.lastRenderedList.length) % state.lastRenderedList.length;
  const nextId = state.lastRenderedList[nextIdx].comp.id;
  selectCompetition(nextId, state.mobileDetailOpen);
  const rowEl = document.querySelector(`.dir-item[data-select="${nextId}"]`);
  if (rowEl) rowEl.scrollIntoView({ block: "nearest" });
}

function downloadICS(comp) {
  const { nextDeadline, nextDeadlineLabel } = getEffectiveDeadlineInfo(comp);
  const dt = new Date(nextDeadline);
  const pad = n => String(n).padStart(2, "0");
  const utc = d => `${d.getUTCFullYear()}${pad(d.getUTCMonth() + 1)}${pad(d.getUTCDate())}T${pad(d.getUTCHours())}${pad(d.getUTCMinutes())}00Z`;
  const start = new Date(dt.getTime() - 3600000);
  const ics = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//BUPT CompDDL//CN",
    "BEGIN:VEVENT",
    `UID:${comp.id}-${state.policyId}-2027@bupt-comp-ddl`,
    `DTSTAMP:${utc(new Date())}`,
    `DTSTART:${utc(start)}`,
    `DTEND:${utc(dt)}`,
    `SUMMARY:[截止] ${comp.name} - ${nextDeadlineLabel}`,
    `DESCRIPTION:官网：${comp.website}\\n校内通道：${comp.buptChannel}`,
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

function toggleFav(id) {
  const adding = !state.favorites.has(id);
  if (adding) state.favorites.add(id);
  else state.favorites.delete(id);
  localStorage.setItem("bupt_comp_ddl_favs", JSON.stringify([...state.favorites]));
  render();
  showToast(adding ? "已加入收藏" : "已取消收藏");
}

function resetFilters() {
  state.competeMode = "all";
  state.tier = "all";
  state.category = "all";
  state.status = "active";
  state.compareDiff = "all";
  state.search = "";
  state.teamSize = 1;
  document.getElementById("search-input").value = "";
  syncUrl();
  render();
}

function openMobileFilterSheet() {
  const body = document.getElementById("filter-sheet-body");
  const isCompare = state.policyId === "compare";
  const inScope = state.competitions.filter(c => getEffectiveEntry(c) !== null && (state.status === "all-with-inactive" || c.dateStatus !== "inactive"));
  const catCounts = {};
  for (const c of inScope) catCounts[c.category] = (catCounts[c.category] || 0) + 1;

  body.innerHTML = `
    <div class="sheet-field">
      <label for="m-mode">参赛形式（个人赛与团队赛区分）</label>
      <select id="m-mode" class="ctrl-select" style="max-width:none;height:40px;">
        <option value="all">全部赛制</option>
        <option value="individual">个人赛（单科功底）</option>
        <option value="team-project">团队项目赛（可依托项目）</option>
        <option value="team-contest">团队竞技赛（现场/限时）</option>
        <option value="mixed">混合多赛道</option>
      </select>
    </div>
    <div class="sheet-field">
      <label for="m-tier">认定等级</label>
      <select id="m-tier" class="ctrl-select" style="max-width:none;height:40px;">
        <option value="all">全部等级</option>
        <option value="S">S 级</option><option value="A+">A+ 级</option><option value="A">A 级</option>
        <option value="B+">B+ 级</option><option value="B">B 级</option>
      </select>
    </div>
    <div class="sheet-field">
      <label for="m-cat">学科方向</label>
      <select id="m-cat" class="ctrl-select" style="max-width:none;height:40px;">
        <option value="all">全部方向 (${inScope.length})</option>
        ${state.categories.map(c => `<option value="${c.id}">${esc(c.label)} (${catCounts[c.id] || 0})</option>`).join("")}
      </select>
    </div>
    <div class="sheet-field">
      <label for="m-status">状态与 AI 推荐</label>
      <select id="m-status" class="ctrl-select" style="max-width:none;height:40px;">
        <option value="active">在办赛事</option>
        <option value="ai-top">AI 重点推荐</option>
        <option value="ai-good">AI 重点及常规推荐</option>
        <option value="confirmed">已公布日期</option>
        <option value="soon90">90日内截止</option>
        <option value="fav">已收藏</option>
        <option value="all-with-inactive">全部（含已停办）</option>
      </select>
    </div>
    ${isCompare ? `
      <div class="sheet-field">
        <label for="m-diff">跨院归属</label>
        <select id="m-diff" class="ctrl-select" style="max-width:none;height:40px;">
          <option value="all">两院全量</option><option value="both">两院共有</option>
          <option value="scs-only">仅计算机院</option><option value="scss-only">仅网安院</option>
        </select>
      </div>
    ` : ""}
    <div class="sheet-field">
      <label for="m-sort">排序方式</label>
      <select id="m-sort" class="ctrl-select" style="max-width:none;height:40px;">
        <option value="deadline">按截止时间</option><option value="tier">按认定等级</option>
        <option value="ai">按AI推荐层级</option><option value="name">按名称排序</option>
      </select>
    </div>
    <div class="sheet-field">
      <label>主力成员人数测算（个人赛固定不折算）</label>
      <div class="inline-team-switch" id="m-team-switch" style="justify-content:space-between;padding:4px;">
        ${[1, 2, 3, 4, 5, 6].map(n => `<button class="inline-team-btn ${state.teamSize === n ? "active" : ""}" data-msize="${n}" type="button" style="flex:1;height:34px;">${n}人</button>`).join("")}
      </div>
    </div>
  `;

  document.getElementById("m-mode").value = state.competeMode;
  document.getElementById("m-tier").value = state.tier;
  document.getElementById("m-cat").value = state.category;
  document.getElementById("m-status").value = state.status;
  if (isCompare) document.getElementById("m-diff").value = state.compareDiff;
  document.getElementById("m-sort").value = state.sort;

  document.getElementById("m-mode").addEventListener("change", e => { state.competeMode = e.target.value; render(); });
  document.getElementById("m-tier").addEventListener("change", e => { state.tier = e.target.value; render(); });
  document.getElementById("m-cat").addEventListener("change", e => { state.category = e.target.value; render(); });
  document.getElementById("m-status").addEventListener("change", e => { state.status = e.target.value; render(); });
  if (isCompare) document.getElementById("m-diff").addEventListener("change", e => { state.compareDiff = e.target.value; render(); });
  document.getElementById("m-sort").addEventListener("change", e => { state.sort = e.target.value; render(); });
  document.getElementById("m-team-switch").addEventListener("click", e => {
    const btn = e.target.closest("[data-msize]");
    if (!btn) return;
    state.teamSize = Number(btn.dataset.msize);
    document.querySelectorAll("#m-team-switch button").forEach(b => b.classList.toggle("active", b === btn));
    syncUrl();
    render();
  });

  document.getElementById("filter-sheet-backdrop").classList.remove("hidden");
}

function closeMobileFilterSheet() {
  document.getElementById("filter-sheet-backdrop").classList.add("hidden");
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

function tickCountdowns() {
  if (state.view !== "directory") return;
  const nowMs = Date.now();
  for (const comp of state.competitions) {
    if (comp.dateStatus !== "confirmed") continue;
    const cd = getCountdown(comp, nowMs);
    const listNode = document.querySelector(`[data-cd-id="${comp.id}"]`);
    if (listNode) listNode.innerHTML = `${cd.isUrgent ? '<span class="pulse-dot"></span>' : ""}${cd.main}`;
    const detailNode = document.querySelector(`[data-cd-detail="${comp.id}"]`);
    if (detailNode) detailNode.textContent = cd.main;
  }
}

function bindEvents() {
  document.getElementById("policy-switcher").addEventListener("click", e => {
    const btn = e.target.closest("[data-policy]");
    if (!btn) return;
    state.policyId = btn.dataset.policy;
    syncHeaderTabs();
    syncUrl();
    render();
  });

  document.getElementById("view-switcher").addEventListener("click", e => {
    const btn = e.target.closest("[data-view]");
    if (!btn) return;
    state.view = btn.dataset.view;
    state.mobileDetailOpen = false;
    state.cameFromTimeline = false;
    syncHeaderTabs();
    syncUrl();
    render();
  });

  const searchInput = document.getElementById("search-input");
  searchInput.addEventListener("input", e => { state.search = e.target.value; render(); });
  document.getElementById("search-clear").addEventListener("click", () => {
    state.search = "";
    searchInput.value = "";
    render();
    searchInput.focus();
  });

  document.getElementById("mode-select").addEventListener("change", e => { state.competeMode = e.target.value; render(); });
  document.getElementById("tier-select").addEventListener("change", e => { state.tier = e.target.value; render(); });
  document.getElementById("cat-select").addEventListener("change", e => { state.category = e.target.value; render(); });
  document.getElementById("status-select").addEventListener("change", e => { state.status = e.target.value; render(); });
  document.getElementById("diff-select").addEventListener("change", e => { state.compareDiff = e.target.value; render(); });
  document.getElementById("sort-select").addEventListener("change", e => { state.sort = e.target.value; render(); });

  document.getElementById("toolbar-team-group").addEventListener("click", e => {
    const btn = e.target.closest("[data-size]");
    if (!btn) return;
    state.teamSize = Number(btn.dataset.size);
    syncUrl();
    render();
  });

  // Mobile quick chips toggle
  document.getElementById("mobile-quick-chips").addEventListener("click", e => {
    const btn = e.target.closest(".q-chip");
    if (!btn) return;
    if (btn.dataset.qmode) {
      state.competeMode = state.competeMode === btn.dataset.qmode ? "all" : btn.dataset.qmode;
    } else if (btn.dataset.qstatus) {
      state.status = state.status === btn.dataset.qstatus ? "active" : btn.dataset.qstatus;
    }
    render();
  });

  // Mobile filter sheet
  document.getElementById("mobile-filter-btn").addEventListener("click", openMobileFilterSheet);
  document.getElementById("close-filter-sheet").addEventListener("click", closeMobileFilterSheet);
  document.getElementById("sheet-apply-btn").addEventListener("click", closeMobileFilterSheet);
  document.getElementById("sheet-reset-btn").addEventListener("click", () => {
    resetFilters();
    closeMobileFilterSheet();
  });
  document.getElementById("filter-sheet-backdrop").addEventListener("click", e => {
    if (e.target.id === "filter-sheet-backdrop") closeMobileFilterSheet();
  });

  document.getElementById("reset-filters-inline").addEventListener("click", resetFilters);
  document.getElementById("reset-filters-btn").addEventListener("click", resetFilters);

  const dirList = document.getElementById("dir-list");
  dirList.addEventListener("click", e => {
    const row = e.target.closest("[data-select]");
    if (row) selectCompetition(row.dataset.select, true);
  });
  dirList.addEventListener("keydown", e => {
    if (e.key === "Enter" || e.key === " ") {
      const row = e.target.closest("[data-select]");
      if (row) { e.preventDefault(); selectCompetition(row.dataset.select, true); }
    }
  });

  // Timeline milestone jump -> directory detail with return breadcrumb
  document.getElementById("timeline-list").addEventListener("click", e => {
    const btn = e.target.closest("[data-jump]");
    if (!btn) return;
    state.view = "directory";
    state.selectedId = btn.dataset.jump;
    state.cameFromTimeline = true;
    if (isMobileLayout()) state.mobileDetailOpen = true;
    syncHeaderTabs();
    syncUrl();
    render();
    const rowEl = document.querySelector(`.dir-item[data-select="${state.selectedId}"]`);
    if (rowEl) rowEl.scrollIntoView({ block: "center" });
  });

  // Mobile bottom thumb bar
  document.getElementById("mobile-back-btn").addEventListener("click", () => {
    state.mobileDetailOpen = false;
    document.getElementById("detail-pane").classList.remove("is-mobile-open");
  });
  document.getElementById("mobile-prev-btn").addEventListener("click", () => stepSelection(-1));
  document.getElementById("mobile-next-btn").addEventListener("click", () => stepSelection(1));
  document.getElementById("mobile-fav-btn").addEventListener("click", () => {
    if (state.selectedId) toggleFav(state.selectedId);
  });

  // Rules modal
  document.getElementById("open-rules-btn").addEventListener("click", openRulesModal);
  document.getElementById("close-rules-btn").addEventListener("click", closeRulesModal);
  document.getElementById("rules-modal-backdrop").addEventListener("click", e => {
    if (e.target.id === "rules-modal-backdrop") closeRulesModal();
  });

  // Keyboard shortcuts
  document.addEventListener("keydown", e => {
    const tag = document.activeElement?.tagName;
    if (e.key === "Escape") {
      closeRulesModal();
      closeMobileFilterSheet();
      if (state.mobileDetailOpen) {
        state.mobileDetailOpen = false;
        document.getElementById("detail-pane").classList.remove("is-mobile-open");
      }
    } else if (e.key === "/" && tag !== "INPUT" && tag !== "SELECT") {
      e.preventDefault();
      searchInput.focus();
    } else if (state.view === "directory" && tag !== "INPUT" && tag !== "SELECT") {
      if (e.key === "ArrowDown") { e.preventDefault(); stepSelection(1); }
      else if (e.key === "ArrowUp") { e.preventDefault(); stepSelection(-1); }
    }
  });

  window.addEventListener("resize", () => {
    updateFilterUI();
    document.getElementById("detail-pane").classList.toggle("is-mobile-open", state.mobileDetailOpen && isMobileLayout());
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

  const polDocs = await Promise.all(
    polIdx.policies.map(async p => [p.id, await (await fetch(p.file)).json()])
  );
  for (const [id, doc] of polDocs) state.policies[id] = doc;

  bindEvents();
  restoreFromUrl();
  render();
  setInterval(tickCountdowns, 1000);
}

boot().catch(err => {
  document.getElementById("results-count").textContent = "数据加载失败：" + err.message;
});
