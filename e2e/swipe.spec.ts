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

    test('a swipe on a button does not activate it, but clicks and keyboard activation still work', async ({
        page,
    }) => {
        await page.locator('#sheet').evaluate((sheet) => {
            const button = sheet.appendChild(document.createElement('button'))
            button.textContent = '0'
            button.onclick = () => {
                button.textContent = String(Number(button.textContent) + 1)
            }
        })
        const button = page.locator('#sheet button')
        const start = await point(page, '#sheet button')
        await page.mouse.move(start.x, start.y)
        await page.mouse.down()
        await page.mouse.move(start.x, start.y + 40, { steps: 5 })
        await page.waitForTimeout(200)
        await page.mouse.up()
        await expect(page.locator('#end')).toHaveText('stayed')
        await expect(button).toHaveText('0')
        await button.press('Enter')
        await button.click()
        await expect(button).toHaveText('2')
    })

    test('finishes a captured swipe when the pointer is released over an iframe', async ({ page }) => {
        const start = await point(page, '.handle')
        await page.evaluate(() => {
            const frame = document.body.appendChild(document.createElement('iframe'))
            frame.style.cssText = 'position: fixed; right: 0; top: 0; width: 240px; height: 100vh'
        })
        await page.mouse.move(start.x, start.y)
        await page.mouse.down()
        await page.mouse.move(start.x, start.y + 45, { steps: 4 })
        await expect(page.locator('#end')).toHaveText('swiping')
        const frame = await point(page, 'iframe')
        await page.mouse.move(frame.x, start.y + 140, { steps: 6 })
        await page.mouse.up()
        await expect(page.locator('#end')).toHaveText('dismissed')
        await expect(page.locator('#offset')).toHaveText('140')
    })

    test('swipes a nested toast sideways and its sheet down', async ({ page }) => {
        await page.locator('#sheet').evaluate(async (sheet) => {
            const { createSwipeDismiss } = await import('/src/index.ts')
            const toast = sheet.appendChild(document.createElement('div'))
            toast.id = 'toast'
            toast.textContent = 'Saved'
            createSwipeDismiss(toast, {
                edges: ['left', 'right'],
                onEnd: (_, dismiss) => {
                    if (dismiss) toast.textContent = 'Dismissed'
                },
            })
        })

        const start = await point(page, '#toast')
        await page.mouse.move(start.x, start.y)
        await page.mouse.down()
        await page.mouse.move(start.x + 120, start.y, { steps: 5 })
        await page.mouse.up()
        await expect(page.locator('#toast')).toHaveText('Dismissed')
        await expect(page.locator('#end')).toHaveText('none')

        await page.mouse.move(start.x, start.y)
        await page.mouse.down()
        await page.mouse.move(start.x, start.y + 150, { steps: 5 })
        await page.mouse.up()
        await expect(page.locator('#end')).toHaveText('dismissed')
        await expect(page.locator('#offset')).toHaveText('150')
    })

    test('leaves shadow controls and scrollable content alone until the list reaches its edge', async ({ page }) => {
        await page.locator('#sheet').evaluate((sheet) => {
            const root = sheet.attachShadow({ mode: 'open' })
            root.innerHTML =
                '<input type="range"><div id="scroller" style="overflow:auto;height:100px"><div style="height:600px">Items</div></div>'
            root.getElementById('scroller')!.scrollTop = 80
        })
        async function swipeDown(selector: string) {
            const start = await point(page, selector)
            await page.mouse.move(start.x, start.y)
            await page.mouse.down()
            await page.mouse.move(start.x, start.y + 130, { steps: 5 })
            await page.mouse.up()
        }
        await swipeDown('input')
        await expect(page.locator('#end')).toHaveText('none')
        await swipeDown('#scroller')
        await expect(page.locator('#end')).toHaveText('none')
        await page.locator('#scroller').evaluate((el) => (el.scrollTop = 0))
        await swipeDown('#scroller')
        await expect(page.locator('#end')).toHaveText('dismissed')
    })
})
