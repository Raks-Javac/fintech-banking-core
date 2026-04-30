export function createWebhookService(ctx) {
  const proto = Object.getPrototypeOf(ctx);
  return {
    handleWebhookEvent(event, meta) {
      return proto.handleWebhookEvent.call(ctx, event, meta);
    }
  };
}
