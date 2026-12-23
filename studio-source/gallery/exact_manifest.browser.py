"""Exercises the real local Studio worktable in Chromium with synthetic files only."""
import csv
import functools
import hashlib
import io
import json
import os
import tempfile
import threading
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

from PIL import Image
from playwright.sync_api import expect, sync_playwright


class Handler(SimpleHTTPRequestHandler):
    def log_message(self, *_):
        pass


def photo(path, colour):
    path.parent.mkdir(parents=True, exist_ok=True)
    Image.new('RGB', (1800, 200), colour).save(path, quality=96)
    return path


def digest(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()


def download(page, revision, kind):
    with page.expect_download() as event:
        page.get_by_role('button', name=f'Export v{revision} {kind}', exact=True).click()
    assert event.value.suggested_filename == f'approved-proofs-v{revision}.{kind.lower()}'
    return Path(event.value.path()).read_bytes()


def approve(page, count):
    page.get_by_role('button', name='Review and approve', exact=True).click()
    page.get_by_role('dialog').get_by_role('button', name=f'Approve {count} proofs', exact=True).click()


if __name__ == '__main__':
    root = Path(__file__).resolve().parents[1]
    with tempfile.TemporaryDirectory(prefix='shubhavele-manifest-') as tmp, \
         ThreadingHTTPServer(('127.0.0.1', 0), functools.partial(Handler, directory=str(root))) as server:
        temp = Path(tmp)
        folder = temp / 'Wedding, day 1'
        one = photo(folder / 'Ceremony A' / 'DSC_0001.jpg', 'firebrick')
        two = photo(folder / 'Ceremony B' / 'DSC_0001.jpg', 'royalblue')
        dash = photo(temp / 'direct' / '-portrait.jpg', 'darkgreen')
        quote = photo(temp / 'direct' / "'-portrait.jpg", 'gold')
        suggestion = photo(temp / 'direct' / 'family-only.jpg', 'pink')
        collected = {digest(p): p for p in (one, two, dash, quote)}
        threading.Thread(target=server.serve_forever, daemon=True).start()
        origin = f'http://127.0.0.1:{server.server_address[1]}'
        errors, external = [], []

        with sync_playwright() as pw:
            def open_browser():
                context = pw.chromium.launch_persistent_context(
                    str(temp / 'profile'), executable_path=os.getenv('CHROMIUM_PATH', '/usr/bin/chromium'),
                    headless=True, viewport={'width': 320, 'height': 840}, accept_downloads=True,
                    args=['--no-sandbox', '--disable-dev-shm-usage'],
                )
                def route(request):
                    if request.request.url.startswith(origin + '/'):
                        request.continue_()
                    else:
                        external.append(request.request.url)
                        request.abort()
                context.route('**/*', route)
                page = context.pages[0]
                page.on('pageerror', lambda error: errors.append(str(error)))
                return context, page

            context, page = open_browser()
            page.goto(origin + '/web/#projects')
            page.locator('[data-new]').click()
            page.get_by_label('Project title', exact=True).fill('Exact handoff fixture')
            page.get_by_role('button', name='Create project', exact=True).click()
            page.get_by_role('heading', name='Exact handoff fixture', exact=True).wait_for()
            page.get_by_role('link', name='Gallery', exact=True).click()
            page.get_by_label('Import ceremony').fill('Folder fixture')
            page.get_by_label('Choose a proof folder').set_input_files(str(folder))
            photos = page.locator('.pg-card')
            expect(photos).to_have_count(2)
            page.get_by_label('Import ceremony').fill('Loose fixture')
            page.get_by_label('Choose proof photos').set_input_files([str(dash), str(quote), str(suggestion)])
            expect(page.locator('[data-gallery-status]')).to_have_text('Imported 3 proofs into Loose fixture.')
            page.get_by_label('Filter by ceremony').select_option('')
            expect(photos).to_have_count(5)
            family_card = photos.filter(has=page.get_by_text(suggestion.name, exact=True))
            page.get_by_role('button', name='Family', exact=True).click()
            family_card.locator('[data-pick]').click()
            page.get_by_role('button', name='Couple', exact=True).click()
            for card in photos.all():
                if card.locator('.pg-caption b').text_content() != suggestion.name:
                    card.locator('[data-pick]').click()
            approve(page, 4)
            first_json = download(page, 1, 'JSON')
            first_csv = download(page, 1, 'CSV')
            manifest = json.loads(first_json)
            assert set(manifest) == {'schema', 'revision', 'approved_at', 'rows'}
            assert manifest['schema'] == 'shubhavele.approved-gallery-selection.v1'
            assert manifest['revision'] == 1 and manifest['approved_at']
            rows = manifest['rows']
            assert {row['source_sha256'] for row in rows} == set(collected)
            assert len(rows) == len({row['proof_id'] for row in rows}) == 4
            for row in rows:
                assert set(row) == {'proof_id','ceremony','original_filename','source_relative_path','source_sha256','couple_note'}
                source = collected[row['source_sha256']]
                assert row['original_filename'] == source.name
                assert row['source_relative_path'] == (source.relative_to(temp).as_posix() if source in (one, two) else '')
                assert row['ceremony'] == ('Folder fixture' if source in (one, two) else 'Loose fixture')
            spreadsheet = {row['proof_id']: row for row in csv.DictReader(io.StringIO(first_csv.decode()))}
            assert set(spreadsheet) == {row['proof_id'] for row in rows}
            for row in rows:
                assert row['source_sha256'] == spreadsheet[row['proof_id']]['source_sha256']
                if row['original_filename'] in (dash.name, quote.name):
                    assert spreadsheet[row['proof_id']]['original_filename'] == quote.name
            assert page.evaluate('document.documentElement.scrollWidth <= innerWidth')
            context.close()

            context, page = open_browser()
            page.goto(origin + '/web/#gallery')
            assert download(page, 1, 'JSON') == first_json
            assert download(page, 1, 'CSV') == first_csv
            page.get_by_role('button', name='Family', exact=True).click()
            expect(page.get_by_role('button', name='Export v1 JSON', exact=True)).to_have_count(0)
            expect(page.get_by_role('button', name='Export v1 CSV', exact=True)).to_have_count(0)
            page.get_by_role('button', name='Couple', exact=True).click()
            page.locator('.pg-card').filter(has=page.get_by_text(dash.name, exact=True)).locator('[data-pick]').click()
            approve(page, 3)
            second = json.loads(download(page, 2, 'JSON'))
            assert second['revision'] == 2
            assert {row['source_sha256'] for row in second['rows']} == set(collected) - {digest(dash)}
            assert download(page, 1, 'JSON') == first_json
            assert download(page, 1, 'CSV') == first_csv
            context.close()
        assert not errors and not external, (errors, external)
        print('PASS Local Studio Gallery: exact JSON/unchanged CSV after cold restart; duplicate names, benign punctuation, paths, original hashes, frozen revisions, no overflow at 320px or external requests')
