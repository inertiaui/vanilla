import { test, expect } from './test'

declare global {
    interface Window {
        cspDemo: { position: () => void; cleanup: () => void; violations: string[] }
    }
}

const pairs = [
    ['#reference-generic', '#panel-generic'],
    ['#reference-first', '#popover-first'],
    ['#reference-second', '#popover-second'],
]

test.describe('Content Security Policy', () => {
    test('anchors several panels and cleans up under a policy without unsafe-inline styles', async ({ page }) => {
        const supported = await page.evaluate(async () => {
            const modulePath = '/src/index.ts'
            const { supportsTopLayerAnchorPositioning } = await import(modulePath)
            return supportsTopLayerAnchorPositioning()
        })
        test.skip(!supported, 'CSS anchor positioning is unavailable')

        const errors: string[] = []
        page.on('pageerror', (error) => errors.push(error.message))

        await page.click('#position-panels')
        await page.evaluate(async () => {
            await new Promise(requestAnimationFrame)
            await new Promise(requestAnimationFrame)
        })
        expect(errors).toEqual([])

        for (const [reference, panel] of pairs) {
            const placement = await page.evaluate(
                ([reference, panel]) => {
                    const referenceRect = document.querySelector(reference)!.getBoundingClientRect()
                    const element = document.querySelector(panel) as HTMLElement
                    const panelRect = element.getBoundingClientRect()
                    return {
                        anchored: Array.from(element.classList).some((name) => name.startsWith('iui-anchor-')),
                        gap: panelRect.top - referenceRect.bottom,
                        alignment: panelRect.left - referenceRect.left,
                    }
                },
                [reference, panel],
            )
            expect(placement.anchored, panel).toBe(true)
            expect(placement.gap, panel).toBeCloseTo(4, 0)
            expect(placement.alignment, panel).toBeCloseTo(0, 0)
        }

        expect(await page.evaluate(() => window.cspDemo.violations)).toEqual([])
        expect(await page.locator('style').count()).toBe(0)

        // An inline <style> element must be blocked, or this page does not test the policy.
        expect(
            await page.evaluate(() => {
                const style = document.createElement('style')
                style.textContent = 'body { color: red }'
                document.head.append(style)
                const blocked = style.sheet === null
                style.remove()
                return blocked
            }),
        ).toBe(true)
        await expect.poll(() => page.evaluate(() => window.cspDemo.violations)).toEqual(['style-src-elem inline'])

        await page.click('#cleanup-panels')
        const cleaned = await page.evaluate(() => ({
            rules: document.adoptedStyleSheets.reduce((count, sheet) => count + sheet.cssRules.length, 0),
            anchorNames: ['reference-generic', 'reference-first', 'reference-second'].map((id) =>
                document.getElementById(id)!.style.getPropertyValue('anchor-name'),
            ),
            anchorClasses: Array.from(document.querySelectorAll('[class*="iui-anchor-"]')).length,
        }))
        expect(cleaned).toEqual({ rules: 0, anchorNames: ['', '', ''], anchorClasses: 0 })
        expect(errors).toEqual([])
    })
})
