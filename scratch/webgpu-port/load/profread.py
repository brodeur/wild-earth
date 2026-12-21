import json,sys,collections
d=json.load(open(sys.argv[1])); P=d['profile']; marks=dict(d['marks']); pnow=d['pnow']
nodes={n['id']:n for n in P['nodes']}; parent={}
for n in P['nodes']:
    for c in n.get('children',[]): parent[c]=n['id']
off=P['endTime']/1000-pnow   # profile ms -> page ms
t=P['startTime']/1000; times=[]
for dt in P['timeDeltas']: t+=dt/1000; times.append(t-off)
samples=P['samples']
def name(n):
    cf=n['callFrame']; u=cf['url'].split('/')[-1].split('?')[0]; return f"{cf['functionName'] or '(anon)'} {u}:{cf['lineNumber']+1}"
def window(a,b,top=22):
    self=collections.Counter(); incl=collections.Counter(); tot=0
    for i,s in enumerate(samples):
        if not (a<=times[i]<b): continue
        dt=(P['timeDeltas'][i+1] if i+1<len(samples) else 0)/1000
        nm=name(nodes[s])
        if nm.startswith('(idle)') or nm.startswith('(program)'): 
            self[nm]+=dt; continue
        tot+=dt; self[nm]+=dt; seen=set(); x=s
        while x is not None:
            k=name(nodes[x])
            if k not in seen: incl[k]+=dt; seen.add(k)
            x=parent.get(x)
    print(f'--- {a/1000:.1f}..{b/1000:.1f} s: busy {tot/1000:.1f} s'); print(' self:')
    for k,v in self.most_common(top): print(f'   {v/1000:6.2f}  {k}')
    print(' inclusive:')
    for k,v in incl.most_common(top+18): print(f'   {v/1000:6.2f}  {k}')
ws=sys.argv[2:]
for w in ws:
    a,b=w.split(':'); A=marks[a] if a in marks else float(a); B=marks[b] if b in marks else float(b); window(A,B)
