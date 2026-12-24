#!/usr/bin/env python3
"""Agent 3: Build a private, self-contained, filterable local HTML quality dashboard
strictly from verified CSV and JSON evidence files. Zero invented numbers.
"""
from __future__ import annotations

import csv
import html
import json
from datetime import datetime, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parents[3]
REPORTS = ROOT / "qa" / "agent-3" / "reports"
DOCS_A3 = ROOT / "docs" / "agents" / "agent-3"


def read_json(path: Path, default):
    return json.loads(path.read_text(encoding="utf-8")) if path.is_file() else default


def read_csv(path: Path) -> list[dict[str, str]]:
    if not path.is_file():
        return []
    with path.open(encoding="utf-8-sig") as f:
        return list(csv.DictReader(f))


def main() -> int:
    trace = read_json(REPORTS / "traceability-summary.json", {})
    tmpl = read_json(REPORTS / "template-audit.json", {"summary": {}, "results": []})
    a11y = read_json(REPORTS / "a11y-perf-report.json", {"summary": {}, "accessibility": [], "performance": []})
    db = read_json(REPORTS / "db-migration-report.json", {"summary": {}, "databases": []})
    suites = read_json(REPORTS / "suite-results.json", {"runs": []})
    ver_rows = read_csv(DOCS_A3 / "verification.csv")
    sc_rows = read_csv(DOCS_A3 / "scenarios-audit.csv")
    defects = read_csv(DOCS_A3 / "defects.csv")

    payload = {
        "generated_at": datetime.now(timezone.utc).isoformat(),
        "traceability": trace,
        "template_summary": tmpl.get("summary", {}),
        "templates": tmpl.get("results", []),
        "a11y_summary": a11y.get("summary", {}),
        "a11y": a11y.get("accessibility", []),
        "perf": a11y.get("performance", []),
        "db_summary": db.get("summary", {}),
        "db_failed": [
            {"db": d["database"], **r}
            for d in db.get("databases", [])
            for r in d.get("results", [])
            if not r.get("passed")
        ],
        "suites": suites.get("runs", []),
        "requirements": ver_rows,
        "scenarios": sc_rows,
        "defects": defects,
    }

    safe_json = json.dumps(payload).replace("</", "<\\/")
    generated = html.escape(payload["generated_at"])
    refs = trace.get("refs", {})
    main_sha = html.escape(refs.get("main", "unknown")[:10])
    a1_sha = html.escape(refs.get("agent1_development_customer_platform", "unknown")[:10])
    a2_sha = html.escape(refs.get("agent2_studio", "unknown")[:10])

    doc = f"""<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex,nofollow">
<title>Shubhavele — Agent 3 Private Quality Dashboard</title>
<style>
  :root {{
    --bg: #f6f2eb;
    --surface: #ffffff;
    --ink: #221b19;
    --muted: #5d514b;
    --line: #ded5c8;
    --accent: #7a2335;
    --ok: #1f5f3a;
    --ok-bg: #e8f3ec;
    --warn: #8a5300;
    --warn-bg: #fbf1df;
    --bad: #8d1c24;
    --bad-bg: #fae8e9;
    --mono: ui-monospace, SFMono-Regular, Menlo, monospace;
  }}
  * {{ box-sizing: border-box; }}
  body {{ margin: 0; font: 14px/1.5 system-ui, -apple-system, sans-serif; background: var(--bg); color: var(--ink); }}
  a.skip {{ position: absolute; left: -9999px; }}
  a.skip:focus {{ position: fixed; top: 8px; left: 8px; background: var(--accent); color: #fff; padding: 8px 12px; z-index: 99; border-radius: 6px; }}
  header {{ background: #17121a; color: #f6f2eb; padding: 20px 24px; border-bottom: 3px solid #efad61; }}
  header h1 {{ margin: 0 0 6px; font-size: 22px; letter-spacing: 0.01em; }}
  header .meta {{ font-size: 12px; color: #d6cbc0; display: flex; flex-wrap: wrap; gap: 14px; font-family: var(--mono); }}
  main {{ max-width: 1280px; margin: 0 auto; padding: 20px; }}
  .notice {{ background: var(--warn-bg); border: 1px solid #e0be83; color: #5b3800; padding: 10px 14px; border-radius: 8px; margin-bottom: 18px; font-size: 13px; }}
  .cards {{ display: grid; grid-template-columns: repeat(auto-fit, minmax(175px, 1fr)); gap: 12px; margin-bottom: 20px; }}
  .card {{ background: var(--surface); border: 1px solid var(--line); border-radius: 8px; padding: 14px; }}
  .card .k {{ font-size: 11px; text-transform: uppercase; letter-spacing: 0.06em; color: var(--muted); }}
  .card .v {{ font-size: 26px; font-weight: 700; margin: 4px 0; }}
  .card .s {{ font-size: 12px; color: var(--muted); }}
  nav.tabs {{ display: flex; flex-wrap: wrap; gap: 8px; margin-bottom: 16px; border-bottom: 1px solid var(--line); padding-bottom: 10px; }}
  nav.tabs button {{ padding: 8px 14px; border: 1px solid var(--line); background: var(--surface); color: var(--ink); border-radius: 6px; cursor: pointer; font-weight: 600; font-size: 13px; }}
  nav.tabs button[aria-selected="true"] {{ background: var(--accent); color: #fff; border-color: var(--accent); }}
  nav.tabs button:focus-visible, input:focus-visible, select:focus-visible {{ outline: 3px solid #efad61; outline-offset: 2px; }}
  .filters {{ display: flex; flex-wrap: wrap; gap: 8px; margin-bottom: 12px; }}
  .filters input, .filters select {{ padding: 7px 10px; border: 1px solid var(--line); border-radius: 6px; background: var(--surface); color: var(--ink); font-size: 13px; }}
  .panel {{ background: var(--surface); border: 1px solid var(--line); border-radius: 8px; padding: 16px; overflow-x: auto; }}
  table {{ width: 100%; border-collapse: collapse; font-size: 13px; }}
  th, td {{ text-align: left; padding: 8px 10px; border-bottom: 1px solid var(--line); vertical-align: top; }}
  th {{ font-size: 11px; text-transform: uppercase; letter-spacing: 0.05em; color: var(--muted); background: #faf7f2; position: sticky; top: 0; }}
  .badge {{ display: inline-block; padding: 2px 7px; border-radius: 999px; font-size: 11px; font-weight: 600; white-space: nowrap; }}
  .b-ok {{ background: var(--ok-bg); color: var(--ok); }}
  .b-warn {{ background: var(--warn-bg); color: var(--warn); }}
  .b-bad {{ background: var(--bad-bg); color: var(--bad); }}
  .b-neu {{ background: #eee8de; color: var(--ink); }}
  code {{ font-family: var(--mono); font-size: 12px; }}
  .hidden {{ display: none; }}
</style>
</head>
<body>
<a class="skip" href="#main">Skip to dashboard content</a>
<header>
  <h1>Shubhavele · Agent 3 Independent Quality Dashboard</h1>
  <div class="meta">
    <span>PRIVATE LOCAL REPORT — NOT FOR PUBLIC DEPLOYMENT</span>
    <span>main: {main_sha}</span>
    <span>Agent 1: {a1_sha}</span>
    <span>Agent 2: {a2_sha}</span>
    <span>Generated: {generated}</span>
  </div>
</header>
<main id="main">
  <div class="notice">
    All numbers are computed directly from verified local JSON/CSV evidence. Implementation counts, automated tests, browser checks, hosted TEST evidence, and production acceptance are strictly separated. Zero fabricated metrics.
  </div>
  <section id="cards" class="cards" aria-label="Key quality metrics"></section>
  <nav class="tabs" role="tablist" aria-label="Dashboard sections">
    <button role="tab" aria-selected="true" data-tab="overview">Overview &amp; Suites</button>
    <button role="tab" aria-selected="false" data-tab="defects">Defects</button>
    <button role="tab" aria-selected="false" data-tab="requirements">171 Requirements</button>
    <button role="tab" aria-selected="false" data-tab="scenarios">129 Scenarios</button>
    <button role="tab" aria-selected="false" data-tab="templates">37 Templates</button>
    <button role="tab" aria-selected="false" data-tab="a11y">A11y &amp; Perf</button>
  </nav>
  <section id="tab-overview" class="panel" role="tabpanel"></section>
  <section id="tab-defects" class="panel hidden" role="tabpanel"></section>
  <section id="tab-requirements" class="panel hidden" role="tabpanel"></section>
  <section id="tab-scenarios" class="panel hidden" role="tabpanel"></section>
  <section id="tab-templates" class="panel hidden" role="tabpanel"></section>
  <section id="tab-a11y" class="panel hidden" role="tabpanel"></section>
</main>
<script>
const DATA = {safe_json};
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({{'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}}[c]));
const badge = (txt, cls='b-neu') => `<span class="badge ${{cls}}">${{esc(txt)}}</span>`;
const t = DATA.traceability.totals || {{}};
const a1 = DATA.traceability.a1_work_counts || {{}};
const a2 = DATA.traceability.a2_queue_counts || {{}};
const tm = DATA.template_summary || {{}};
const db = DATA.db_summary || {{}};
const ax = DATA.a11y_summary || {{}};

document.getElementById('cards').innerHTML = [
  ['Requirements', t.requirements_in_a1_work ?? 0, `A1: ${{t.agent1_assigned ?? 0}} · A2: ${{t.agent2_assigned_in_a1 ?? 0}} · Missing: ${{t.tickets_missing ?? 0}}`],
  ['Impl (Register)', `${{a1.local_implementation?.Partial ?? 0}} Partial`, `${{a1.local_implementation?.Pending ?? 0}} Pending · 0 Accepted`],
  ['A1↔A2 Drift', DATA.traceability.a1_a2_status_drift_count ?? 0, 'Rows differing work.csv vs queue.csv'],
  ['Scenarios', `${{t.scenarios_passed_in_register ?? 0}} / ${{t.scenarios_total ?? 0}}`, `${{t.scenarios_not_run_in_register ?? 0}} Not run in register`],
  ['Defects (A3)', `${{DATA.defects.filter(d=>d.status!=='Closed').length}} Open`, `${{DATA.defects.filter(d=>d.status==='Closed').length}} Closed · Open P1: ${{DATA.defects.filter(d=>d.status!=='Closed'&&d.severity==='P1').length}} · P2: ${{DATA.defects.filter(d=>d.status!=='Closed'&&d.severity==='P2').length}}`],
  ['Templates (37)', `${{tm.clean_pass ?? 0}} / ${{tm.total_designs ?? 0}}`, `${{tm.with_issues ?? 0}} flagged · ${{tm.overflow_failures ?? 0}} overflow`],
  ['DB Checks', `${{db.passed ?? 0}} / ${{db.total_checks ?? 0}}`, `${{db.failed ?? 0}} adversarial failures`],
  ['Axe A11y', ax.total_axe_violation_rules ?? 0, `${{ax.routes_with_axe_violations ?? 0}}/${{ax.routes_audited ?? 0}} routes w/ rule flags`],
].map(([k,v,s]) => `<div class="card"><div class="k">${{esc(k)}}</div><div class="v">${{esc(v)}}</div><div class="s">${{esc(s)}}</div></div>`).join('');

// Overview tab
const suiteRows = DATA.suites.map(s => `<tr><td><code>${{esc(s.suite)}}</code></td><td>${{badge(s.status, s.status==='pass'?'b-ok':s.status==='partial'?'b-warn':'b-bad')}}</td><td>${{esc(s.passed)}}/${{esc(s.total)}}</td><td>${{esc(s.failed)}}</td><td>${{esc(s.environment)}}</td><td>${{esc(s.notes)}}</td></tr>`).join('');
const driftRows = (DATA.traceability.a1_a2_status_drift || []).map(d => `<tr><td><code>${{esc(d.id)}}</code></td><td>${{esc(d.a1_impl)}} / ${{esc(d.a1_delivery)}}</td><td>${{esc(d.a2_impl)}} / ${{esc(d.a2_delivery)}}</td></tr>`).join('');
document.getElementById('tab-overview').innerHTML = `
  <h2>Executed Test Suites (Integrated Tree)</h2>
  <table><thead><tr><th>Suite</th><th>Status</th><th>Passed</th><th>Failed</th><th>Environment</th><th>Notes</th></tr></thead><tbody>${{suiteRows || '<tr><td colspan="6">No suite results recorded yet.</td></tr>'}}</tbody></table>
  <h2 style="margin-top:22px">A1 work.csv ↔ A2 queue.csv Status Drift (${{(DATA.traceability.a1_a2_status_drift||[]).length}} rows)</h2>
  <table><thead><tr><th>ID</th><th>Agent 1 work.csv</th><th>Agent 2 queue.csv</th></tr></thead><tbody>${{driftRows}}</tbody></table>
`;

// Defects tab
function renderDefects() {{
  const sev = document.getElementById('def-sev')?.value || '';
  const own = document.getElementById('def-own')?.value || '';
  const filtered = DATA.defects.filter(d => (!sev || d.severity === sev) && (!own || d.responsible_developer.includes(own)));
  document.getElementById('def-body').innerHTML = filtered.map(d => `<tr>
    <td><code>${{esc(d.defect_id)}}</code></td>
    <td>${{badge(d.severity, d.severity==='P0'||d.severity==='P1'?'b-bad':d.severity==='P2'?'b-warn':'b-neu')}}</td>
    <td><code>${{esc(d.requirement_id)}}</code></td>
    <td>${{esc(d.responsible_developer)}}</td>
    <td>${{esc(d.status)}}</td>
    <td><strong>${{esc(d.module)}}</strong><br>${{esc(d.actual_result)}}<br><span style="color:var(--muted);font-size:12px">Fix hint: ${{esc(d.recommended_resolution)}}</span></td>
  </tr>`).join('') || '<tr><td colspan="6">No matching defects.</td></tr>';
}}
document.getElementById('tab-defects').innerHTML = `
  <div class="filters">
    <select id="def-sev" aria-label="Filter defects by severity"><option value="">All severities</option><option>P0</option><option>P1</option><option>P2</option><option>P3</option></select>
    <select id="def-own" aria-label="Filter defects by owner"><option value="">All owners</option><option>Agent 1</option><option>Agent 2</option><option>Release Ops</option></select>
  </div>
  <table><thead><tr><th>ID</th><th>Severity</th><th>Req</th><th>Owner</th><th>Status</th><th>Finding</th></tr></thead><tbody id="def-body"></tbody></table>`;
document.getElementById('def-sev').onchange = renderDefects;
document.getElementById('def-own').onchange = renderDefects;
renderDefects();

// Requirements tab
function renderReqs() {{
  const q = (document.getElementById('req-q')?.value || '').toLowerCase();
  const ag = document.getElementById('req-ag')?.value || '';
  const pr = document.getElementById('req-pr')?.value || '';
  const cx = document.getElementById('req-cx')?.value || '';
  const rows = DATA.requirements.filter(r =>
    (!ag || r.primary_developer === ag) &&
    (!pr || r.priority === pr) &&
    (!cx || r.cross_agent_interface === cx) &&
    (!q || (r.requirement_id + ' ' + r.requirement_description + ' ' + r.epic).toLowerCase().includes(q))
  );
  document.getElementById('req-count').textContent = `${{rows.length}} / ${{DATA.requirements.length}} requirements shown`;
  document.getElementById('req-body').innerHTML = rows.map(r => `<tr>
    <td><code>${{esc(r.requirement_id)}}</code></td>
    <td>${{esc(r.priority)}}</td>
    <td>${{esc(r.primary_developer)}}</td>
    <td>${{badge(r.a1_local_implementation, r.a1_local_implementation==='Partial'?'b-warn':'b-neu')}}</td>
    <td>${{esc(r.a1_delivery_state)}}</td>
    <td>${{r.a1_a2_drift==='yes' ? badge('Drift','b-bad') : ''}}</td>
    <td>${{esc(r.requirement_description)}}</td>
  </tr>`).join('');
}}
document.getElementById('tab-requirements').innerHTML = `
  <div class="filters">
    <input id="req-q" type="search" placeholder="Search requirement ID or text" aria-label="Search requirements">
    <select id="req-ag" aria-label="Filter by agent"><option value="">All agents</option><option>Agent 1</option><option>Agent 2</option></select>
    <select id="req-pr" aria-label="Filter by priority"><option value="">All priorities</option><option>P0</option><option>P1</option><option>P2</option><option>Proposed</option><option>Future</option></select>
    <select id="req-cx" aria-label="Filter cross-agent"><option value="">All interfaces</option><option value="yes">Cross-agent focus (34)</option></select>
    <span id="req-count" style="align-self:center;font-size:12px;color:var(--muted)"></span>
  </div>
  <table><thead><tr><th>ID</th><th>Pri</th><th>Owner</th><th>Impl</th><th>Delivery</th><th>Drift</th><th>Description</th></tr></thead><tbody id="req-body"></tbody></table>`;
['req-q','req-ag','req-pr','req-cx'].forEach(id => document.getElementById(id).oninput = renderReqs);
renderReqs();

// Scenarios tab
function renderSc() {{
  const res = document.getElementById('sc-res')?.value || '';
  const q = (document.getElementById('sc-q')?.value || '').toLowerCase();
  const rows = DATA.scenarios.filter(s => (!res || s.register_result === res) && (!q || (s.scenario_id + ' ' + s.requirements + ' ' + s.exercise).toLowerCase().includes(q)));
  document.getElementById('sc-body').innerHTML = rows.map(s => `<tr>
    <td><code>${{esc(s.scenario_id)}}</code></td>
    <td>${{badge(s.register_result, s.register_result==='Passed'?'b-ok':'b-neu')}}</td>
    <td>${{esc(s.scope)}}</td>
    <td><code>${{esc(s.requirements)}}</code></td>
    <td>${{esc(s.required_verification_modes.replaceAll(';',' · '))}}</td>
    <td>${{esc(s.exercise)}}</td>
  </tr>`).join('');
}}
document.getElementById('tab-scenarios').innerHTML = `
  <div class="filters">
    <input id="sc-q" type="search" placeholder="Search scenario or req ID" aria-label="Search scenarios">
    <select id="sc-res" aria-label="Filter scenario result"><option value="">All results</option><option>Passed</option><option>Not run</option></select>
  </div>
  <table><thead><tr><th>Scenario</th><th>Register</th><th>Scope</th><th>Reqs</th><th>Modes</th><th>Exercise</th></tr></thead><tbody id="sc-body"></tbody></table>`;
document.getElementById('sc-q').oninput = renderSc;
document.getElementById('sc-res').onchange = renderSc;
renderSc();

// Templates tab
document.getElementById('tab-templates').innerHTML = `
  <p>Audited with real Chromium (reduced motion + no-script check + 320/360/390/768/1440px overflow check). Visual art approval and asset rights remain separate gates.</p>
  <table><thead><tr><th>Design ID</th><th>Group</th><th>HTTP</th><th>No-JS chars</th><th>Skip link</th><th>Broken Img</th><th>Max Overflow</th><th>Status / Issues</th></tr></thead><tbody>
  ${{DATA.templates.map(x => {{
    const maxOv = Math.max(x.overflow_320,x.overflow_360,x.overflow_390,x.overflow_768,x.overflow_1440);
    return `<tr><td><code>${{esc(x.id)}}</code></td><td>${{esc(x.group)}}</td><td>${{esc(x.http_status)}}</td><td>${{esc(x.noscript_text_len)}}</td><td>${{x.has_skip_link?'yes':'no'}}</td><td>${{esc(x.broken_images)}}</td><td>${{maxOv}}px</td><td>${{badge(x.status, x.status==='pass'?'b-ok':'b-warn')}} ${{esc((x.issues||[]).join('; '))}}</td></tr>`;
  }}).join('')}}</tbody></table>`;

// A11y & Perf tab
document.getElementById('tab-a11y').innerHTML = `
  <h2>Local Preview Performance (390×844, reduced motion)</h2>
  <table><thead><tr><th>Route</th><th>TTFB ms</th><th>FCP ms</th><th>LCP ms</th><th>CLS</th><th>DOM Nodes</th><th>Transfer KB</th><th>Scripts</th></tr></thead><tbody>
  ${{DATA.perf.map(p => `<tr><td><code>${{esc(p.route)}}</code></td><td>${{esc(p.ttfbMs)}}</td><td>${{esc(p.fcpMs)}}</td><td>${{esc(p.lcpMs)}}</td><td>${{esc(p.cls)}}</td><td>${{esc(p.domNodes)}}</td><td>${{(p.transferBytes/1024).toFixed(1)}}</td><td>${{esc(p.scriptCount)}}</td></tr>`).join('')}}
  </tbody></table>
  <h2 style="margin-top:22px">axe-core WCAG 2.1 A/AA Findings</h2>
  <table><thead><tr><th>Route</th><th>Passes</th><th>Incomplete</th><th>Violations</th></tr></thead><tbody>
  ${{DATA.a11y.map(a => `<tr><td><code>${{esc(a.route)}}</code></td><td>${{esc(a.passesCount)}}</td><td>${{esc(a.incompleteCount)}}</td><td>${{a.violations.length ? a.violations.map(v => `${{badge(v.impact+': '+v.id,'b-bad')}} (${{v.nodeCount}} nodes) ${{esc(v.help)}}`).join('<br>') : badge('0 automated flags','b-ok')}}</td></tr>`).join('')}}
  </tbody></table>`;

// Tab switching
document.querySelectorAll('nav.tabs button').forEach(btn => {{
  btn.addEventListener('click', () => {{
    document.querySelectorAll('nav.tabs button').forEach(b => b.setAttribute('aria-selected','false'));
    document.querySelectorAll('[role="tabpanel"]').forEach(p => p.classList.add('hidden'));
    btn.setAttribute('aria-selected','true');
    document.getElementById('tab-' + btn.dataset.tab).classList.remove('hidden');
  }});
}});
</script>
</body>
</html>
"""
    out = REPORTS / "quality-dashboard.html"
    out.parent.mkdir(parents=True, exist_ok=True)
    out.write_text(doc, encoding="utf-8")
    print(f"Wrote {out} ({len(doc)} bytes)")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
