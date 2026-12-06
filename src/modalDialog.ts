import {
    createFocusTrap,
    focusInitialElement,
    lockScroll,
    markInert,
    onEscapeKey,
    type CleanupFunction,
    type ScrollLockOptions,
} from './dialog'

export interface DialogMountContext {
    dialog: HTMLElement
    panel: HTMLElement
    native: boolean
    modal?: boolean
}

export interface DialogControllerOptions extends ScrollLockOptions {
    dialog: () => HTMLElement | null
    panel: () => HTMLElement | null
    /** Set to false to use a div-based dialog even where `<dialog>` is supported. */
    native?: boolean
    /**
     * Set to false to keep the page interactive: no scroll lock, inert page, or focus trap,
     * and Escape only closes the dialog while focus is inside it. Read on every mount.
     */
    modal?: boolean
    /** Keep focus inside a div-based dialog or prefer its autofocus control on mount. */
    preferAutofocus?: boolean
    /** Restore typing in an input or textarea after a click closes this native modal. */
    restoreInputCaret?: boolean
    /** Accept a second Escape press while a modal above this dialog is closing. */
    acceptEscapeDuringChildLeave?: boolean
    onOpenChange?: (open: boolean) => void
    onCancel?: () => void
    onMount?: (context: DialogMountContext) => CleanupFunction | void
    transition?: (visible: boolean) => void | Promise<unknown>
}

export interface DialogController {
    readonly native: boolean
    readonly isOpen: boolean
    open: () => void
    close: () => Promise<void>
    mount: () => void
    cleanup: CleanupFunction
}

type TextField = HTMLInputElement | HTMLTextAreaElement

interface MountedDialog {
    element: HTMLElement
    previousFocus: HTMLElement | null
    caretField: TextField | null
    restoreFocus: boolean
    readonly closing: boolean
}

const modalDialogs: MountedDialog[] = []

function topModalDialog(skipClosing = false): HTMLElement | undefined {
    for (let index = modalDialogs.length - 1; index >= 0; index--) {
        const dialog = modalDialogs[index]
        if (!skipClosing || !dialog.closing) return dialog.element
    }
}

function focusedTextField(element: Element): TextField | null {
    const root = element.getRootNode() as Document | ShadowRoot
    let field = root.activeElement
    if (!field && root instanceof ShadowRoot) return focusedTextField(root.host)
    while (field?.shadowRoot?.activeElement) field = field.shadowRoot.activeElement
    return field instanceof HTMLInputElement || field instanceof HTMLTextAreaElement ? field : null
}

function closeNativeDialog(dialog: HTMLDialogElement, field: TextField | null) {
    if (!field) return dialog.close()

    // A click can leave Chromium's selection inside the dialog. Save the field's range
    // before close() hands focus back. Inputs without a selection API need a fresh focus.
    const { selectionStart, selectionEnd, selectionDirection } = field
    dialog.close()
    if (!field.matches(':focus')) return

    if (field.selectionStart === null) {
        field.blur()
        field.focus({ preventScroll: true })
    } else if (selectionStart !== null) {
        field.setSelectionRange(selectionStart, selectionEnd, selectionDirection ?? undefined)
    }
}

/** Controls modal behavior while the consumer owns rendering and transitions. */
export function createDialogController(options: DialogControllerOptions): DialogController {
    const native =
        options.native !== false &&
        typeof HTMLDialogElement !== 'undefined' &&
        typeof HTMLDialogElement.prototype.showModal === 'function'
    let open = false
    let closing = false
    let revision = 0
    let mounted: MountedDialog | null = null
    let modal = true
    let cleanups: CleanupFunction[] = []

    function cleanup() {
        revision++
        closing = false
        if (!mounted) return

        const { element, previousFocus } = mounted
        const top = modal && topModalDialog() === element
        const index = modalDialogs.indexOf(mounted)
        if (index !== -1) modalDialogs.splice(index, 1)

        // A modal may outlive the dialog that contained its opener.
        const child = !top && modalDialogs.find((dialog) => element.contains(dialog.previousFocus))
        if (child) {
            child.previousFocus = previousFocus
            child.restoreFocus = true
        }

        // A non-modal dialog only hands focus back when it still holds it.
        const restoreFocus = modal
            ? top && mounted.restoreFocus
            : !child && element.contains(element.ownerDocument.activeElement)
        cleanups.forEach((cleanup) => cleanup())
        cleanups = []
        if (native && (element as HTMLDialogElement).open) {
            closeNativeDialog(element as HTMLDialogElement, top ? mounted.caretField : null)
        }
        if (restoreFocus && previousFocus?.isConnected) previousFocus.focus({ preventScroll: true })
        mounted = null
    }

    function show() {
        revision++
        if (closing) {
            closing = false
            void options.transition?.(true)
        }
        if (open) return
        open = true
        options.onOpenChange?.(true)
    }

    async function close() {
        if (!open || closing) return
        closing = true
        const current = ++revision
        await options.transition?.(false)
        if (current !== revision) return
        open = false
        cleanup()
        options.onOpenChange?.(false)
    }

    function mountModal(dialog: HTMLElement, panel: HTMLElement) {
        cleanups.push(lockScroll(options))

        const acceptDuringLeave = options.acceptEscapeDuringChildLeave === true
        if (!native || acceptDuringLeave) {
            cleanups.push(
                onEscapeKey((event) => {
                    if (event.defaultPrevented || topModalDialog(acceptDuringLeave) !== dialog) return
                    // The browser delivers a native dialog's own Escape through cancel.
                    if (native && topModalDialog() === dialog && !event.repeat) return
                    event.preventDefault()
                    event.stopPropagation()
                    if (!acceptDuringLeave || !event.repeat) options.onCancel?.()
                }),
            )
        }

        if (native) {
            const cancel = (event: Event) => {
                event.preventDefault()
                options.onCancel?.()
            }
            dialog.addEventListener('cancel', cancel)
            cleanups.push(() => dialog.removeEventListener('cancel', cancel))
            ;(dialog as HTMLDialogElement).showModal()
            return
        }

        // Inert only siblings along the ancestry, never an ancestor containing the dialog.
        for (let current: HTMLElement | null = dialog; current?.parentElement; current = current.parentElement) {
            for (const sibling of Array.from(current.parentElement.children)) {
                if (sibling !== current && sibling instanceof HTMLElement) cleanups.push(markInert(sibling))
            }
            if (current.parentElement === dialog.ownerDocument.body) break
        }
        cleanups.push(createFocusTrap(panel, { preferAutofocus: options.preferAutofocus, returnFocus: false }))
    }

    function mountNonModal(dialog: HTMLElement, panel: HTMLElement) {
        const keydown = (event: KeyboardEvent) => {
            if (event.key !== 'Escape' || event.defaultPrevented) return
            // A nested modal handles Escape later, on the document or through a native cancel event.
            const topModal = topModalDialog(options.acceptEscapeDuringChildLeave)
            const nearestDialog = event.composedPath().find((target) => target === dialog || target === topModal)
            if (nearestDialog !== dialog) return
            event.preventDefault()
            event.stopPropagation()
            if (!options.acceptEscapeDuringChildLeave || !event.repeat) options.onCancel?.()
        }
        dialog.addEventListener('keydown', keydown)
        cleanups.push(() => dialog.removeEventListener('keydown', keydown))

        if (native) {
            ;(dialog as HTMLDialogElement).show()
            return
        }

        const frame = requestAnimationFrame(() => focusInitialElement(panel, options.preferAutofocus))
        cleanups.push(() => cancelAnimationFrame(frame))
    }

    function mount() {
        const dialog = options.dialog()
        const panel = options.panel()
        if (!open || !dialog || !panel) return
        cleanup()
        modal = options.modal !== false
        mounted = {
            element: dialog,
            previousFocus: dialog.ownerDocument.activeElement as HTMLElement | null,
            caretField: native && modal && options.restoreInputCaret ? focusedTextField(dialog) : null,
            restoreFocus: !native,
            get closing() {
                return closing
            },
        }

        if (modal) {
            modalDialogs.push(mounted)
            mountModal(dialog, panel)
        } else {
            mountNonModal(dialog, panel)
        }

        const release = options.onMount?.({ dialog, panel, native, modal })
        if (release) cleanups.push(release)
        void options.transition?.(true)
    }

    return {
        native,
        get isOpen() {
            return open
        },
        open: show,
        close,
        mount,
        cleanup,
    }
}
