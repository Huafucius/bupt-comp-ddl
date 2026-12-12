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
  project: {
    short: "项目作品",
    label: "项目作品类（可依托既有项目转化）",
    cls: "mode-team-project",
    explain: "以既有软硬件系统、科研课题或大创项目成果的整理转化、原型演示及答辩评审为核心。工作重心在于技术成果整合与材料打磨，支持依托已有项目或高年级团队成熟成果持续迭代申报，无须完全从零起步（须遵守赛事原创性与完成时间规定）。"
  },
  skill: {
    short: "能力竞技",
    label: "能力竞技类（须具备学科/实操基础）",
    cls: "mode-individual",
    explain: "以个人或团队成员的现场解题、限时编程、闭卷考试、硬件实操或攻防对抗为核心（涵盖个人赛与限时团队竞技赛）。该类赛事难以通过既有项目成果直接转化，高度依赖长期学科积累或专项训练基础，建议具备对应方向基础的学生申报。"
  },
  dual: {
    short: "双轨赛道",
    label: "双轨兼含（能力竞技 + 项目作品）",
    cls: "mode-mixed",
    explain: "同一竞赛下并行设立独立的能力竞技赛道与项目作品赛道。具备专项实操基础的学生可申报竞技赛道，拥有成熟软件或科研项目的学生可申报作品赛道，按自身条件择一参与。"
  }
};

const AWARD_LABELS = { special: "特等", first: "一等", second: "二等", third: "三等", awarded: "获奖", selected: "入选", oPrize: "O奖" };
const STATUS_TEXT = { confirmed: "已公布日期", estimated: "按往届周期预估", "closed-season": "本季已截止", inactive: "近年无公开赛" };
const MS_STATUS_LABEL = { confirmed: "已公布", estimated: "预计", past: "已结束" };
const TIMELINE_MONTHS = [
  "2026-12", "2027-01", "2027-02", "2027-03", "2027-04", "2027-05",
  "2027-06", "2027-07", "2027-08", "2027-09", "2027-10", "2027-11", "2027-12"
];

function loadSavedFavorites() {
  try {
    const parsed = JSON.parse(localStorage.getItem("bupt_comp_ddl_favs") || "[]");
    return new Set(Array.isArray(parsed) ? parsed : []);
  } catch {
    return new Set();
  }
}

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
  favorites: loadSavedFavorites()
};

let toastTimer = null;
const guideCache = new Map();

function renderSimpleMarkdown(md) {
  const inline = txt => esc(txt)
    .replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>")
    .replace(/`([^`]+)`/g, "<code>$1</code>")
    .replace(/\[([^\]]+)\]\((https?:\/\/[^)]+)\)/g, '<a class="inline-link" href="$2" target="_blank" rel="noopener">$1</a>');

  const lines = String(md || "").replace(/\r\n/g, "\n").split("\n");
  const out = [];
  let i = 0;
  while (i < lines.length) {
    const ln = lines[i].trim();
    if (!ln) { i++; continue; }
    if (ln.startsWith("### ")) { out.push(`<h3>${inline(ln.slice(4))}</h3>`); i++; continue; }
    if (ln.startsWith("## ")) { out.push(`<h3>${inline(ln.slice(3))}</h3>`); i++; continue; }
    // Table
    if (ln.startsWith("|") && i + 1 < lines.length && /^\|[\s:|-]+\|$/.test(lines[i + 1].trim())) {
      const cells = row => row.trim().replace(/^\||\|$/g, "").split("|").map(c => inline(c.trim()));
      const headers = cells(ln);
      i += 2;
      const bodyRows = [];
      while (i < lines.length && lines[i].trim().startsWith("|")) {
        bodyRows.push(cells(lines[i]));
        i++;
      }
      out.push(`<table><thead><tr>${headers.map(h => `<th>${h}</th>`).join("")}</tr></thead><tbody>${bodyRows.map(r => `<tr>${r.map(c => `<td>${c}</td>`).join("")}</tr>`).join("")}</tbody></table>`);
      continue;
    }
    // Ordered list
    if (/^\d+\.\s+/.test(ln)) {
      const items = [];
      while (i < lines.length && /^\d+\.\s+/.test(lines[i].trim())) {
        items.push(`<li>${inline(lines[i].trim().replace(/^\d+\.\s+/, ""))}</li>`);
        i++;
      }
      out.push(`<ol>${items.join("")}</ol>`);
      continue;
    }
    // Unordered list
    if (/^[-*]\s+/.test(ln)) {
      const items = [];
      while (i < lines.length && /^[-*]\s+/.test(lines[i].trim())) {
        items.push(`<li>${inline(lines[i].trim().replace(/^[-*]\s+/, ""))}</li>`);
        i++;
      }
      out.push(`<ul>${items.join("")}</ul>`);
      continue;
    }
    out.push(`<p>${inline(ln)}</p>`);
    i++;
  }
  return out.join("");
}

async function loadGuideInto(compId, slotEl) {
  if (!slotEl) return;
  try {
    let md = guideCache.get(compId);
    if (md == null) {
      const res = await fetch(`guides/${compId}.md`);
      if (!res.ok) throw new Error("not found");
      md = await res.text();
      guideCache.set(compId, md);
    }
    if (state.selectedId !== compId) return;
    slotEl.innerHTML = renderSimpleMarkdown(md);
  } catch {
    slotEl.innerHTML = `<p style="color:var(--muted);">攻略加载失败，请稍后刷新重试。</p>`;
  }
}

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

function isSoloComp(comp) {
  return comp.teamType === "individual" || comp.maxTeamSize === 1;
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
  const matchedComp = comp ? state.competitions.find(c => c.id === comp) : null;
  if (matchedComp) {
    state.selectedId = matchedComp.id;
    if (matchedComp.dateStatus === "inactive") state.status = "all-with-inactive";
    if (isMobileLayout()) state.mobileDetailOpen = true;
  }
  syncHeaderTabs();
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

function getEffectiveDeadlineInfo(comp) {
  const override = comp.deadlinesByPolicy?.[state.policyId];
  if (override) {
    return { nextDeadline: override.nextDeadline, nextDeadlineLabel: override.nextDeadlineLabel };
  }
  return { nextDeadline: comp.nextDeadline, nextDeadlineLabel: comp.nextDeadlineLabel };
}

function getEffectiveTeamSizeForComp(comp, desiredSize) {
  const maxAllowed = comp.maxTeamSize || (isSoloComp(comp) ? 1 : 6);
  return Math.min(Math.max(desiredSize, 1), maxAllowed);
}

function calcTeamPerPerson(soloScore, teamSize, comp, tierObj) {
  if (isSoloComp(comp) || tierObj.noTeamFormula) return soloScore;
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
  const isSplit = eff > 1 && !isSoloComp(comp) && !tierObj.noTeamFormula;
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
    if (diff <= 0) return { cls: "closed-season", main: "本轮已截", isUrgent: false, isPast: true };
    const pad = n => String(n).padStart(2, "0");
    const isUrgent = days <= 10;
    const main = days >= 15 ? `${days}天 ${pad(hours)}h` : `${days}天 ${pad(hours)}:${pad(mins)}:${pad(secs)}`;
    return { cls: isUrgent ? "urgent" : "confirmed", main, isUrgent, isPast: false };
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
      return `命中${lbl}：${start > 0 ? "…" : ""}${text.slice(start, end)}${end < text.length ? "…" : ""}`;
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

function getDisplayTierObj(entry) {
  if (state.tier !== "all" && entry.tiers) {
    const matched = entry.tiers.find(t => t.tier === state.tier);
    if (matched) return matched;
  }
  return entry.tiers[0];
}

function renderListBadge(entry) {
  if (state.policyId === "compare") {
    if (entry.scs && entry.scss) return `<span class="tier-badge tier-Bp">共有</span>`;
    if (entry.scs) return `<span class="tier-badge tier-A">计院</span>`;
    return `<span class="tier-badge tier-Ap">网安</span>`;
  }
  const tierName = getDisplayTierObj(entry).tier || entry.highestTier;
  return `<span class="tier-badge ${TIER_CLASS[tierName]}">${tierName}</span>`;
}

function renderListScore(comp, entry) {
  const capHint = state.teamSize > comp.maxTeamSize
    ? (comp.maxTeamSize === 1 ? " (个人独享)" : ` (限${comp.maxTeamSize}人)`)
    : "";
  if (state.policyId === "compare") {
    const t1 = entry.scs ? (getDisplayTierObj(entry.scs).tier || entry.scs.highestTier) : null;
    const t2 = entry.scss ? (getDisplayTierObj(entry.scss).tier || entry.scss.highestTier) : null;
    const s1 = t1 ? `计${t1}` : "计无";
    const s2 = t2 ? `网${t2}` : "网无";
    const refEntry = (state.tier !== "all"
      ? (entry.scs?.tiers.some(t => t.tier === state.tier) ? entry.scs : entry.scss)
      : null) || entry.scs || entry.scss;
    const ref = getDisplayTierObj(refEntry);
    return `${s1}/${s2} · ${formatCompactScore(ref, comp, state.teamSize)}${capHint}`;
  }
  const top = getDisplayTierObj(entry);
  let scope = top.scope.replace(/（各院遴选适用）/g, "").replace(/北京市赛\/北京赛区/g, "北京市赛");
  let scoreStr = formatCompactScore(top, comp, state.teamSize);
  if (scope.includes("O奖")) scoreStr = scoreStr.replace(/^O奖/, "");
  if (scope.includes("特等")) scoreStr = scoreStr.replace(/^特等/, "");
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

  document.getElementById("diff-chips").classList.toggle("hidden", !isCompare);
  document.getElementById("compare-divider").classList.toggle("hidden", !isCompare);
  document.querySelectorAll(".dir-only").forEach(el => el.classList.toggle("hidden", isTimeline));

  // Sync expanded desktop chips
  document.querySelectorAll("#mode-chips .f-chip").forEach(b => b.classList.toggle("active", b.dataset.mode === state.competeMode));
  document.querySelectorAll("#sort-chips .f-chip").forEach(b => b.classList.toggle("active", b.dataset.sort === state.sort));
  document.querySelectorAll("#tier-chips .f-chip").forEach(b => b.classList.toggle("active", b.dataset.tier === state.tier));
  document.querySelectorAll("#status-chips .f-chip").forEach(b => b.classList.toggle("active", b.dataset.status === state.status));
  document.querySelectorAll("#diff-chips .f-chip").forEach(b => b.classList.toggle("active", b.dataset.diff === state.compareDiff));
  document.querySelectorAll("#toolbar-team-group .tp-btn").forEach(b => b.classList.toggle("active", Number(b.dataset.size) === state.teamSize));

  // Dynamic discipline category chips with counts synced to active non-category filters
  const prevCat = state.category;
  state.category = "all";
  const inScope = getFilteredList().map(x => x.comp);
  state.category = prevCat;
  const catCounts = {};
  for (const c of inScope) catCounts[c.category] = (catCounts[c.category] || 0) + 1;
  document.getElementById("cat-chips").innerHTML = [
    `<span class="f-label">方向</span>`,
    `<button class="f-chip ${state.category === "all" ? "active" : ""}" data-cat="all" type="button">全部 <span class="f-chip-cnt">${inScope.length}</span></button>`,
    ...state.categories.map(c =>
      `<button class="f-chip ${state.category === c.id ? "active" : ""}" data-cat="${c.id}" type="button">${esc(c.label)} <span class="f-chip-cnt">${catCounts[c.id] || 0}</span></button>`
    )
  ].join("");

  // Mobile quick chips active state
  document.querySelectorAll("#mobile-quick-chips .q-chip").forEach(btn => {
    const m = btn.dataset.qmode;
    const s = btn.dataset.qstatus;
    btn.classList.toggle("active", Boolean((m && state.competeMode === m) || (s && state.status === s)));
  });

  const hasSearch = state.search.length > 0;
  document.getElementById("search-clear").classList.toggle("hidden", !hasSearch);
  document.getElementById("search-kbd").classList.toggle("hidden", hasSearch);

  const activeAny = hasActiveFilters();
  document.getElementById("reset-filters-inline").classList.toggle("hidden", !activeAny);
  document.getElementById("mobile-filter-dot").classList.toggle("hidden", !activeAny);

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
        <p class="empty-sub">请调整上方筛选条件，或重置筛选查看完整目录。</p>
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
    const modeInfo = MODE_META[comp.competeMode] || MODE_META.project;
    const hitSnippet = getSearchHitSnippet(comp, q);
    return `
      <div class="dir-item ${selected ? "is-selected" : ""} ${comp.dateStatus === "inactive" ? "is-inactive" : ""}"
           data-select="${comp.id}" role="option" aria-selected="${selected}" tabindex="0">
        <div class="dir-top">
          <div class="dir-title-wrap">
            ${renderListBadge(entry)}<span class="dir-title">${esc(comp.name)}</span>${comp.hasGuide ? '<span class="dir-guide-dot" title="含深度备赛攻略">攻略</span>' : ""}${fav ? '<span class="dir-fav-mark" title="已收藏">★</span>' : ""}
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
  const isSplit = effSize > 1 && !isSoloComp(comp) && !tierObj.noTeamFormula;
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

  const capNotes = [];
  if (isSoloComp(comp)) {
    capNotes.push("该赛事为个人独立计分赛项，获奖分值由本人独享，不适用团队主力折算公式。");
  } else {
    if (comp.teamType === "both") {
      capNotes.push("该赛事兼含个人与团队赛项：个人参赛或个人子赛道独享全额分值，仅团队赛道按主力人数折算。");
    }
    if (state.teamSize > maxAllowed) {
      capNotes.push(`当前全局测算为 ${state.teamSize} 人，但该赛制单队上限为 ${maxAllowed} 人，已自动按上限 ${maxAllowed} 人折算。`);
    }
    if (comp.id === "ciiic") {
      capNotes.push("国创赛全国金奖按团队排位直认（第1至6名分别为 4 / 3 / 2.5 / 2 分），不适用常规系数；银奖、铜奖及市赛按主力人数折算。");
    }
    if (comp.id === "c4-contest") {
      capNotes.push("注：6人主力上限仅适用于团体程序设计天梯赛（10人校队前6名计分），其余4项作品子赛每队上限为5人。");
    }
  }
  const capNote = capNotes.join(" ");

  const sectionHeading = state.policyId === "bupt_school_2021" ? "校级认定框架与两院对照" : "两院推免认定分值";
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
  const modeInfo = MODE_META[comp.competeMode] || MODE_META.project;
  const aiCls = AI_CLASS[comp.aiRecommend] || "ai-special";

  const mFav = document.getElementById("mobile-fav-btn");
  mFav.textContent = fav ? "★ 已收藏" : "☆ 收藏";
  mFav.classList.toggle("faved", fav);
  const mWeb = document.getElementById("mobile-website-btn");
  if (comp.website) {
    mWeb.href = comp.website;
    mWeb.textContent = comp.dateStatus === "inactive" ? "学会 ↗" : "官网 ↗";
    mWeb.classList.remove("hidden");
  } else {
    mWeb.removeAttribute("href");
    mWeb.classList.add("hidden");
  }

  const milestonesHtml = (comp.milestones || []).map(m => `
    <tr>
      <td class="ms-stage">${esc(m.stage)}</td>
      <td class="ms-time">${esc(m.time)}</td>
      <td class="ms-status"><span class="ms-badge ${esc(m.status || "estimated")}">${MS_STATUS_LABEL[m.status] || "预计"}</span></td>
    </tr>
  `).join("");

  const rightBannerAction = comp.dateStatus === "confirmed"
    ? (cd.isPast
      ? `<button class="btn-outline" type="button" disabled style="height:32px;font-size:13px;" title="本轮截止时间已过，无法导出日程">本轮已截</button>`
      : `<button class="btn-outline" id="detail-ics-btn" type="button" style="height:32px;font-size:13px;">导出日历 (.ics)</button>`)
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
          ${comp.website
            ? `<a class="btn-primary" href="${esc(comp.website)}" target="_blank" rel="noopener">${comp.dateStatus === "inactive" ? "主办学会主页 ↗" : "竞赛官网 ↗"}</a>`
            : `<button class="btn-outline" type="button" disabled title="该赛事已停办且原官网已下线">原官网已下线</button>`}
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
      <div class="mode-explain"><strong>备赛重点：</strong>${esc(modeInfo.explain)}</div>
    </section>

    ${renderScoreSection(comp)}

    <section class="doc-card" id="detail-schedule-card">
      <div class="sec-head"><h3 class="sec-title">2027 赛季日程安排</h3></div>
      <table class="milestone-table"><tbody>${milestonesHtml}</tbody></table>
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

    ${comp.hasGuide ? `
      <section class="doc-card" id="detail-guide-card">
        <div class="sec-head">
          <h3 class="sec-title">深度备赛攻略</h3>
          <span class="guide-badge">guides/${esc(comp.id)}.md</span>
        </div>
        <div class="guide-md" id="detail-guide-body"><p style="color:var(--muted);">正在加载深度攻略...</p></div>
      </section>
    ` : ""}

    <footer class="doc-footer">
      <span>核验日期：${esc(comp.lastVerified)}${comp.verificationNote ? " · " + esc(comp.verificationNote) : ""}</span>
      <a class="inline-link" href="https://github.com/Huafucius/bupt-comp-ddl/${comp.hasGuide ? "edit" : "new"}/main/guides/${comp.hasGuide ? esc(comp.id) + ".md" : "?filename=" + esc(comp.id) + ".md"}" target="_blank" rel="noopener">${comp.hasGuide ? "补充完善本赛攻略 (GitHub) ↗" : "贡献本赛深度攻略 (PR) ↗"}</a>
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
    const lines = [comp.name];
    if (comp.website) lines.push(`官网：${comp.website}`);
    lines.push(`校内报名通道：${comp.buptChannel}`);
    try {
      await navigator.clipboard.writeText(lines.join("\n"));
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

  if (comp.hasGuide) {
    loadGuideInto(comp.id, document.getElementById("detail-guide-body"));
  }
}

function extractMilestoneMonths(m) {
  if (!m || m.status === "past") return [];
  const rawTxt = m.time || "";
  if (/暂无排期|尚未公布|暂无办赛/.test(rawTxt)) return [];
  const txt = rawTxt.replace(/（[^）]*）|\([^)]*\)/g, "").trim();
  if (!txt) return [];

  const stageText = m.stage || "";
  const isDeadlineLike = /截|提交|交稿|报名|审核|征集/.test(stageText + txt);
  const isMajorEnd = /决赛|总决赛|公示|区域赛|国赛|市赛/.test(stageText + txt);
  const firstYearMatch = txt.match(/(20\d{2})/);
  let ctxYear = firstYearMatch ? firstYearMatch[1] : null;
  const hitMap = new Map();

  const addHit = (ym, dayLabel, sortDay, stageSuffix = "") => {
    if (!TIMELINE_MONTHS.includes(ym)) return;
    const prev = hitMap.get(ym);
    if (!prev || sortDay < prev.sortDay) {
      hitMap.set(ym, { ym, dayLabel, sortDay, stageSuffix });
    }
  };

  const tokenRe = /(20\d{2})-(\d{2})(?:-(\d{2}))?|(20\d{2})年(\d{1,2})\s*(?:至|到|-)\s*(\d{1,2})月|(?:(20\d{2})年)?(\d{1,2})月(?:(\d{1,2})日)?/g;
  const clauses = txt.split(/[，,；;]/);

  for (const clause of clauses) {
    const pts = [];
    tokenRe.lastIndex = 0;
    let match;
    while ((match = tokenRe.exec(clause)) !== null) {
      if (match[1]) {
        ctxYear = match[1];
        pts.push({ y: match[1], m: Number(match[2]), d: match[3] ? Number(match[3]) : null, idx: match.index });
      } else if (match[4]) {
        ctxYear = match[4];
        pts.push({ y: match[4], m: Number(match[5]), d: null, idx: match.index, rangePair: true });
        pts.push({ y: match[4], m: Number(match[6]), d: null, idx: match.index + match[0].length, rangePair: true });
      } else if (match[8]) {
        if (match[7]) ctxYear = match[7];
        if (!ctxYear) continue;
        pts.push({ y: ctxYear, m: Number(match[8]), d: match[9] ? Number(match[9]) : null, idx: match.index });
      }
    }
    if (!pts.length) continue;

    const toYm = p => `${p.y}-${String(p.m).padStart(2, "0")}`;
    const toDayLabel = p => p.d ? `${String(p.m).padStart(2, "0")}-${String(p.d).padStart(2, "0")}` : `${p.m}月`;

    if (pts.length === 1) {
      const p = pts[0];
      addHit(toYm(p), toDayLabel(p), p.d || 32);
      continue;
    }

    const isRange = pts.some(p => p.rangePair) || /[至到-]/.test(clause);
    if (!isRange) {
      for (const p of pts) addHit(toYm(p), toDayLabel(p), p.d || 32);
      continue;
    }

    const start = pts[0];
    const end = pts[pts.length - 1];
    const startYm = toYm(start);
    const endYm = toYm(end);

    if (startYm === endYm) {
      const lbl = (start.d && end.d && start.d !== end.d)
        ? `${toDayLabel(start)}至${String(end.d).padStart(2, "0")}`
        : toDayLabel(start);
      addHit(startYm, lbl, start.d || 32);
    } else if (!TIMELINE_MONTHS.includes(startYm)) {
      if (TIMELINE_MONTHS.includes(endYm)) {
        if (endYm > "2026-12") {
          addHit("2026-12", "进行中", 33, "进行中");
        }
        const suffix = isDeadlineLike ? "截止" : "结束";
        addHit(endYm, toDayLabel(end), end.d || 32, suffix);
      }
    } else {
      const startLabel = start.d
        ? toDayLabel(start)
        : (start.y === end.y ? `${start.m}-${end.m}月` : `${start.m}月起`);
      addHit(startYm, startLabel, start.d || 1);
      const shouldAddEnd = TIMELINE_MONTHS.includes(endYm) && (end.d !== null || start.y !== end.y || isDeadlineLike || isMajorEnd);
      if (shouldAddEnd) {
        const endLabel = end.d ? toDayLabel(end) : `${end.m}月`;
        const suffix = isDeadlineLike ? "截止" : "结束";
        addHit(endYm, endLabel, end.d || 32, suffix);
      }
    }
  }

  // Fallback for valid seasonal 2026-2027 phrases without explicit numeric months
  if (!hitMap.size) {
    if (/2026年秋至2027年夏/.test(txt)) {
      addHit("2026-12", "进行中", 33);
      addHit("2027-07", "夏季", 32);
    } else if (/2027年春夏季/.test(txt)) {
      addHit("2027-05", "春夏季", 32);
    } else if (/2027年下半年/.test(txt)) {
      addHit("2027-10", "下半年", 32);
    } else if (/2027年秋季/.test(txt)) {
      addHit("2027-10", "秋季", 32);
    } else if (/2027年春季/.test(txt)) {
      addHit("2027-04", "春季", 32);
    } else if (/2027年夏季/.test(txt)) {
      addHit("2027-07", "夏季", 32);
    }
  }

  return Array.from(hitMap.values());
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
      if (m.status === "past") continue;
      for (const h of extractMilestoneMonths(m)) {
        const stageLabel = h.stageSuffix && !m.stage.endsWith(h.stageSuffix)
          ? `${m.stage}（${h.stageSuffix}）`
          : m.stage;
        monthBuckets[h.ym].push({
          comp, entry, stage: stageLabel, dayLabel: h.dayLabel, sortDay: h.sortDay,
          status: m.status === "confirmed" ? "confirmed" : "estimated", fullTime: m.time
        });
        placedAny = true;
      }
    }
    if (!placedAny) {
      const ym = getEffectiveDeadlineInfo(comp).nextDeadline.slice(0, 7);
      if (monthBuckets[ym]) {
        monthBuckets[ym].push({
          comp, entry, stage: getShortEventLabel(comp), dayLabel: `${Number(ym.slice(5))}月`,
          sortDay: 32, status: comp.dateStatus === "confirmed" ? "confirmed" : "estimated", fullTime: comp.timeline2027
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
  if (dt.getTime() <= Date.now()) {
    showToast("本轮截止时间已过，暂不导出历史日程");
    return;
  }
  const pad = n => String(n).padStart(2, "0");
  const utc = d => `${d.getUTCFullYear()}${pad(d.getUTCMonth() + 1)}${pad(d.getUTCDate())}T${pad(d.getUTCHours())}${pad(d.getUTCMinutes())}00Z`;
  const escIcs = s => String(s || "")
    .replaceAll("\\", "\\\\")
    .replaceAll("\r\n", "\\n")
    .replaceAll("\n", "\\n")
    .replaceAll(",", "\\,")
    .replaceAll(";", "\\;");
  const start = new Date(dt.getTime() - 3600000);
  const lines = [
    "BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//BUPT CompDDL//CN", "BEGIN:VEVENT",
    `UID:${comp.id}-${state.policyId}-${dt.getFullYear()}@bupt-comp-ddl`,
    `DTSTAMP:${utc(new Date())}`, `DTSTART:${utc(start)}`, `DTEND:${utc(dt)}`,
    `SUMMARY:${escIcs(`[截止] ${comp.name} - ${nextDeadlineLabel}`)}`,
    `DESCRIPTION:${escIcs(`${comp.website ? `官网：${comp.website}\n` : ""}校内通道：${comp.buptChannel}`)}`
  ];
  if (comp.website) lines.push(`URL:${comp.website}`);
  lines.push("END:VEVENT", "END:VCALENDAR");
  const blob = new Blob([lines.join("\r\n")], { type: "text/calendar;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `${comp.id}-deadline.ics`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1500);
  showToast("已导出日历文件 (.ics)");
}

function toggleFav(id) {
  const adding = !state.favorites.has(id);
  if (adding) state.favorites.add(id);
  else state.favorites.delete(id);
  try {
    localStorage.setItem("bupt_comp_ddl_favs", JSON.stringify([...state.favorites]));
  } catch {}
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
  render();
  syncUrl();
}

function openMobileFilterSheet() {
  const body = document.getElementById("filter-sheet-body");
  const isCompare = state.policyId === "compare";
  const prevCat = state.category;
  state.category = "all";
  const inScope = getFilteredList().map(x => x.comp);
  state.category = prevCat;
  const catCounts = {};
  for (const c of inScope) catCounts[c.category] = (catCounts[c.category] || 0) + 1;

  const chipGroup = (key, options, activeVal) => `
    <div class="sheet-chip-grid" data-sheet-key="${key}">
      ${options.map(([v, lbl]) => `<button class="f-chip ${activeVal === v ? "active" : ""}" data-val="${v}" type="button">${esc(lbl)}</button>`).join("")}
    </div>
  `;

  body.innerHTML = `
    <div class="sheet-field">
      <label>竞赛类型（项目转化 vs 能力竞技）</label>
      ${chipGroup("competeMode", [["all", "全部"], ["project", "项目作品类"], ["skill", "能力竞技类"], ["dual", "双轨兼含"]], state.competeMode)}
    </div>
    <div class="sheet-field">
      <label>认定等级</label>
      ${chipGroup("tier", [["all", "全等级"], ["S", "S"], ["A+", "A+"], ["A", "A"], ["B+", "B+"], ["B", "B"]], state.tier)}
    </div>
    <div class="sheet-field">
      <label>状态与 AI 推荐</label>
      ${chipGroup("status", [["active", "在办赛事"], ["ai-top", "AI 重点推荐"], ["ai-good", "AI 重点+常规"], ["confirmed", "已公布日期"], ["soon90", "90日内"], ["fav", "★ 收藏"], ["all-with-inactive", "含已停办"]], state.status)}
    </div>
    ${isCompare ? `
      <div class="sheet-field">
        <label>跨院归属</label>
        ${chipGroup("compareDiff", [["all", "两院全量"], ["both", "两院共有"], ["scs-only", "仅计院"], ["scss-only", "仅网安"]], state.compareDiff)}
      </div>
    ` : ""}
    <div class="sheet-field">
      <label>学科方向</label>
      ${chipGroup("category", [["all", `全部 (${inScope.length})`], ...state.categories.map(c => [c.id, `${c.label} (${catCounts[c.id] || 0})`])], state.category)}
    </div>
    <div class="sheet-field">
      <label>排序方式</label>
      ${chipGroup("sort", [["deadline", "截止时间"], ["tier", "认定等级"], ["ai", "AI 推荐"], ["name", "名称"]], state.sort)}
    </div>
    <div class="sheet-field">
      <label>主力成员人数测算（个人赛独享不折算）</label>
      <div class="inline-team-switch" id="m-team-switch" style="justify-content:space-between;padding:4px;">
        ${[1, 2, 3, 4, 5, 6].map(n => `<button class="inline-team-btn ${state.teamSize === n ? "active" : ""}" data-msize="${n}" type="button" style="flex:1;height:34px;">${n}人</button>`).join("")}
      </div>
    </div>
  `;

  body.querySelectorAll("[data-sheet-key]").forEach(grp => {
    grp.addEventListener("click", e => {
      const btn = e.target.closest("[data-val]");
      if (!btn) return;
      state[grp.dataset.sheetKey] = btn.dataset.val;
      render();
      if (grp.dataset.sheetKey !== "category") {
        openMobileFilterSheet();
      } else {
        grp.querySelectorAll(".f-chip").forEach(b => b.classList.toggle("active", b === btn));
      }
    });
  });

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
    if (listNode) {
      listNode.className = `dir-ddl ${cd.cls}`;
      listNode.innerHTML = `${cd.isUrgent ? '<span class="pulse-dot"></span>' : ""}${cd.main}`;
    }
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
    render();
    syncUrl();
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

  // Expanded direct-click filter chip groups
  const bindChipBar = (id, stateKey, attr) => {
    document.getElementById(id).addEventListener("click", e => {
      const btn = e.target.closest(`[data-${attr}]`);
      if (!btn) return;
      state[stateKey] = btn.dataset[attr];
      render();
    });
  };
  bindChipBar("mode-chips", "competeMode", "mode");
  bindChipBar("sort-chips", "sort", "sort");
  bindChipBar("tier-chips", "tier", "tier");
  bindChipBar("status-chips", "status", "status");
  bindChipBar("diff-chips", "compareDiff", "diff");
  bindChipBar("cat-chips", "category", "cat");

  document.getElementById("toolbar-team-group").addEventListener("click", e => {
    const btn = e.target.closest("[data-size]");
    if (!btn) return;
    state.teamSize = Number(btn.dataset.size);
    syncUrl();
    render();
  });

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

  document.getElementById("mobile-back-btn").addEventListener("click", () => {
    state.mobileDetailOpen = false;
    document.getElementById("detail-pane").classList.remove("is-mobile-open");
  });
  document.getElementById("mobile-prev-btn").addEventListener("click", () => stepSelection(-1));
  document.getElementById("mobile-next-btn").addEventListener("click", () => stepSelection(1));
  document.getElementById("mobile-fav-btn").addEventListener("click", () => {
    if (state.selectedId) toggleFav(state.selectedId);
  });
  document.getElementById("mobile-share-btn").addEventListener("click", async () => {
    try {
      await navigator.clipboard.writeText(location.href);
      showToast("已复制当前赛事直达链接");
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
    const tag = document.activeElement?.tagName;
    if (e.key === "Escape") {
      if (!document.getElementById("rules-modal-backdrop").classList.contains("hidden")) {
        closeRulesModal();
      } else if (!document.getElementById("filter-sheet-backdrop").classList.contains("hidden")) {
        closeMobileFilterSheet();
      } else if (state.mobileDetailOpen) {
        state.mobileDetailOpen = false;
        document.getElementById("detail-pane").classList.remove("is-mobile-open");
      }
    } else if (e.key === "/" && tag !== "INPUT") {
      e.preventDefault();
      searchInput.focus();
    } else if (state.view === "directory" && tag !== "INPUT") {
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
