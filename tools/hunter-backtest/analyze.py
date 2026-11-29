"""Back-test: which way of predicting a textbook's SEASON sold price works best?
Pretend it is one year ago. Use only Keepa years 1-2 (the oldest two) to predict the season sold price in year 3 (the last 12 months).
Sold price = Keepa used price (+$3.99 shipping) at each sales-rank drop (BookMine's method, same as Duck Hunter v8e)."""
import json, sys, math, statistics as st, datetime as dt
S = sys.argv[1]
P = json.load(open(S + '/bt/keepa.json'))
NOW = dt.datetime.utcnow().timestamp() / 60
DAY = 1440
Y = [(NOW - 1095 * DAY, NOW - 730 * DAY), (NOW - 730 * DAY, NOW - 365 * DAY), (NOW - 365 * DAY, NOW)]
mon = lambda t: dt.datetime.utcfromtimestamp(t * 60).month - 1
def stat(v, q=None):
    if not v: return None
    v = sorted(v)
    if q is None: return st.median(v)
    return v[min(len(v) - 1, int(len(v) * q))]
def win(m): return {(m + 11) % 12, m, (m + 1) % 12}
def at(series, t):
    v = None
    for tt, x in series:
        if tt <= t: v = x
        else: break
    return v

rows = []
for p in P:
    sold = [(t, v) for t, v in p['sold'] if v and v > 0]
    if len(sold) < 12: continue
    def inyear(y, ms): return [v for t, v in sold if Y[y][0] <= t < Y[y][1] and mon(t) in ms]
    # season month from years 0-1 ONLY (no peeking at year 2)
    best, bm = -1, None
    for m in range(12):
        a, b = inyear(0, win(m)), inyear(1, win(m))
        if len(a) < 2 or len(b) < 2: continue
        sc = (stat(a) + stat(b)) / 2 * (1 + min(len(a) + len(b), 60) / 300)
        if sc > best: best, bm = sc, m
    if bm is None: continue
    W = win(bm)
    S0, S1 = stat(inyear(0, W)), stat(inyear(1, W))
    act = inyear(2, W)
    if len(act) < 3: continue
    A = stat(act)
    # season window start in year 2 (first day of month bm-1 falling inside year 2)
    starts = [t for t, v in sold if Y[2][0] <= t < Y[2][1] and mon(t) in W]
    ws = min(starts)
    pre = [v for t, v in sold if ws - 90 * DAY <= t < ws - 7 * DAY]          # "today's price" ~3 months before the season
    pre1 = [v for t, v in sold if ws - 365 * DAY - 90 * DAY <= t < ws - 365 * DAY - 7 * DAY]
    pre0 = [v for t, v in sold if ws - 730 * DAY - 90 * DAY <= t < ws - 730 * DAY - 7 * DAY]
    usedline = [(t, v) for t, v in p['used'] if v]
    nowp = stat(pre) if pre else at(usedline, ws - 30 * DAY)
    off = [(t, v) for t, v in p['offers'] if v is not None and v >= 0]
    o_now, o_prev = at(off, ws - 30 * DAY), at(off, ws - 395 * DAY)
    preds = {
        'flat (avg of past seasons)': (S0 + S1) / 2,
        'latest season only': S1,
        'Duck Hunter now (latest if falling, else avg)': S1 if (S1 < S0 * 0.95) else (S0 + S1) / 2,
        'trend projection (full)': max(0.5, S1 + (S1 - S0)),
        'trend projection (ratio)': S1 * (S1 / S0),
        'trend projection (half, damped)': S1 * math.sqrt(S1 / S0),
        'lower of past seasons': min(S0, S1),
    }
    if nowp:
        preds["today's price (no season)"] = nowp
        if pre1:
            preds['today x last year season lift'] = nowp * (S1 / stat(pre1))
            if pre0: preds['today x avg season lift (2 yrs)'] = nowp * ((S1 / stat(pre1)) + (S0 / stat(pre0))) / 2
    if o_now and o_prev and o_now > 0:
        adj = max(0.75, min(1.33, math.sqrt(o_prev / o_now)))
        preds['damped trend x seller supply'] = S1 * math.sqrt(S1 / S0) * adj
    rows.append({'asin': p['asin'], 'title': p['title'], 'A': A, 'S0': S0, 'S1': S1, 'now': nowp, 'n_act': len(act), 'preds': preds, 'month': bm})

def score(name):
    e = [(r['preds'][name] - r['A']) / r['A'] for r in rows if name in r['preds']]
    if not e: return None
    ae = [abs(x) for x in e]
    return {'n': len(e), 'median_miss': st.median(ae), 'avg_miss': st.mean(ae), 'bias': st.median(e),
            'too_high_25': sum(x > 0.25 for x in e) / len(e), 'too_low_25': sum(x < -0.25 for x in e) / len(e),
            'within_15': sum(x <= 0.15 for x in ae) / len(e)}
names = sorted({k for r in rows for k in r['preds']})
res = {n: score(n) for n in names}
print('books tested:', len(rows), 'of', len(P))
print(f"{'method':48s} {'n':>4s} {'med miss':>8s} {'avg miss':>8s} {'bias':>7s} {'>25% hi':>8s} {'>25% lo':>8s} {'w/in15%':>8s}")
for n, s in sorted(res.items(), key=lambda kv: kv[1]['median_miss']):
    print(f"{n:48s} {s['n']:4d} {s['median_miss']*100:7.1f}% {s['avg_miss']*100:7.1f}% {s['bias']*100:+6.1f}% {s['too_high_25']*100:7.0f}% {s['too_low_25']*100:7.0f}% {s['within_15']*100:7.0f}%")
# hold vs list now: how often did waiting for the season beat today's price, and by how much
hv = [r for r in rows if r['now']]
gain = [r['A'] - r['now'] for r in hv]
print('\nHOLD vs LIST NOW (', len(hv), 'books ): season beat today by >$3 in', sum(g > 3 for g in gain), '; median gain $%.2f; avg gain $%.2f' % (st.median(gain), st.mean(gain)))
print('season LOWER than today (holding lost money) in', sum(g < -3 for g in gain))
json.dump({'rows': rows, 'res': res}, open(S + '/bt/result.json', 'w'), default=str)
