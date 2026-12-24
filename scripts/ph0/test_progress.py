"""Acceptance-report guardrails, independent of app dependencies."""
from pathlib import Path
from tempfile import TemporaryDirectory
import unittest

from progress import check_completed_dependencies, verified_scenario_counts


class ScenarioEvidenceTest(unittest.TestCase):
    def setUp(self):
        temporary = TemporaryDirectory()
        self.addCleanup(temporary.cleanup)
        self.root = Path(temporary.name)
        (self.root / 'docs/phase0/evidence').mkdir(parents=True)
        (self.root / 'docs/phase0/evidence/example.md').write_text('Synthetic test report.')
        self.scenarios = {'AT-A01': {'expected': 'Approved criterion'}}
        self.row = dict(
            result='Passed', build='ab' * 20, fixture='local synthetic',
            actor='fictional owner', device='native request client',
            expected='Approved criterion', observed='Verified expected behavior',
            evidence='docs/phase0/evidence/example.md', reviewer='Independent QA',
        )

    def counts(self):
        return verified_scenario_counts(self.scenarios, {'AT-A01': self.row}, root=self.root)

    def test_pass_has_evidence(self):
        self.assertEqual(self.counts(), {'Passed': 1})

    def test_pass_and_fail_require_each_evidence_field(self):
        for result in ('Passed', 'Failed'):
            for field in ('build', 'fixture', 'actor', 'device', 'observed', 'evidence', 'reviewer'):
                with self.subTest(result=result, field=field):
                    original = self.row[field]
                    self.row.update(result=result, **{field: '  '})
                    try:
                        with self.assertRaisesRegex(SystemExit, f'AT-A01 {result}.*{field}'):
                            self.counts()
                    finally:
                        self.row[field] = original

    def test_placeholders_and_missing_evidence_are_rejected(self):
        self.row['build'] = 'TBD'
        with self.assertRaisesRegex(SystemExit, 'exact Git revision'):
            self.counts()
        self.row['build'] = 'ab' * 20
        for bad_path in ('illustration.md', '../outside.md', '/etc/hosts'):
            with self.subTest(evidence=bad_path):
                self.row['evidence'] = bad_path
                with self.assertRaisesRegex(SystemExit, 'evidence file path'):
                    self.counts()

    def test_criterion_cannot_be_replaced_with_easier_one(self):
        self.row['expected'] = 'Different criterion'
        with self.assertRaisesRegex(SystemExit, 'criterion differs'):
            self.counts()

    def test_status_typo_fails_closed(self):
        self.row['result'] = 'Pased'
        with self.assertRaisesRegex(SystemExit, 'unknown scenario result'):
            self.counts()

    def test_blocked_and_out_of_scope_require_reason(self):
        for result in ('Blocked', 'Out of scope'):
            with self.subTest(result=result):
                self.row.update(result=result, observed='')
                with self.assertRaisesRegex(SystemExit, 'no recorded reason'):
                    self.counts()
                self.row['observed'] = 'Required test hardware is not available.'
                self.assertEqual(self.counts(), {result: 1})

    def test_not_run_remains_unexecuted(self):
        self.row.update(result='Not run', evidence='', observed='', build='')
        self.assertEqual(self.counts(), {'Not run': 1})


class RequirementDependenciesTest(unittest.TestCase):
    def row(self, order, deps='', state='Completed and verified'):
        return dict(order=str(order), predecessors=deps, delivery_state=state)

    def test_all_recorded_predecessors_must_be_complete(self):
        for state in ('Blocked', 'Ready', 'In progress', 'Awaiting owner decision'):
            work = {'REQ-025': self.row(1, state=state), 'REQ-091': self.row(2, 'REQ-025')}
            with self.subTest(state=state), self.assertRaisesRegex(SystemExit, 'REQ-091.*REQ-025'):
                check_completed_dependencies(work)
        work['REQ-025'] = self.row(1)
        check_completed_dependencies(work)

    def test_incomplete_child_may_progress_independently(self):
        work = {'REQ-025': self.row(1, state='Blocked'),
                'REQ-091': self.row(2, 'REQ-025', 'In progress')}
        check_completed_dependencies(work)

    def test_multiple_parents_and_transitive_chain(self):
        work = {'A': self.row(1), 'B': self.row(2, state='Testing'),
                'C': self.row(3, 'A;B'), 'D': self.row(4, 'C')}
        with self.assertRaisesRegex(SystemExit, 'C.*B.*Testing'):
            check_completed_dependencies(work)
        work['B'] = self.row(2)
        check_completed_dependencies(work)

    def test_unknown_or_cyclic_parent_cannot_qualify(self):
        for dep in ('unknown', 'last', 'first'):
            work = {'first': self.row(1, dep), 'last': self.row(2, 'first')}
            with self.subTest(dep=dep), self.assertRaisesRegex(SystemExit, 'acceptance predecessor'):
                check_completed_dependencies(work)


if __name__ == '__main__':
    unittest.main()

class OwnershipTest(unittest.TestCase):
    def test_swapped_assignments_fail_even_when_counts_match(self):
        from progress import read, ownership
        work = read('work', 'id')
        self.assertEqual([112, 59], [r['assigned'] for r in ownership(work).values()])
        work['REQ-077']['assigned'], work['REQ-078']['assigned'] = 'Agent 2', 'Agent 1'
        with self.assertRaises(SystemExit):
            ownership(work)
