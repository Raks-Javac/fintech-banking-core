const CONTROL_CHARS = /[\u0000-\u001f\u007f]/g;
const TAGS = /<[^>]*>/g;

export function sanitizeString(value) {
  if (value === undefined || value === null) return value;
  return String(value)
    .replace(TAGS, '')
    .replace(CONTROL_CHARS, '')
    .trim();
}

export function maskAccountNumber(value) {
  const str = String(value ?? '');
  if (str.length <= 4) return `****${str}`;
  return `****${str.slice(-4)}`;
}

export function maskUserId(value) {
  const str = String(value ?? '');
  if (str.length <= 4) return `****${str}`;
  return `****${str.slice(-4)}`;
}

export function lowerAlnumHyphen(value) {
  return String(value ?? '').toLowerCase().replace(/[^a-z0-9-]/g, '');
}
