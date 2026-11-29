import { test, expect } from './test'

test.describe('focusFirstEnabledElement', () => {
    test('focuses the first enabled candidate and returns true', async ({ page }) => {
        await page.click('#focus-enabled-btn')

        await expect(page.locator('#focus-result')).toHaveText('true')
        await expect(page.locator('#active-id')).toHaveText('enabled-second')
    })

    test('returns false when every candidate is missing or disabled', async ({ page }) => {
        await page.locator('#focus-none-btn').focus()
        await page.keyboard.press('Enter')

        await expect(page.locator('#focus-result')).toHaveText('false')
        await expect(page.locator('#active-id')).toHaveText('focus-none-btn')
    })

    test('skips controls disabled through a fieldset', async ({ page }) => {
        const result = await page.evaluate(async () => {
            const modulePath = '/src/index.ts'
            const { focusFirstEnabledElement } = await import(modulePath)
            const fieldset = document.createElement('fieldset')
            const disabled = document.createElement('button')
            const enabled = document.createElement('button')
            fieldset.disabled = true
            fieldset.append(disabled)
            document.body.append(fieldset, enabled)

            try {
                return {
                    result: focusFirstEnabledElement([disabled, enabled]),
                    focused: document.activeElement === enabled,
                }
            } finally {
                fieldset.remove()
                enabled.remove()
            }
        })

        expect(result).toEqual({ result: true, focused: true })
    })
})

test.describe('focusWhenReady', () => {
    for (const inLegend of [false, true]) {
        test(`respects a disabled fieldset and its first legend exception (inLegend=${inLegend})`, async ({ page }) => {
            const focused = await page.evaluate(async (inLegend) => {
                const modulePath = '/src/index.ts'
                const { focusWhenReady } = await import(modulePath)
                const fieldset = document.createElement('fieldset')
                const legend = document.createElement('legend')
                const button = document.createElement('button')
                fieldset.disabled = true
                fieldset.append(legend)
                const parent = inLegend ? legend : fieldset
                parent.append(button)
                document.body.append(fieldset)
                const nextFrame = () => new Promise<void>((resolve) => requestAnimationFrame(() => resolve()))
                const cancel = focusWhenReady(button)

                try {
                    await nextFrame()
                    const before = document.activeElement === button
                    fieldset.disabled = false
                    await nextFrame()

                    return { before, after: document.activeElement === button }
                } finally {
                    cancel()
                    fieldset.remove()
                }
            }, inLegend)

            expect(focused).toEqual({ before: inLegend, after: true })
        })
    }
})
