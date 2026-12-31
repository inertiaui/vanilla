import { generateId } from '../helpers'
import { isRightToLeft } from '../rtl'
import { captureStyleProperty, removeStyleProperty, restoreStyleProperty, setStyleProperty } from './style'
import type { Placement, StoredStyleProperty } from './types'

const ANCHOR_CLASS_PREFIX = 'iui-anchor-'

let _supportsAnchor: boolean | null = null
let _supportsAnchorFlip: boolean | null = null
let _supportsTopLayerAnchor: boolean | null = null
let _supportsTopLayerAnchorSizing: boolean | null = null
let _isWebKit: boolean | null = null

export function supportsAnchorPositioning(): boolean {
    if (_supportsAnchor === null) {
        _supportsAnchor =
            typeof CSS !== 'undefined' &&
            typeof CSS.supports === 'function' &&
            CSS.supports('anchor-name', '--a') &&
            CSS.supports('position-anchor', '--a') &&
            CSS.supports('top', 'anchor(bottom)')
    }
    return _supportsAnchor
}

export function supportsTopLayerAnchorPositioning(): boolean {
    if (_supportsTopLayerAnchor === null) {
        _supportsTopLayerAnchor =
            supportsAnchorPositioning() && CSS.supports('width', 'anchor-size(width)') && !isWebKit()
    }

    return _supportsTopLayerAnchor
}

function isWebKit(): boolean {
    if (_isWebKit === null) {
        _isWebKit =
            typeof CSS !== 'undefined' &&
            typeof CSS.supports === 'function' &&
            CSS.supports('-webkit-backdrop-filter', 'none')
    }

    return _isWebKit
}

export function supportsAnchorFlip(): boolean {
    if (_supportsAnchorFlip === null) {
        _supportsAnchorFlip =
            supportsAnchorPositioning() &&
            (CSS.supports('position-try-fallbacks', 'flip-block') || CSS.supports('position-try', 'flip-block'))
    }

    return _supportsAnchorFlip
}

export function supportsTopLayerAnchorSizing(): boolean {
    if (_supportsTopLayerAnchorSizing === null) {
        _supportsTopLayerAnchorSizing =
            supportsTopLayerAnchorPositioning() &&
            CSS.supports('height', 'max-content') &&
            CSS.supports('max-height', 'stretch')
    }

    return _supportsTopLayerAnchorSizing
}

// CSS Anchor Positioning approach
let anchorSheet: CSSStyleSheet | undefined
const anchorRules = new WeakMap<
    HTMLElement,
    { reference: HTMLElement; source: string; rule: CSSStyleRule; cssText: string }
>()

type ReferenceAnchors = {
    original: StoredStyleProperty
    written: StoredStyleProperty
    names: Set<string>
}
const referenceAnchors = new WeakMap<HTMLElement, ReferenceAnchors>()
const anchorOwners = new WeakMap<HTMLElement, { reference: HTMLElement; className: string }>()

function anchorNames(value: string): string[] {
    return value
        .split(',')
        .map((name) => name.trim())
        .filter((name) => name.startsWith('--'))
}

function syncReferenceAnchors(reference: HTMLElement, state: ReferenceAnchors): StoredStyleProperty {
    const current = captureStyleProperty(reference.style, 'anchor-name')
    if (current.value !== state.written.value || current.priority !== state.written.priority) {
        // Consumer edits made while panels are open must survive the final release.
        state.original = {
            value:
                anchorNames(current.value)
                    .filter((name) => !state.names.has(name))
                    .join(', ') || (current.value === 'none' ? 'none' : ''),
            priority: current.priority,
        }
    }
    return current
}

function acquireReferenceAnchor(reference: HTMLElement, floating: HTMLElement): string {
    const owner = anchorOwners.get(floating)
    const canReuse = owner?.reference === reference && floating.classList.contains(owner.className)
    if (!canReuse) detachAnchorPositioning(reference, floating)
    const className = canReuse ? owner.className : generateId(ANCHOR_CLASS_PREFIX)
    const name = `--${className}`
    let state = referenceAnchors.get(reference)
    if (!state) {
        const original = captureStyleProperty(reference.style, 'anchor-name')
        state = { original, written: original, names: new Set() }
        referenceAnchors.set(reference, state)
    }
    const current = syncReferenceAnchors(reference, state)
    const names = anchorNames(current.value || getComputedStyle(reference).getPropertyValue('anchor-name'))
    if (!names.includes(name)) {
        names.push(name)
        reference.style.setProperty('anchor-name', names.join(', '), current.priority)
    }
    state.names.add(name)
    state.written = captureStyleProperty(reference.style, 'anchor-name')
    anchorOwners.set(floating, { reference, className })
    return className
}

function releaseReferenceAnchor(floating: HTMLElement): void {
    const owner = anchorOwners.get(floating)
    if (!owner) return
    const { reference, className } = owner
    const state = referenceAnchors.get(reference)!
    const current = syncReferenceAnchors(reference, state)
    const name = `--${className}`
    state.names.delete(name)
    if (state.names.size === 0) {
        restoreStyleProperty(reference.style, 'anchor-name', state.original)
        referenceAnchors.delete(reference)
    } else {
        const names = anchorNames(current.value).filter((entry) => entry !== name)
        reference.style.setProperty('anchor-name', names.join(', '), current.priority)
        state.written = captureStyleProperty(reference.style, 'anchor-name')
    }
    anchorOwners.delete(floating)
}

function ensureAnchorStylesheet(): CSSStyleSheet {
    // A Content-Security-Policy without 'unsafe-inline' blocks an inline <style> element,
    // but not a constructed stylesheet. Adopt it again if the page replaced the list.
    anchorSheet ??= new CSSStyleSheet()
    if (!document.adoptedStyleSheets.includes(anchorSheet)) {
        document.adoptedStyleSheets = [...document.adoptedStyleSheets, anchorSheet]
    }
    return anchorSheet
}

export function findAnchorClass(element: HTMLElement): string | undefined {
    return Array.from(element.classList).find((c) => c.startsWith(ANCHOR_CLASS_PREFIX))
}

function removeAnchorRule(className: string): void {
    if (!anchorSheet) return

    for (let i = 0; i < anchorSheet.cssRules.length; i++) {
        const rule = anchorSheet.cssRules[i] as CSSStyleRule
        if (rule.selectorText === `.${className}`) {
            anchorSheet.deleteRule(i)
            return
        }
    }
}

function updateAnchorRule(
    reference: HTMLElement,
    floating: HTMLElement,
    className: string,
    source: string,
    sheet: CSSStyleSheet,
): void {
    const cached = anchorRules.get(floating)
    // Rewriting an unchanged stylesheet rule invalidates styles across the page.
    // Check the actual CSSOM as well, so edits, deletion and stylesheet replacement
    // cannot leave an apparently reusable but stale rule behind.
    if (
        !cached ||
        cached.reference !== reference ||
        cached.source !== source ||
        cached.rule.cssText !== cached.cssText ||
        !Array.from(sheet.cssRules).includes(cached.rule)
    ) {
        removeAnchorRule(className)
        const index = sheet.insertRule(source, sheet.cssRules.length)
        const inserted = sheet.cssRules[index] as CSSStyleRule
        anchorRules.set(floating, { reference, source, rule: inserted, cssText: inserted.cssText })
    }
}

export function setupAnchorPositioning(
    reference: HTMLElement,
    floating: HTMLElement,
    placement: Placement,
    offset: number,
    flip: boolean,
): string {
    const className = acquireReferenceAnchor(reference, floating)
    const anchorName = `--${className}`

    setStyleProperty(floating.style, 'position-anchor', anchorName)
    removeStyleProperty(floating.style, 'inset')
    setStyleProperty(floating.style, 'position', 'fixed')

    const sheet = ensureAnchorStylesheet()

    const positionRules = getAnchorPositionRules(placement, offset, isRightToLeft(reference))
    let tryFallback = ''

    if (flip) {
        tryFallback = `position-try-fallbacks: flip-block, flip-inline; position-try: flip-block, flip-inline;`
    }

    const rule = `.${className} { ${positionRules} ${tryFallback} }`
    updateAnchorRule(reference, floating, className, rule, sheet)

    if (!floating.classList.contains(className)) floating.classList.add(className)

    return className
}

export function cleanupAnchorPositioning(reference: HTMLElement, floating: HTMLElement, className: string) {
    anchorRules.delete(floating)
    releaseReferenceAnchor(floating)
    removeStyleProperty(floating.style, 'position-anchor')
    floating.style.position = ''
    floating.classList.remove(className)

    removeAnchorRule(className)
}

export function detachAnchorPositioning(reference: HTMLElement, floating: HTMLElement): void {
    anchorRules.delete(floating)
    releaseReferenceAnchor(floating)
    floating.style.removeProperty('position-anchor')

    for (const className of Array.from(floating.classList)) {
        if (className.startsWith(ANCHOR_CLASS_PREFIX)) {
            floating.classList.remove(className)
            removeAnchorRule(className)
        }
    }
}

function getAnchorPositionRules(placement: Placement, offset: number, rtl: boolean): string {
    const [side, alignment] = placement.split('-') as [string, string | undefined]
    let positionRules = ''

    switch (side) {
        case 'bottom':
            positionRules += `top: anchor(bottom);`
            positionRules += `margin-top: ${offset}px;`
            break
        case 'top':
            positionRules += `bottom: anchor(top);`
            positionRules += `margin-bottom: ${offset}px;`
            break
        case 'left':
            positionRules += `right: anchor(left);`
            positionRules += `margin-right: ${offset}px;`
            break
        case 'right':
            positionRules += `left: anchor(right);`
            positionRules += `margin-left: ${offset}px;`
            break
    }

    if (side === 'bottom' || side === 'top') {
        switch (alignment) {
            // Start and end follow the reference's writing direction.
            case 'start':
                positionRules += rtl ? `right: anchor(right);` : `left: anchor(left);`
                break
            case 'end':
                positionRules += rtl ? `left: anchor(left);` : `right: anchor(right);`
                break
            default:
                positionRules += `left: anchor(center); translate: -50% 0;`
                break
        }
    } else {
        switch (alignment) {
            case 'start':
                positionRules += `top: anchor(top);`
                break
            case 'end':
                positionRules += `bottom: anchor(bottom);`
                break
            default:
                positionRules += `top: anchor(center); translate: 0 -50%;`
                break
        }
    }

    return positionRules
}

function getTopLayerAnchorSizingRules(placement: Placement, viewportMargin: number): string {
    const [side] = placement.split('-')

    if (side === 'bottom') {
        return `bottom: ${viewportMargin}px; height: max-content; max-height: stretch;`
    }

    if (side === 'top') {
        return `top: ${viewportMargin}px; height: max-content; max-height: stretch; align-self: end;`
    }

    return ''
}

export function setupTopLayerAnchorPositioning(
    reference: HTMLElement,
    floating: HTMLElement,
    placement: Placement,
    offset: number,
    flip: boolean,
    matchReferenceWidth: boolean,
    maxWidth: number,
    viewportMargin: number,
    stretchToAvailableHeight: boolean,
): string {
    const className = acquireReferenceAnchor(reference, floating)
    const anchorName = `--${className}`
    const sheet = ensureAnchorStylesheet()

    setStyleProperty(floating.style, 'position-anchor', anchorName)

    removeStyleProperty(floating.style, 'inset')
    removeStyleProperty(floating.style, 'top')
    removeStyleProperty(floating.style, 'right')
    removeStyleProperty(floating.style, 'bottom')
    removeStyleProperty(floating.style, 'left')
    removeStyleProperty(floating.style, 'margin')
    setStyleProperty(floating.style, 'position', 'fixed')
    if (stretchToAvailableHeight) {
        setStyleProperty(floating.style, 'height', 'max-content')
        removeStyleProperty(floating.style, 'max-height')
    } else {
        removeStyleProperty(floating.style, 'height')
    }
    if (matchReferenceWidth) {
        setStyleProperty(floating.style, 'width', `min(anchor-size(width), ${maxWidth}px)`)
    }

    const positionRules = getAnchorPositionRules(placement, offset, isRightToLeft(reference))
    const tryFallbackRules = flip
        ? 'position-try-fallbacks: flip-block, flip-inline; position-try: flip-block, flip-inline;'
        : ''
    const sizeRules = matchReferenceWidth ? `width: min(anchor-size(width), ${maxWidth}px);` : ''
    const heightRules = stretchToAvailableHeight ? getTopLayerAnchorSizingRules(placement, viewportMargin) : ''
    const rule = `.${className} { position: fixed; inset: auto; margin: 0; ${positionRules} ${tryFallbackRules} ${sizeRules} ${heightRules} }`

    updateAnchorRule(reference, floating, className, rule, sheet)
    if (!floating.classList.contains(className)) floating.classList.add(className)

    return className
}
