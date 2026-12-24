"""US market smoke on a freshly seeded, disposable database. Run it on its own seed, not after browser_smoke.py."""
import os
from pathlib import Path
from playwright.sync_api import sync_playwright, expect

expect.set_options(timeout=15000)
base = os.environ.get('CREBIT_TEST_URL', 'http://127.0.0.1:4081')
shots = Path(os.environ.get('CREBIT_SHOTS', '/tmp/crebit-shots')); shots.mkdir(exist_ok=True, parents=True)

with sync_playwright() as playwright:
    browser = playwright.chromium.launch(headless=True, channel='chromium')
    errors = []

    def page(width):
        context = browser.new_context(viewport={'width': width, 'height': 900})
        context.route('https://fonts.**', lambda route: route.abort())
        context.route('https://cdn.plaid.com/**', lambda route: route.abort())
        p = context.new_page(); p.on('pageerror', lambda e: errors.append(str(e)))
        return p

    def login(email, width):
        p = page(width); p.goto(base + '/login')
        p.locator('[type=email]').fill(email + '@crebit.test'); p.locator('[type=password]').fill('password123')
        p.get_by_role('button', name='Sign in', exact=True).click()
        expect(p.get_by_role('navigation',name='Main')).to_be_visible()
        return p

    def tab(p, name):
        p.get_by_role('navigation', name='Main').get_by_role('link', name=name, exact=True).click()

    def figure(p, label):
        return p.locator('.figure').filter(has=p.get_by_text(label, exact=True)).locator('.v')

    lender = login('grace', 1200)
    tab(lender, 'Market'); expect(lender.get_by_role('heading', name='Money costs 9.50% a year')).to_be_visible(); lender.get_by_role('link', name='Browse loan requests').click()
    card = lender.locator('article.need').filter(has_text='Coffee roaster')
    expect(card).to_contain_text('$12,000'); expect(card).to_contain_text('$7,000')
    expect(lender.get_by_text('Shop expansion', exact=True)).to_have_count(0)
    card.get_by_label('Amount to lend for Coffee roaster').fill('1500'); lender.get_by_role('button', name='Review').click()
    lender.get_by_role('button', name='Lend $1,500', exact=True).click()
    expect(lender.get_by_role('status')).to_contain_text('$1,500 lent across 1 loan')

    borrower = login('sam', 390)
    tab(borrower, 'My money'); borrower.get_by_role('link', name='Coffee roaster').click()
    expect(borrower.locator('.loan .track dl .held')).to_contain_text('$4,500')
    borrower.get_by_placeholder('All held', exact=False).fill('1000')
    borrower.locator('select').select_option(label='Demo account')
    borrower.get_by_role('button', name='Draw this amount').click()
    expect(borrower.locator('.loan .track dl .held')).to_contain_text('$3,500')
    assert borrower.evaluate('document.documentElement.scrollWidth <= innerWidth'), 'Mobile page overflows'

    tab(lender, 'Me'); lender.get_by_role('link', name='Wallet').click()
    for label, value in [('Held now', '$4,000'), ('Received from lenders', '$7,000'), ('Released to borrowers', '$3,000'), ('Refunded to lenders', '$0')]:
        expect(figure(lender, label)).to_have_text(value)
    expect(lender.get_by_text('Escrow matches every lender commitment.')).to_be_visible()
    lender.screenshot(path=str(shots / 'crebit-us-wallet.png'), full_page=True)

    new = page(1000); new.goto(base + '/register')
    new.get_by_label('Country').select_option('US')
    new.locator('[autocomplete=name]').fill('Pat Demo'); new.locator('[type=email]').fill('pat@crebit.test'); new.locator('[type=password]').fill('password123')
    new.get_by_role('button', name='Create account', exact=True).click()
    expect(new.get_by_text('ZIP code', exact=True)).to_be_visible(); expect(new.get_by_text('Monthly income ($)', exact=True)).to_be_visible()
    new.screenshot(path=str(shots / 'crebit-us-profile.png'), full_page=True)

    assert not errors, errors
    print('US browser PASS: dollar funding and draw, escrow totals, market-only board, US registration.')
    browser.close()
