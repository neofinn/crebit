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
        expect(p.get_by_role('link', name='Wallet balance')).to_be_visible()
        return p

    def snap(p, name):
        assert p.evaluate('document.documentElement.scrollWidth <= innerWidth'), f'{name} overflows'
        p.screenshot(path=str(shots / f'm-{name}.png'))

    def tab(p, name):
        p.get_by_role('navigation', name='Main').get_by_role('link', name=name, exact=True).click()

    p = login('meera')
    expect(p.get_by_text('Received this month')).to_be_visible(); snap(p, 'dashboard')
    p.get_by_role('link', name='Pay monthly').click()
    expect(p.locator('article.loan-card')).to_have_count(3)
    p.get_by_role('button', name='Filter & Sort').click(); snap(p, 'filter')
    p.get_by_role('button', name='Quarterly', exact=True).click(); p.get_by_role('button', name='Up to 6 mo').click()
    p.get_by_role('button', name='Show 0 loans').click(); expect(p.get_by_text('No loans match these filters')).to_be_visible()
    p.get_by_role('button', name='Clear filters').click()
    p.get_by_role('button', name='Add Shop expansion').click(); snap(p, 'loans')
    p.get_by_role('button', name='Remove Shop expansion').click()
    expect(p.get_by_role('button', name='Continue')).to_be_disabled()
    p.get_by_role('link', name='Shop expansion').click(); expect(p.get_by_role('heading', name='Borrower details')).to_be_visible(); snap(p, 'detail')
    p.get_by_role('link', name='Lend to this borrower').click(); expect(p.get_by_role('heading', name='Confirm loan')).to_be_visible(); snap(p, 'confirm')
    p.get_by_label('I want to lend up to').fill('200001'); expect(p.get_by_role('alert')).to_contain_text('up to ₹2,00,000')
    p.get_by_label('I want to lend up to').fill('250.50'); p.get_by_role('button', name='Lend ₹250.50', exact=True).click()
    expect(p.get_by_role('status')).to_contain_text('lent across 1 loan')
    p.get_by_label('Select all').check(); expect(p.locator('article.loan-card.selected')).to_have_count(5); snap(p, 'selected')
    p.get_by_role('button', name='Continue').click(); p.get_by_label('I want to lend up to').fill('1000')
    p.get_by_role('button', name='Lend ₹5,000', exact=True).click(); expect(p.get_by_role('status')).to_contain_text('₹5,000 lent across 5 loans')
    tab(p, 'Portfolio'); expect(p.get_by_text('Overall portfolio')).to_be_visible(); snap(p, 'portfolio')
    p.get_by_role('button', name='Closed').click(); expect(p.get_by_text('No closed loans')).to_be_visible()
    tab(p, 'Wallet'); p.get_by_role('button', name='+ ₹50,000').click(); p.get_by_role('button', name='Add money').click()
    expect(p.get_by_role('status')).to_contain_text('Money added'); snap(p, 'wallet')
    # More than the wallet holds offers a top-up instead of lending.
    p.get_by_label('Amount (₹)').fill(p.get_by_role('link', name='Wallet balance').inner_text().replace('₹', '').replace(',', '').strip())
    p.get_by_role('button', name='Withdraw').click(); expect(p.get_by_role('status')).to_contain_text('Withdrawal')
    tab(p, 'Dashboard'); p.get_by_label('Total to lend (₹)').fill('5000'); p.get_by_role('button', name='Get started').click()
    p.get_by_role('button', name='Continue').click(); expect(p.get_by_text('You need ₹5,000 more')).to_be_visible(); snap(p, 'short')
    tab(p, 'Account'); snap(p, 'account')
    p.get_by_role('link', name='Calculator').click(); expect(p.get_by_text('Estimated total repayment')).to_be_visible(); snap(p, 'calculator')
    tab(p, 'Account'); p.get_by_role('link', name='Test bank account').click(); expect(p.get_by_role('heading', name='Ledger checkpoint')).to_be_visible(); snap(p, 'bank')
    tab(p, 'Account'); p.get_by_role('button', name='Sign out').click(); expect(p.get_by_role('button', name='Sign in', exact=True)).to_be_visible(); snap(p, 'login')

    p.goto(base + '/'); expect(p.get_by_role('link', name='Sign in to lend')).to_be_visible(); snap(p, 'public')

    b = login('asha'); expect(b.get_by_text('Principal left to repay')).to_be_visible(); snap(b, 'b-dashboard')
    tab(b, 'Borrow'); expect(b.get_by_role('heading', name='Post a loan request')).to_be_visible(); snap(b, 'b-post')
    tab(b, 'My Loans'); b.get_by_role('link', name='Shop expansion').click(); expect(b.get_by_role('heading', name='Draw funds')).to_be_visible(); snap(b, 'b-detail')
    tab(b, 'Account'); snap(b, 'b-account'); b.get_by_role('link', name='Edit').click(); expect(b.get_by_role('heading', name='Credit profile')).to_be_visible(); snap(b, 'b-profile')
    assert not errors, errors
    print('Mobile UI PASS'); browser.close()
