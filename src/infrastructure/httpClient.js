export class HttpClient {
  constructor(config) {
    this.config = config;
    this.state = {
      failures: 0,
      openUntil: 0,
      halfOpenProbe: false
    };
  }

  async request({ method = 'GET', path, body, headers = {}, timeoutMs = 30000, retry = true }) {
    const now = Date.now();
    if (this.state.openUntil > now) {
      throw new Error('Circuit open');
    }
    if (this.state.openUntil <= now && this.state.failures >= 5 && !this.state.halfOpenProbe) {
      this.state.halfOpenProbe = true;
    }

    const url = new URL(path, this.config.anchorBaseUrl);
    let attempt = 0;
    while (attempt < 4) {
      attempt += 1;
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), timeoutMs);
      try {
        const response = await fetch(url, {
          method,
          headers: {
            'content-type': 'application/json',
            accept: 'application/json',
            'x-anchor-key': this.config.anchorApiKey,
            ...headers
          },
          body: body === undefined ? undefined : JSON.stringify(body),
          signal: controller.signal
        });
        clearTimeout(timeout);

        if (response.ok) {
          this.state.failures = 0;
          this.state.halfOpenProbe = false;
          return response;
        }

        if (!retry || ![429, 502, 503, 504].includes(response.status) || attempt >= 4) {
          if (response.status >= 500) this.tripBreaker();
          return response;
        }

        this.registerFailure();
        await sleep(backoff(attempt));
      } catch (error) {
        clearTimeout(timeout);
        if (!retry || attempt >= 4) {
          this.registerFailure();
          throw error;
        }
        this.registerFailure();
        await sleep(backoff(attempt));
      }
    }
    throw new Error('Request failed');
  }

  registerFailure() {
    this.state.failures += 1;
    if (this.state.failures >= 5) {
      this.tripBreaker();
    }
  }

  tripBreaker() {
    this.state.openUntil = Date.now() + 60 * 1000;
    this.state.halfOpenProbe = false;
  }
}

function backoff(attempt) {
  const base = [1000, 2000, 4000][attempt - 1] ?? 4000;
  const jitter = Math.floor(Math.random() * 500);
  return base + jitter;
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
