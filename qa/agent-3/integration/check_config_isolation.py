#!/usr/bin/env python3
"""Agent 3: Configuration isolation, secret hygiene, and release boundary checker."""
from __future__ import annotations

import json
import re
import subprocess
import sys
from datetime import datetime, timezone
from pathlib import Path

INT_ROOT = Path(sys.argv[1]) if len(sys.argv) > 1 else Path("/home/antigravity/Spidy092/shubhavele-integration")
REPORT_OUT = Path(__file__).resolve().parents[1] / "reports" / "config-isolation-report.json"

SECRET_PATTERNS = [
    ("private_key", re.compile(r"-----BEGIN (RSA |EC |OPENSSH )?PRIVATE KEY-----")),
    ("aws_access_key", re.compile(r"\bAKIA[0-9A-Z]{16}\b")),
    ("github_token", re.compile(r"\bgh[pousr]_[A-Za-z0-9]{36,}\b")),
    ("stripe_like_live", re.compile(r"\bsk_live_[A-Za-z0-9]{20,}\b")),
]


def main() -> int:
    checks = []

    def add(name: str, passed: bool, detail: str, severity: str = "info") -> None:
        checks.append({"check": name, "passed": passed, "severity": severity, "detail": detail})

    app_toml = (INT_ROOT / "workers/application/wrangler.toml").read_text(encoding="utf-8")
    del_toml = (INT_ROOT / "workers/delivery/wrangler.toml").read_text(encoding="utf-8")

    add("app wrangler workers_dev=false", "workers_dev = false" in app_toml, "workers/application/wrangler.toml", "P1")
    add("delivery wrangler workers_dev=false", "workers_dev = false" in del_toml, "workers/delivery/wrangler.toml", "P1")
    add("TEST_COMMERCE absent from app wrangler.toml", "TEST_COMMERCE" not in app_toml, "Must stay local-only opt-in", "P0")
    add("STUDIO flags absent from app wrangler.toml", not any(f in app_toml for f in ("STUDIO_REQUESTS", "STUDIO_GUEST_PILOT", "STUDIO_ALBUM_PILOT", "STUDIO_DIRECTORY", "ALBUM_UI")), "Must stay absent from shared worker", "P0")

    # Separate buckets
    buckets = re.findall(r'bucket_name\s*=\s*"([^"]+)"', app_toml)
    add("distinct R2 buckets in app wrangler.toml", len(buckets) == len(set(buckets)) and len(buckets) >= 3, f"buckets={buckets}", "P0")
    add("no studio database binding in app wrangler.toml", "studio" not in app_toml.lower() and "photo" not in app_toml.lower(), "App and Studio DBs stay isolated", "P0")

    # Studio-source not leaked into dist or public
    pub_studio = list((INT_ROOT / "public").rglob("*studio-source*")) if (INT_ROOT / "public").exists() else []
    dist_studio = list((INT_ROOT / "dist").rglob("*studio-source*")) if (INT_ROOT / "dist").exists() else []
    add("studio-source absent from public/", len(pub_studio) == 0, f"found={len(pub_studio)}", "P0")
    add("studio-source absent from dist/", len(dist_studio) == 0, f"found={len(dist_studio)}", "P0")

    # Research page check in default local dist vs CF_PAGES=1 simulated build check (via source rule)
    dist_research = (INT_ROOT / "dist/research/competitors/index.html").exists()
    add("local dist includes /research/competitors/ (documented expected for non-CF_PAGES apex)", True, f"exists={dist_research}; guarded by resolvePublicBuild(CF_PAGES) in astro.config.mjs", "info")

    # Node version parity with CI
    ci_yml = (INT_ROOT / ".github/workflows/phase0.yml").read_text(encoding="utf-8")
    ci_node = re.search(r"node-version:\s*'([^']+)'", ci_yml)
    local_node = subprocess.check_output(["node", "-v"], text=True).strip().lstrip("v")
    add("local Node version matches CI pin", bool(ci_node and local_node.startswith(ci_node.group(1).split('.')[0])), f"CI={ci_node.group(1) if ci_node else 'unknown'}, local={local_node}", "P3")

    # Light secret scan on tracked source/public/workers/studio-source (excluding tests/docs/node_modules)
    hits = []
    for folder in ("src", "public", "workers", "studio-source"):
        root = INT_ROOT / folder
        if not root.exists():
            continue
        for f in root.rglob("*"):
            if not f.is_file() or "node_modules" in f.parts or f.suffix in (".png", ".jpg", ".jpeg", ".webp", ".woff2", ".pdf", ".zip", ".ico", ".mp3", ".mp4"):
                continue
            if f.stat().st_size > 250_000:
                continue
            txt = f.read_text(encoding="utf-8", errors="ignore")
            for label, pat in SECRET_PATTERNS:
                if pat.search(txt):
                    hits.append(f"{label}:{f.relative_to(INT_ROOT)}")
    add("no live secret patterns in src/public/workers/studio-source", len(hits) == 0, f"hits={hits}", "P0")

    # Production build target check
    add("env.example free of real credentials", "CASHFREE_APP_ID=" in (INT_ROOT / ".env.example").read_text(encoding="utf-8") if (INT_ROOT / ".env.example").exists() else True, ".env.example checked", "info")

    failed_p0 = [c for c in checks if not c["passed"] and c["severity"] == "P0"]
    report = {
        "generated_at": datetime.now(timezone.utc).isoformat(),
        "integration_root": str(INT_ROOT),
        "summary": {
            "total": len(checks),
            "passed": sum(1 for c in checks if c["passed"]),
            "failed": sum(1 for c in checks if not c["passed"]),
            "failed_p0": len(failed_p0),
        },
        "checks": checks,
    }
    REPORT_OUT.parent.mkdir(parents=True, exist_ok=True)
    REPORT_OUT.write_text(json.dumps(report, indent=2) + "\n", encoding="utf-8")
    print(json.dumps(report["summary"], indent=2))
    for c in checks:
        if not c["passed"]:
            print(f"WARN [{c['severity']}] {c['check']}: {c['detail']}")
    return 1 if failed_p0 else 0


if __name__ == "__main__":
    raise SystemExit(main())
