export class BaseEntity {
  constructor(props = {}) {
    Object.assign(this, props);
  }
}

export class Customer extends BaseEntity {}
export class Account extends BaseEntity {}
export class Transfer extends BaseEntity {}
export class BillPayment extends BaseEntity {}
export class WebhookEvent extends BaseEntity {}
export class LedgerEntry extends BaseEntity {}
export class Counterparty extends BaseEntity {}
export class FraudFlag extends BaseEntity {}
export class ApprovalRequest extends BaseEntity {}
