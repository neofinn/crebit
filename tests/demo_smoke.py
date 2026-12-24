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
        view = lambda who: app.get_by_label('Use Crebit as').select_option(label=who)
        fits = lambda name: page.frames[1].evaluate('document.documentElement.scrollWidth <= innerWidth') or exit(f'{name} overflows at {width}')
        expect(app.get_by_role('heading', name='You have ₹10,00,000')).to_be_visible(); fits('home'); page.screenshot(path=str(shots / f'demo-{width}.png'))
        # Offer 1 lakh at 12% or more, let a borrower bid, then cancel the rest.
        tab('Market'); fits('market'); app.get_by_role('button', name='6 months').click(); app.get_by_label('Order amount').fill('100000'); app.get_by_label('Order rate').fill('11.75')
        app.get_by_role('button', name='Place lend order').click(); expect(app.get_by_role('status')).to_contain_text('₹1,00,000 is waiting in the market at 11.75%')
        view('Asha, a borrower in India'); tab('Market'); app.get_by_role('button', name='6 months').click(); app.get_by_label('Order amount').fill('40000'); app.get_by_label('Order rate').fill('13')
        app.get_by_role('button', name='Place bid').click(); expect(app.get_by_role('status')).to_contain_text('₹40,000 borrowed in 1 loan'); fits('bid')
        view('Meera, a lender in India'); expect(app.locator('.map .offer b')).to_have_text('₹60,000'); fits('home with an offer')
        tab('Market'); app.get_by_role('button', name='Cancel order').click(); expect(app.get_by_role('status')).to_contain_text('₹60,000 is free again')
        app.get_by_role('link', name='Browse loan requests').click(); app.get_by_label('Not sure who? Split').fill('5000'); app.get_by_role('button', name='between all 5').click(); fits('lend')
        app.get_by_role('button', name='Review').click(); app.get_by_role('button', name='Lend ₹5,000', exact=True).click()
        expect(app.get_by_role('status')).to_contain_text('₹5,000 lent across 5 loans')
        tab('Me'); fits('me'); app.get_by_role('link', name='Wallet').click(); expect(app.locator('.headline')).to_have_text('₹2,85,000'); fits('wallet')
        view('Asha, a borrower in India'); expect(app.get_by_role('heading', name='is ready for you')).to_be_visible()
        app.get_by_role('link', name='Shop expansion').click(); held = app.locator('.loan .track dl .held'); expect(held).to_contain_text('₹3,01,000'); fits('loan')
        app.get_by_placeholder('All held', exact=False).fill('1000'); app.locator('.act select').select_option(label='Demo account'); app.get_by_role('button', name='Draw this amount').click()
        expect(held).to_contain_text('₹3,00,000')
        tab('Market'); app.get_by_role('link', name='Post a loan request').click(); app.get_by_label('Amount', exact=True).fill('5000'); app.get_by_label("What it's for").fill('New sign'); fits('borrow')
        app.get_by_role('button', name='Ask lenders').click(); expect(app.get_by_role('heading', name='New sign')).to_be_visible()
        app.get_by_role('button', name='Cancel this request').click(); app.get_by_role('button', name='Tap again to cancel').click(); expect(app.get_by_text('Request cancelled')).to_be_visible()
        view('Grace, a lender in the US'); tab('Market'); app.get_by_role('link', name='Browse loan requests').click(); expect(app.locator('article.need')).to_have_count(3)
        view('Sam, a borrower in the US'); expect(app.get_by_role('heading', name='$3,000 is ready for you')).to_be_visible()
        assert not errors, errors; page.close()
    print('Demo PASS at 360, 720 and 1200 px'); browser.close()
