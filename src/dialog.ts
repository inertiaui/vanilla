import { captureStyleProperty, restoreStyleProperty } from './position/style'

const FOCUSABLE_SELECTORS = [
    'a[href]',
    'button:not([disabled])',
    'textarea:not([disabled])',
    'input:not([disabled])',
    'select:not([disabled])',
    '[tabindex]:not([tabindex="-1"])',
]
    .map((selector) => `${selector}:not([aria-hidden="true"]):not(input[type="hidden"])`)
    .join(', ')

let scrollLockCount = 0
let releaseScrollLock: CleanupFunction

const SCROLL_LOCK_GAP = '--iui-scroll-lock-gap'

export type CleanupFunction = () => void

export interface ScrollLockOptions {
    /** Let fixed backdrops cover the scrollbar instead of reserving its gutter. */
    fullWidthBackdrop?: boolean
}

function applyScrollLock(fullWidthBackdrop: boolean): CleanupFunction {
    const html = document.documentElement
    const body = document.body
    const restores: CleanupFunction[] = []

    function set(
        element: HTMLElement,
        property: string,
        value: string,
        priority = element.style.getPropertyPriority(property),
    ) {
        const { style } = element
        const original = captureStyleProperty(style, property)
        style.setProperty(property, value, priority)
        const applied = style.getPropertyValue(property)
        restores.push(() => {
            if (style.getPropertyValue(property) === applied && style.getPropertyPriority(property) === priority) {
                restoreStyleProperty(style, property, original)
            }
        })
    }

    if (fullWidthBackdrop) {
        const style = getComputedStyle(html)
        const viewport = html.clientWidth
        const width = style.width
        const paddingLeft = style.paddingLeft
        const paddingRight = style.paddingRight
        const left = html.getBoundingClientRect().left
        set(body, 'overflow', 'hidden')

        const gap = html.clientWidth - viewport
        if (gap > 0 && !style.scrollbarGutter?.includes('stable')) {
            // Percentage padding also resolves against the wider viewport.
            if (style.paddingLeft !== paddingLeft) set(html, 'padding-left', paddingLeft, 'important')
            if (style.paddingRight !== paddingRight) set(html, 'padding-right', paddingRight, 'important')
            if (style.width !== width) set(html, 'width', width, 'important')

            // A centered root can move without changing width.
            const shift = html.getBoundingClientRect().left - left
            if (shift !== 0) {
                const rtl = style.direction === 'rtl'
                const margin = rtl ? 'margin-right' : 'margin-left'
                const offset = parseFloat(style.getPropertyValue(margin)) + (rtl ? shift : -shift)
                set(html, margin, `${offset}px`, 'important')
            }
            set(html, SCROLL_LOCK_GAP, `${gap}px`)
        }
    } else {
        if (typeof CSS !== 'undefined' && CSS.supports?.('scrollbar-gutter: stable')) {
            set(html, 'scrollbar-gutter', 'stable')
        } else {
            const gap = window.innerWidth - html.clientWidth
            if (gap > 0) set(body, 'padding-right', `${gap}px`)
        }
        set(body, 'overflow', 'hidden')
    }

    return () => restores.forEach((restore) => restore())
}

export function lockScroll({ fullWidthBackdrop = false }: ScrollLockOptions = {}): CleanupFunction {
    if (scrollLockCount === 0) {
        let restore = applyScrollLock(fullWidthBackdrop)
        releaseScrollLock = restore
        if (fullWidthBackdrop) {
            const resize = () => {
                restore()
                restore = applyScrollLock(true)
            }
            window.addEventListener('resize', resize)
            releaseScrollLock = () => {
                window.removeEventListener('resize', resize)
                restore()
            }
        }
    }

    scrollLockCount++
    let unlocked = false
    return function unlock() {
        if (unlocked) return
        unlocked = true
        if (--scrollLockCount === 0) releaseScrollLock()
    }
}

function getLastFocusableElement(container: HTMLElement): HTMLElement | null {
    let element: Element | null = container.lastElementChild
    let descend = true

    // Most dialogs end with a control. Search backwards in document order without
    // collecting every control, but bound JS traversal for long decorative tails.
    // Query the live DOM on every event so inserted/disabled controls are respected.
    for (let remaining = 32; element && remaining > 0; remaining--) {
        if (descend && element.lastElementChild) {
            element = element.lastElementChild
            continue
        }
        if (element.matches(FOCUSABLE_SELECTORS)) {
            return element as HTMLElement
        }
        if (element.previousElementSibling) {
            element = element.previousElementSibling
            descend = true
        } else {
            element = element.parentElement
            if (element === container) return null
            descend = false
        }
    }

    if (!element) return null
    const elements = container.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTORS)
    return elements[elements.length - 1] ?? null
}

export interface FocusTrapOptions {
    initialFocus?: boolean
    initialFocusElement?: HTMLElement | null
    preferAutofocus?: boolean
    returnFocus?: boolean
}

interface FocusTrapEntry {
    container: HTMLElement
}

const focusTrapStack: FocusTrapEntry[] = []

// Tracks the most recent pointerdown target so the focus trap can distinguish
// "focus escaped the container" (recapture) from "user clicked a non-focusable
// area inside the container" (leave focus alone — recapturing would scroll the
// container back to the top).
let lastPointerDownTarget: EventTarget | null = null

function trackPointerDown(event: PointerEvent): void {
    lastPointerDownTarget = event.target
    // Clear after the current task. The synchronous focusout dispatched as the
    // default action of this pointerdown still observes the target (captured
    // into a closure before any later turn of the event loop), but unrelated
    // focusouts in later tasks see a cleared value and recapture correctly.
    setTimeout(() => {
        if (lastPointerDownTarget === event.target) {
            lastPointerDownTarget = null
        }
    }, 0)
}

function handleTrapKeyDown(event: KeyboardEvent) {
    if (event.key !== 'Tab' || focusTrapStack.length === 0) {
        return
    }

    const { container } = focusTrapStack[focusTrapStack.length - 1]
    const activeElement = document.activeElement
    const outside = !container.contains(activeElement)

    if (!event.shiftKey && outside) {
        const firstElement = container.querySelector<HTMLElement>(FOCUSABLE_SELECTORS)
        if (firstElement) {
            event.preventDefault()
            firstElement.focus()
        }
        return
    }

    if (event.shiftKey && !outside && activeElement !== container.querySelector(FOCUSABLE_SELECTORS)) {
        return
    }

    const lastElement = getLastFocusableElement(container)
    if (!lastElement) return
    if (event.shiftKey) {
        event.preventDefault()
        lastElement.focus()
    } else if (activeElement === lastElement) {
        event.preventDefault()
        container.querySelector<HTMLElement>(FOCUSABLE_SELECTORS)?.focus()
    }
}

function handleTrapFocusIn(event: FocusEvent) {
    if (focusTrapStack.length === 0) {
        return
    }

    const { container } = focusTrapStack[focusTrapStack.length - 1]
    if (!container.contains(event.target as Node)) {
        container.querySelector<HTMLElement>(FOCUSABLE_SELECTORS)?.focus({ preventScroll: true })
    }
}

export function focusInitialElement(
    container: HTMLElement,
    preferAutofocus = false,
    preferred?: HTMLElement | null,
): void {
    if (preferred && container.contains(preferred)) {
        preferred.focus()
        return
    }

    if (!preferAutofocus) {
        container.querySelector<HTMLElement>(FOCUSABLE_SELECTORS)?.focus()
        return
    }

    const active = container.ownerDocument.activeElement
    if (active !== container && container.contains(active)) {
        return
    }

    // A matching control may be hidden or inert. Try the next one if focus didn't move.
    for (const selector of [`[autofocus]:is(${FOCUSABLE_SELECTORS})`, FOCUSABLE_SELECTORS]) {
        for (const element of Array.from(container.querySelectorAll<HTMLElement>(selector))) {
            element.focus()
            if (container.ownerDocument.activeElement === element) return
        }
    }
}

export function createFocusTrap(container: HTMLElement, options: FocusTrapOptions = {}): CleanupFunction {
    const { initialFocus = true, initialFocusElement, preferAutofocus, returnFocus = true } = options
    const previouslyFocused = document.activeElement as HTMLElement | null

    const entry: FocusTrapEntry = { container }

    if (focusTrapStack.length === 0) {
        document.addEventListener('keydown', handleTrapKeyDown)
        document.addEventListener('focusin', handleTrapFocusIn)
        document.addEventListener('pointerdown', trackPointerDown, true)
    }

    focusTrapStack.push(entry)

    // Handle focus escaping the trap entirely (e.g. Tab at boundary in some browsers)
    function handleFocusOut(event: FocusEvent) {
        if (event.relatedTarget !== null) {
            return
        }

        const pointerTarget = lastPointerDownTarget

        // Focus went to void — recapture it
        queueMicrotask(() => {
            // Cleanup or a newly opened trap may have transferred focus ownership
            // since the blur event. Do not let stale recovery steal focus back.
            if (cleaned || focusTrapStack[focusTrapStack.length - 1] !== entry) {
                return
            }

            if (container.contains(container.ownerDocument.activeElement)) {
                return
            }

            // User clicked a non-focusable area inside the container (e.g. a label,
            // padding, or plain text). Leave focus where the browser put it instead
            // of recapturing — recapturing focuses the first focusable element,
            // which scrolls the container back to the top of a long modal.
            if (pointerTarget instanceof Node && container.contains(pointerTarget)) {
                return
            }

            container.querySelector<HTMLElement>(FOCUSABLE_SELECTORS)?.focus({ preventScroll: true })
        })
    }

    container.addEventListener('focusout', handleFocusOut)

    let rafId: number | undefined
    if (initialFocus) {
        rafId = requestAnimationFrame(() => {
            rafId = undefined
            if (focusTrapStack[focusTrapStack.length - 1] !== entry) {
                return
            }
            focusInitialElement(container, preferAutofocus, initialFocusElement)
        })
    }

    let cleaned = false
    return function cleanup() {
        if (cleaned) {
            return
        }
        cleaned = true

        if (rafId !== undefined) {
            cancelAnimationFrame(rafId)
        }

        container.removeEventListener('focusout', handleFocusOut)

        if (focusTrapStack[focusTrapStack.length - 1] === entry) {
            focusTrapStack.pop()
        } else {
            const index = focusTrapStack.indexOf(entry)
            if (index >= 0) {
                focusTrapStack.splice(index, 1)
            }
        }

        if (focusTrapStack.length === 0) {
            document.removeEventListener('keydown', handleTrapKeyDown)
            document.removeEventListener('focusin', handleTrapFocusIn)
            document.removeEventListener('pointerdown', trackPointerDown, true)
            lastPointerDownTarget = null
        }

        if (
            returnFocus &&
            previouslyFocused &&
            typeof previouslyFocused.focus === 'function' &&
            previouslyFocused.isConnected
        ) {
            previouslyFocused.focus()
        }
    }
}

export interface EscapeKeyOptions {
    preventDefault?: boolean
    stopPropagation?: boolean
}

export function onEscapeKey(callback: (event: KeyboardEvent) => void, options: EscapeKeyOptions = {}): CleanupFunction {
    const { preventDefault = false, stopPropagation = false } = options
    let abortController: AbortController | null = null
    let listening = false

    function handler(event: KeyboardEvent) {
        if (event.key === 'Escape') {
            if (preventDefault) {
                event.preventDefault()
            }
            if (stopPropagation) {
                event.stopPropagation()
            }
            callback(event)
        }
    }

    if (typeof AbortController !== 'undefined') {
        try {
            abortController = new AbortController()
            document.addEventListener('keydown', handler, { signal: abortController.signal })
            listening = true
        } catch {
            abortController = null
        }
    }

    if (!listening) {
        document.addEventListener('keydown', handler)
        listening = true
    }

    return function cleanup() {
        if (abortController) {
            abortController.abort()
        } else {
            document.removeEventListener('keydown', handler)
        }
    }
}

interface AriaHiddenState {
    originalValue: string | null
    count: number
}

interface InertState {
    originalInert: boolean
    count: number
}

const ariaHiddenStates = new WeakMap<Element, AriaHiddenState>()
const inertStates = new WeakMap<HTMLElement, InertState>()

type NativeInertElement = HTMLElement & { inert: boolean }

function supportsNativeInert(element: HTMLElement): boolean {
    return 'inert' in element
}

export function markAriaHidden(elementOrSelector: Element | string): CleanupFunction {
    const element =
        typeof elementOrSelector === 'string' ? document.querySelector(elementOrSelector) : elementOrSelector

    if (!element) {
        return function noop() {}
    }

    const existing = ariaHiddenStates.get(element)

    if (existing) {
        existing.count++
    } else {
        const originalValue = element.getAttribute('aria-hidden')
        ariaHiddenStates.set(element, { originalValue, count: 1 })
        element.setAttribute('aria-hidden', 'true')
    }

    let cleaned = false
    return function cleanup() {
        if (cleaned) {
            return
        }
        cleaned = true
        unmarkAriaHidden(element)
    }
}

function unmarkAriaHidden(element: Element): void {
    const item = ariaHiddenStates.get(element)

    if (!item) {
        return
    }

    item.count--

    if (item.count <= 0) {
        const { originalValue } = item

        if (originalValue === null) {
            element.removeAttribute('aria-hidden')
        } else {
            element.setAttribute('aria-hidden', originalValue)
        }
        ariaHiddenStates.delete(element)
    }
}

export function markInert(elementOrSelector: HTMLElement | string): CleanupFunction {
    const element =
        typeof elementOrSelector === 'string'
            ? document.querySelector<HTMLElement>(elementOrSelector)
            : elementOrSelector

    if (!element) {
        return function noop() {}
    }

    if (!supportsNativeInert(element)) {
        return markAriaHidden(element)
    }

    const existing = inertStates.get(element)

    if (existing) {
        existing.count++
    } else {
        const originalInert = (element as NativeInertElement).inert

        inertStates.set(element, { originalInert, count: 1 })
        ;(element as NativeInertElement).inert = true
    }

    let cleaned = false
    return function cleanup() {
        if (cleaned) {
            return
        }
        cleaned = true
        unmarkInert(element)
    }
}

function unmarkInert(element: HTMLElement): void {
    const item = inertStates.get(element)

    if (!item) {
        return
    }

    item.count--

    if (item.count <= 0) {
        ;(element as NativeInertElement).inert = item.originalInert
        inertStates.delete(element)
    }
}
