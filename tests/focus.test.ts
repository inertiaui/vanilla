import { focusFirstEnabledElement, focusWhenReady, getAdjacentItem } from '../src/focus'

describe('focusFirstEnabledElement', () => {
    it('focuses the first enabled element', () => {
        const first = document.createElement('input')
        const second = document.createElement('button')

        document.body.append(first, second)

        expect(focusFirstEnabledElement([first, second])).toBe(true)
        expect(document.activeElement).toBe(first)

        first.remove()
        second.remove()
    })

    it('skips disabled buttons', () => {
        const disabled = document.createElement('button')
        const enabled = document.createElement('button')

        disabled.disabled = true
        document.body.append(disabled, enabled)

        expect(focusFirstEnabledElement([disabled, enabled])).toBe(true)
        expect(document.activeElement).toBe(enabled)

        disabled.remove()
        enabled.remove()
    })

    it('skips disabled form controls', () => {
        const disabled = document.createElement('input')
        const enabled = document.createElement('input')

        disabled.disabled = true
        document.body.append(disabled, enabled)

        expect(focusFirstEnabledElement([disabled, enabled])).toBe(true)
        expect(document.activeElement).toBe(enabled)

        disabled.remove()
        enabled.remove()
    })

    it('returns false when no control can be focused', () => {
        const disabled = document.createElement('button')
        disabled.disabled = true
        document.body.append(disabled)

        expect(focusFirstEnabledElement([null, undefined, disabled])).toBe(false)

        disabled.remove()
    })
    it('forwards focus options to the first enabled control', () => {
        const disabled = document.createElement('input')
        disabled.disabled = true
        const enabled = document.createElement('input')
        const focus = vi.spyOn(enabled, 'focus')
        expect(focusFirstEnabledElement([disabled, enabled], { preventScroll: true })).toBe(true)
        expect(focus).toHaveBeenCalledWith({ preventScroll: true })
    })
})

describe('getAdjacentItem', () => {
    it('gets the next item, or the previous one for the last item', () => {
        expect(getAdjacentItem(['a', 'b', 'c'], 'b')).toBe('c')
        expect(getAdjacentItem(['a', 'b', 'c'], 'c')).toBe('b')
    })

    it('gets nothing for a missing or only item', () => {
        expect(getAdjacentItem(['a', 'b'], 'x')).toBeUndefined()
        expect(getAdjacentItem(['a'], 'a')).toBeUndefined()
    })
})

describe('focusWhenReady', () => {
    let frames: FrameRequestCallback[] = []

    function nextFrame() {
        const pending = frames
        frames = []
        pending.forEach((callback) => callback(0))
    }

    beforeEach(() => {
        frames = []
        vi.stubGlobal('requestAnimationFrame', (callback: FrameRequestCallback) => frames.push(callback))
        vi.stubGlobal('cancelAnimationFrame', (id: number) => {
            frames[id - 1] = () => {}
        })
    })

    afterEach(() => {
        vi.unstubAllGlobals()
        document.body.innerHTML = ''
    })

    it('focuses the element on the next frame with the focus options', () => {
        const button = document.createElement('button')
        document.body.append(button)
        const focus = vi.spyOn(button, 'focus')

        focusWhenReady(button, { preventScroll: true })
        expect(focus).not.toHaveBeenCalled()

        nextFrame()
        expect(focus).toHaveBeenCalledWith({ preventScroll: true })
    })

    it('waits until a disabled element is enabled', () => {
        const button = document.createElement('button')
        button.disabled = true
        document.body.append(button)

        focusWhenReady(button)
        nextFrame()
        nextFrame()
        expect(document.activeElement).not.toBe(button)

        button.disabled = false
        nextFrame()
        expect(document.activeElement).toBe(button)
    })

    it('finds the element again on every attempt', () => {
        const disabled = document.createElement('button')
        disabled.disabled = true
        const replacement = document.createElement('button')
        document.body.append(disabled)
        let current = disabled

        focusWhenReady(() => current)
        nextFrame()

        disabled.remove()
        document.body.append(replacement)
        current = replacement
        nextFrame()

        expect(document.activeElement).toBe(replacement)
    })

    it('focuses nothing once the element left the document', () => {
        const button = document.createElement('button')
        button.disabled = true
        document.body.append(button)

        focusWhenReady(button)
        nextFrame()
        button.remove()
        nextFrame()

        expect(frames).toHaveLength(0)
        expect(document.activeElement).not.toBe(button)
    })

    it('focuses nothing once the condition fails', () => {
        const button = document.createElement('button')
        document.body.append(button)

        focusWhenReady(button, { when: () => false })
        nextFrame()

        expect(document.activeElement).not.toBe(button)
    })

    it('cancels the pending attempt', () => {
        const button = document.createElement('button')
        document.body.append(button)

        const cancel = focusWhenReady(button)
        cancel()
        nextFrame()

        expect(document.activeElement).not.toBe(button)
    })
})
