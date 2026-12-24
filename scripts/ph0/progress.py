#!/usr/bin/env python3
"""Summarize formal acceptance from the Phase 0 registers; no Git counts."""
import csv
import json
import re
from collections import Counter
from pathlib import Path
import sys

ROOT = Path(__file__).resolve().parents[2]
REG = ROOT / 'docs' / 'phase0' / 'registers'


def read(name, key):
    with (REG / (name + '.csv')).open(encoding='utf-8', newline='') as stream:
        result = list(csv.DictReader(stream))
    unique = {r[key]: r for r in result}
    if not result or len(unique) != len(result) or '' in unique:
        raise SystemExit(f'Empty or duplicate {key} in {name}.csv')
    return unique



SCENARIO_RESULTS = {'Passed', 'Failed', 'Blocked', 'Not run', 'Out of scope'}
EXECUTED_FIELDS = ('build', 'fixture', 'actor', 'device', 'expected', 'observed', 'evidence', 'reviewer')


def verified_scenario_counts(scenarios, execution, *, root=ROOT):
    """Refuse to summarize an unsupported outcome or a different acceptance criterion."""
    for scenario, row in execution.items():
        result = row['result']
        if result not in SCENARIO_RESULTS:
            raise SystemExit(f'{scenario} has an unknown scenario result: {result!r}.')
        if row['expected'] != scenarios[scenario]['expected']:
            raise SystemExit(f'{scenario} execution criterion differs from the approved scenario.')
        if result in {'Passed', 'Failed'}:
            missing = [field for field in EXECUTED_FIELDS if not row[field].strip()]
            if missing:
                raise SystemExit(f'{scenario} {result} is missing execution evidence: {", ".join(missing)}.')
            if not re.fullmatch(r'[0-9a-f]{40}', row['build']):
                raise SystemExit(f'{scenario} {result} needs an exact Git revision.')
            evidence = Path(row['evidence'])
            resolved = (root / evidence).resolve()
            if evidence.is_absolute() or '..' in evidence.parts or not resolved.is_relative_to(root.resolve()) or not resolved.is_file():
                raise SystemExit(f'{scenario} {result} needs a checked-in evidence file path.')
        elif result in {'Blocked', 'Out of scope'} and not row['observed'].strip():
            raise SystemExit(f'{scenario} {result} has no recorded reason.')
    return dict(Counter(row['result'] for row in execution.values()))



def check_completed_dependencies(work):
    """Formal acceptance requires every registered predecessor, not just a local test."""
    for req, row in work.items():
        if row['delivery_state'] != 'Completed and verified':
            continue
        for dep in filter(None, (s.strip() for s in row['predecessors'].split(';'))):
            parent = work.get(dep)
            if parent is None:
                raise SystemExit(f'{req} names unknown acceptance predecessor {dep}.')
            if int(parent['order']) >= int(row['order']):
                raise SystemExit(f'{req} names out-of-order acceptance predecessor {dep}.')
            if parent['delivery_state'] != 'Completed and verified':
                raise SystemExit(f'{req} cannot be accepted while predecessor {dep} is {parent["delivery_state"]}.')


def ownership(work):
    studio = ({f'REQ-{n:03}' for n in [78, *range(92,102), 103, *range(106,115), 119,120,121,122,125,127]}
              | {f'LIVE-{n:02}' for n in range(1,15)}
              | {f'DEV-{n:02}' for n in [*range(8,15), *range(16,27)]})
    baseline = {f'REQ-{n:03}' for n in range(1,128)} | studio | {f'DEV-{n:02}' for n in range(1,31)}
    if set(work) != baseline:
        raise SystemExit('Ownership requires the exact 171 baseline IDs.')
    result = {}
    for agent, ids in [('Agent 1', baseline - studio), ('Agent 2', studio)]:
        for key in ids:
            if work[key]['assigned'] != agent:
                raise SystemExit(f'{key} should belong to {agent}')
        result[agent] = {'assigned': len(ids), **{
            field: dict(Counter(work[key][field] for key in ids))
            for field in ('delivery_state', 'local_implementation')}}
    return result


def snapshot():
    phases = read('phases', 'phase')
    work = read('work', 'id')
    scenarios = read('scenarios', 'id')
    execution = read('execution', 'scenario')
    if len(work) != 171 or len(scenarios) != 129 or scenarios.keys() != execution.keys():
        raise SystemExit('Original work or scenario identifiers differ from the expected scope.')
    if any(r['acceptance_phase'] not in phases for r in work.values()):
        raise SystemExit('A backlog row names an unknown acceptance phase.')
    check_completed_dependencies(work)
    slices = {
        p: dict(label=phase['objective'], count=0, complete=0, partial=0, pending=0, unreconciled=0)
        for p, phase in phases.items()
    }
    full = {'count': len(work), 'complete': 0, 'partial': 0, 'pending': 0, 'unreconciled': 0}
    for req, row in work.items():
        phase = slices[row['acceptance_phase']]
        phase['count'] += 1
        local = row['local_implementation']
        complete = row['delivery_state'] == 'Completed and verified'
        if complete and (local != 'Verified' or row['state'] == 'Acceptance open' or not row['reviewer'] or not row['evidence']):
            raise SystemExit(f'{req} would count as complete without formal acceptance, reviewer and evidence.')
        label = ('complete' if complete else
                 {'Verified': 'partial', 'Partial': 'partial', 'Pending': 'pending',
                  'Unreconciled': 'unreconciled'}.get(local))
        if label is None:
            raise SystemExit(f'{req} has an unknown local implementation state.')
        full[label] += 1
        phase[label] += 1
    for metric in (full, *slices.values()):
        metric['formal_percent'] = round(100 * metric['complete'] / metric['count'], 1) if metric['count'] else None
    return dict(overall=full, phases=slices, agents=ownership(work),
                formal_scenarios=verified_scenario_counts(scenarios, execution),
                queue=dict(Counter(r['delivery_state'] for r in work.values())))


if __name__ == '__main__':
    if sys.argv[1:]:
        raise SystemExit('Usage: python scripts/ph0/progress.py')
    print(json.dumps(snapshot(), ensure_ascii=False, indent=2))
