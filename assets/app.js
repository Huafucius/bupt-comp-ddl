const TIER_RANK = { "S": 5, "A+": 4, "A": 3, "B+": 2, "B": 1 };
const TIER_CLASS = { "S": "tier-S", "A+": "tier-Ap", "A": "tier-A", "B+": "tier-Bp", "B": "tier-B" };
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
  tier: "all",
  category: "all",
  status: "active",
  compareDiff: "all",
  search: "",
  sort: "deadline",
  view: "directory",
  selectedId: null,
  mobileDetailOpen: false,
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
  const prefersDark = window.matchMedia("(prefers-color-scheme: dark)").matches;
  document.documentElement.setAttribute("data-theme", saved || (prefersDark ? "dark" : "light"));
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

  document.querySelectorAll("#policy-switcher .tab-btn").forEach(b => {
    const on = b.dataset.policy === state.policyId;
    b.classList.toggle("active", on);
    b.setAttribute("aria-selected", String(on));
  });
  document.querySelectorAll("#view-switcher .mode-btn").forEach(b => {
    b.classList.toggle("active", b.dataset.view === state.view);
  });
  document.getElementById("team-select").value = String(state.teamSize);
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

function getShortEventLabel(comp) {
  if (comp.dateStatus === "inactive") return "已停办";
  if (comp.dateStatus === "confirmed") {
    const md = comp.nextDeadline.slice(5, 10);
    const shortLbl = comp.nextDeadlineLabel
      .replace(/^第[一二三四五六七八九十百0-9]+届/, "")
      .replace(/（.*?）/g, "")
      .replace(/报名截止|截止报名|截止/g, "")
      .trim()
      .slice(0, 9);
    return shortLbl ? `${shortLbl} ${md} 截` : `${md} 截止`;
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
    return { cls: "inactive", main: "已停办", isUrgent: false };
  }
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

      if (state.status !== "all-with-inactive" && state.status !== "fav" && comp.dateStatus === "inactive") {
        return false;
      }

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
      if (state.status === "soon90" && !(diff > 0 && diff <= 90 * 86400000)) return false;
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
    const s1 = entry.scs ? `计 ${entry.scs.highestTier}` : "计 无";
    const s2 = entry.scss ? `网 ${entry.scss.highestTier}` : "网 无";
    const ref = (entry.scs || entry.scss).tiers[0];
    return `${s1} / ${s2} · ${formatCompactScore(ref, comp, state.teamSize)}`;
  }
  const top = entry.tiers[0];
  let scoreStr = formatCompactScore(top, comp, state.teamSize);
  if (top.scope.includes("O奖")) scoreStr = scoreStr.replace(/^O奖/, "");
  if (top.scope.includes("特等")) scoreStr = scoreStr.replace(/^特等/, "");
  return `${top.scope} ${scoreStr}`;
}

function updateFilterUI() {
  const isCompare = state.policyId === "compare";
  document.getElementById("diff-select").classList.toggle("hidden", !isCompare);
  document.getElementById("team-select").classList.toggle("span-full-mobile", !isCompare);

  // Dynamic category counts for current policy
  const inScope = state.competitions.filter(c => getEffectiveEntry(c) !== null && (state.status === "all-with-inactive" || c.dateStatus !== "inactive"));
  const catCounts = {};
  for (const c of inScope) catCounts[c.category] = (catCounts[c.category] || 0) + 1;
  const catSel = document.getElementById("cat-select");
  const curCat = state.category;
  catSel.innerHTML = [
    `<option value="all">全部方向 (${inScope.length})</option>`,
    ...state.categories.map(c => `<option value="${c.id}">${esc(c.label)} (${catCounts[c.id] || 0})</option>`)
  ].join("");
  catSel.value = curCat;

  // Highlight active selects
  document.getElementById("tier-select").classList.toggle("is-filtered", state.tier !== "all");
  catSel.classList.toggle("is-filtered", state.category !== "all");
  document.getElementById("status-select").classList.toggle("is-filtered", state.status !== "active");
  document.getElementById("diff-select").classList.toggle("is-filtered", isCompare && state.compareDiff !== "all");
  document.getElementById("team-select").classList.toggle("is-filtered", state.teamSize > 1);

  const hasSearch = state.search.length > 0;
  document.getElementById("search-clear").classList.toggle("hidden", !hasSearch);
  document.getElementById("search-kbd").classList.toggle("hidden", hasSearch);

  const hasAnyFilter = state.tier !== "all" || state.category !== "all" || state.status !== "active" ||
    (isCompare && state.compareDiff !== "all") || state.search.trim() !== "";
  document.getElementById("reset-filters-inline").classList.toggle("hidden", !hasAnyFilter);

  const formulaEl = document.getElementById("team-formula-note");
  if (state.teamSize > 1) {
    formulaEl.textContent = `${state.teamSize}人主力均分 (×${fmtNum(1 + (state.teamSize - 1) * 0.6)}÷${state.teamSize})`;
    formulaEl.classList.add("is-active");
  } else {
    formulaEl.textContent = isMobileLayout() ? "点击条目查看详情" : "↑ ↓ 键切换条目";
    formulaEl.classList.remove("is-active");
  }
}

function renderDirectoryList(list) {
  const nowMs = Date.now();
  const listEl = document.getElementById("dir-list");
  const emptyEl = document.getElementById("empty-state");

  document.getElementById("results-count").textContent = `共 ${list.length} 项竞赛`;

  if (!list.length) {
    listEl.innerHTML = "";
    emptyEl.classList.remove("hidden");
    document.getElementById("detail-content").innerHTML = `
      <div class="dir-empty">
        <p class="empty-title">暂无选中赛事</p>
        <p class="empty-sub">请先调整左侧筛选条件以显示竞赛条目。</p>
      </div>
    `;
    return;
  }

  emptyEl.classList.add("hidden");
  if (!state.selectedId || !list.some(x => x.comp.id === state.selectedId)) {
    state.selectedId = list[0].comp.id;
  }

  listEl.innerHTML = list.map(({ comp, entry }) => {
    const cd = getCountdown(comp, nowMs);
    const selected = comp.id === state.selectedId;
    const fav = state.favorites.has(comp.id);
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
          <span class="dir-score">${esc(renderListScore(comp, entry))}</span>
          <span class="dir-event">${esc(getShortEventLabel(comp))}</span>
        </div>
      </div>
    `;
  }).join("");
}

function renderDetailPane() {
  const comp = state.competitions.find(c => c.id === state.selectedId);
  const pane = document.getElementById("detail-pane");
  pane.classList.toggle("is-mobile-open", state.mobileDetailOpen && isMobileLayout());

  if (!comp) return;

  const cd = getCountdown(comp, Date.now());
  const fav = state.favorites.has(comp.id);
  const scs = state.policies.scs_2026?.entries[comp.id] || null;
  const scss = state.policies.scss_2023?.entries[comp.id] || null;

  const renderPolicyRows = (name, pol) => {
    if (!pol) return `<tr><td><strong>${name}</strong></td><td colspan="2" style="color:var(--muted);">未列入本院推免加分目录</td></tr>`;
    return pol.tiers.map((t, i) => `
      <tr>
        ${i === 0 ? `<td rowspan="${pol.tiers.length}"><strong>${name}</strong></td>` : ""}
        <td><span class="tier-badge ${TIER_CLASS[t.tier]}">${t.tier}</span> ${esc(t.scope)}</td>
        <td><strong>${formatDetailedAwards(t, comp, state.teamSize)}</strong></td>
      </tr>
    `).join("");
  };

  const roiCls = (comp.roiTag === "核心推荐" || comp.roiTag === "优先推荐") ? "is-core"
    : (comp.roiTag === "谨慎申报" || comp.roiTag === "已停办") ? "is-warn" : "";

  const milestonesHtml = (comp.milestones || []).map(m => `
    <tr>
      <td class="ms-stage">${esc(m.stage)}</td>
      <td class="ms-time">${esc(m.time)}</td>
      <td class="ms-status"><span class="ms-badge ${esc(m.status || "estimated")}">${MS_STATUS_LABEL[m.status] || "预计"}</span></td>
    </tr>
  `).join("");

  const container = document.getElementById("detail-content");
  container.innerHTML = `
    <header>
      <div class="doc-head-top">
        <div class="doc-eyebrow">
          <span class="doc-tag ${roiCls}">${esc(comp.roiTag)}</span>
          <span class="doc-tag">${esc(catLabel(comp.category))}</span>
          <span class="doc-tag">难度：${esc(comp.difficulty)}</span>
          <span class="doc-tag">适用：${esc(comp.recommendedGrades)}</span>
        </div>
        <div class="doc-actions">
          <button class="btn-outline ${fav ? "faved" : ""}" id="detail-fav-btn" type="button">${fav ? "★ 已收藏" : "☆ 收藏"}</button>
          <button class="btn-outline" id="detail-share-btn" type="button">复制链接</button>
          <a class="btn-primary" href="${esc(comp.website)}" target="_blank" rel="noopener">竞赛官网 ↗</a>
        </div>
      </div>
      <h2 class="doc-title">${esc(comp.name)}</h2>
      <p class="doc-oneliner">${esc(comp.oneLiner)}</p>
    </header>

    <div class="ddl-banner ${cd.cls}">
      <div>
        <div class="ddl-banner-kicker">${STATUS_TEXT[comp.dateStatus] || "当前节点"}</div>
        <div class="ddl-banner-label">${esc(comp.nextDeadlineLabel)}</div>
        <div class="ddl-banner-date">${comp.dateStatus === "confirmed" ? comp.nextDeadline.slice(0, 16).replace("T", " ") + "（北京时间）" : esc(comp.prevSchedule)}</div>
      </div>
      <div class="ddl-banner-right">
        <div class="ddl-banner-timer ${cd.cls}" data-cd-detail="${comp.id}">${cd.main}</div>
        ${comp.dateStatus === "confirmed" ? `<button class="btn-outline" id="detail-ics-btn" type="button">导出日历 (.ics)</button>` : ""}
      </div>
    </div>

    <section class="doc-section">
      <div class="doc-section-head">
        <h3 class="doc-section-title">两院推免认定分值（当前：${state.teamSize === 1 ? "个人基础分值" : state.teamSize + "人主力均分"}）</h3>
        <div class="inline-team-switch" id="detail-team-switch" role="group" aria-label="切换主力人数测算">
          ${[1, 2, 3, 4, 5, 6].map(n => `<button class="inline-team-btn ${state.teamSize === n ? "active" : ""}" data-size="${n}" type="button">${n}人</button>`).join("")}
        </div>
      </div>
      <table class="formal-table">
        <thead><tr><th class="col-college">学院</th><th class="col-scope">认定等级与范围</th><th>认定分值标准</th></tr></thead>
        <tbody>
          ${renderPolicyRows("计算机学院", scs)}
          ${renderPolicyRows("网络空间安全学院", scss)}
        </tbody>
      </table>
    </section>

    <section class="doc-section">
      <div class="doc-section-head">
        <h3 class="doc-section-title">2027 赛季日程安排</h3>
      </div>
      <table class="milestone-table">
        <tbody>${milestonesHtml}</tbody>
      </table>
    </section>

    <section class="doc-section">
      <div class="doc-section-head">
        <h3 class="doc-section-title">基本信息与校内通道</h3>
        <button class="btn-outline" id="detail-copy-channel" type="button" style="height:30px;font-size:13px;padding:0 10px;">复制通道信息</button>
      </div>
      <div class="spec-grid">
        <div class="spec-label">组队规模</div>
        <div class="spec-val">${esc(comp.teamSize)}</div>
        <div class="spec-label">校内报名与选拔</div>
        <div class="spec-val">${esc(comp.buptChannel)}</div>
        <div class="spec-label">提交与考核形式</div>
        <div class="spec-val">${esc(comp.deliverable)}</div>
        <div class="spec-label">往届赛程参考</div>
        <div class="spec-val">${esc(comp.prevSchedule)}</div>
        ${comp.notes ? `<div class="spec-label">政策补充说明</div><div class="spec-val">${esc(comp.notes)}</div>` : ""}
      </div>
    </section>

    <section class="doc-section">
      <div class="doc-section-head">
        <h3 class="doc-section-title">参赛建议</h3>
      </div>
      <div class="advice-block">${esc(comp.mentorAdvice)}</div>
    </section>

    <section class="doc-section">
      <div class="doc-section-head">
        <h3 class="doc-section-title">注意事项</h3>
      </div>
      <ol class="notice-list">
        ${(comp.pitfalls || []).map(p => `<li>${esc(p)}</li>`).join("")}
      </ol>
    </section>

    <footer class="doc-footer">
      <span>核验日期：${esc(comp.lastVerified)}${comp.verificationNote ? " · " + esc(comp.verificationNote) : ""}</span>
      <span>最终认定口径以学院当年正式通知为准</span>
    </footer>
  `;

  document.getElementById("detail-scroll").scrollTop = 0;

  document.getElementById("detail-fav-btn").addEventListener("click", () => toggleFav(comp.id));
  document.getElementById("detail-share-btn").addEventListener("click", async () => {
    try {
      await navigator.clipboard.writeText(location.href);
      showToast("已复制当前赛事直达链接");
    } catch {
      showToast("复制失败，请从浏览器地址栏复制");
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

  document.getElementById("detail-team-switch").addEventListener("click", e => {
    const btn = e.target.closest("[data-size]");
    if (!btn) return;
    state.teamSize = Number(btn.dataset.size);
    document.getElementById("team-select").value = String(state.teamSize);
    syncUrl();
    render();
  });
}

function renderTimeline(list) {
  const el = document.getElementById("timeline-list");
  const sub = document.getElementById("timeline-sub");
  sub.textContent = `当前筛选共 ${list.length} 项赛事。点击任意条目将直接定位至目录详情。`;

  el.innerHTML = TIMELINE_MONTHS.map(ym => {
    const hits = list.filter(({ comp }) => (comp.months || []).includes(ym));
    const [y, m] = ym.split("-");
    const isNow = ym === "2026-12";
    const itemsHtml = hits.length
      ? hits.map(({ comp, entry }) => `
          <button class="t-item ${comp.dateStatus === "confirmed" ? "confirmed" : ""}" data-jump="${comp.id}" type="button">
            <span class="tier-badge ${TIER_CLASS[entry.highestTier]}" style="margin-right:0;">${entry.highestTier}</span>
            <span>${esc(comp.shortName)}</span>
          </button>
        `).join("")
      : `<span class="month-empty">本月无主要公开节点</span>`;
    return `
      <div class="month-row ${isNow ? "is-current-month" : ""}">
        <div class="month-label">
          ${y}.${m}${isNow ? '<span class="month-now">本月</span>' : ""}
          <span class="month-count">${hits.length} 项赛事</span>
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
    `SUMMARY:[截止] ${comp.name} - ${comp.nextDeadlineLabel}`,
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
  state.tier = "all";
  state.category = "all";
  state.status = "active";
  state.compareDiff = "all";
  state.search = "";
  document.getElementById("search-input").value = "";
  document.getElementById("tier-select").value = "all";
  document.getElementById("cat-select").value = "all";
  document.getElementById("status-select").value = "active";
  document.getElementById("diff-select").value = "all";
  render();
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
    document.querySelectorAll("#policy-switcher .tab-btn").forEach(b => {
      const on = b === btn;
      b.classList.toggle("active", on);
      b.setAttribute("aria-selected", String(on));
    });
    state.policyId = btn.dataset.policy;
    syncUrl();
    render();
  });

  document.getElementById("view-switcher").addEventListener("click", e => {
    const btn = e.target.closest("[data-view]");
    if (!btn) return;
    document.querySelectorAll("#view-switcher .mode-btn").forEach(b => b.classList.remove("active"));
    btn.classList.add("active");
    state.view = btn.dataset.view;
    state.mobileDetailOpen = false;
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

  document.getElementById("tier-select").addEventListener("change", e => { state.tier = e.target.value; render(); });
  document.getElementById("cat-select").addEventListener("change", e => { state.category = e.target.value; render(); });
  document.getElementById("status-select").addEventListener("change", e => { state.status = e.target.value; render(); });
  document.getElementById("diff-select").addEventListener("change", e => { state.compareDiff = e.target.value; render(); });
  document.getElementById("sort-select").addEventListener("change", e => { state.sort = e.target.value; render(); });
  document.getElementById("team-select").addEventListener("change", e => {
    state.teamSize = Number(e.target.value);
    syncUrl();
    render();
  });

  document.getElementById("reset-filters-inline").addEventListener("click", resetFilters);
  document.getElementById("reset-filters-btn").addEventListener("click", resetFilters);

  // Left directory clicks & keyboard focus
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

  // Timeline jump to directory detail
  document.getElementById("timeline-list").addEventListener("click", e => {
    const btn = e.target.closest("[data-jump]");
    if (!btn) return;
    state.view = "directory";
    state.selectedId = btn.dataset.jump;
    if (isMobileLayout()) state.mobileDetailOpen = true;
    document.querySelectorAll("#view-switcher .mode-btn").forEach(b => {
      b.classList.toggle("active", b.dataset.view === "directory");
    });
    syncUrl();
    render();
    const rowEl = document.querySelector(`.dir-item[data-select="${state.selectedId}"]`);
    if (rowEl) rowEl.scrollIntoView({ block: "center" });
  });

  // Mobile detail bar navigation
  document.getElementById("mobile-back-btn").addEventListener("click", () => {
    state.mobileDetailOpen = false;
    document.getElementById("detail-pane").classList.remove("is-mobile-open");
  });
  document.getElementById("mobile-prev-btn").addEventListener("click", () => stepSelection(-1));
  document.getElementById("mobile-next-btn").addEventListener("click", () => stepSelection(1));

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
