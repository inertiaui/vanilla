import { observeMediaQuery } from '../src/mediaQuery'

function stubMatchMedia(initial: boolean) {
    const listeners = new Set<() => void>()
    const media = {
        matches: initial,
        addEventListener: (_: string, listener: () => void) => listeners.add(listener),
        removeEventListener: (_: string, listener: () => void) => listeners.delete(listener),
    }
    const matchMedia = vi.fn(() => media)
    vi.stubGlobal('matchMedia', matchMedia)

    return {
        matchMedia,
        listeners,
        change(matches: boolean) {
            media.matches = matches
            listeners.forEach((listener) => listener())
        },
    }
}

describe('observeMediaQuery', () => {
    afterEach(() => vi.unstubAllGlobals())

    it('reports the current match right away and every change after it', () => {
        const media = stubMatchMedia(true)
        const callback = vi.fn()

        observeMediaQuery('(max-width: 639px)', callback)
        media.change(false)

        expect(media.matchMedia).toHaveBeenCalledWith('(max-width: 639px)')
        expect(callback.mock.calls.map(([matches]) => matches)).toEqual([true, false])
    })

    it('stops reporting after cleanup', () => {
        const media = stubMatchMedia(false)
        const callback = vi.fn()

        const cleanup = observeMediaQuery('(max-width: 639px)', callback)
        cleanup()
        media.change(true)

        expect(media.listeners.size).toBe(0)
        expect(callback).toHaveBeenCalledOnce()
    })

    it('reports nothing without matchMedia', () => {
        vi.stubGlobal('matchMedia', undefined)
        const callback = vi.fn()

        observeMediaQuery('(max-width: 639px)', callback)()

        expect(callback).not.toHaveBeenCalled()
    })
})
