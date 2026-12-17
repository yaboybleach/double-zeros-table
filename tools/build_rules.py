"""Builds site/rules.json from the Obsidian notes.
Usage: python3 tools/build_rules.py "<vault>/Double Zeros/Gameplay" site/rules.json"""
import re,json,html
import sys
B=sys.argv[1].rstrip('/')+'/'  # path to the vault's Double Zeros/Gameplay folder
rd=lambda p:open(B+p).read()
def md(s):
    s=re.sub(r'\[\[(?:[^\]|]*\|)?([^\]]*)\]\]',r'\1',s.strip()); s=html.escape(s,quote=False)
    s=re.sub(r'\*\*(.+?)\*\*',r'<b>\1</b>',s); return re.sub(r'\*(.+?)\*',r'<i>\1</i>',s)
def tabs(t):
    out=[];cur=[]
    for l in t.split('\n')+['']:
        if l.startswith('|'): cur.append([md(c) for c in l.strip().strip('|').split(' | ')] if 0 else [md(c) for c in re.split(r'(?<!\\)\|',l.strip()[1:-1])])
        elif cur: out.append([dict(zip(cur[0],r)) for r in cur[2:]]);cur=[]
    return out
I={}
X={}
for s in ['Bruiser','Faceman','Handler','Infiltrator','Sharpshooter','Tech Operative']:
    t=rd(f'Skillset/{s}.md'); f={}
    for m in re.finditer(r'(?m)^- \*\*(?:CL(\d) — )?(.+?)\.\*\* (.*(?:\n  - .*)*)',t):
        f[re.sub(r' \(.*\)','',m[2])]=md(m[3].split('\n')[0])+''.join('<br>'+md(x[4:]) for x in m[3].split('\n')[1:])
    p={r[0]:r[1] for r in re.findall(r'(?m)^\| ([A-Z][^|]*?) \| (.*?) \|$',t)}
    core=[[int(c),re.sub(r' \(.*\)','',n)] for c,n in re.findall(r'(?m)^- \*\*CL(\d) — (.+?)\.\*\*',t)]
    specs=[re.sub(r' \(.*\)','',n) for n in re.findall(r'(?m)^- \*\*(.+?)\.\*\*',t[t.index('## Specializations'):t.index('## Feats')])]
    cap=re.search(r'## Capstone.*?\n+\*\*(.+?)\.\*\* (.*)',t); f[cap[1]]=md(cap[2]); about=md(re.sub(r'^---.*?---\n','',t,flags=re.S).strip().split('\n')[0])
    feats=re.findall(r'- \*\*(.+?)\.\*\*',t[t.index('## Feats'):t.index('## Capstone')])
    X[s]={'f':f,'p':{k:md(v) for k,v in p.items()},'feats':feats,'core':core,'specs':specs,'cap':cap[1],'about':about}
I['cls']=X
w=tabs(rd('Inventory Items/Weapons.md')); I['weapon']={r['Weapon']:r for t in w[:3] for r in t}; I['prop']={r['Property']:r['Effect'] for r in w[3]}
key=lambda f,k,v:{r[k]:r[v] for r in tabs(rd(f))[0]}
G=lambda f,k:{r[k]:r for r in tabs(rd(f))[0]}
I['gadget']=G('Inventory Items/Gadgets.md','Gadget'); I['special']=G('Inventory Items/Special Gear.md','Item')
I['kit']={r['Kit']:r for r in tabs(rd('Inventory Items/Toolkits.md'))[0]}
I['poison']=next(t for t in tabs(rd('Inventory Items/Toolkits.md')) if 'Poison' in t[0])
la=tabs(rd('Inventory Items/Loadouts and Armor.md')); I['armor']={r['Armor']:r for t in la for r in t if 'Armor' in r and 'AC' in r}; I['load']={r['Variant']:r for t in la for r in t if 'Variant' in r}
I['tier']={r['Tier']:r for t in la for r in t if 'Tier' in r and 'Spare mags' in r}
I['skill']={r['Skill']:r['Covers']+'.<br><i>At DC 15:</i> '+r['Example at DC 15']+'.' for r in tabs(rd('Character Creation/Skills.md'))[0]}
a=rd('Features/Actions and Abilities.md'); I['act']={r['Action']:r['What it does'] for r in tabs(a)[0]}
arrow=lambda t:{md(k):md(v) for k,v in re.findall(r'(?m)^- (.+?) → (.*)$',t)}
I['bonus']=arrow(a[a.index('## Bonus'):a.index('## Reactions')]); I['react']=arrow(a[a.index('## Reactions'):a.index('## Spycraft')]); I['spy']=arrow(a[a.index('### 1 Point'):])
I['cond']={re.sub('<.*?>','',r['Condition']):r['Effect']+'. <i>Ends:</i> '+r['Ends when']+'.' for t in tabs(rd('Rules/Conditions.md')) for r in t if 'Condition' in r}
I['condg']={g:[x for x in re.findall(r'(?m)^\| \*\*(.+?)\*\* \|',b)] for g,b in re.findall(r'(?ms)^## (.+?)\n(.*?)(?=^## |\Z)',rd('Rules/Conditions.md')) if '\n| **' in b}
I['med']={r['Action']:r['Cost']+'. '+r['Effect']+'.' for r in tabs(rd('Inventory Items/MedKit.md'))[0]}
I['boni']={k:dict((a,int(n)) for n,a in re.findall(r'\+(\d) ([A-Z]{3})',v['p']['Stat bonus'].split('.')[0])) for k,v in X.items()}
json.dump(I,open(sys.argv[2],'w'),ensure_ascii=False,indent=1)
print('Wrote',sys.argv[2])
