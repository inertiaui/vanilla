import { observeVisibility } from '../src/visibility'

class FakeIntersectionObserver {
    static instances: FakeIntersectionObserver[] = []

    observed = new Set<Element>()
    observeCalls = 0
    disconnected = false

    constructor(
        public callback: IntersectionObserverCallback,
        public options: IntersectionObserverInit,
    ) {
        FakeIntersectionObserver.instances.push(this)
    }

    observe(element: Element) {
        this.observeCalls++
        this.observed.add(element)
    }

    unobserve(element: Element) {
        this.observed.delete(element)
    }

    disconnect() {
        this.disconnected = true
        this.observed.clear()
    }

    report(...visible: boolean[]) {
        const entries = visible.map((isIntersecting) => ({ isIntersecting }) as IntersectionObserverEntry)
        this.callback(entries, this as unknown as IntersectionObserver)
    }
}

describe('observeVisibility', () => {
    const element = document.createElement('div')

    beforeEach(() => {
        FakeIntersectionObserver.instances = []
        vi.stubGlobal('IntersectionObserver', FakeIntersectionObserver)
        vi.stubGlobal('requestAnimationFrame', (callback: FrameRequestCallback) => setTimeout(callback, 0))
        vi.stubGlobal('cancelAnimationFrame', (id: number) => clearTimeout(id))
        vi.useFakeTimers()
    })

    afterEach(() => {
        vi.useRealTimers()
        vi.unstubAllGlobals()
    })

    it('passes the root and margins to the observer', () => {
        const root = document.createElement('div')
        observeVisibility(element, () => {}, { root, rootMargin: '200px', threshold: 0.5 })

        expect(FakeIntersectionObserver.instances[0].options).toEqual({ root, rootMargin: '200px', threshold: 0.5 })
        expect(FakeIntersectionObserver.instances[0].observed.has(element)).toBe(true)
    })

    it('reports the latest visibility of a batch', () => {
        const callback = vi.fn()
        observeVisibility(element, callback)

        FakeIntersectionObserver.instances[0].report(true, false)

        expect(callback).toHaveBeenCalledOnce()
        expect(callback.mock.calls[0][0]).toBe(false)
    })

    it('stops after the first visible report with once', () => {
        const callback = vi.fn()
        observeVisibility(element, callback, { once: true })
        const observer = FakeIntersectionObserver.instances[0]

        observer.report(false)
        expect(observer.disconnected).toBe(false)

        observer.report(true)
        observer.report(false)

        expect(observer.disconnected).toBe(true)
        expect(callback.mock.calls.map(([visible]) => visible)).toEqual([false, true])
    })

    it('observes the element again on the next frame to recheck it', () => {
        const visibility = observeVisibility(element, () => {})
        const observer = FakeIntersectionObserver.instances[0]

        visibility.recheck()
        visibility.recheck()
        expect(observer.observeCalls).toBe(1)

        vi.runAllTimers()

        expect(observer.observeCalls).toBe(2)
        expect(observer.observed.has(element)).toBe(true)
    })

    it('cancels a pending recheck and ignores late reports after cleanup', () => {
        const callback = vi.fn()
        const visibility = observeVisibility(element, callback)
        const observer = FakeIntersectionObserver.instances[0]

        visibility.recheck()
        visibility.cleanup()
        vi.runAllTimers()
        observer.report(true)

        expect(observer.observeCalls).toBe(1)
        expect(observer.disconnected).toBe(true)
        expect(callback).not.toHaveBeenCalled()
    })

    it('does nothing without IntersectionObserver support', () => {
        vi.stubGlobal('IntersectionObserver', undefined)
        const callback = vi.fn()

        const visibility = observeVisibility(element, callback)
        visibility.recheck()
        visibility.cleanup()

        expect(callback).not.toHaveBeenCalled()
    })
})
