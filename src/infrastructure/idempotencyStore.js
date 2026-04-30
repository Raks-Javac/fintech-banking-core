import { hashResponse } from '../utils/crypto.js';

export class InMemoryIdempotencyStore {
  constructor() {
    this.records = new Map();
  }

  async get(key, endpointPath) {
    const record = this.records.get(`${key}:${endpointPath}`);
    if (!record) return null;
    if (record.expiresAt <= Date.now()) {
      this.records.delete(`${key}:${endpointPath}`);
      return null;
    }
    return record;
  }

  async set(key, endpointPath, response, ttlMs = 24 * 60 * 60 * 1000) {
    const composite = `${key}:${endpointPath}`;
    const record = {
      key,
      endpointPath,
      response,
      responseHash: hashResponse(response),
      createdAt: new Date().toISOString(),
      expiresAt: Date.now() + ttlMs
    };
    this.records.set(composite, record);
    return record;
  }
}
