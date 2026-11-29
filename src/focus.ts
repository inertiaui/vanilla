function isDisabledElement(element: HTMLElement): boolean {
    return (
        ('disabled' in element && (element as HTMLButtonElement | HTMLInputElement).disabled === true) ||
        element.matches(':disabled')
    )
}

export function focusFirstEnabledElement(
    elements: Array<HTMLElement | null | undefined>,
    options?: FocusOptions,
): boolean {
    const control = elements.find((candidate) => candidate && !isDisabledElement(candidate))

    if (control) {
        if (options) control.focus(options)
        else control.focus()
        return true
    }

    return false
}

/** Get the item after `item` in a list, or the one before it when `item` is the last. */
export function getAdjacentItem<T>(items: readonly T[], item: T): T | undefined {
    const index = items.indexOf(item)

    if (index < 0) {
        return undefined
    }

    return items[index + 1] ?? items[index - 1]
}

export interface FocusWhenReadyOptions extends FocusOptions {
    /** Checked before every attempt. Nothing is focused once it returns false, such as when the user moved on. */
    when?: () => boolean
}

/**
 * Focus an element on the next frame, after the current update has rendered. A disabled element is tried again
 * on every frame until it is enabled, and nothing is focused once it left the document. Pass a function to find
 * the element again on every attempt. Returns a function that cancels the pending attempt.
 */
export function focusWhenReady(
    target: HTMLElement | null | undefined | (() => HTMLElement | null | undefined),
    options: FocusWhenReadyOptions = {},
): () => void {
    const { when, ...focusOptions } = options

    let frame = requestAnimationFrame(function attempt() {
        if (when && !when()) {
            return
        }

        const element = typeof target === 'function' ? target() : target

        if (!element?.isConnected) {
            return
        }

        if (isDisabledElement(element)) {
            frame = requestAnimationFrame(attempt)

            return
        }

        element.focus(focusOptions)
    })

    return () => cancelAnimationFrame(frame)
}
