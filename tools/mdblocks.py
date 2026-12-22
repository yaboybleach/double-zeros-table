"""Turns a note's Markdown into simple HTML blocks: headings, paragraphs, lists, tables. Used for the Interrogation cards and the Spy Master's Guide."""
import re,html
def inline(s):
    s=re.sub(r'\[\[(?:[^\]|]*\|)?([^\]]*)\]\]',r'\1',s.strip()); s=html.escape(s,quote=False)
    s=re.sub(r'\*\*(.+?)\*\*',r'<b>\1</b>',s); s=re.sub(r'(?<![\w*])\*(?!\s)(.+?)\*(?!\w)',r'<i>\1</i>',s)
    return s.replace('\\|','|')
def cells(l): return [c.strip() for c in re.split(r'(?<!\\)\|',l.strip()[1:-1])]
def blocks(t,shift=0):
    t=re.sub(r'(?s)\A---\n.*?\n---\n','',t); out=[]; L=t.split('\n'); i=0
    while i<len(L):
        l=L[i]
        if not l.strip(): i+=1; continue
        m=re.match(r'(#{1,6}) (.+)',l)
        if m: n=min(6,len(m[1])+shift); out.append(f'<h{n}>{inline(m[2])}</h{n}>'); i+=1; continue
        if l.startswith('|'):
            rows=[]
            while i<len(L) and L[i].startswith('|'): rows.append(cells(L[i])); i+=1
            head,body=rows[0],[r for r in rows[1:] if not all(re.fullmatch(r':?-+:?',c) for c in r)]
            out.append('<div class="tw"><table><thead><tr>'+''.join(f'<th>{inline(c)}</th>' for c in head)+'</tr></thead><tbody>'+''.join('<tr>'+''.join(f'<td>{inline(c)}</td>' for c in r)+'</tr>' for r in body)+'</tbody></table></div>'); continue
        m=re.match(r'(\s*)([-*]|\d+\.) ',l)
        if m:
            tag='ol' if m[2][0].isdigit() else 'ul'; items=[]
            while i<len(L) and re.match(r'\s*([-*]|\d+\.) ',L[i]): items.append(re.sub(r'^\s*([-*]|\d+\.) (\[[ x]\] )?','',L[i])); i+=1
            out.append(f'<{tag}>'+''.join(f'<li>{inline(x)}</li>' for x in items)+f'</{tag}>'); continue
        p=[]
        while i<len(L) and L[i].strip() and not re.match(r'(#{1,6} |\||\s*([-*]|\d+\.) )',L[i]): p.append(L[i]); i+=1
        out.append(f'<p>{inline(" ".join(p))}</p>')
    return out
def sections(t,level=2):
    """[(heading, html)] for each heading of that level; text before the first goes under ''."""
    t=re.sub(r'(?s)\A---\n.*?\n---\n','',t); parts=re.split(rf'(?m)^{"#"*level} (.+)$',t)
    return [('',''.join(blocks(parts[0])))]*(bool(parts[0].strip()))+[(h,''.join(blocks(b))) for h,b in zip(parts[1::2],parts[2::2])]
