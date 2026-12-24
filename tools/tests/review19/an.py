import json,sys
def load(f):
    r=[]
    for l in open(f):
        if l.startswith('{'): r.append(json.loads(l))
    return r
for f in sys.argv[1:]:
    D=load(f);print('==',f,len(D),'seeds')
    for zi,z in enumerate(['playground','field','court']):
        v=[d['zones'][zi]['any'] for d in D];print(z,'any sum',round(sum(v),2),'max',max(v),'seed',D[v.index(max(v))]['seed'],'>0.5:',[d['seed'] for d,x in zip(D,v) if x>.5],'>1:',sum(x>1 for x in v),'rec',round(sum(d['zones'][zi]['rec'] for d in D),2))
    for d in D:
        for z in d['zones']:
            for g in z['gaps']: print('  gap',d['seed'],z['id'],g)
    c=[(d['seed'],*x) for d in D for x in d['called']]
    from collections import Counter,defaultdict
    print('called',len(c),'seeds',len(set(x[0] for x in c)),'per seed max',Counter(x[0] for x in c).most_common(4),'classes',Counter(x[1] for x in c))
    if c:
        L=[x[3] for x in c];print('lost mean',round(sum(L)/len(L),2),'max',max(L),[ (x[0],x[1],x[2]) for x in c if x[3]==max(L)],'>4:',sum(l>4 for l in L),'neg',sum(l<0 for l in L))
        ps=defaultdict(list)
        for x in c: ps[x[0]].append(x[3])
        print('seed mean max',max((round(sum(v)/len(v),2),k) for k,v in ps.items()))
        O=[x[4] for x in c if x[4] is not None];print('out after call mean',round(sum(O)/len(O),2),'max',max(O))
        W=[x[6] for x in c if x[6] is not None];print('wait mean',round(sum(W)/len(W),2),'max',max(W))
        S=[x[5] for x in c];print('sit rel max',max(s for s in S if s is not None),'none',S.count(None), 'time range',min(x[2] for x in c),max(x[2] for x in c))
    print('waitAll max',max(d['waitAll'] for d in D))
    T=defaultdict(list)
    for d in D:
        for q in d['duty']: T[q[0]].append((d['seed'],q))
    for k,v in T.items():
        b=[q[6] for _,q in v if q[6] is not None]; r=[q[13][0] for _,q in v if q[13]]; nn=sum(1 for _,q in v if q[13] and not q[13][1])
        n=lambda i:[q[i] for _,q in v if q[i] is not None]
        print(k,v[0][1][1],'back max',max(b) if b else None,'null',len(v)-len(b),'late',sum(x>0 for x in b),'leave mean',round(sum(n(7))/len(n(7)),2),'kids in at leave max',max(n(8)),'kact max',max(n(9)),'stand max/mean',max(n(10) or [0]),round(sum(n(10) or [0])/max(1,len(n(10))),2),'far',max(n(11) or [0]),'mean dist',round(sum(n(12) or [0])/max(1,len(n(12))),1),'line release',round(sum(r)/len(r),2) if r else None,max(r) if r else None,'noNod',nn)
