"""Phone-size walk through every lender and borrower screen on a freshly seeded, disposable database."""
import os
from pathlib import Path
from playwright.sync_api import sync_playwright, expect

expect.set_options(timeout=10000)
base = os.environ.get('CREBIT_TEST_URL', 'http://127.0.0.1:4081')
shots = Path(os.environ.get('CREBIT_SHOTS', '/tmp/crebit-shots')); shots.mkdir(exist_ok=True, parents=True)

with sync_playwright() as playwright:
    browser = playwright.chromium.launch(headless=True, channel='chromium')
    errors = []

    def login(email):
        context = browser.new_context(viewport={'width': 390, 'height': 844})
        context.route('https://fonts.**', lambda r: r.abort()); context.route('https://cdn.plaid.com/**', lambda r: r.abort())
        p = context.new_page(); p.on('pageerror', lambda e: errors.append(str(e)))
        p.goto(base + '/login'); p.get_by_label('Email').fill(email + '@crebit.test'); p.get_by_label('Password').fill('password123')
        p.get_by_role('button', name='Sign in', exact=True).click()
        expect(p.get_by_role('navigation',name='Main')).to_be_visible()
        return p

    def snap(p, name):
        assert p.evaluate('document.documentElement.scrollWidth <= innerWidth'), f'{name} overflows'
        p.screenshot(path=str(shots / f'm-{name}.png'))

    def tab(p, name):
        p.get_by_role('navigation', name='Main').get_by_role('link', name=name, exact=True).click()

    def browse(p): tab(p, 'Market'); p.get_by_role('link', name='Browse loan requests').click()

    p = login('meera')
    expect(p.get_by_role('heading', name='You have ₹10,00,000 in Crebit')).to_be_visible(); snap(p, 'home')
    p.get_by_role('button', name='Waiting in escrow').click(); expect(p.locator('.holding')).to_have_count(3)
    expect(p.get_by_role('link', name='Equipment upgrade')).to_have_count(0); snap(p, 'home-escrow')
    browse(p); need = p.locator('article.need'); expect(need).to_have_count(5)
    p.get_by_label('Repaying').select_option('quarterly'); expect(need).to_have_count(1)
    p.get_by_label('Repaying').select_option('all'); p.get_by_label('Order').select_option('rate'); expect(need.first).to_contain_text('17.25%')
    exact = p.get_by_label('Amount to lend for Shop expansion'); review = p.get_by_role('button', name='Review')
    drag = p.get_by_role('slider', name='Drag to lend for Shop expansion'); drag.scroll_into_view_if_needed(); box = drag.bounding_box()
    y = box['y'] + box['height'] / 2; p.mouse.move(box['x'] + 8, y); p.mouse.down(); p.mouse.move(box['x'] + box['width'] / 2, y, steps=5); p.mouse.up()
    assert 90000 <= float(exact.input_value()) <= 110000, exact.input_value()
    drag.press('End'); expect(exact).to_have_value('200000'); snap(p, 'lend')
    exact.fill('200001'); expect(p.get_by_role('alert')).to_contain_text('up to ₹2,00,000'); expect(review).to_be_disabled()
    exact.fill('250.50'); review.click(); snap(p, 'review'); p.get_by_role('button', name='Lend ₹250.50', exact=True).click()
    expect(p.get_by_role('status')).to_contain_text('₹250.50 lent across 1 loan')
    p.get_by_label('Not sure who? Split').fill('5000'); p.get_by_role('button', name='between all 5').click(); snap(p, 'split')
    review.click(); p.get_by_role('button', name='Lend ₹5,000', exact=True).click(); expect(p.get_by_role('status')).to_contain_text('₹5,000 lent across 5 loans')
    p.get_by_role('link', name='Shop expansion').click(); expect(p.get_by_role('heading', name='About Asha')).to_be_visible(); snap(p, 'loan')
    p.get_by_label('Amount to lend for Shop expansion').fill('100'); p.get_by_role('button', name='Lend ₹100', exact=True).click(); expect(p.get_by_role('status')).to_contain_text('₹100 lent')
    tab(p, 'Me'); snap(p, 'me'); p.get_by_role('link', name='Wallet').click()
    p.get_by_role('button', name='+ ₹50,000').click(); p.get_by_role('button', name='Add money').click()
    expect(p.get_by_role('status')).to_contain_text('Money added'); snap(p, 'wallet')
    # 3,30,000 - 250.50 - 5,000 - 100 + 50,000: an empty wallet offers a top-up instead of lending.
    p.get_by_label('Amount (₹)').fill('374649.50'); p.get_by_role('button', name='Withdraw').click(); expect(p.get_by_role('status')).to_contain_text('Withdrawal')
    browse(p); exact.fill('5000'); review.click(); expect(p.get_by_text('You need ₹5,000 more')).to_be_visible(); snap(p, 'short')
    p.get_by_role('button', name='Keep choosing').click()
    tab(p, 'Me'); p.get_by_role('link', name='Test bank and ledger').click(); expect(p.get_by_role('heading', name='Ledger checkpoint')).to_be_visible(); snap(p, 'bank')
    tab(p, 'Me'); p.get_by_role('button', name='Sign out').click(); expect(p.get_by_role('button', name='Sign in', exact=True)).to_be_visible(); snap(p, 'login')

    # The exchange: 1 lakh offered at 12% or more for 24 months, with a borrower bidding against it.
    p = login('vikram'); free = p.locator('.map .free b').inner_text(); tab(p, 'Market'); p.get_by_role('button', name='24 months').click()
    p.get_by_label('Order amount').fill('100000'); p.get_by_label('Order rate').fill('14.25'); expect(p.get_by_text('₹1,00,000 trades now at 14.25%')).to_be_visible(); snap(p, 'market')
    p.get_by_label('Order rate').fill('14.5'); expect(p.get_by_text('Waits for a match')).to_be_visible(); p.get_by_role('button', name='Place lend order').click()
    expect(p.get_by_role('status')).to_contain_text('₹1,00,000 is waiting in the market at 14.50%'); expect(p.get_by_role('button', name='Use 14.50%, ₹1,00,000 waiting, includes your order')).to_be_visible(); snap(p, 'market-waiting')
    r = login('asha'); tab(r, 'Market'); r.get_by_role('button', name='24 months').click(); r.get_by_label('Order amount').fill('40000'); r.get_by_role('button', name='Use 14.50%').click()
    r.get_by_label('Order rate').fill('15'); expect(r.get_by_text('₹40,000 trades now at 14.50%')).to_be_visible(); snap(r, 'market-bid'); r.get_by_role('button', name='Place bid').click()
    expect(r.get_by_role('status')).to_contain_text('₹40,000 borrowed in 1 loan'); r.get_by_text('1 finished').click(); r.get_by_text('1 loan made').click(); r.get_by_role('link', name='₹40,000 at 14.50%').click()
    expect(r.get_by_role('heading', name='₹40,000 is ready to draw')).to_be_visible(); snap(r, 'market-loan')
    expect(p.get_by_text('Waiting. ₹40,000 of ₹1,00,000 lent.')).to_be_visible() # arrives without a reload
    tab(p, 'My money'); expect(p.locator('.map .offer b')).to_have_text('₹60,000'); snap(p, 'home-offer')
    tab(p, 'Market'); p.get_by_role('button', name='Cancel order').click(); expect(p.get_by_role('status')).to_contain_text('₹60,000 is free again')
    tab(p, 'My money'); expect(p.locator('.map .offer')).to_have_count(0); assert p.locator('.map .free b').inner_text() != free
    tab(p, 'Me'); p.get_by_role('button', name='Sign out').click(); expect(p.get_by_role('button', name='Sign in', exact=True)).to_be_visible()

    p.goto(base + '/loans'); expect(p.get_by_role('link', name='Sign in to lend')).to_be_visible(); snap(p, 'public')

    b = login('asha'); expect(b.get_by_role('heading', name='is ready for you')).to_be_visible(); snap(b, 'b-home')
    b.get_by_role('link', name='Working capital').click(); expect(b.get_by_role('heading', name='₹2,40,000 to repay')).to_be_visible(); snap(b, 'b-loan')
    tab(b, 'Market'); b.get_by_role('link', name='Post a loan request').click(); b.get_by_label('Amount', exact=True).fill('10000'); b.get_by_label("What it's for").fill('New sign'); expect(b.get_by_text('a month', exact=False).first).to_be_visible(); snap(b, 'b-borrow')
    b.get_by_role('button', name='Ask lenders').click(); expect(b.get_by_role('heading', name='New sign')).to_be_visible()
    b.get_by_role('button', name='Cancel this request').click(); b.get_by_role('button', name='Tap again to cancel').click(); expect(b.get_by_role('status')).to_contain_text('cancelled')
    tab(b, 'Me'); snap(b, 'b-me'); b.get_by_role('link', name='Credit profile').click(); expect(b.get_by_role('heading', name='Credit profile')).to_be_visible(); snap(b, 'b-profile')
    assert not errors, errors
    print('Mobile UI PASS'); browser.close()
