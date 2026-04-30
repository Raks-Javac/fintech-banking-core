import { lowerAlnumHyphen, maskAccountNumber } from '../utils/normalize.js';

export class Money {
  constructor(amountKobo, currency = 'NGN') {
    if (!Number.isInteger(amountKobo) || amountKobo <= 0) {
      throw new Error('Amount must be a positive integer in kobo');
    }
    if (currency !== 'NGN') {
      throw new Error('Currency must be NGN');
    }
    this.amountKobo = amountKobo;
    this.currency = currency;
  }
}

export class AccountNumber {
  constructor(value) {
    if (!/^\d{10}$/.test(String(value))) {
      throw new Error('Account number must be exactly 10 digits');
    }
    this.value = String(value);
  }

  masked() {
    return maskAccountNumber(this.value);
  }
}

export class Reference {
  constructor(value) {
    const normalized = lowerAlnumHyphen(value);
    if (!/^[a-z0-9-]{1,100}$/.test(normalized)) {
      throw new Error('Reference is invalid');
    }
    this.value = normalized;
  }
}
