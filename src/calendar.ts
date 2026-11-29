/**
 * Calendar date math shared by the Inertia Table and Inertia Forms date pickers.
 *
 * Pure functions without framework dependencies, using native local Dates and no external libraries.
 */

export interface DayInfo {
    date: Date
    isCurrentMonth: boolean
    isHiddenOutsideMonth: boolean
    isToday: boolean
    isSelected: boolean
    isInRange: boolean
    isRangeStart: boolean
    isRangeEnd: boolean
    isDisabled: boolean
    isFocused: boolean
    marker: { color?: string; tooltip?: string } | null
    isHighlighted: boolean
}

export interface WeekInfo {
    weekNumber: number
    days: DayInfo[]
}

export interface MonthData {
    year: number
    month: number
    monthName: string
    weeks: WeekInfo[]
}

export interface Marker {
    date: string
    color?: string
    tooltip?: string
}

/** Options passed to generateMonthWeeks describing the calendar context. */
export interface MonthWeeksOptions {
    weekStartsOn: number
    fixedWeeks: boolean
    mode: string
    selectedDates: Date[]
    hoverDate: Date | null
    focusedDate: Date | null
    disabled?: boolean
    minDate?: string
    maxDate?: string
    disabledDates?: string[]
    markers?: Marker[]
    highlightedDates?: string[]
}

/** Month names used to format and parse dates, starting on January. */
export interface CalendarNames {
    months: readonly string[]
    shortMonths: readonly string[]
}

export interface DateGridNavigationOptions {
    key: string
    date: Date
    weekStartsOn: number
    shiftKey?: boolean
    rtl?: boolean
}

type CalendarDateParser = (value: string) => Date | null

type DateGridNavigationKey =
    | 'ArrowLeft'
    | 'ArrowRight'
    | 'ArrowUp'
    | 'ArrowDown'
    | 'Home'
    | 'End'
    | 'PageUp'
    | 'PageDown'

export const DEFAULT_CALENDAR_NAMES: CalendarNames = {
    months: [
        'January',
        'February',
        'March',
        'April',
        'May',
        'June',
        'July',
        'August',
        'September',
        'October',
        'November',
        'December',
    ],
    shortMonths: ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'],
}

// ── Date parsing ─────────────────────────────────────────────────────────────

const dateFormatTokenPattern = /YYYY|MMMM|MMM|YY|MM|M|DD|D|HH|mm|ss/g

const localDateTimePattern = /^(\d{4})[-/](\d{1,2})[-/](\d{1,2})[T\s]+(\d{1,2}):(\d{1,2})(?::(\d{1,2}))?$/

const escapeRegExp = (value: string): string => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

function parseFormattedDate(value: string, format: string, names: CalendarNames): Date | null {
    const tokens: string[] = []
    let pattern = '^'
    let lastIndex = 0

    for (const match of format.matchAll(dateFormatTokenPattern)) {
        const token = match[0]
        const index = match.index

        pattern += escapeRegExp(format.slice(lastIndex, index))
        tokens.push(token)

        if (token === 'MMMM') {
            pattern += `(${names.months.map(escapeRegExp).join('|')})`
        } else if (token === 'MMM') {
            pattern += `(${names.shortMonths.map(escapeRegExp).join('|')})`
        } else if (token === 'YYYY') {
            pattern += '(\\d{4})'
        } else if (
            token === 'YY' ||
            token === 'MM' ||
            token === 'DD' ||
            token === 'HH' ||
            token === 'mm' ||
            token === 'ss'
        ) {
            pattern += '(\\d{2})'
        } else {
            pattern += '(\\d{1,2})'
        }

        lastIndex = index + token.length
    }

    pattern += `${escapeRegExp(format.slice(lastIndex))}$`

    const match = value.match(new RegExp(pattern, 'i'))

    if (!match) {
        return null
    }

    let year = new Date().getFullYear()
    let month = 1
    let day = 1
    let hours = 0
    let minutes = 0
    let seconds = 0

    tokens.forEach((token, index) => {
        const part = match[index + 1]

        if (token === 'YYYY') year = Number(part)
        if (token === 'YY') {
            const shortYear = Number(part)
            year = shortYear >= 70 ? 1900 + shortYear : 2000 + shortYear
        }
        if (token === 'MMMM') month = names.months.findIndex((name) => name.toLowerCase() === part.toLowerCase()) + 1
        if (token === 'MMM') {
            month = names.shortMonths.findIndex((name) => name.toLowerCase() === part.toLowerCase()) + 1
        }
        if (token === 'MM' || token === 'M') month = Number(part)
        if (token === 'DD' || token === 'D') day = Number(part)
        if (token === 'HH') hours = Number(part)
        if (token === 'mm') minutes = Number(part)
        if (token === 'ss') seconds = Number(part)
    })

    const result = new Date(year, month - 1, day, hours, minutes, seconds)

    // Reject values that the Date constructor would roll over, like February 31.
    if (
        result.getFullYear() !== year ||
        result.getMonth() !== month - 1 ||
        result.getDate() !== day ||
        result.getHours() !== hours ||
        result.getMinutes() !== minutes ||
        result.getSeconds() !== seconds
    ) {
        return null
    }

    return result
}

/**
 * Parse a date string into a Date object.
 *
 * With a format, the value must match it exactly. Supported tokens: YYYY, YY, MMMM, MMM, MM, M, DD, D, HH, mm, ss.
 * Without a format, it supports YYYY-MM-DD, YYYY/MM/DD, and YYYY-MM as local dates, local
 * YYYY-MM-DD HH:mm(:ss) datetimes, and falls back to native parsing for ISO strings.
 */
export function parseDate(value: string, format?: string, names: CalendarNames = DEFAULT_CALENDAR_NAMES): Date | null {
    if (!value) {
        return null
    }

    if (format) {
        return parseFormattedDate(value, format, names)
    }

    const localDateTime = value.match(localDateTimePattern)

    // The Date constructor maps years below 100 to 19xx, so those keep the native parsing below.
    if (localDateTime && Number(localDateTime[1]) >= 100) {
        const [, year, month, day, hours, minutes, seconds] = localDateTime
        const result = new Date(
            parseInt(year, 10),
            parseInt(month, 10) - 1,
            parseInt(day, 10),
            parseInt(hours, 10),
            parseInt(minutes, 10),
            seconds ? parseInt(seconds, 10) : 0,
        )

        if (!isNaN(result.getTime())) {
            return result
        }
    }

    const parts = value.split(/[-/]/)

    // Date-only strings (YYYY-MM-DD, YYYY/MM/DD, or YYYY-MM) are parsed as local
    // dates. Passing them to `new Date(value)` would treat them as UTC midnight,
    // which shifts the day backwards for users in timezones behind UTC.
    if (!/[T:\s]/.test(value) && parts.length >= 2) {
        const year = parseInt(parts[0], 10)
        const month = parseInt(parts[1], 10) - 1
        const day = parts.length >= 3 ? parseInt(parts[2], 10) : 1
        const result = new Date(year, month, day)

        if (!isNaN(result.getTime())) {
            return result
        }
    }

    const date = new Date(value)

    if (!isNaN(date.getTime())) {
        return date
    }

    return null
}

/** Read wall-clock fields without normalizing them through the browser's DST rules. */
export function getTimeParts(date: Date, value: string | undefined): [number, number] {
    const wallTime = value?.match(/^\d{4}-\d{2}-\d{2}[ T](\d{2}):(\d{2})(?::\d{2}(?:\.\d+)?)?$/)
    return wallTime ? [Number(wallTime[1]), Number(wallTime[2])] : [date.getHours(), date.getMinutes()]
}

/** Get the date a calendar opens on: the first selected date, then the `openTo` date, then today. */
export function initialCalendarDate(selectedDates: Date[], openTo?: string | null): Date {
    if (selectedDates[0]) {
        return new Date(selectedDates[0])
    }

    if (openTo) {
        const date = parseDate(openTo)

        if (date) {
            return date
        }
    }

    return new Date()
}

// ── Date comparison and week math ────────────────────────────────────────────

/** Check whether two dates represent the same calendar day. */
export function isSameDay(a: Date, b: Date): boolean {
    return a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate()
}

/** Get the first day of the week that contains `date`, where `weekStartsOn` is 0 for Sunday. */
export function startOfWeek(date: Date, weekStartsOn: number): Date {
    const diff = (date.getDay() - weekStartsOn + 7) % 7
    return new Date(date.getFullYear(), date.getMonth(), date.getDate() - diff)
}

/** Get the last day of the week that contains `date`, where `weekStartsOn` is 0 for Sunday. */
export function endOfWeek(date: Date, weekStartsOn: number): Date {
    const start = startOfWeek(date, weekStartsOn)
    return new Date(start.getFullYear(), start.getMonth(), start.getDate() + 6)
}

/**
 * Add (or subtract) whole months while clamping the day of the month so the result
 * stays within the target month (for example, January 31 + 1 month becomes February 28).
 */
export function addMonthsClamped(date: Date, months: number): Date {
    const target = new Date(date.getFullYear(), date.getMonth() + months, 1)
    const lastDay = new Date(target.getFullYear(), target.getMonth() + 1, 0).getDate()
    target.setDate(Math.min(date.getDate(), lastDay))
    return target
}

/** Get the ISO week number for a given date. */
export function getWeekNumber(date: Date): number {
    const d = new Date(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()))
    const dayNum = d.getUTCDay() || 7
    d.setUTCDate(d.getUTCDate() + 4 - dayNum)
    const yearStart = new Date(Date.UTC(d.getUTCFullYear(), 0, 1))
    return Math.ceil(((d.getTime() - yearStart.getTime()) / 86400000 + 1) / 7)
}

/** Reorder day names that start on Sunday so the week starts on `weekStartsOn` (0 = Sunday). */
export function orderDayNames(dayNames: readonly string[], weekStartsOn: number): string[] {
    return [...dayNames.slice(weekStartsOn), ...dayNames.slice(0, weekStartsOn)]
}

// ── Formatting ───────────────────────────────────────────────────────────────

/**
 * Format a Date into a string using a simple pattern.
 *
 * Supported tokens: YYYY, YY, MMMM, MMM, MM, M, DD, D, HH, mm, ss.
 */
export function formatDateString(date: Date, format: string, names: CalendarNames = DEFAULT_CALENDAR_NAMES): string {
    const year = date.getFullYear()
    const month = date.getMonth()
    const day = date.getDate()
    const hours = date.getHours()
    const minutes = date.getMinutes()
    const seconds = date.getSeconds()

    const tokens: Record<string, string> = {
        YYYY: String(year),
        YY: String(year).slice(-2),
        MMMM: names.months[month],
        MMM: names.months[month].slice(0, 3),
        MM: String(month + 1).padStart(2, '0'),
        M: String(month + 1),
        DD: String(day).padStart(2, '0'),
        D: String(day),
        HH: String(hours).padStart(2, '0'),
        mm: String(minutes).padStart(2, '0'),
        ss: String(seconds).padStart(2, '0'),
    }

    // Replace every token in one pass, so a month name like "May" is never read as tokens again.
    return format.replace(dateFormatTokenPattern, (token) => tokens[token])
}

// ── Selection helpers ────────────────────────────────────────────────────────

/** Check whether `date` is in the `selectedDates` array. */
export function isDateSelected(date: Date, selectedDates: Date[]): boolean {
    return selectedDates.some((d) => isSameDay(d, date))
}

/** Check whether `date` falls strictly between range endpoints. */
export function isDateInRange(date: Date, mode: string, selectedDates: Date[], hoverDate: Date | null): boolean {
    if (mode !== 'range') {
        return false
    }

    const start = selectedDates[0]
    const end = selectedDates[1] || hoverDate

    if (!start || !end) {
        return false
    }

    const dateTime = date.getTime()
    const startTime = start.getTime()
    const endTime = end.getTime()

    if (startTime <= endTime) {
        return dateTime > startTime && dateTime < endTime
    } else {
        return dateTime > endTime && dateTime < startTime
    }
}

/** Check whether `date` is the start of a range selection. */
export function isDateRangeStart(date: Date, mode: string, selectedDates: Date[]): boolean {
    if (mode !== 'range' || !selectedDates[0]) {
        return false
    }
    return isSameDay(selectedDates[0], date)
}

/** Check whether `date` is the end of a range selection. */
export function isDateRangeEnd(date: Date, mode: string, selectedDates: Date[], hoverDate: Date | null): boolean {
    if (mode !== 'range') {
        return false
    }
    const end = selectedDates[1] || hoverDate
    if (!end) {
        return false
    }
    return isSameDay(end, date)
}

// ── Disabled / marker / highlight helpers ────────────────────────────────────

/** Check whether `date` should be disabled. */
export function isDateDisabled(
    date: Date,
    options: {
        fieldDisabled?: boolean
        minDate?: string
        maxDate?: string
        disabledDates?: string[]
    },
): boolean {
    return isDateDisabledWithParser(date, options, parseDate)
}

function isDateDisabledWithParser(
    date: Date,
    options: Parameters<typeof isDateDisabled>[1],
    parse: CalendarDateParser,
): boolean {
    if (options.fieldDisabled) {
        return true
    }

    if (options.minDate) {
        const min = parse(options.minDate)
        if (min && date < min) {
            return true
        }
    }

    if (options.maxDate) {
        const max = parse(options.maxDate)
        if (max && date > max) {
            return true
        }
    }

    if (options.disabledDates) {
        return options.disabledDates.some((d) => {
            const disabledDate = parse(d)
            return disabledDate && isSameDay(disabledDate, date)
        })
    }

    return false
}

/** Find the first marker for the given date. */
export function getDateMarker(date: Date, markers?: Marker[]): { color?: string; tooltip?: string } | null {
    return getDateMarkerWithParser(date, markers, parseDate)
}

function getDateMarkerWithParser(
    date: Date,
    markers: Marker[] | undefined,
    parse: CalendarDateParser,
): { color?: string; tooltip?: string } | null {
    if (!markers) {
        return null
    }

    const marker = markers.find((m) => {
        const markerDate = parse(m.date)
        return markerDate && isSameDay(markerDate, date)
    })

    return marker ? { color: marker.color, tooltip: marker.tooltip } : null
}

/** Check whether `date` is in the highlighted dates list. */
export function isDateHighlighted(date: Date, highlightedDates?: string[]): boolean {
    return isDateHighlightedWithParser(date, highlightedDates, parseDate)
}

function isDateHighlightedWithParser(
    date: Date,
    highlightedDates: string[] | undefined,
    parse: CalendarDateParser,
): boolean {
    if (!highlightedDates) {
        return false
    }

    return highlightedDates.some((d) => {
        const highlightDate = parse(d)
        return highlightDate && isSameDay(highlightDate, date)
    })
}

// ── Day info builder ─────────────────────────────────────────────────────────

/** Build a DayInfo object describing a single day cell in the calendar grid. */
export function createDayInfo(date: Date, isCurrentMonth: boolean, options: MonthWeeksOptions): DayInfo {
    return createDayInfoWithParser(date, isCurrentMonth, options, parseDate)
}

function createDayInfoWithParser(
    date: Date,
    isCurrentMonth: boolean,
    options: MonthWeeksOptions,
    parse: CalendarDateParser,
): DayInfo {
    const today = new Date()
    today.setHours(0, 0, 0, 0)

    const dateOnly = new Date(date)
    dateOnly.setHours(0, 0, 0, 0)

    return {
        date,
        isCurrentMonth,
        isHiddenOutsideMonth: false,
        isToday: dateOnly.getTime() === today.getTime(),
        isSelected: isDateSelected(date, options.selectedDates),
        isInRange: isDateInRange(date, options.mode, options.selectedDates, options.hoverDate),
        isRangeStart: isDateRangeStart(date, options.mode, options.selectedDates),
        isRangeEnd: isDateRangeEnd(date, options.mode, options.selectedDates, options.hoverDate),
        isDisabled: isDateDisabledWithParser(
            date,
            {
                fieldDisabled: options.disabled,
                minDate: options.minDate,
                maxDate: options.maxDate,
                disabledDates: options.disabledDates,
            },
            parse,
        ),
        isFocused: options.focusedDate !== null && isSameDay(options.focusedDate, date),
        marker: getDateMarkerWithParser(date, options.markers, parse),
        isHighlighted: isDateHighlightedWithParser(date, options.highlightedDates, parse),
    }
}

// ── Month grid generation ────────────────────────────────────────────────────

/** Create a parser that parses each date string once, for the lifetime of one grid operation. */
function createCalendarDateParser(): CalendarDateParser {
    const parsedDates = new Map<string, Date | null>()

    return (value) => {
        const cached = parsedDates.get(value)

        if (cached !== undefined) {
            return cached
        }

        const parsed = parseDate(value)
        parsedDates.set(value, parsed)

        return parsed
    }
}

/**
 * Generate the weeks of a month, each with seven DayInfo objects.
 * When `fixedWeeks` is true, it always returns six weeks.
 */
export function generateMonthWeeks(year: number, month: number, options: MonthWeeksOptions): WeekInfo[] {
    return generateMonthWeeksWithParser(year, month, options, createCalendarDateParser())
}

function generateMonthWeeksWithParser(
    year: number,
    month: number,
    options: MonthWeeksOptions,
    parse: CalendarDateParser,
): WeekInfo[] {
    const firstDay = new Date(year, month, 1)
    const daysInMonth = new Date(year, month + 1, 0).getDate()
    const daysInPreviousMonth = new Date(year, month, 0).getDate()
    let startOffset = firstDay.getDay() - options.weekStartsOn
    if (startOffset < 0) {
        startOffset += 7
    }

    const weekCount = options.fixedWeeks ? 6 : Math.ceil((startOffset + daysInMonth) / 7)

    return Array.from({ length: weekCount }, (_, week) => {
        const days = Array.from({ length: 7 }, (_, day) => {
            const dayOfMonth = 1 - startOffset + week * 7 + day
            const isCurrentMonth = dayOfMonth >= 1 && dayOfMonth <= daysInMonth
            // Keep each segment's native Date normalization, including skipped dates at month boundaries.
            const date =
                dayOfMonth < 1
                    ? new Date(year, month - 1, daysInPreviousMonth + dayOfMonth)
                    : dayOfMonth > daysInMonth
                      ? new Date(year, month + 1, dayOfMonth - daysInMonth)
                      : new Date(year, month, dayOfMonth)
            return createDayInfoWithParser(date, isCurrentMonth, options, parse)
        })

        return { weekNumber: getWeekNumber(days[0].date), days }
    })
}

// ── Multi-month data builder ─────────────────────────────────────────────────

/** Get the key of a month, for the set of visible months. */
function monthKey(year: number, month: number): string {
    return `${year}-${month}`
}

/** Hide the days outside a month that another visible month already shows. */
function hideDuplicatedVisibleMonthDays(weeks: WeekInfo[], visibleMonths: Set<string>): WeekInfo[] {
    return weeks.map((week) => ({
        ...week,
        days: week.days.map((day) => {
            if (day.isCurrentMonth || !visibleMonths.has(monthKey(day.date.getFullYear(), day.date.getMonth()))) {
                return day
            }

            return {
                ...day,
                isHiddenOutsideMonth: true,
                isSelected: false,
                isInRange: false,
                isRangeStart: false,
                isRangeEnd: false,
                isDisabled: true,
                isFocused: false,
                marker: null,
                isHighlighted: false,
            }
        }),
    }))
}

/** Build the data of `count` consecutive months, starting from the given year and month. */
export function buildMultipleMonthsData(
    viewYear: number,
    viewMonth: number,
    count: number,
    options: MonthWeeksOptions,
    names: CalendarNames = DEFAULT_CALENDAR_NAMES,
): MonthData[] {
    const months: MonthData[] = []
    const visibleMonths = new Set<string>()
    const parse = createCalendarDateParser()

    for (let i = 0; i < count; i++) {
        const date = new Date(viewYear, viewMonth + i, 1)
        visibleMonths.add(monthKey(date.getFullYear(), date.getMonth()))
    }

    for (let i = 0; i < count; i++) {
        const date = new Date(viewYear, viewMonth + i, 1)
        const y = date.getFullYear()
        const m = date.getMonth()
        const weeks = generateMonthWeeksWithParser(y, m, options, parse)

        months.push({
            year: y,
            month: m,
            monthName: names.months[m],
            weeks: count > 1 ? hideDuplicatedVisibleMonthDays(weeks, visibleMonths) : weeks,
        })
    }

    return months
}

// ── ARIA helpers ─────────────────────────────────────────────────────────────

/**
 * Build a unique DOM id for a day cell.
 * The caller supplies a component-instance namespace, not only a field name.
 * Format: `calendar-{namespace}-{YYYY-MM-DD}`
 */
export function getDayCellId(namespace: string, date: Date): string {
    const y = date.getFullYear()
    const m = String(date.getMonth() + 1).padStart(2, '0')
    const d = String(date.getDate()).padStart(2, '0')
    return `calendar-${namespace}-${y}-${m}-${d}`
}

/** Build a human-readable label for a date (e.g. "April 3, 2026"). */
export function getDateAriaLabel(date: Date, names: CalendarNames = DEFAULT_CALENDAR_NAMES): string {
    return `${names.months[date.getMonth()]} ${date.getDate()}, ${date.getFullYear()}`
}

// ── Keyboard navigation ──────────────────────────────────────────────────────

function addDays(date: Date, days: number): Date {
    return new Date(date.getFullYear(), date.getMonth(), date.getDate() + days)
}

/**
 * Resolve a date grid key to the date that should receive focus, or null when the key
 * doesn't move the focus. Enter and Space select a date, so they return null too.
 */
export function resolveDateGridNavigation(options: DateGridNavigationOptions): Date | null {
    const { key, date, weekStartsOn, shiftKey = false, rtl = false } = options

    switch (key as DateGridNavigationKey) {
        case 'ArrowLeft':
            return addDays(date, rtl ? 1 : -1)
        case 'ArrowRight':
            return addDays(date, rtl ? -1 : 1)
        case 'ArrowUp':
            return addDays(date, -7)
        case 'ArrowDown':
            return addDays(date, 7)
        case 'Home':
            return startOfWeek(date, weekStartsOn)
        case 'End':
            return endOfWeek(date, weekStartsOn)
        case 'PageUp':
            return addMonthsClamped(date, shiftKey ? -12 : -1)
        case 'PageDown':
            return addMonthsClamped(date, shiftKey ? 12 : 1)
        default:
            return null
    }
}
