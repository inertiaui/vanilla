import { createSwipeDismiss, type SwipeDismissOptions, type SwipeDismissState, type SwipeEdge } from '../src/swipe'

/**
 * Dispatch a pointer event at a time, in milliseconds.
 */
function pointer(
    target: Element,
    type: string,
    x: number,
    y: number,
    time: number,
    init: PointerEventInit = {},
): PointerEvent {
    const event = new PointerEvent(type, {
        bubbles: true,
        cancelable: true,
        pointerId: 1,
        pointerType: 'touch',
        button: 0,
        isPrimary: true,
        clientX: x,
        clientY: y,
        ...init,
    })
    Object.defineProperty(event, 'timeStamp', { value: time })
    target.dispatchEvent(event)

    return event
}

/**
 * Press at the start, move in even steps of 16 milliseconds to the end, and let go 8 milliseconds later.
 */
function drag(
    target: Element,
    [x, y]: [number, number],
    [toX, toY]: [number, number],
    { steps = 10, release = true, init = {} as PointerEventInit } = {},
) {
    pointer(target, 'pointerdown', x, y, 0, init)

    for (let step = 1; step <= steps; step++) {
        pointer(target, 'pointermove', x + ((toX - x) * step) / steps, y + ((toY - y) * step) / steps, step * 16, init)
    }

    if (release) {
        pointer(target, 'pointerup', toX, toY, steps * 16 + 8, init)
    }
}

describe('createSwipeDismiss', () => {
    let element: HTMLElement

    /**
     * Swipe a 400 by 600 pixel element toward the edges, recording every move and end.
     */
    function swipeable(edges: SwipeDismissOptions['edges'] = ['right'], options: Partial<SwipeDismissOptions> = {}) {
        const moves: SwipeDismissState[] = []
        const ends: [SwipeDismissState, boolean][] = []
        const swipe = createSwipeDismiss(element, {
            edges,
            onMove: (state) => moves.push(state),
            onEnd: (state, dismiss) => ends.push([state, dismiss]),
            ...options,
        })

        return { swipe, moves, ends }
    }

    beforeEach(() => {
        element = document.createElement('div')
        Object.defineProperties(element, { offsetWidth: { value: 400 }, offsetHeight: { value: 600 } })
        document.body.append(element)
    })

    afterEach(() => {
        document.body.innerHTML = ''
        document.getSelection()?.removeAllRanges()
    })

    it('follows a swipe toward the edge, and dismisses when let go past the threshold', () => {
        const { swipe, moves, ends } = swipeable()

        drag(element, [100, 300], [250, 310], { release: false })

        expect(swipe.swiping).toBe(true)
        expect(moves.at(-1)).toMatchObject({
            edge: 'right',
            offset: 150,
            size: 400,
            delta: { x: 150, y: 10 },
            origin: { x: 100, y: 300 },
        })

        // Resting a while before letting go leaves no speed, so only the distance counts
        pointer(element, 'pointerup', 250, 310, 600)

        expect(ends).toHaveLength(1)
        expect(ends[0][0]).toMatchObject({ offset: 150, velocity: 0 })
        expect(ends[0][1]).toBe(true)
        expect(swipe.swiping).toBe(false)

        swipe.cleanup()
    })

    it('does not dismiss when let go slowly before the threshold', () => {
        const { ends } = swipeable()

        // 100 of 400 pixels, below the default threshold of 0.3
        drag(element, [100, 300], [200, 300], { release: false })
        pointer(element, 'pointerup', 200, 300, 600)

        expect(ends).toEqual([[expect.objectContaining({ offset: 100 }), false]])
    })

    it('dismisses on a flick toward the edge, below the threshold', () => {
        const { ends } = swipeable()

        // 100 pixels in 160 milliseconds
        drag(element, [100, 300], [200, 300])

        expect(ends[0][0].velocity).toBeCloseTo(0.625)
        expect(ends[0][1]).toBe(true)

        // A short flick may arrive as just one move before the release.
        pointer(element, 'pointerdown', 100, 300, 300)
        pointer(element, 'pointermove', 124, 300, 316)
        pointer(element, 'pointerup', 124, 300, 318)
        expect(ends[1][0].velocity).toBeCloseTo(1.5)
        expect(ends[1][1]).toBe(true)
    })

    it('does not dismiss on a flick back, even past the threshold', () => {
        const { ends } = swipeable()

        pointer(element, 'pointerdown', 100, 300, 0)
        pointer(element, 'pointermove', 120, 300, 12)
        pointer(element, 'pointermove', 280, 300, 55)
        pointer(element, 'pointermove', 230, 300, 75)
        pointer(element, 'pointerup', 230, 300, 77)

        expect(ends[0][0].offset).toBe(130)
        expect(ends[0][0].velocity).toBeLessThan(-0.5)
        expect(ends[0][1]).toBe(false)
    })

    it('reads the threshold, the flick velocity, and the size from the options', () => {
        const sized = swipeable(['right'], { size: (edge) => (edge === 'right' ? 1000 : 0) })

        // 150 pixels is past 0.3 of 400, but not of 1000
        drag(element, [100, 300], [250, 300], { release: false })
        pointer(element, 'pointerup', 250, 300, 600)

        expect(sized.ends[0][0].size).toBe(1000)
        expect(sized.ends[0][1]).toBe(false)
        sized.swipe.cleanup()

        const strict = swipeable(['right'], { threshold: 0.5, velocity: 1 })

        drag(element, [100, 300], [250, 300])

        expect(strict.ends[0][1]).toBe(false)
    })

    it('moves toward the edge of each side, and never past where it started', () => {
        const cases: Array<[SwipeEdge, [number, number]]> = [
            ['left', [-150, 0]],
            ['top', [0, -150]],
            ['bottom', [0, 150]],
        ]

        cases.forEach(([edge, [dx, dy]]) => {
            const { swipe, moves } = swipeable([edge])

            drag(element, [200, 300], [200 + dx, 300 + dy], { release: false })
            expect(moves.at(-1)).toMatchObject({ edge, offset: 150 })

            pointer(element, 'pointermove', 200 - dx / 3, 300 - dy / 3, 200)
            expect(moves.at(-1)!.offset).toBe(0)

            swipe.cleanup()
        })
    })

    it('swipes toward whichever of the edges the press moves to', () => {
        const { swipe, moves } = swipeable(['left', 'right'])

        drag(element, [200, 300], [80, 290], { release: false })

        expect(moves.at(-1)).toMatchObject({ edge: 'left', offset: 120 })

        swipe.cleanup()
    })

    it('leaves a scroll or a move toward another edge to the browser', () => {
        const onStart = vi.fn()
        swipeable(['bottom'], { onStart })

        // Up, which scrolls the element
        drag(element, [200, 300], [200, 100])
        // Mostly sideways
        drag(element, [200, 300], [400, 330])
        // Too short to tell
        drag(element, [200, 300], [200, 305])

        expect(onStart).not.toHaveBeenCalled()
    })

    it('ignores other pointer types, secondary buttons, and presses whose default was prevented', () => {
        const onStart = vi.fn()
        swipeable(['right'], { pointerTypes: ['touch', 'pen'], onStart })

        drag(element, [100, 300], [350, 300], { init: { pointerType: 'mouse' } })
        drag(element, [100, 300], [350, 300], { init: { button: 2 } })

        element.addEventListener('pointerdown', (event) => event.preventDefault(), { capture: true, once: true })
        drag(element, [100, 300], [350, 300])

        expect(onStart).not.toHaveBeenCalled()

        drag(element, [100, 300], [350, 300], { init: { pointerType: 'pen' } })

        expect(onStart).toHaveBeenCalledOnce()
    })

    it('ignores presses on fields, editable content, and the ignored elements', () => {
        const onStart = vi.fn()
        swipeable(['right'], { ignore: '[data-no-swipe]', onStart })
        element.innerHTML = `
            <input id="field">
            <textarea id="note"></textarea>
            <div role="slider" id="volume"></div>
            <div id="editor" contenteditable="true"><span id="word">Text</span></div>
            <div data-no-swipe><span id="map">Map</span></div>
            <p id="text">Some text</p>
        `

        ;['field', 'note', 'volume', 'word', 'map'].forEach((id) =>
            drag(document.getElementById(id)!, [100, 300], [350, 300]),
        )

        expect(onStart).not.toHaveBeenCalled()

        drag(document.getElementById('text')!, [100, 300], [350, 300])

        expect(onStart).toHaveBeenCalledOnce()
    })

    it('ignores a press while text in the element is selected', () => {
        const onStart = vi.fn()
        swipeable(['right'], { onStart })
        element.innerHTML = '<p id="text">Some text to select</p>'
        document.getSelection()!.selectAllChildren(document.getElementById('text')!)

        drag(element, [100, 300], [350, 300])

        expect(onStart).not.toHaveBeenCalled()
    })

    it('leaves content that can still scroll toward the edge alone, and swipes once it scrolled to its end', () => {
        const { ends } = swipeable(['bottom'])
        element.innerHTML = '<div id="body" style="overflow-y: auto"><p id="line">Line</p></div>'
        const body = document.getElementById('body')!
        Object.defineProperties(body, { scrollHeight: { value: 1000 }, clientHeight: { value: 400 } })

        body.scrollTop = 120
        drag(document.getElementById('line')!, [200, 300], [200, 600])

        expect(ends).toHaveLength(0)

        body.scrollTop = 0
        drag(document.getElementById('line')!, [200, 300], [200, 600])

        expect(ends).toEqual([[expect.objectContaining({ edge: 'bottom' }), true]])
    })

    it('reads horizontal scrolling from the start edge in right-to-left content', () => {
        const { ends } = swipeable(['right'])
        element.innerHTML =
            '<div id="strip" dir="rtl" style="overflow-x: auto; direction: rtl"><span id="tag">Tag</span></div>'
        const strip = document.getElementById('strip')!
        Object.defineProperties(strip, { scrollWidth: { value: 800 }, clientWidth: { value: 300 } })

        // Scrolled to the start, the content can still move right
        strip.scrollLeft = 0
        drag(document.getElementById('tag')!, [100, 300], [350, 300])

        expect(ends).toHaveLength(0)

        // Scrolled all the way to the left, it can't move right any further
        strip.scrollLeft = -500
        drag(document.getElementById('tag')!, [100, 300], [350, 300])

        expect(ends).toHaveLength(1)
    })

    it('decides at the first touch move, and cancels the touch moves from then on so the browser does not scroll', () => {
        const { swipe } = swipeable(['bottom'])
        const touchMove = (y: number) => {
            const touch = new Touch({ identifier: 1, target: element, clientX: 200, clientY: y })
            const event = new TouchEvent('touchmove', { bubbles: true, cancelable: true, touches: [touch] })
            element.dispatchEvent(event)

            return event.defaultPrevented
        }

        pointer(element, 'pointerdown', 200, 300, 0)

        // Up, which the browser scrolls
        expect(touchMove(297)).toBe(false)
        expect(swipe.swiping).toBe(false)

        pointer(element, 'pointerdown', 200, 300, 100)

        // Down by less than a pointer move needs, but the browser scrolls once this event passes
        expect(touchMove(303)).toBe(true)
        expect(swipe.swiping).toBe(true)
        expect(touchMove(320)).toBe(true)

        swipe.cleanup()
    })

    it('ends the swipe without dismissing on a pointercancel or a second finger', () => {
        const { ends } = swipeable()

        drag(element, [100, 300], [300, 300], { release: false })
        pointer(element, 'pointercancel', 300, 300, 170)

        drag(element, [100, 300], [300, 300], { release: false })
        pointer(document.body, 'pointerdown', 150, 200, 170, { pointerId: 2, isPrimary: false })
        pointer(element, 'pointerup', 300, 300, 180)

        expect(ends.map(([state, dismiss]) => [state.offset, dismiss])).toEqual([
            [200, false],
            [200, false],
        ])
    })

    it('lets the innermost eligible swipeable element own the press', () => {
        const outer = swipeable()
        const child = element.appendChild(document.createElement('div'))
        const onEnd = vi.fn()
        const inner = createSwipeDismiss(child, { edges: ['right'], onEnd })
        drag(child, [20, 50], [220, 50])
        expect(onEnd).toHaveBeenCalledOnce()
        expect(outer.ends).toHaveLength(0)

        inner.cleanup()
        drag(child, [20, 50], [220, 50])
        expect(outer.ends[0][1]).toBe(true)
    })

    it('swipes the sheet down when a vertical drag starts on a horizontally swipeable toast', () => {
        const sheet = swipeable(['bottom'])
        const toast = element.appendChild(document.createElement('div'))
        const onEnd = vi.fn()
        createSwipeDismiss(toast, { edges: ['left', 'right'], onEnd })

        drag(toast, [200, 100], [200, 400])

        expect(sheet.ends).toEqual([[expect.objectContaining({ edge: 'bottom', offset: 300 }), true]])
        expect(onEnd).not.toHaveBeenCalled()
    })

    it('leaves the press alone when onStart returns false', () => {
        const sheet = swipeable()
        const toast = element.appendChild(document.createElement('div'))
        const onMove = vi.fn()
        const onEnd = vi.fn()
        const swipe = createSwipeDismiss(toast, { edges: ['right'], onStart: () => false, onMove, onEnd })

        drag(toast, [100, 300], [350, 300])

        expect(swipe.swiping).toBe(false)
        expect(onMove).not.toHaveBeenCalled()
        expect(onEnd).not.toHaveBeenCalled()
        expect(sheet.ends).toEqual([[expect.objectContaining({ edge: 'right', offset: 250 }), true]])
    })

    it('ends the active swipe without dismissing and stops listening on cleanup', () => {
        const onStart = vi.fn()
        const { swipe, ends } = swipeable(['right'], { onStart })

        drag(element, [100, 300], [250, 300], { release: false })
        swipe.cleanup()
        drag(element, [100, 300], [350, 300])

        expect(onStart).toHaveBeenCalledOnce()
        expect(ends).toEqual([[expect.objectContaining({ offset: 150 }), false]])
    })

    it('ends the swipe once when the last move cleans it up', () => {
        const onEnd = vi.fn()
        const swipe = createSwipeDismiss(element, {
            edges: ['right'],
            onMove: (state) => state.offset > 200 && swipe.cleanup(),
            onEnd,
        })

        drag(element, [100, 300], [250, 300], { release: false })
        pointer(element, 'pointerup', 350, 300, 200)

        expect(onEnd).toHaveBeenCalledOnce()
        expect(onEnd).toHaveBeenCalledWith(expect.objectContaining({ offset: 250 }), false)
    })
})
