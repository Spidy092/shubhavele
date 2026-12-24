#!/usr/bin/env python3
"""Freeze seven approved source demo scene fragments into a versioned candidate.
Run after Astro build for exact reviewed source; never regenerate v1 in place after release.
The retained asset pack is content-addressed and provisioned independently.
"""
from pathlib import Path
import argparse, hashlib, json, re

parser=argparse.ArgumentParser()
parser.add_argument('--dist',type=Path,required=True)
parser.add_argument('--out',type=Path,required=True)
args=parser.parse_args()
ids=['rose-post','first-flame','monsoon-plume','blossom-passage','wingbeat','silver-tide','golden-coordinates']
asset_map={}
def remember(path):
    p=args.dist / path.lstrip('/')
    raw=p.read_bytes()
    digest=hashlib.sha256(raw).hexdigest()
    mime='image/webp' if p.suffix=='.webp' else 'font/woff' if p.suffix=='.woff' else 'font/woff2'
    asset_map[digest]={'source':path,'bytes':len(raw),'mime':mime,'sha256':digest}
    return digest
css_paths=list(args.dist.glob('_astro/save-date.*.css'))
if len(css_paths)!=1: raise ValueError('Expected exactly one bundled Save-the-Date stylesheet')
# Astro also embeds small per-page styles inline; the original long-name
# fallback and Kannada font stack live there, not in the shared CSS chunk.
inline_css=[]
for key in ids:
    raw=(args.dist/'save-the-date'/key/'index.html').read_text()
    inline=re.findall(r'<style[^>]*>(.*?)</style>',raw,re.S)
    inline_css.append('\n'.join(inline))
if len(set(inline_css))!=1 or not all(x in inline_css[0] for x in ['data-svt-art-names','data-svt-art-small','data-svt-art-compact']):
    raise ValueError('Expected exact shared inline personalization CSS')
css=css_paths[0].read_text()+'\n'+inline_css[0]
css=re.sub(r'url\((?:["\']?)(/[_a-zA-Z0-9./-]+\.woff2?)(?:["\']?)\)',lambda m:'url([[ASSET:'+remember(m[1])+']])',css)
if re.search(r'url\((?!\[\[ASSET:)',css):raise ValueError('Unexpected dynamic or remote stylesheet URL')
scenes={}
for key in ids:
    raw=(args.dist/'save-the-date'/key/'index.html').read_text()
    article=re.search(r'<article class="svt-scene"[^>]*>.*?</article>',raw,re.S)
    if not article: raise ValueError(key)
    scene=article[0]
    for search,token,count in [('Anika','FIRST',2),('Neel','SECOND',2),('2027-02-14','DATE',1),('14 February 2027','DATE_LABEL',2)]:
        if scene.count(search)!=count:raise ValueError(f'{key} unexpected slot {search}')
        scene=scene.replace(search,'[['+token+']]')
    scene=scene.replace('class="svt-scene"','class="svt-scene" data-svt-personalized="" [[LONG_NAMES]]',1)
    scene,n=re.subn(r'<p class="svt-preview-city" data-svt-preview-city hidden></p>','<p class="svt-preview-city" data-svt-preview-city [[CITY_HIDDEN]]>[[CITY]]</p>',scene)
    if n!=1:raise ValueError('Missing city slot '+key)
    hashes=[]
    def asset(m):
        sha=remember(m[1]);hashes.append(sha);return 'src="[[ASSET:'+sha+']]"'
    scene=re.sub(r'src="(/art/save-date-[a-z-]+\.webp)"',asset,scene)
    if len(hashes)!=1 or re.search(r'src="(?!\[\[ASSET:)',scene):raise ValueError('Unexpected artwork '+key)
    if re.search(r'<script|\son\w+\s*=|<iframe|<form',scene,re.I):raise ValueError('Unexpected executable scene')
    scenes[key]={'article':scene,'art':hashes[0],'duration':int(re.search(r'data-duration="(\d+)"',scene)[1])}
fonts=[h for h in asset_map if asset_map[h]['mime'].startswith('font/')]
source={'sourceRef':'649889157acaca3c871dce74c4b4525ba97fd2b0','version':1,'css':css,'assets':asset_map,'fonts':fonts,'scenes':scenes}
args.out.write_text('// Generated candidate from exact source PR51. Never replace a released version.\nexport const v1 = Object.freeze('+json.dumps(source,ensure_ascii=False,separators=(',',':'))+');\n')
print('scenes=',len(scenes),'assets=',len(asset_map),'bytes=',args.out.stat().st_size)

