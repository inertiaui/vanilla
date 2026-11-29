import {
    addMonthsClamped,
    buildMultipleMonthsData,
    createDayInfo,
    DEFAULT_CALENDAR_NAMES,
    endOfWeek,
    formatDateString,
    generateMonthWeeks,
    getDateAriaLabel,
    getDateMarker,
    getDayCellId,
    getTimeParts,
    getWeekNumber,
    initialCalendarDate,
    isDateDisabled,
    isDateHighlighted,
    isDateInRange,
    isDateRangeEnd,
    isDateRangeStart,
    isDateSelected,
    isSameDay,
    orderDayNames,
    parseDate,
    resolveDateGridNavigation,
    startOfWeek,
    type CalendarNames,
    type Marker,
    type MonthWeeksOptions,
} from '../src/calendar'

const dutchNames: CalendarNames = {
    months: [
        'januari',
        'februari',
        'maart',
        'april',
        'mei',
        'juni',
        'juli',
        'augustus',
        'september',
        'oktober',
        'november',
        'december',
    ],
    shortMonths: ['jan', 'feb', 'mrt', 'apr', 'mei', 'jun', 'jul', 'aug', 'sep', 'okt', 'nov', 'dec'],
}

const dayNames = ['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa']

function dateParts(date: Date): [number, number, number, number, number, number] {
    return [date.getFullYear(), date.getMonth(), date.getDate(), date.getHours(), date.getMinutes(), date.getSeconds()]
}

function dateKey(date: Date): string {
    return [
        date.getFullYear(),
        String(date.getMonth() + 1).padStart(2, '0'),
        String(date.getDate()).padStart(2, '0'),
    ].join('-')
}

function monthOptions(overrides: Partial<MonthWeeksOptions> = {}): MonthWeeksOptions {
    return {
        weekStartsOn: 1,
        fixedWeeks: false,
        mode: 'single',
        selectedDates: [],
        hoverDate: null,
        focusedDate: null,
        ...overrides,
    }
}

describe('parseDate', () => {
    it('parses date-only, month-only, datetime, slash, and ISO values', () => {
        expect(dateParts(parseDate('2024-02-03')!)).toEqual([2024, 1, 3, 0, 0, 0])
        expect(dateParts(parseDate('2024/02/03')!)).toEqual([2024, 1, 3, 0, 0, 0])
        expect(dateParts(parseDate('2024-02')!)).toEqual([2024, 1, 1, 0, 0, 0])
        expect(dateParts(parseDate('2024-02-03 04:05:06')!)).toEqual([2024, 1, 3, 4, 5, 6])
        expect(dateParts(parseDate('2024-02-03T04:05')!)).toEqual([2024, 1, 3, 4, 5, 0])

        const isoDate = parseDate('2024-02-03T04:05:06.000Z')
        expect(isoDate).toBeInstanceOf(Date)
    })

    it('returns null for empty or invalid values', () => {
        expect(parseDate('')).toBeNull()
        expect(parseDate('not a date')).toBeNull()
    })

    it('round-trips supported custom value formats without relying on browser date parsing', () => {
        expect(dateParts(parseDate('03/02/2024', 'DD/MM/YYYY')!)).toEqual([2024, 1, 3, 0, 0, 0])
        expect(dateParts(parseDate('Feb 3, 2024 14:05:06', 'MMM D, YYYY HH:mm:ss')!)).toEqual([2024, 1, 3, 14, 5, 6])
        expect(dateParts(parseDate('February 03, 24', 'MMMM DD, YY')!)).toEqual([2024, 1, 3, 0, 0, 0])
        expect(parseDate('31/02/2024', 'DD/MM/YYYY')).toBeNull()
        expect(parseDate('2024-02-03', 'DD/MM/YYYY')).toBeNull()
    })

    it('parses month names from the given names', () => {
        expect(dateParts(parseDate('3 maart 2024', 'D MMMM YYYY', dutchNames)!)).toEqual([2024, 2, 3, 0, 0, 0])
        expect(dateParts(parseDate('3 MRT 2024', 'D MMM YYYY', dutchNames)!)).toEqual([2024, 2, 3, 0, 0, 0])
        expect(parseDate('3 March 2024', 'D MMMM YYYY', dutchNames)).toBeNull()
        expect(dateParts(parseDate('3 March 2024', 'D MMMM YYYY')!)).toEqual([2024, 2, 3, 0, 0, 0])
    })

    it('keeps native parsing for datetimes before the year 100', () => {
        // The Date constructor would map the year 99 to 1999.
        expect(parseDate('0099-01-01T04:05')!.getFullYear()).toBe(99)
        expect(parseDate('0099-01-01T04:05')!.getTime()).toBe(new Date('0099-01-01T04:05').getTime())
    })

    it('parses local dates on both sides of UTC', () => {
        const originalTimezone = process.env.TZ

        try {
            for (const [timezone, offset] of [
                ['America/New_York', 300],
                ['Asia/Tokyo', -540],
            ] as const) {
                process.env.TZ = timezone
                expect(new Date(2024, 0, 1).getTimezoneOffset()).toBe(offset)

                for (const value of ['2024-02-03', '2024/02/03', '2024-02']) {
                    const date = parseDate(value)!
                    expect([date.getFullYear(), date.getMonth(), date.getDate(), date.getHours()]).toEqual([
                        2024,
                        1,
                        value === '2024-02' ? 1 : 3,
                        0,
                    ])
                }

                expect(parseDate('2024-02-03T04:05:06Z')!.toISOString()).toBe('2024-02-03T04:05:06.000Z')

                for (const value of ['2024-03-10 02:30', '2024-11-03 01:17']) {
                    const time = value.slice(11).split(':').map(Number)
                    expect(getTimeParts(parseDate(value)!, value)).toEqual(time)
                }

                const instant = '2024-06-01T00:30:00+14:00'
                const parsed = parseDate(instant)!
                expect(getTimeParts(parsed, instant)).toEqual([parsed.getHours(), parsed.getMinutes()])

                expect(formatDateString(new Date(2024, 4, 15), 'MMM D, YYYY')).toBe('May 15, 2024')
                expect(formatDateString(new Date(2024, 11, 15), 'MMMM D, YYYY')).toBe('December 15, 2024')
            }
        } finally {
            if (originalTimezone === undefined) delete process.env.TZ
            else process.env.TZ = originalTimezone
        }
    })
})

describe('calendar date formatting', () => {
    it('formats date and time tokens with month names', () => {
        const date = new Date(2024, 6, 5, 9, 8, 7)

        expect(formatDateString(date, 'YYYY YY MMMM MMM MM M DD D HH:mm:ss')).toBe(
            '2024 24 July Jul 07 7 05 5 09:08:07',
        )
        expect(getDateAriaLabel(date)).toBe('July 5, 2024')
        expect(getDayCellId('booking_date', date)).toBe('calendar-booking_date-2024-07-05')
    })

    it('formats and labels dates with the given names', () => {
        const date = new Date(2024, 2, 3)

        expect(formatDateString(date, 'D MMMM YYYY', dutchNames)).toBe('3 maart 2024')
        expect(getDateAriaLabel(date, dutchNames)).toBe('maart 3, 2024')
        expect(DEFAULT_CALENDAR_NAMES.months[2]).toBe('March')
        expect(DEFAULT_CALENDAR_NAMES.shortMonths[2]).toBe('Mar')
    })
})

describe('calendar week helpers', () => {
    it('orders day names and computes week boundaries from the configured start day', () => {
        const date = new Date(2024, 6, 10)

        expect(orderDayNames(dayNames, 1)).toEqual(['Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa', 'Su'])
        expect(orderDayNames(dayNames, 6)).toEqual(['Sa', 'Su', 'Mo', 'Tu', 'We', 'Th', 'Fr'])
        expect(orderDayNames(dayNames, 0)).toEqual(dayNames)
        expect(orderDayNames(dayNames, 0)).not.toBe(dayNames)
        expect(dateKey(startOfWeek(date, 1))).toBe('2024-07-08')
        expect(dateKey(endOfWeek(date, 1))).toBe('2024-07-14')
        expect(dateKey(startOfWeek(date, 0))).toBe('2024-07-07')
        expect(dateKey(endOfWeek(date, 0))).toBe('2024-07-13')
    })

    it('clamps month additions and reports ISO week numbers', () => {
        expect(dateKey(addMonthsClamped(new Date(2024, 0, 31), 1))).toBe('2024-02-29')
        expect(dateKey(addMonthsClamped(new Date(2023, 0, 31), 1))).toBe('2023-02-28')
        expect(getWeekNumber(new Date(2024, 0, 4))).toBe(1)
        expect(getWeekNumber(new Date(2024, 11, 31))).toBe(1)
    })
})

describe('calendar selection and range state', () => {
    const july10 = new Date(2024, 6, 10)
    const july12 = new Date(2024, 6, 12)
    const july15 = new Date(2024, 6, 15)

    it('matches selected dates by local day', () => {
        expect(isSameDay(july10, new Date(2024, 6, 10, 23, 59))).toBe(true)
        expect(isDateSelected(new Date(2024, 6, 10, 12), [july10])).toBe(true)
        expect(isDateSelected(july12, [july10])).toBe(false)
    })

    it('marks exclusive range interiors, starts, and ends including hover ranges', () => {
        expect(isDateInRange(july12, 'range', [july10, july15], null)).toBe(true)
        expect(isDateInRange(july10, 'range', [july10, july15], null)).toBe(false)
        expect(isDateInRange(july12, 'range', [july15, july10], null)).toBe(true)
        expect(isDateInRange(july12, 'range', [july10], july15)).toBe(true)
        expect(isDateInRange(july12, 'single', [july10, july15], null)).toBe(false)
        expect(isDateRangeStart(july10, 'range', [july10, july15])).toBe(true)
        expect(isDateRangeEnd(july15, 'range', [july10, july15], null)).toBe(true)
        expect(isDateRangeEnd(july15, 'range', [july10], july15)).toBe(true)
    })
})

describe('calendar disabled, marker, and highlighted state', () => {
    it('evaluates disabled state from field, min, max, and explicit dates', () => {
        expect(isDateDisabled(new Date(2024, 6, 10), { fieldDisabled: true })).toBe(true)
        expect(isDateDisabled(new Date(2024, 6, 9), { minDate: '2024-07-10' })).toBe(true)
        expect(isDateDisabled(new Date(2024, 6, 16), { maxDate: '2024-07-15' })).toBe(true)
        expect(isDateDisabled(new Date(2024, 6, 12), { disabledDates: ['2024-07-12'] })).toBe(true)
        expect(isDateDisabled(new Date(2024, 6, 12), { minDate: '2024-07-10', maxDate: '2024-07-15' })).toBe(false)
    })

    it('matches markers and highlighted dates by day', () => {
        expect(
            getDateMarker(new Date(2024, 6, 12, 15), [
                {
                    date: '2024-07-12',
                    color: 'blue',
                    tooltip: 'Launch day',
                },
            ]),
        ).toEqual({
            color: 'blue',
            tooltip: 'Launch day',
        })
        expect(getDateMarker(new Date(2024, 6, 13), [{ date: '2024-07-12', color: 'blue' }])).toBeNull()
        expect(isDateHighlighted(new Date(2024, 6, 12, 15), ['2024-07-12'])).toBe(true)
        expect(isDateHighlighted(new Date(2024, 6, 13), ['2024-07-12'])).toBe(false)
    })

    it('combines day state in createDayInfo', () => {
        const date = new Date(2024, 6, 12)
        const day = createDayInfo(
            date,
            true,
            monthOptions({
                mode: 'range',
                selectedDates: [new Date(2024, 6, 10), new Date(2024, 6, 15)],
                focusedDate: date,
                disabledDates: ['2024-07-12'],
                markers: [{ date: '2024-07-12', tooltip: 'Blocked' }],
                highlightedDates: ['2024-07-12'],
            }),
        )

        expect(day.date).toBe(date)
        expect(day.isCurrentMonth).toBe(true)
        expect(day.isSelected).toBe(false)
        expect(day.isInRange).toBe(true)
        expect(day.isRangeStart).toBe(false)
        expect(day.isRangeEnd).toBe(false)
        expect(day.isDisabled).toBe(true)
        expect(day.isFocused).toBe(true)
        expect(day.marker).toEqual({ color: undefined, tooltip: 'Blocked' })
        expect(day.isHighlighted).toBe(true)
    })
})

describe('month and week grid generation', () => {
    it('generates leading, current, and trailing days using the requested week start', () => {
        const weeks = generateMonthWeeks(2024, 6, monthOptions())

        expect(weeks).toHaveLength(5)
        expect(weeks[0].days.map((day) => dateKey(day.date))).toEqual([
            '2024-07-01',
            '2024-07-02',
            '2024-07-03',
            '2024-07-04',
            '2024-07-05',
            '2024-07-06',
            '2024-07-07',
        ])
        expect(weeks.at(-1)!.days.map((day) => dateKey(day.date))).toEqual([
            '2024-07-29',
            '2024-07-30',
            '2024-07-31',
            '2024-08-01',
            '2024-08-02',
            '2024-08-03',
            '2024-08-04',
        ])
        expect(weeks[0].weekNumber).toBe(27)
        expect(
            weeks
                .at(-1)!
                .days.slice(3)
                .every((day) => !day.isCurrentMonth),
        ).toBe(true)
    })

    it('pads fixed week calendars to six rows', () => {
        const weeks = generateMonthWeeks(2024, 1, monthOptions({ fixedWeeks: true, weekStartsOn: 0 }))

        expect(weeks).toHaveLength(6)
        expect(weeks[0].days.map((day) => dateKey(day.date))).toEqual([
            '2024-01-28',
            '2024-01-29',
            '2024-01-30',
            '2024-01-31',
            '2024-02-01',
            '2024-02-02',
            '2024-02-03',
        ])
        expect(weeks.at(-1)!.days.map((day) => dateKey(day.date))).toEqual([
            '2024-03-03',
            '2024-03-04',
            '2024-03-05',
            '2024-03-06',
            '2024-03-07',
            '2024-03-08',
            '2024-03-09',
        ])
    })

    it('builds consecutive month data with month names', () => {
        const months = buildMultipleMonthsData(2024, 11, 2, monthOptions())

        expect(months.map((month) => [month.year, month.month, month.monthName])).toEqual([
            [2024, 11, 'December'],
            [2025, 0, 'January'],
        ])
        expect(months[0].weeks.length).toBeGreaterThan(0)
        expect(months[1].weeks.length).toBeGreaterThan(0)
    })

    it('builds month data with the given names', () => {
        const months = buildMultipleMonthsData(2024, 11, 2, monthOptions(), dutchNames)

        expect(months.map((month) => month.monthName)).toEqual(['december', 'januari'])
    })

    it('hides outside-month duplicates when adjacent months are rendered together', () => {
        const months = buildMultipleMonthsData(
            2024,
            6,
            2,
            monthOptions({
                mode: 'range',
                selectedDates: [new Date(2024, 6, 30), new Date(2024, 7, 2)],
                focusedDate: new Date(2024, 6, 30),
                fixedWeeks: true,
            }),
        )
        const julyGridAugustFirst = months[0].weeks
            .flatMap((week) => week.days)
            .find((day) => dateKey(day.date) === '2024-08-01')!
        const augustGridJulyThirtieth = months[1].weeks
            .flatMap((week) => week.days)
            .find((day) => dateKey(day.date) === '2024-07-30')!
        const augustGridAugustFirst = months[1].weeks
            .flatMap((week) => week.days)
            .find((day) => dateKey(day.date) === '2024-08-01' && day.isCurrentMonth)!

        expect(julyGridAugustFirst.isHiddenOutsideMonth).toBe(true)
        expect(julyGridAugustFirst.isInRange).toBe(false)
        expect(augustGridJulyThirtieth.isHiddenOutsideMonth).toBe(true)
        expect(augustGridJulyThirtieth.isSelected).toBe(false)
        expect(augustGridJulyThirtieth.isFocused).toBe(false)
        expect(augustGridAugustFirst.isHiddenOutsideMonth).toBe(false)
        expect(augustGridAugustFirst.isInRange).toBe(true)
    })
})

describe('initialCalendarDate', () => {
    it('prefers a selected date, then a parsed openTo date, then today', () => {
        const selected = new Date(2024, 6, 12)
        const selectedResult = initialCalendarDate([selected], '2024-08-01')

        expect(selectedResult).not.toBe(selected)
        expect(dateKey(selectedResult)).toBe('2024-07-12')
        expect(dateKey(initialCalendarDate([], '2024-08-01'))).toBe('2024-08-01')
        expect(initialCalendarDate([], 'invalid')).toBeInstanceOf(Date)
    })
})

describe('operation-scoped date parsing', () => {
    afterEach(() => vi.unstubAllGlobals())

    it('parses each encountered raw string once across a multi-month operation, then starts fresh', () => {
        const disabledDates = Array.from({ length: 32 }, (_, index) => `2040-01-${index + 1}`)
        const markers = Array.from({ length: 32 }, (_, index) => ({
            date: `2050-01-${index + 1}`,
            tooltip: `${index}`,
        }))
        const config = monthOptions({ fixedWeeks: true, disabledDates, highlightedDates: disabledDates, markers })
        const NativeDate = Date
        let inputParses = 0
        // This counter depends on parseDate's constructor shape; re-derive counts if that implementation changes.
        vi.stubGlobal(
            'Date',
            new Proxy(NativeDate, {
                construct(target, args, newTarget) {
                    // All fixture strings take parseDate's numeric local-date constructor path.
                    // Calendar cells are in 2024, so their Date construction is excluded.
                    if (args.length === 3 && (args[0] === 2040 || args[0] === 2050)) inputParses++
                    return Reflect.construct(target, args, newTarget)
                },
            }),
        )

        expect(buildMultipleMonthsData(2024, 0, 0, config)).toEqual([])
        expect(inputParses).toBe(0)
        const months = buildMultipleMonthsData(2024, 0, 3, config)
        expect(months.flatMap((month) => month.weeks.flatMap((week) => week.days))).toHaveLength(126)
        expect(inputParses).toBe(64)
        buildMultipleMonthsData(2024, 0, 3, config)
        expect(inputParses).toBe(128)
    })

    it('caches invalid results inside one grid but keeps direct helper calls uncached', () => {
        const NativeDate = Date
        let invalidParses = 0
        // This counter depends on parseDate's constructor shape; re-derive counts if that implementation changes.
        vi.stubGlobal(
            'Date',
            new Proxy(NativeDate, {
                construct(target, args, newTarget) {
                    if (args[0] === 'not a date') invalidParses++
                    return Reflect.construct(target, args, newTarget)
                },
            }),
        )
        const config = monthOptions({
            fixedWeeks: true,
            minDate: 'not a date',
            disabledDates: ['not a date'],
            markers: [{ date: 'not a date' }],
        })
        generateMonthWeeks(2024, 6, config)
        expect(invalidParses).toBe(1)
        isDateDisabled(new Date(2024, 6, 10), { minDate: 'not a date' })
        isDateDisabled(new Date(2024, 6, 10), { minDate: 'not a date' })
        expect(invalidParses).toBe(3)
    })

    it.each([2, 9, 10])('matches the uncached public day helper around DST-relevant month %i', (month) => {
        const config = monthOptions({
            fixedWeeks: true,
            mode: 'range',
            selectedDates: [new Date(2024, month, 8, 12), new Date(2024, month, 20, 12)],
            focusedDate: new Date(2024, month, 10),
            minDate: `2024-${month + 1}-05 12:30:00`,
            maxDate: `2024-${month + 1}-25 12:30:00`,
            disabledDates: ['not a date', '2024-02-31', '2024/03/10', '2024-03', '2024-03-10T00:30:00.000Z'],
            highlightedDates: ['2024-10-27', '2024-11-03T23:30:00-05:00'],
            markers: [
                { date: '2024-03-10', color: 'red', tooltip: 'first' },
                { date: '2024/03/10', color: 'blue', tooltip: 'later' },
                { date: 'not a date', tooltip: 'invalid' },
            ],
        })
        const days = generateMonthWeeks(2024, month, config).flatMap((week) => week.days)
        expect(new Set(days.map((day) => dateKey(day.date))).size).toBe(42)
        for (const day of days) {
            expect(day).toEqual(createDayInfo(day.date, day.isCurrentMonth, config))
        }
        expect(days.find((day) => day.isCurrentMonth && day.date.getDate() === 5)?.isDisabled).toBe(true)
        expect(days.find((day) => day.isCurrentMonth && day.date.getDate() === 25)?.isDisabled).toBe(false)
    })

    it('preserves first-marker precedence, fresh result objects and in-place changes between calls', () => {
        const config = monthOptions({
            fixedWeeks: true,
            disabledDates: ['not a date'],
            markers: [{ date: '2024-07-10' }, { date: '2024/07/10', color: 'blue', tooltip: 'later' }],
        })
        const day = () =>
            generateMonthWeeks(2024, 6, config)
                .flatMap((week) => week.days)
                .find((entry) => dateKey(entry.date) === '2024-07-10')!
        const first = day()
        expect(first.marker).toEqual({ color: undefined, tooltip: undefined })
        expect(first.isDisabled).toBe(false)
        config.disabledDates!.push('2024-07-10')
        config.markers![0].tooltip = 'updated'
        const second = day()
        expect(second.isDisabled).toBe(true)
        expect(second.marker).toEqual({ color: undefined, tooltip: 'updated' })
        expect(second.marker).not.toBe(first.marker)
        expect(getDateMarker(second.date, config.markers)).toEqual(second.marker)
        // Unformatted parsing intentionally accepts overflow today; do not tighten validation.
        expect(dateKey(parseDate('2024-02-31')!)).toBe('2024-03-02')
    })

    it('retains per-day array extension callbacks and disabled short-circuiting', () => {
        const dates = ['2040-01-01']
        const calls: string[] = []
        Object.defineProperty(dates, 'some', {
            value: function (this: string[], ...args: Parameters<string[]['some']>) {
                calls.push('some')
                return Array.prototype.some.apply(this, args)
            },
        })
        generateMonthWeeks(2024, 6, monthOptions({ fixedWeeks: true, disabledDates: dates }))
        expect(calls).toHaveLength(42)
        calls.length = 0
        generateMonthWeeks(2024, 6, monthOptions({ fixedWeeks: true, disabled: true, disabledDates: dates }))
        expect(calls).toEqual([])
    })

    it('reads changing bound getters for each day within the same operation', () => {
        const config = monthOptions({ fixedWeeks: true })
        const bounds = ['2024-07-01', '2024-07-20']
        const reads: string[] = []
        Object.defineProperty(config, 'minDate', {
            enumerable: true,
            get() {
                const value = bounds[reads.length % bounds.length]
                reads.push(value)
                return value
            },
        })

        const days = generateMonthWeeks(2024, 6, config).flatMap((week) => week.days)

        expect(days).toHaveLength(42)
        expect(reads).toEqual(Array.from({ length: 42 }, (_, index) => bounds[index % bounds.length]))
        expect(days[0].isDisabled).toBe(false)
        expect(days[1].isDisabled).toBe(true)
        for (const [index, day] of days.entries()) {
            const minDate = new Date(2024, 6, index % bounds.length === 0 ? 1 : 20)
            expect(day.isDisabled).toBe(day.date < minDate)
        }
    })

    it('retains markers.find dispatch and predicate short-circuiting even for disabled fields', () => {
        const markers: Marker[] = [
            { date: '2050-01-01', tooltip: 'outside the grid' },
            { date: '2024-07-10', tooltip: 'first' },
            { date: '2024/07/10', color: 'blue', tooltip: 'later' },
        ]
        const visitsByDay: number[][] = []
        Object.defineProperty(markers, 'find', {
            value: function (
                this: Marker[],
                predicate: (marker: Marker, index: number, array: Marker[]) => unknown,
                thisArg?: unknown,
            ) {
                const visits: number[] = []
                visitsByDay.push(visits)
                return Array.prototype.find.call(this, (marker: Marker, index: number, array: Marker[]) => {
                    visits.push(index)
                    return predicate.call(thisArg, marker, index, array)
                })
            },
        })

        const days = generateMonthWeeks(2024, 6, monthOptions({ fixedWeeks: true, disabled: true, markers })).flatMap(
            (week) => week.days,
        )
        const matchingDay = days.findIndex((day) => dateKey(day.date) === '2024-07-10')

        expect(days).toHaveLength(42)
        expect(days.every((day) => day.isDisabled)).toBe(true)
        expect(matchingDay).toBeGreaterThanOrEqual(0)
        expect(visitsByDay).toEqual(days.map((_, index) => (index === matchingDay ? [0, 1] : [0, 1, 2])))
        expect(days[matchingDay].marker).toEqual({ color: undefined, tooltip: 'first' })
    })
})

describe('resolveDateGridNavigation', () => {
    const navigate = (
        key: string,
        date: Date,
        options: { weekStartsOn?: number; shiftKey?: boolean; rtl?: boolean } = {},
    ) => {
        const result = resolveDateGridNavigation({ key, date, weekStartsOn: 1, ...options })
        return result ? dateKey(result) : null
    }

    it('moves by a day with the arrow keys and swaps them in a right-to-left grid', () => {
        const date = new Date(2024, 6, 10)

        expect(navigate('ArrowLeft', date)).toBe('2024-07-09')
        expect(navigate('ArrowRight', date)).toBe('2024-07-11')
        expect(navigate('ArrowLeft', date, { rtl: true })).toBe('2024-07-11')
        expect(navigate('ArrowRight', date, { rtl: true })).toBe('2024-07-09')
        expect(navigate('ArrowLeft', new Date(2024, 6, 1))).toBe('2024-06-30')
        expect(navigate('ArrowRight', new Date(2024, 6, 31), { rtl: false })).toBe('2024-08-01')
    })

    it('moves by a week with the up and down arrow keys, in either direction', () => {
        expect(navigate('ArrowUp', new Date(2024, 6, 3))).toBe('2024-06-26')
        expect(navigate('ArrowDown', new Date(2024, 6, 29))).toBe('2024-08-05')
        expect(navigate('ArrowUp', new Date(2024, 6, 3), { rtl: true })).toBe('2024-06-26')
        expect(navigate('ArrowDown', new Date(2024, 6, 29), { rtl: true })).toBe('2024-08-05')
    })

    it('moves to the start and end of the week from the configured start day', () => {
        // Sunday, July 14, 2024: the first day of a Sunday week, but the last day of a Monday week.
        const sunday = new Date(2024, 6, 14)

        expect(navigate('Home', sunday, { weekStartsOn: 0 })).toBe('2024-07-14')
        expect(navigate('End', sunday, { weekStartsOn: 0 })).toBe('2024-07-20')
        expect(navigate('Home', sunday, { weekStartsOn: 1 })).toBe('2024-07-08')
        expect(navigate('End', sunday, { weekStartsOn: 1 })).toBe('2024-07-14')

        const wednesday = new Date(2024, 6, 10)

        expect(navigate('Home', wednesday, { weekStartsOn: 0 })).toBe('2024-07-07')
        expect(navigate('End', wednesday, { weekStartsOn: 0 })).toBe('2024-07-13')
        expect(navigate('Home', wednesday, { weekStartsOn: 1 })).toBe('2024-07-08')
        expect(navigate('End', wednesday, { weekStartsOn: 1 })).toBe('2024-07-14')
    })

    it('moves by a month with the page keys and by a year with Shift, clamping the day', () => {
        expect(navigate('PageDown', new Date(2024, 0, 31))).toBe('2024-02-29')
        expect(navigate('PageDown', new Date(2023, 0, 31))).toBe('2023-02-28')
        expect(navigate('PageUp', new Date(2024, 2, 31))).toBe('2024-02-29')
        expect(navigate('PageUp', new Date(2024, 0, 15))).toBe('2023-12-15')
        expect(navigate('PageUp', new Date(2024, 1, 29), { shiftKey: true })).toBe('2023-02-28')
        expect(navigate('PageDown', new Date(2024, 1, 29), { shiftKey: true })).toBe('2025-02-28')
    })

    it('returns null for keys that do not move the focus', () => {
        const date = new Date(2024, 6, 10)

        for (const key of ['Enter', ' ', 'Space', 'Escape', 'Tab', 'a', 'Shift']) {
            expect(resolveDateGridNavigation({ key, date, weekStartsOn: 1 })).toBeNull()
        }
    })

    it('returns a new date at local midnight without changing the given date', () => {
        const date = new Date(2024, 6, 10, 15, 30)
        const result = resolveDateGridNavigation({ key: 'ArrowRight', date, weekStartsOn: 1 })!

        expect(result).not.toBe(date)
        expect(dateParts(result)).toEqual([2024, 6, 11, 0, 0, 0])
        expect(dateParts(date)).toEqual([2024, 6, 10, 15, 30, 0])
    })
})
