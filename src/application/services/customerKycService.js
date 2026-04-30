export function createCustomerKycService(ctx) {
  const proto = Object.getPrototypeOf(ctx);
  return {
    createIndividualCustomer(dto, meta) {
      return proto.createIndividualCustomer.call(ctx, dto, meta);
    },
    createBusinessCustomer(dto, meta) {
      return proto.createBusinessCustomer.call(ctx, dto, meta);
    },
    createCustomer(kind, dto, meta) {
      return proto.createCustomer.call(ctx, kind, dto, meta);
    },
    verifyIndividualCustomer(customerId, kycData, meta) {
      return proto.verifyIndividualCustomer.call(ctx, customerId, kycData, meta);
    },
    getCustomer(customerId) {
      return proto.getCustomer.call(ctx, customerId);
    },
    getKycStatus(customerId) {
      return proto.getKycStatus.call(ctx, customerId);
    },
    createDepositAccount(customerId, meta) {
      return proto.createDepositAccount.call(ctx, customerId, meta);
    },
    getAccount(accountId) {
      return proto.getAccount.call(ctx, accountId);
    },
    getAccountBalance(accountId) {
      return proto.getAccountBalance.call(ctx, accountId);
    }
  };
}
