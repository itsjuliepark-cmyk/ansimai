import json, sys
import os
HERE=os.path.dirname(os.path.abspath(__file__)); ROOT=os.path.dirname(HERE)
# usage: python3 tools/i18n_merge.py [i18n_v5.py]  (a TR file in tools/, default i18n_v4.py; existing keys are only filled, never overwritten)
exec(open(os.path.join(HERE, sys.argv[1] if len(sys.argv) > 1 else 'i18n_v4.py'),encoding='utf8').read())
REMOVE = ['{0}: {1}']
TR={k:v for k,v in TR.items() if v}
src=open(os.path.join(ROOT,'i18n.js'),encoding='utf8').read(); pre, body = src.split('=',1); body=body.strip()
I=json.loads(body[:-1]); order=['zh','zht','vi','ja','es','hi']
for r in REMOVE:
    if r in I['keys']:
        i=I['keys'].index(r); I['keys'].pop(i)
        for L in order: I[L].pop(i)
idx={k:i for i,k in enumerate(I['keys'])}; added=filled=0
for k,vals in TR.items():
    assert len(vals)==6, k
    if k in idx:
        for L,v in zip(order,vals):
            if not I[L][idx[k]]: I[L][idx[k]]=v; filled+=1
    else:
        I['keys'].append(k); added+=1
        for L,v in zip(order,vals): I[L].append(v)
open(os.path.join(ROOT,'i18n.js'),'w',encoding='utf8').write(pre+'= '+json.dumps(I,ensure_ascii=False,separators=(',',':'))+';')
print('added',added,'filled',filled,'total',len(I['keys']))
