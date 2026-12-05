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

    test('manages scrollbar padding', async ({ page }) => {
        await page.click('#lock-btn')
        const padding = await page.locator('#padding-value').textContent()
        // In headless, there may be no scrollbar so padding could be "" or "Npx"
        expect(padding).toMatch(/^([\d.]+px)?$/)

        await page.click('#unlock-btn')
        await expect(page.locator('#padding-value')).toHaveText('')
        await expect(page.locator('#gap-value')).toHaveText('')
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
            heading: document.querySelector('h1')!.getBoundingClientRect().left,
            fixedBarItem: document.getElementById('fixed-bar-item')!.getBoundingClientRect().right,
            overlay: document.getElementById('overlay')!.getBoundingClientRect().width,
        }))
    }

    test('keeps the page in place while fixed overlays cover the scrollbar', async ({ page, playwright }) => {
        await withClassicScrollbars(playwright.chromium, page.url(), async (scrollbarPage) => {
            const before = await measure(scrollbarPage)
            await scrollbarPage.click('#lock-btn')
            const locked = await measure(scrollbarPage)

            expect(before.scrollbar).toBeGreaterThan(0)
            expect(locked.overlay).toBe(1000)
            expect(locked.heading).toBe(before.heading)
            expect(locked.fixedBarItem).toBe(before.fixedBarItem)
            await expect(scrollbarPage.locator('#gap-value')).toHaveText(`${before.scrollbar}px`)

            await scrollbarPage.click('#unlock-btn')
            expect(await measure(scrollbarPage)).toEqual(before)
            await expect(scrollbarPage.locator('#padding-value')).toHaveText('')
        })
    })

    test('adds the scrollbar width to the padding of the html element', async ({ page, playwright }) => {
        await withClassicScrollbars(playwright.chromium, page.url(), async (scrollbarPage) => {
            await scrollbarPage.evaluate(() => (document.documentElement.style.paddingRight = '10px'))
            const before = await measure(scrollbarPage)
            await scrollbarPage.click('#lock-btn')

            await expect(scrollbarPage.locator('#padding-value')).toHaveText(`${10 + before.scrollbar}px`)
            expect((await measure(scrollbarPage)).heading).toBe(before.heading)

            await scrollbarPage.click('#unlock-btn')
            await expect(scrollbarPage.locator('#padding-value')).toHaveText('10px')
        })
    })

    test('leaves a scrollbar gutter that the page reserves itself', async ({ page, playwright }) => {
        await withClassicScrollbars(playwright.chromium, page.url(), async (scrollbarPage) => {
            await scrollbarPage.click('#set-scrollbar-gutter')
            const before = await measure(scrollbarPage)
            await scrollbarPage.click('#lock-btn')

            expect((await measure(scrollbarPage)).heading).toBe(before.heading)
            await expect(scrollbarPage.locator('#padding-value')).toHaveText('')
            await expect(scrollbarPage.locator('#gap-value')).toHaveText('')
        })
    })
})
