import { test, expect } from './test'

async function point(page, selector: string, y = 0.5) {
    const box = (await page.locator(selector).boundingBox())!

    return { x: box.x + box.width / 2, y: box.y + box.height * y }
}

test.describe('createSwipeDismiss', () => {
    test('follows the pointer toward the edge and dismisses when let go past the threshold', async ({ page }) => {
        const start = await point(page, '.handle')

        await page.mouse.move(start.x, start.y)
        await page.mouse.down()
        await page.mouse.move(start.x, start.y + 150, { steps: 10 })

        await expect(page.locator('#end')).toHaveText('swiping')
        await expect(page.locator('#offset')).toHaveText('150')
        await expect(page.locator('#sheet')).toHaveCSS('transform', 'matrix(1, 0, 0, 1, 0, 150)')

        // Resting before letting go leaves no speed, so only the distance counts
        await page.waitForTimeout(200)
        await page.mouse.up()

        await expect(page.locator('#end')).toHaveText('dismissed')
    })

    test('stays when let go slowly before the threshold', async ({ page }) => {
        const start = await point(page, '.handle')

        await page.mouse.move(start.x, start.y)
        await page.mouse.down()
        await page.mouse.move(start.x, start.y + 40, { steps: 5 })
        await page.waitForTimeout(200)
        await page.mouse.up()

        await expect(page.locator('#end')).toHaveText('stayed')
    })

    test('leaves a list that can scroll toward the edge to the browser until it reaches its end', async ({ page }) => {
        await page.locator('#list').evaluate((list) => (list.scrollTop = 100))

        const start = await point(page, '#list')

        await page.mouse.move(start.x, start.y)
        await page.mouse.down()
        await page.mouse.move(start.x, start.y + 150, { steps: 10 })
        await page.mouse.up()

        await expect(page.locator('#end')).toHaveText('none')

        await page.locator('#list').evaluate((list) => (list.scrollTop = 0))

        await page.mouse.move(start.x, start.y)
        await page.mouse.down()
        await page.mouse.move(start.x, start.y + 150, { steps: 10 })
        await page.waitForTimeout(200)
        await page.mouse.up()

        await expect(page.locator('#end')).toHaveText('dismissed')
    })

    test('ignores a move up, away from the edge', async ({ page }) => {
        const start = await point(page, '.handle')

        await page.mouse.move(start.x, start.y)
        await page.mouse.down()
        await page.mouse.move(start.x, start.y - 100, { steps: 10 })
        await page.mouse.up()

        await expect(page.locator('#end')).toHaveText('none')
    })
})
