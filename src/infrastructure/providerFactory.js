import { AnchorBankingProvider } from './providers/anchorProvider.js';
import { MockBankingProvider } from './providers/mockProvider.js';

export class BankingProviderFactory {
  constructor(config, httpClient) {
    this.config = config;
    this.httpClient = httpClient;
    this.providers = {
      anchor: new AnchorBankingProvider(config, httpClient),
      mock: new MockBankingProvider()
    };
    this.fallback = this.providers.anchor;
  }

  resolve(name = 'anchor') {
    return this.providers[name] ?? this.fallback;
  }

  resolveForCapability(name, capability) {
    const primary = this.resolve(name);
    if (primary.supports?.(capability)) return primary;
    return this.fallback;
  }
}
