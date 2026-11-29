import type { CleanupFunction } from './dialog'

/**
 * Report whether a media query matches: once right away, and again whenever that changes. Without `matchMedia`,
 * such as during SSR, nothing is reported.
 */
export function observeMediaQuery(query: string, callback: (matches: boolean) => void): CleanupFunction {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
        return () => {}
    }

    const media = window.matchMedia(query)
    const update = () => callback(media.matches)

    update()
    media.addEventListener('change', update)

    return () => media.removeEventListener('change', update)
}
