"""Isolated CPU model fixture; accepts zero image, file, stdin or model arguments.
Train on generated geometric tiles, **never faces**. Emit only fictional ID
evidence for JS orchestration. Every pixel originates in the constants below.
"""
import hashlib
import json
import sys
from time import perf_counter_ns
import numpy as np
from sklearn import __version__ as sklearn_version
from sklearn.neighbors import KNeighborsClassifier

def main():
    if len(sys.argv) != 1:
        raise SystemExit("This fixture accepts no inputs.")
    motifs = np.array([
        [[1,0,0],[1,0,0],[1,0,0]], # left bar
        [[0,0,0],[1,1,1],[0,0,0]], # crossbar
        [[1,1,1],[1,0,1],[1,1,1]], # hollow tile
        [[1,0,1],[0,1,0],[1,0,1]], # diagonal tile, absent in event
    ], dtype=np.int16)
    train_rng=np.random.default_rng(210); heldout=np.random.default_rng(781)
    # Separate seeded training and held-out images. Synthetic signal strength
    # is not a human matching threshold, nor a model for actual photographs.
    x=np.stack([(a*210 + train_rng.integers(0,21,(3,3))).ravel()
                for a in motifs for _ in range(8)]).astype('<i2')
    y=np.repeat(np.arange(4,dtype='<i2'),8)
    model=KNeighborsClassifier(n_neighbors=1, algorithm='brute').fit(x,y)
    # The estimator stores the samples and labels; identify the fixture run
    # without serializing an unsafe pickled estimator or accepting external weights.
    digest=hashlib.sha256(x.tobytes()+y.tobytes()).hexdigest()
    rows=[]; start=perf_counter_ns()
    for i in range(156):
        # Includes a frequent motif (>100), two group tiles, and blank events.
        truth=([0,1] if i in (3,33) else [0] if i<131 else [1] if i<149 else [2] if i<154 else [])
        observed=list(truth)
        if i==8: observed=[2]   # deterministic disagreement with the labeled reference
        if i==145: observed=[0] # one intentionally misleading input to the review stage
        pred=[]
        if observed:
            pixels=np.stack([(motifs[t]*210+heldout.integers(0,28,(3,3))).ravel() for t in observed])
            pred=sorted(set(int(t) for t in model.predict(pixels)))
        rows.append(dict(asset=f'fixture-tile-{i}',expected=truth,inferred=pred))
    elapsed=perf_counter_ns()-start
    json.dump(dict(fixtureOnly=True,algorithm='synthetic-knn-glyph',runtime='scikit-learn-'+sklearn_version,
                   trainingFixtureDigest=digest,heldoutInferenceNs=elapsed,rows=rows),sys.stdout)

if __name__=='__main__':
    main()
