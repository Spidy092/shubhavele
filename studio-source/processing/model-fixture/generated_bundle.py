"""First-party generated planar glyph models. No person, photograph, external weight or input file."""
from hashlib import sha256
from pathlib import Path
import json

RUNTIME = {"onnx":"1.19.1","onnxruntime":"1.23.2","numpy":"2.3.5"}
ROLES = ("detector", "embedder")
FIXTURE_PROFILE = "fixture-onnx-glyph-4x4-v1"
NOTICE = b"First-party generated geometric numeric fixtures only. No external model or dataset; not a commercial model approval.\n"
PATTERNS = ((0,4,8,12),(0,1,2,3),(0,5,10,15))

def digest(data):
    return sha256(data).hexdigest()

def frozen_json(value):
    return (json.dumps(value,sort_keys=True,separators=(",",":"),allow_nan=False)+"\n").encode("utf8")

def tile(indices):
    return [int(i in indices) for i in range(16)]

def training_rows():
    # Four shifted examples/class; negatives are blank. All complete generated features.
    return [{"label":label,"pixels":tile(tuple((i+shift)%16 for i in pattern))}
            for label,pattern in enumerate(PATTERNS) for shift in (0,0,0,1)] + [{"label":None,"pixels":tile(())} for _ in range(4)]

def holdout_rows():
    # Novel shifted and occluded positive fixtures; a shared blank is a known
    # negative control. A compound glyph has no single eligible target label.
    return [{"label":label,"pixels":tile(tuple((i+shift)%16 for i in pattern))}
            for label,pattern in enumerate(PATTERNS) for shift in (2,3)] + [
                {"label":None,"pixels":tile(())},{"label":None,"pixels":tile((7,))},
                {"label":None,"pixels":tile((0,3,6,9,12))},
                {"label":None,"pixels":tile((0,1,2,3,4,8,12))},
                {"label":0,"pixels":tile((4,8,12))},{"label":1,"pixels":tile((1,2,3))}]

def make_bundle():
    import numpy as np
    import onnx
    from onnx import helper,numpy_helper,TensorProto
    # These weights are learned nearest-centroid linear scores and occupancy detector
    # from the first-party geometric training distribution, not architecture/weights of a face model.
    rows=training_rows()
    positives=np.asarray([r["pixels"] for r in rows if r["label"] is not None],dtype=np.float32)
    # Proof-of-runtime detector uses occupied fraction; threshold from the generated positive/negative widths.
    width=np.float32(positives.sum(axis=1).mean())
    detector=(np.full((16,1),np.float32(1/width),dtype=np.float32),np.asarray([-.5],dtype=np.float32))
    centroids=np.asarray([np.asarray([r["pixels"] for r in rows if r["label"]==k],dtype=np.float32).mean(axis=0)
                          for k in range(3)],dtype=np.float32)
    embedding=(centroids.T.copy(),-np.sum(centroids**2,axis=1,dtype=np.float32)/2)
    def model(role,weights,bias):
        count=weights.shape[1]
        nodes=[helper.make_node("MatMul",["glyph","weight"],["linear"]),helper.make_node("Add",["linear","bias"],["score"])]
        graph=helper.make_graph(nodes,"shubhavele-"+role,
             [helper.make_tensor_value_info("glyph",TensorProto.FLOAT,[None,16])],
             [helper.make_tensor_value_info("score",TensorProto.FLOAT,[None,count])],
             [numpy_helper.from_array(weights,name="weight"),numpy_helper.from_array(bias,name="bias")])
        result=helper.make_model(graph,producer_name="Shubhavele fictional glyph rehearsal",
                                 ir_version=9,opset_imports=[helper.make_operatorsetid("",13)])
        onnx.checker.check_model(result,full_check=True)
        return result.SerializeToString(deterministic=True)
    files={"detector.onnx":model("detector",*detector),"embedder.onnx":model("embedder",*embedding),
           "training.json":frozen_json(rows),"origin-notice.txt":NOTICE}
    manifest={
      "schema":1,"profile":FIXTURE_PROFILE,"mode":"offline-geometric-fixture-only",
      "realBiometrics":False,"externalWeights":False,"realPersonData":False,
      "runtime":RUNTIME,"generatorSha256":digest(Path(__file__).read_bytes()),
      "preprocessing":{"input":"generated-binary-4x4-glyph","features":16,"dtype":"float32","normalization":"none"},
      "roles":{role:{"file":role+".onnx","sha256":digest(files[role+".onnx"]),
                      "bytes":len(files[role+".onnx"]),"output":1 if role=="detector" else 3,
                      "source":"locally-generated","weightsOrigin":"first-party-geometric-training",
                      "trainingFile":"training.json","originNotice":"origin-notice.txt","format":"ONNX-ir9-opset13"}
                for role in ROLES},
      "evidence":{name:{"sha256":digest(files[name]),"bytes":len(files[name])} for name in ("training.json","origin-notice.txt")}
    }
    files["manifest.json"]=frozen_json(manifest)
    return files
