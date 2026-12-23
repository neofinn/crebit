"""Taps through preview/crebit-app.html inside a sandboxed frame, as a hosted artifact runs. Needs no server."""
import os
from pathlib import Path
from playwright.sync_api import sync_playwright, expect

expect.set_options(timeout=8000)
shots = Path(os.environ.get('CREBIT_SHOTS', '/tmp/crebit-shots')); shots.mkdir(exist_ok=True, parents=True)
html = (Path(__file__).parent.parent / 'preview/crebit-app.html').read_text()

with sync_playwright() as pw:
    browser = pw.chromium.launch(headless=True, channel='chromium')
    for width, height in [(360, 740), (720, 900), (1200, 900)]:
        page = browser.new_page(viewport={'width': width, 'height': height}); errors = []
        page.on('pageerror', lambda e: errors.append(str(e)))
        page.route('https://fonts.**', lambda r: r.abort())
        page.route('http://demo.test/', lambda r: r.fulfill(content_type='text/html', body='<body style="margin:0"><iframe sandbox="allow-scripts allow-forms" src="/app" style="border:0;width:100vw;height:100vh;display:block"></iframe>'))
        page.route('http://demo.test/app', lambda r: r.fulfill(content_type='text/html', body=html))
        page.goto('http://demo.test/'); app = page.frame_locator('iframe')
        tab = lambda name: app.get_by_role('navigation', name='Main').get_by_role('link', name=name, exact=True).click()
        view = lambda role, place: app.get_by_role('button', name=f'{role} {place}').or_(app.get_by_role('button', name=f'{role}{place}')).click()
        expect(app.get_by_text('Hello, Meera')).to_be_visible(); page.screenshot(path=str(shots / f'demo-{width}.png'))
        tab('Live Loans'); app.get_by_label('Select all').check(); app.get_by_role('button', name='Continue').click()
        app.get_by_label('I want to lend up to').fill('1000'); app.get_by_role('button', name='Lend ₹5,000', exact=True).click()
        expect(app.get_by_role('status')).to_contain_text('₹5,000 lent across 5 loans')
        for name in ['Portfolio', 'Wallet', 'Account']:
            tab(name); expect(app.get_by_role('heading', name=name, exact=True)).to_be_visible()
            assert page.frames[1].evaluate('document.documentElement.scrollWidth <= innerWidth'), f'{name} overflows at {width}'
        view('Borrower', 'India'); expect(app.get_by_text('Hello, Asha')).to_be_visible()
        tab('My Loans'); app.get_by_role('link', name='Shop expansion').click()
        expect(app.locator('.escrow-legend .held')).to_contain_text('₹3,01,000')
        app.get_by_placeholder('All held', exact=False).fill('1000'); app.locator('select').select_option(label='Demo account'); app.get_by_role('button', name='Draw this amount').click()
        expect(app.locator('.escrow-legend .held')).to_contain_text('₹3,00,000')
        tab('Borrow')
        fields = app.locator('form.card'); fields.locator('input').nth(0).fill('New sign'); fields.locator('input').nth(1).fill('5000'); fields.locator('input').nth(2).fill('12')
        app.get_by_role('button', name='Post request').click(); expect(app.get_by_role('heading', name='New sign')).to_be_visible()
        app.get_by_role('button', name='Cancel request').click(); app.get_by_role('button', name='Tap again to cancel').click(); expect(app.get_by_text('Request cancelled')).to_be_visible()
        view('Lender', 'US'); expect(app.get_by_text('Hello, Grace')).to_be_visible(); tab('Live Loans'); expect(app.locator('article.loan-card')).to_have_count(3)
        view('Borrower', 'US'); expect(app.get_by_text('Hello, Sam')).to_be_visible()
        assert not errors, errors; page.close()
    print('Demo PASS at 360, 720 and 1200 px'); browser.close()
