"""Acceptance-report guardrails, independent of app dependencies."""
from pathlib import Path
from tempfile import TemporaryDirectory
import unittest

from progress import verified_scenario_counts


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


if __name__ == '__main__':
    unittest.main()
