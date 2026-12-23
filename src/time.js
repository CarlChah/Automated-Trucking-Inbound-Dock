const pad = n => String(n).padStart(2, '0');

// Minutes after midnight → "HH:MM", with the day marked once it runs past midnight.
export function clock(min) {
  const m = Math.floor(min),
    day = Math.floor(m / 1440),
    r = ((m % 1440) + 1440) % 1440;
  return `${pad(Math.floor(r / 60))}:${pad(r % 60)}${day > 0 ? ` +${day}` : ''}`;
}
