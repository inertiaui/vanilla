import type { BrowserType, Page } from '@playwright/test'

import { test, expect } from './test'

test.describe('lockScroll', () => {
    test('locks body scroll', async ({ page }) => {
        await page.click('#lock-btn')
        await expect(page.locator('#overflow-value')).toHaveText('hidden')
    })

    test('unlocks body scroll', async ({ page }) => {
        await page.click('#lock-btn')
        await expect(page.locator('#overflow-value')).toHaveText('hidden')

        await page.click('#unlock-btn')
        await expect(page.locator('#overflow-value')).toHaveText('')
    })

    test('reference counting with multiple locks', async ({ page }) => {
        await page.click('#lock-btn')
        await page.click('#lock-btn')
        await expect(page.locator('#lock-count')).toHaveText('2')
        await expect(page.locator('#overflow-value')).toHaveText('hidden')

        await page.click('#unlock-btn')
        await expect(page.locator('#overflow-value')).toHaveText('hidden')

        await page.click('#unlock-btn')
        await expect(page.locator('#overflow-value')).toHaveText('')
    })

    test('idempotent cleanup', async ({ page }) => {
        await page.click('#lock-btn')
        await page.click('#lock-btn')

        // Unlock 3 times (third has no cleanup to call)
        await page.click('#unlock-btn')
        await page.click('#unlock-btn')
        await page.click('#unlock-btn')

        await expect(page.locator('#overflow-value')).toHaveText('')
    })

    test('restores original overflow value', async ({ page }) => {
        await page.click('#set-overflow-auto')
        await expect(page.locator('#overflow-value')).toHaveText('auto')

        await page.click('#lock-btn')
        await expect(page.locator('#overflow-value')).toHaveText('hidden')

        await page.click('#unlock-btn')
        await expect(page.locator('#overflow-value')).toHaveText('auto')
    })
})

test.describe('lockScroll with classic scrollbars', () => {
    async function withClassicScrollbars(chromium: BrowserType, url: string, run: (page: Page) => Promise<void>) {
        // Headless Chromium hides scrollbars by default, so launch one that renders them.
        const browser = await chromium.launch({ ignoreDefaultArgs: ['--hide-scrollbars'] })

        try {
            const scrollbarPage = await browser.newPage({ viewport: { width: 1000, height: 600 } })
            await scrollbarPage.goto(url)
            // Explicit dimensions force classic scrollbars even when macOS uses overlay scrollbars.
            await scrollbarPage.addStyleTag({ content: '::-webkit-scrollbar { width: 15px; height: 15px; }' })
            await run(scrollbarPage)
        } finally {
            await browser.close()
        }
    }

    function measure(page: Page) {
        return page.evaluate(() => ({
            scrollbar: window.innerWidth - document.documentElement.clientWidth,
            scrollWidth: document.documentElement.scrollWidth,
            heading: document.querySelector('h1')!.getBoundingClientRect().left,
            fixedBarItem: document.getElementById('fixed-bar-item')!.getBoundingClientRect().right,
            overlay: document.getElementById('overlay')!.getBoundingClientRect().width,
        }))
    }

    for (const fullWidth of [false, true]) {
        test(`keeps the first lock's backdrop width (full width: ${fullWidth})`, async ({ page, playwright }) => {
            await withClassicScrollbars(playwright.chromium, page.url(), async (page) => {
                const before = await measure(page)
                await page.click(fullWidth ? '#full-width-btn' : '#lock-btn')
                const locked = await measure(page)
                expect(before.scrollbar).toBe(15)
                expect(locked.overlay).toBe(fullWidth ? 1000 : 985)
                expect(locked.heading).toBe(before.heading)
                expect(locked.fixedBarItem).toBe(before.fixedBarItem)
                await expect(page.locator('#gap-value')).toHaveText(fullWidth ? '15px' : '')

                await page.click(fullWidth ? '#lock-btn' : '#full-width-btn')
                expect(await measure(page)).toEqual(locked)
                await page.click('#unlock-btn')
                expect(await measure(page)).toEqual(locked)
                await page.click('#unlock-btn')
                expect(await measure(page)).toEqual(before)
            })
        })
    }

    for (const layout of ['width: 100% !important; box-sizing: content-box', 'max-width: 650px; margin: auto']) {
        test(`keeps the page aligned with ${layout}`, async ({ page, playwright }) => {
            await withClassicScrollbars(playwright.chromium, page.url(), async (page) => {
                const html = page.locator('html')
                await html.evaluate(
                    (el, css) => (el.style.cssText = `${css}; --iui-scroll-lock-gap: 6px !important`),
                    layout,
                )
                const original = await html.evaluate((el) => el.style.cssText)
                const before = await measure(page)
                await page.click('#full-width-btn')
                const locked = await measure(page)
                expect(locked.heading).toBe(before.heading)
                expect(locked.overlay).toBe(1000)
                expect(locked.scrollWidth).toBe(1000)
                await expect(page.locator('#gap-value')).toHaveText('15px')

                await page.setViewportSize({ width: 900, height: 600 })
                await expect.poll(async () => (await measure(page)).heading).toBe(before.heading - 50)
                await page.click('#unlock-btn')
                expect(await html.evaluate((el) => el.style.cssText)).toBe(original)
            })
        })
    }

    test('leaves a scrollbar gutter that the page reserves itself', async ({ page, playwright }) => {
        await withClassicScrollbars(playwright.chromium, page.url(), async (scrollbarPage) => {
            await scrollbarPage.click('#set-scrollbar-gutter')
            const before = await measure(scrollbarPage)
            await scrollbarPage.click('#full-width-btn')

            expect((await measure(scrollbarPage)).heading).toBe(before.heading)
            expect((await measure(scrollbarPage)).overlay).toBe(985)
            await expect(scrollbarPage.locator('#gap-value')).toHaveText('')
            const html = scrollbarPage.locator('html')
            await html.evaluate((el) => {
                el.style.paddingRight = '31px'
                el.style.setProperty('--iui-scroll-lock-gap', '6px', 'important')
            })
            await scrollbarPage.click('#unlock-btn')
            await expect(html).toHaveCSS('padding-right', '31px')
            await expect(scrollbarPage.locator('#gap-value')).toHaveText('6px')
        })
    })
})
