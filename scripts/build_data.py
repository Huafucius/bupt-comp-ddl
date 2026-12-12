#!/usr/bin/env python3
"""Compile per-competition source files into runtime data/competitions.json bundle."""
from __future__ import annotations

import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
DATA = ROOT / "data"
COMP_DIR = DATA / "competitions"
GUIDES_DIR = ROOT / "guides"


def build() -> int:
    meta = json.loads((DATA / "meta.json").read_text(encoding="utf-8"))
    order: list[str] = meta.get("order", [])
    files = {p.stem: p for p in sorted(COMP_DIR.glob("*.json"))}

    missing_files = [cid for cid in order if cid not in files]
    if missing_files:
        print(f"ERROR: meta.json order references missing files: {missing_files}", file=sys.stderr)
        return 1

    ordered_ids = list(order) + [cid for cid in sorted(files) if cid not in set(order)]
    competitions = []
    guide_count = 0
    for cid in ordered_ids:
        item = json.loads(files[cid].read_text(encoding="utf-8"))
        if item.get("id") != cid:
            print(f"ERROR: {files[cid].name} id={item.get('id')} != filename {cid}", file=sys.stderr)
            return 1
        has_guide = (GUIDES_DIR / f"{cid}.md").is_file()
        item["hasGuide"] = has_guide
        if has_guide:
            guide_count += 1
        competitions.append(item)

    bundle_meta = {k: v for k, v in meta.items() if k != "order"}
    bundle_meta["totalCompetitions"] = len(competitions)
    bundle_meta["guidesAvailable"] = guide_count

    bundle = {
        "meta": bundle_meta,
        "competitions": competitions,
    }
    out_path = DATA / "competitions.json"
    out_path.write_text(json.dumps(bundle, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(f"Built {out_path.relative_to(ROOT)}: {len(competitions)} competitions ({guide_count} with guides).")
    return 0


if __name__ == "__main__":
    raise SystemExit(build())
