# Robustness: (1) "today's price" taken 3, 6 and 9 months before the season (Duck Hunter buys can be months early)
# (2) 75th-percentile season price instead of median  (3) bootstrap spread of the median miss
import json, sys, statistics as st, random, datetime as dt, math
S = sys.argv[1]; P = json.load(open(S + '/bt/keepa.json'))
NOW = dt.datetime.now(dt.timezone.utc).timestamp() / 60; DAY = 1440
Y = [(NOW - 1095*DAY, NOW - 730*DAY), (NOW - 730*DAY, NOW - 365*DAY), (NOW - 365*DAY, NOW)]
mon = lambda t: dt.datetime.fromtimestamp(t*60, dt.timezone.utc).month - 1
win = lambda m: {(m+11)%12, m, (m+1)%12}
for Q in (None, 0.75):
  stat = (lambda v: st.median(v)) if Q is None else (lambda v: sorted(v)[min(len(v)-1, int(len(v)*Q))])
  out = {}
  for p in P:
    sold = [(t, v) for t, v in p['sold'] if v and v > 0]
    if len(sold) < 12: continue
    iy = lambda y, ms: [v for t, v in sold if Y[y][0] <= t < Y[y][1] and mon(t) in ms]
    best, bm = -1, None
    for m in range(12):
      a, b = iy(0, win(m)), iy(1, win(m))
      if len(a) < 2 or len(b) < 2: continue
      sc = (st.median(a) + st.median(b)) / 2 * (1 + min(len(a)+len(b), 60)/300)
      if sc > best: best, bm = sc, m
    if bm is None: continue
    W = win(bm); S0, S1 = stat(iy(0, W)), stat(iy(1, W)); act = iy(2, W)
    if len(act) < 3: continue
    A = stat(act); ws = min(t for t, v in sold if Y[2][0] <= t < Y[2][1] and mon(t) in W)
    def lead(lo, hi):
      v = [x for t, x in sold if ws - hi*DAY <= t < ws - lo*DAY]
      return stat(v) if len(v) >= 2 else None
    preds = {'Duck Hunter now': S1 if S1 < S0*0.95 else (S0+S1)/2, 'latest season': S1, 'trend (damped)': S1*math.sqrt(S1/S0)}
    for lo, hi, nm in ((7, 90, 'today, 0-3 mo before'), (90, 180, 'today, 3-6 mo before'), (180, 300, 'today, 6-10 mo before')):
      x = lead(lo, hi)
      if x: preds[nm] = x
    x6 = lead(90, 180)
    if x6: preds['blend: 1/2 today(3-6mo) + 1/2 latest season'] = (x6 + S1) / 2
    for k, v in preds.items(): out.setdefault(k, []).append((v - A) / A)
  print('\nSEASON PRICE =', 'median' if Q is None else '75th percentile')
  for k, e in sorted(out.items(), key=lambda kv: st.median([abs(x) for x in kv[1]])):
    ae = [abs(x) for x in e]; bs = sorted(st.median(random.choices(ae, k=len(ae))) for _ in range(500))
    print(f"  {k:46s} n={len(e):3d} median miss {st.median(ae)*100:5.1f}% (range {bs[25]*100:4.1f}-{bs[474]*100:4.1f}%)  bias {st.median(e)*100:+5.1f}%  too high>25%: {sum(x>0.25 for x in e)/len(e)*100:3.0f}%")
