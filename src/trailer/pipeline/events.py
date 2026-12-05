# Moments in a take from its status log: python3 -I events.py FRAMES_DIR
import sys, os, json
rows = [json.loads(l) for l in open(os.path.join(sys.argv[1], 'status.jsonl'))]
prev = {}
for r in rows:
    marks = []
    for k in ('mode', 'cam', 'swig', 'cine', 'chase'):
        if k in r and prev.get(k) != r[k]:
            marks.append(f'{k}={r[k]}')
    if marks or r['f'] % 120 == 0:
        print(f"f{r['f']:5d} t{r['t']:6.2f} {r['mph']:3d}mph bac {r['bac']:.3f} ({r['x']},{r['z']})", ' '.join(marks))
    prev = r
