export class SlidingWindowRateLimiter {
  constructor() {
    this.buckets = new Map();
  }

  async check({ key, route, limit, windowMs }) {
    const composite = `${key}:${route}`;
    const now = Date.now();
    const bucket = this.buckets.get(composite) ?? [];
    const recent = bucket.filter((ts) => ts > now - windowMs);
    const allowed = recent.length < limit;
    if (allowed) recent.push(now);
    this.buckets.set(composite, recent);
    const remaining = Math.max(limit - recent.length, 0);
    const reset = recent.length === 0 ? now + windowMs : recent[0] + windowMs;
    return { allowed, limit, remaining, reset };
  }
}
