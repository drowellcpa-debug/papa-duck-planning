import json, sys, time, urllib.request, os
S = sys.argv[1]
tok = os.environ["BT_TOKEN"]
isbns = [x for x in open(os.path.join(S, 'bt/isbns.txt')).read().strip().split(',') if x and x != '9780000000002']
out = []
for i in range(0, len(isbns), 20):
    chunk = isbns[i:i+20]
    for a in range(3):
        try:
            req = urllib.request.Request('https://gdwxwiwckxthwcsrgywh.supabase.co/functions/v1/hunter-backtest', data=json.dumps({'isbns': chunk}).encode(),
                headers={'Content-Type': 'application/json', 'x-bt': tok})
            j = json.load(urllib.request.urlopen(req, timeout=90))
            if j.get('ok'): out += j['products']; print(i, len(j['products']), 'tokens left', j.get('tokensLeft'), flush=True); break
            print('err', j, flush=True); time.sleep(20)
        except Exception as e:
            print('exc', e, flush=True); time.sleep(20)
json.dump(out, open(os.path.join(S, 'bt/keepa.json'), 'w'))
print('total', len(out))
