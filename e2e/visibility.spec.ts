import { test, expect } from './test'

test.describe('observeVisibility', () => {
    test('reports the initial state and each change inside the root', async ({ page }) => {
        await expect(page.locator('#visible')).toHaveText('false')
        await expect(page.locator('#reports')).toHaveText('1')

        // The sentinel sits 400px down a 160px region, so the 40px margin reports it before it is in view.
        await page.locator('#region').evaluate((region) => (region.scrollTop = 220))
        await expect(page.locator('#visible')).toHaveText('true')

        await page.locator('#region').evaluate((region) => (region.scrollTop = 0))
        await expect(page.locator('#visible')).toHaveText('false')
        await expect(page.locator('#reports')).toHaveText('3')
    })

    test('reports the current state again on recheck', async ({ page }) => {
        await page.click('#shrink-btn')
        await expect(page.locator('#visible')).toHaveText('true')
        await expect(page.locator('#reports')).toHaveText('2')

        await page.click('#recheck-btn')
        await expect(page.locator('#reports')).toHaveText('3')
        await expect(page.locator('#visible')).toHaveText('true')
    })

    test('stops observing after the first visible report with once', async ({ page }) => {
        const region = page.locator('#once-region')

        await region.evaluate((element) => (element.scrollTop = element.scrollHeight))
        await expect(page.locator('#once-reports')).toHaveText('1')

        await region.evaluate((element) => (element.scrollTop = 0))
        await region.evaluate((element) => (element.scrollTop = element.scrollHeight))
        await page.waitForTimeout(200)

        await expect(page.locator('#once-reports')).toHaveText('1')
    })
})
