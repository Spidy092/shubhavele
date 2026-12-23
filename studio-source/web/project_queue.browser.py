"""Real Chromium test of the browser-only Studio production queue."""
import functools
import os
import tempfile
import threading
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

from playwright.sync_api import expect, sync_playwright


class Handler(SimpleHTTPRequestHandler):
    def log_message(self, *_):
        pass


def create_client(page, name, email):
    page.get_by_role('link', name='Clients', exact=True).click()
    page.get_by_role('button', name='New client', exact=True).click()
    page.get_by_label('Client name', exact=True).fill(name)
    page.get_by_label('Email (optional)', exact=True).fill(email)
    page.get_by_role('button', name='Create client', exact=True).click()
    expect(page.get_by_role('heading', name=name, exact=True)).to_be_visible()


def create_project(page, title, client, venue, stage):
    page.get_by_role('link', name='Projects', exact=True).click()
    page.get_by_role('button', name='New project', exact=True).click()
    page.get_by_label('Project title', exact=True).fill(title)
    page.get_by_role('dialog').locator('select[name=clientId]').select_option(label=client)
    page.get_by_label('Venue', exact=True).fill(venue)
    page.get_by_role('dialog').locator('select[name=stage]').select_option(label=stage)
    page.get_by_role('button', name='Create project', exact=True).click()
    expect(page.get_by_role('heading', name=title, exact=True)).to_be_visible()


def read_storage(page):
    return page.evaluate('Object.entries(localStorage).sort()')


if __name__ == '__main__':
    root = Path(__file__).resolve().parents[1]
    with tempfile.TemporaryDirectory(prefix='shubhavele-queue-') as temp, \
         ThreadingHTTPServer(('127.0.0.1', 0), functools.partial(Handler, directory=str(root))) as server:
        threading.Thread(target=server.serve_forever, daemon=True).start()
        origin = f'http://127.0.0.1:{server.server_address[1]}'
        errors, external = [], []

        with sync_playwright() as pw:
            def open_browser(profile, width):
                browser = pw.chromium.launch_persistent_context(
                    str(Path(temp) / profile), executable_path=os.getenv('CHROMIUM_PATH', '/usr/bin/chromium'),
                    headless=True, viewport={'width': width, 'height': 840}, args=['--no-sandbox', '--disable-dev-shm-usage'],
                )
                def route(request):
                    if request.request.url.startswith(origin + '/'):
                        request.continue_()
                    else:
                        external.append(request.request.url)
                        request.abort()
                browser.route('**/*', route)
                page = browser.pages[0]
                page.on('pageerror', lambda error: errors.append(str(error)))
                return browser, page

            for width in (320, 390, 1280):
                profile = 'studio-' + str(width)
                browser, page = open_browser(profile, width)
                page.goto(origin + '/web/#projects')
                create_client(page, 'ಲಾವಣ್ಯ Studio client', 'contact-a@example.test')
                create_client(page, 'Independent fixture', 'secret-fixture-b@example.test')
                create_project(page, 'Monsoon Portraits', 'ಲಾವಣ್ಯ Studio client', 'Madikeri Hall', 'Album design')
                create_project(page, 'Sangeet Edit', 'ಲಾವಣ್ಯ Studio client', 'Mysuru Garden', 'Ready for delivery')
                create_project(page, 'Family Reception', 'Independent fixture', 'Bengaluru Atrium', 'Planning')
                chosen = page.locator('#sk-project-select').input_value()
                before = read_storage(page)
                page.get_by_role('link', name='Projects', exact=True).click()

                search = page.get_by_role('searchbox', name='Search projects')
                stage = page.get_by_role('combobox', name='Filter by stage')
                summary = page.locator('[data-project-count]')
                results = page.locator('#project-results')
                reset = page.get_by_role('button', name='Clear filters', exact=True)
                expect(search).to_be_visible(timeout=3000)
                expect(summary).to_have_text('4 of 4 projects')
                expect(results.locator('article')).to_have_count(4)
                search.focus()
                page.keyboard.type('madikeri')
                expect(search).to_be_focused()
                expect(results.locator('article')).to_have_count(1)
                expect(results.get_by_role('heading', name='Monsoon Portraits', exact=True)).to_be_visible()
                expect(summary).to_have_text('1 of 4 projects')
                search.fill('ಲಾವಣ್ಯ Mysuru')
                expect(results.get_by_role('heading', name='Sangeet Edit', exact=True)).to_be_visible()
                expect(results.locator('article')).to_have_count(1)

                # A native keyboard choice keeps focus as only the results redraw.
                stage.focus()
                page.keyboard.press('ArrowDown')
                expect(stage).to_be_focused()
                expect(stage).to_have_value('Planning')
                expect(summary).to_have_text('0 of 4 projects')
                expect(results.get_by_role('heading', name='No matching projects', exact=True)).to_be_visible()
                expect(results.get_by_role('heading', name='No projects yet', exact=True)).to_have_count(0)
                reset.focus()
                page.keyboard.press('Enter')
                expect(search).to_be_focused()
                expect(stage).to_have_value('')
                expect(results.locator('article')).to_have_count(4)

                # Do not search contact details, or select the first match as a side effect.
                search.fill('secret-fixture-b@example.test')
                expect(results.get_by_role('heading', name='No matching projects', exact=True)).to_be_visible()
                search.fill('monsoon')
                expect(results.get_by_role('heading', name='Monsoon Portraits', exact=True)).to_be_visible()
                expect(page.locator('#sk-project-select')).to_have_value(chosen)
                assert read_storage(page) == before
                assert page.evaluate('document.documentElement.scrollWidth <= innerWidth')
                browser.close()

                browser, page = open_browser(profile, width)
                page.goto(origin + '/web/#projects')
                expect(page.get_by_role('searchbox', name='Search projects')).to_have_value('')
                expect(page.get_by_role('combobox', name='Filter by stage')).to_have_value('')
                expect(page.locator('#sk-project-select')).to_have_value(chosen)
                assert read_storage(page) == before
                expect(page.locator('#project-results article')).to_have_count(4)
                page.get_by_role('searchbox', name='Search projects').fill('monsoon')
                page.get_by_role('button', name='Open project', exact=True).click()
                expect(page.get_by_role('heading', name='Monsoon Portraits', exact=True)).to_be_visible()
                browser.close()
                print(f'PASS {width}px actual Projects directory, local search + keyboard stage, no writes, restart and explicit open')

            browser, page = open_browser('empty-studio', 320)
            # Seed the pre-migration directory before opening the Worktable.
            page.goto(origin + '/web/store.js')
            page.evaluate("""() => {
                localStorage.setItem('shubhavele.photo.desk.v1:projects','[]');
                localStorage.setItem('shubhavele.photo.desk.v1:clients','[]');
            }""")
            page.goto(origin + '/web/#projects')
            expect(page.get_by_role('heading', name='No projects yet', exact=True)).to_be_visible()
            expect(page.get_by_role('searchbox', name='Search projects')).to_have_count(0)
            expect(page.get_by_role('button', name='New project', exact=True)).to_be_enabled()
            browser.close()
        assert not errors and not external, (errors, external)
        print('PASS empty workspace has a useful create action distinct from no matches; no uncaught errors or external requests')
