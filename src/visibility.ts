import type { CleanupFunction } from './dialog'

export interface VisibilityObserverOptions {
    /** The scroll container the element must be visible in. Defaults to the viewport. */
    root?: Element | Document | null
    /** Grow or shrink the root's box before checking, such as `'200px'` to report the element early. */
    rootMargin?: string
    threshold?: number | number[]
    /** Stop observing once the element is visible for the first time. */
    once?: boolean
}

export interface VisibilityObserver {
    /** Report the element's visibility again on the next frame, even when it didn't change. */
    recheck: () => void
    cleanup: CleanupFunction
}

/**
 * Report whether an element is visible in a scroll container or the viewport: once when observing starts, and
 * again whenever it changes. Without IntersectionObserver support, such as during SSR, nothing is reported.
 */
export function observeVisibility(
    element: Element,
    callback: (visible: boolean, entry: IntersectionObserverEntry) => void,
    options: VisibilityObserverOptions = {},
): VisibilityObserver {
    if (typeof IntersectionObserver === 'undefined') {
        return { recheck() {}, cleanup() {} }
    }

    let frame = 0
    let stopped = false

    const observer = new IntersectionObserver(
        (entries) => {
            // A batch may hold several changes of the element. Only the latest one is current.
            const entry = entries[entries.length - 1]

            if (stopped || !entry) {
                return
            }

            if (options.once && entry.isIntersecting) {
                cleanup()
            }

            callback(entry.isIntersecting, entry)
        },
        { root: options.root ?? null, rootMargin: options.rootMargin, threshold: options.threshold },
    )

    function cleanup(): void {
        stopped = true
        cancelAnimationFrame(frame)
        observer.disconnect()
    }

    observer.observe(element)

    return {
        recheck() {
            if (stopped) {
                return
            }

            cancelAnimationFrame(frame)

            // An observer only reports changes, but observing an element again reports its current state.
            frame = requestAnimationFrame(() => {
                observer.unobserve(element)
                observer.observe(element)
            })
        },
        cleanup,
    }
}
