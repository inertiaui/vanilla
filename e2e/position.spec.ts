import { chromium } from '@playwright/test'

import { test, expect } from './test'

for (const mode of ['generic', 'top-layer', 'mixed']) {
    test(`shared anchors preserve both panels through fallback and cleanup (${mode})`, async ({ page }) => {
        const result = await page.evaluate(async (mode) => {
            const modulePath = '/src/index.ts'
            const {
                computePosition,
                positionTopLayerPopover,
                autoUpdate,
                autoUpdateTopLayerPopover,
                supportsTopLayerAnchorPositioning,
            } = await import(modulePath)
            if (!supportsTopLayerAnchorPositioning()) return null
            const reference = document.createElement('button')
            reference.style.cssText = 'position:fixed;top:300px;left:300px;width:150px;height:30px'
            reference.style.setProperty('anchor-name', '--consumer, --other', 'important')
            const panels = [document.createElement('div'), document.createElement('div')]
            panels.forEach((panel, i) => {
                panel.style.cssText = 'width:80px;height:40px;padding:0;border:0'
                if (mode === 'top-layer' || (mode === 'mixed' && i === 1)) {
                    panel.setAttribute('popover', 'manual')
                }
            })
            document.body.append(reference, ...panels)
            panels.forEach((panel) => {
                if (panel.hasAttribute('popover')) panel.showPopover()
            })
            const functions = panels.map((_, i) =>
                mode === 'top-layer' || (mode === 'mixed' && i === 1)
                    ? [positionTopLayerPopover, autoUpdateTopLayerPopover]
                    : [computePosition, autoUpdate],
            )
            const options = { placement: 'bottom-start', offset: 4, flip: false }
            const cleanups = panels.map((panel, i) => {
                functions[i][0](reference, panel, options)
                return functions[i][1](reference, panel, () => {})
            })
            const measure = () =>
                panels.map((panel) => {
                    const rect = panel.getBoundingClientRect()
                    const ref = reference.getBoundingClientRect()
                    return { gap: rect.top - ref.bottom, alignment: rect.left - ref.left }
                })
            const both = measure()
            const names = reference.style.getPropertyValue('anchor-name')
            functions[0][0](reference, panels[0], { ...options, anchorPositioning: false })
            const fallback = measure()
            cleanups[0]()
            reference.style.left = '350px'
            const remaining = measure()[1]
            cleanups[1]()
            return {
                both,
                fallback,
                remaining,
                names,
                restored: reference.style.getPropertyValue('anchor-name'),
                priority: reference.style.getPropertyPriority('anchor-name'),
            }
        }, mode)
        test.skip(!result, 'Top-layer CSS anchors are unavailable')
        for (const rect of [...result!.both, ...result!.fallback, result!.remaining]) {
            expect(rect.gap).toBeCloseTo(4, 0)
            expect(rect.alignment).toBeCloseTo(0, 0)
        }
        expect(result!.names).toContain('--consumer, --other')
        expect(result!.restored).toBe('--consumer, --other')
        expect(result!.priority).toBe('important')
    })
}

for (const change of ['placement and offset', 'flip', 'direction', 'reference']) {
    test(`anchored computePosition updates ${change} on the same element`, async ({ page }) => {
        const result = await page.evaluate(async (change) => {
            const modulePath = '/src/index.ts'
            const { computePosition, supportsAnchorPositioning } = await import(modulePath)
            if (!supportsAnchorPositioning() || !CSS.supports('position-try-fallbacks', 'flip-block')) return null
            const reference = document.createElement('button')
            const replacement = document.createElement('button')
            const floating = document.createElement('div')
            reference.style.cssText = 'position:fixed;top:300px;left:300px;width:150px;height:30px'
            replacement.style.cssText = 'position:fixed;top:400px;left:500px;width:150px;height:30px'
            floating.style.cssText = 'width:80px;height:40px'
            document.body.append(reference, replacement, floating)
            const options = { placement: 'bottom-start', offset: 4, flip: false }
            if (change === 'flip') reference.style.top = `${window.innerHeight - 40}px`
            computePosition(reference, floating, options)
            if (change === 'placement and offset') Object.assign(options, { placement: 'top-end', offset: 20 })
            if (change === 'flip') options.flip = true
            if (change === 'direction') reference.style.direction = 'rtl'
            const active = change === 'reference' ? replacement : reference
            computePosition(active, floating, options)
            // CSS position-try selection may settle on the next rendering frame.
            await new Promise(requestAnimationFrame)
            await new Promise(requestAnimationFrame)
            const rect = floating.getBoundingClientRect()
            const ref = active.getBoundingClientRect()
            const above = change === 'placement and offset' || change === 'flip'
            const alignRight = change === 'placement and offset' || change === 'direction'
            const sheet = (document.getElementById('inertiaui-anchor-styles') as HTMLStyleElement).sheet!
            const original = sheet.cssRules[0]
            for (let i = 0; i < 10; i++) computePosition(active, floating, options)
            return {
                verticalGap: above ? ref.top - rect.bottom : rect.top - ref.bottom,
                alignmentError: alignRight ? rect.right - ref.right : rect.left - ref.left,
                reused: sheet.cssRules.length === 1 && sheet.cssRules[0] === original,
            }
        }, change)
        test.skip(!result, 'CSS anchor positioning and flip are unavailable')
        expect(result!.verticalGap).toBeCloseTo(change === 'placement and offset' ? 20 : 4, 0)
        expect(result!.alignmentError).toBeCloseTo(0, 0)
        expect(result!.reused).toBe(true)
    })
}

for (const anchorPositioning of [false, true]) {
    test(`non-flipping top-layer sizing follows changed width and content (anchors=${anchorPositioning})`, async ({
        page,
    }) => {
        const results = await page.evaluate(async (anchorPositioning) => {
            const modulePath = '/src/index.ts'
            const { positionTopLayerPopover } = await import(modulePath)
            const reference = document.createElement('button')
            const floating = document.createElement('div')
            reference.style.cssText = 'position:fixed;left:100px;top:100px;width:180px;height:30px'
            floating.setAttribute('popover', 'manual')
            document.body.append(reference, floating)
            floating.showPopover()
            try {
                return [180, 260, 140].map((width, index) => {
                    reference.style.width = `${width}px`
                    floating.innerHTML = '<div>Menu content with several wrapping words.</div>'.repeat(index ? 100 : 3)
                    const result = positionTopLayerPopover(reference, floating, {
                        flip: false,
                        matchReferenceWidth: true,
                        anchorPositioning,
                    })
                    const rect = floating.getBoundingClientRect()
                    return {
                        placement: result.placement,
                        matchesWidth: Math.abs(rect.width - reference.getBoundingClientRect().width) < 1,
                        belowReference: Math.abs(rect.top - reference.getBoundingClientRect().bottom - 4) < 1,
                        bounded: rect.bottom <= window.innerHeight,
                        scrollsWhenTall: index === 0 || floating.scrollHeight > floating.clientHeight,
                    }
                })
            } finally {
                floating.hidePopover()
                reference.remove()
                floating.remove()
            }
        }, anchorPositioning)
        expect(results).toEqual(
            Array.from({ length: 3 }, () => ({
                placement: 'bottom-start',
                matchesWidth: true,
                belowReference: true,
                bounded: true,
                scrollsWhenTall: true,
            })),
        )
    })
}

for (const anchorPositioning of [false, true]) {
    test(`top-layer popovers are at least minWidth and at least as wide as a matched reference (anchors=${anchorPositioning})`, async ({
        page,
    }) => {
        const widths = await page.evaluate(async (anchorPositioning) => {
            const modulePath = '/src/index.ts'
            const { positionTopLayerPopover } = await import(modulePath)
            const reference = document.createElement('button')
            const floating = document.createElement('div')
            reference.style.cssText = 'position:fixed;left:40px;top:100px;width:120px;height:30px'
            floating.setAttribute('popover', 'manual')
            floating.textContent = 'Short'
            document.body.append(reference, floating)
            floating.showPopover()
            try {
                return [120, 360].map((width) => {
                    reference.style.width = `${width}px`
                    positionTopLayerPopover(reference, floating, {
                        matchReferenceWidth: true,
                        minWidth: 240,
                        anchorPositioning,
                    })
                    return Math.round(floating.getBoundingClientRect().width)
                })
            } finally {
                floating.hidePopover()
                reference.remove()
                floating.remove()
            }
        }, anchorPositioning)
        expect(widths).toEqual([240, 360])
    })
}

test('reuses unchanged top-layer anchor rules and repairs changed or missing rules', async ({ page }) => {
    const supported = await page.evaluate(() => (window as any).supportsTopLayerAnchorPositioning())
    test.skip(!supported, 'CSS anchor positioning is unavailable')
    const result = await page.evaluate(async () => {
        const modulePath = '/src/index.ts'
        const { positionTopLayerPopover, autoUpdateTopLayerPopover } = await import(modulePath)
        const reference = document.createElement('button')
        reference.style.cssText = 'position:fixed;top:100px;left:100px;width:150px;height:30px'
        const floating = document.createElement('div')
        floating.textContent = 'Popover'
        floating.setAttribute('popover', 'manual')
        document.body.append(reference, floating)
        floating.showPopover()
        const options = { placement: 'bottom-start', offset: 4, matchReferenceWidth: true }
        positionTopLayerPopover(reference, floating, options)
        const sheet = () => (document.getElementById('inertiaui-anchor-styles') as HTMLStyleElement).sheet!
        const className = Array.from(floating.classList).find((name) => name.startsWith('iui-anchor-'))!
        const rule = () =>
            Array.from(sheet().cssRules).find(
                (rule) => (rule as CSSStyleRule).selectorText === `.${className}`,
            ) as CSSStyleRule
        const initial = rule()
        const text = initial.cssText
        const observed = new MutationObserver(() => {})
        observed.observe(reference, { attributes: true })
        observed.observe(floating, { attributes: true, attributeFilter: ['class'] })
        for (let i = 0; i < 10; i++) positionTopLayerPopover(reference, floating, options)
        const reused = rule() === initial
        const unchangedAttributes = observed.takeRecords().length === 0
        observed.disconnect()

        initial.style.setProperty('margin-top', '999px')
        positionTopLayerPopover(reference, floating, options)
        const repaired = rule().cssText === text
        const index = Array.from(sheet().cssRules).indexOf(rule())
        sheet().deleteRule(index)
        positionTopLayerPopover(reference, floating, options)
        const recreated = rule().cssText === text

        positionTopLayerPopover(reference, floating, { ...options, offset: 16 })
        const moved =
            Math.abs(floating.getBoundingClientRect().top - reference.getBoundingClientRect().bottom - 16) < 0.5
        const changedRule = rule() !== initial && rule().cssText !== text
        const cleanup = autoUpdateTopLayerPopover(reference, floating, () => {})
        cleanup()
        const cleaned =
            !rule() &&
            !reference.style.getPropertyValue('anchor-name') &&
            !floating.style.getPropertyValue('position-anchor')
        floating.hidePopover()
        floating.remove()
        reference.remove()
        return { reused, unchangedAttributes, repaired, recreated, moved, changedRule, cleaned }
    })
    expect(result).toEqual({
        reused: true,
        unchangedAttributes: true,
        repaired: true,
        recreated: true,
        moved: true,
        changedRule: true,
        cleaned: true,
    })
})

test.describe('computePosition', () => {
    test.beforeEach(async ({ page }) => {
        await page.setViewportSize({ width: 1024, height: 768 })
    })

    test('bottom-start placement positions below reference', async ({ page }) => {
        await page.click('#pos-bottom-start')

        await expect(page.locator('#floating')).toBeVisible()

        const refBox = await page.locator('#reference').boundingBox()
        const floatingBox = await page.locator('#floating').boundingBox()

        // Floating should be below reference and left-aligned
        expect(floatingBox!.y).toBeGreaterThanOrEqual(refBox!.y + refBox!.height - 2)
        expect(Math.abs(floatingBox!.x - refBox!.x)).toBeLessThan(5)
        await expect(page.locator('#result-placement')).toHaveText('bottom-start')
    })

    test('bottom (center) placement centers horizontally', async ({ page }) => {
        await page.click('#pos-bottom')

        const refBox = await page.locator('#reference').boundingBox()
        const floatingBox = await page.locator('#floating').boundingBox()

        // Floating center should be close to reference center
        const refCenter = refBox!.x + refBox!.width / 2
        const floatingCenter = floatingBox!.x + floatingBox!.width / 2
        expect(Math.abs(floatingCenter - refCenter)).toBeLessThan(5)
    })

    test('bottom-end placement right-aligns', async ({ page }) => {
        await page.click('#pos-bottom-end')

        const refBox = await page.locator('#reference').boundingBox()
        const floatingBox = await page.locator('#floating').boundingBox()

        // Floating right edge should align with reference right edge
        const refRight = refBox!.x + refBox!.width
        const floatingRight = floatingBox!.x + floatingBox!.width
        expect(Math.abs(floatingRight - refRight)).toBeLessThan(5)
    })

    test('top placement positions above reference', async ({ page }) => {
        await page.click('#pos-top')

        const refBox = await page.locator('#reference').boundingBox()
        const floatingBox = await page.locator('#floating').boundingBox()

        // Floating bottom should be at or above reference top
        expect(floatingBox!.y + floatingBox!.height).toBeLessThanOrEqual(refBox!.y + 2)
        await expect(page.locator('#result-placement')).toHaveText('top')
    })

    test('top-start placement positions above and left-aligned', async ({ page }) => {
        await page.click('#pos-top-start')

        const refBox = await page.locator('#reference').boundingBox()
        const floatingBox = await page.locator('#floating').boundingBox()

        expect(floatingBox!.y + floatingBox!.height).toBeLessThanOrEqual(refBox!.y + 2)
        expect(Math.abs(floatingBox!.x - refBox!.x)).toBeLessThan(5)
    })

    test('right placement positions to the right', async ({ page }) => {
        await page.click('#pos-right')

        const refBox = await page.locator('#reference').boundingBox()
        const floatingBox = await page.locator('#floating').boundingBox()

        // Floating left edge should be at or after reference right edge
        expect(floatingBox!.x).toBeGreaterThanOrEqual(refBox!.x + refBox!.width - 2)
    })

    test('applies offset', async ({ page }) => {
        await page.click('#pos-with-offset')

        const refBox = await page.locator('#reference').boundingBox()
        const floatingBox = await page.locator('#floating').boundingBox()

        // With offset=8, the gap between reference bottom and floating top should be ~8px
        const gap = floatingBox!.y - (refBox!.y + refBox!.height)
        expect(gap).toBeGreaterThanOrEqual(6)
        expect(gap).toBeLessThanOrEqual(10)
    })

    test('flips when overflowing viewport', async ({ page }) => {
        await page.click('#pos-flip-btn')

        const refBox = await page.locator('#reference-bottom').boundingBox()
        const floatingBox = await page.locator('#floating').boundingBox()

        // The floating element should be ABOVE the reference (flipped from bottom to top)
        expect(floatingBox!.y + floatingBox!.height).toBeLessThanOrEqual(refBox!.y + 2)
    })

    test('does not flip when flip is disabled', async ({ page }) => {
        await page.click('#pos-no-flip')

        const refBox = await page.locator('#reference-bottom').boundingBox()
        const floatingBox = await page.locator('#floating').boundingBox()

        // The floating element should be BELOW the reference (not flipped)
        expect(floatingBox!.y).toBeGreaterThanOrEqual(refBox!.y + refBox!.height - 2)
        await expect(page.locator('#result-placement')).toHaveText('bottom-start')
    })

    test('floating element is visible and positioned', async ({ page }) => {
        await page.click('#pos-bottom-start')

        const floating = page.locator('#floating')
        await expect(floating).toBeVisible()

        // Should have fixed positioning
        const position = await floating.evaluate((el) => getComputedStyle(el).position)
        expect(position).toBe('fixed')
    })
})

test.describe('autoSize option', () => {
    test.beforeEach(async ({ page }) => {
        await page.setViewportSize({ width: 1024, height: 768 })
    })

    test('caps height to the space below the reference and adds a scrollbar', async ({ page }) => {
        await page.click('#pos-size-bottom')

        const floating = page.locator('#floating-tall')

        // Inline styles are applied
        const maxHeight = await floating.evaluate((el) => el.style.maxHeight)
        const overflowY = await floating.evaluate((el) => el.style.overflowY)
        expect(maxHeight).toContain('min(')
        expect(maxHeight).toContain('var(--iui-max-height, 100vh)')
        expect(overflowY).toBe('auto')

        // Reference top:300 height:40 → space below ≈ 768 - 340 - 8 = 420
        const { clientHeight, scrollHeight } = await floating.evaluate((el) => ({
            clientHeight: el.clientHeight,
            scrollHeight: el.scrollHeight,
        }))
        expect(clientHeight).toBeGreaterThan(400)
        expect(clientHeight).toBeLessThan(440)

        // Content (1500px) is taller than the cap → element scrolls
        expect(scrollHeight).toBeGreaterThan(clientHeight)

        // Element stays inside the viewport
        const box = await floating.boundingBox()
        expect(box!.y + box!.height).toBeLessThanOrEqual(768)
    })

    test('shrinks to the small space left below a near-bottom reference', async ({ page }) => {
        await page.click('#pos-size-top')

        const floating = page.locator('#floating-tall')

        const maxHeight = await floating.evaluate((el) => el.style.maxHeight)
        expect(maxHeight).toContain('min(')
        expect(await floating.evaluate((el) => el.style.overflowY)).toBe('auto')

        // Reference sits ~20px from the bottom, so the cap is a small sliver and
        // the tall content scrolls rather than overflowing the viewport.
        const { clientHeight, scrollHeight } = await floating.evaluate((el) => ({
            clientHeight: el.clientHeight,
            scrollHeight: el.scrollHeight,
        }))
        expect(clientHeight).toBeGreaterThan(0)
        expect(scrollHeight).toBeGreaterThan(clientHeight)

        const box = await floating.boundingBox()
        expect(box!.y + box!.height).toBeLessThanOrEqual(768 + 2)
    })

    test('respects the --iui-max-height CSS variable cap', async ({ page }) => {
        await page.click('#pos-size-cap')

        const floating = page.locator('#floating-tall')
        // var cap (120px) is smaller than the available space → it wins
        const clientHeight = await floating.evaluate((el) => el.clientHeight)
        expect(clientHeight).toBeGreaterThan(110)
        expect(clientHeight).toBeLessThan(130)
    })

    test('leaves height unconstrained when autoSize is not set', async ({ page }) => {
        await page.click('#pos-no-size')

        const floating = page.locator('#floating-tall')
        expect(await floating.evaluate((el) => el.style.maxHeight)).toBe('')
        expect(await floating.evaluate((el) => el.style.overflowY)).toBe('')

        // No clamp → full content height, not scrollable
        const { clientHeight, scrollHeight } = await floating.evaluate((el) => ({
            clientHeight: el.clientHeight,
            scrollHeight: el.scrollHeight,
        }))
        expect(scrollHeight).toBe(clientHeight)
        expect(clientHeight).toBeGreaterThan(1000)
    })
})

test.describe('autoUpdate', () => {
    test('calls update on scroll and stops after cleanup', async ({ page }) => {
        await page.setViewportSize({ width: 1024, height: 768 })
        await page.click('#start-auto-btn')

        // Wait for initial RAF-batched updates to settle
        await page.waitForTimeout(100)
        const countAfterStart = Number(await page.locator('#auto-update-count').textContent())

        // Scroll to trigger update
        await page.evaluate(() => window.scrollBy(0, 100))
        await page.waitForTimeout(100)
        const countAfterScroll = Number(await page.locator('#auto-update-count').textContent())
        expect(countAfterScroll).toBeGreaterThan(countAfterStart)

        // Stop and scroll again
        await page.click('#stop-auto-btn')
        const countAfterStop = Number(await page.locator('#auto-update-count').textContent())
        await page.evaluate(() => window.scrollBy(0, 100))
        await page.waitForTimeout(100)
        const countAfterSecondScroll = Number(await page.locator('#auto-update-count').textContent())
        expect(countAfterSecondScroll).toBe(countAfterStop)
    })
})

for (const anchorPositioning of [false, true]) {
    test(`keeps the flipped side after filtering and resets on reopen (anchors=${anchorPositioning})`, async ({
        page,
    }) => {
        const result = await page.evaluate(async (anchorPositioning) => {
            const { autoUpdateTopLayerPopover, positionTopLayerPopover } = await import('/src/index.ts')
            const reference = document.createElement('button')
            reference.style.cssText = 'position: fixed; left: 100px; top: 500px; width: 100px; height: 40px'
            const popover = document.createElement('div')
            popover.setAttribute('popover', 'manual')
            popover.style.cssText = 'width: 200px; padding: 0; border: 0'
            const content = document.createElement('div')
            content.style.height = '300px'
            popover.append(content)
            document.body.append(reference, popover)
            popover.showPopover()
            let placement = ''
            const update = () => {
                placement = positionTopLayerPopover(reference, popover, {
                    placement: 'bottom-start',
                    anchorPositioning,
                }).placement
            }
            update()
            const cleanup = autoUpdateTopLayerPopover(reference, popover, update)
            for (let i = 0; i < 10; i++) await new Promise(requestAnimationFrame)
            const before = { placement, top: popover.getBoundingClientRect().top }
            content.style.height = '100px'
            // Recalculate the native path too; CSS anchors otherwise handle shrinking without JS.
            window.dispatchEvent(new Event('resize'))
            for (let i = 0; i < 10; i++) await new Promise(requestAnimationFrame)
            const after = { placement, top: popover.getBoundingClientRect().top }
            cleanup()
            popover.hidePopover()
            popover.showPopover()
            update()
            const reopened = { placement, top: popover.getBoundingClientRect().top }
            return { before, after, reopened }
        }, anchorPositioning)
        expect(result.before.placement).toBe('top-start')
        expect(result.after.placement).toBe('top-start')
        expect(result.after.top).toBeLessThan(500)
        expect(result.reopened.placement).toBe('bottom-start')
    })
}

test.describe('positionTopLayerPopover', () => {
    test.beforeEach(async ({ page }) => {
        await page.setViewportSize({ width: 1024, height: 768 })
    })

    test('positions a top-layer popover and matches reference width', async ({ page }) => {
        await page.click('#pos-top-layer')

        const refBox = await page.locator('#reference-wide').boundingBox()
        const floatingBox = await page.locator('#top-layer-popover').boundingBox()

        expect(floatingBox!.y).toBeGreaterThanOrEqual(refBox!.y + refBox!.height - 2)
        expect(Math.abs(floatingBox!.x - refBox!.x)).toBeLessThan(5)
        expect(Math.abs(floatingBox!.width - refBox!.width)).toBeLessThan(2)
        await expect(page.locator('#result-placement')).toHaveText('bottom-start')

        await expect(page.locator('#top-layer-popover')).toBeVisible()
        await expect(page.locator('#floating-style-pos')).toHaveText('fixed')
    })

    test('uses CSS anchor positioning for top-layer popovers when available', async ({ page }) => {
        const supported = await page.evaluate(() => (window as any).supportsTopLayerAnchorPositioning())

        test.skip(!supported, 'CSS Anchor Positioning is not available in this browser')

        await page.click('#pos-top-layer')

        const styles = await page.locator('#top-layer-popover').evaluate((el) => {
            const popover = el as HTMLElement
            const reference = document.getElementById('reference-wide') as HTMLElement
            const anchorClass = Array.from(popover.classList).find((className) => className.startsWith('iui-anchor-'))
            const anchorRule = Array.from(document.styleSheets)
                .flatMap((styleSheet) => Array.from(styleSheet.cssRules))
                .find((rule) => (rule as CSSStyleRule).selectorText === `.${anchorClass}`) as CSSStyleRule | undefined

            return {
                anchorName: reference.style.getPropertyValue('anchor-name'),
                positionAnchor: popover.style.getPropertyValue('position-anchor'),
                top: popover.style.top,
                left: popover.style.left,
                width: popover.style.width,
                hasAnchorClass: Boolean(anchorClass),
                anchorRuleText: anchorRule?.cssText ?? '',
            }
        })

        expect(styles.anchorName).toMatch(/^--iui-anchor-/)
        expect(styles.positionAnchor).toBe(styles.anchorName)
        expect(styles.top).toBe('')
        expect(styles.left).toBe('')
        expect(styles.width).toContain('anchor-size(width)')
        expect(styles.hasAnchorClass).toBe(true)
        expect(styles.anchorRuleText).toContain('position-try')
    })

    test('falls back to manual positioning when CSS anchor output still overflows the viewport', async ({ page }) => {
        const supported = await page.evaluate(() => (window as any).supportsTopLayerAnchorPositioning())

        test.skip(!supported, 'CSS Anchor Positioning is not available in this browser')

        await page.click('#pos-top-layer-anchor-overflow')

        const styles = await page.locator('#top-layer-popover').evaluate((el) => {
            const popover = el as HTMLElement
            const reference = document.getElementById('reference-wide') as HTMLElement
            const rect = popover.getBoundingClientRect()

            return {
                anchorName: reference.style.getPropertyValue('anchor-name'),
                positionAnchor: popover.style.getPropertyValue('position-anchor'),
                top: popover.style.top,
                left: popover.style.left,
                hasAnchorClass: Array.from(popover.classList).some((className) => className.startsWith('iui-anchor-')),
                rect: {
                    top: rect.top,
                    left: rect.left,
                    right: rect.right,
                    bottom: rect.bottom,
                },
            }
        })

        expect(styles.anchorName).toBe('')
        expect(styles.positionAnchor).toBe('')
        expect(styles.top).toMatch(/px$/)
        expect(styles.left).toMatch(/px$/)
        expect(styles.hasAnchorClass).toBe(false)
        expect(styles.rect.top).toBeGreaterThanOrEqual(0)
        expect(styles.rect.left).toBeGreaterThanOrEqual(0)
        expect(styles.rect.right).toBeLessThanOrEqual(1024)
        expect(styles.rect.bottom).toBeLessThanOrEqual(768)
        await expect(page.locator('#result-placement')).toHaveText('bottom-start')
    })

    test('uses CSS stretch sizing for top-layer popovers when available', async ({ page }) => {
        const supported = await page.evaluate(
            () =>
                (window as any).supportsTopLayerAnchorPositioning() &&
                CSS.supports('height', 'max-content') &&
                CSS.supports('max-height', 'stretch'),
        )

        test.skip(!supported, 'CSS Anchor Positioning stretch sizing is not available in this browser')

        await page.click('#pos-top-layer')

        const before = await page.locator('#top-layer-popover').evaluate((el) => {
            const popover = el as HTMLElement
            const rect = popover.getBoundingClientRect()

            return {
                height: rect.height,
                inlineMaxHeight: popover.style.maxHeight,
                clientHeight: popover.clientHeight,
                scrollHeight: popover.scrollHeight,
            }
        })

        await page.setViewportSize({ width: 1024, height: 540 })
        await page.waitForTimeout(100)

        const after = await page.locator('#top-layer-popover').evaluate((el) => {
            const popover = el as HTMLElement
            const rect = popover.getBoundingClientRect()

            return {
                height: rect.height,
                inlineMaxHeight: popover.style.maxHeight,
                clientHeight: popover.clientHeight,
                scrollHeight: popover.scrollHeight,
            }
        })

        expect(before.inlineMaxHeight).toBe('')
        expect(after.inlineMaxHeight).toBe('')
        expect(before.scrollHeight).toBeGreaterThan(before.clientHeight)
        expect(after.scrollHeight).toBeGreaterThan(after.clientHeight)
        expect(after.height).toBeLessThan(before.height - 100)
    })

    test('keeps the CSS anchor identity stable across top-layer auto updates', async ({ page }) => {
        const supported = await page.evaluate(() => (window as any).supportsTopLayerAnchorPositioning())

        test.skip(!supported, 'CSS Anchor Positioning is not available in this browser')

        await page.click('#start-top-layer-auto-btn')
        await page.waitForTimeout(100)

        const before = await page.locator('#top-layer-popover').evaluate((el) => {
            const popover = el as HTMLElement
            const reference = document.getElementById('reference-wide') as HTMLElement

            return {
                anchorName: reference.style.getPropertyValue('anchor-name'),
                positionAnchor: popover.style.getPropertyValue('position-anchor'),
                anchorClass: Array.from(popover.classList).find((className) => className.startsWith('iui-anchor-')),
            }
        })

        await page.evaluate(() => window.scrollBy(0, 25))
        await page.waitForTimeout(100)

        const after = await page.locator('#top-layer-popover').evaluate((el) => {
            const popover = el as HTMLElement
            const reference = document.getElementById('reference-wide') as HTMLElement

            return {
                anchorName: reference.style.getPropertyValue('anchor-name'),
                positionAnchor: popover.style.getPropertyValue('position-anchor'),
                anchorClass: Array.from(popover.classList).find((className) => className.startsWith('iui-anchor-')),
            }
        })

        expect(after.anchorName).toBe(before.anchorName)
        expect(after.positionAnchor).toBe(before.positionAnchor)
        expect(after.anchorClass).toBe(before.anchorClass)
    })

    test('keeps the manual top-layer fallback available', async ({ page }) => {
        await page.click('#pos-top-layer-manual')

        const styles = await page.locator('#top-layer-popover').evaluate((el) => {
            const popover = el as HTMLElement
            const reference = document.getElementById('reference-wide') as HTMLElement

            return {
                anchorName: reference.style.getPropertyValue('anchor-name'),
                positionAnchor: popover.style.getPropertyValue('position-anchor'),
                top: popover.style.top,
                left: popover.style.left,
                width: popover.style.width,
                maxHeight: popover.style.maxHeight,
                hasAnchorClass: Array.from(popover.classList).some((className) => className.startsWith('iui-anchor-')),
            }
        })

        expect(styles.anchorName).toBe('')
        expect(styles.positionAnchor).toBe('')
        expect(styles.top).toMatch(/px$/)
        expect(styles.left).toMatch(/px$/)
        expect(styles.width).toMatch(/px$/)
        expect(styles.maxHeight).toMatch(/px$/)
        expect(styles.hasAnchorClass).toBe(false)
    })

    test('applies top-layer offset without matching reference width', async ({ page }) => {
        await page.click('#pos-top-layer-offset')

        const refBox = await page.locator('#reference-wide').boundingBox()
        const floatingBox = await page.locator('#top-layer-popover').boundingBox()

        const gap = floatingBox!.y - (refBox!.y + refBox!.height)
        expect(gap).toBeGreaterThanOrEqual(10)
        expect(gap).toBeLessThanOrEqual(14)
        expect(Math.abs(floatingBox!.width - refBox!.width)).toBeGreaterThan(20)
        expect(floatingBox!.x).toBeGreaterThanOrEqual(16)
        await expect(page.locator('#result-placement')).toHaveText('bottom-start')
    })

    test('keeps a top-layer popover below the reference when flip is disabled', async ({ page }) => {
        await page.click('#pos-top-layer-no-flip')

        const refBox = await page.locator('#reference-bottom').boundingBox()
        const floatingBox = await page.locator('#top-layer-popover').boundingBox()
        const maxHeight = await page.locator('#top-layer-popover').evaluate((el) => (el as HTMLElement).style.maxHeight)

        expect(floatingBox!.y).toBeGreaterThanOrEqual(refBox!.y + refBox!.height - 2)
        expect(maxHeight).toMatch(/px$/)
        await expect(page.locator('#result-placement')).toHaveText('bottom-start')
    })

    test('flips a tall top-layer popover and constrains height to available space', async ({ page }) => {
        const usesStretchSizing = await page.evaluate(
            () =>
                (window as any).supportsTopLayerAnchorPositioning() &&
                CSS.supports('height', 'max-content') &&
                CSS.supports('max-height', 'stretch'),
        )

        await page.click('#pos-top-layer-flip')

        const refBox = await page.locator('#reference-bottom').boundingBox()
        const floatingBox = await page.locator('#top-layer-popover').boundingBox()

        expect(floatingBox!.y + floatingBox!.height).toBeLessThanOrEqual(refBox!.y + 2)
        await expect(page.locator('#result-placement')).toHaveText('top-start')

        const { clientHeight, scrollHeight, maxHeight } = await page.locator('#top-layer-popover').evaluate((el) => ({
            clientHeight: el.clientHeight,
            scrollHeight: el.scrollHeight,
            maxHeight: (el as HTMLElement).style.maxHeight,
        }))
        if (usesStretchSizing) {
            expect(maxHeight).toBe('')
        } else {
            expect(maxHeight).toContain('px')
        }
        expect(scrollHeight).toBeGreaterThan(clientHeight)
        expect(floatingBox!.y).toBeGreaterThanOrEqual(8)
    })

    test('lets CSS-anchored top-layer popovers follow scroll without JS scroll updates', async ({ page }) => {
        const usesCssAnchorPositioning = await page.evaluate(() => (window as any).supportsTopLayerAnchorPositioning())

        await page.click('#start-top-layer-auto-btn')

        await page.waitForTimeout(100)
        const countAfterStart = Number(await page.locator('#top-layer-auto-update-count').textContent())

        await page.evaluate(() => window.scrollBy(0, 100))
        await page.waitForTimeout(100)
        const countAfterScroll = Number(await page.locator('#top-layer-auto-update-count').textContent())
        if (usesCssAnchorPositioning) {
            expect(countAfterScroll).toBe(countAfterStart)
        } else {
            expect(countAfterScroll).toBeGreaterThan(countAfterStart)
        }

        await page.evaluate(() => document.getElementById('stop-top-layer-auto-btn')?.click())
        const countAfterStop = Number(await page.locator('#top-layer-auto-update-count').textContent())
        await page.evaluate(() => window.scrollBy(0, 100))
        await page.waitForTimeout(100)
        const countAfterSecondScroll = Number(await page.locator('#top-layer-auto-update-count').textContent())
        expect(countAfterSecondScroll).toBe(countAfterStop)
    })

    test('auto-updates manual top-layer fallback popovers and stops after cleanup', async ({ page }) => {
        await page.click('#start-top-layer-auto-manual-btn')

        await page.waitForTimeout(100)
        const countAfterStart = Number(await page.locator('#top-layer-auto-update-count').textContent())

        await page.evaluate(() => window.scrollBy(0, 100))
        await page.waitForTimeout(100)
        const countAfterScroll = Number(await page.locator('#top-layer-auto-update-count').textContent())
        expect(countAfterScroll).toBeGreaterThan(countAfterStart)

        await page.evaluate(() => document.getElementById('stop-top-layer-auto-btn')?.click())
        const countAfterStop = Number(await page.locator('#top-layer-auto-update-count').textContent())
        await page.evaluate(() => window.scrollBy(0, 100))
        await page.waitForTimeout(100)
        const countAfterSecondScroll = Number(await page.locator('#top-layer-auto-update-count').textContent())
        expect(countAfterSecondScroll).toBe(countAfterStop)
    })

    test('repositions a manual top-layer popover before the frame in which its content grows is painted', async ({
        page,
    }) => {
        const result = await page.evaluate(async () => {
            const { autoUpdateTopLayerPopover, positionTopLayerPopover } = await import('/src/index.ts')
            const nextFrame = () => new Promise((resolve) => requestAnimationFrame(resolve))
            const reference = document.createElement('button')
            const popover = document.createElement('div')
            const options = { placement: 'top-start', flip: false, offset: 4, anchorPositioning: false } as const

            reference.textContent = 'Trigger'
            reference.style.cssText = 'position: fixed; left: 40px; top: 500px; height: 40px'
            popover.setAttribute('popover', 'manual')
            popover.style.cssText = 'margin: 0; padding: 0; border: 0; width: 200px'
            popover.innerHTML = '<div style="height: 40px">Input</div>'
            document.body.append(reference, popover)
            popover.showPopover()

            const cleanup = autoUpdateTopLayerPopover(reference, popover, () =>
                positionTopLayerPopover(reference, popover, options),
            )
            positionTopLayerPopover(reference, popover, options)

            // Let the updates that the initial ResizeObserver notifications queue settle.
            for (let frame = 0; frame < 5; frame++) {
                await nextFrame()
            }

            // This runs among the frame's animation callbacks, before its layout and ResizeObserver.
            // The next callback runs first in the next frame, before any update queued by this
            // frame, so it measures the position that was painted with the grown content.
            popover.insertAdjacentHTML('afterbegin', '<div style="height: 60px">Error</div>')
            await nextFrame()

            const popoverBottom = popover.getBoundingClientRect().bottom
            const referenceTop = reference.getBoundingClientRect().top
            const side = popover.getAttribute('data-inertiaui-side')
            cleanup()

            return { popoverBottom, referenceTop, side }
        })

        expect(result.popoverBottom).toBeLessThanOrEqual(result.referenceTop - 4)
        expect(result.side).toBe('top')
    })

    test('keeps a top-layer popover that holds focus visible until focus leaves it', async ({ page }) => {
        const result = await page.evaluate(async () => {
            const { autoUpdateTopLayerPopover, positionTopLayerPopover } = await import('/src/index.ts')
            const frames = async (count: number) => {
                for (let frame = 0; frame < count; frame++) {
                    await new Promise((resolve) => requestAnimationFrame(resolve))
                }
            }
            const reference = document.createElement('button')
            const popover = document.createElement('div')
            const spacer = document.createElement('div')
            const options = { placement: 'bottom-start', anchorPositioning: false } as const

            reference.textContent = 'Trigger'
            reference.style.cssText = 'position: absolute; left: 40px; top: 20px; height: 40px'
            spacer.style.height = '3000px'
            popover.setAttribute('popover', 'manual')
            popover.style.cssText = 'margin: 0; padding: 0; border: 0; width: 200px'
            popover.innerHTML = '<div style="height: 150px"></div><button>Delete</button>'
            document.body.append(spacer, reference, popover)
            window.scrollTo(0, 0)
            popover.showPopover()

            const update = () => positionTopLayerPopover(reference, popover, options)
            const cleanup = autoUpdateTopLayerPopover(reference, popover, update, { keepVisibleWhileFocused: true })
            update()
            await frames(5)

            // A popover that scrolls with the page scrolls it when its content is scrolled into view, as
            // Playwright does before it retries a click, which takes the reference out of view.
            const button = popover.querySelector('button')!
            button.focus()
            button.scrollIntoView({ block: 'start' })
            await frames(5)

            const focused = {
                position: popover.style.position,
                referenceBottom: reference.getBoundingClientRect().bottom,
                visibility: getComputedStyle(popover).visibility,
                buttonFocused: document.activeElement === button,
            }

            button.blur()
            await frames(5)

            const blurred = getComputedStyle(popover).visibility

            window.scrollTo(0, 0)
            await frames(5)

            const restored = getComputedStyle(popover).visibility
            cleanup()
            popover.remove()
            reference.remove()
            spacer.remove()

            return { focused, blurred, restored }
        })

        expect(result.focused.position).toBe('absolute')
        expect(result.focused.referenceBottom).toBeLessThan(0)
        expect(result.focused.visibility).toBe('visible')
        expect(result.focused.buttonFocused).toBe(true)
        expect(result.blurred).toBe('hidden')
        expect(result.restored).toBe('visible')
    })

    test('keeps an opted-in panel visible while its nested popover holds focus', async ({ page }) => {
        await page.evaluate(async () => {
            const { autoUpdateTopLayerPopover } = await import('/src/index.ts')
            document.body.innerHTML = `
                <button id="bell" popovertarget="inbox">Inbox</button>
                <div id="inbox" popover>
                    <button popovertarget="actions">Actions</button>
                    <div id="actions" popover><button>Pause</button></div>
                </div>
            `
            document.body.style.height = '3000px'
            autoUpdateTopLayerPopover(document.getElementById('bell'), document.getElementById('inbox'), () => {}, {
                keepVisibleWhileFocused: true,
            })
        })

        await page.getByRole('button', { name: 'Inbox' }).click()
        await page.getByRole('button', { name: 'Actions' }).click()
        const pause = page.getByRole('button', { name: 'Pause' })
        await pause.focus()
        await page.evaluate(() => window.scrollTo(0, 200))
        await expect(page.locator('#bell')).not.toBeInViewport()
        await expect(pause).toBeFocused()
        await pause.click()
        await pause.blur()
        await expect(page.locator('#inbox')).toBeHidden()
    })

    test('hides an opted-in popover after focus leaves a slotted control and its trigger is still clipped', async ({
        page,
    }) => {
        await page.evaluate(async () => {
            const { autoUpdateTopLayerPopover } = await import('/src/index.ts')
            const host = document.body.appendChild(document.createElement('div'))
            const root = host.attachShadow({ mode: 'open' })
            root.innerHTML = `
                <div id="clip" style="position: fixed; top: 300px; height: 80px; overflow: auto">
                    <button id="trigger">Trigger</button><div style="height: 500px"></div>
                </div>
                <div id="panel" popover="manual"><slot></slot><button id="next">Next</button></div>
            `
            host.innerHTML = '<button id="slotted">Notification</button>'
            const panel = root.getElementById('panel')!
            panel.showPopover()
            autoUpdateTopLayerPopover(root.getElementById('trigger'), panel, () => {}, {
                keepVisibleWhileFocused: true,
            })
        })

        const panel = page.locator('#panel')
        const trigger = page.locator('#trigger')
        const slotted = page.locator('#slotted')
        await slotted.focus()
        await page.locator('#clip').evaluate((el) => (el.scrollTop = 150))
        await expect(trigger).not.toBeInViewport()
        expect((await trigger.boundingBox())!.y).toBeGreaterThan(0)
        await expect(slotted).toBeFocused()
        await page.locator('#next').focus()
        await expect(panel).toBeVisible()

        await page.locator('#next').blur()
        await expect(panel).toBeHidden()
        await page.locator('#clip').evaluate((el) => (el.scrollTop = 0))
        await expect(panel).toBeVisible()
    })

    test('retains focus inside a closed-root popover across tab switches, including slotted controls', async ({
        baseURL,
    }) => {
        // The headless shell keeps every page focused, while full Chromium moves window focus to a new tab.
        const browser = await chromium.launch({ channel: 'chromium' })
        const context = await browser.newContext({ baseURL })
        const page = await context.newPage()

        try {
            await page.goto('/e2e/pages/position.html')
            // Playwright reports every page as focused unless focus emulation is off, which a navigation turns back on.
            await (await context.newCDPSession(page)).send('Emulation.setFocusEmulationEnabled', { enabled: false })
            const otherTab = await context.newPage()
            await page.bringToFront()
            const fixture = await page.evaluateHandle(async () => {
                const { autoUpdateTopLayerPopover } = await import('/src/index.ts')
                document.body.style.height = '3000px'
                const host = document.body.appendChild(document.createElement('div'))
                const root = host.attachShadow({ mode: 'closed' })
                root.innerHTML = `
                    <button id="trigger" style="position: absolute; top: 20px">Trigger</button>
                    <div id="panel" popover="manual"><button>Inside</button><slot></slot></div>
                `
                const slotted = host.appendChild(document.createElement('button'))
                slotted.textContent = 'Slotted'
                const panel = root.getElementById('panel')!
                const trigger = root.getElementById('trigger')!
                const inside = panel.querySelector('button')!
                panel.showPopover()
                window.scrollTo(0, 0)
                autoUpdateTopLayerPopover(trigger, panel, () => {}, { keepVisibleWhileFocused: true })
                return { panel, trigger, inside, slotted }
            })

            const visibility = () => fixture.evaluate(({ panel }) => getComputedStyle(panel).visibility)
            for (const name of ['inside', 'slotted'] as const) {
                const button = await fixture.evaluateHandle((elements, name) => elements[name], name)
                await button.focus()
                await page.evaluate(() => window.scrollTo(0, 400))
                expect(await fixture.evaluate(({ trigger }) => trigger.getBoundingClientRect().bottom)).toBeLessThan(0)

                await otherTab.bringToFront()
                await expect.poll(() => page.evaluate(() => document.hasFocus())).toBe(false)
                await page.evaluate(
                    () => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))),
                )
                expect(await visibility()).toBe('visible')

                await page.bringToFront()
                expect(await button.evaluate((el) => el.matches(':focus'))).toBe(true)
                await button.evaluate((el) => el.blur())
                await expect.poll(visibility).toBe('hidden')
                await page.evaluate(() => window.scrollTo(0, 0))
                await expect.poll(visibility).toBe('visible')
            }
        } finally {
            await browser.close()
        }
    })

    for (const anchorPositioning of [false, true]) {
        test(`keeps a top-layer popover inside the viewport when it repositions during a scale animation (anchorPositioning: ${anchorPositioning})`, async ({
            page,
        }) => {
            const result = await page.evaluate(async (anchorPositioning) => {
                const { positionTopLayerPopover, supportsTopLayerAnchorPositioning } = await import('/src/index.ts')

                if (anchorPositioning && !supportsTopLayerAnchorPositioning()) {
                    return null
                }

                const reference = document.createElement('button')
                const popover = document.createElement('div')
                // The popover overflows the viewport by 10px on either alignment, less than the
                // 5% scale shrinks it, so only its unscaled size shows that it must be clamped.
                const width = 1000
                const left = window.innerWidth - width + 10
                const options = { placement: 'bottom-start', offset: 4, viewportMargin: 8, anchorPositioning } as const

                reference.textContent = 'Trigger'
                reference.style.cssText = `position: fixed; left: ${left}px; top: 100px; width: 80px; height: 32px`
                popover.setAttribute('popover', 'manual')
                popover.style.cssText = `margin: 0; padding: 0; border: 0; width: ${width}px; height: 200px`
                document.body.append(reference, popover)
                popover.showPopover()

                // An opening animation, paused at its first frame, renders the popover at 95% of its size.
                const animation = popover.animate([{ transform: 'scale(0.95)' }, { transform: 'scale(1)' }], 200)
                animation.pause()
                positionTopLayerPopover(reference, popover, options)
                animation.finish()

                const rect = popover.getBoundingClientRect()
                popover.remove()
                reference.remove()

                return { left: rect.left, right: rect.right, width: rect.width, viewportWidth: window.innerWidth }
            }, anchorPositioning)

            test.skip(result === null, 'CSS Anchor Positioning is not available in this browser')

            expect(result!.width).toBe(1000)
            expect(result!.left).toBeGreaterThanOrEqual(8)
            expect(result!.right).toBeLessThanOrEqual(result!.viewportWidth - 8 + 0.5)
        })
    }

    for (const animationCase of ['corner scale', 'translation', 'individual transforms'] as const) {
        for (const anchorPositioning of [false, true]) {
            test(`keeps a popover inside the viewport after ${animationCase} (anchors=${anchorPositioning})`, async ({
                page,
            }) => {
                const result = await page.evaluate(
                    async ({ animationCase, anchorPositioning }) => {
                        const { positionTopLayerPopover, supportsTopLayerAnchorPositioning } =
                            await import('/src/index.ts')
                        if (anchorPositioning && !supportsTopLayerAnchorPositioning()) return null

                        const reference = document.createElement('button')
                        reference.style.cssText = `position:fixed;left:${window.innerWidth - 990}px;top:100px;width:80px;height:32px`
                        const popover = document.createElement('div')
                        popover.setAttribute('popover', 'manual')
                        popover.style.cssText = 'margin:0;padding:0;border:0;width:1000px;transform-origin:top left'
                        popover.innerHTML = '<div style="height:200px">Content</div>'
                        document.body.append(reference, popover)
                        popover.showPopover()

                        const keyframes =
                            animationCase === 'individual transforms'
                                ? [
                                      { translate: '-20px 0', scale: '0.95', rotate: '4deg' },
                                      { translate: 'none', scale: 'none', rotate: 'none' },
                                  ]
                                : [
                                      {
                                          transform:
                                              animationCase === 'corner scale' ? 'scale(0.95)' : 'translateX(-20px)',
                                      },
                                      { transform: 'none' },
                                  ]
                        const animation = popover.animate(keyframes, 200)
                        animation.pause()
                        animation.currentTime = 0
                        positionTopLayerPopover(reference, popover, {
                            placement: 'bottom-start',
                            flip: false,
                            anchorPositioning,
                        })
                        animation.finish()

                        const rect = popover.getBoundingClientRect()
                        popover.remove()
                        reference.remove()
                        return { left: rect.left, right: rect.right, viewportWidth: window.innerWidth }
                    },
                    { animationCase, anchorPositioning },
                )

                test.skip(result === null, 'CSS Anchor Positioning is not available in this browser')
                expect(result!.left).toBeGreaterThanOrEqual(8)
                expect(result!.right).toBeLessThanOrEqual(result!.viewportWidth - 8 + 0.5)
            })
        }
    }

    test('preserves centered CSS anchor alignment while ignoring an entrance transform', async ({ page }) => {
        const results = await page.evaluate(async () => {
            const { positionTopLayerPopover, supportsTopLayerAnchorPositioning } = await import('/src/index.ts')
            if (!supportsTopLayerAnchorPositioning()) return null

            const reference = document.createElement('button')
            reference.style.cssText = 'position:fixed;left:400px;top:300px;width:100px;height:40px'
            const popover = document.createElement('div')
            popover.setAttribute('popover', 'manual')
            popover.style.cssText = 'margin:0;padding:0;border:0;width:200px;transform-origin:bottom right'
            popover.innerHTML = '<div style="height:100px">Content</div>'
            document.body.append(reference, popover)
            popover.showPopover()

            const results = ['top', 'bottom', 'left', 'right'].map((placement) => {
                const animation = popover.animate(
                    [{ transform: 'translate(-20px, 10px) scale(0.95)' }, { transform: 'none' }],
                    200,
                )
                animation.pause()
                animation.currentTime = 0
                const result = positionTopLayerPopover(reference, popover, { placement, flip: false })
                animation.finish()
                const rect = popover.getBoundingClientRect()
                return {
                    placement,
                    result,
                    x: rect.left,
                    y: rect.top,
                    centerX: rect.left + rect.width / 2,
                    centerY: rect.top + rect.height / 2,
                    anchored: !!popover.style.positionAnchor,
                }
            })
            popover.remove()
            reference.remove()
            return results
        })

        test.skip(results === null, 'CSS Anchor Positioning is not available in this browser')
        for (const { placement, result, x, y, centerX, centerY, anchored } of results!) {
            expect(anchored).toBe(true)
            expect(result.x).toBeCloseTo(x, 0)
            expect(result.y).toBeCloseTo(y, 0)
            if (placement === 'top' || placement === 'bottom') expect(centerX).toBe(450)
            else expect(centerY).toBe(320)
        }
    })

    test('parks a CSS-anchored top-layer popover when the reference scrolls out of view', async ({ page }) => {
        const usesCssAnchorPositioning = await page.evaluate(() => (window as any).supportsTopLayerAnchorPositioning())

        test.skip(!usesCssAnchorPositioning, 'CSS Anchor Positioning is not available in this browser')

        await page.click('#start-top-layer-auto-btn')
        await page.waitForTimeout(100)
        const before = await page.locator('#top-layer-popover').evaluate((el) => {
            const popover = el as HTMLElement
            const reference = document.getElementById('reference-wide') as HTMLElement

            return {
                anchorName: reference.style.getPropertyValue('anchor-name'),
                positionAnchor: popover.style.getPropertyValue('position-anchor'),
                hasAnchorClass: Array.from(popover.classList).some((className) => className.startsWith('iui-anchor-')),
            }
        })
        const countAfterStart = Number(await page.locator('#top-layer-auto-update-count').textContent())

        const panel = page.locator('#top-layer-popover')
        await panel.evaluate((el) => (el.tabIndex = -1))
        await panel.focus()
        await expect(panel).toBeFocused()
        await page.evaluate(() => window.scrollBy(0, 700))
        await page.waitForTimeout(100)

        const refBox = await page.locator('#reference-wide').boundingBox()
        const parked = await page.locator('#top-layer-popover').evaluate((el) => {
            const popover = el as HTMLElement
            const reference = document.getElementById('reference-wide') as HTMLElement

            return {
                anchorName: reference.style.getPropertyValue('anchor-name'),
                positionAnchor: popover.style.getPropertyValue('position-anchor'),
                visibility: popover.style.visibility,
                hasAnchorClass: Array.from(popover.classList).some((className) => className.startsWith('iui-anchor-')),
            }
        })
        const countAfterPark = Number(await page.locator('#top-layer-auto-update-count').textContent())

        expect(refBox!.y + refBox!.height).toBeLessThan(0)
        expect(before.anchorName).toMatch(/^--iui-anchor-/)
        expect(before.positionAnchor).toBe(before.anchorName)
        expect(before.hasAnchorClass).toBe(true)
        expect(parked.anchorName).toBe(before.anchorName)
        expect(parked.positionAnchor).toBe(before.positionAnchor)
        expect(parked.visibility).toBe('hidden')
        expect(parked.hasAnchorClass).toBe(true)
        expect(countAfterPark).toBe(countAfterStart)

        await page.evaluate(() => window.scrollBy(0, -700))
        await page.waitForTimeout(100)

        const restored = await page.locator('#top-layer-popover').evaluate((el) => {
            const popover = el as HTMLElement
            const reference = document.getElementById('reference-wide') as HTMLElement

            return {
                anchorName: reference.style.getPropertyValue('anchor-name'),
                positionAnchor: popover.style.getPropertyValue('position-anchor'),
                visibility: popover.style.visibility,
                hasAnchorClass: Array.from(popover.classList).some((className) => className.startsWith('iui-anchor-')),
            }
        })
        const countAfterRestore = Number(await page.locator('#top-layer-auto-update-count').textContent())

        expect(restored.anchorName).toBe(before.anchorName)
        expect(restored.positionAnchor).toBe(before.positionAnchor)
        expect(restored.visibility).toBe('')
        expect(restored.hasAnchorClass).toBe(true)
        expect(countAfterRestore).toBeGreaterThanOrEqual(countAfterPark)
    })
})

test.describe('Safari top-layer popover positioning', () => {
    test.use({
        userAgent:
            'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Safari/605.1.15',
    })

    test('uses the manual top-layer fallback for Safari user agents', async ({ page }) => {
        await page.addInitScript(() => {
            const originalSupports = CSS.supports.bind(CSS)

            Object.defineProperty(CSS, 'supports', {
                configurable: true,
                value: (property: string, value?: string) => {
                    if (property === '-webkit-backdrop-filter' && value === 'none') {
                        return true
                    }

                    return value === undefined ? originalSupports(property) : originalSupports(property, value)
                },
            })
        })
        await page.reload()
        await page.setViewportSize({ width: 1024, height: 768 })
        await page.click('#pos-top-layer')

        const styles = await page.locator('#top-layer-popover').evaluate((el) => {
            const popover = el as HTMLElement
            const reference = document.getElementById('reference-wide') as HTMLElement

            return {
                anchorName: reference.style.getPropertyValue('anchor-name'),
                positionAnchor: popover.style.getPropertyValue('position-anchor'),
                top: popover.style.top,
                left: popover.style.left,
                width: popover.style.width,
                hasAnchorClass: Array.from(popover.classList).some((className) => className.startsWith('iui-anchor-')),
            }
        })

        expect(styles.anchorName).toBe('')
        expect(styles.positionAnchor).toBe('')
        expect(styles.top).toMatch(/px$/)
        expect(styles.left).toMatch(/px$/)
        expect(styles.width).toMatch(/px$/)
        expect(styles.hasAnchorClass).toBe(false)
    })
})

for (const path of ['computePosition', 'top layer with anchors', 'top layer without anchors'] as const) {
    test(`aligns start and end to the reference's writing direction (${path})`, async ({ page }) => {
        const results = await page.evaluate(async (path) => {
            const modulePath = '/src/index.ts'
            const { computePosition, positionTopLayerPopover } = await import(modulePath)
            const results: Record<string, string> = {}

            for (const [documentDir, referenceDir] of [
                ['ltr', 'ltr'],
                ['ltr', 'rtl'],
                ['rtl', 'rtl'],
                ['rtl', 'ltr'],
            ]) {
                for (const placement of ['bottom-start', 'bottom-end'] as const) {
                    document.documentElement.dir = documentDir
                    const wrapper = document.createElement('div')
                    const reference = document.createElement('button')
                    const floating = document.createElement('div')
                    wrapper.dir = referenceDir
                    reference.style.cssText = 'position:fixed;left:300px;top:100px;width:200px;height:30px'
                    floating.style.cssText = 'width:80px;height:40px;margin:0;padding:0;border:0'
                    wrapper.append(reference)
                    document.body.append(wrapper, floating)

                    if (path === 'computePosition') {
                        computePosition(reference, floating, { placement })
                    } else {
                        floating.setAttribute('popover', 'manual')
                        floating.showPopover()
                        positionTopLayerPopover(reference, floating, {
                            placement,
                            anchorPositioning: path === 'top layer with anchors',
                        })
                    }

                    const panel = floating.getBoundingClientRect()
                    const anchor = reference.getBoundingClientRect()
                    results[`${documentDir} ${referenceDir} ${placement}`] =
                        Math.abs(panel.left - anchor.left) < 1
                            ? 'left'
                            : Math.abs(panel.right - anchor.right) < 1
                              ? 'right'
                              : `${panel.left}`
                    wrapper.remove()
                    floating.remove()
                }
            }
            document.documentElement.dir = ''

            return results
        }, path)

        expect(results).toEqual({
            'ltr ltr bottom-start': 'left',
            'ltr ltr bottom-end': 'right',
            'ltr rtl bottom-start': 'right',
            'ltr rtl bottom-end': 'left',
            'rtl rtl bottom-start': 'right',
            'rtl rtl bottom-end': 'left',
            'rtl ltr bottom-start': 'left',
            'rtl ltr bottom-end': 'right',
        })
    })
}

test('switches between CSS anchors and numeric positioning without retaining old styles', async ({ page }) => {
    const result = await page.evaluate(async () => {
        const modulePath = '/src/index.ts'
        const { computePosition } = await import(modulePath)
        const reference = document.createElement('button')
        const floating = document.createElement('div')
        reference.style.cssText = 'position:fixed;left:400px;top:300px;width:100px;height:30px'
        floating.style.cssText = 'width:160px;height:40px;margin:0;padding:0;border:0'
        document.body.append(reference, floating)
        computePosition(reference, floating, { placement: 'top' })
        computePosition(reference, floating, { placement: 'top', anchorPositioning: false })
        const numeric = floating.getBoundingClientRect().toJSON()
        computePosition(reference, floating, { placement: 'top-start' })
        const anchored = floating.getBoundingClientRect().toJSON()
        reference.remove()
        floating.remove()
        return { numeric, anchored }
    })
    expect(result.numeric.x).toBeCloseTo(370, 0)
    expect(result.numeric.y).toBeCloseTo(260, 0)
    expect(result.anchored.x).toBeCloseTo(400, 0)
    expect(result.anchored.y).toBeCloseTo(260, 0)
})

for (const switchFromAnchors of [false, true]) {
    test(`measures auto-width content in fixed positioning (switch from anchors: ${switchFromAnchors})`, async ({
        page,
    }) => {
        const result = await page.evaluate(async (switchFromAnchors) => {
            const modulePath = '/src/index.ts'
            const { computePosition } = await import(modulePath)
            const reference = document.createElement('button')
            const floating = document.createElement('div')
            reference.style.cssText = 'position:fixed;left:400px;top:300px;width:100px;height:30px'
            floating.style.cssText = 'max-width:180px;margin:0;padding:8px;border:0;box-sizing:border-box'
            floating.textContent = 'Short tooltip'
            document.body.append(reference, floating)
            if (switchFromAnchors) {
                computePosition(reference, floating, { placement: 'top', flip: false })
            }
            computePosition(reference, floating, { placement: 'top', offset: 6, anchorPositioning: false })
            const rect = floating.getBoundingClientRect()
            const result = { center: rect.left + rect.width / 2, bottom: rect.bottom, width: rect.width }
            reference.remove()
            floating.remove()
            return result
        }, switchFromAnchors)
        expect(result.width).toBeLessThan(180)
        expect(result.center).toBeCloseTo(450, 0)
        expect(result.bottom).toBeCloseTo(294, 0)
    })
}

test('keeps numeric positioning stable while the floating element scales', async ({ page }) => {
    const positions = await page.evaluate(async () => {
        const modulePath = '/src/index.ts'
        const { computePosition } = await import(modulePath)
        const reference = document.createElement('button')
        const floating = document.createElement('div')
        reference.style.cssText = 'position:fixed;left:400px;top:300px;width:100px;height:30px'
        floating.style.cssText = 'width:164px;height:28px;margin:0;padding:0;border:0'
        document.body.append(reference, floating)
        const positions = [1, 0.95, 0.98, 1].map((scale) => {
            floating.style.transform = `scale(${scale})`
            computePosition(reference, floating, { placement: 'top', offset: 6, anchorPositioning: false })
            const rect = floating.getBoundingClientRect()
            return { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 }
        })
        reference.remove()
        floating.remove()
        return positions
    })
    for (const position of positions) {
        expect(position.x).toBeCloseTo(450, 1)
        expect(position.y).toBeCloseTo(280, 1)
    }
})

for (const change of ['scroll', 'content'] as const) {
    test(`updates the rendered side after a CSS anchor fallback caused by ${change}`, async ({ page }) => {
        const supported = await page.evaluate(() => (window as any).supportsTopLayerAnchorPositioning())
        test.skip(!supported, 'CSS Anchor Positioning is not available in this browser')
        const result = await page.evaluate(async (change) => {
            const { autoUpdateTopLayerPopover, positionTopLayerPopover } = await import('/src/index.ts')
            document.body.style.width = '2200px'
            const reference = document.createElement('button')
            reference.style.cssText = 'position: absolute; left: 1400px; top: 200px; width: 40px; height: 40px'
            const popover = document.createElement('div')
            popover.setAttribute('popover', 'manual')
            popover.style.cssText = 'width: 250px; height: 100px; padding: 0; border: 0'
            popover.textContent = 'Panel'
            document.body.append(reference, popover)
            window.scrollTo(600, 0)
            popover.showPopover()
            let calls = 0
            const update = () => {
                calls++
                positionTopLayerPopover(reference, popover, { placement: 'right-start' })
            }
            update()
            const cleanup = autoUpdateTopLayerPopover(reference, popover, update)
            for (let i = 0; i < 15; i++) await new Promise(requestAnimationFrame)
            const snapshot = () => {
                const referenceRect = reference.getBoundingClientRect()
                const popoverRect = popover.getBoundingClientRect()
                return {
                    side: popover.getAttribute('data-inertiaui-side'),
                    actual:
                        popoverRect.left + popoverRect.width / 2 < referenceRect.left + referenceRect.width / 2
                            ? 'left'
                            : 'right',
                    calls,
                }
            }
            const before = snapshot()
            if (change === 'scroll') {
                window.scrollTo(300, 0)
            } else {
                popover.style.width = '600px'
            }
            for (let i = 0; i < 15; i++) await new Promise(requestAnimationFrame)
            const after = snapshot()
            cleanup()
            return { before, after }
        }, change)
        expect(result.before.actual).toBe('right')
        expect(result.after.actual).toBe('left')
        expect(result.after.side).toBe(result.after.actual)
        expect(result.after.calls).toBe(result.before.calls)
    })
}

test('computePosition keeps floating elements clear of classic page scrollbars', async ({ page, playwright }) => {
    // Headless Chromium hides scrollbars by default, so launch one that renders them.
    const browser = await playwright.chromium.launch({ ignoreDefaultArgs: ['--hide-scrollbars'] })

    try {
        const scrollbarPage = await browser.newPage()
        await scrollbarPage.goto(page.url())
        // Explicit dimensions force classic scrollbars even when macOS uses overlay scrollbars.
        await scrollbarPage.addStyleTag({ content: '::-webkit-scrollbar { width: 15px; height: 15px; }' })
        const result = await scrollbarPage.evaluate(async () => {
            const modulePath = '/src/index.ts'
            const { computePosition } = await import(modulePath)
            const spacer = document.createElement('div')
            spacer.style.cssText = 'width:4000px;height:4000px'
            const reference = document.createElement('button')
            reference.style.cssText = 'position:fixed;right:0;bottom:0;width:40px;height:20px'
            const floating = document.createElement('div')
            floating.style.cssText = 'position:fixed;width:300px;height:100px'
            document.body.append(spacer, reference, floating)

            const place = (placement: string) => {
                computePosition(reference, floating, { placement, anchorPositioning: false })
                const { right, bottom } = floating.getBoundingClientRect()
                return { right, bottom }
            }

            return {
                scrollbars: [
                    window.innerWidth - document.documentElement.clientWidth,
                    window.innerHeight - document.documentElement.clientHeight,
                ],
                visible: [document.documentElement.clientWidth, document.documentElement.clientHeight],
                bottomStart: place('bottom-start'),
                leftStart: place('left-start'),
            }
        })

        expect(result.scrollbars[0]).toBeGreaterThan(0)
        expect(result.scrollbars[1]).toBeGreaterThan(0)
        expect(result.bottomStart.right).toBe(result.visible[0] - 4)
        expect(result.leftStart.bottom).toBe(result.visible[1] - 4)
    } finally {
        await browser.close()
    }
})

for (const position of ['positionTopLayerPopover', 'computePosition']) {
    for (const container of ['static', 'fixed', 'sticky', 'scrolling sticky']) {
        for (const slotted of [false, true]) {
            test(`${position} keeps a top-layer popover without CSS anchors on a ${container} reference while the page scrolls (slotted=${slotted})`, async ({
                page,
            }) => {
                const result = await page.evaluate(
                    async ({ position, container, slotted }) => {
                        const modulePath = '/src/index.ts'
                        const module = await import(modulePath)
                        const frame = () =>
                            new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)))
                        const wrapper = document.createElement('div')
                        let outer = wrapper
                        if (container === 'scrolling sticky') {
                            // Like a pinned table column: it sticks within a table that scrolls sideways, so it
                            // moves with the page.
                            wrapper.style.cssText = 'position:sticky;left:0;width:150px;height:30px'
                            outer = document.createElement('div')
                            outer.style.cssText = 'overflow-x:auto;margin:200px 0 0 100px;width:300px;height:30px'
                            outer.append(wrapper)
                        } else {
                            // Keep a static reference in view too, so computePosition doesn't clamp its popover.
                            wrapper.style.cssText = `position:${container};top:200px;left:100px;height:30px;margin-top:${container === 'static' ? 300 : 0}px`
                        }
                        const reference = document.createElement('button')
                        reference.style.cssText = 'width:150px;height:30px'
                        const spacer = document.createElement('div')
                        spacer.style.height = '3000px'
                        const floating = document.createElement('div')
                        floating.setAttribute('popover', 'manual')
                        floating.style.cssText = 'width:80px;height:40px;padding:0;border:0'
                        if (slotted) {
                            const host = document.createElement('div')
                            // Give a sticky wrapper room to stay stuck while the page scrolls.
                            host.style.height = '3000px'
                            host.attachShadow({ mode: 'open' }).append(outer)
                            wrapper.append(document.createElement('slot'))
                            host.append(reference)
                            document.body.append(host, spacer, floating)
                        } else {
                            wrapper.append(reference)
                            document.body.append(outer, spacer, floating)
                        }
                        floating.showPopover()
                        scrollTo(0, 100)
                        await frame()

                        module[position](reference, floating, {
                            placement: 'bottom-start',
                            offset: 4,
                            anchorPositioning: false,
                        })
                        const gap = () =>
                            floating.getBoundingClientRect().top - reference.getBoundingClientRect().bottom
                        const before = gap()

                        // No update runs after this scroll, so the popover must follow the reference by itself.
                        scrollTo(0, 250)
                        await frame()

                        return { before, after: gap(), position: floating.style.position }
                    },
                    { position, container, slotted },
                )

                expect(result.before).toBeCloseTo(4, 0)
                expect(result.after).toBeCloseTo(4, 0)
                expect(result.position).toBe(container === 'fixed' || container === 'sticky' ? 'fixed' : 'absolute')
            })
        }
    }
}
