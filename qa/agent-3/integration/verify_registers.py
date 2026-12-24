#!/usr/bin/env python3
"""Agent 3: Independent requirement, ownership, and scenario traceability validator.

Reads exact git refs (main, development/customer-platform, agent2/studio) without modifying
any branch or shared register. Writes machine-readable reports under qa/agent-3/reports/
and Agent 3 CSV audits under docs/agents/agent-3/.
"""
from __future__ import annotations

import csv
import io
import json
import subprocess
import sys
from collections import Counter
from datetime import datetime, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parents[3]
GIT_REPO = Path("/home/antigravity/Spidy092/shubhavele")

MAIN_REF = "main"
A1_REF = "origin/development/customer-platform"
A2_REF = "origin/agent2/studio"

CROSS_AGENT_IDS = {
    "REQ-025", "REQ-026", "REQ-027", "REQ-035", "REQ-036", "REQ-037", "REQ-038", "REQ-039",
    "REQ-058", "REQ-059", "REQ-060", "REQ-061", "REQ-062", "REQ-063", "REQ-064", "REQ-065",
    "REQ-077", "REQ-091", "REQ-102", "REQ-104", "REQ-105", "REQ-115", "REQ-116", "REQ-117",
    "REQ-118", "REQ-123", "REQ-124", "REQ-126", "REQ-127",
    "DEV-15", "DEV-27", "DEV-28", "DEV-29", "DEV-30",
}


def git_show(repo: Path, ref: str, path: str) -> str:
    return subprocess.check_output(["git", "-C", str(repo), "show", f"{ref}:{path}"], text=True)


def git_sha(repo: Path, ref: str) -> str:
    return subprocess.check_output(["git", "-C", str(repo), "rev-parse", ref], text=True).strip()


def git_csv(repo: Path, ref: str, path: str) -> list[dict[str, str]]:
    text = git_show(repo, ref, path).lstrip("\ufeff")
    return list(csv.DictReader(io.StringIO(text)))


def git_file_exists(repo: Path, ref: str, path: str) -> bool:
    res = subprocess.run(
        ["git", "-C", str(repo), "cat-file", "-e", f"{ref}:{path}"],
        capture_output=True,
    )
    return res.returncode == 0


def classify_scenario_requirements(sc: dict[str, str]) -> list[str]:
    text = (sc["exercise"] + " " + sc["expected"]).lower()
    needs = ["source_inspection"]
    if any(k in text for k in ("browser", "tab", "reload", "mobile", "screen", "drag", "focus", "keyboard", "offline", "layout")):
        needs.append("browser_test")
    if any(k in text for k in ("worker", "api", "migration", "backup", "restore", "webhook", "queue", "idempot", "retry", "d1", "r2")):
        needs.append("integration_test")
    if any(k in text for k in ("hosted", "staging", "domain", "tls", "dns", "custom domain", "cloudflare")):
        needs.append("hosted_environment")
    if any(k in text for k in ("camera", "sd card", "tether", "venue", "laptop", "hardware", "firmware", "phone", "qr")):
        needs.append("physical_device_or_hardware")
    if any(k in text for k in ("cashfree", "payment", "refund", "invoice", "gst", "price", "merchant", "biometric", "consent", "policy", "legal", "retention")):
        needs.append("policy_or_commercial_authorization")
    if any(k in text for k in ("kannada", "fluent", "visual", "print", "cmyk", "independent review")):
        needs.append("independent_human_review")
    if len(needs) == 1:
        needs.append("unit_or_integration_test")
    return needs


def main() -> int:
    repo = Path(sys.argv[1]) if len(sys.argv) > 1 else GIT_REPO
    main_sha = git_sha(repo, MAIN_REF)
    a1_sha = git_sha(repo, A1_REF)
    a2_sha = git_sha(repo, A2_REF)

    backlog = git_csv(repo, MAIN_REF, "docs/phase0/baseline/Backlog-v3.csv")
    work_a1 = git_csv(repo, A1_REF, "docs/phase0/registers/work.csv")
    queue_a2 = git_csv(repo, A2_REF, "studio-source/agent-2/queue.csv")
    scenarios = git_csv(repo, MAIN_REF, "docs/phase0/registers/scenarios.csv")
    execution_a1 = git_csv(repo, A1_REF, "docs/phase0/registers/execution.csv")
    defects_a1 = git_csv(repo, A1_REF, "docs/phase0/registers/defects.csv")
    decisions = git_csv(repo, MAIN_REF, "docs/phase0/registers/decisions.csv")

    expected_ids = (
        [f"REQ-{i:03d}" for i in range(1, 128)]
        + [f"LIVE-{i:02d}" for i in range(1, 15)]
        + [f"DEV-{i:02d}" for i in range(1, 31)]
    )
    expected_set = set(expected_ids)

    backlog_map = {r["id"]: r for r in backlog}
    a1_map = {r["id"]: r for r in work_a1}
    a2_map = {r["id"]: r for r in queue_a2}
    exec_map = {r["scenario"]: r for r in execution_a1}

    # Integrity checks
    issues: list[dict[str, str]] = []
    for label, ids in [("Backlog-v3.csv", [r["id"] for r in backlog]), ("work.csv", [r["id"] for r in work_a1])]:
        dupes = [k for k, v in Counter(ids).items() if v > 1]
        missing = sorted(expected_set - set(ids))
        extra = sorted(set(ids) - expected_set)
        if dupes:
            issues.append({"kind": "duplicate_ids", "source": label, "detail": ";".join(dupes)})
        if missing:
            issues.append({"kind": "missing_ids", "source": label, "detail": ";".join(missing)})
        if extra:
            issues.append({"kind": "extra_ids", "source": label, "detail": ";".join(extra)})

    # Ownership check
    a1_owned = {r["id"] for r in work_a1 if r["assigned"] == "Agent 1"}
    a2_owned_in_a1 = {r["id"] for r in work_a1 if r["assigned"] == "Agent 2"}
    a2_queue_ids = set(a2_map.keys())
    ownership_mismatch = sorted(a2_owned_in_a1 ^ a2_queue_ids)
    if ownership_mismatch:
        issues.append({"kind": "ownership_mismatch", "source": "work.csv vs queue.csv", "detail": ";".join(ownership_mismatch)})

    # Check status drift between A1 work.csv and A2 queue.csv
    drift_rows = []
    for rid in sorted(a2_queue_ids & set(a1_map.keys())):
        w, q = a1_map[rid], a2_map[rid]
        if w["local_implementation"] != q["local_implementation"] or w["delivery_state"] != q["delivery_state"]:
            drift_rows.append({
                "id": rid,
                "a1_impl": w["local_implementation"],
                "a2_impl": q["local_implementation"],
                "a1_delivery": w["delivery_state"],
                "a2_delivery": q["delivery_state"],
            })

    # Check defect owner drift
    defect_owner_drift = []
    for d in defects_a1:
        aff = [x.strip() for x in d["affected_ids"].split(";") if x.strip() in a1_map]
        owners = sorted({a1_map[x]["assigned"] for x in aff})
        if d["owner"] in ("Agent 1", "Agent 2") and owners and d["owner"] not in owners:
            defect_owner_drift.append({
                "defect_id": d["id"],
                "defect_owner": d["owner"],
                "affected_ids": d["affected_ids"],
                "current_requirement_owners": ";".join(owners),
                "status": d["status"],
            })

    # Check tickets exist on main
    missing_tickets = [rid for rid in expected_ids if not git_file_exists(repo, MAIN_REF, f"docs/phase0/tickets/{rid}.md")]
    if missing_tickets:
        issues.append({"kind": "missing_tickets", "source": "docs/phase0/tickets", "detail": ";".join(missing_tickets)})

    # Build 171-row verification matrix
    ver_rows = []
    sc_by_req: dict[str, list[str]] = {rid: [] for rid in expected_ids}
    for s in scenarios:
        for rid in s["requirements"].split(";"):
            rid = rid.strip()
            if rid in sc_by_req:
                sc_by_req[rid].append(s["id"])

    for rid in expected_ids:
        b = backlog_map[rid]
        w = a1_map[rid]
        q = a2_map.get(rid)
        linked_sc = sc_by_req.get(rid, [])
        passed_sc = [sid for sid in linked_sc if exec_map.get(sid, {}).get("result") == "Passed"]
        src_ref = a2_sha if q else a1_sha
        impl_files = w.get("implementation_commit", "") or (q.get("revision", "") if q else "")
        has_frontend = "yes" if (q and q.get("frontend", "").strip() not in ("", "None", "none", "No")) else ("check_customer_app" if rid.startswith(("REQ-00", "REQ-01", "REQ-02", "REQ-03", "REQ-08")) else "unknown")
        has_backend = "yes" if (q and q.get("backend", "").strip() not in ("", "None", "none", "No")) else ("partial" if w["local_implementation"] == "Partial" else "pending")
        has_browser = "local_evidence" if (q and q.get("browser_evidence", "").strip() not in ("", "None", "none", "No")) else ("linked" if passed_sc else "not_run_independently")
        a3_state = "Blocked" if w["delivery_state"] in ("Blocked", "Awaiting owner decision") else (
            "Local partial" if w["local_implementation"] == "Partial" else "Not started"
        )
        ver_rows.append({
            "requirement_id": rid,
            "epic": b["epic"],
            "priority": b["priority"],
            "primary_developer": w["assigned"],
            "previous_assignee": w.get("previous_assignee", ""),
            "cross_agent_interface": "yes" if rid in CROSS_AGENT_IDS else "no",
            "requirement_description": b["requirement"],
            "acceptance_criterion": b["acceptance_criterion"],
            "source_revision": src_ref[:10],
            "a1_local_implementation": w["local_implementation"],
            "a1_delivery_state": w["delivery_state"],
            "a2_local_implementation": q["local_implementation"] if q else "",
            "a2_delivery_state": q["delivery_state"] if q else "",
            "a1_a2_drift": "yes" if any(d["id"] == rid for d in drift_rows) else "no",
            "decision_dependencies": b["decision_dependency"],
            "linked_scenarios": ";".join(linked_sc),
            "register_passed_scenarios": ";".join(passed_sc),
            "relevant_evidence_path": w["evidence"],
            "implementation_commit_ref": impl_files,
            "frontend_evidence": has_frontend,
            "backend_evidence": has_backend,
            "browser_evidence": has_browser,
            "hosted_test_evidence": "none",
            "physical_device_evidence": "n/a" if not rid.startswith("LIVE-") else "none",
            "remaining_gaps": w["next_action"],
            "verification_state": a3_state,
            "next_verification_action": "Verify in Agent 3 local integration suite" if w["local_implementation"] == "Partial" else "Await implementation/decision",
        })

    # Build 129-row scenarios audit
    sc_rows = []
    for s in scenarios:
        ex = exec_map[s["id"]]
        needs = classify_scenario_requirements(s)
        sc_rows.append({
            "scenario_id": s["id"],
            "scope": s["scope"],
            "requirements": s["requirements"],
            "register_result": ex["result"],
            "register_build": ex["build"],
            "register_evidence": ex["evidence"],
            "exercise": s["exercise"],
            "expected": s["expected"],
            "required_verification_modes": ";".join(needs),
            "a3_verification_state": "Local partial" if ex["result"] == "Passed" else "Not started",
            "remaining_gap": "Needs independent Agent 3 re-execution at current integrated commit" if ex["result"] == "Passed" else "Not yet executed in central execution register",
        })

    # Write outputs
    out_docs = ROOT / "docs" / "agents" / "agent-3"
    out_reports = ROOT / "qa" / "agent-3" / "reports"
    out_docs.mkdir(parents=True, exist_ok=True)
    out_reports.mkdir(parents=True, exist_ok=True)

    with (out_docs / "verification.csv").open("w", newline="", encoding="utf-8") as f:
        writer = csv.DictWriter(f, fieldnames=list(ver_rows[0].keys()))
        writer.writeheader()
        writer.writerows(ver_rows)

    with (out_docs / "scenarios-audit.csv").open("w", newline="", encoding="utf-8") as f:
        writer = csv.DictWriter(f, fieldnames=list(sc_rows[0].keys()))
        writer.writeheader()
        writer.writerows(sc_rows)

    summary = {
        "generated_at": datetime.now(timezone.utc).isoformat(),
        "refs": {
            "main": main_sha,
            "agent1_development_customer_platform": a1_sha,
            "agent2_studio": a2_sha,
        },
        "totals": {
            "requirements_expected": 171,
            "requirements_in_backlog": len(backlog),
            "requirements_in_a1_work": len(work_a1),
            "agent1_assigned": len(a1_owned),
            "agent2_assigned_in_a1": len(a2_owned_in_a1),
            "agent2_in_queue": len(a2_queue_ids),
            "cross_agent_focus_ids": len(CROSS_AGENT_IDS),
            "scenarios_total": len(scenarios),
            "scenarios_passed_in_register": sum(1 for r in execution_a1 if r["result"] == "Passed"),
            "scenarios_not_run_in_register": sum(1 for r in execution_a1 if r["result"] == "Not run"),
            "decisions_total": len(decisions),
            "decisions_open": sum(1 for d in decisions if "Open" in d["status_or_owner"]),
            "tickets_missing": len(missing_tickets),
        },
        "a1_work_counts": {
            "local_implementation": dict(Counter(r["local_implementation"] for r in work_a1)),
            "delivery_state": dict(Counter(r["delivery_state"] for r in work_a1)),
            "state": dict(Counter(r["state"] for r in work_a1)),
        },
        "a2_queue_counts": {
            "local_implementation": dict(Counter(r["local_implementation"] for r in queue_a2)),
            "delivery_state": dict(Counter(r["delivery_state"] for r in queue_a2)),
            "acceptance": dict(Counter(r["acceptance"] for r in queue_a2)),
        },
        "integrity_issues": issues,
        "a1_a2_status_drift_count": len(drift_rows),
        "a1_a2_status_drift": drift_rows,
        "defect_owner_drift": defect_owner_drift,
    }
    (out_reports / "traceability-summary.json").write_text(json.dumps(summary, indent=2) + "\n", encoding="utf-8")
    print(json.dumps({
        "totals": summary["totals"],
        "integrity_issues": issues,
        "a1_a2_status_drift_count": len(drift_rows),
        "defect_owner_drift": defect_owner_drift,
    }, indent=2))
    return 1 if issues else 0


if __name__ == "__main__":
    raise SystemExit(main())
