import type { CleanupFunction } from '../dialog'
import { isRightToLeft } from '../rtl'
import {
    cleanupAnchorPositioning,
    detachAnchorPositioning,
    findAnchorClass,
    setupTopLayerAnchorPositioning,
    supportsAnchorFlip,
    supportsTopLayerAnchorPositioning,
    supportsTopLayerAnchorSizing,
} from './anchor'
import {
    clampTopLayerCoordinates,
    computePositionFromRect,
    getAvailableSpace,
    getViewportRect,
    referenceIntersectsViewport,
    resolveTopLayerPlacement,
    topLayerRectOverflowsViewport,
} from './geometry'
import { captureStyleProperty, removeStyleProperty, restoreStyleProperty, setStyleProperty } from './style'
import type {
    Placement,
    PositionResult,
    StoredParkedStyles,
    TopLayerElementResizeObserver,
    TopLayerPopoverAutoUpdateOptions,
    TopLayerPopoverPositionOptions,
} from './types'

const sideAttribute = 'data-inertiaui-side'

/**
 * Read the side of the reference the floating element renders on. CSS anchor positioning
 * may apply a position-try fallback, so the rendered side can differ from the resolved one.
 */
function getRenderedSide(referenceRect: DOMRect, floatingRect: DOMRect, side: string): string {
    if (side === 'left' || side === 'right') {
        return floatingRect.left + floatingRect.width / 2 < referenceRect.left + referenceRect.width / 2
            ? 'left'
            : 'right'
    }

    return floatingRect.top + floatingRect.height / 2 < referenceRect.top + referenceRect.height / 2 ? 'top' : 'bottom'
}

function setRenderedSide(floating: HTMLElement, side: string): void {
    // Repeated updates shouldn't produce mutation records when the side stays the same.
    if (floating.getAttribute(sideAttribute) !== side) {
        floating.setAttribute(sideAttribute, side)
    }
}

/**
 * Measure the top-layer element's layout box before entrance transforms.
 * Centered anchor placements use a translate for alignment, which must be preserved.
 */
function measureUntransformedRect(floating: HTMLElement, anchorPlacement?: Placement): DOMRect {
    const { transform, scale, translate, rotate } = getComputedStyle(floating)

    if ([transform, scale, translate, rotate].every((value) => !value || value === 'none')) {
        return floating.getBoundingClientRect()
    }

    const width = floating.offsetWidth
    const height = floating.offsetHeight
    let x = floating.offsetLeft
    let y = floating.offsetTop

    if (anchorPlacement === 'top' || anchorPlacement === 'bottom') {
        x -= width / 2
    } else if (anchorPlacement === 'left' || anchorPlacement === 'right') {
        y -= height / 2
    }

    return new DOMRect(x, y, width, height)
}

function measureFloatingSize(floating: HTMLElement): string {
    const { width, height } = floating.getBoundingClientRect()

    return `${width}x${height}/${floating.clientWidth}x${floating.clientHeight}`
}

function observeTopLayerElementResize(
    reference: HTMLElement,
    floating: HTMLElement,
    scheduleUpdate: () => void,
    updateNow: () => void,
    shouldObserveFloating: () => boolean,
): TopLayerElementResizeObserver {
    if (typeof ResizeObserver !== 'function') {
        return { cleanup: () => {}, syncFloatingObserver: () => {} }
    }

    let floatingObserved = false
    let floatingObserverDeferred = false
    let reobserveFrame: number | undefined

    // If update() changes the floating element's size constraints, observing it
    // continuously can produce ResizeObserver feedback loops, so stop observing it
    // until the next frame.
    const deferFloatingObserver = () => {
        if (floatingObserved) {
            resizeObserver.unobserve(floating)
            floatingObserved = false
            floatingObserverDeferred = true
        }

        if (reobserveFrame !== undefined) {
            cancelAnimationFrame(reobserveFrame)
        }

        reobserveFrame = requestAnimationFrame(() => {
            reobserveFrame = undefined
            floatingObserverDeferred = false
            syncFloatingObserver()
        })
    }

    const resizeObserver = new ResizeObserver((entries) => {
        const referenceResized = entries.some((entry) => entry.target === reference)
        const floatingResized = entries.some((entry) => entry.target === floating)

        if (floatingResized && !referenceResized && !shouldObserveFloating()) {
            syncFloatingObserver()

            return
        }

        if (floatingResized && !referenceResized) {
            // ResizeObserver runs before the browser paints, so repositioning here keeps
            // content that grows the floating element from covering its reference for a
            // frame, such as an error message in a popover above its trigger.
            const size = measureFloatingSize(floating)
            updateNow()

            if (measureFloatingSize(floating) !== size) {
                deferFloatingObserver()
            }

            return
        }

        scheduleUpdate()

        if (referenceResized) {
            deferFloatingObserver()
        }
    })

    const syncFloatingObserver = () => {
        if (floatingObserverDeferred) {
            return
        }

        if (shouldObserveFloating()) {
            if (!floatingObserved) {
                resizeObserver.observe(floating)
                floatingObserved = true
            }

            return
        }

        if (floatingObserved) {
            resizeObserver.unobserve(floating)
            floatingObserved = false
        }
    }

    resizeObserver.observe(reference)
    syncFloatingObserver()

    return {
        cleanup: () => {
            if (reobserveFrame !== undefined) {
                cancelAnimationFrame(reobserveFrame)
                reobserveFrame = undefined
            }

            resizeObserver.disconnect()
            floatingObserved = false
            floatingObserverDeferred = false
        },
        syncFloatingObserver,
    }
}

/**
 * Determine whether the reference moves with the document when the page scrolls, because
 * neither it nor an ancestor is fixed or sticks to the viewport.
 */
function scrollsWithDocument(reference: HTMLElement): boolean {
    const { body, documentElement } = reference.ownerDocument
    let sticky = false

    for (let element: Element | null = reference; element; ) {
        const { position, overflowX, overflowY } = getComputedStyle(element)

        if (position === 'fixed') {
            return false
        }

        // A sticky element sticks to its nearest scroll container. Inside one, such as a pinned
        // column of a table that scrolls sideways, it moves with that container as the page scrolls.
        // The overflow of the root and body applies to the viewport instead.
        if (
            sticky &&
            element !== body &&
            element !== documentElement &&
            ![overflowX, overflowY].every((overflow) => overflow === 'visible' || overflow === 'clip')
        ) {
            sticky = false
        }

        sticky ||= position === 'sticky'
        element = element.assignedSlot ?? element.parentElement ?? ((element.getRootNode() as ShadowRoot).host || null)
    }

    return !sticky
}

/**
 * Determine whether focus is inside the element, in its shadow trees or in content slotted into it.
 */
function holdsFocus(element: Element): boolean {
    // Each root remembers its active element. :focus-within stops matching while the window lacks focus,
    // and Chrome can leave it off a popover whose nested popover holds focus.
    const root = element.getRootNode() as Document | ShadowRoot
    if (element.contains(root.activeElement)) {
        return true
    }

    // Slotted controls belong to the assigning tree. Read the slot from inside the root,
    // since a control's assignedSlot is null when the shadow root is closed.
    return (
        root !== element.ownerDocument &&
        Array.from(element.querySelectorAll('slot')).some((slot) =>
            slot.assignedElements({ flatten: true }).some(holdsFocus),
        )
    )
}

/**
 * Choose how to position a popover without CSS anchors. Scripts move it after the page scrolls,
 * so a fixed popover trails a frame behind scrolling that runs off the main thread, as in Safari.
 * An absolute popover in the top layer is placed relative to the initial containing block, so it
 * scrolls with the document by itself. References that stay in place and panels outside the
 * native top layer keep fixed positioning.
 */
export function getManualPosition(reference: HTMLElement, floating: HTMLElement): 'absolute' | 'fixed' {
    if (typeof floating.showPopover !== 'function' || !floating.matches(':popover-open')) {
        return 'fixed'
    }

    return scrollsWithDocument(reference) ? 'absolute' : 'fixed'
}

// Placement each auto-updated popover settled on, so later updates keep a flipped side.
const autoUpdatedPopovers = new WeakSet<HTMLElement>()
const settledPlacements = new WeakMap<HTMLElement, Placement>()

export function positionTopLayerPopover(
    reference: HTMLElement,
    floating: HTMLElement,
    options: TopLayerPopoverPositionOptions = {},
): PositionResult {
    const {
        placement = 'bottom-start',
        offset = 4,
        flip = true,
        matchReferenceWidth = false,
        minWidth,
        viewportMargin = 8,
        anchorPositioning = true,
    } = options
    const viewport = getViewportRect()
    const maxWidth = Math.max(0, Math.floor(viewport.width - viewportMargin * 2))
    const anchored = anchorPositioning && supportsTopLayerAnchorPositioning() && (!flip || supportsAnchorFlip())
    let position = anchored ? 'fixed' : getManualPosition(reference, floating)

    setStyleProperty(floating.style, 'position', position)
    setStyleProperty(floating.style, 'box-sizing', 'border-box')
    setStyleProperty(floating.style, 'max-width', `${maxWidth}px`)

    // A larger min-width would override the max-width, so the viewport still limits it.
    if (minWidth !== undefined) {
        setStyleProperty(floating.style, 'min-width', `${Math.min(minWidth, maxWidth)}px`)
    }
    setStyleProperty(floating.style, 'overflow-x', 'auto')
    setStyleProperty(floating.style, 'overflow-y', 'auto')
    setStyleProperty(floating.style, 'overscroll-behavior', 'contain')

    const referenceRect = reference.getBoundingClientRect()
    const viewportHeight = Math.max(0, Math.floor(viewport.height - viewportMargin * 2))

    function resolvePlacement() {
        const measuredRect = measureUntransformedRect(floating)
        const naturalSize = {
            width: Math.max(measuredRect.width, floating.scrollWidth),
            height: Math.max(measuredRect.height, floating.scrollHeight),
        }

        const current = autoUpdatedPopovers.has(floating) ? settledPlacements.get(floating) : undefined
        const resolved = resolveTopLayerPlacement(
            placement,
            referenceRect,
            naturalSize,
            viewport,
            offset,
            viewportMargin,
            flip,
            current,
        )

        if (autoUpdatedPopovers.has(floating)) {
            settledPlacements.set(floating, resolved)
        }

        return resolved
    }

    if (anchored) {
        let resolvedPlacement = placement
        if (flip) {
            if (matchReferenceWidth) {
                setStyleProperty(floating.style, 'width', `${Math.min(referenceRect.width, maxWidth)}px`)
            }

            resolvedPlacement = resolvePlacement()
        }
        const [resolvedSide] = resolvedPlacement.split('-')
        const stretchToAvailableHeight =
            (resolvedSide === 'top' || resolvedSide === 'bottom') && supportsTopLayerAnchorSizing()

        if (stretchToAvailableHeight) {
            removeStyleProperty(floating.style, 'max-height')
        } else {
            const availableHeight =
                resolvedSide === 'top' || resolvedSide === 'bottom'
                    ? Math.min(
                          viewportHeight,
                          Math.max(
                              0,
                              Math.floor(
                                  getAvailableSpace(referenceRect, viewport, resolvedSide, offset, viewportMargin),
                              ),
                          ),
                      )
                    : viewportHeight

            setStyleProperty(floating.style, 'max-height', `${availableHeight}px`)
        }

        setupTopLayerAnchorPositioning(
            reference,
            floating,
            resolvedPlacement,
            offset,
            flip,
            matchReferenceWidth,
            maxWidth,
            viewportMargin,
            stretchToAvailableHeight,
        )

        const finalRect = measureUntransformedRect(floating, resolvedPlacement)

        if (!topLayerRectOverflowsViewport(finalRect, viewport)) {
            setRenderedSide(floating, getRenderedSide(referenceRect, finalRect, resolvedSide))

            return { x: finalRect.left, y: finalRect.top, placement: resolvedPlacement }
        }

        position = getManualPosition(reference, floating)
    }

    detachAnchorPositioning(reference, floating)
    setStyleProperty(floating.style, 'position', position)

    setStyleProperty(floating.style, 'inset', 'auto')
    setStyleProperty(floating.style, 'right', 'auto')
    setStyleProperty(floating.style, 'bottom', 'auto')
    setStyleProperty(floating.style, 'margin', '0')
    removeStyleProperty(floating.style, 'height')

    if (matchReferenceWidth) {
        setStyleProperty(floating.style, 'width', `${Math.min(referenceRect.width, maxWidth)}px`)
    }

    let resolvedPlacement = placement
    if (flip) {
        resolvedPlacement = resolvePlacement()
    }
    const [resolvedSide] = resolvedPlacement.split('-')
    const availableHeight = Math.min(
        viewportHeight,
        Math.max(0, Math.floor(getAvailableSpace(referenceRect, viewport, resolvedSide, offset, viewportMargin))),
    )

    if (resolvedSide === 'top' || resolvedSide === 'bottom') {
        setStyleProperty(floating.style, 'max-height', `${availableHeight}px`)
    } else {
        setStyleProperty(floating.style, 'max-height', `${viewportHeight}px`)
    }

    const floatingRect = measureUntransformedRect(floating)
    const coordinates = computePositionFromRect(
        referenceRect,
        floatingRect,
        resolvedPlacement,
        offset,
        isRightToLeft(reference),
    )
    const { x, y } = clampTopLayerCoordinates(
        coordinates.x,
        coordinates.y,
        floatingRect,
        resolvedPlacement,
        viewport,
        viewportMargin,
    )

    // The viewport coordinates become document coordinates for an absolute popover.
    const scrollX = position === 'absolute' ? window.scrollX : 0
    const scrollY = position === 'absolute' ? window.scrollY : 0

    setStyleProperty(floating.style, 'left', `${Math.round(x + scrollX)}px`)
    setStyleProperty(floating.style, 'top', `${Math.round(y + scrollY)}px`)
    setRenderedSide(floating, resolvedSide)

    return { x, y, placement: resolvedPlacement }
}

export function autoUpdateTopLayerPopover(
    reference: HTMLElement,
    floating: HTMLElement,
    update: () => void,
    { keepVisibleWhileFocused = false }: TopLayerPopoverAutoUpdateOptions = {},
): CleanupFunction {
    autoUpdatedPopovers.add(floating)
    const visualViewport = window.visualViewport
    const browserAnchorsPopover = () => supportsTopLayerAnchorPositioning() && findAnchorClass(floating) !== undefined
    let rafId: number | undefined
    let sideFrame: number | undefined
    let restoreMotionFrame: number | undefined
    let scrollListenersAttached = false
    let syncFloatingResizeObserver = () => {}
    // A reference inside the viewport may still be clipped by a scrolling ancestor.
    let referenceIntersecting = true
    let anchorParked = false
    let parkedStyles: StoredParkedStyles | undefined
    let restoreVisibilityAfterUpdate = false
    // Parking relies on the IntersectionObserver below to notice the reference
    // scrolling back into view. Without it, the only wake-up signal is the
    // scroll listener, which parking would otherwise detach, so keep those
    // listeners attached and let scheduleUpdate drive the restore instead.
    const hasReferenceVisibilityObserver = typeof IntersectionObserver === 'function'

    const updateRenderedSide = () => {
        const side = floating.getAttribute(sideAttribute)

        if (side && !anchorParked && browserAnchorsPopover()) {
            setRenderedSide(
                floating,
                getRenderedSide(reference.getBoundingClientRect(), floating.getBoundingClientRect(), side),
            )
        }
    }

    const scheduleSideUpdate = () => {
        if (sideFrame !== undefined) return

        sideFrame = requestAnimationFrame(() => {
            sideFrame = undefined
            updateRenderedSide()
        })
    }

    const runUpdate = () => {
        syncReferenceVisibility()

        if (!anchorParked) {
            update()
        }

        syncScrollListeners()
        syncFloatingResizeObserver()

        if (restoreVisibilityAfterUpdate && !anchorParked) {
            restoreParkedVisibility()
        }
    }

    const scheduleUpdate = () => {
        if (rafId !== undefined) {
            return
        }

        rafId = requestAnimationFrame(() => {
            rafId = undefined
            runUpdate()
        })
    }

    const updateNow = () => {
        // Native anchors already reposition on resize. Only their side metadata needs updating.
        if (browserAnchorsPopover()) {
            updateRenderedSide()

            return
        }

        if (rafId !== undefined) {
            cancelAnimationFrame(rafId)
            rafId = undefined
        }

        runUpdate()
    }

    const cancelMotionRestore = () => {
        if (restoreMotionFrame === undefined) {
            return
        }

        cancelAnimationFrame(restoreMotionFrame)
        restoreMotionFrame = undefined
    }

    const restoreParkedMotionStyles = () => {
        if (!parkedStyles) {
            floating.removeAttribute('data-inertiaui-top-layer-parked')

            return
        }

        restoreStyleProperty(floating.style, 'transition', parkedStyles.transition)
        restoreStyleProperty(floating.style, 'animation', parkedStyles.animation)
        floating.removeAttribute('data-inertiaui-top-layer-parked')
    }

    const scheduleMotionRestore = () => {
        cancelMotionRestore()

        restoreMotionFrame = requestAnimationFrame(() => {
            restoreMotionFrame = undefined
            restoreParkedMotionStyles()
            parkedStyles = undefined
        })
    }

    const handleScroll = () => {
        syncReferenceVisibility()

        if (anchorParked) {
            return
        }

        if (browserAnchorsPopover()) {
            scheduleSideUpdate()

            return
        }

        scheduleUpdate()
    }

    const addScrollListeners = () => {
        if (scrollListenersAttached) {
            return
        }

        scrollListenersAttached = true
        window.addEventListener('scroll', handleScroll, { passive: true, capture: true })
        visualViewport?.addEventListener('scroll', handleScroll, { passive: true })
    }

    const removeScrollListeners = () => {
        if (!scrollListenersAttached) {
            return
        }

        scrollListenersAttached = false
        window.removeEventListener('scroll', handleScroll, true)
        visualViewport?.removeEventListener('scroll', handleScroll)
    }

    const syncScrollListeners = () => {
        if (anchorParked && hasReferenceVisibilityObserver) {
            removeScrollListeners()

            return
        }

        addScrollListeners()
    }

    // Hide the popover while its reference is out of view. A top-layer popover
    // paints above every fixed element on the page, so one left tracking an
    // off-screen reference scrolls straight across sticky headers.
    const parkPopover = () => {
        if (anchorParked) {
            return
        }

        if (restoreVisibilityAfterUpdate) {
            restoreVisibilityAfterUpdate = false
        } else if (!parkedStyles) {
            parkedStyles = {
                visibility: captureStyleProperty(floating.style, 'visibility'),
                transition: captureStyleProperty(floating.style, 'transition'),
                animation: captureStyleProperty(floating.style, 'animation'),
            }
        }

        cancelMotionRestore()
        floating.setAttribute('data-inertiaui-top-layer-parked', '')
        floating.style.setProperty('transition', 'none', 'important')
        floating.style.setProperty('animation', 'none', 'important')
        floating.style.setProperty('visibility', 'hidden')

        anchorParked = true
        syncScrollListeners()
        syncFloatingResizeObserver()
    }

    const restoreParkedVisibility = () => {
        if (!parkedStyles) {
            restoreVisibilityAfterUpdate = false

            return
        }

        restoreStyleProperty(floating.style, 'visibility', parkedStyles.visibility)
        restoreVisibilityAfterUpdate = false
        scheduleMotionRestore()
    }

    const restoreParkedPopover = (schedule = true) => {
        if (!anchorParked) {
            return
        }

        anchorParked = false

        if (schedule) {
            restoreVisibilityAfterUpdate = true
            scheduleUpdate()

            return
        }

        restoreParkedVisibility()
    }

    const syncReferenceVisibility = () => {
        if (referenceIntersecting && referenceIntersectsViewport(reference)) {
            restoreParkedPopover()

            return
        }

        if (!keepVisibleWhileFocused || !holdsFocus(floating)) {
            parkPopover()
        }
    }

    let cleanupReferenceVisibilityObserver: CleanupFunction = () => {}

    if (typeof IntersectionObserver === 'function') {
        const intersectionObserver = new IntersectionObserver(([entry]) => {
            referenceIntersecting = Boolean(entry?.isIntersecting || (entry?.intersectionRatio ?? 0) > 0)
            syncReferenceVisibility()
        })

        intersectionObserver.observe(reference)
        cleanupReferenceVisibilityObserver = () => {
            intersectionObserver.disconnect()
        }
    }

    window.addEventListener('resize', scheduleUpdate)
    visualViewport?.addEventListener('resize', scheduleUpdate)
    if (keepVisibleWhileFocused) floating.addEventListener('focusout', scheduleUpdate)
    syncScrollListeners()
    syncReferenceVisibility()

    const elementResizeObserver = observeTopLayerElementResize(
        reference,
        floating,
        scheduleUpdate,
        updateNow,
        () => !anchorParked,
    )
    syncFloatingResizeObserver = elementResizeObserver.syncFloatingObserver

    let cleaned = false

    return () => {
        if (cleaned) {
            return
        }
        cleaned = true
        autoUpdatedPopovers.delete(floating)
        settledPlacements.delete(floating)

        if (rafId !== undefined) {
            cancelAnimationFrame(rafId)
            rafId = undefined
        }
        if (sideFrame !== undefined) {
            cancelAnimationFrame(sideFrame)
            sideFrame = undefined
        }
        cancelMotionRestore()

        window.removeEventListener('resize', scheduleUpdate)
        visualViewport?.removeEventListener('resize', scheduleUpdate)
        if (keepVisibleWhileFocused) floating.removeEventListener('focusout', scheduleUpdate)
        cleanupReferenceVisibilityObserver()
        elementResizeObserver.cleanup()
        removeScrollListeners()
        restoreParkedPopover(false)
        cancelMotionRestore()
        restoreParkedMotionStyles()
        parkedStyles = undefined

        const anchorClass = findAnchorClass(floating)
        if (anchorClass) {
            cleanupAnchorPositioning(reference, floating, anchorClass)
        }
    }
}
