#!/usr/bin/env python3
"""Summarize formal acceptance from the Phase 0 registers; no Git counts."""
import csv
import json
from collections import Counter
from pathlib import Path
import sys

REG = Path(__file__).resolve().parents[2] / 'docs' / 'phase0' / 'registers'


def read(name, key):
    with (REG / (name + '.csv')).open(encoding='utf-8', newline='') as stream:
        result = list(csv.DictReader(stream))
    unique = {r[key]: r for r in result}
    if not result or len(unique) != len(result) or '' in unique:
        raise SystemExit(f'Empty or duplicate {key} in {name}.csv')
    return unique


def snapshot():
    phases = read('phases', 'phase')
    work = read('work', 'id')
    scenarios = read('scenarios', 'id')
    execution = read('execution', 'scenario')
    if len(work) != 171 or len(scenarios) != 129 or scenarios.keys() != execution.keys():
        raise SystemExit('Original work or scenario identifiers differ from the expected scope.')
    if any(r['acceptance_phase'] not in phases for r in work.values()):
        raise SystemExit('A backlog row names an unknown acceptance phase.')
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
    return dict(overall=full, phases=slices,
                formal_scenarios=dict(Counter(e['result'] for e in execution.values())),
                queue=dict(Counter(r['delivery_state'] for r in work.values())))


if __name__ == '__main__':
    if sys.argv[1:]:
        raise SystemExit('Usage: python scripts/ph0/progress.py')
    print(json.dumps(snapshot(), ensure_ascii=False, indent=2))
