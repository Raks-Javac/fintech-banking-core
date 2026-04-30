export class MockBankingProvider {
  constructor() {
    this.name = 'mock';
    this.version = 'v1';
  }

  supports(capability) {
    return ['customers', 'accounts', 'transfers', 'bills'].includes(capability);
  }
}
