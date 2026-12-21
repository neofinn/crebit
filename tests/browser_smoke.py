"""Playwright smoke on a freshly seeded, disposable database; changes Shop expansion."""
import os
from pathlib import Path
from playwright.sync_api import sync_playwright, expect

base = os.environ.get('CREBIT_TEST_URL', 'http://127.0.0.1:4081')
shots = Path(os.environ.get('CREBIT_SHOTS','/tmp/crebit-shots')); shots.mkdir(exist_ok=True,parents=True)
with sync_playwright() as playwright:
    browser = playwright.chromium.launch(headless=True, channel="chromium")
    errors = []
    def login(email, width):
        context=browser.new_context(viewport={'width':width,'height':880},device_scale_factor=1)
        context.route('https://fonts.**', lambda route: route.abort())
        p=context.new_page(); p.on('pageerror',lambda error:errors.append(str(error)))
        p.goto(base+'/login'); p.wait_for_load_state('networkidle')
        p.locator('[type=email]').fill(email+'@crebit.test'); p.locator('[type=password]').fill('password123')
        p.get_by_role('button',name='Sign in',exact=True).click(); expect(p.get_by_text('Shop expansion',exact=True)).to_be_visible()
        return p
    lender=login('meera',1200); borrower=login('asha',390)
    lender.get_by_text('Shop expansion',exact=True).click(); expect(lender.get_by_text('Lend to this borrower')).to_be_visible()
    lender.locator('input[type=number]').first.fill('50000'); lender.get_by_role('button',name='Fund this amount').click()
    expect(lender.get_by_text('Funds are now held in escrow for this loan.')).to_be_visible()
    borrower.reload(); borrower.get_by_text('Shop expansion',exact=True).click()
    for amount,held in [('25000','3,25,000'),('10000','3,15,000')]:
        borrower.get_by_placeholder('All held',exact=False).fill(amount); borrower.locator('select').select_option(label='Demo account'); borrower.get_by_role('button',name='Draw this amount').click(); expect(borrower.locator('.escrow-legend .held')).to_contain_text(held)
    assert borrower.evaluate('document.documentElement.scrollWidth <= innerWidth'), 'Mobile page overflows'
    borrower.screenshot(path=str(shots/'crebit-mobile.png')); lender.reload(); expect(lender.locator('.escrow-legend .released')).to_contain_text('35,000'); lender.screenshot(path=str(shots/'crebit-exchange.png'))
    lender.get_by_role('link',name='Marketplace',exact=True).click(); expect(lender.locator('.deal .escrow-legend .held').first).to_contain_text('3,15,000'); assert not errors, errors
    print('Browser PASS: lender commitment, two borrower draws, correct held/released balances on desktop and mobile.'); browser.close()
