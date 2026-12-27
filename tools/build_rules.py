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
    specs=[re.sub(r' \(.*\)','',n) for n in re.findall(r'(?m)^- \*\*(.+?)\.\*\*',t[t.index('## Specializations'):t.index('## Masteries')])]
    mast={sp:n for n,sp in re.findall(r'(?m)^- \*\*(.+?) \((.+?)\)\.\*\*',t[t.index('## Masteries'):t.index('## Feats')])}
    cap=re.search(r'## Capstone.*?\n+\*\*(.+?)\.\*\* (.*)',t); f[cap[1]]=md(cap[2]); about=md(re.sub(r'^---.*?---\n','',t,flags=re.S).strip().split('\n')[0])
    feats=re.findall(r'- \*\*(.+?)\.\*\*',t[t.index('## Feats'):t.index('## Capstone')])
    X[s]={'f':f,'p':{k:md(v) for k,v in p.items()},'feats':feats,'core':core,'specs':specs,'mast':mast,'cap':cap[1],'about':about}
I['cls']=X
w=tabs(rd('Inventory Items/Weapons.md')); I['weapon']={r['Weapon']:r for t in w[:3] for r in t}; I['prop']={r['Property']:r['Effect'] for t in w for r in t if 'Property' in r}; I['mode']={r['Mode']:{'cost':int(r['Rounds']),'atk':r['Attack'],'dmg':r['Damage']} for t in w for r in t if 'Rounds' in r}
I['round']={r['Round']:r for t in w for r in t if 'Round' in r}
key=lambda f,k,v:{r[k]:r[v] for r in tabs(rd(f))[0]}
G=lambda f,k:{r[k]:r for t in tabs(rd(f)) for r in t if k in r}
I['gadget']=G('Inventory Items/Gadgets.md','Gadget'); I['special']=G('Inventory Items/Special Gear.md','Item')
I['kit']={r['Kit']:r for r in tabs(rd('Inventory Items/Toolkits.md'))[0]}
I['feat']={r['General feat']:r['What it does']+'.' for r in tabs(rd('Character Creation/General Feats.md'))[0]}
bk=tabs(rd('Character Creation/Backgrounds.md')); hb={r['Background']:r for r in bk[1]}
I['bg']={r['Background']:{'about':r['Before the agency'],'skills':r['Two skills'].split(', '),'kit':r['Background kit'],'habit':hb[r['Background']]['Old habit'],'t':hb[r['Background']]['What it does'],'loose':hb[r['Background']]['Loose end']} for r in bk[0]}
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
I['med']={r['Treatment']:f"{r['Effect']}. <i>Needs:</i> {r['Needs']}. <i>Takes:</i> {r['Anyone']}. With Medicine: {r['Medicine proficiency']}. Field Medic: {r['Field Medic']}." for r in tabs(rd('Inventory Items/MedKit.md'))[0]}
I['boni']={k:dict((a,int(n)) for n,a in re.findall(r'\+(\d) ([A-Z]{3})',v['p']['Stat bonus'].split('.')[0])) for k,v in X.items()}
ch=tabs(rd('Rules/Chases.md')); mn=lambda v:int(v.replace('−','-').replace('+',''))
I['vehicle']={re.sub(r' \(.*\)','',r['Vehicle']):{'speed':mn(r['Speed']),'handling':mn(r['Handling']),'mass':r['Mass'],'dur':int(r['Durability']),'ac':int(r['AC']),'armor':int(r['Armor']),'seats':r['Seats'],'profile':r['Profile'],'cost':r['Cost']} for t in ch for r in t if 'Vehicle' in r}
I['comp']={k:[r[c] for t in ch for r in t if 'On foot' in r] for k,c in (('foot','On foot'),('wheels','In a vehicle'))}
# Enemies. A block is a stats table, weapons written as 'Name (dice, range, ammo)' or listed in a table, and bulleted abilities under Traits, Actions and Reactions.
MARKS={'Sniper','Special Operator','Rogue Agent'} # the Marksman tag: only these land true headshots with a firearm
ARMS=I['weapon']; TIER={'Thug':'Mook','Security Guard':'Mook','Bodyguard':'Professional','CounterSpy':'Professional','Mercenary':'Professional','Special Operator':'Elite','Rogue Agent':'Named'}; FOE={}
AMMO=r'(\d+) (attacks per (?:mag|belt)|rounds|rockets)'
def ability(n,t):  # what an ability lets the Spy Master press, read from its own words
    o={'n':n,'t':md(t)}; p=re.sub(r'\[\[(?:[^\]|]*\|)?([^\]]*)\]\]|\*',r'\1',t)
    m=re.search(r'\b([A-Z]{3})(?: or ([A-Z]{3}))? save at DC (\d+)',p); k=re.search(r'(\w+) check at DC (\d+)',p); z=re.search(r'Saves are at DC (\d+)',p)
    if m: o['ask']=['save:'+x for x in m.group(1,2) if x]; o['dc']=int(m[3])
    elif k: o['ask']=['skill:'+k[1]]; o['dc']=int(k[2])
    elif z: o['ask']=['save:DEX','save:CON'] if 'gas' in p else ['save:DEX']; o['dc']=int(z[1])
    m=re.search(r'(?i)\bonce per (phase|mission)',p)
    if m: o['uses']=[1,m[1]]
    if 'One cartridge' in p: o['uses']=[1,'cartridge']
    m=re.search(r'(\d+) Spycraft Points',p)
    if m: o['uses']=[int(m[1]),'mission']
    m=re.search(r'or takes (\d+d\d+)',p)
    if m: o['dice']=m[1]
    m=re.search(r'Uses (\d+) attacks of ammo',p)
    if m: o['ammo']=int(m[1])
    if p.startswith('Attack against a target'): o['atk']=1
    if n=='Close Calls': o['calls']=1
    return o
for f,tier in TIER.items():
    parts=re.split(r'(?m)^## (.+)$',rd(f'NPC Stat Blocks/{f}.md')); n=lambda v:int(re.sub('[^0-9-]','',v.replace('−','-')) or 0)
    intro=lambda b:md(next((l for l in re.sub(r'(?s)^---.*?---\n','',b).split('\n| HP')[0].strip().split('\n') if l and not re.match(r'[|*#-]',l)),''))
    alert=lambda b:md((re.search(r'(?m)^\*\*Alert.*?\*\* (.*)$',b) or ['',''])[1]); top=parts[0]
    for name,b in [({'CounterSpy':'Counter-spy'}.get(f,f),top)]+list(zip(parts[1::2],parts[2::2])):
        t=next((t[0] for t in tabs(b) if 'HP' in t[0]),None)
        if not t: continue
        gear=re.search(r'(?m)^\*\*(?:Gear|Weapons):\*\* (.*)$',b); line=gear[1] if gear else ''
        w=[(r['Weapon'],r['Damage'].split()[0],'' if r['Range']=='Melee' else r['Range'],re.search(AMMO,r['Notes'])) for t2 in tabs(b) for r in t2 if 'Weapon' in r]
        for a,d,rest in re.findall(r'(?:^|[:,] ?|, )\s*([\w][\w\- ]*?) \((\d+d\d+(?:\+\d+)?)([^)]*)\)',line): w.append((a,d,(re.search(r'\d+/\d+',rest) or [''])[0],re.search(AMMO,rest)))
        W=[]
        for a,d,rng,am in w:
            key=next((k for k in ARMS if a.lower()==k.lower() or a.startswith(k+' ')),'') if a!='Knife' else ''
            kind='blade' if a=='Knife' else 'blunt' if re.match('(?i)bat|fists',a) else 'blast' if key and 'launcher' in ARMS[key]['Class'] else 'gun'
            W.append([a[0].upper()+a[1:],d,kind]+([{**({'r':rng} if rng else {}),**({'m':int(am[1]),'u':am[2].replace('attacks per ','')} if am else {}),**({'k':key} if key else {})}] if rng or am or key else []))
        sec={h:[ability(*q) for q in re.findall(r'(?m)^- \*\*(.+?)\.?\*\* (.*)$',x)] for h,x in re.findall(r'(?ms)^\*\*(Traits|Actions|Reactions)\*\*\n(.*?)(?=^\*\*|^## |\Z)',b)}
        after=b[b.rfind('\n- '):].strip().split('\n\n')[1:] if '\n- ' in b else []; note=' '.join(md(x) for x in after if not x.startswith('**'))
        FOE[re.sub(r' \(.*\)','',name)]={'tier':tier,'marksman':re.sub(r' \(.*\)','',name) in MARKS or bool(re.search(r'(?im)^\*\*Tags?:\*\*.*\bMarksman\b',b)),'hp':n(t['HP']),'ac':n(t['AC']),'atk':n(t['Attack']),'per':t['Perception'],'saves':t['Saves'],'dex':n((re.search(r'DEX (\S+)',t['Saves']) or [0,'0'])[1]),'vest':bool(re.search(r'Kevlar vest|Plate carrier',b)),'w':W,
            'about':intro(b) or intro(top),'gear':md(line),'traits':sec.get('Traits',[]),'acts':sec.get('Actions',[]),'reacts':sec.get('Reactions',[]),'alert':alert(b) or alert(top),**({'note':note} if note else {})}
rub=tabs(rd('NPC Stat Blocks/Enemy Rubric.md')); I['fvar']={r['Variant']:{'t':r['Changes'],'use':r['Use for']} for t in rub for r in t if 'Variant' in r and 'Changes' in r}
I['ftier']={r['Tier']:{'breaks':r['Breaks when'],'down':r['Silent Takedown']} for t in rub for r in t if 'Breaks when' in r}
# Danger Rating: the combat factors, so a test can check the site's copy against the notes
num=lambda v:float(v.replace('×',''))
I['cf']={'agent':{k:[num(r[c]) for t in rub if t and 'CL' in t[0] and 'Bruiser' in t[0] for r in t] for k,c in (('light','Faceman, Handler, Infiltrator, Tech Operative'),('Sharpshooter','Sharpshooter'),('Bruiser','Bruiser'))},
 'foe':{r['Enemy']:num(r['CF']) for t in rub for r in t if 'CF' in r and 'Enemy' in r},'variant':{r['Variant']:num(r['CF multiplier']) for t in rub for r in t if 'CF multiplier' in r}}
# Interrogation: one card for each heading
sys.path.insert(0,__import__('os').path.dirname(__file__)); from mdblocks import sections
I['intg']=[[h or 'Interrogation',b] for h,b in sections(rd('Rules/Interrogation.md'))]
# Rules as written: the intro, then one card for each heading under it
gr=rd('Rules/General Rules.md'); raw=re.search(r'(?ms)^## Rules as Written and Rulings\n(.*?)(?=^## )',gr)[1]; hd=re.split(r'(?m)^### (.+)$',raw); blk=lambda b:'<br><br>'.join(md(l[2:] if l.startswith('- ') else l) for l in b.strip().split('\n') if l)
I['raw']={'Rules as written and rulings':blk(hd[0])}|{h:'<br><br>'.join(f"<b>{r['Rules as written']}.</b><br>A ruling could be: {r['A ruling could be'][0].lower()+r['A ruling could be'][1:]}." for r in tabs(b)[0]) if '\n| ' in b else blk(b) for h,b in zip(hd[1::2],hd[2::2])}
json.dump(I,open(sys.argv[2],'w'),ensure_ascii=False,indent=1)
foes=sys.argv[2].replace('rules.json','foes.json'); assert foes!=sys.argv[2]
json.dump(FOE,open(foes,'w'),ensure_ascii=False,indent=1)
print('Wrote',sys.argv[2],'and',foes)
