"""Builds site/guide.html, the Spy Master's Guide, from the Obsidian note.
Usage: python3 tools/build_guide.py "<vault>/Double Zeros/Gameplay" site/guide.html"""
import sys,re,os,html
sys.path.insert(0,os.path.dirname(__file__)); from mdblocks import blocks,inline
src=open(sys.argv[1].rstrip('/')+"/Spy Master's Guide.md").read()
body=blocks(src); heads=re.findall(r'(?m)^## (.+)$',re.sub(r'(?s)\A---\n.*?\n---\n','',src))
slug=lambda h:re.sub(r'[^a-z0-9]+','-',h.lower()).strip('-')
n=0
for i,b in enumerate(body):
    if b.startswith('<h2>'): body[i]=f'<h2 id="{slug(heads[n])}">{b[4:]}'; n+=1
toc=''.join(f'<li><a href="#{slug(h)}">{inline(h)}</a></li>' for h in heads)
open(sys.argv[2],'w').write(f'''<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>Spy Master's Guide · Double Zeros</title><link rel="stylesheet" href="guide.css"></head>
<body><main class="paper"><header><p class="stamp">DOUBLE ZEROS · FOR THE SPY MASTER</p><h1>Spy Master's Guide</h1><nav aria-label="Contents"><ol>{toc}</ol></nav></header>
{chr(10).join(body)}
<footer><a href="./">Back to the table</a></footer></main></body></html>
''')
print('Wrote',sys.argv[2],len(heads),'sections')
