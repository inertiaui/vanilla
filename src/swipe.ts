import type { CleanupFunction } from './dialog'
import type { PointerDragPoint } from './drag'

export type SwipeEdge = 'top' | 'right' | 'bottom' | 'left'

export interface SwipeDismissState {
    /** The element the press started on. */
    target: Element
    pointerId: number
    /** The edge the swipe moves toward. */
    edge: SwipeEdge
    /** Where the press started, in client coordinates. */
    origin: PointerDragPoint
    /** How far the pointer moved since the press. */
    delta: PointerDragPoint
    /** How far the pointer moved toward the edge, in pixels. Never below 0. */
    offset: number
    /** The size of the element toward the edge, in pixels, read when the swipe starts. */
    size: number
    /** How fast the pointer moved toward the edge just before the latest move, in pixels per millisecond. */
    velocity: number
}

export interface SwipeDismissOptions {
    /** The edges a press may swipe toward, read when it starts. Return null or an empty list to ignore the press. */
    edges: readonly SwipeEdge[] | ((event: PointerEvent) => readonly SwipeEdge[] | null)
    /** The pointer types that swipe. Defaults to all of them. */
    pointerTypes?: readonly string[]
    /** A selector for more elements a press never starts a swipe on, besides form fields, media, sliders, and draggable elements. */
    ignore?: string
    /** The size of the element toward the edge. Defaults to the element's own width or height. */
    size?: (edge: SwipeEdge) => number
    /** The share of its size a swipe moves toward the edge before letting go dismisses. Defaults to 0.3. */
    threshold?: number
    /** How fast a flick toward the edge dismisses from any distance, in pixels per millisecond. Defaults to 0.5. */
    velocity?: number
    /** Called when a press turns into a swipe. Return false to leave it alone. */
    onStart?: (state: SwipeDismissState) => boolean | void
    onMove?: (state: SwipeDismissState) => void
    /** Called once when the swipe ends. `dismiss` is true when the release went past the threshold or flicked toward the edge. */
    onEnd?: (state: SwipeDismissState, dismiss: boolean) => void
}

export interface SwipeDismissController {
    readonly swiping: boolean
    /** End the active swipe without dismissing. */
    cancel: () => void
    /** Cancel the active swipe and stop listening for presses. */
    cleanup: CleanupFunction
}

/**
 * How far a press moves, in pixels, before it counts as a swipe or a scroll. A touchmove the browser may still
 * cancel decides sooner, before it scrolls.
 */
const SLOP = 8

/**
 * How far back the speed of the pointer is measured, in milliseconds.
 */
const SPEED_WINDOW = 100

/**
 * Controls that take a drag of their own.
 */
const IGNORED = 'input, textarea, select, video, audio, [role="slider"], [draggable="true"]'

// Nested controllers decide from the inside out: pointerdown registers their move listeners in bubbling order.
const claimedPresses = new WeakSet<PointerEvent>()

interface Press {
    path: Element[]
    down: PointerEvent
    edges: readonly SwipeEdge[]
    origin: PointerDragPoint
    /** The swipe, once the press turned into one. */
    state: SwipeDismissState | null
    samples: Array<{ time: number; offset: number }>
}

/**
 * Let the user swipe an element toward one of its edges to dismiss it. A press turns into a swipe once it moves
 * toward an edge, unless it moves across more than along it, or the content under it can still scroll that way.
 * From then on, the swipe cancels the touch moves, so the browser doesn't scroll. Letting go past a share of the
 * element's size, or with a flick, ends the swipe with `dismiss` set.
 */
export function createSwipeDismiss(element: HTMLElement, options: SwipeDismissOptions): SwipeDismissController {
    const document = element.ownerDocument
    const ignored = options.ignore ? `${IGNORED}, ${options.ignore}` : IGNORED
    let press: Press | null = null
    let cleaned = false

    function start(event: PointerEvent): void {
        const pointerType = !options.pointerTypes || options.pointerTypes.includes(event.pointerType)

        if (press || !pointerType || event.button !== 0 || !event.isPrimary || event.defaultPrevented) {
            return
        }

        const targets = event.composedPath()
        const path = targets
            .slice(0, targets.indexOf(element) + 1)
            .filter((node): node is Element => node instanceof Element)
        if (
            !path.length ||
            path.some((node) => node.matches(ignored)) ||
            (path[0] as HTMLElement).isContentEditable ||
            hasSelection()
        ) {
            return
        }

        const edges = typeof options.edges === 'function' ? options.edges(event) : options.edges

        if (cleaned || !edges?.length) {
            return
        }

        press = {
            path,
            down: event,
            edges,
            origin: { x: event.clientX, y: event.clientY },
            state: null,
            samples: [{ time: event.timeStamp, offset: 0 }],
        }
        document.addEventListener('pointerdown', otherPointer, true)
        document.addEventListener('pointermove', move, true)
        document.addEventListener('pointerup', release, true)
        document.addEventListener('pointercancel', release, true)
    }

    function otherPointer(event: PointerEvent): void {
        if (press && event.pointerId !== press.down.pointerId && event.pointerType === 'touch') {
            cancel()
        }
    }

    /**
     * Tell a swipe from a scroll, a tap, or a move toward another edge once the pointer moved far enough, or at the
     * first touch move, which is the last chance to keep the browser from scrolling.
     */
    function decide(current: Press, event: PointerEvent | Touch, early: boolean): void {
        if (claimedPresses.has(current.down)) {
            stop()

            return
        }

        const x = event.clientX - current.origin.x
        const y = event.clientY - current.origin.y
        const edge = current.edges.reduce((best, next) => (toward(next, x, y) > toward(best, x, y) ? next : best))
        const along = toward(edge, x, y)
        const across = Math.abs(edge === 'left' || edge === 'right' ? y : x)

        if ((!early && Math.hypot(along, across) < SLOP) || (along === 0 && across === 0)) {
            return
        }

        if (along <= 0 || across > along || current.path.some((node) => scrollsToward(node, edge)) || hasSelection()) {
            stop()

            return
        }

        const state: SwipeDismissState = {
            target: current.path[0],
            pointerId: current.down.pointerId,
            edge,
            origin: current.origin,
            delta: { x, y },
            offset: along,
            size:
                options.size?.(edge) ??
                (edge === 'left' || edge === 'right' ? element.offsetWidth : element.offsetHeight),
            velocity: 0,
        }

        if (options.onStart?.(state) === false || press !== current) {
            stop()

            return
        }

        claimedPresses.add(current.down)
        current.state = state
        suppressSwipeClick(document, current.down.pointerId)

        // Capture only after a swipe starts, so taps and native scrolling keep their original target.
        try {
            state.target.setPointerCapture(current.down.pointerId)
        } catch {
            // Synthetic events have no active pointer to capture.
        }
        document.addEventListener('lostpointercapture', lostCapture, true)
    }

    function lostCapture(event: PointerEvent): void {
        if (press?.down.pointerId === event.pointerId && !press.state?.target.hasPointerCapture?.(event.pointerId)) {
            cancel()
        }
    }

    function move(event: PointerEvent): void {
        if (!press || event.pointerId !== press.down.pointerId) {
            return
        }

        if (!press.state) {
            decide(press, event, false)
        }

        if (press?.state) {
            follow(press, event)
        }
    }

    function follow(current: Press, event: PointerEvent): void {
        const delta = { x: event.clientX - current.origin.x, y: event.clientY - current.origin.y }
        const offset = Math.max(0, toward(current.state!.edge, delta.x, delta.y))

        current.samples = [
            ...current.samples.filter((sample) => event.timeStamp - sample.time <= SPEED_WINDOW),
            { time: event.timeStamp, offset },
        ]
        current.state = { ...current.state!, delta, offset, velocity: speed(current.samples, event.timeStamp) }
        options.onMove?.(current.state)
    }

    function onTouchMove(event: TouchEvent): void {
        if (!press) {
            return
        }

        if (event.touches.length > 1) {
            cancel()

            return
        }

        if (!press.state && event.touches.length === 1) {
            decide(press, event.touches[0], true)
        }

        if (press?.state && event.cancelable) {
            event.preventDefault()
        }
    }

    function release(event: PointerEvent): void {
        if (!press || event.pointerId !== press.down.pointerId) {
            return
        }

        const ended = press
        const letGo = event.type === 'pointerup'

        // A release away from the last move moves the swipe there first
        if (
            ended.state &&
            letGo &&
            (event.clientX !== ended.origin.x + ended.state.delta.x ||
                event.clientY !== ended.origin.y + ended.state.delta.y)
        ) {
            follow(ended, event)

            if (press !== ended) {
                // Cancelled or cleaned up during that move, which already ended the swipe
                return
            }
        }

        stop()

        if (!ended.state) {
            return
        }

        const state = { ...ended.state, velocity: speed(ended.samples, event.timeStamp) }
        const threshold = options.threshold ?? 0.3
        const fling = options.velocity ?? 0.5

        options.onEnd?.(
            state,
            letGo && (state.velocity >= fling || (state.velocity > -fling && state.offset >= threshold * state.size)),
        )
    }

    function stop(): void {
        const target = press?.state?.target
        document.removeEventListener('lostpointercapture', lostCapture, true)
        if (press && target?.hasPointerCapture?.(press.down.pointerId)) {
            target.releasePointerCapture(press.down.pointerId)
        }

        press = null
        document.removeEventListener('pointerdown', otherPointer, true)
        document.removeEventListener('pointermove', move, true)
        document.removeEventListener('pointerup', release, true)
        document.removeEventListener('pointercancel', release, true)
    }

    function cancel(): void {
        const ended = press

        stop()

        if (ended?.state) {
            options.onEnd?.(ended.state, false)
        }
    }

    /**
     * Whether text in the element is selected, which a drag would rather extend.
     */
    function hasSelection(): boolean {
        const selection = document.getSelection()

        return Boolean(
            selection && !selection.isCollapsed && selection.anchorNode && element.contains(selection.anchorNode),
        )
    }

    element.addEventListener('pointerdown', start)
    element.addEventListener('touchmove', onTouchMove, { passive: false })

    return {
        get swiping() {
            return press?.state != null
        },
        cancel,
        cleanup() {
            cleaned = true
            element.removeEventListener('pointerdown', start)
            element.removeEventListener('touchmove', onTouchMove)
            cancel()
        },
    }
}

// A recognized swipe isn't a click, even if the consumer cancels it or unmounts in onEnd.
function suppressSwipeClick(document: Document, pointerId: number): void {
    function clear() {
        document.removeEventListener('click', suppress, true)
        document.removeEventListener('pointerdown', clear, true)
    }

    function suppress(event: MouseEvent) {
        if (event.detail === 0 || ('pointerId' in event && event.pointerId !== pointerId)) {
            return
        }

        event.preventDefault()
        event.stopImmediatePropagation()
        clear()
    }

    document.addEventListener('click', suppress, true)
    document.addEventListener('pointerdown', clear, true)
}

/**
 * How far a move goes toward the edge, in pixels.
 */
function toward(edge: SwipeEdge, x: number, y: number): number {
    return { left: -x, right: x, top: -y, bottom: y }[edge]
}

/**
 * How fast the samples moved toward the edge, unless the pointer rested since the last one.
 */
function speed(samples: Array<{ time: number; offset: number }>, now: number): number {
    const last = samples[samples.length - 1]

    if (now - last.time > SPEED_WINDOW) {
        return 0
    }

    // Only the final run in one direction counts. Earlier outward motion must not mask a flick back.
    let first = last
    for (let i = samples.length - 2; i >= 0; i--) {
        const previous = samples[i]
        if (last.offset > first.offset && previous.offset > first.offset) break
        if (last.offset < first.offset && previous.offset < first.offset) break
        first = previous
    }

    return last.time > first.time ? (last.offset - first.offset) / (last.time - first.time) : 0
}

/**
 * Whether the element scrolls when the pointer moves toward the edge, which scrolls its content toward the
 * opposite side, in either writing direction.
 */
function scrollsToward(element: Element, edge: SwipeEdge): boolean {
    const style = getComputedStyle(element)
    const scrollable = (overflow: string) => overflow === 'auto' || overflow === 'scroll' || overflow === 'overlay'

    if (edge === 'top' || edge === 'bottom') {
        const max = element.scrollHeight - element.clientHeight

        return (
            max > 0 &&
            scrollable(style.overflowY) &&
            (edge === 'bottom' ? element.scrollTop > 0 : element.scrollTop < max - 1)
        )
    }

    const max = element.scrollWidth - element.clientWidth
    // Scrolled from the right edge, scrollLeft runs from 0 down to -max
    const [min, end] = style.direction === 'rtl' ? [-max, 0] : [0, max]

    return (
        max > 0 &&
        scrollable(style.overflowX) &&
        (edge === 'right' ? element.scrollLeft > min + 1 : element.scrollLeft < end - 1)
    )
}
