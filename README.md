# Inertia UI Vanilla

[![npm version](https://img.shields.io/npm/v/@inertiaui/vanilla)](https://www.npmjs.com/package/@inertiaui/vanilla)

A lightweight vanilla TypeScript library providing UI utilities for dialogs, animations, focus management, menu/listbox navigation, click outside detection, floating and native popover positioning, reorder interactions, color parsing, debounce helpers, and common helper functions. Framework-agnostic and designed to integrate seamlessly with Vue, React, or any JavaScript application.

This package is part of the [Inertia UI](https://inertiaui.com) suite. Check out our other packages:

- **[Inertia Modal](https://inertiaui.com/inertia-modal/docs/)**: Turn any Laravel route into a modal or slideover with a single component. No backend changes needed, with support for nested/stacked modals and inter-modal communication. Works with Vue and React.
- **[Inertia Table](https://inertiaui.com/inertia-table)**: The most complete data table package for Laravel and Inertia.js. Sorting, searching, and filtering across relationships, bulk actions, CSV/Excel/PDF exports, sticky headers, and much more. Works with Vue and React.
- **[Inertia Forms](https://inertiaui.com/inertia-forms)**: Define forms in Laravel and render them with a single Vue or React component. Includes validation, file uploads, conditional fields, and multi-step flows.

[![Inertia UI](https://inertiaui.com/visit-card.jpg)](https://inertiaui.com)

## Installation

```bash
npm install @inertiaui/vanilla
```

## Table of Contents

- [Scroll Locking](#scroll-locking)
- [Focus Management](#focus-management)
- [Keyboard Events](#keyboard-events)
- [Click Outside](#click-outside)
- [Visibility](#visibility)
- [Menu Navigation](#menu-navigation)
- [Listbox Helpers](#listbox-helpers)
- [Reorder](#reorder)
- [Pointer Drag](#pointer-drag)
- [Swipe to Dismiss](#swipe-to-dismiss)
- [Positioning](#positioning)
- [Native Popovers](#native-popovers)
- [Tooltip Controllers](#tooltip-controllers)
- [Dialog Controllers](#dialog-controllers)
- [Inline styles](#inline-styles)
- [CSS Variable Inheritance](#css-variable-inheritance)
- [Accessibility](#accessibility)
- [Animation](#animation)
- [Dark Mode Detection](#dark-mode-detection)
- [Media Queries](#media-queries)
- [RTL Support](#rtl-support)
- [Debounce](#debounce)
- [Color](#color)
- [Helpers](#helpers)
  - [generateId](#generateid)
  - [blank](#blank)
  - [onceChildrenRendered](#oncechildrenrendered)
  - [Object Filtering](#object-filtering)
  - [String Utilities](#string-utilities)
  - [URL Utilities](#url-utilities)

## Scroll Locking

The `lockScroll` function prevents body scroll while dialogs or modals are open, with reference counting support for nested dialogs.

### Basic Usage

```typescript
import { lockScroll } from '@inertiaui/vanilla'

const unlock = lockScroll()

// Later, unlock
unlock()
```

The function:

- Sets `document.body.style.overflow` to `'hidden'`
- Reserves the scrollbar gutter by default and falls back to body padding in browsers without `scrollbar-gutter` support
- Returns a cleanup function that can only unlock once

### Reference Counting

The first call chooses the scrollbar behavior. Nested locks keep that behavior until the last lock releases:

```typescript
import { lockScroll } from '@inertiaui/vanilla'

const unlock1 = lockScroll()
const unlock2 = lockScroll()

// Body is locked

unlock1()
// Body is still locked (one reference remaining)

unlock2()
// Body scroll is restored
```

### Idempotent Unlock

Each cleanup function can only unlock once, preventing accidental double-unlocking:

```typescript
const unlock = lockScroll()
unlock() // Decrements count
unlock() // No effect
unlock() // No effect
```

### Fixed Elements

To let a fixed backdrop cover the space normally occupied by the scrollbar, pass `fullWidthBackdrop: true`:

```typescript
const unlock = lockScroll({ fullWidthBackdrop: true })
```

The lock keeps the page content in place. A gutter reserved by the page itself with `scrollbar-gutter: stable` stays in place. Other fixed elements still follow the viewport. On pages with a right-hand scrollbar, you may use `--iui-scroll-lock-gap` to keep a fixed header or button aligned with the content:

```css
.site-header {
    position: fixed;
    top: 0;
    left: 0;
    right: 0;
    padding-right: calc(1rem + var(--iui-scroll-lock-gap, 0px));
}

.help-button {
    position: fixed;
    right: calc(1rem + var(--iui-scroll-lock-gap, 0px));
    bottom: 1rem;
}
```

The lock sets the property on `<html>` only while it compensates for a removed scrollbar. Keep the `0px` fallback for unlocked pages. Full-width backdrops don't need an offset.

## Focus Management

Focus management utilities help create accessible dialogs by trapping focus and managing focusable elements.

### createFocusTrap

Creates a focus trap within a container element.

```typescript
import { createFocusTrap } from '@inertiaui/vanilla'

const cleanup = createFocusTrap(dialogElement)

// Later, remove the focus trap
cleanup()
```

#### Options

| Option | Type | Default | Description |
|--------|------|---------|-------------|
| `initialFocus` | `boolean` | `true` | Move focus into the container on the next frame |
| `initialFocusElement` | `HTMLElement \| null` | `null` | Specific element to focus initially |
| `preferAutofocus` | `boolean` | `false` | Keep focus on an already focused descendant, otherwise prefer a focusable `[autofocus]` element |
| `returnFocus` | `boolean` | `true` | Return focus to previous element on cleanup |

#### Behavior

The focus trap:

- Listens for Tab key and wraps focus at container boundaries
- Prevents focus from leaving the container via Tab or Shift+Tab
- Catches focus that escapes (e.g., via mouse click outside)
- Focuses the first focusable element by default. An explicit `initialFocusElement` inside the container takes precedence, even with `preferAutofocus` enabled.
- Optionally returns focus to the previously focused element on cleanup
- Supports nesting: when multiple traps are active, only the most recently created trap receives focus. Cleaning up the inner trap restores the outer trap.

```typescript
const container = document.getElementById('dialog')!
const submitButton = document.getElementById('submit')

const cleanup = createFocusTrap(container, {
    initialFocusElement: submitButton, // Focus submit button instead of first element
})
```

#### Focusable Elements

The focus trap recognizes these elements as focusable:

- `a[href]`
- `button:not([disabled])`
- `textarea:not([disabled])`
- `input:not([disabled])`
- `select:not([disabled])`
- `[tabindex]:not([tabindex="-1"])`

Elements with `aria-hidden="true"` are excluded. (Elements with `disabled` are already filtered by the selectors above.)

### focusFirstEnabledElement

Focuses the first non-disabled element in a list of candidates. Nullish values are ignored, and the function returns whether anything was focused. An optional second argument accepts native `FocusOptions`, including `{ preventScroll: true }`.

```typescript
import { focusFirstEnabledElement } from '@inertiaui/vanilla'

const focused = focusFirstEnabledElement([
    document.getElementById('primary') as HTMLButtonElement | null,
    document.getElementById('fallback') as HTMLButtonElement | null,
])

// true when an enabled element was focused
```

### focusWhenReady

`focusWhenReady(target, options)` focuses an element on the next frame, after the current update has rendered. This is useful for moving the focus to a control that a framework re-renders, or that a closing dialog still holds. A disabled element is tried again on every frame until it is enabled, including controls disabled through a parent `fieldset`, and nothing is focused once the element left the document. The function returns a callback that cancels the pending attempt.

```typescript
import { focusWhenReady } from '@inertiaui/vanilla'

removeFilter(filter)

const cancel = focusWhenReady(addFilterButton, { preventScroll: true })
```

You may pass a function to find the element again on every attempt, and a `when` callback to stop without focusing, such as when the user already moved the focus elsewhere. The other options are passed to `focus()`:

```typescript
focusWhenReady(() => table.querySelector<HTMLElement>(`[data-row="${key}"] button`), {
    preventScroll: true,
    when: () => table.contains(document.activeElement) || document.activeElement === document.body,
})
```

### getAdjacentItem

`getAdjacentItem(items, item)` returns the item after `item`, or the one before it when `item` is the last. Use it to pick the element that receives the focus before the focused one is removed:

```typescript
import { getAdjacentItem, MENU_ITEM_SELECTOR } from '@inertiaui/vanilla'

const items = Array.from(menu.querySelectorAll<HTMLElement>(MENU_ITEM_SELECTOR))

getAdjacentItem(items, removedItem)?.focus()
```

## Keyboard Events

### onEscapeKey

Registers an Escape key handler.

```typescript
import { onEscapeKey } from '@inertiaui/vanilla'

const cleanup = onEscapeKey((event) => {
    console.log('Escape pressed!')
})

// Later, remove the handler
cleanup()
```

#### Options

| Option | Type | Default | Description |
|--------|------|---------|-------------|
| `preventDefault` | `boolean` | `false` | Call `event.preventDefault()` |
| `stopPropagation` | `boolean` | `false` | Call `event.stopPropagation()` |

```typescript
const cleanup = onEscapeKey(handleEscape, {
    preventDefault: true,
    stopPropagation: true,
})
```

### Cleanup Pattern

The cleanup function pattern integrates well with framework lifecycle hooks:

```typescript
// Vue (<script setup>)
const cleanup = onEscapeKey(closeDialog)
onUnmounted(() => cleanup())

// React
useEffect(() => {
    return onEscapeKey(closeDialog)
}, [])
```

## Click Outside

The `onClickOutside` function detects clicks outside one or more elements and calls a callback. Useful for closing dropdowns, popovers, and modals when the user clicks elsewhere.

### Basic Usage

```typescript
import { onClickOutside } from '@inertiaui/vanilla'

const cleanup = onClickOutside(dropdownElement, (event) => {
    closeDropdown()
})

// Later, remove the listener
cleanup()
```

### Multiple Elements

Pass an array of elements to ignore clicks inside any of them:

```typescript
const cleanup = onClickOutside([triggerButton, dropdownPanel], () => {
    closeDropdown()
})
```

### Portal Support

Clicks inside elements with the `data-inertiaui-portal` attribute (or their descendants) are automatically ignored. This prevents portalled content like dropdown menus from being considered "outside":

```html
<div data-inertiaui-portal>
    <!-- Clicks here won't trigger the callback -->
</div>
```

### Same-Tick Protection

The listener registration is deferred by one tick, so the click that triggered the element to open won't immediately close it:

```typescript
openButton.addEventListener('click', () => {
    dropdown.hidden = false
    // The click on openButton won't trigger the outside handler
    onClickOutside(dropdown, () => { dropdown.hidden = true })
})
```

## Visibility

`observeVisibility(element, callback, options)` reports whether an element is visible in a scroll container or the viewport. The callback receives `true` or `false` and the `IntersectionObserverEntry`: once when observing starts, and again whenever the visibility changes.

```ts
import { observeVisibility } from '@inertiaui/vanilla'

const visibility = observeVisibility(
    sentinel,
    (visible) => {
        if (visible) {
            loadNextPage()
        }
    },
    { root: list, rootMargin: '200px' },
)

// Later, stop observing
visibility.cleanup()
```

| Option | Type | Default | Description |
|--------|------|---------|-------------|
| `root` | `Element \| Document \| null` | `null` | The scroll container the element must be visible in. `null` uses the viewport |
| `rootMargin` | `string` | `'0px'` | Grow or shrink the root's box before checking, such as `'200px'` to report the element early |
| `threshold` | `number \| number[]` | `0` | Passed to the `IntersectionObserver` |
| `once` | `boolean` | `false` | Stop observing once the element is visible for the first time |

An observer only reports changes, so a sentinel that stays visible while new rows render above it is not reported again. You may call `recheck()` after such an update to report the current visibility on the next frame:

```ts
await appendRows(page)

visibility.recheck()
```

Without `IntersectionObserver` support, such as during server-side rendering, the callback is never called.

## Menu Navigation

The `createMenuNavigation` function adds keyboard navigation to menu containers, implementing the [WAI-ARIA Menu Pattern](https://www.w3.org/WAI/ARIA/apg/patterns/menu/). It supports arrow key navigation, roving tabindex, type-ahead search, and item activation.

### Basic Usage

```typescript
import { createMenuNavigation } from '@inertiaui/vanilla'

const cleanup = createMenuNavigation(menuElement)

// Later, remove navigation
cleanup()
```

### Options

| Option | Type | Default | Description |
|--------|------|---------|-------------|
| `itemSelector` | `string` | `'[role="menuitem"]:not([disabled]):not([aria-disabled="true"])'` | CSS selector for menu items |
| `orientation` | `'vertical' \| 'horizontal'` | `'vertical'` | Arrow key direction |
| `loop` | `boolean` | `true` | Wrap focus from last to first item |
| `typeAhead` | `boolean` | `true` | Enable type-ahead character search |
| `initialFocus` | `'first' \| 'last'` | `'first'` | Initial enabled item to focus and give the active tab stop |
| `onActivate` | `(item: HTMLElement) => void` | `undefined` | Called when an item is activated via Enter or Space |

### Keyboard Support

| Key | Action |
|-----|--------|
| `ArrowDown` / `ArrowRight` | Focus next item (depending on orientation) |
| `ArrowUp` / `ArrowLeft` | Focus previous item (depending on orientation) |
| `Home` | Focus first item |
| `End` | Focus last item |
| `Enter` / `Space` | Activate (click) the focused item |
| Any character | Type-ahead: focus the first item whose text starts with the typed characters |

### Roving Tabindex

The focused item receives `tabindex="0"` while all other items receive `tabindex="-1"`. This allows the menu to participate in the page's tab order with a single tab stop:

```typescript
const cleanup = createMenuNavigation(menuElement)

// First item has tabindex="0", rest have tabindex="-1"
// Arrow keys move focus and update tabindex accordingly
```

### Horizontal Menus

For horizontal menus like toolbars, use `orientation: 'horizontal'`:

```typescript
const cleanup = createMenuNavigation(toolbar, {
    orientation: 'horizontal',
})
// ArrowRight/ArrowLeft navigate instead of ArrowDown/ArrowUp
```

### Custom Item Selector

Use a custom selector for non-standard menu structures:

```typescript
const cleanup = createMenuNavigation(container, {
    itemSelector: '.menu-item:not(.disabled)',
})
```

The default selector is exported as `MENU_ITEM_SELECTOR`, which matches the `menuitem` elements that are neither `disabled` nor `aria-disabled="true"`.

### Full Example

```typescript
import { createMenuNavigation, onClickOutside, onEscapeKey } from '@inertiaui/vanilla'

function openMenu(menuElement: HTMLElement) {
    menuElement.hidden = false

    const cleanups = [
        createMenuNavigation(menuElement, {
            onActivate: (item) => {
                handleMenuAction(item.dataset.action!)
                closeMenu()
            },
        }),
        onClickOutside(menuElement, closeMenu),
        onEscapeKey(closeMenu),
    ]

    function closeMenu() {
        cleanups.forEach((fn) => fn())
        menuElement.hidden = true
    }
}
```

## Listbox Helpers

Lower-level utilities for combobox/listbox-style controls.

### resolveListboxNavigation

Resolves common listbox navigation keys (`ArrowDown`, `ArrowUp`, `Home`, `End`) to a new active index.

```typescript
import { resolveListboxNavigation } from '@inertiaui/vanilla'

const result = resolveListboxNavigation({
    items,
    currentIndex,
    key: event.key,
    isItemDisabled: (item) => item.disabled,
})

if (result.handled) {
    event.preventDefault()
    currentIndex = result.index
}
```

### createFocusOutDismiss

Schedules dismissal when focus leaves a container. This is useful for comboboxes and popovers where blur should dismiss after the browser has moved focus.

```typescript
import { createFocusOutDismiss } from '@inertiaui/vanilla'

const focusOut = createFocusOutDismiss({
    container: () => popoverElement,
    onDismiss: closePopover,
    delay: 150,
    shouldIgnore: () => isPointerDownInsideScrollbar,
})

popoverElement.addEventListener('focusout', (event) => {
    focusOut.schedule(event)
})

// Call when opening to invalidate an old scheduled dismissal.
focusOut.markOpen()

// Later
focusOut.cleanup()
```

## Reorder

### createReorderableList

`createReorderableList` manages item registration, preview order, keyboard moves, pointer drags, and cleanup. Bounds and auto-scroll are optional. Your application controls rendering, announcements, focus, and animation.

```typescript
import {
	animateFromSnapshot,
	captureAnimationSnapshot,
	createReorderableList,
	REORDERABLE_LIST_HANDLE_ATTRIBUTE,
	type AnimationSnapshot,
} from '@inertiaui/vanilla'

let items = ['Apple', 'Banana', 'Cherry']
let animationSnapshot: AnimationSnapshot | null = null

const controller = createReorderableList({
	getItems: () => items,
	setItems: (nextItems) => {
		items = nextItems
		render()
	},
	getBounds: () => listElement.getBoundingClientRect(),
	autoScroll: true,
	onChange: () => render(),
	onBeforeReorder: (move, context) => {
		if (!context.alreadyPreviewed) {
			animationSnapshot = captureAnimationSnapshot(itemElements)
		}
	},
	onReorder: (move) => {
		animateFromSnapshot(animationSnapshot, itemElements)
		animationSnapshot = null
		announce(`Moved ${move.item}`)
	},
})

controller.setListElement(listElement)

items.forEach((_, index) => {
	controller.setItemElement(index, itemElements[index])
	handles[index].setAttribute(REORDERABLE_LIST_HANDLE_ATTRIBUTE, 'true')
	handles[index].addEventListener('pointerdown', (event) => controller.pointerDown(index, event))
})

moveUpButton.addEventListener('click', () => controller.moveItem(index, 'up'))
```

`getPreviewOrder()` and `getPreviewItems()` return the preview order during a pointer drag. The reorder callbacks receive `context.alreadyPreviewed`, which indicates whether the controller already reported the committed target through `onChange`.

#### Pointer activation

By default, a press on a handle starts a drag immediately. The controller prevents the browser's default action, attempts pointer capture, and calls `onChange`.

`activationDistance` delays the drag until the pointer travels the specified distance in CSS pixels. Below that distance, the press retains native click, focus, and scroll behavior. A release before activation does not call `onChange`.

`touchActivationDelay` starts the drag of a touch or pen press once it holds still for the specified number of milliseconds. A finger may drift up to 10 pixels while it holds. A press that moves further first, or that ends before the delay, keeps native scrolling and click behavior. Once the drag starts, the controller prevents the default action of `touchmove`, so moving the finger drags the item instead of scrolling the page. Mouse presses keep following `activationDistance`.

While a touch or pen press holds, `onChange` receives a state with a `holdingIndex`, so the item may show that the press is about to lift it. The controller calls `onChange` again once the drag starts or the hold ends, and neither state has a `holdingIndex`.

`suppressClickAfterDrag: true` blocks the next click after a drag ends. A new pointer press or key press clears the suppression before that interaction produces a click.

The following example combines delayed activation with click suppression:

```typescript
const controller = createReorderableList({
	getItems: () => columns,
	setItems: (nextColumns) => (columns = nextColumns),
	activationDistance: 4,
	suppressClickAfterDrag: true,
	onChange: (state) => {
		const pointer = controller.getPointer()

		if (state.draggedIndex !== null && pointer) {
			// Keep the dragged item under the pointer.
			translate(state.draggedIndex, pointer.position.clientX - pointer.origin.clientX)
		}
	},
})

window.addEventListener('keydown', (event) => {
	if (event.key === 'Escape') controller.cancel()
})
```

#### Pointer state and cancellation

`getPointer()` returns the press origin and the latest pointer position during an active drag. The method returns `null` before activation and while idle. The same object lasts for the drag, but each pointer move replaces its `position` property. A copy of the coordinates preserves an earlier position.

`cancel()` ends a pending press or an active drag without committing the move. Window focus loss also cancels the gesture. Cancellation of an active drag calls `onChange` with the idle state. The controller remains available for the next press.

`cleanup()` ends the gesture and removes listeners without calling `onChange`. A browser `pointercancel` ends the gesture without suppressing a later click. The canceled pointer does not generate a click.

#### Collision points

By default, the pointer position determines the insertion index. An item moves past a neighbor when the pointer crosses that neighbor's midpoint.

`getCollisionPoint(pointer, item)` supplies a different point for the insertion calculation. `item` contains the dragged item's bounds at drag start. The controller clamps the returned point to the bounding area of the measured items. A `null` result or nonfinite coordinates fall back to the pointer position.

The example uses the right edge when the item moves right and the left edge when the item moves left. A wide item can then pass a narrow neighbor before the pointer reaches that neighbor's midpoint:

```ts
const controller = createReorderableList({
	getItems: () => columns,
	setItems: (next) => (columns = next),
	getCollisionPoint: ({ origin, position }, item) => {
		const offset = position.clientX - origin.clientX

		return { clientX: (offset > 0 ? item.right : item.left) + offset, clientY: position.clientY }
	},
})
```

The last pointer move determines whether release commits the move. A pointer outside the reorder bounds cancels the drop, even if the collision point remains inside.

#### Writing direction

At drag start, the controller reads the list element's writing direction. Without a registered list element, the controller reads the first registered item's direction. Horizontal auto-scroll supports right-to-left containers, where the horizontal scroll position starts at zero and decreases as the content scrolls left.

#### Reorderable list options

| Option | Type | Default | Description |
|--------|------|---------|-------------|
| `getItems` | `() => readonly T[]` | Required | Current ordered items |
| `setItems` | `(items: T[]) => void` | `undefined` | Optional writer used by `moveItem` and pointer commits |
| `canReorder` | `() => boolean` | `true` | Guard before starting or committing a reorder |
| `getBounds` | `() => ReorderBounds \| null` | Registered list bounds | Optional outer active area |
| `autoScroll` | `boolean \| AutoScrollerOptions` | `false` | Edge auto-scroll while dragging |
| `activationDistance` | `number` | `0` | Pointer travel in CSS pixels before a press starts dragging |
| `touchActivationDelay` | `number` | `0` | Milliseconds a touch or pen press holds still before it starts dragging |
| `suppressClickAfterDrag` | `boolean` | `false` | Whether the controller suppresses the click after a pointer drag |
| `getCollisionPoint` | `(pointer, item) => ReorderPoint \| null` | Pointer position | Point used to calculate the insertion index during a drag |
| `onChange` | `(state) => void` | `undefined` | Called when pointer drag state changes |
| `onBeforeReorder` | `(move, context) => void` | `undefined` | Called before writing items or firing `onReorder` |
| `onReorder` | `(move, context) => void` | `undefined` | Called after a valid keyboard or pointer reorder |

#### Reorderable list controller

| Method | Description |
|--------|-------------|
| `setListElement(element)` | Sets the element used for default bounds and writing direction |
| `setItemElement(index, element)` | Registers an item element by index, or unregisters it when `element` is `null` or `undefined` |
| `getItemElements()` | Returns registered item elements in index order |
| `getPreviewOrder()` | Returns item indices in preview order |
| `getPreviewItems()` | Returns items with their source and visual indices in preview order |
| `moveItem(index, direction)` | Commits an `'up'` or `'down'` keyboard reorder |
| `pointerDown(index, event)` | Starts a pending press or an active drag from a handle's `pointerdown` event |
| `getPointer()` | Returns the origin and the latest position of an active drag, or `null` |
| `cancel()` | Ends a pending press or an active drag without committing the move |
| `cleanup()` | Ends pointer work and removes listeners without calling `onChange` |

### getReorderOffsets

`getReorderOffsets(rects, order, options?)` returns each item's offset along the layout axis after a reorder. `rects` contains item bounds in source order. `order` contains source indices in the new order. The returned offsets use source order.

The following example applies vertical offsets to preview an order:

```ts
import { getReorderOffsets } from '@inertiaui/vanilla'

const rects = items.map((item) => item.getBoundingClientRect())
const offsets = getReorderOffsets(rects, [2, 0, 1])

items.forEach((item, index) => (item.style.transform = `translateY(${offsets[index]}px)`))
```

`getReorderOffsets` supports one row or one column with items of different sizes. It does not support layouts that wrap onto several rows. Each measured gap remains between the same layout positions after a reorder.

The `gap` option replaces the measured gaps in both the source and destination layouts. An explicit gap accounts for boxes displaced by sticky positioning. With `gap: 0`, the calculation places items edge to edge.

The function returns zero offsets when `order` is unchanged or is not a permutation of the source indices.

| Option | Type | Default | Description |
|--------|------|---------|-------------|
| `axis` | `'x' \| 'y'` | `'y'` | Axis the items are laid out along |
| `reverse` | `boolean` | `false` | The items run toward the start of the axis, as in a right-to-left row |
| `gap` | `number` | Measured | Space between neighboring items |

### getScrollableAncestors

`getScrollableAncestors(element, axis?)` returns scrollable ancestors, nearest first, followed by the element's window. The traversal follows assigned slots and crosses shadow roots through their hosts. `axis` defaults to `'both'`. A value of `'x'` or `'y'` restricts the ancestors to those that scroll along that axis. The window remains the last entry.

The following example caches horizontal scroll containers until the drag ends:

```ts
import { createReorderableList, getScrollableAncestors, type AutoScrollContainer } from '@inertiaui/vanilla'

let containers: AutoScrollContainer[] | null = null

const controller = createReorderableList({
	getItems: () => columns,
	autoScroll: { axis: 'x', getScrollContainers: () => (containers ??= getScrollableAncestors(row, 'x')) },
	onChange: (state) => state.draggedIndex === null && (containers = null),
})
```

With auto-scroll enabled and no `getScrollContainers` callback, the controller discovers scrollable ancestors along both axes on each pointer move.

## Pointer Drag

`createPointerDrag(element, options)` follows a pointer from a press on the element until its release. The handle captures the pointer, so the drag keeps following it outside the element, and only the pointer that started the drag moves it. Presses with a secondary button or a non-primary pointer are ignored.

The `handle` option resolves the element a press drags, which lets one listener serve many handles. Every callback receives the drag state: the `handle`, the `pointerId`, the `origin` and latest `position` in client coordinates, the `delta` between them, whether the handle is written right to left (`rtl`), and the pointer `event`.

```ts
import { createPointerDrag } from '@inertiaui/vanilla'

let startWidth = 0

const drag = createPointerDrag(table, {
    handle: (event) => (event.target as Element).closest<HTMLElement>('[data-column-resize]'),
    capture: true,
    onStart(state) {
        state.event.stopPropagation()
        startWidth = state.handle.closest('th')!.getBoundingClientRect().width
    },
    onMove(state) {
        // Dragging toward the end of the row widens the column in both directions.
        resizeColumn(startWidth + state.delta.x * (state.rtl ? -1 : 1))
    },
    onEnd() {
        saveColumnWidths()
    },
})

// Later, cancel an active drag and stop listening
drag.cleanup()
```

| Option | Type | Default | Description |
|--------|------|---------|-------------|
| `handle` | `(event: PointerEvent) => HTMLElement \| null` | The element | Resolve the element a press drags, or return `null` to ignore the press |
| `capture` | `boolean` | `false` | Listen for presses in the capture phase, before handlers inside the element |
| `onStart` | `(state) => boolean \| void` | - | Called when a press starts a drag. Return `false` to ignore the press |
| `onMove` | `(state) => void` | - | Called for every move of the dragging pointer |
| `onEnd` | `(state, cancelled) => void` | - | Called once when the drag ends. `cancelled` is `true` for `pointercancel`, a lost pointer capture, `cancel()`, and `cleanup()` |

A press that starts a drag has its default action prevented, so it doesn't select text or start a native drag. The returned controller exposes `dragging`, `cancel()` to end the active drag as cancelled, and `cleanup()`.

## Swipe to Dismiss

`createSwipeDismiss(element, options)` lets the user swipe an element toward one of its edges to dismiss it, such as a bottom sheet, a drawer, or a toast. You move the element in `onMove` and decide what dismissing means in `onEnd`:

```ts
import { createSwipeDismiss } from '@inertiaui/vanilla'

const swipe = createSwipeDismiss(sheet, {
    edges: ['bottom'],
    pointerTypes: ['touch', 'pen'],
    onStart() {
        sheet.dataset.swiping = ''
    },
    onMove(state) {
        sheet.style.transform = `translateY(${state.offset}px)`
    },
    onEnd(state, dismiss) {
        delete sheet.dataset.swiping
        sheet.style.transform = ''

        if (dismiss) {
            closeSheet()
        }
    },
})

// Later, end an active swipe and stop listening
swipe.cleanup()
```

A press turns into a swipe once it moves 8 pixels toward one of the edges. It stays a scroll or a tap when it moves away from the edges or across more than along them, when the content under it can still scroll toward the edge, or when text in the element is selected. On touch, the first `touchmove` decides right away, since it's the last chance to keep the browser from scrolling, and the swipe cancels the touch moves from then on. Presses on form fields, media, sliders, and draggable elements never start a swipe.

Letting go dismisses when the swipe moved past a share of the element's size toward the edge, or when it flicked toward the edge from any distance. A flick back toward where it started never dismisses.

| Option | Type | Default | Description |
|--------|------|---------|-------------|
| `edges` | `SwipeEdge[] \| (event) => SwipeEdge[] \| null` | - | The edges a press may swipe toward: `top`, `right`, `bottom`, or `left`. Pass a function to decide when the press starts, and return `null` or an empty list to ignore it |
| `pointerTypes` | `string[]` | All | The pointer types that swipe. Leave out `mouse` to keep mouse drags selecting text |
| `ignore` | `string` | - | A selector for more elements a press never starts a swipe on |
| `size` | `(edge) => number` | The element's width or height | The size of the element toward the edge, read when the swipe starts |
| `threshold` | `number` | `0.3` | The share of its size a swipe moves before letting go dismisses |
| `velocity` | `number` | `0.5` | How fast a flick toward the edge dismisses from any distance, in pixels per millisecond |
| `onStart` | `(state) => boolean \| void` | - | Called when a press turns into a swipe. Return `false` to leave it to the browser |
| `onMove` | `(state) => void` | - | Called for every move of the swiping pointer |
| `onEnd` | `(state, dismiss) => void` | - | Called once when the swipe ends. `dismiss` is `false` for a short or slow release, `pointercancel`, a second finger, `cancel()`, and `cleanup()` |

Every callback receives the swipe state: the `target` the press started on, the `pointerId`, the `edge` it moves toward, the `origin` and `delta` in client coordinates, the `offset` toward the edge, which never goes below `0`, the element's `size` toward the edge, and the `velocity` toward the edge in pixels per millisecond. The returned controller exposes `swiping`, `cancel()` to end the active swipe without dismissing, and `cleanup()`.

Pass several edges to swipe toward whichever one the press moves to, such as `['left', 'right']` for a toast.

## Positioning

Utilities for positioning floating elements (dropdowns, tooltips, popovers) relative to a reference element. Uses [CSS Anchor Positioning](https://developer.mozilla.org/en-US/docs/Web/CSS/CSS_anchor_positioning) when supported, with an automatic JavaScript fallback.

### supportsAnchorPositioning

Check if the browser supports CSS Anchor Positioning:

```typescript
import { supportsAnchorPositioning } from '@inertiaui/vanilla'

if (supportsAnchorPositioning()) {
    // Browser handles positioning via CSS
} else {
    // JavaScript fallback is used
}
```

The result is cached after the first call.

### computePosition

Position a floating element relative to a reference element:

```typescript
import { computePosition } from '@inertiaui/vanilla'

const result = computePosition(referenceElement, floatingElement)
// { x: 100, y: 140, placement: 'bottom-start' }
```

The function applies positioning styles to the floating element automatically (`position: fixed` with `top` and `left` values). Without CSS anchors, an open native popover uses absolute positioning instead, so it scrolls with the document, just like [positionTopLayerPopover](#positiontoplayerpopover). The returned `x` and `y` are always viewport coordinates.

#### Options

| Option | Type | Default | Description |
|--------|------|---------|-------------|
| `placement` | `Placement` | `'bottom-start'` | Where to position the floating element |
| `offset` | `number` | `0` | Distance in pixels between reference and floating element |
| `flip` | `boolean` | `true` | Flip to opposite side when overflowing viewport |
| `autoSize` | `boolean` | `false` | Constrain the floating element to the available viewport space (sets `max-height` and `overflow-y: auto`) |
| `anchorPositioning` | `boolean` | `true` | Use CSS anchors when supported. Set to `false` to use numeric positioning. |

#### Placements

Twelve placement options are available, combining a side with an optional alignment:

| Side | Center | Start | End |
|------|--------|-------|-----|
| `top` | `top` | `top-start` | `top-end` |
| `bottom` | `bottom` | `bottom-start` | `bottom-end` |
| `left` | `left` | `left-start` | `left-end` |
| `right` | `right` | `right-start` | `right-end` |

The `start` and `end` alignments are RTL-aware for `top` and `bottom` placements.

#### Flip Behavior

When the floating element would overflow the viewport, it automatically flips to the opposite side:

```typescript
// If there's no room below, flips to top
const result = computePosition(reference, floating, {
    placement: 'bottom-start',
})
// result.placement may be 'top-start' if it flipped
```

Disable flipping to keep the element on the specified side:

```typescript
const result = computePosition(reference, floating, {
    placement: 'bottom-start',
    flip: false,
})
```

#### Viewport Clamping

The floating element is always clamped to stay within the viewport with a 4px margin, even after flipping.

#### Auto Sizing

Enable `autoSize` to cap the floating element's height to the space between its anchored edge and the viewport edge, adding a scrollbar when the content is taller. Useful for long menus that would otherwise overflow.

```typescript
computePosition(reference, floating, {
    placement: 'bottom-start',
    offset: 8,
    autoSize: true,
})
```

This sets `max-height` and `overflow-y: auto` on the floating element. Cap the height further via the `--iui-max-height` CSS variable (mirrors Headless UI's `--anchor-max-height`):

```css
.menu {
    --iui-max-height: 20rem;
}
```

### autoUpdate

Automatically reposition the floating element when the layout changes:

```typescript
import { computePosition, autoUpdate } from '@inertiaui/vanilla'

const cleanup = autoUpdate(referenceElement, floatingElement, () => {
    computePosition(referenceElement, floatingElement, {
        placement: 'bottom-start',
        offset: 8,
    })
})

// Later, stop updating
cleanup()
```

`autoUpdate` listens for:

- Window `resize` events
- Window `scroll` events (including nested scrollable containers)
- Size changes on both the reference and floating elements (via `ResizeObserver`)

Updates are batched using `requestAnimationFrame` to avoid layout thrashing.

### CSS Anchor Positioning

When the browser supports CSS Anchor Positioning, `computePosition` uses native CSS for positioning. This provides better performance and handles edge cases like scrolling and resizing without JavaScript recalculation. The `autoUpdate` cleanup function automatically removes CSS anchor styles when called.

The anchor rules live in a constructed stylesheet that the document adopts, so they also work under a Content Security Policy without `'unsafe-inline'` in `style-src`.

Use `supportsTopLayerAnchorPositioning()` to check whether the browser also supports anchor positioning/sizing for top-layer popovers:

```typescript
import { supportsTopLayerAnchorPositioning } from '@inertiaui/vanilla'

if (supportsTopLayerAnchorPositioning()) {
    // Native anchor positioning can be used for popover/top-layer content.
}
```

### positionTopLayerPopover

Position a native top-layer popover (`popover="manual"` or `popover="auto"`) relative to a reference element. This helper uses CSS Anchor Positioning when available and falls back to manual positioning.

Without CSS anchors, an open native popover uses absolute positioning so it scrolls with the document without waiting for a script update. A reference that is fixed or sticks to the viewport, or sits inside such an ancestor (including through a shadow DOM slot), keeps a fixed popover. A sticky element inside another scroll container, such as a pinned column of a table that scrolls sideways, moves with the page, so its popover scrolls with the document too. Panels outside the native top layer also keep fixed positioning. The returned `x` and `y` are always viewport coordinates.

```typescript
import { positionTopLayerPopover } from '@inertiaui/vanilla'

popover.showPopover()

const result = positionTopLayerPopover(button, popover, {
    placement: 'bottom-start',
    offset: 4,
    matchReferenceWidth: true,
    viewportMargin: 8,
})
```

#### Top-Layer Options

| Option | Type | Default | Description |
|--------|------|---------|-------------|
| `placement` | `Placement` | `'bottom-start'` | Preferred placement |
| `offset` | `number` | `4` | Distance from the reference |
| `flip` | `boolean` | `true` | Flip when the preferred side overflows |
| `matchReferenceWidth` | `boolean` | `false` | Set width to the reference width, clamped to viewport |
| `minWidth` | `number` | - | Set the narrowest width, clamped to viewport. Combined with `matchReferenceWidth`, the popover is as wide as the reference but never narrower than `minWidth` |
| `viewportMargin` | `number` | `8` | Space kept between the popover and viewport edge |
| `anchorPositioning` | `boolean` | `true` | Use CSS Anchor Positioning when supported |

The helper also sets safe overflow styles (`max-width`, `max-height`, `overflow`, and `overscroll-behavior`) so long top-layer menus scroll instead of overflowing the viewport.

When CSS Anchor Positioning is available but the rendered top-layer rectangle
still overflows the viewport, the helper automatically switches to the same
manual positioning fallback used when anchors are unavailable.

#### Rendered Side

The helper sets a `data-inertiaui-side` attribute on the popover to the side of the reference it renders on: `top`, `bottom`, `left`, or `right`. The side comes from the rendered position. With `autoUpdateTopLayerPopover`, the attribute follows CSS fallbacks during scrolling and content resizing without rerunning the positioning callback. You may use it to grow content away from the reference, such as an error message in a popover above its trigger:

```css
.popover[data-inertiaui-side='top'] {
    display: flex;
    flex-direction: column-reverse;
}
```

### autoUpdateTopLayerPopover

Like `autoUpdate`, but also listens to `visualViewport` scroll/resize events, which are important for top-layer popovers on mobile browsers.

While auto-updating, a flipped popover stays on that side as long as its content still fits there. Filtering a list down to fewer items therefore does not move it back to the preferred side. Cleanup resets the remembered placement, so the next open resolves it fresh.

```typescript
import { autoUpdateTopLayerPopover, positionTopLayerPopover } from '@inertiaui/vanilla'

const cleanup = autoUpdateTopLayerPopover(button, popover, () => {
    positionTopLayerPopover(button, popover, {
        placement: 'bottom-start',
        matchReferenceWidth: true,
    })
})

cleanup()
```

When only a manually positioned popover changes size, the update runs before the browser paints, so growing content stays on the positioned side of its reference. CSS-anchored popovers continue to use native positioning; scrolling and content resizing refresh their side attribute.

By default, the popover hides when its reference scrolls out of view, even if the popover holds focus. To keep it visible until focus leaves, you may pass `keepVisibleWhileFocused` as an auto-update option:

```typescript
const cleanup = autoUpdateTopLayerPopover(bell, inbox, updatePosition, { keepVisibleWhileFocused: true })
```

### Full Example

```typescript
import { computePosition, autoUpdate } from '@inertiaui/vanilla'

function setupTooltip(trigger: HTMLElement, tooltip: HTMLElement) {
    tooltip.style.display = 'block'

    const cleanup = autoUpdate(trigger, tooltip, () => {
        computePosition(trigger, tooltip, {
            placement: 'top',
            offset: 8,
        })
    })

    // Initial position
    computePosition(trigger, tooltip, {
        placement: 'top',
        offset: 8,
    })

    return cleanup
}
```

## Native Popovers

`supportsNativePopover()` returns whether the browser supports the [Popover API](https://developer.mozilla.org/en-US/docs/Web/API/Popover_API). The controllers below check it themselves, so you only need it to render a fallback, such as leaving out the `popover` attribute:

```typescript
import { supportsNativePopover } from '@inertiaui/vanilla'

panel.popover = supportsNativePopover() ? 'manual' : null
```

### Managed popovers and menus

`createPopoverController` composes the disclosure, positioning, dismissal, and menu helpers into a framework-independent lifecycle. It supports native auto popovers and a positioned fallback. The existing `createNativePopoverDisclosure` API below remains available for consumers that need to manage each step themselves.

```html
<button id="trigger" aria-haspopup="menu" aria-expanded="false" aria-controls="menu">Actions</button>
<div id="menu" role="menu" hidden>
    <button role="menuitem">Edit</button>
    <button role="menuitem">Archive</button>
</div>
```

```typescript
import { createPopoverController } from '@inertiaui/vanilla'

const trigger = document.querySelector<HTMLElement>('#trigger')!
const menu = document.querySelector<HTMLElement>('#menu')!
const controller = createPopoverController({
    reference: () => trigger,
    popover: () => menu,
    position: { placement: 'bottom-start', offset: 8 },
    menu: true,
    onOpenChange(open) {
        trigger.setAttribute('aria-expanded', String(open))
        menu.hidden = !open
        if (open) queueMicrotask(() => controller.mount())
    },
})

if (controller.native) menu.setAttribute('popover', 'auto')
trigger.addEventListener('pointerdown', controller.onPointerDown)
trigger.addEventListener('click', controller.toggle)
trigger.addEventListener('keydown', controller.onKeydown)
trigger.addEventListener('focusout', controller.onFocusOut)

// On disposal, also remove the four trigger listeners if the trigger remains in the DOM.
// The caller owns rendering and removing the panel.
controller.cleanup()
```

In Vue, call `mount()` after the open panel has rendered with `nextTick()`. In React, call it from a layout effect and return `cleanup()` from that effect. Cleanup preserves logical open state so an effect can safely clean up and remount. It hides the native panel and removes the controller's listeners, timers, positioning observers, menu navigation, and mount-hook resources. Use `close()` for a state change and a close notification.

Keep native panels in their original DOM ancestry: the browser places them in the top layer without losing CSS inheritance. Fallback panels need a suitable DOM container; inside a modal dialog, keep them within that dialog. The controller does not move elements, assign classes, copy theme tokens, or animate. Set the panel's `role`, trigger ARIA attributes, and `popover="auto"` when `native` is true. Without `menu: true`, callers choose initial panel focus through `onOpened`.

| Option | Description |
|--------|-------------|
| `reference`, `popover` | Getters returning the current elements or `null` while unmounted |
| `position` | `TopLayerPopoverPositionOptions`; getters can supply current placement and offset |
| `menu` | Enables menu navigation, ArrowDown/ArrowUp opening, and closing after a menu-item click |
| `onOpenChange(open)` | Updates the framework's rendering state |
| `onMount({ reference, popover, native })` | Applies consumer behavior after positioning; may return a cleanup function |
| `onOpened()` | Runs after the panel is mounted and its handlers are installed |
| `onClosed()` | Runs when explicitly closed or dismissed; cleanup alone does not call it |

The controller resolves top/bottom `start` and `end` placement against the reference element's computed direction, including local RTL scopes. It follows scrolling and resizing, constrains panels to the viewport, restores trigger focus on Escape, and preserves focus when the user moves to another control. Menu clicks finish bubbling before dismissal, allowing framework-delegated item handlers to run. ArrowUp opens at the last enabled item with a matching roving tab stop.

| Controller member | Description |
|-------------------|-------------|
| `native`, `isOpen` | Read-only native support and current logical open state |
| `open()`, `close(restoreFocus?)` | Change open state; `close()` normally restores focus only when focus is inside the panel or on the body |
| `toggle(event?)` | Toggles state; pass the click event together with the pointerdown handler to avoid reopening after native light dismissal |
| `mount()` | Attaches behavior after rendering the open panel |
| `cleanup()` | Detaches behavior without changing logical open state |
| `onPointerDown`, `onKeydown`, `onFocusOut` | Handlers to bind to the trigger |

Consumer-specific theme or animation behavior can live in `onMount`. Return its cleanup so it also runs when a panel is dismissed, unmounted, or remounted. Use `prefersReducedMotion()` before starting consumer animations.

### Low-level native disclosure

`createNativePopoverDisclosure` coordinates open state, native `showPopover()`/`hidePopover()`, top-layer positioning, auto-updates, toggle-event sync, and optional focus-out dismissal.

```typescript
import { createNativePopoverDisclosure } from '@inertiaui/vanilla'

const disclosure = createNativePopoverDisclosure({
    reference: () => button,
    popover: () => popover,
    position: {
        placement: 'bottom-start',
        offset: 4,
        matchReferenceWidth: true,
    },
    focusOut: {
        container: () => popover,
        onDismiss: () => disclosure.closePopover(),
    },
    onOpenChange: (open) => {
        button.setAttribute('aria-expanded', String(open))
    },
})

button.addEventListener('click', () => {
    disclosure.togglePopover(
        () => {
            disclosure.openPopover()
            disclosure.showPopover()
            disclosure.updatePosition()
            disclosure.startAutoUpdate()
        },
        () => {
            disclosure.closePopover()
        },
    )
})

popover.addEventListener('toggle', (event) => {
    disclosure.handlePopoverToggle(event)
})

popover.addEventListener('focusout', (event) => {
    disclosure.handleFocusOut(event)
})
```

### Controller Methods

| Method | Description |
|--------|-------------|
| `openPopover({ onBeforeOpen })` | Marks the controller open and cancels pending focus-out dismissal |
| `closePopover({ onClose, hide })` | Marks closed, optionally hides natively, and stops auto-updates |
| `togglePopover(open, close)` | Calls one of two callbacks based on current state |
| `showPopover()` / `hidePopover()` | Delegates to native popover methods |
| `handlePopoverToggle(event, { onClose })` | Syncs controller state when the browser closes the native popover |
| `handleFocusOut(event)` | Delegates to the configured focus-out dismiss controller |
| `updatePosition()` | Runs `positionTopLayerPopover` |
| `startAutoUpdate()` | Starts `autoUpdateTopLayerPopover` |
| `cleanupPopover()` | Cleans focus-out and positioning listeners |

## Tooltip Controllers

`createTooltipController(options)` coordinates hover and focus intent, delayed opening, positioning, Escape dismissal, and cleanup. It never moves focus. It keeps a tooltip open while either pointer or keyboard focus remains in its trigger, and ignores completion of an obsolete closing transition.

The default `position` is `{ placement: 'top', offset: 6, anchorPositioning: false }`. Tooltips use numeric positioning unless `position.anchorPositioning` is `true` and the browser supports CSS anchors.

```ts
import { createTooltipController } from '@inertiaui/vanilla'

const tooltip = createTooltipController({
    reference: () => triggerElement,
    tooltip: () => tooltipElement,
    enabled: () => Boolean(text),
    delay: () => delay,
    position: { placement: 'top', offset: 6 },
    onOpenChange: (open) => setVisible(open),
})
```

Bind `onMouseEnter`, `onMouseLeave`, `onFocusIn`, and `onFocusOut` to the trigger. After rendering the tooltip, call `mount()`. Call `cleanup()` before removing its DOM or disposing its owner; call `hide()` to dismiss it. `isOpen` and `native` are readonly values, not framework reactive state. Bridge changes through `onOpenChange`.

Render native tooltips with `popover="manual"` and `role="tooltip"`, ideally within the trigger's DOM ancestry. For fallback tooltips, choose the portal destination yourself (inside any surrounding modal) and supply appropriate positioning/stacking styles. CSS width limits are preserved. Supply a stable tooltip ID and connect the trigger's `aria-describedby` while visible.

Optional `onMount({ reference, popover, native })` can return a cleanup callback. `transition(visible)` can return a promise; hiding waits for it. The consumer owns animation styles, cancellation, and reduced-motion policy. `cleanup()` cancels delayed opening and removes mounted behavior while preserving logical open state, so a framework can replay `mount()` safely.

## Dialog Controllers

`createDialogController(options)` opens a modal dialog by default. It locks scrolling and uses `showModal()` where available. The div-based fallback traps focus and makes the surrounding page inert. Pass `native: false` to use the fallback even in browsers that support `<dialog>`.

```ts
import { createDialogController } from '@inertiaui/vanilla'

const dialog = createDialogController({
    dialog: () => dialogElement,
    panel: () => panelElement,
    onOpenChange: (open) => setVisible(open),
    onCancel: () => requestCancel(),
})

dialog.open()
// After rendering:
dialog.mount()
// Close and await any supplied transition:
await dialog.close()
```

Div-based dialogs focus the first focusable element by default. To keep focus on an already focused descendant or honor an `autofocus` attribute, pass `preferAutofocus: true`. Native dialogs leave initial focus to the browser.

In Chromium, an input or textarea may regain focus but ignore keystrokes after a click closes a native modal. To continue typing, set `restoreInputCaret: true` on the modal that closes. The controller restores the field's selection where supported. For inputs without a selection API, such as email and number inputs, it blurs and refocuses the field without scrolling.

For a field in a closed shadow root, mount the modal in that root. This option is off by default and doesn't apply to `contenteditable` elements.

To cover the scrollbar with a modal backdrop, pass `fullWidthBackdrop: true` to `createDialogController`. See [Fixed Elements](#fixed-elements) for fixed headers and buttons.

Render `<dialog>` when `dialog.native` is true. Otherwise, render a container with `role="dialog"`. Give modal fallback dialogs `aria-modal="true"` and a backdrop. Supply an accessible label in either case.

To leave the page interactive, pass `modal: false`. The controller reads this option on each mount. It uses `show()` for native dialogs and does not lock scrolling, trap focus, or make the page inert. Omit `aria-modal` and the blocking backdrop for non-modal dialogs.

Escape calls `onCancel`; your callback decides whether to close. A non-modal dialog handles Escape only while focus is inside it. A nested modal handles its own Escape first.

By default, the parent waits until the child modal finishes closing before handling Escape. To let a second Escape press dismiss the parent during the child's leave transition, set `acceptEscapeDuringChildLeave: true` on the parent. Holding the key does not forward a second press. Native `requestClose()` still calls `onCancel` on the dialog you address.

`transition(visible)` and `onMount({ dialog, panel, native, modal })` follow the same transition/cleanup contract as tooltips. Reopening during a closing transition keeps the dialog open. Call `cleanup()` before removing DOM or disposing the owner. It releases mounted behavior without changing logical `isOpen`, allowing framework effect replay. Call `close()` for an actual state change.

## Inline styles

`captureInlineStyles(element, properties)` records the inline values and `!important` priorities of the specified CSS properties. Property names use CSS syntax, such as `z-index`.

`restore()` restores all captured properties. `restore(properties)` restores only the captured properties in that list. Both methods leave other properties unchanged. If a captured property had no inline value, `restore` removes the property.

The following example restores `transform` before it restores the other captured properties:

```ts
import { captureInlineStyles } from '@inertiaui/vanilla'

const styles = captureInlineStyles(row, ['transform', 'z-index'])
row.style.zIndex = '10'
row.style.transform = 'translateY(40px)'

styles.restore(['transform'])
styles.restore()
```

## CSS Variable Inheritance

`inheritCssVariables(source, target, { filter, mediaQueries })` copies selected computed custom properties to a portal and returns a cleanup function. It watches ancestor class/style changes and the supplied media queries. Cleanup restores prior inline values and priorities when its own value is still present; consumer value overrides are preserved.

```ts
import { inheritCssVariables } from '@inertiaui/vanilla'

const cleanup = inheritCssVariables(trigger, portal, {
    filter: (name) => name.startsWith('--my-component-'),
    mediaQueries: ['(prefers-color-scheme: dark)'],
})
```

The helper is intentionally scoped to caller-selected variables. It does not observe stylesheet edits, arbitrary attribute selectors, or reparenting: remount it when the source ancestry changes. Native top-layer elements retain ordinary DOM inheritance and generally do not need this helper.

## Accessibility

Accessibility utilities for managing `aria-hidden` attributes with reference counting support, and for announcing messages to screen readers.

### markAriaHidden

Marks an element as `aria-hidden="true"` and returns a cleanup function.

```typescript
import { markAriaHidden } from '@inertiaui/vanilla'

const cleanup = markAriaHidden('#app')

// Later, restore
cleanup()
```

Accepts either an element or a CSS selector:

```typescript
// Using selector
const cleanup1 = markAriaHidden('#app')

// Using element
const element = document.getElementById('app')!
const cleanup2 = markAriaHidden(element)
```

### Reference Counting

Like scroll locking, `aria-hidden` management uses reference counting for nested dialogs:

```typescript
import { markAriaHidden } from '@inertiaui/vanilla'

const cleanup1 = markAriaHidden('#app')
const cleanup2 = markAriaHidden('#app')

// Element is aria-hidden="true"

cleanup1()
// Element is still aria-hidden="true" (one reference remaining)

cleanup2()
// Element's aria-hidden is restored to original value
```

### Original Value Preservation

The original `aria-hidden` value is preserved and restored:

```typescript
const element = document.getElementById('sidebar')!
element.setAttribute('aria-hidden', 'false')

const cleanup = markAriaHidden(element)
element.getAttribute('aria-hidden') // 'true'

cleanup()
element.getAttribute('aria-hidden') // 'false' (restored)
```

If the element had no `aria-hidden` attribute, the attribute is removed on cleanup:

```typescript
const element = document.getElementById('main')!
// No aria-hidden attribute

const cleanup = markAriaHidden(element)
element.getAttribute('aria-hidden') // 'true'

cleanup()
element.getAttribute('aria-hidden') // null (removed)
```

### markInert

Marks an element as inert and returns a cleanup function. Native `HTMLElement.inert` is used when available; older browsers fall back to `aria-hidden="true"`.

```typescript
import { markInert } from '@inertiaui/vanilla'

const cleanup = markInert('#app')

// Later, restore the original inert/aria-hidden state
cleanup()
```

Like `markAriaHidden`, this accepts either an element or selector and uses reference counting. Original `aria-hidden` and native `inert` values are restored after the final cleanup.

### Use with Dialogs

When a dialog opens, the main content should be marked as `aria-hidden` to prevent screen readers from reading background content:

```typescript
import { markInert, lockScroll, createFocusTrap, onEscapeKey } from '@inertiaui/vanilla'

function openDialog(dialogElement: HTMLElement) {
    const closeDialog = () => cleanups.forEach(fn => fn())

    const cleanups = [
        markInert('#app'),
        lockScroll(),
        createFocusTrap(dialogElement),
        onEscapeKey(closeDialog),
    ]

    return closeDialog
}
```

### createAnnouncer

Announces messages to screen readers through two live regions that you render: one polite and one assertive. Render both regions when the page loads and keep them in the DOM. A screen reader ignores text that a new live region contains when it appears.

```html
<div class="sr-only" role="status" aria-live="polite" aria-atomic="true"></div>
<div class="sr-only" aria-live="assertive" aria-atomic="true"></div>
```

```typescript
import { createAnnouncer } from '@inertiaui/vanilla'

const announcer = createAnnouncer({
    polite: document.querySelector('[aria-live="polite"]')!,
    assertive: document.querySelector('[aria-live="assertive"]')!,
})

announcer.announce('Invoice saved.', 'polite')
announcer.announce('Payment failed.', 'assertive')

// When the regions unmount
announcer.destroy()
```

The announcer writes only plain text to the regions, so a screen reader does not read buttons or other markup with the message. It also handles the timing that screen readers need:

- It writes nothing until 150ms after you create it, so the regions exist before their first text arrives.
- It joins messages that arrive within 50ms into one announcement for each region.
- It empties a region 1 second after its last write, so the virtual cursor does not find old messages.
- It empties a region before it writes the same text again, so a repeated message is announced again.

`destroy()` cancels pending writes and clearing timers, and ignores future announcements. It does not empty the regions.

## Animation

The animation module provides a simple wrapper around the Web Animations API with Tailwind CSS-compatible easing functions.

### animate

Animate an element using the Web Animations API. Returns a promise that resolves when the animation completes. If the animation is cancelled (e.g., by calling `cancelAnimations`), the promise resolves with the `Animation` object instead of rejecting.

```typescript
import { animate } from '@inertiaui/vanilla'

await animate(element, [
    { transform: 'scale(0.95)', opacity: 0 },
    { transform: 'scale(1)', opacity: 1 }
])
```

#### Options

| Option | Type | Default | Description |
|--------|------|---------|-------------|
| `duration` | `number` | `300` | Animation duration in milliseconds |
| `easing` | `string \| EasingName` | `'inOut'` | Easing function (see below) |
| `fill` | `FillMode` | `'forwards'` | Animation fill mode |

```typescript
await animate(element, keyframes, { duration: 200, easing: 'out' })
```

### easings

Pre-defined easing functions matching Tailwind CSS:

```typescript
import { easings } from '@inertiaui/vanilla'

// Available easings:
easings.linear  // 'linear'
easings.in      // 'cubic-bezier(0.4, 0, 1, 1)'
easings.out     // 'cubic-bezier(0, 0, 0.2, 1)'
easings.inOut   // 'cubic-bezier(0.4, 0, 0.2, 1)'
```

You can use easing names directly:

```typescript
await animate(element, keyframes, { easing: 'out' })
```

Or provide a custom easing string:

```typescript
await animate(element, keyframes, { easing: 'cubic-bezier(0.68, -0.55, 0.27, 1.55)' })
```

### captureAnimationSnapshot and animateFromSnapshot

Capture element positions before your renderer changes layout, then animate the
moved elements from their old positions to their new positions. This is useful
for FLIP-style reorder animations in framework adapters.

```typescript
import { animateFromSnapshot, captureAnimationSnapshot } from '@inertiaui/vanilla'

const rows = () => document.querySelectorAll<HTMLElement>('[data-reorder-row]')
const snapshot = captureAnimationSnapshot(rows())

renderItemsInNewOrder()

animateFromSnapshot(snapshot, rows(), {
    duration: 160,
    easing: 'cubic-bezier(0.22, 1, 0.36, 1)',
    fill: 'none',
    minimumDelta: 0.5,
    includeCurrentTransform: true,
})
```

`captureAnimationSnapshot` returns `null` when Web Animations are unavailable or
the user prefers reduced motion. `animateFromSnapshot` only cancels previous
snapshot animations it started for the same element, leaving unrelated hover,
focus, and component animations alone.

#### Snapshot Animation Options

| Option | Type | Default | Description |
|--------|------|---------|-------------|
| `duration` | `number` | `160` | Animation duration in milliseconds |
| `easing` | `string \| EasingName` | `'out'` | Easing preset name or CSS easing string |
| `fill` | `FillMode` | `'none'` | Web Animations fill mode |
| `minimumDelta` | `number` | `0.5` | Ignore moves smaller than this many pixels |
| `includeCurrentTransform` | `boolean` | `true` | Fold the element's current translate transform into the next animation |

Use `prefersReducedMotion()` and `supportsWebAnimations()` when an adapter needs
to branch before capturing a snapshot:

```typescript
import { prefersReducedMotion, supportsWebAnimations } from '@inertiaui/vanilla'

if (!prefersReducedMotion() && supportsWebAnimations()) {
    const snapshot = captureAnimationSnapshot(rows())
}
```

### createLayoutAnimation

`createLayoutAnimation(options?)` schedules animations from a layout snapshot and tracks scheduled and active animations. The snapshot contains element bounds before a layout change. `getElements` returns the elements after the renderer applies that change.

The following example animates a reordered list and restores the moved row's `z-index` when the animations settle:

```typescript
import { captureAnimationSnapshot, captureInlineStyles, createLayoutAnimation } from '@inertiaui/vanilla'

const layout = createLayoutAnimation({ duration: 160, easing: 'cubic-bezier(0.22, 1, 0.36, 1)', fill: 'none' })

const snapshot = captureAnimationSnapshot(rows())
const styles = captureInlineStyles(movedRow, ['z-index'])
movedRow.style.zIndex = '10'
renderItemsInNewOrder()

layout.animate(snapshot, rows, {
	onStart: () => movedRow.focus({ preventScroll: true }),
	onSettle: () => styles.restore(),
})
```

Animations start on the next animation frame by default. The `schedule` option replaces that scheduler. The callback receives a `run` function to call after the renderer updates the layout. `schedule` can return a function that cancels the scheduled call. For Vue, `schedule: (run) => void nextTick(run)` starts the animation after the next DOM update.

`onStart(animations)` runs immediately after the animations start. `onSettle()` runs asynchronously after all animations from that call finish or are canceled. Cancellation includes both `cancel()` and a later animation that replaces an animation on the same element.

When no elements animate, `onStart` receives an empty array and `onSettle` still runs asynchronously. For example, no elements animate when the user prefers reduced motion. If `cancel()` stops a scheduled call before it starts, neither callback runs. `cleanup()` prevents later callbacks.

| Method | Description |
|--------|-------------|
| `animate(snapshot, getElements, callbacks?)` | Schedules animations from the snapshot to the new layout |
| `cancel()` | Cancels scheduled calls and active animations. Active animations still invoke `onSettle` |
| `cleanup()` | Cancels all work, prevents callbacks, and ignores later `animate()` calls |

The options are those of [`animateFromSnapshot`](#captureanimationsnapshot-and-animatefromsnapshot), plus `schedule`.

### cancelAnimations

Cancel any running animations on an element:

```typescript
import { cancelAnimations } from '@inertiaui/vanilla'

cancelAnimations(element)
```

### Full Example

```typescript
import { animate, cancelAnimations } from '@inertiaui/vanilla'

async function showModal(modal: HTMLElement) {
    modal.hidden = false

    await animate(modal, [
        { transform: 'scale(0.95)', opacity: 0 },
        { transform: 'scale(1)', opacity: 1 }
    ], { duration: 150, easing: 'out' })
}

async function hideModal(modal: HTMLElement) {
    await animate(modal, [
        { transform: 'scale(1)', opacity: 1 },
        { transform: 'scale(0.95)', opacity: 0 }
    ], { duration: 100, easing: 'in' })

    modal.hidden = true
}

function forceHideModal(modal: HTMLElement) {
    cancelAnimations(modal)
    modal.hidden = true
}
```

## Dark Mode Detection

The `prefersDarkMode` function detects whether the user prefers dark mode, with support for multiple detection strategies.

### Basic Usage

```typescript
import { prefersDarkMode } from '@inertiaui/vanilla'

const isDark = prefersDarkMode()
```

### Strategies

| Strategy | Behavior |
|----------|----------|
| `'auto'` (default) | Checks `<html class="dark">` first, then `prefers-color-scheme: dark` media query |
| `'class'` / `'selector'` | Checks `<html class="dark">` |
| `'media'` | Checks `prefers-color-scheme: dark` media query |
| Custom function | Called directly for full control |

```typescript
// Class-based detection (e.g., Tailwind dark mode)
prefersDarkMode('class')

// Media query only
prefersDarkMode('media')

// Custom logic
prefersDarkMode(() => document.body.dataset.theme === 'dark')
```

## Media Queries

`observeMediaQuery(query, callback)` reports whether a media query matches: once right away, and again whenever that changes. It returns a cleanup function. Without `matchMedia`, such as during server-side rendering, the callback is never called.

```typescript
import { observeMediaQuery } from '@inertiaui/vanilla'

const cleanup = observeMediaQuery('(max-width: 639px)', (matches) => {
    compact.value = matches
})

// Later, stop observing
cleanup()
```

## RTL Support

Utilities for detecting and observing right-to-left direction, for the document and for single elements.

### isRtl

Check whether the document is currently in RTL direction:

```typescript
import { isRtl } from '@inertiaui/vanilla'

if (isRtl()) {
    // Document is right-to-left
}
```

### onRtlChange

Observe changes to the document's `dir` attribute and invoke a callback whenever it changes. Returns a cleanup function.

```typescript
import { onRtlChange } from '@inertiaui/vanilla'

const cleanup = onRtlChange((rtl) => {
    console.log('RTL changed:', rtl)
})

// Later, stop observing
cleanup()
```

### isRightToLeft

Check whether an element is written right to left, from its computed `direction`. Unlike `isRtl()`, it follows a `dir` attribute on any ancestor, such as a right-to-left section in a left-to-right page.

```typescript
import { isRightToLeft } from '@inertiaui/vanilla'

const forward = isRightToLeft(list) ? 'ArrowLeft' : 'ArrowRight'
```

### followReferenceDirection

Give a panel that renders away from its reference, such as in `document.body`, the direction of the reference. A panel that has its own `dir` attribute keeps it. Returns a cleanup function that removes the direction again.

```typescript
import { followReferenceDirection } from '@inertiaui/vanilla'

document.body.append(panel)
const cleanup = followReferenceDirection(trigger, panel)

// When the panel closes
cleanup()
```

## Debounce

### debounce

Debounce a function using `requestAnimationFrame`. Ensures the function runs at most once per animation frame.

```typescript
import { debounce } from '@inertiaui/vanilla'

const handleScroll = debounce(() => {
    updatePosition()
})

window.addEventListener('scroll', handleScroll)
```

### createDebouncer

Create a timeout-based debouncer with an explicit millisecond delay. This is useful for typeahead, async search, remote option loading, or any work that should wait until rapid calls settle.

```typescript
import { createDebouncer } from '@inertiaui/vanilla'

// A number or a getter evaluated for each new schedule.
let delay = 250
const debouncer = createDebouncer(() => delay)

input.addEventListener('input', () => {
    debouncer.schedule(() => {
        search(input.value)
    })
})

// Cancel a pending scheduled call
debouncer.cancel()
```

`pending` is readonly and true only while a callback is scheduled. Both cancellation and callback dispatch clear it.

### detectFramerate

Detect the browser's current framerate. Returns a Promise that resolves with the detected FPS (capped to the 30–240 range). Falls back to 60 if `requestAnimationFrame` is unavailable or detection times out.

```typescript
import { detectFramerate } from '@inertiaui/vanilla'

const fps = await detectFramerate()
console.log(`Running at ${fps} FPS`)
```

## Color

Convert colors between hex and HSL.

### hexToHsl

Convert a hex color string to HSL values. Accepts the string with or without a leading `#`. Returns an `HslColor` object (`{ h, s, l }`) with `h` in `0–360` and `s`/`l` in `0–100`. Invalid input falls back to `{ h: 0, s: 100, l: 50 }`.

```typescript
import { hexToHsl } from '@inertiaui/vanilla'

hexToHsl('#3490dc') // { h: 207, s: 71, l: 53 }
hexToHsl('3490dc')  // same — leading '#' is optional
```

### hslToHex

Convert HSL values to a hex color string (with leading `#`). Expects `h: 0–360`, `s: 0–100`, `l: 0–100`.

```typescript
import { hslToHex } from '@inertiaui/vanilla'

hslToHex(207, 71, 53) // '#3290dc'
```

The `HslColor` type is also exported:

```typescript
import type { HslColor } from '@inertiaui/vanilla'
```

### RGB and Normalization Helpers

```typescript
import {
    formatAlpha,
    hexToRgb,
    normalizeAlpha,
    normalizeHue,
    normalizePercent,
    rgbToHex,
} from '@inertiaui/vanilla'

hexToRgb('#3490dc')       // { r: 52, g: 144, b: 220 }
rgbToHex(52, 144, 220)    // '#3490dc'
normalizeHue(-10)         // 350
normalizePercent(120)     // 100
normalizeAlpha(1.5)       // 1
formatAlpha(0.5)          // '0.5'
```

### Color Parsing

Parse hex, RGB/RGBA, or HSL/HSLA strings into a normalized `ParsedColor`.

```typescript
import {
    parseColorString,
    parseHexColor,
    parseHslColor,
    parseRgbColor,
} from '@inertiaui/vanilla'

parseColorString('#3490dc')
// { hex: '#3490dc', h: 207, s: 71, l: 53, alpha: 1 }

parseColorString('rgba(52, 144, 220, 0.5)')
// { hex: '#3490dc', h: 207, s: 71, l: 53, alpha: 0.5 }

parseColorString('hsla(207, 71%, 53%, 50%)')
// { hex: '#3290dc', h: 207, s: 71, l: 53, alpha: 0.5 }
```

The lower-level parsers return `null` when the input is invalid:

```typescript
parseHexColor('#fff')
parseRgbColor('rgb(52, 144, 220)')
parseHslColor('hsl(207, 71%, 53%)')
```

### Channel Parsing

```typescript
import { parseAlphaChannel, parseRgbChannel } from '@inertiaui/vanilla'

parseRgbChannel('50%')     // 128
parseRgbChannel('255')     // 255
parseAlphaChannel('50%')   // 0.5
parseAlphaChannel('0.25')  // 0.25
```

### formatColor

Format a parsed color as hex, RGB/RGBA, or HSL/HSLA. Alpha is included automatically when `alpha < 1`, or explicitly via `includeAlpha`.

```typescript
import { formatColor, parseColorString } from '@inertiaui/vanilla'

const color = parseColorString('rgba(52, 144, 220, 0.5)')!

formatColor(color, 'hex') // '#3490dc80'
formatColor(color, 'rgb') // 'rgba(52, 144, 220, 0.5)'
formatColor(color, 'hsl') // 'hsla(207, 71%, 53%, 0.5)'

formatColor(color, 'hex', { includeAlpha: false })
// '#3490dc'
```

Types exported by the color module include `HslColor`, `RgbColor`, `ParsedColor`, `ColorFormat`, and `FormatColorOptions`.

## Helpers

### generateId

Generates a unique ID using `crypto.randomUUID()` with a fallback for environments where it's not available.

```typescript
import { generateId } from '@inertiaui/vanilla'

const id = generateId()
// 'inertiaui_550e8400-e29b-41d4-a716-446655440000'
```

#### Custom Prefix

```typescript
generateId('modal_')
// 'modal_550e8400-e29b-41d4-a716-446655440000'

generateId('dialog-')
// 'dialog-550e8400-e29b-41d4-a716-446655440000'
```

#### Fallback

In environments where `crypto.randomUUID()` is not available, the function falls back to a combination of timestamp and random string:

```typescript
// Fallback format:
// '{prefix}{timestamp}_{random}'
// 'inertiaui_m5x2k9p_7h3j5k9a2'
```

#### Use Cases

Useful for generating unique IDs for:

- Dialog instances
- Form elements requiring unique IDs
- Accessibility attributes (`aria-labelledby`, `aria-describedby`)
- Tracking modal instances

```typescript
const dialogId = generateId('dialog_')
const titleId = generateId('title_')
const descId = generateId('desc_')

dialog.setAttribute('aria-labelledby', titleId)
dialog.setAttribute('aria-describedby', descId)
title.id = titleId
description.id = descId
```

### blank

A port of Laravel's `blank` function. Returns `true` if the value is "empty" — `null`, `undefined`, empty string (or whitespace-only), empty array, or empty object.

```typescript
import { blank } from '@inertiaui/vanilla'

blank(null)        // true
blank(undefined)   // true
blank('')          // true
blank('  ')        // true
blank([])          // true
blank('hello')     // false
blank(0)           // false
blank(false)       // false
```

### onceChildrenRendered

Invokes a callback once the given element has child elements. If the element already has children, the callback fires immediately. Otherwise, it uses a `MutationObserver` to wait for children to appear.

```typescript
import { onceChildrenRendered } from '@inertiaui/vanilla'

onceChildrenRendered(containerElement, () => {
    // Children are now present in the DOM
    initializeContent()
})
```

### Object Filtering

#### except

Returns an object or array without the specified keys/elements.

**Objects:**

```typescript
import { except } from '@inertiaui/vanilla'

const obj = { a: 1, b: 2, c: 3 }
except(obj, ['b'])
// { a: 1, c: 3 }
```

**Arrays:**

```typescript
const arr = ['a', 'b', 'c', 'd']
except(arr, ['b', 'd'])
// ['a', 'c']
```

**Case-Insensitive Matching:**

```typescript
const obj = { Name: 1, AGE: 2, city: 3 }
except(obj, ['name', 'age'], true)
// { city: 3 }

const arr = ['Name', 'AGE', 'city']
except(arr, ['name', 'age'], true)
// ['city']
```

#### only

Returns an object or array with only the specified keys/elements.

**Objects:**

```typescript
import { only } from '@inertiaui/vanilla'

const obj = { a: 1, b: 2, c: 3 }
only(obj, ['a', 'c'])
// { a: 1, c: 3 }
```

**Arrays:**

```typescript
const arr = ['a', 'b', 'c', 'd']
only(arr, ['b', 'd'])
// ['b', 'd']
```

**Case-Insensitive Matching:**

```typescript
const obj = { Name: 1, AGE: 2, city: 3 }
only(obj, ['name', 'city'], true)
// { Name: 1, city: 3 }
```

#### rejectNullValues

Removes null values from an object or array.

**Objects:**

```typescript
import { rejectNullValues } from '@inertiaui/vanilla'

const obj = { a: 1, b: null, c: 3 }
rejectNullValues(obj)
// { a: 1, c: 3 }
```

**Arrays:**

```typescript
const arr = [1, null, 3, null, 5]
rejectNullValues(arr)
// [1, 3, 5]
```

> **Note:** `rejectNullValues` only removes `null` values, not `undefined`. Use this when you want to keep `undefined` values but remove explicit nulls.

### String Utilities

#### kebabCase

Converts a string to kebab-case.

```typescript
import { kebabCase } from '@inertiaui/vanilla'

kebabCase('camelCase')       // 'camel-case'
kebabCase('PascalCase')      // 'pascal-case'
kebabCase('snake_case')      // 'snake-case'
kebabCase('already-kebab')   // 'already-kebab'
```

**Handling Special Cases:**

```typescript
kebabCase('user123Name')           // 'user123-name'
kebabCase('multiple__underscores') // 'multiple-underscores'
kebabCase('UPPERCASE')             // 'uppercase'
kebabCase('XMLDocument')           // 'xml-document'
kebabCase('hello world')           // 'hello-world'
```

#### isStandardDomEvent

Checks if an event name is a standard DOM event.

```typescript
import { isStandardDomEvent } from '@inertiaui/vanilla'

isStandardDomEvent('onClick')     // true
isStandardDomEvent('onMouseOver') // true
isStandardDomEvent('onKeyDown')   // true
isStandardDomEvent('onCustom')    // false
```

**Supported Event Categories:**

- Mouse events: `click`, `dblclick`, `mousedown`, `mouseup`, `mouseover`, `mouseout`, `mousemove`, `mouseenter`, `mouseleave`
- Keyboard events: `keydown`, `keyup`, `keypress`
- Form events: `focus`, `blur`, `change`, `input`, `submit`, `reset`
- Window events: `load`, `unload`, `error`, `resize`, `scroll`
- Touch events: `touchstart`, `touchend`, `touchmove`, `touchcancel`
- Pointer events: `pointerdown`, `pointerup`, `pointermove`, `pointerenter`, `pointerleave`, `pointercancel`
- Drag events: `drag`, `dragstart`, `dragend`, `dragenter`, `dragleave`, `dragover`, `drop`
- Animation events: `animationstart`, `animationend`, `animationiteration`
- Transition events: `transitionstart`, `transitionend`, `transitionrun`, `transitioncancel`

**Case Insensitive:**

```typescript
isStandardDomEvent('onclick')  // true
isStandardDomEvent('ONCLICK')  // true
isStandardDomEvent('OnClick')  // true
```

**Use Case:**

Useful for distinguishing between standard DOM events and custom events when processing event handlers:

```typescript
const props: Record<string, Function> = {
    onClick: handleClick,
    onMouseOver: handleHover,
    onModalReady: handleModalReady,
    onUserUpdated: handleUserUpdated,
}

const domEvents: Record<string, Function> = {}
const customEvents: Record<string, Function> = {}

for (const [key, value] of Object.entries(props)) {
    if (isStandardDomEvent(key)) {
        domEvents[key] = value
    } else {
        customEvents[key] = value
    }
}

// domEvents: { onClick, onMouseOver }
// customEvents: { onModalReady, onUserUpdated }
```

#### replacePlaceholders

Replaces placeholders in the format of Laravel translation strings, such as `:name`, with values.

```typescript
import { replacePlaceholders } from '@inertiaui/vanilla'

replacePlaceholders('Hello, :name!', { name: 'Taylor' })               // 'Hello, Taylor!'
replacePlaceholders(':count unread', { count: 3 })                     // '3 unread'
replacePlaceholders('Show :names to :name', { name: 'Taylor', names: 'Jess, Nuno' })
// 'Show Jess, Nuno to Taylor'
```

The replacement follows these rules:

- A longer key wins over a shorter key that starts it, whatever order the keys have.
- A placeholder ends at a character that is not a letter, digit, combining mark, or underscore. `:named` is not `:name` followed by `d`.
- A placeholder without a value stays in the string.
- The values are written as they are. A value that contains `:count` does not get a count.

### URL Utilities

#### sameUrlPath

Compares two URLs to determine if they have the same origin and pathname, ignoring query strings and hash fragments.

```typescript
import { sameUrlPath } from '@inertiaui/vanilla'

sameUrlPath('/users/1', '/users/1')           // true
sameUrlPath('/users/1', '/users/1?tab=posts') // true
sameUrlPath('/users/1', '/users/2')           // false
sameUrlPath('/users', '/posts')               // false
```

**Accepts URL objects:**

```typescript
const url1 = new URL('https://example.com/users/1')
const url2 = new URL('https://example.com/users/1?page=2')

sameUrlPath(url1, url2) // true
```

**Handles null/undefined:**

```typescript
sameUrlPath(null, '/users')      // false
sameUrlPath('/users', undefined) // false
sameUrlPath(null, null)          // false
```

**Use Case:**

Useful for determining active navigation states or comparing the current route with a link destination:

```typescript
const isActive = sameUrlPath(window.location.href, linkHref)
```

## Development

### Running the dev server

Start Vite to browse the interactive test pages:

```bash
pnpm exec vite --port 3333
```

Then open `http://localhost:3333` for an overview linking to all test pages.

### Running E2E tests

The test suite uses Playwright with Chromium. It automatically starts a Vite dev server:

```bash
pnpm test:e2e
```

Run a single spec:

```bash
pnpm exec playwright test e2e/menu.spec.ts
```

Run tests matching a name:

```bash
pnpm exec playwright test -g "ArrowDown"
```

### Test structure

Each feature has a spec file and a matching HTML page:

```
e2e/click-outside.spec.ts  →  e2e/pages/click-outside.html
e2e/menu.spec.ts           →  e2e/pages/menu.html
e2e/focus-trap.spec.ts     →  e2e/pages/focus-trap.html
...
```

The mapping is handled by a custom fixture in `e2e/test.ts`. HTML pages import directly from the TypeScript source via Vite.

## TypeScript

This library is written in TypeScript and exports the following types:

```typescript
import type {
    AnimateOptions,
    Announcer,
    AnnouncerPoliteness,
    AutoScrollAxis,
    AutoScrollContainer,
    AutoScrollerOptions,
    CleanupFunction,
    ColorFormat,
    DarkModeStrategy,
    Debouncer,
    EscapeKeyOptions,
    FocusOutDismissController,
    FocusOutDismissOptions,
    FocusTrapOptions,
    EasingName,
    FormatColorOptions,
    HslColor,
    ListboxNavigationOptions,
    ListboxNavigationResult,
    MenuNavigationOptions,
    PopoverController,
    PopoverControllerOptions,
    PopoverMountContext,
    NativePopoverCloseOptions,
    NativePopoverDisclosureController,
    NativePopoverDisclosureOptions,
    NativePopoverOpenOptions,
    NativePopoverToggleOptions,
    Placement,
    ParsedColor,
    PositionOptions,
    PositionResult,
    ReorderBounds,
    ReorderCommitContext,
    ReorderDirection,
    ReorderMove,
    ReorderPoint,
    ReorderPointer,
    ReorderPreviewItem,
    ReorderableListController,
    ReorderableListOptions,
    ReorderableListState,
    ReorderSource,
    RgbColor,
    TopLayerPopoverPositionOptions,
} from '@inertiaui/vanilla'
```

## License

MIT
