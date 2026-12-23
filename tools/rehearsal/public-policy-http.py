#!/usr/bin/env python3
"""Guest-readiness probe for final Shubhavele URLs; no login, cookies, redirect follow or writes.
Only checks static HTML structure, not legal adequacy, live sign-in, Google's decision or site UX.
Run on demand; it never publishes anything.
"""
from html.parser import HTMLParser
import json
import re
import sys
from urllib.error import HTTPError, URLError
from urllib.parse import urljoin
from urllib.request import build_opener, HTTPRedirectHandler, Request

ORIGIN = "https://shubhavele.life"
LIMIT = 1024 * 1024
PAGES = ("/", "/privacy/", "/terms/", "/contact/")

class PublicHTML(HTMLParser):
    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.headings, self.links, self.words, self.stack = [], [], [], []
        self.blocked = 0
        self.base = None
    def handle_starttag(self, tag, attrs):
        props = dict(attrs)
        if tag == "base" and self.base is None and props.get("href"): self.base = props["href"]
        void = tag in {"area","base","br","col","embed","hr","img","input","link","meta","param","source","track","wbr"}
        ignored = tag in {"script","style","template","title","head"} or "hidden" in props or (props.get("aria-hidden") or "").lower()=="true"
        active_link = None
        if tag == "a" and props.get("href") and not self.blocked and not ignored:
            active_link = {"href":props["href"], "name":[props.get("aria-label") or ""]}
            self.links.append(active_link)
        if not void:
            self.stack.append((tag, ignored, active_link))
            if ignored: self.blocked += 1
        if self.blocked or ignored: return
        if tag == "img" and props.get("alt"):
            for _,_,a in reversed(self.stack):
                if a is not None:
                    a["name"].append(props["alt"]); break
        if tag == "h1": self.headings.append([])
    def handle_startendtag(self, tag, attrs):
        self.handle_starttag(tag, attrs)
        self.handle_endtag(tag)
    def handle_endtag(self, tag):
        for i in range(len(self.stack)-1,-1,-1):
            if self.stack[i][0]==tag:
                self.blocked -= sum(ignored for _,ignored,_ in self.stack[i:])
                del self.stack[i:]
                break
    def handle_data(self, data):
        if self.blocked: return
        self.words.append(data)
        for _,_,a in reversed(self.stack):
            if a is not None: a["name"].append(data); break
        if self.headings and any(tag=="h1" for tag,_,_ in self.stack): self.headings[-1].append(data)

def normalized(text):
    return " ".join(text.split()).casefold()

def inspect_public(read):
    defects, docs = [], {}
    for path in PAGES:
        try:
            status, mime, raw = read(ORIGIN+path)
            if status!=200 or mime.split(";",1)[0].strip().lower()!="text/html":
                defects.append(path+" not-direct-200-html"); continue
            if len(raw)>LIMIT: defects.append(path+" too-large"); continue
            doc=PublicHTML(); doc.feed(raw.decode("utf-8","strict")); doc.close()
            docs[path]=doc
            if not any(normalized(" ".join(h)) for h in doc.headings): defects.append(path+" no-static-heading")
        except (OSError, UnicodeError, ValueError, URLError):
            defects.append(path+" unreadable")
    home=docs.get("/")
    if home:
        try:
            base=urljoin(ORIGIN+"/",home.base or "")
            named_links=[urljoin(base,a["href"]) for a in home.links if normalized(" ".join(a["name"]))]
        except ValueError: named_links=[]
        for path,label in (("/privacy/","privacy"),("/terms/","terms"),("/contact/","contact")):
            if ORIGIN+path not in named_links:
                defects.append("/ missing-exact-"+label+"-link")
    for path,label in (("/privacy/","privacy"),("/terms/","terms"),("/contact/","contact")):
        doc=docs.get(path)
        if not doc: continue
        headings=[normalized(" ".join(h)) for h in doc.headings]
        if home is not None and normalized(" ".join(doc.words))==normalized(" ".join(home.words)):
            defects.append(path+" catalogue-fallback")
        if not any(re.search(r"\b"+label+r"\b",h) for h in headings):
            defects.append(path+" missing-policy-heading")
    return {"status":"blocked" if defects else "structural-check-only","defects":defects}

class NoRedirect(HTTPRedirectHandler):
    def redirect_request(self,*_): return None

def public_read(url):
    # Explicitly fixed origin/paths only. A redirect is a failed check, not an instruction.
    if url not in [ORIGIN+p for p in PAGES]: raise ValueError("unapproved url")
    request=Request(url,headers={"Accept":"text/html","User-Agent":"Shubhavele-public-policy-readiness/1"})
    try:
        with build_opener(NoRedirect).open(request,timeout=15) as result:
            return result.status,result.headers.get("Content-Type",""),result.read(LIMIT+1)
    except HTTPError as err:
        return err.code,err.headers.get("Content-Type",""),b""

if __name__=="__main__":
    if sys.argv[1:]!=["--check-public"]:
        print("Use --check-public for four unauthenticated reads of the final domain; no checks run by default.",file=sys.stderr)
        raise SystemExit(2)
    result=inspect_public(public_read)
    print(json.dumps(result,sort_keys=True))
    raise SystemExit(0 if result["status"]=="structural-check-only" else 2)
