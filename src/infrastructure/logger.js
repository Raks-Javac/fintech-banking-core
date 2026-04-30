import { maskUserId } from '../utils/normalize.js';

export function createLogger(config) {
  function log(level, payload) {
    const line = {
      timestamp: new Date().toISOString(),
      level,
      service: 'banking-backend',
      environment: config.appEnv,
      ...payload,
      userId: payload.userId ? maskUserId(payload.userId) : undefined
    };
    process.stdout.write(`${JSON.stringify(line)}\n`);
  }

  return {
    info: (payload) => log('INFO', payload),
    warn: (payload) => log('WARN', payload),
    error: (payload) => log('ERROR', payload),
    debug: (payload) => {
      if (config.appEnv !== 'production') log('DEBUG', payload);
    }
  };
}
