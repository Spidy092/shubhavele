import importlib.util
from pathlib import Path
import unittest

src=Path(__file__).resolve().parents[1]/"tools"/"rehearsal"/"public-policy-http.py"
spec=importlib.util.spec_from_file_location("public_policy_http",src)
module=importlib.util.module_from_spec(spec)
spec.loader.exec_module(module)
home='<h1>Fictional invite</h1><a href="/privacy/">Privacy</a><a href="/terms/">Terms</a><a href="/contact/">Contact</a>'
privacy='<h1>Privacy policy</h1><p>Fixture only.</p>'
contact='<h1>Contact us</h1>'
def inspect(overrides=None):
    entries={k:(200,"text/html; charset=utf-8",html.encode()) for k,html in zip(module.PAGES,[home,privacy,'<h1>Terms of use</h1>',contact])}
    entries.update(overrides or {})
    calls=[]
    def read(url):
        calls.append(url); return entries[url.removeprefix(module.ORIGIN)]
    result=module.inspect_public(read)
    assert calls==[module.ORIGIN+p for p in module.PAGES]
    return result

class PublicPolicyTests(unittest.TestCase):
    def test_the_only_release_target_is_the_final_pages_origin(self):
        self.assertEqual(module.ORIGIN,"https://shubhavele.life")
        for url in ["https://live.shubhavele.life/privacy/","https://studio-pilot.shubhavele.life/contact/"]:
            with self.assertRaises(ValueError):
                module.public_read(url)
    def test_structure_does_not_claim_approval(self):
        self.assertEqual(inspect(),{"status":"structural-check-only","defects":[]})
    def test_same_catalogue_200_reproduces_live_defect(self):
        body=b"<h1>Every celebration starts with an invitation.</h1><p>Our collection.</p>"
        r=inspect({k:(200,"text/html",body) for k in module.PAGES})
        self.assertIn("/ missing-exact-privacy-link",r["defects"])
        for k in module.PAGES[1:]:
            self.assertIn(k+" catalogue-fallback",r["defects"])
            self.assertIn(k+" missing-policy-heading",r["defects"])
    def test_redirect_or_login_wall_does_not_pass(self):
        for status,ctype,html,expected in [(302,"text/html",b"", "not-direct-200-html"),(401,"text/html",b"", "not-direct-200-html"),
             (200,"application/json",b"{}", "not-direct-200-html"),(200,"text/html",b"<h1>Sign in</h1>", "missing-policy-heading")]:
            self.assertIn("/privacy/ "+expected,inspect({"/privacy/":(status,ctype,html)})["defects"])
    def test_hidden_anchor_and_external_link_do_not_count(self):
        body=b'<h1>Hello</h1><div hidden><a href="/privacy/">No</a></div><a href="https://other.test/privacy/">No</a>'
        self.assertIn("/ missing-exact-privacy-link",inspect({"/":(200,"text/html",body)})["defects"])
    def test_document_base_and_empty_links_do_not_launder_a_privacy_link(self):
        for html in [b'<head><base href="https://elsewhere.test/"></head><h1>Home</h1><a href="/privacy/">Policy</a>',
                     b'<h1>Home</h1><a href="/privacy/"></a>']:
            self.assertIn("/ missing-exact-privacy-link",inspect({"/":(200,"text/html",html)})["defects"])
    def test_oversize_or_malformed_data_is_blocked(self):
        for data,key in [(b"a"*(module.LIMIT+1),"too-large"),(b"\xff","unreadable")]:
            self.assertIn("/privacy/ "+key,inspect({"/privacy/":(200,"text/html",data)})["defects"])

if __name__=="__main__": unittest.main()
