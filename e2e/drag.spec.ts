import { test, expect } from './test'

async function center(page, selector: string) {
    const box = (await page.locator(selector).boundingBox())!

    return { x: box.x + box.width / 2, y: box.y + box.height / 2 }
}

test.describe('createPointerDrag', () => {
    test('follows the pointer outside the handle until the release', async ({ page }) => {
        const start = await center(page, '#ltr-handle')

        await page.mouse.move(start.x, start.y)
        await page.mouse.down()
        await page.mouse.move(start.x + 40, start.y + 200, { steps: 4 })
        await page.mouse.move(start.x + 60, start.y + 300, { steps: 2 })

        await expect(page.locator('#end')).toHaveText('dragging')
        await expect(page.locator('#delta')).toHaveText('60,300')

        await page.mouse.up()

        await expect(page.locator('#end')).toHaveText('released')
        await expect(page.locator('#moves')).toHaveText('6')
        await expect(page.locator('#rtl')).toHaveText('false')
    })

    test('ignores presses outside the handle', async ({ page }) => {
        const track = (await page.locator('#ltr-track').boundingBox())!

        await page.mouse.move(track.x + track.width - 10, track.y + track.height / 2)
        await page.mouse.down()
        await page.mouse.move(track.x + track.width - 50, track.y + track.height / 2, { steps: 2 })
        await page.mouse.up()

        await expect(page.locator('#end')).toHaveText('none')
    })

    test('reads the direction of the handle', async ({ page }) => {
        const start = await center(page, '#rtl-handle')

        await page.mouse.move(start.x, start.y)
        await page.mouse.down()
        await page.mouse.move(start.x - 30, start.y)
        await page.mouse.up()

        await expect(page.locator('#rtl')).toHaveText('true')
        await expect(page.locator('#delta')).toHaveText('-30,0')
    })

    test('cancels the drag when the handle loses its pointer capture', async ({ page }) => {
        const start = await center(page, '#ltr-handle')

        await page.mouse.move(start.x, start.y)
        await page.mouse.down()
        await page.mouse.move(start.x + 20, start.y)
        await page.evaluate(() => (window as unknown as { removeLtrHandle: () => void }).removeLtrHandle())

        // Browsers report the lost capture of a removed handle with the next pointer event.
        await page.mouse.move(start.x + 80, start.y)
        await expect(page.locator('#end')).toHaveText('cancelled')

        await page.mouse.up()

        await expect(page.locator('#end')).toHaveText('cancelled')
        await expect(page.locator('#delta')).toHaveText('20,0')
    })
})
