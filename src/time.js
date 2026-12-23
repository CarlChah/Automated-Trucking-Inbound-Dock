const pad = n => String(n).padStart(2, '0');

// Minutes after midnight → "HH:MM", with the day marked once it runs past midnight.
export function clock(min) {
  const m = Math.floor(min), day = Math.floor(m / 1440), r = ((m % 1440) + 1440) % 1440;
  return `${pad(Math.floor(r / 60))}:${pad(r % 60)}${day > 0 ? ` +${day}` : ''}`;
}
export function parseClock(text) {
  const m = /^(\d{1,2}):(\d{2})$/.exec(String(text).trim());
  return m && +m[1] < 24 && +m[2] < 60 ? +m[1] * 60 + +m[2] : null;
}
