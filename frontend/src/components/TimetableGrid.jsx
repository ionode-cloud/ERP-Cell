import { Edit2, Plus, Trash2 } from 'lucide-react';

const DAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

function parseMins(hhmm) {
    if (typeof hhmm !== 'string' || !hhmm.includes(':')) return null;
    const [h, m] = hhmm.split(':').map(Number);
    if (!Number.isFinite(h) || !Number.isFinite(m)) return null;
    return h * 60 + m;
}

function minsToHHMM(mins) {
    const h = Math.floor(mins / 60);
    const m = mins % 60;
    return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

function format12Hour(mins) {
    const h24 = Math.floor(mins / 60);
    const m = mins % 60;
    const period = h24 >= 12 ? 'PM' : 'AM';
    const h12 = h24 % 12 === 0 ? 12 : h24 % 12;
    return `${String(h12).padStart(2, '0')}:${String(m).padStart(2, '0')} ${period}`;
}

function getSlotVariant(entry) {
    const subj = (entry.subject || '').trim();
    if (entry.entryType === 'break' || /\b(lunch|break|recess)\b/i.test(subj)) {
        return 'break';
    }
    if (/^\s*library\s*$/i.test(subj) || (entry.entryType === 'activity' && /\blibrary\b/i.test(subj))) {
        return 'library';
    }
    if (entry.entryType === 'activity' || /\b(hobby|club|sports|nss|ncc)\b/i.test(subj)) {
        return 'activity';
    }
    if (entry.entryType === 'lab' || /\blab\b/i.test(subj)) {
        return 'lab';
    }
    return 'class';
}

function buildTimeTicks(entries) {
    const validEntries = entries
        .map(e => ({ s: parseMins(e.startTime), en: parseMins(e.endTime) }))
        .filter(({ s, en }) => s !== null && en !== null && s < en);

    if (validEntries.length === 0) {
        const emptyTicks = [];
        for (let t = 9 * 60; t <= 16 * 60; t += 30) emptyTicks.push(t);
        return emptyTicks;
    }

    const minStart = Math.min(...validEntries.map(v => v.s));
    const maxEnd = Math.max(...validEntries.map(v => v.en));

    const ticks = new Set();
    for (const { s, en } of validEntries) {
        ticks.add(s);
        ticks.add(en);
    }

    // Add 30-min interval ticks strictly inside [minStart, maxEnd] so row heights match durations
    // without adding blank rows before the earliest scheduled start time or after the latest end time
    const first30 = Math.ceil(minStart / 30) * 30;
    for (let t = first30; t < maxEnd; t += 30) {
        if (t > minStart) ticks.add(t);
    }

    return Array.from(ticks).sort((a, b) => a - b);
}

export default function TimetableGrid({
    entries = [],
    title = 'Weekly Timetable',
    subtitle = '',
    todayDay = '',
    highlightToday = false,
    editable = false,
    showClassMeta = false,
    onEmptySlotClick,
    onEditEntry,
    onDeleteEntry,
    visibleDays = DAYS
}) {
    const ticks = buildTimeTicks(entries);
    const rowCount = Math.max(0, ticks.length - 1);

    // Pre-index normalized entries per day
    const byDay = {};
    for (const day of visibleDays) {
        const dayList = entries
            .filter(e => e.dayOfWeek === day)
            .map(e => ({
                ...e,
                startMins: parseMins(e.startTime),
                endMins: parseMins(e.endTime)
            }))
            .filter(e => e.startMins !== null && e.endMins !== null && e.startMins < e.endMins)
            .sort((a, b) => a.startMins - b.startMins);

        const startGroups = new Map();
        for (const item of dayList) {
            if (!startGroups.has(item.startMins)) startGroups.set(item.startMins, []);
            startGroups.get(item.startMins).push(item);
        }
        const sortedStarts = Array.from(startGroups.keys()).sort((a, b) => a - b);

        // Track which rows are skipped because a prior rowSpan covers them
        const rowState = new Array(rowCount).fill(null); // null = empty, 'skip' = covered, object = start cell
        let skipUntilRow = -1;

        for (let r = 0; r < rowCount; r++) {
            const rowStart = ticks[r];
            if (r < skipUntilRow) {
                rowState[r] = 'skip';
                continue;
            }
            const group = startGroups.get(rowStart);
            if (!group || group.length === 0) {
                rowState[r] = null;
                continue;
            }

            const maxGroupEnd = Math.max(...group.map(g => g.endMins));
            const nextStart = sortedStarts.find(s => s > rowStart && s < maxGroupEnd);
            const effectiveEnd = nextStart !== undefined ? nextStart : maxGroupEnd;

            let span = 0;
            for (let j = r; j < rowCount && ticks[j] < effectiveEnd; j++) {
                span++;
            }
            span = Math.max(1, span);

            rowState[r] = { group, rowSpan: span };
            skipUntilRow = r + span;
        }

        byDay[day] = rowState;
    }

    return (
        <div className="tt-matrix-wrapper">
            {(title || subtitle) && (
                <div className="tt-matrix-banner">
                    {title && <h2 className="tt-matrix-title">{title}</h2>}
                    {subtitle && <p className="tt-matrix-subtitle">{subtitle}</p>}
                </div>
            )}

            <div className="tt-matrix-scroll">
                <table className="tt-matrix-table">
                    <thead>
                        <tr>
                            <th className="tt-time-header">Time</th>
                            {visibleDays.map(day => {
                                const isToday = highlightToday && todayDay === day;
                                return (
                                    <th key={day} className={isToday ? 'tt-day-today' : ''}>
                                        {day}
                                        {isToday && <span className="tt-today-pill">Today</span>}
                                    </th>
                                );
                            })}
                        </tr>
                    </thead>
                    <tbody>
                        {Array.from({ length: rowCount }).map((_, r) => {
                            const slotStart = ticks[r];
                            const slotEnd = ticks[r + 1];
                            const timeLabel = `${format12Hour(slotStart)} - ${format12Hour(slotEnd)}`;
                            // Default 1-hour suggested end time (or next slot if 30m before end)
                            const suggestedEnd = Math.min(slotStart + 60, ticks[ticks.length - 1]);

                            return (
                                <tr key={slotStart}>
                                    <td className="tt-time-cell">{timeLabel}</td>
                                    {visibleDays.map(day => {
                                        const cell = byDay[day][r];
                                        if (cell === 'skip') return null;

                                        if (!cell) {
                                            return (
                                                <td
                                                    key={day}
                                                    className={`tt-cell-empty ${editable ? 'tt-cell-clickable' : ''}`}
                                                    onClick={editable && onEmptySlotClick
                                                        ? () => onEmptySlotClick(day, minsToHHMM(slotStart), minsToHHMM(suggestedEnd))
                                                        : undefined}
                                                    title={editable ? `Add class on ${day} at ${format12Hour(slotStart)}` : undefined}
                                                >
                                                    {editable && (
                                                        <span className="tt-empty-add-hint">
                                                            <Plus size={13} /> Add
                                                        </span>
                                                    )}
                                                </td>
                                            );
                                        }

                                        const { group, rowSpan } = cell;
                                        const isTodayCol = highlightToday && todayDay === day;

                                        return (
                                            <td
                                                key={day}
                                                rowSpan={rowSpan}
                                                className={`tt-cell-filled ${isTodayCol ? 'tt-cell-today-col' : ''}`}
                                            >
                                                <div className="tt-cell-stack">
                                                    {group.map(entry => {
                                                        const variant = getSlotVariant(entry);
                                                        const isSpecial = variant === 'break' || variant === 'library' || variant === 'activity';
                                                        return (
                                                            <div key={entry._id} className={`tt-entry tt-variant-${variant}`}>
                                                                {editable && (
                                                                    <div className="tt-entry-actions">
                                                                        <button
                                                                            type="button"
                                                                            className="tt-act-btn"
                                                                            title="Edit slot"
                                                                            onClick={() => onEditEntry && onEditEntry(entry)}
                                                                        >
                                                                            <Edit2 size={12} />
                                                                        </button>
                                                                        <button
                                                                            type="button"
                                                                            className="tt-act-btn tt-act-del"
                                                                            title="Delete slot"
                                                                            onClick={() => onDeleteEntry && onDeleteEntry(entry._id)}
                                                                        >
                                                                            <Trash2 size={12} />
                                                                        </button>
                                                                    </div>
                                                                )}

                                                                <div className="tt-entry-subject">{entry.subject}</div>

                                                                {!isSpecial && entry.roomNumber && (
                                                                    <div className="tt-entry-room">Room No.-{entry.roomNumber}</div>
                                                                )}
                                                                {isSpecial && entry.roomNumber && (
                                                                    <div className="tt-entry-room">Room No.-{entry.roomNumber}</div>
                                                                )}
                                                                {entry.teacher?.name && (
                                                                    <div className="tt-entry-teacher">{entry.teacher.name}</div>
                                                                )}
                                                                {showClassMeta && (
                                                                    <div className="tt-entry-meta">
                                                                        {entry.branch?.code || entry.branch?.name || ''}
                                                                        {entry.semester ? ` · Sem ${entry.semester}` : ' · All Sem'}
                                                                        {entry.className && entry.className !== 'ALL' ? ` · ${entry.className}` : ''}
                                                                        {entry.section && entry.section !== 'ALL' ? `-${entry.section}` : ''}
                                                                    </div>
                                                                )}
                                                            </div>
                                                        );
                                                    })}
                                                </div>
                                            </td>
                                        );
                                    })}
                                </tr>
                            );
                        })}
                    </tbody>
                </table>
            </div>
        </div>
    );
}
