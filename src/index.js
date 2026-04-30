import { loadConfig } from './config/env.js';
import { createLogger } from './infrastructure/logger.js';
import { HttpClient } from './infrastructure/httpClient.js';
import { BankingProviderFactory } from './infrastructure/providerFactory.js';
import { InMemoryIdempotencyStore } from './infrastructure/idempotencyStore.js';
import { SlidingWindowRateLimiter } from './infrastructure/rateLimiter.js';
import { BankingService } from './application/bankingService.js';
import { createServer } from './api/server.js';

const config = loadConfig();
const logger = createLogger(config);
const httpClient = new HttpClient(config);
const providerFactory = new BankingProviderFactory(config, httpClient);
const idempotencyStore = new InMemoryIdempotencyStore();
const rateLimiter = new SlidingWindowRateLimiter();

const service = new BankingService({
  providerFactory,
  idempotencyStore,
  rateLimiter,
  logger,
  config
});

const server = createServer({ config, logger, service, idempotencyStore, rateLimiter });

server.listen(config.port, config.host, () => {
  logger.info({
    action: 'server.started',
    status: 'ok',
    correlationId: 'bootstrap',
    message: `Listening on port ${config.port}`,
    swaggerPath: config.appEnv !== 'production' ? '/docs' : null
  });
  if (config.appEnv !== 'production') {
    process.stdout.write(`Swagger UI available at http://${config.host}:${config.port}/docs\n`);
  }
});
