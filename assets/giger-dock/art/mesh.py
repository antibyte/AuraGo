"""Blender side: volume files to polygons. blender -b --factory-startup -P mesh.py -- <in.npz> <out.npz> [adaptivity]..."""
import sys, time
import numpy as np, openvdb as vdb
args = sys.argv[sys.argv.index('--') + 1:]
ad = float(args[0])
for pair in args[1:]:
    t = time.time(); src, dst = pair.split(','); d = np.load(src); f, o, v = d['f'], d['o'], float(d['v'])
    g = vdb.FloatGrid(float(4 * v)); g.copyFromArray(f, tolerance=0.0)
    P, T, Q = g.convertToPolygons(isovalue=0.0, adaptivity=ad)
    P = P.astype(np.float64)
    # normals from the field itself: smooth reflections do not depend on the polygons
    def at(p):
        q = np.clip(p, 0, np.array(f.shape) - 1.001); i = q.astype(int); w = q - i; r = 0
        for a in (0, 1):
            for b in (0, 1):
                for c in (0, 1):
                    r = r + f[i[:, 0] + a, i[:, 1] + b, i[:, 2] + c] * (w[:, 0] if a else 1 - w[:, 0]) * (w[:, 1] if b else 1 - w[:, 1]) * (w[:, 2] if c else 1 - w[:, 2])
        return r
    N = np.stack([at(P + e) - at(P - e) for e in np.eye(3) * .8], 1); N /= np.maximum(np.linalg.norm(N, axis=1, keepdims=True), 1e-9)
    np.savez(dst, p=(P * v + o).astype(np.float32), n=N.astype(np.float32), t=T.astype(np.int32), q=Q.astype(np.int32))
    print('done', dst, len(P), 'points', len(T) + len(Q), 'faces', round(time.time() - t, 1), 's', flush=True)
