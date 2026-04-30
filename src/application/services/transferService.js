export function createTransferService(ctx) {
  const proto = Object.getPrototypeOf(ctx);
  return {
    listBanks() {
      return proto.listBanks.call(ctx);
    },
    verifyAccount(bankCode, accountNumber) {
      return proto.verifyAccount.call(ctx, bankCode, accountNumber);
    },
    createCounterparty(dto, meta) {
      return proto.createCounterparty.call(ctx, dto, meta);
    },
    initiateNipTransfer(dto, meta) {
      return proto.initiateNipTransfer.call(ctx, dto, meta);
    },
    initiateBookTransfer(dto, meta) {
      return proto.initiateBookTransfer.call(ctx, dto, meta);
    },
    initiateBulkTransfer(dto, meta) {
      return proto.initiateBulkTransfer.call(ctx, dto, meta);
    },
    initiateTransfer(type, dto, meta) {
      return proto.initiateTransfer.call(ctx, type, dto, meta);
    },
    verifyTransfer(transferId) {
      return proto.verifyTransfer.call(ctx, transferId);
    },
    getTransferStatus(transferId) {
      return proto.getTransferStatus.call(ctx, transferId);
    },
    approveTransfer(transferId, notes, meta) {
      return proto.approveTransfer.call(ctx, transferId, notes, meta);
    },
    rejectTransfer(transferId, notes, meta) {
      return proto.rejectTransfer.call(ctx, transferId, notes, meta);
    },
    listFraudFlags() {
      return proto.listFraudFlags.call(ctx);
    }
  };
}
