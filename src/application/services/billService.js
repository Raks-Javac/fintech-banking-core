export function createBillService(ctx) {
  const proto = Object.getPrototypeOf(ctx);
  return {
    listBillers() {
      return proto.listBillers.call(ctx);
    },
    listProducts(billerId) {
      return proto.listProducts.call(ctx, billerId);
    },
    initiateBillPayment(dto, meta) {
      return proto.initiateBillPayment.call(ctx, dto, meta);
    }
  };
}
