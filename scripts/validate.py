#!/usr/bin/env python3
"""Validate BUPT CompDDL JSON data integrity before publishing."""
from __future__ import annotations

import datetime as dt
import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
DATA = ROOT / "data"

VALID_TIERS = {"S", "A+", "A", "B+", "B"}
VALID_STATUSES = {"confirmed", "estimated", "closed-season", "inactive"}
VALID_DIFFICULTIES = {"低", "中", "高", "极高"}
VALID_COMPETE_MODES = {"project", "skill", "dual"}
VALID_AI_RECOMMEND = {
    "AI 重点推荐",
    "AI 常规推荐",
    "AI 专项选报",
    "AI 谨慎申报",
    "已停办",
}
VALID_MILESTONE_STATUSES = {"confirmed", "estimated", "past"}
REQUIRED_COMP_FIELDS = {
    "id",
    "name",
    "shortName",
    "category",
    "teamType",
    "competeMode",
    "maxTeamSize",
    "teamSize",
    "website",
    "oneLiner",
    "difficulty",
    "aiRecommend",
    "aiReason",
    "recommendedGrades",
    "milestones",
    "pitfalls",
    "mentorAdvice",
    "buptChannel",
    "deliverable",
    "dateStatus",
    "nextDeadline",
    "nextDeadlineLabel",
    "timeline2027",
    "months",
    "lastVerified",
}


def main() -> int:
    errors: list[str] = []

    raw_text = (DATA / "competitions.json").read_text(encoding="utf-8")
    if "—" in raw_text:
        errors.append("competitions.json contains forbidden em dash (—)")

    # Verify split source directory stays in sync with compiled bundle
    comp_dir = DATA / "competitions"
    if not (DATA / "meta.json").is_file() or not comp_dir.is_dir():
        errors.append("Missing split source files: data/meta.json or data/competitions/")
    else:
        src_files = sorted(comp_dir.glob("*.json"))
        if len(src_files) != len(json.loads(raw_text)["competitions"]):
            errors.append(
                f"data/competitions/*.json count ({len(src_files)}) != compiled bundle count"
            )
        for sf in src_files:
            stxt = sf.read_text(encoding="utf-8")
            if "—" in stxt:
                errors.append(f"{sf.name}: contains forbidden em dash (—)")
            sdoc = json.loads(stxt)
            if sdoc.get("id") != sf.stem:
                errors.append(f"{sf.name}: id={sdoc.get('id')} != filename stem")

    guides_dir = ROOT / "guides"
    if guides_dir.is_dir():
        for gf in sorted(guides_dir.glob("*.md")):
            if gf.name == "README.md":
                continue
            gtxt = gf.read_text(encoding="utf-8")
            if "—" in gtxt:
                errors.append(f"guides/{gf.name}: contains forbidden em dash (—)")

    comp_doc = json.loads(raw_text)
    cats = {c["id"] for c in comp_doc["meta"]["categories"]}
    comps = comp_doc["competitions"]

    if comp_doc["meta"]["totalCompetitions"] != len(comps):
        errors.append(
            f"meta.totalCompetitions={comp_doc['meta']['totalCompetitions']} != actual {len(comps)}"
        )

    comp_ids: set[str] = set()
    for c in comps:
        cid = c.get("id", "<missing>")
        if cid in comp_ids:
            errors.append(f"Duplicate competition id: {cid}")
        comp_ids.add(cid)

        missing = REQUIRED_COMP_FIELDS - set(c.keys())
        if missing:
            errors.append(f"{cid}: missing fields {sorted(missing)}")

        if c.get("category") not in cats:
            errors.append(f"{cid}: unknown category {c.get('category')}")
        if c.get("dateStatus") not in VALID_STATUSES:
            errors.append(f"{cid}: invalid dateStatus {c.get('dateStatus')}")
        if c.get("difficulty") not in VALID_DIFFICULTIES:
            errors.append(f"{cid}: invalid difficulty {c.get('difficulty')}")
        if c.get("competeMode") not in VALID_COMPETE_MODES:
            errors.append(f"{cid}: invalid competeMode {c.get('competeMode')}")
        mts = c.get("maxTeamSize")
        if not isinstance(mts, int) or not (1 <= mts <= 6):
            errors.append(f"{cid}: invalid maxTeamSize {mts}")
        if c.get("teamType") == "individual" and mts != 1:
            errors.append(f"{cid}: individual competition must have maxTeamSize=1")
        if c.get("aiRecommend") not in VALID_AI_RECOMMEND:
            errors.append(f"{cid}: invalid aiRecommend {c.get('aiRecommend')}")
        if c.get("dateStatus") == "inactive" and c.get("aiRecommend") != "已停办":
            errors.append(f"{cid}: inactive competition must have aiRecommend='已停办'")
        web = str(c.get("website", ""))
        if c.get("dateStatus") == "inactive":
            if web and not web.startswith(("http://", "https://")):
                errors.append(f"{cid}: invalid inactive website URL {web}")
        elif not web.startswith(("http://", "https://")):
            errors.append(f"{cid}: invalid website URL {web}")
        try:
            dt.datetime.fromisoformat(c["nextDeadline"])
        except Exception as exc:
            errors.append(f"{cid}: invalid ISO nextDeadline {c.get('nextDeadline')}: {exc}")

        milestones = c.get("milestones")
        if not isinstance(milestones, list) or not (2 <= len(milestones) <= 6):
            errors.append(f"{cid}: milestones must be a list of 2-6 items")
        else:
            for idx_m, m in enumerate(milestones):
                if not isinstance(m, dict) or not m.get("stage") or not m.get("time"):
                    errors.append(f"{cid}: milestones[{idx_m}] invalid object")
                elif m.get("status") not in VALID_MILESTONE_STATUSES:
                    errors.append(f"{cid}: milestones[{idx_m}] invalid status {m.get('status')}")

        pitfalls = c.get("pitfalls")
        if not isinstance(pitfalls, list) or len(pitfalls) < 2:
            errors.append(f"{cid}: pitfalls must be a list of >=2 warnings")

        for field in ("oneLiner", "aiReason", "mentorAdvice"):
            if not str(c.get(field, "")).strip():
                errors.append(f"{cid}: empty {field}")

    idx = json.loads((DATA / "policies/index.json").read_text(encoding="utf-8"))
    policy_ids = set()
    for pmeta in idx["policies"]:
        pid = pmeta["id"]
        policy_ids.add(pid)
        pfile = ROOT / pmeta["file"]
        if not pfile.exists():
            errors.append(f"Missing policy file: {pmeta['file']}")
            continue
        pdoc = json.loads(pfile.read_text(encoding="utf-8"))
        for cid, entry in pdoc.get("entries", {}).items():
            if cid not in comp_ids:
                errors.append(f"Policy {pid} references unknown competition id: {cid}")
            if entry.get("highestTier") not in VALID_TIERS:
                errors.append(f"Policy {pid}/{cid}: invalid highestTier {entry.get('highestTier')}")
            for t in entry.get("tiers", []):
                if t.get("tier") not in VALID_TIERS:
                    errors.append(f"Policy {pid}/{cid}: invalid tier {t.get('tier')}")

    if idx.get("defaultPolicy") not in policy_ids:
        errors.append(f"defaultPolicy {idx.get('defaultPolicy')} not in policies/index.json")

    if errors:
        print(f"VALIDATION FAILED ({len(errors)} errors):", file=sys.stderr)
        for e in errors:
            print("  -", e, file=sys.stderr)
        return 1

    print(
        f"OK: {len(comps)} competitions, {len(policy_ids)} policies validated cleanly."
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
