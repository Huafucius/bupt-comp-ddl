# BUPT CompDDL · 北京邮电大学本科生推免竞赛认定目录与日程看板

在线访问地址（GitHub Pages）：`https://huafucius.github.io/bupt-comp-ddl/`

本项目为面向北京邮电大学本科生的纯静态推免竞赛查询与日程工作台，采用“单赛事独立 JSON + 按需懒加载 Markdown 攻略 + 分学院政策目录”三层解耦架构，便于长期增量维护。

## 主要功能

1. **多学院口径切换与跨院对比**：完整收录计算机学院（2026 推免）、网络空间安全学院（现行修订版）与校级框架（《校发〔2021〕51号》），支持分学院截止时间联动（如大挑一轮计院 12:00 / 网安 20:00）及同标准自动合并展示。
2. **项目作品类与能力竞技类明确区分**：将 57 项赛事划分为“项目作品类”（可依托既有科研、大创或成熟项目转化打磨）、“能力竞技类”（个人考试或团队现场实操，依赖长期学科基础）及“双轨兼含”三类，支持一键展开直选。
3. **赛制人数上限约束的团队分值测算**：内置《校发〔2021〕51号》折算公式，自动锁定个人赛为 1 人并禁用超过赛制上限的人数选项（如美赛上限 3 人、CISCN 上限 4 人）。
4. **AI 推荐分级与按需深度攻略**：显式标注由 AI 综合评定的推荐分级与统一理由（仅供参考），并为含 `guides/<id>.md` 的赛事提供按需懒加载的深度备赛攻略渲染。
5. **月度里程碑排期**：按具体日期与阶段展示 2026 年 12 月至 2027 年 12 月全部关键节点，支持跳转目录详情并一键返回。

## 目录结构

```text
.
├── index.html                    # 主页面入口（纯静态，零构建依赖）
├── assets/
│   ├── style.css                 # 浅色与深色双主题统一色卡（WCAG AA 达标）
│   └── app.js                    # 全展开筛选、左列右详、分值测算、月度里程碑与攻略懒加载
├── data/
│   ├── meta.json                 # 全局元数据、学科方向与排序顺序
│   ├── competitions/             # 单赛事独立源文件（57 个小 JSON，便于协作与 Diff）
│   │   ├── ciscn.json
│   │   ├── challenge-cup-academic.json
│   │   └── ...
│   ├── competitions.json         # 由 scripts/build_data.py 合成的前端极速加载索引包
│   └── policies/                 # 学院与校级推免认定口径目录
│       ├── index.json
│       ├── scs_2026.json
│       ├── scss_2023.json
│       └── bupt_school_2021.json
├── guides/                       # 深度备赛攻略目录（Markdown，按需懒加载）
│   ├── README.md
│   ├── challenge-cup-academic.md
│   └── ciscn.md
└── scripts/
    ├── build_data.py             # 合成 data/competitions.json 并扫描 guides/*.md
    └── validate.py               # 源文件、合成索引、攻略与政策一致性全量校验
```

## 维护与更新流程

1. **编辑单个竞赛信息**：直接修改 `data/competitions/<id>.json`（无需打开大文件）。
2. **新增或完善深度备赛攻略**：在 `guides/<id>.md` 中编写标准 Markdown 攻略（支持标题、列表、表格、加粗、行内代码与链接）。
3. **一键合成并校验**：
   ```bash
   python3 scripts/build_data.py && python3 scripts/validate.py
   ```
4. 推送至 `main` 分支后，GitHub Pages 自动构建发布。

> 说明：本站信息依据公开文件与赛事官网整理，站内 AI 推荐内容仅供备赛规划参考。推免加分最终认定及具体报名要求以北京邮电大学教务部、所在学院当年正式通知及各竞赛主办方最新公告为准。
