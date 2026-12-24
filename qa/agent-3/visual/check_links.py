#!/usr/bin/env python3
"""Agent 3: Built-site internal navigation and broken local asset checker."""
from __future__ import annotations

import json
import re
import sys
from datetime import datetime, timezone
from pathlib import Path
from urllib.parse import unquote, urlparse

INT_ROOT = Path(sys.argv[1]) if len(sys.argv) > 1 else Path("/home/antigravity/Spidy092/shubhavele-integration")
DIST = INT_ROOT / "dist"
REPORT_OUT = Path(__file__).resolve().parents[1] / "reports" / "internal-links-report.json"

ATTR_RE = re.compile(r'\b(?:href|src)=["\']([^"\'#]+)["\']', re.I)


def target_exists(url_path: str) -> bool:
    clean = unquote(url_path.split("?")[0])
    if not clean or clean.startswith("/api/"):
        return True
    if not clean.startswith("/"):
        return True
    candidate = DIST / clean.lstrip("/")
    if candidate.is_file():
        return True
    if (candidate / "index.html").is_file():
        return True
    return False


def main() -> int:
    html_files = sorted(DIST.rglob("*.html"))
    checked = 0
    broken: list[dict[str, str]] = []
    for hf in html_files:
        rel_page = "/" + str(hf.relative_to(DIST)).replace("\\", "/")
        text = hf.read_text(encoding="utf-8", errors="ignore")
        for m in ATTR_RE.finditer(text):
            raw = m.group(1).strip()
            if raw.startswith(("http://", "https://", "mailto:", "tel:", "data:", "javascript:", "blob:")):
                continue
            if raw.startswith("//"):
                continue
            parsed = urlparse(raw)
            if not parsed.path.startswith("/"):
                continue
            # /app/studio.css, /app/app.js etc. check exact dist path
            checked += 1
            if not target_exists(parsed.path):
                broken.append({"page": rel_page, "target": raw})

    unique_broken = sorted({(b["page"], b["target"]) for b in broken})
    report = {
        "generated_at": datetime.now(timezone.utc).isoformat(),
        "dist": str(DIST),
        "pages_scanned": len(html_files),
        "links_checked": checked,
        "broken_count": len(unique_broken),
        "broken": [{"page": p, "target": t} for p, t in unique_broken[:50]],
    }
    REPORT_OUT.parent.mkdir(parents=True, exist_ok=True)
    REPORT_OUT.write_text(json.dumps(report, indent=2) + "\n", encoding="utf-8")
    print(json.dumps({k: report[k] for k in ("pages_scanned", "links_checked", "broken_count")}, indent=2))
    for p, t in unique_broken[:20]:
        print(f"  BROKEN: {p} -> {t}")
    return 1 if unique_broken else 0


if __name__ == "__main__":
    raise SystemExit(main())
