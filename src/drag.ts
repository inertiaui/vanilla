import type { CleanupFunction } from './dialog'
import { isRightToLeft } from './rtl'

export interface PointerDragPoint {
    x: number
    y: number
}

export interface PointerDragState {
    /** The element that holds the pointer capture during the drag. */
    handle: HTMLElement
    pointerId: number
    /** Where the press started, in client coordinates. */
    origin: PointerDragPoint
    /** The latest pointer position, in client coordinates. */
    position: PointerDragPoint
    /** How far the pointer moved since the press. */
    delta: PointerDragPoint
    /** Whether the handle is written right to left, read when the press starts. */
    rtl: boolean
    /** The pointer event that produced this state. */
    event: PointerEvent
}

export interface PointerDragOptions {
    /** Resolve the element a press drags, or return null to ignore the press. Defaults to the element itself. */
    handle?: (event: PointerEvent) => HTMLElement | null
    /** Listen for presses in the capture phase, before handlers inside the element see them. */
    capture?: boolean
    /** Called when a press starts a drag. Return false to ignore the press. */
    onStart?: (state: PointerDragState) => boolean | void
    onMove?: (state: PointerDragState) => void
    /** Called once when the drag ends. A cancelled drag ended without a release, such as through `pointercancel`. */
    onEnd?: (state: PointerDragState, cancelled: boolean) => void
}

export interface PointerDragController {
    readonly dragging: boolean
    /** End the active drag as cancelled. */
    cancel: () => void
    /** Cancel the active drag and stop listening for presses. */
    cleanup: CleanupFunction
}

/**
 * Track a pointer from a press on the element until its release. The handle captures the pointer, so the drag
 * follows it outside the element, and only the pointer that started the drag moves it.
 */
export function createPointerDrag(element: HTMLElement, options: PointerDragOptions = {}): PointerDragController {
    const capture = options.capture ?? false
    let state: PointerDragState | null = null
    let cleaned = false

    function withPosition(current: PointerDragState, event: PointerEvent): PointerDragState {
        const position = { x: event.clientX, y: event.clientY }

        return {
            ...current,
            position,
            delta: { x: position.x - current.origin.x, y: position.y - current.origin.y },
            event,
        }
    }

    function start(event: PointerEvent): void {
        if (cleaned || state || event.button !== 0 || event.isPrimary === false) {
            return
        }

        const handle = options.handle ? options.handle(event) : element

        if (cleaned || !handle) {
            return
        }

        const origin = { x: event.clientX, y: event.clientY }
        const next: PointerDragState = {
            handle,
            pointerId: event.pointerId,
            origin,
            position: origin,
            delta: { x: 0, y: 0 },
            rtl: isRightToLeft(handle),
            event,
        }

        if (options.onStart?.(next) === false || cleaned) {
            return
        }

        // Keep the press from selecting text or starting a native drag.
        event.preventDefault()
        state = next

        try {
            handle.setPointerCapture(event.pointerId)
        } catch {
            // Synthetic events have no active pointer to capture. The document listeners still follow it.
        }

        // Listen on the document in the capture phase: captured events target the handle, uncaptured ones the
        // element under the pointer, and handlers below the document can't stop either from reaching the drag.
        const document = handle.ownerDocument
        document.addEventListener('pointermove', move, true)
        document.addEventListener('pointerup', release, true)
        document.addEventListener('pointercancel', release, true)
        document.addEventListener('lostpointercapture', loseCapture, true)
    }

    function move(event: PointerEvent): void {
        if (!state || event.pointerId !== state.pointerId) {
            return
        }

        state = withPosition(state, event)
        options.onMove?.(state)
    }

    function release(event: PointerEvent): void {
        if (!state || event.pointerId !== state.pointerId) {
            return
        }

        end(event.type === 'pointerup' ? withPosition(state, event) : state, event.type !== 'pointerup')
    }

    // The handle loses the capture without a release when another element takes it, or when it leaves the
    // document, which browsers report at the document on the next pointer event.
    function loseCapture(event: PointerEvent): void {
        if (state && event.pointerId === state.pointerId) {
            end(state, true)
        }
    }

    function end(ended: PointerDragState, cancelled: boolean): void {
        const { handle, pointerId } = ended
        const document = handle.ownerDocument

        state = null
        document.removeEventListener('pointermove', move, true)
        document.removeEventListener('pointerup', release, true)
        document.removeEventListener('pointercancel', release, true)
        document.removeEventListener('lostpointercapture', loseCapture, true)

        if (typeof handle.hasPointerCapture === 'function' && handle.hasPointerCapture(pointerId)) {
            handle.releasePointerCapture(pointerId)
        }

        options.onEnd?.(ended, cancelled)
    }

    function cancel(): void {
        if (state) {
            end(state, true)
        }
    }

    element.addEventListener('pointerdown', start, capture)

    return {
        get dragging() {
            return state !== null
        },
        cancel,
        cleanup() {
            cleaned = true
            element.removeEventListener('pointerdown', start, capture)
            cancel()
        },
    }
}
