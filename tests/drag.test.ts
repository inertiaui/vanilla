import { createPointerDrag, type PointerDragState } from '../src/drag'

function pointer(type: string, init: PointerEventInit = {}): PointerEvent {
    return new PointerEvent(type, {
        bubbles: true,
        cancelable: true,
        pointerId: 1,
        button: 0,
        isPrimary: true,
        ...init,
    })
}

describe('createPointerDrag', () => {
    let element: HTMLElement

    beforeEach(() => {
        element = document.createElement('div')
        document.body.append(element)
    })

    afterEach(() => {
        element.remove()
    })

    it('reports the movement from the press until the release', () => {
        const moves: PointerDragState[] = []
        const ends: [PointerDragState, boolean][] = []
        const drag = createPointerDrag(element, {
            onMove: (state) => moves.push(state),
            onEnd: (state, cancelled) => ends.push([state, cancelled]),
        })

        element.dispatchEvent(pointer('pointerdown', { clientX: 100, clientY: 50 }))
        expect(drag.dragging).toBe(true)

        document.dispatchEvent(pointer('pointermove', { clientX: 130, clientY: 40 }))
        document.dispatchEvent(pointer('pointerup', { clientX: 90, clientY: 70 }))

        expect(moves.map((state) => state.delta)).toEqual([{ x: 30, y: -10 }])
        expect(ends).toHaveLength(1)
        expect(ends[0][0].origin).toEqual({ x: 100, y: 50 })
        expect(ends[0][0].delta).toEqual({ x: -10, y: 20 })
        expect(ends[0][1]).toBe(false)
        expect(drag.dragging).toBe(false)

        drag.cleanup()
    })

    it('prevents the default action of a press that starts a drag', () => {
        const drag = createPointerDrag(element)
        const press = pointer('pointerdown')

        element.dispatchEvent(press)

        expect(press.defaultPrevented).toBe(true)
        drag.cleanup()
    })

    it('ignores secondary buttons and other pointers', () => {
        const onMove = vi.fn()
        const drag = createPointerDrag(element, { onMove })

        element.dispatchEvent(pointer('pointerdown', { button: 2 }))
        expect(drag.dragging).toBe(false)

        element.dispatchEvent(pointer('pointerdown', { clientX: 0 }))
        document.dispatchEvent(pointer('pointermove', { pointerId: 2, clientX: 50 }))
        document.dispatchEvent(pointer('pointerup', { pointerId: 2 }))

        expect(onMove).not.toHaveBeenCalled()
        expect(drag.dragging).toBe(true)

        drag.cleanup()
    })

    it('reports a pointercancel as a cancelled drag at the last known position', () => {
        const onEnd = vi.fn()
        const drag = createPointerDrag(element, { onEnd })

        element.dispatchEvent(pointer('pointerdown', { clientX: 10 }))
        document.dispatchEvent(pointer('pointermove', { clientX: 25 }))
        document.dispatchEvent(pointer('pointercancel', { clientX: 0 }))

        expect(onEnd).toHaveBeenCalledOnce()
        expect(onEnd.mock.calls[0][0].delta.x).toBe(15)
        expect(onEnd.mock.calls[0][1]).toBe(true)

        drag.cleanup()
    })

    it('drags the handle the resolver returns and ignores presses without one', () => {
        const handle = document.createElement('span')
        const other = document.createElement('span')
        element.append(handle, other)

        const onStart = vi.fn()
        const drag = createPointerDrag(element, {
            handle: (event) => (event.target === handle ? handle : null),
            onStart,
        })

        other.dispatchEvent(pointer('pointerdown'))
        expect(onStart).not.toHaveBeenCalled()

        handle.dispatchEvent(pointer('pointerdown'))
        expect(onStart.mock.calls[0][0].handle).toBe(handle)

        drag.cleanup()
    })

    it('ignores a press when onStart returns false', () => {
        const drag = createPointerDrag(element, { onStart: () => false })
        const press = pointer('pointerdown')

        element.dispatchEvent(press)

        expect(drag.dragging).toBe(false)
        expect(press.defaultPrevented).toBe(false)

        drag.cleanup()
    })

    it('cancels the active drag and stops listening on cleanup', () => {
        const onEnd = vi.fn()
        const onStart = vi.fn()
        const drag = createPointerDrag(element, { onStart, onEnd })

        element.dispatchEvent(pointer('pointerdown'))
        drag.cleanup()

        expect(onEnd).toHaveBeenCalledWith(expect.anything(), true)

        element.dispatchEvent(pointer('pointerdown'))
        expect(onStart).toHaveBeenCalledOnce()
        expect(drag.dragging).toBe(false)
    })

    it('listens for presses in the capture phase when asked', () => {
        const child = document.createElement('button')
        element.append(child)
        child.addEventListener('pointerdown', (event) => event.stopPropagation())

        const bubbling = createPointerDrag(element)
        child.dispatchEvent(pointer('pointerdown'))
        expect(bubbling.dragging).toBe(false)
        bubbling.cleanup()

        const capturing = createPointerDrag(element, { capture: true })
        child.dispatchEvent(pointer('pointerdown'))
        expect(capturing.dragging).toBe(true)
        capturing.cleanup()
    })

    it.each(['handle', 'onStart'] as const)('does not start a drag after cleanup inside %s', (callback) => {
        const onMove = vi.fn()
        const onEnd = vi.fn()
        const onStart = vi.fn(() => {
            if (callback === 'onStart') drag.cleanup()
        })
        const drag = createPointerDrag(element, {
            handle: () => {
                if (callback === 'handle') drag.cleanup()
                return element
            },
            onStart,
            onMove,
            onEnd,
        })
        const press = pointer('pointerdown')

        element.dispatchEvent(press)
        document.dispatchEvent(pointer('pointermove', { clientX: 50 }))
        document.dispatchEvent(pointer('pointerup'))
        element.dispatchEvent(pointer('pointerdown'))

        expect(drag.dragging).toBe(false)
        expect(press.defaultPrevented).toBe(false)
        expect(onStart).toHaveBeenCalledTimes(callback === 'onStart' ? 1 : 0)
        expect(onMove).not.toHaveBeenCalled()
        expect(onEnd).not.toHaveBeenCalled()
    })

    it('does not restart a drag from onEnd during cleanup', () => {
        const onStart = vi.fn()
        const onEnd = vi.fn(() => element.dispatchEvent(pointer('pointerdown')))
        const drag = createPointerDrag(element, { onStart, onEnd })

        element.dispatchEvent(pointer('pointerdown'))
        drag.cleanup()
        drag.cleanup()

        expect(drag.dragging).toBe(false)
        expect(onStart).toHaveBeenCalledOnce()
        expect(onEnd).toHaveBeenCalledOnce()
    })
})
