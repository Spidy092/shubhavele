"""Read the queue and local Git objects only. Write an advisory dispatch CSV to stdout."""
import csv
import io
import json
import subprocess
import sys
from collections import defaultdict
from pathlib import Path

HERE = Path(__file__).resolve().parent
BASE = '80eb1b7a116bb6a3dd2552401226844d3734bc31'
PR_CONTEXT = {
    126: 'DEV-13 DEV-14', 127: 'REQ-062 REQ-001', 128: 'DEV-02 REQ-023',
    129: 'REQ-040 DEV-07', 130: 'DEV-08 DEV-02', 131: 'REQ-096 REQ-098 REQ-099 REQ-100 REQ-102',
    132: 'REQ-011 REQ-028 REQ-029 REQ-030 REQ-031 REQ-033 REQ-062 REQ-116',
    134: 'DEV-01 REQ-009 REQ-028 REQ-030', 135: 'REQ-009 REQ-075',
    136: 'REQ-092 REQ-096 REQ-115 REQ-118', 137: 'REQ-053 REQ-088',
    138: 'DEV-09', 139: 'REQ-001 REQ-027 REQ-028 REQ-029 REQ-030 REQ-031 REQ-033 REQ-062',
    140: 'REQ-077 DEV-11', 141: 'REQ-025 REQ-091',
}


def read_base(path):
    data = subprocess.check_output(['git', 'show', BASE + ':' + path], cwd=HERE)
    return list(csv.DictReader(io.StringIO(data.decode('utf-8-sig')), strict=True))


def unique(rows, key):
    result = {r[key]: r for r in rows}
    if len(rows) != len(result) or not all(result):
        raise ValueError('Duplicate or missing ' + key)
    return result


def build(queue, work, reviews, defects, pulls):
    tasks = unique(queue, 'ID')
    register = unique(work, 'id')
    qa = unique(reviews, 'id')
    if len(tasks) != 171 or tasks.keys() != register.keys():
        raise ValueError('Queue must cover the exact 171 register IDs')
    expected = {i for i, w in register.items() if w['delivery_state'] == 'Awaiting review'}
    if len(qa) != 60 or qa.keys() != expected:
        raise ValueError('Review membership mismatch')
    issues = defaultdict(list)
    for defect in defects:
        if defect['status'] != 'Closed':
            for key in defect['requirement_id'].split(';'):
                if key not in tasks:
                    raise ValueError('Unknown defect target ' + key)
                issues[key].append(defect['defect_id'])
    prior = set()
    for index, (key, row) in enumerate(tasks.items(), 1):
        w = register[key]
        deps = set(w['predecessors'].split(';')) - {''}
        if not deps <= prior or int(row['Sequence']) != index:
            raise ValueError('Invalid predecessor order at ' + key)
        prior.add(key)
        for field, source in [('Delivery', 'delivery_state'), ('Acceptance', 'state'),
                              ('Registered assignee', 'assigned'), ('Priority', 'priority'),
                              ('Predecessors', 'predecessors')]:
            if row[field] != (w[source] or 'None'):
                raise ValueError('Register drift at ' + key + ' ' + field)
        anchors = set(row['Source anchors for work'].split(' | '))
        overlaps = [f"#{p['number']} {path}" for p in pulls for path in sorted(anchors.intersection(p['files']))]
        context = [f"#{p['number']}" for p in pulls if key in PR_CONTEXT.get(p['number'], '').split()]
        qa_state = qa.get(key, {}).get('engineering_classification', '')
        mode = row['Local action mode']
        if overlaps or context or issues[key]:
            mode = 'Coordinate with reserved owner'
        elif qa_state == 'Technically blocked' and mode == 'Local candidate':
            mode = 'Guardrail or fixture only'
        yield [index, key, w['assigned'], mode, qa_state, ', '.join(issues[key]),
               ' | '.join(overlaps), ', '.join(context), row['Next local task']]


if __name__ == '__main__':
    with (HERE / 'actionable-engineering-queue.csv').open(encoding='utf-8') as source:
        queue = list(csv.DictReader(source, strict=True))
    pulls = json.loads((HERE / 'reviewed-pr-paths.json').read_text(encoding='utf-8'))
    rows = list(build(queue, read_base('docs/phase0/registers/work.csv'),
                      read_base('docs/agents/agent-3/review-60-classification.csv'),
                      read_base('docs/agents/agent-3/defects.csv'), pulls))
    writer = csv.writer(sys.stdout, lineterminator='\n')
    writer.writerow(['Sequence', 'ID', 'Registered owner', 'Dispatch mode', 'Historical Agent 3 class',
                     'Open defect references', 'Exact file overlap', 'Related wave follow-ups', 'Local step'])
    writer.writerows(rows)
