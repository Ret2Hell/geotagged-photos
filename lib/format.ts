// Display helpers shared by the photo dialog, comments and user menu.

const dateTime = new Intl.DateTimeFormat(undefined, {
    dateStyle: "medium",
    timeStyle: "short",
});

export function formatDateTime(iso: string) {
    return dateTime.format(new Date(iso));
}

const relative = new Intl.RelativeTimeFormat(undefined, { numeric: "auto" });
const UNITS: [Intl.RelativeTimeFormatUnit, number][] = [
    ["year", 365 * 24 * 60 * 60],
    ["month", 30 * 24 * 60 * 60],
    ["week", 7 * 24 * 60 * 60],
    ["day", 24 * 60 * 60],
    ["hour", 60 * 60],
    ["minute", 60],
];

// "just now", "5 minutes ago", "yesterday", "last month"…
export function formatRelativeTime(iso: string, now = Date.now()) {
    const seconds = (new Date(iso).getTime() - now) / 1000;
    for (const [unit, size] of UNITS)
        if (Math.abs(seconds) >= size)
            return relative.format(Math.round(seconds / size), unit);
    return "just now";
}

// 48.87197° N, 6.76294° E
export function formatCoordinates(latitude: number, longitude: number) {
    const lat = `${Math.abs(latitude).toFixed(5)}° ${latitude >= 0 ? "N" : "S"}`;
    const lng = `${Math.abs(longitude).toFixed(5)}° ${longitude >= 0 ? "E" : "W"}`;
    return `${lat}, ${lng}`;
}

// Up to two initials for an avatar: "Ada Lovelace" → "AL".
export function initials(name: string) {
    const letters = name
        .trim()
        .split(/\s+/)
        .filter(Boolean)
        .map((part) => part[0]?.toUpperCase() ?? "");
    if (letters.length === 0) return "?";
    if (letters.length === 1) return letters[0] ?? "?";
    return `${letters[0]}${letters.at(-1)}`;
}
