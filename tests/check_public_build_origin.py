#!/usr/bin/env python3
"""Offline verification of build output only. This does not deploy or call the host."""
import json, sys
from pathlib import Path
from html.parser import HTMLParser
from urllib.parse import urlsplit
from xml.etree.ElementTree import parse

base=Path(sys.argv[1]); target=sys.argv[2]
if target not in ('apex','live'):
    raise SystemExit('target must be apex or live')
host='shubhavele.life' if target=='apex' else 'live.shubhavele.life'
origin=f'https://{host}'
def same_origin(value):
    u=urlsplit(value)
    if u.scheme!='https' or u.netloc!=host or u.username or u.password:
        raise ValueError(f'Unexpected origin in public catalogue metadata: {value}')
def check(value,expected):
    if value!=expected:raise ValueError(f'Wrong build metadata: {value} != {expected}')
class Head(HTMLParser):
    def __init__(self):super().__init__();self.c=[];self.o=[];self.i=[];self.t=[];self.ld=[];self.inld=False
    def handle_starttag(self,tag,attrs):
        a=dict(attrs)
        if tag=='link' and a.get('rel')=='canonical':self.c.append(a.get('href'))
        if tag=='meta' and a.get('property')=='og:url':self.o.append(a.get('content'))
        if tag=='meta' and a.get('property')=='og:image':self.i.append(a.get('content'))
        if tag=='meta' and a.get('name')=='twitter:image':self.t.append(a.get('content'))
        if tag=='script' and a.get('type')=='application/ld+json':self.inld=True
    def handle_data(self,data):
        if self.inld:self.ld.append(data)
    def handle_endtag(self,tag):
        if tag=='script':self.inld=False

def validate():
    robots=(base/'robots.txt').read_text();check(robots,f'User-agent: *\nAllow: /\n\nSitemap: {origin}/sitemap.xml\n')
    ns={'s':'http://www.sitemaps.org/schemas/sitemap/0.9'}
    locs=[e.text for e in parse(base/'sitemap.xml').findall('s:url/s:loc',ns)]
    if len(locs)!=len(set(locs)) or origin+'/' not in locs or origin+'/save-the-date/' not in locs:raise ValueError('Missing or duplicate catalogue URLs')
    for loc in locs:
        same_origin(loc);u=urlsplit(loc)
        if u.query or u.fragment or not u.path.endswith('/'):raise ValueError('Unexpected sitemap URL')
        if not( u.path=='/' or u.path=='/research/competitors/' or u.path.startswith(('/invitations/','/save-the-date/'))):raise ValueError('Out-of-scope sitemap route')
        entry=base/u.path.lstrip('/')/'index.html'
        h=Head();h.feed(entry.read_text());check(h.c,[loc]);check(h.o,[loc])
        if not h.i or not h.t:raise ValueError(f'Missing social preview image: {u.path}')
        for img in h.i+h.t:same_origin(img)
        graph=json.loads(''.join(h.ld))['@graph']
        if not any(n.get('@type')=='WebPage' and n.get('url')==loc for n in graph):raise ValueError('JSON-LD WebPage identity mismatch')
        def verify(v):
            if isinstance(v,dict):
                for k,item in v.items():
                    if k in ('url','@id','item') and isinstance(item,str):same_origin(item)
                    verify(item)
            elif isinstance(v,list):
                for item in v:verify(item)
        verify(graph)
    print(f'{target}: {len(locs)} sitemap entries, matching canonical, social URLs and structured data; same-origin robots sitemap')
if __name__=='__main__':validate()
