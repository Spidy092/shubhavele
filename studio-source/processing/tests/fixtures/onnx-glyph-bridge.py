"""Offline test-only child. No inputs, external image files, own model selection or provider credentials."""
import json,sys,tempfile
from pathlib import Path
if len(sys.argv)!=1:
    raise SystemExit("fixture accepts no arguments")
sys.path.insert(0,str(Path(__file__).resolve().parents[2]/"model-fixture"))
from generated_bundle import make_bundle
from model_asset_gate import run_fixture
with tempfile.TemporaryDirectory() as root:
    for name,data in make_bundle().items():
        (Path(root)/name).write_bytes(data)
    permission={"review":"fixture-model-validation-only","manifestSha256":"867c19212a22d5bb24f704fba06f956c88abd079661a79175c8446703f7ff2cb",
                "syntheticOnly":True,"realBiometrics":False}
    result=run_fixture(root,enabled=True,read_approval=lambda:permission,include_fixture_candidates=True)
    if result.get("status")!="fixture-inference-only":
        raise SystemExit("verified fixture model unavailable")
    print(json.dumps(result,sort_keys=True))
