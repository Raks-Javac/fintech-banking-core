import http from 'node:http';
import { buildOpenApiDocument, swaggerHtml } from './openapi.js';
import { success, failure } from './response.js';
import { parseJsonBody, sanitizeBody, requireIdempotencyKey, createRequestContext, verifyWebhookSignature, encryptJsonPayload, readApiRequestBody, readRawBody } from './middleware.js';
import { uuidv4 } from '../utils/crypto.js';
import { verifyJwt, signJwt } from '../infrastructure/jwt.js';

function unwrapPayload(payload) {
  if (typeof payload === 'string') {
    try {
      return JSON.parse(payload);
    } catch {
      return payload;
    }
  }
  return payload;
}

function json(res, status, payload, headers = {}, options = {}) {
  const secret = options.secret;
  const encrypt = options.encrypt ?? true;
  const body = unwrapPayload(payload);
  const output = encrypt ? encryptJsonPayload(body, secret) : body;
  res.writeHead(status, { 'content-type': 'application/json', ...headers });
  res.end(JSON.stringify(output));
}

function text(res, status, payload, headers = {}) {
  res.writeHead(status, { 'content-type': 'text/html; charset=utf-8', ...headers });
  res.end(payload);
}

function routeMatch(method, urlPath) {
  return `${method.toUpperCase()} ${urlPath}`;
}

export function createServer({ config, logger, service, idempotencyStore, rateLimiter }) {
  const openapi = buildOpenApiDocument(config);
  const payloadSecret = config.payloadEncryptionSecret || config.jwtSecret;
  const routes = {
    'POST /customers/individual': { limit: 5, windowMs: 60 * 60 * 1000, keyScope: 'user' },
    'POST /customers/business': { limit: 5, windowMs: 60 * 60 * 1000, keyScope: 'user' },
    'POST /accounts/deposit': { limit: 20, windowMs: 60 * 60 * 1000, keyScope: 'user' },
    'POST /kyc/verify': { limit: 3, windowMs: 24 * 60 * 60 * 1000, keyScope: 'user' },
    'POST /counterparties': { limit: 20, windowMs: 60 * 60 * 1000, keyScope: 'user' },
    'POST /transfers/nip': { limit: 10, windowMs: 60 * 1000, keyScope: 'user' },
    'POST /transfers/book': { limit: 20, windowMs: 60 * 1000, keyScope: 'user' },
    'POST /transfers/bulk': { limit: 1, windowMs: 60 * 1000, keyScope: 'user' },
    'POST /transfers/approve': { limit: 20, windowMs: 60 * 1000, keyScope: 'user' },
    'POST /transfers/reject': { limit: 20, windowMs: 60 * 1000, keyScope: 'user' },
    'POST /bills/pay': { limit: 10, windowMs: 60 * 1000, keyScope: 'user' },
    'POST /blacklist': { limit: 10, windowMs: 60 * 60 * 1000, keyScope: 'user' },
    'POST /crypto/encrypt': { limit: 30, windowMs: 60 * 1000, keyScope: 'ip' },
    'POST /crypto/decrypt': { limit: 30, windowMs: 60 * 1000, keyScope: 'ip' },
    'POST /webhooks/anchor': { limit: 1000, windowMs: 60 * 1000, keyScope: 'ip' }
  };
  const burstRoutes = {
    'POST /customers/individual': { limit: 3, windowMs: 5 * 60 * 1000, keyScope: 'user' },
    'POST /customers/business': { limit: 3, windowMs: 5 * 60 * 1000, keyScope: 'user' },
    'POST /accounts/deposit': { limit: 3, windowMs: 5 * 60 * 1000, keyScope: 'user' },
    'POST /kyc/verify': { limit: 2, windowMs: 5 * 60 * 1000, keyScope: 'user' },
    'POST /counterparties': { limit: 3, windowMs: 5 * 60 * 1000, keyScope: 'user' },
    'POST /transfers/approve': { limit: 5, windowMs: 5 * 60 * 1000, keyScope: 'user' },
    'POST /transfers/reject': { limit: 5, windowMs: 5 * 60 * 1000, keyScope: 'user' },
    'POST /bills/pay': { limit: 3, windowMs: 5 * 60 * 1000, keyScope: 'user' },
    'POST /blacklist': { limit: 3, windowMs: 5 * 60 * 1000, keyScope: 'user' },
    'POST /crypto/encrypt': { limit: 10, windowMs: 5 * 60 * 1000, keyScope: 'ip' },
    'POST /crypto/decrypt': { limit: 10, windowMs: 5 * 60 * 1000, keyScope: 'ip' },
    'POST /auth/dev-token': { limit: 5, windowMs: 5 * 60 * 1000, keyScope: 'ip' }
  };

  const server = http.createServer(async (req, res) => {
    const correlationId = req.headers['x-correlation-id']?.toString() || uuidv4();
    const meta = {
      correlationId,
      timestamp: new Date().toISOString(),
      userId: null,
      role: null,
      ipAddress: String(req.headers['x-forwarded-for'] ?? req.socket.remoteAddress ?? 'unknown'),
      userAgent: String(req.headers['user-agent'] ?? '')
    };
    res.setHeader('x-correlation-id', correlationId);
    res.setHeader('x-ratelimit-limit', '0');
    res.setHeader('x-ratelimit-remaining', '0');
    res.setHeader('x-ratelimit-reset', String(Math.ceil(Date.now() / 1000)));

    try {
      const url = new URL(req.url, `http://${req.headers.host}`);
      const pathname = url.pathname;
      const routeKey = routeMatch(req.method, pathname);
      const limitRule = routes[routeKey];
      const burstRule = burstRoutes[routeKey];
      const publicRoute = pathname.startsWith('/health/') || pathname === '/webhooks/anchor' || (config.appEnv !== 'production' && (pathname === '/docs' || pathname === '/openapi.json' || pathname === '/auth/dev-token' || pathname === '/crypto/encrypt' || pathname === '/crypto/decrypt'));
      if (!publicRoute) {
        const authHeader = String(req.headers.authorization ?? '');
        const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7) : '';
        if (!token) {
          return json(res, 401, failure({ message: 'Unauthorized', meta }), {}, { secret: payloadSecret });
        }
        try {
          req.user = verifyJwt(token, config.jwtSecret);
          meta.userId = req.user.sub ?? null;
          meta.role = req.user.role ?? null;
        } catch {
          return json(res, 401, failure({ message: 'Unauthorized', meta }), {}, { secret: payloadSecret });
        }
      }
      if (routeKey === 'POST /webhooks/anchor') {
        if (!config.anchorAllowedIps.includes(String(req.headers['x-forwarded-for'] ?? req.socket.remoteAddress ?? ''))) {
          logger.warn({ action: 'webhook.rejected_ip', correlationId });
          return json(res, 403, failure({ message: 'Forbidden', meta }), {}, { secret: payloadSecret });
        }
        const rate = await rateLimiter.check({
          key: String(req.headers['x-forwarded-for'] ?? req.socket.remoteAddress ?? 'unknown'),
          route: routeKey,
          limit: routes[routeKey].limit,
          windowMs: routes[routeKey].windowMs
        });
        res.setHeader('x-ratelimit-limit', String(rate.limit));
        res.setHeader('x-ratelimit-remaining', String(rate.remaining));
        res.setHeader('x-ratelimit-reset', String(Math.ceil(rate.reset / 1000)));
        if (!rate.allowed) {
          res.setHeader('retry-after', String(Math.max(Math.ceil((rate.reset - Date.now()) / 1000), 1)));
          return json(res, 429, failure({ message: 'Rate limit exceeded', meta }), {}, { secret: payloadSecret });
        }
      }
      if (burstRule) {
        const burstKey = burstRule.keyScope === 'ip'
          ? String(req.headers['x-forwarded-for'] ?? req.socket.remoteAddress ?? 'unknown')
          : String(req.headers['x-user-id'] ?? req.user?.sub ?? 'anonymous');
        const burst = await rateLimiter.check({
          key: burstKey,
          route: `${routeKey}:burst`,
          limit: burstRule.limit,
          windowMs: burstRule.windowMs
        });
        res.setHeader('x-ratelimit-limit', String(burst.limit));
        res.setHeader('x-ratelimit-remaining', String(burst.remaining));
        res.setHeader('x-ratelimit-reset', String(Math.ceil(burst.reset / 1000)));
        if (!burst.allowed) {
          res.setHeader('retry-after', String(Math.max(Math.ceil((burst.reset - Date.now()) / 1000), 1)));
          return json(res, 429, failure({ message: 'Rate limit exceeded', meta }), {}, { secret: payloadSecret });
        }
      }
      if (limitRule && routeKey !== 'POST /webhooks/anchor') {
        const limitKey = limitRule.keyScope === 'ip'
          ? String(req.headers['x-forwarded-for'] ?? req.socket.remoteAddress ?? 'unknown')
          : String(req.headers['x-user-id'] ?? req.user?.sub ?? 'anonymous');
        const rate = await rateLimiter.check({ key: limitKey, route: routeKey, limit: limitRule.limit, windowMs: limitRule.windowMs });
        res.setHeader('x-ratelimit-limit', String(rate.limit));
        res.setHeader('x-ratelimit-remaining', String(rate.remaining));
        res.setHeader('x-ratelimit-reset', String(Math.ceil(rate.reset / 1000)));
        if (!rate.allowed) {
          res.setHeader('retry-after', String(Math.max(Math.ceil((rate.reset - Date.now()) / 1000), 1)));
          return json(res, 429, failure({ message: 'Rate limit exceeded', meta }), {}, { secret: payloadSecret });
        }
      }
      if (!limitRule) {
        res.setHeader('x-ratelimit-limit', '0');
        res.setHeader('x-ratelimit-remaining', '0');
        res.setHeader('x-ratelimit-reset', String(Math.ceil(Date.now() / 1000)));
      }

      if (pathname === '/openapi.json' && config.appEnv !== 'production') {
        return json(res, 200, openapi, { 'cache-control': 'no-store' }, { encrypt: false });
      }

      if (pathname === '/docs' && config.appEnv !== 'production') {
        return text(res, 200, swaggerHtml(), { 'cache-control': 'no-store' });
      }

      if (pathname === '/auth/dev-token' && config.appEnv !== 'production') {
        const body = sanitizeBody(await readApiRequestBody(req, payloadSecret, { allowPlaintext: true }));
        const subject = String(body.sub ?? 'dev-user');
        const role = String(body.role ?? 'ADMIN');
        const ttlMinutes = Number.isInteger(body.ttlMinutes) && body.ttlMinutes > 0 ? body.ttlMinutes : 60;
        const token = signJwt(
          {
            sub: subject,
            role,
            exp: Math.floor(Date.now() / 1000) + ttlMinutes * 60
          },
          config.jwtSecret
        );
        return json(res, 200, success({ meta, data: { token, tokenType: 'Bearer', expiresInMinutes: ttlMinutes } }), {}, { secret: payloadSecret });
      }

      if (pathname === '/crypto/encrypt' && config.appEnv !== 'production') {
        const body = sanitizeBody(await readApiRequestBody(req, payloadSecret, { allowPlaintext: true }));
        return json(res, 200, encryptJsonPayload(body, payloadSecret), {}, { encrypt: false });
      }

      if (pathname === '/crypto/decrypt' && config.appEnv !== 'production') {
        try {
          const decrypted = sanitizeBody(await readApiRequestBody(req, payloadSecret, { allowPlaintext: false }));
          return json(res, 200, success({ meta, data: decrypted }), {}, { encrypt: false });
        } catch {
          return json(res, 400, failure({ message: 'Invalid encrypted payload', meta }), {}, { secret: payloadSecret });
        }
      }

      if (routeMatch(req.method, pathname) === 'GET /health/live') {
        return json(res, 200, success({ meta, data: { status: 'alive' } }), {}, { encrypt: false });
      }

      if (routeMatch(req.method, pathname) === 'GET /health/ready') {
        return json(res, 200, success({ meta, data: { db: 'degraded', redis: 'degraded', anchor: 'degraded', circuit: 'closed' } }), {}, { encrypt: false });
      }

      if (routeKey === 'POST /webhooks/anchor') {
        const rawBody = await readRawBody(req);
        let event;
        try {
          event = sanitizeBody(parseJsonBody(rawBody));
        } catch {
          return json(res, 400, failure({ message: 'Malformed webhook payload', meta }), {}, { secret: payloadSecret });
        }
        const signature = req.headers['x-anchor-signature'];
        if (!verifyWebhookSignature(rawBody, config.anchorWebhookSecret, signature)) {
          logger.warn({ action: 'webhook.invalid_signature', correlationId });
          return json(res, 401, failure({ message: 'Invalid webhook signature', meta }), {}, { secret: payloadSecret });
        }
        setImmediate(() => {
          service.handleWebhookEvent(event, meta).catch((error) => {
            logger.error({ action: 'webhook.processing_failed', correlationId, error: String(error?.message ?? error) });
          });
        });
        return json(res, 200, success({ meta, data: { accepted: true } }), {}, { encrypt: false });
      }

      if (pathname.startsWith('/customers') || pathname.startsWith('/accounts') || pathname.startsWith('/transfers') || pathname.startsWith('/bills') || pathname.startsWith('/kyc') || pathname.startsWith('/counterparties') || pathname.startsWith('/blacklist')) {
        const idempotencyKey = requireIdempotencyKey(req, res, meta, payloadSecret);
        if (!idempotencyKey) return;
        const cached = await idempotencyStore.get(idempotencyKey, `${req.method}:${pathname}`);
        if (cached) {
          return json(res, 200, cached.response, {}, { secret: payloadSecret });
        }
      }

      if (routeKey === 'POST /customers/individual') {
        const body = sanitizeBody(await readApiRequestBody(req, payloadSecret, { allowPlaintext: true }));
        const result = await service.createIndividualCustomer(body, meta);
        const response = JSON.parse(success({ meta, data: result }));
        await idempotencyStore.set(req.headers['idempotency-key'], `${req.method}:${pathname}`, response);
        return json(res, 201, response, {}, { secret: payloadSecret });
      }

      if (routeKey === 'POST /customers/business') {
        const body = sanitizeBody(await readApiRequestBody(req, payloadSecret, { allowPlaintext: true }));
        const result = await service.createBusinessCustomer(body, meta);
        const response = JSON.parse(success({ meta, data: result }));
        await idempotencyStore.set(req.headers['idempotency-key'], `${req.method}:${pathname}`, response);
        return json(res, 201, response, {}, { secret: payloadSecret });
      }

      if (req.method === 'GET' && pathname.startsWith('/customers/')) {
        const customer = await service.getCustomer(pathname.split('/')[2]);
        if (!customer) return json(res, 404, failure({ message: 'Not found', meta }), {}, { secret: payloadSecret });
        return json(res, 200, success({ meta, data: customer }), {}, { secret: payloadSecret });
      }

      if (routeKey === 'POST /accounts/deposit') {
        const body = sanitizeBody(await readApiRequestBody(req, payloadSecret, { allowPlaintext: true }));
        const result = await service.createDepositAccount(body.customerId, meta);
        const response = JSON.parse(success({ meta, data: result }));
        await idempotencyStore.set(req.headers['idempotency-key'], `${req.method}:${pathname}`, response);
        return json(res, 201, response, {}, { secret: payloadSecret });
      }

      if (routeKey === 'POST /kyc/verify') {
        const body = sanitizeBody(await readApiRequestBody(req, payloadSecret, { allowPlaintext: true }));
        const result = await service.verifyIndividualCustomer(body.customerId, body.kycData, meta);
        const response = JSON.parse(success({ meta, data: result }));
        await idempotencyStore.set(req.headers['idempotency-key'], `${req.method}:${pathname}`, response);
        return json(res, 200, response, {}, { secret: payloadSecret });
      }

      if (req.method === 'GET' && pathname.startsWith('/kyc/status/')) {
        const result = await service.getKycStatus(pathname.split('/')[3]);
        return json(res, 200, success({ meta, data: result }), {}, { secret: payloadSecret });
      }

      if (routeKey === 'POST /counterparties') {
        const body = sanitizeBody(await readApiRequestBody(req, payloadSecret, { allowPlaintext: true }));
        const result = await service.createCounterparty(body, meta);
        const response = JSON.parse(success({ meta, data: result }));
        await idempotencyStore.set(req.headers['idempotency-key'], `${req.method}:${pathname}`, response);
        return json(res, 201, response, {}, { secret: payloadSecret });
      }

      if (req.method === 'GET' && pathname.startsWith('/accounts/') && pathname.endsWith('/balance')) {
        const result = await service.getAccountBalance(pathname.split('/')[2]);
        return json(res, 200, success({ meta, data: result }), {}, { secret: payloadSecret });
      }

      if (routeMatch(req.method, pathname) === 'GET /banks') {
        const result = await service.listBanks();
        return json(res, 200, success({ meta, data: result }), {}, { secret: payloadSecret });
      }

      if (routeMatch(req.method, pathname) === 'POST /transfers/verify-account') {
        const body = sanitizeBody(await readApiRequestBody(req, payloadSecret, { allowPlaintext: true }));
        const result = await service.verifyAccount(body.bankCode, body.accountNumber);
        return json(res, 200, success({ meta, data: result }), {}, { secret: payloadSecret });
      }

      if (routeKey === 'POST /transfers/nip') {
        const body = sanitizeBody(await readApiRequestBody(req, payloadSecret, { allowPlaintext: true }));
        const result = await service.initiateNipTransfer(body, meta);
        const response = JSON.parse(success({ meta, data: result }));
        await idempotencyStore.set(req.headers['idempotency-key'], `${req.method}:${pathname}`, response);
        return json(res, 201, response, {}, { secret: payloadSecret });
      }

      if (routeKey === 'POST /transfers/book') {
        const body = sanitizeBody(await readApiRequestBody(req, payloadSecret, { allowPlaintext: true }));
        const result = await service.initiateBookTransfer(body, meta);
        const response = JSON.parse(success({ meta, data: result }));
        await idempotencyStore.set(req.headers['idempotency-key'], `${req.method}:${pathname}`, response);
        return json(res, 201, response, {}, { secret: payloadSecret });
      }

      if (routeKey === 'POST /transfers/bulk') {
        const body = sanitizeBody(await readApiRequestBody(req, payloadSecret, { allowPlaintext: true }));
        const result = await service.initiateBulkTransfer(body, meta);
        const response = JSON.parse(success({ meta, data: result }));
        await idempotencyStore.set(req.headers['idempotency-key'], `${req.method}:${pathname}`, response);
        return json(res, 201, response, {}, { secret: payloadSecret });
      }

      if (routeKey === 'POST /transfers/approve') {
        const body = sanitizeBody(await readApiRequestBody(req, payloadSecret, { allowPlaintext: true }));
        const result = await service.approveTransfer(body.transferId, body.notes, meta);
        const response = JSON.parse(success({ meta, data: result }));
        await idempotencyStore.set(req.headers['idempotency-key'], `${req.method}:${pathname}`, response);
        return json(res, 200, response, {}, { secret: payloadSecret });
      }

      if (routeKey === 'POST /transfers/reject') {
        const body = sanitizeBody(await readApiRequestBody(req, payloadSecret, { allowPlaintext: true }));
        const result = await service.rejectTransfer(body.transferId, body.notes, meta);
        const response = JSON.parse(success({ meta, data: result }));
        await idempotencyStore.set(req.headers['idempotency-key'], `${req.method}:${pathname}`, response);
        return json(res, 200, response, {}, { secret: payloadSecret });
      }

      if (routeMatch(req.method, pathname) === 'GET /bills/billers') {
        const result = await service.listBillers();
        return json(res, 200, success({ meta, data: result }), {}, { secret: payloadSecret });
      }

      if (req.method === 'GET' && pathname.startsWith('/bills/billers/') && pathname.endsWith('/products')) {
        const result = await service.listProducts(pathname.split('/')[3]);
        return json(res, 200, success({ meta, data: result }), {}, { secret: payloadSecret });
      }

      if (routeKey === 'POST /bills/pay') {
        const body = sanitizeBody(await readApiRequestBody(req, payloadSecret, { allowPlaintext: true }));
        const result = await service.initiateBillPayment(body, meta);
        const response = JSON.parse(success({ meta, data: result }));
        await idempotencyStore.set(req.headers['idempotency-key'], `${req.method}:${pathname}`, response);
        return json(res, 201, response, {}, { secret: payloadSecret });
      }

      if (routeKey === 'POST /blacklist') {
        const body = sanitizeBody(await readApiRequestBody(req, payloadSecret, { allowPlaintext: true }));
        const result = await service.addBlacklistEntry(body, meta);
        const response = JSON.parse(success({ meta, data: result }));
        await idempotencyStore.set(req.headers['idempotency-key'], `${req.method}:${pathname}`, response);
        return json(res, 201, response, {}, { secret: payloadSecret });
      }

      if (req.method === 'GET' && pathname.startsWith('/transfers/')) {
        if (pathname.endsWith('/verify')) {
          const transfer = await service.verifyTransfer(pathname.split('/')[2]);
          return json(res, 200, success({ meta, data: transfer }), {}, { secret: payloadSecret });
        }
        if (pathname.endsWith('/approve') || pathname.endsWith('/reject')) {
          return json(res, 404, failure({ message: 'Not found', meta }), {}, { secret: payloadSecret });
        }
        const transfer = await service.getTransferStatus(pathname.split('/')[2]);
        if (!transfer) return json(res, 404, failure({ message: 'Not found', meta }), {}, { secret: payloadSecret });
        return json(res, 200, success({ meta, data: transfer }), {}, { secret: payloadSecret });
      }

      if (routeMatch(req.method, pathname) === 'GET /') {
        return json(res, 200, success({ meta, data: { swagger: config.appEnv !== 'production' ? '/docs' : null } }), {}, { secret: payloadSecret });
      }

      return json(res, 404, failure({ message: 'Not found', meta }), {}, { secret: payloadSecret });
    } catch (error) {
      logger.error({ action: 'request.failed', error: String(error?.message ?? error), correlationId });
      return json(res, 500, failure({ message: 'An unexpected error occurred', meta }), {}, { secret: payloadSecret });
    }
  });

  return server;
}
