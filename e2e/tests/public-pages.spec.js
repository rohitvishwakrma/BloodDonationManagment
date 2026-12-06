// Home, About, FAQs, Contact, 404, and the site navigation.
const { test, expect } = require('@playwright/test');
const { watchDialogs, expectDialog } = require('../support/data');

test.describe('Home page', () => {
    test('shows the slider, quick actions and footer', async ({ page }) => {
        await page.goto('/');
        await expect(page.getByAltText('Donate blood, save lives')).toBeVisible();
        for (const title of ['Find blood', 'Donation camps', 'Become a donor', 'Register a blood bank', 'Organise a camp']) {
            await expect(page.locator('.home-action', { hasText: title })).toBeVisible();
        }
        await expect(page.locator('footer')).toBeVisible();
    });

    test('slider dots switch slides', async ({ page }) => {
        await page.goto('/');
        const dot3 = page.getByRole('button', { name: 'Show slide 3' });
        await dot3.click();
        await expect(dot3).toHaveClass(/active/);
        await expect(page.locator('.home-slides')).toHaveAttribute('style', /translateX\(-200%\)/);
    });

    test('blood type picker shows who each type can give to and receive from', async ({ page }) => {
        await page.goto('/');
        const result = page.locator('.home-compat-result');
        await expect(page.getByRole('tab', { name: 'A+', exact: true })).toHaveAttribute('aria-selected', 'true');
        await expect(result).toContainText('A+, AB+');

        await page.getByRole('tab', { name: 'O-', exact: true }).click();
        await expect(result.locator('div').first()).toContainText('Everyone');
        await expect(result.locator('div').nth(1)).toContainText('O-');

        await page.getByRole('tab', { name: 'AB+', exact: true }).click();
        await expect(result.locator('div').nth(1)).toContainText('Everyone');
    });

    const actions = [
        ['Find blood', '/availability'],
        ['Donation camps', '/camp/search'],
        ['Become a donor', '/donor/signup'],
        ['Register a blood bank', '/bank/registration'],
        ['Organise a camp', '/camp/registration']
    ];
    for (const [title, url] of actions) {
        test(`quick action "${title}" opens ${url}`, async ({ page }) => {
            await page.goto('/');
            await page.locator('.home-action', { hasText: title }).click();
            await expect(page).toHaveURL(url);
        });
    }
});

test.describe('Navigation bar', () => {
    test('Dashboard menu opens About, FAQs, Contact and Home', async ({ page }) => {
        await page.goto('/');
        const menu = page.locator('.desktop-menu');
        for (const [name, url] of [['About', '/about'], ['FAQs', '/faqs'], ['Contact', '/contact'], ['Home', '/']]) {
            // Start fresh each time: see "a dropdown closes after choosing a link"
            await page.goto('/about');
            await menu.getByRole('button', { name: 'Dashboard' }).click();
            // Link names start with an icon glyph, so match the text inside
            await menu.locator('.dropdown-content.show a', { hasText: new RegExp(`^\\W*${name}$`) }).click();
            await expect(page).toHaveURL(url);
        }
    });

    test('top links and dropdowns reach every section', async ({ page }) => {
        await page.goto('/');
        const menu = page.locator('.desktop-menu');
        const viaDropdown = [
            ['Donate Blood', 'Search Donation Camp', '/camp/search'],
            ['Donate Blood', 'Donor Login', '/donor/login'],
            ['Blood Bank', 'Bank Login', '/bank/login'],
            ['Blood Bank', 'Register Bank', '/bank/registration'],
            ['Blood Camp', 'Register Camp', '/camp/registration']
        ];
        for (const [button, link, url] of viaDropdown) {
            await page.goto('/');
            await menu.getByRole('button', { name: button }).click();
            await menu.getByRole('link', { name: link }).click();
            await expect(page).toHaveURL(url);
        }
        for (const [link, url] of [['Search Blood', '/availability'], ['Urgent Requests', '/urgent'], ['Admin', '/admin/login']]) {
            await menu.getByRole('link', { name: link }).click();
            await expect(page).toHaveURL(url);
        }
    });

    test('a dropdown closes when clicking elsewhere', async ({ page }) => {
        await page.goto('/');
        const menu = page.locator('.desktop-menu');
        await menu.getByRole('button', { name: 'Dashboard' }).click();
        await expect(menu.locator('.dropdown-content.show')).toBeVisible();
        await page.locator('.home-compat').click();
        await expect(menu.locator('.dropdown-content.show')).toHaveCount(0);
    });

    test('a dropdown closes after choosing a link', async ({ page }) => {
        await page.goto('/');
        const menu = page.locator('.desktop-menu');
        await menu.getByRole('button', { name: 'Dashboard' }).click();
        await menu.locator('.dropdown-content.show a', { hasText: /^\W*About$/ }).click();
        await expect(page).toHaveURL('/about');
        // The menu should not still be open on the new page
        await expect(menu.locator('.dropdown-content.show')).toHaveCount(0);
    });

    test('mobile menu opens and links work on a small screen', async ({ page }) => {
        await page.setViewportSize({ width: 390, height: 844 });
        await page.goto('/');
        await page.locator('.mobile-menu-btn').click();
        const mobile = page.locator('.mobile-menu');
        await expect(mobile).toHaveClass(/open/);
        await mobile.getByRole('link', { name: 'FAQs' }).click();
        await expect(page).toHaveURL('/faqs');
        await expect(mobile).not.toHaveClass(/open/);
    });
});

test.describe('Footer', () => {
    test('footer links open their pages', async ({ page }) => {
        const links = ['/availability', '/camp/search', '/donor/login', '/donor/signup', '/bank/login',
            '/bank/registration', '/camp/registration', '/about', '/faqs', '/contact'];
        for (const href of links) {
            await page.goto('/');
            await page.locator(`footer a[href="${href}"]`).first().click();
            await expect(page).toHaveURL(href);
        }
    });
});

test.describe('About page', () => {
    test('shows the mission and live numbers', async ({ page }) => {
        await page.goto('/about');
        await expect(page.locator('h1')).toBeVisible();
        const stats = page.locator('.about-stats h3');
        await expect(stats).toHaveCount(4);
        // Numbers load from the server; "…" means still loading
        for (let i = 0; i < 4; i++) await expect(stats.nth(i)).toHaveText(/^[\d,]+$/);
        for (const label of ['Registered Donors', 'Blood Banks', 'Donation Camps', 'Donations Completed']) {
            await expect(page.locator('.about-stats').getByText(label, { exact: true })).toBeVisible();
        }
    });
});

test.describe('FAQs page', () => {
    test('lists the questions and opens an answer on click', async ({ page }) => {
        await page.goto('/faqs');
        await expect(page.getByRole('heading', { name: 'Frequently Asked Questions' })).toBeVisible();
        const first = page.locator('.faq-item').first();
        await expect(first).not.toHaveClass(/active/);
        await first.click();
        await expect(first).toHaveClass(/active/);
        await first.click();
        await expect(first).not.toHaveClass(/active/);
    });

    test('search filters the questions', async ({ page }) => {
        await page.goto('/faqs');
        await page.getByPlaceholder('Search your question...').fill('fee');
        await expect(page.locator('.faq-item')).toHaveCount(1);
        await expect(page.locator('.faq-item')).toContainText('Is there a fee to use Rakt Daan?');
    });

    test('search with no match says so', async ({ page }) => {
        await page.goto('/faqs');
        await page.getByPlaceholder('Search your question...').fill('zzzz-nothing');
        await expect(page.getByText('No questions found matching your search.')).toBeVisible();
    });
});

test.describe('Contact page', () => {
    test('shows contact details and the team', async ({ page }) => {
        await page.goto('/contact');
        await expect(page.getByRole('heading', { name: 'Contact Us' })).toBeVisible();
        for (const h of ['Visit Us', 'Email Us', 'Call Us']) await expect(page.getByRole('heading', { name: h })).toBeVisible();
        await expect(page.locator('.team-card')).toHaveCount(4);
    });

    test('an empty message is not sent', async ({ page }) => {
        const dialogs = watchDialogs(page);
        await page.goto('/contact');
        await page.getByRole('button', { name: 'Send Message' }).click();
        const valid = await page.getByPlaceholder('Your Name').evaluate((el) => el.checkValidity());
        expect(valid).toBe(false);
        expect(dialogs).toHaveLength(0);
    });

    test('a filled message is sent', async ({ page }) => {
        const dialogs = watchDialogs(page);
        await page.goto('/contact');
        await page.getByPlaceholder('Your Name').fill('PW Visitor');
        await page.getByPlaceholder('Your Email').fill('visitor@example.invalid');
        await page.getByPlaceholder('Subject').fill('Question');
        await page.getByPlaceholder('Your Message').fill('Hello from the browser tests.');
        await page.getByRole('button', { name: 'Send Message' }).click();
        await expectDialog(dialogs, 'Message sent successfully');
    });
});

test.describe('404 page', () => {
    test('an unknown address shows Page Not Found with a way home', async ({ page }) => {
        await page.goto('/this-page-does-not-exist');
        await expect(page.getByRole('heading', { name: '404 - Page Not Found' })).toBeVisible();
        await page.getByRole('link', { name: 'Go Back Home' }).click();
        await expect(page).toHaveURL('/');
    });
});
