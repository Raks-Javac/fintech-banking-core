export class AnchorBankingProvider {
  constructor(config, httpClient) {
    this.name = 'anchor';
    this.version = 'v1';
    this.config = config;
    this.httpClient = httpClient;
  }

  supports(capability) {
    return ['customers', 'kyc', 'accounts', 'transfers', 'bills', 'webhooks'].includes(capability);
  }

  async listBanks() {
    const response = await this.httpClient.request({
      method: 'GET',
      path: '/banks'
    });
    return { provider: this.name, data: await response.json() };
  }
}
