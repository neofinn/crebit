"""Playwright smoke on a freshly seeded, disposable database; changes Shop expansion."""
import os
from pathlib import Path
from playwright.sync_api import sync_playwright, expect

expect.set_options(timeout=15000)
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
        p.get_by_role('button',name='Sign in',exact=True).click(); expect(p.get_by_role('navigation',name='Main')).to_be_visible()
        return p
    lender=login('meera',1200); borrower=login('asha',390)
    def tab(p,name): p.get_by_role('navigation',name='Main').get_by_role('link',name=name,exact=True).click()
    def lend(amount,label):
        card.get_by_label('Amount to lend for Shop expansion').fill(amount); lender.get_by_role('button',name='Review').click()
        lender.get_by_role('button',name='Lend '+label,exact=True).click()
        expect(lender.get_by_role('status')).to_contain_text(label+' lent across 1 loan')
    def browse(): tab(lender,'Market'); lender.get_by_role('link',name='Browse loan requests').click()
    browse()
    card=lender.locator('article.need').filter(has_text='Shop expansion')
    expect(card).to_contain_text('₹2,00,000'); expect(card).to_contain_text('24 months')
    lend('50000','₹50,000'); expect(card).to_contain_text('₹1,50,000')
    tab(borrower,'My money'); borrower.get_by_role('link',name='Shop expansion').click()
    for amount,held in [('25000','3,25,000'),('10000','3,15,000')]:
        borrower.get_by_placeholder('All held',exact=False).fill(amount); borrower.locator('select').select_option(label='Demo account'); borrower.get_by_role('button',name='Draw this amount').click(); expect(borrower.locator('.loan .track dl .held')).to_contain_text(held)
    assert borrower.evaluate('document.documentElement.scrollWidth <= innerWidth'), 'Mobile page overflows'
    borrower.screenshot(path=str(shots/'crebit-mobile.png')); card.get_by_role('link',name='Shop expansion').click(); expect(lender.locator('.loan .track dl .out')).to_contain_text('35,000'); lender.screenshot(path=str(shots/'crebit-exchange.png'))
    browse(); expect(card).to_contain_text('₹1,50,000'); lend('150000','₹1,50,000'); expect(card).to_have_count(0); assert not errors, errors
    print('Browser PASS: lender commitment, two borrower draws, correct held/released balances on desktop and mobile.'); browser.close()
