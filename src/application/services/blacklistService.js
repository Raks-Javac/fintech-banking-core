export function createBlacklistService(ctx) {
  const proto = Object.getPrototypeOf(ctx);
  return {
    addBlacklistEntry(dto, meta) {
      return proto.addBlacklistEntry.call(ctx, dto, meta);
    },
    ensureNotBlacklisted(bankCode, accountNumber) {
      return proto.ensureNotBlacklisted.call(ctx, bankCode, accountNumber);
    }
  };
}
