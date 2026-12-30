// Work in rational hundredths until the last step. Bound optional display
// work even when a valid source decimal has a very large exponent.
export function alternate(
  value: string | null,
  unit: string | null,
  target: string,
) {
  const fahrenheit = target === '°F' && (unit === '°C' || unit === 'degC');
  const celsius = target === '°C' && (unit === '°F' || unit === 'degF');
  if (!(fahrenheit || celsius) || !value || value.length > 80) return;
  const match = /^(-?\d+)(?:\.(\d+))?(?:[eE]([+-]?\d+))?$/.exec(value);
  if (!match) return;
  const [, whole, fraction = '', exponent = '0'] = match;
  const scale = fraction.length - Number(exponent);
  if (Math.abs(scale) > 80) return;
  const numerator =
    BigInt(whole + fraction) * 10n ** BigInt(Math.max(-scale, 0));
  const denominator = 10n ** BigInt(Math.max(scale, 0));
  const n = fahrenheit
    ? 9n * numerator + 160n * denominator
    : 5n * (numerator - 32n * denominator);
  const d = (fahrenheit ? 5n : 9n) * denominator;
  const rounded = ((n < 0n ? -n : n) * 100n + d / 2n) / d;
  return (
    (n < 0n && rounded ? '-' : '') +
    String(rounded / 100n) +
    '.' +
    String(rounded % 100n).padStart(2, '0')
  );
}

export function zoned(ms: string, zone: string) {
  if (zone === 'UTC') return;
  try {
    const parts = new Intl.DateTimeFormat('en-GB', {
      timeZone: zone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      hourCycle: 'h23',
      minute: '2-digit',
      second: '2-digit',
      fractionalSecondDigits: 3,
      timeZoneName: 'longOffset',
    }).formatToParts(Number(ms));
    const t = Object.fromEntries(parts.map(({ type, value }) => [type, value]));
    return (
      [t.year, t.month, t.day].join('-') +
      ' ' +
      [t.hour, t.minute, t.second].join(':') +
      '.' +
      t.fractionalSecond +
      ' ' +
      t.timeZoneName +
      ' ' +
      zone
    );
  } catch {
    return;
  }
}
