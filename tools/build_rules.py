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
w=tabs(rd('Inventory Items/Weapons.md')); I['weapon']={r['Weapon']:r for t in w[:3] for r in t}; I['prop']={r['Property']:r['Effect'] for t in w for r in t if 'Property' in r}; I['mode']={r['Mode']:{'cost':int(r['Rounds']),'atk':r['Attack'],'dmg':r['Damage']} for t in w for r in t if 'Rounds' in r}
I['round']={r['Round']:r for t in w for r in t if 'Round' in r}
key=lambda f,k,v:{r[k]:r[v] for r in tabs(rd(f))[0]}
G=lambda f,k:{r[k]:r for t in tabs(rd(f)) for r in t if k in r}
I['gadget']=G('Inventory Items/Gadgets.md','Gadget'); I['special']=G('Inventory Items/Special Gear.md','Item')
I['kit']={r['Kit']:r for r in tabs(rd('Inventory Items/Toolkits.md'))[0]}
I['interro']={r['Interrogation use']:r['Effect'] for t in tabs(rd('Inventory Items/Toolkits.md')) for r in t if 'Interrogation use' in r}
# Field items are used up, signature gear stays with the agent. Compromised gear is for the Spy Master only, so it never goes in this file.
I['field']={}
for t in tabs(rd('Inventory Items/Field Items.md')):
    for r in t:
        if 'Item' in r: I['field'][r['Item']]={'Action':r['Action'],'Effect':r['Effect']}
        if 'Magazine' in r: I['field'][r['Magazine']+' magazine']={'Action':'Reload','Effect':'While it\'s loaded: '+r['Effect while loaded'][0].lower()+r['Effect while loaded'][1:],'Mag':1}
I['sig']={r['Signature item']:{'Stamp':h,'Uses':r['Uses'],'Effect':r['What it does'],'Catch':r['The catch']} for h,b in re.findall(r'(?ms)^## (.+?)\n(.*?)(?=^## |\Z)',rd('Inventory Items/Signature Gear.md')) for t in tabs(b) for r in t if 'Signature item' in r}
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
ch=tabs(rd('Rules/Chases.md')); mn=lambda v:int(v.replace('−','-').replace('+',''))
I['vehicle']={re.sub(r' \(.*\)','',r['Vehicle']):{'speed':mn(r['Speed']),'handling':mn(r['Handling']),'mass':r['Mass'],'dur':int(r['Durability']),'ac':int(r['AC']),'armor':int(r['Armor']),'seats':r['Seats'],'profile':r['Profile'],'cost':r['Cost']} for t in ch for r in t if 'Vehicle' in r}
I['comp']={k:[r[c] for t in ch for r in t if 'On foot' in r] for k,c in (('foot','On foot'),('wheels','In a vehicle'))}
# Enemies, for the combat tracker. A block is a stats table plus any weapon written as 'Name (dice' or listed in a table.
ARMS=I['weapon']; TIER={'Thug':'Mook','Security Guard':'Mook','Bodyguard':'Professional','CounterSpy':'Professional','Mercenary':'Professional','Special Operator':'Elite','Rogue Agent':'Named'}; FOE={}
for f,tier in TIER.items():
    parts=re.split(r'(?m)^## (.+)$',rd(f'NPC Stat Blocks/{f}.md')); n=lambda v:int(re.sub('[^0-9-]','',v.replace('−','-')) or 0)
    for name,b in [({'CounterSpy':'Counter-spy'}.get(f,f),parts[0])]+list(zip(parts[1::2],parts[2::2])):
        t=next((t[0] for t in tabs(b) if 'HP' in t[0]),None)
        if not t: continue
        w=[(r['Weapon'],r['Damage'].split()[0]) for t2 in tabs(b) for r in t2 if 'Weapon' in r]+re.findall(r'(?:^|[:,] ?\**|, )\s*([\w][\w\- ]*?) \((\d+d\d+(?:\+\d+)?)',b[b.find('**Gear:')if '**Gear:' in b else b.find('**Weapons:'):].split('\n')[0])
        FOE[re.sub(r' \(.*\)','',name)]={'tier':tier,'hp':n(t['HP']),'ac':n(t['AC']),'atk':n(t['Attack']),'per':t['Perception'],'saves':t['Saves'],'dex':n((re.search(r'DEX (\S+)',t['Saves']) or [0,'0'])[1]),'vest':bool(re.search(r'Kevlar vest|Plate carrier',b)),
            'w':[[a[0].upper()+a[1:],d,'blade' if a=='Knife' else 'blunt' if re.match('(?i)bat|fists',a) else 'blast' if a in ARMS and 'launcher' in I['weapon'][a]['Class'] else 'gun'] for a,d in w]}
json.dump(I,open(sys.argv[2],'w'),ensure_ascii=False,indent=1)
foes=sys.argv[2].replace('rules.json','foes.json'); assert foes!=sys.argv[2]
json.dump(FOE,open(foes,'w'),ensure_ascii=False,indent=1)
print('Wrote',sys.argv[2],'and',foes)
