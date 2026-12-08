# python3 -I disp2m.py <x0> <y0> <px-per-m> '{"C04":[565,910],...}'  → the same in map metres (for a job's moves)
import sys, json
x0, y0, k = map(float, sys.argv[1:4]); d = json.loads(sys.argv[4])
print(json.dumps({c: [round(x0 + a / k, 1), round(y0 + b / k, 1)] for c, (a, b) in d.items()}))
