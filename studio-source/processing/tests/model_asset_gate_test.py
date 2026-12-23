"""Optional local integration; fails if actual pinned CPU runtime is missing."""
import json, os, sys, tempfile, unittest
from pathlib import Path
from unittest.mock import patch
sys.path.insert(0,str(Path(__file__).resolve().parents[1]/"model-fixture"))
from model_asset_gate import run_fixture,digest
from generated_bundle import make_bundle,RUNTIME

class FixtureBundle(unittest.TestCase):
    def setUp(self):
        self.temp=tempfile.TemporaryDirectory();self.addCleanup(self.temp.cleanup)
        self.root=Path(self.temp.name)/"bundle";self.root.mkdir()
        self.files=make_bundle()
        for k,v in self.files.items():(self.root/k).write_bytes(v)
        # Pinned independently from the observed generated validation specimen. A regenerated
        # graph/source or manifest needs a new review rather than a self-issued digest.
        self.assertEqual(digest(self.files["manifest.json"]),"867c19212a22d5bb24f704fba06f956c88abd079661a79175c8446703f7ff2cb")
        self.approval={"review":"fixture-model-validation-only","manifestSha256":"867c19212a22d5bb24f704fba06f956c88abd079661a79175c8446703f7ff2cb",
                       "syntheticOnly":True,"realBiometrics":False}
    def run_bundle(self,**kwargs):
        return run_fixture(self.root,enabled=True,read_approval=lambda:self.approval,**kwargs)
    def test_real_onnx_two_independently_pinned_graphs_cpu_inference(self):
        r=self.run_bundle()
        self.assertEqual(r["status"],"fixture-inference-only",r)
        self.assertEqual(r["runtime"],RUNTIME)
        for role in ("detector","embedder"):
            self.assertEqual(r["models"][role],digest(self.files[role+".onnx"]))
        self.assertNotEqual(r["models"]["detector"],r["models"]["embedder"])
        self.assertEqual(r["evidence"]["samples"],12)
        self.assertEqual(r["evidence"]["expectedPresent"],8)
        self.assertEqual(r["evidence"]["expectedAbsent"],4)
        self.assertEqual(r["evidence"]["released"],0)
        e=r["evidence"]
        self.assertEqual(e["trueCandidates"]+e["missed"],e["expectedPresent"])
        self.assertEqual(e["trueCandidates"]+e["wrongCandidates"],e["consideredCandidates"])
        self.assertEqual(e["precision"]["denominator"],e["consideredCandidates"])
        self.assertEqual(e["recall"]["denominator"],e["expectedPresent"])
        self.assertGreater(e["wrongCandidates"],0)
        self.assertGreater(r["evidence"]["inferenceNs"],0)
        self.assertNotIn("embeddings",r)
        self.assertNotIn("fixtureCandidates",r)
        print("Independent fixture receipt",json.dumps(r,sort_keys=True))
    def test_disabled_unknown_approval_does_not_open_a_path_or_load_runtime(self):
        with patch("model_asset_gate.os.open",side_effect=AssertionError("disabled file opened")):
            self.assertEqual(run_fixture("/not-a-model")["status"],"disabled")
            self.assertEqual(run_fixture("/not-a-model",enabled=True,read_approval=lambda:None)["status"],"held")
            self.assertEqual(run_fixture("/not-a-model",enabled=True,read_approval=lambda:{**self.approval,"realBiometrics":True})["status"],"held")
    def test_tampered_artifact_wrong_training_or_swapped_role_fails_before_any_inference(self):
        for k in self.files:
            (self.root/k).write_bytes(b"replaced-"+self.files[k])
            self.assertEqual(self.run_bundle()["status"],"held",k)
            (self.root/k).write_bytes(self.files[k])
        (self.root/"detector.onnx").write_bytes(self.files["embedder.onnx"])
        self.assertEqual(self.run_bundle()["status"],"held")
    def test_malicious_manifest_even_with_explicit_digest_cannot_enable_unknown_onnx_or_external_data(self):
        raw=json.loads(self.files["manifest.json"])
        raw["roles"]["detector"]["weightsOrigin"]="outside-photo-model";raw["roles"]["detector"]["file"]="../outside.onnx"
        modified=json.dumps(raw).encode();(self.root/"manifest.json").write_bytes(modified)
        self.approval["manifestSha256"]=digest(modified)
        self.assertEqual(self.run_bundle()["status"],"held")
    def test_same_bytes_via_symlink_and_nonregular_source_fail_closed(self):
        model=self.root/"embedder.onnx";source=self.root.parent/"outside.onnx";source.write_bytes(self.files["embedder.onnx"])
        model.unlink();model.symlink_to(source)
        self.assertEqual(self.run_bundle()["status"],"held")
        model.unlink();os.mkfifo(model)
        self.assertEqual(self.run_bundle()["status"],"held")
        aliased=self.root.parent/"link";aliased.symlink_to(self.root,target_is_directory=True)
        self.assertEqual(run_fixture(aliased,enabled=True,read_approval=lambda:self.approval)["status"],"held")
    def test_withdrawn_approval_after_validation_or_inference_holds_the_output(self):
        for cutoff in (1,2,3):
            checks=[]
            def approval():
                checks.append(True)
                return self.approval if len(checks)<=cutoff else None
            self.assertEqual(run_fixture(self.root,enabled=True,read_approval=approval)["status"],"held")
            self.assertEqual(len(checks),cutoff+1)
    def test_absent_cpu_runtime_is_not_a_pass(self):
        with patch.dict(sys.modules,{"onnxruntime":None}):
            self.assertEqual(self.run_bundle()["status"],"held")

if __name__=="__main__":unittest.main(verbosity=2)
