function errorResponses() {
  return {
    400: { description: 'Bad Request' },
    401: { description: 'Unauthorized' },
    403: { description: 'Forbidden' },
    404: { description: 'Not found' },
    409: { description: 'Conflict' },
    422: { description: 'Business rule violation' },
    429: { description: 'Rate limit exceeded' },
    503: { description: 'Dependency down' }
  };
}

function successResponse(description = 'OK') {
  return { description };
}

export function buildOpenApiDocument(config) {
  const successEnvelope = {
    type: 'object',
    additionalProperties: false,
    properties: {
      status: { type: 'boolean', example: true },
      message: { type: 'string', example: 'Operation successful' },
      data: { type: 'object' },
      meta: {
        type: 'object',
        additionalProperties: false,
        properties: {
          correlationId: { type: 'string', format: 'uuid' },
          timestamp: { type: 'string', format: 'date-time' }
        }
      }
    }
  };

  const errorEnvelope = {
    type: 'object',
    additionalProperties: false,
    properties: {
      status: { type: 'boolean', example: false },
      message: { type: 'string', example: 'An unexpected error occurred' },
      errors: {
        type: 'array',
        items: {
          type: 'object',
          additionalProperties: false,
          properties: {
            field: { type: 'string' },
            message: { type: 'string' }
          }
        }
      },
      meta: {
        type: 'object',
        additionalProperties: false,
        properties: {
          correlationId: { type: 'string', format: 'uuid' },
          timestamp: { type: 'string', format: 'date-time' }
        }
      }
    }
  };

  return {
    openapi: '3.0.3',
    info: {
      title: 'Banking Backend API',
      version: '0.1.0',
      description: 'UAT/development API. Use POST /auth/dev-token to mint a short-lived JWT for testing protected endpoints. Business endpoints accept plaintext JSON or an encrypted envelope {"data":"..."} and return encrypted envelopes by default. UAT-only crypto helpers are exposed at /crypto/encrypt and /crypto/decrypt for manual payload testing.'
    },
    servers: [{ url: '/' }],
    tags: [
      { name: 'Health' },
      { name: 'Auth' },
      { name: 'Crypto' },
      { name: 'Customers' },
      { name: 'KYC' },
      { name: 'Accounts' },
      { name: 'Transfers' },
      { name: 'Bills' },
      { name: 'Webhooks' }
    ],
    components: {
      schemas: {
        ApiSuccess: successEnvelope,
        ApiError: errorEnvelope,
        DevTokenRequest: {
          type: 'object',
          additionalProperties: false,
          properties: {
            sub: { type: 'string', example: 'dev-user-1' },
            role: { type: 'string', example: 'ADMIN', enum: ['ADMIN', 'OPERATOR', 'VIEWER'] },
            ttlMinutes: { type: 'integer', minimum: 1, maximum: 1440, example: 60 }
          }
        },
        DevTokenResponse: {
          type: 'object',
          additionalProperties: false,
          properties: {
            token: { type: 'string' },
            tokenType: { type: 'string', example: 'Bearer' },
            expiresInMinutes: { type: 'integer', example: 60 }
          }
        },
        CryptoPlaintextRequest: {
          type: 'object',
          additionalProperties: true,
          description: 'Any valid JSON object to encrypt.'
        },
        CryptoEncryptedRequest: {
          type: 'object',
          additionalProperties: false,
          required: ['data'],
          properties: {
            data: {
              type: 'string',
              description: 'Base64 envelope produced by the encrypt endpoint.'
            }
          }
        },
        CryptoEncryptedResponse: {
          type: 'object',
          additionalProperties: false,
          required: ['data'],
          properties: {
            data: {
              type: 'string',
              description: 'Base64 envelope produced by AES-256-GCM.'
            }
          }
        },
        CustomerIndividualRequest: {
          type: 'object',
          additionalProperties: false,
          required: ['firstName', 'lastName', 'email', 'phone', 'dateOfBirth'],
          properties: {
            firstName: { type: 'string', minLength: 1, maxLength: 100 },
            lastName: { type: 'string', minLength: 1, maxLength: 100 },
            email: { type: 'string', format: 'email', maxLength: 254 },
            phone: { type: 'string', example: '+2348012345678' },
            dateOfBirth: { type: 'string', format: 'date' }
          }
        },
        CustomerBusinessRequest: {
          type: 'object',
          additionalProperties: false,
          required: ['businessName', 'rcNumber', 'email', 'phone', 'contactName'],
          properties: {
            businessName: { type: 'string', minLength: 1, maxLength: 150 },
            rcNumber: { type: 'string', minLength: 1, maxLength: 50 },
            email: { type: 'string', format: 'email', maxLength: 254 },
            phone: { type: 'string', example: '+2348012345678' },
            contactName: { type: 'string', minLength: 1, maxLength: 150 }
          }
        },
        KycVerifyRequest: {
          type: 'object',
          additionalProperties: false,
          required: ['customerId', 'kycData'],
          properties: {
            customerId: { type: 'string' },
            kycData: {
              type: 'object',
              additionalProperties: false,
              required: ['bvn'],
              properties: {
                bvn: { type: 'string', pattern: '^\\d{11}$' },
                nin: { type: 'string', pattern: '^\\d{11}$' },
                dateOfBirth: { type: 'string', format: 'date' },
                documentNumber: { type: 'string', maxLength: 100 }
              }
            }
          }
        },
        DepositAccountRequest: {
          type: 'object',
          additionalProperties: false,
          required: ['customerId'],
          properties: {
            customerId: { type: 'string' }
          }
        },
        CounterpartyRequest: {
          type: 'object',
          additionalProperties: false,
          required: ['bankCode', 'accountNumber', 'name'],
          properties: {
            bankCode: { type: 'string', pattern: '^\\d{3}$' },
            accountNumber: { type: 'string', pattern: '^\\d{10}$' },
            name: { type: 'string', maxLength: 150 }
          }
        },
        NipTransferRequest: {
          type: 'object',
          additionalProperties: false,
          required: ['bankCode', 'accountNumber', 'amountKobo', 'reference'],
          properties: {
            bankCode: { type: 'string', pattern: '^\\d{3}$' },
            accountNumber: { type: 'string', pattern: '^\\d{10}$' },
            amountKobo: { type: 'integer', minimum: 1 },
            reference: { type: 'string', maxLength: 100, pattern: '^[a-z0-9-]+$' },
            description: { type: 'string', maxLength: 255 },
            counterpartyId: { type: 'string' }
          }
        },
        BookTransferRequest: {
          type: 'object',
          additionalProperties: false,
          required: ['fromAccountId', 'toAccountId', 'amountKobo', 'reference'],
          properties: {
            fromAccountId: { type: 'string' },
            toAccountId: { type: 'string' },
            amountKobo: { type: 'integer', minimum: 1 },
            reference: { type: 'string', maxLength: 100, pattern: '^[a-z0-9-]+$' },
            description: { type: 'string', maxLength: 255 }
          }
        },
        BulkTransferRequest: {
          type: 'object',
          additionalProperties: false,
          required: ['items'],
          properties: {
            reference: { type: 'string', maxLength: 100, pattern: '^[a-z0-9-]+$' },
            items: {
              type: 'array',
              minItems: 1,
              maxItems: 5,
              items: {
                type: 'object',
                additionalProperties: false,
                required: ['bankCode', 'accountNumber', 'amountKobo', 'reference'],
                properties: {
                  bankCode: { type: 'string', pattern: '^\\d{3}$' },
                  accountNumber: { type: 'string', pattern: '^\\d{10}$' },
                  amountKobo: { type: 'integer', minimum: 1 },
                  reference: { type: 'string', maxLength: 100, pattern: '^[a-z0-9-]+$' },
                  description: { type: 'string', maxLength: 255 }
                }
              }
            }
          }
        },
        TransferActionRequest: {
          type: 'object',
          additionalProperties: false,
          required: ['transferId'],
          properties: {
            transferId: { type: 'string' },
            notes: { type: 'string', maxLength: 500 }
          }
        },
        BillPaymentRequest: {
          type: 'object',
          additionalProperties: false,
          required: ['billerId', 'productId', 'customerId', 'amountKobo', 'reference'],
          properties: {
            billerId: { type: 'string' },
            productId: { type: 'string' },
            customerId: { type: 'string' },
            amountKobo: { type: 'integer', minimum: 1 },
            reference: { type: 'string', maxLength: 100, pattern: '^[a-z0-9-]+$' }
          }
        },
        BlacklistRequest: {
          type: 'object',
          additionalProperties: false,
          required: ['bankCode', 'accountNumber', 'reason'],
          properties: {
            bankCode: { type: 'string', pattern: '^\\d{3}$' },
            accountNumber: { type: 'string', pattern: '^\\d{10}$' },
            reason: { type: 'string', maxLength: 255 }
          }
        }
      },
      securitySchemes: {
        bearerAuth: {
          type: 'http',
          scheme: 'bearer',
          bearerFormat: 'JWT'
        }
      }
    },
    paths: {
      '/health/live': {
        get: {
          tags: ['Health'],
          summary: 'Liveness check',
          security: [],
          responses: { 200: successResponse('OK') }
        }
      },
      '/health/ready': {
        get: {
          tags: ['Health'],
          summary: 'Readiness check',
          security: [],
          responses: { 200: successResponse('OK') }
        }
      },
      '/auth/dev-token': {
        post: {
          tags: ['Auth'],
          summary: 'Mint a temporary dev JWT',
          description: 'UAT/development only. Returns a signed JWT for testing Swagger and protected endpoints. Disabled in production.',
          security: [],
          requestBody: {
            required: false,
            content: {
              'application/json': {
                schema: { $ref: '#/components/schemas/DevTokenRequest' },
                examples: {
                  default: {
                    summary: 'Default admin token',
                    value: { sub: 'dev-user-1', role: 'ADMIN', ttlMinutes: 60 }
                  }
                }
              }
            }
          },
          responses: {
            200: {
              description: 'OK',
              content: {
                'application/json': {
                  schema: { $ref: '#/components/schemas/DevTokenResponse' }
                }
              }
            },
            400: errorResponses()[400],
            403: errorResponses()[403]
          }
        }
      },
      '/crypto/encrypt': {
        post: {
          tags: ['Crypto'],
          summary: 'Encrypt a JSON payload',
          description: 'UAT/development only. Accepts a JSON object and returns an encrypted envelope in the form { data: "..." }. Useful for manually testing encrypted request bodies.',
          security: [],
          requestBody: {
            required: true,
            content: {
              'application/json': {
                schema: { $ref: '#/components/schemas/CryptoPlaintextRequest' },
                examples: {
                  default: {
                    value: { customerId: 'cus_123', amountKobo: 50000, reference: 'crypto-demo-1' }
                  }
                }
              }
            }
          },
          responses: {
            200: {
              description: 'OK',
              content: {
                'application/json': {
                  schema: { $ref: '#/components/schemas/CryptoEncryptedResponse' },
                  examples: {
                    default: {
                      value: {
                        data: 'eyJpdiI6Ii4uLiIsInRhZyI6Ii4uLiIsImNpcGhlcnRleHQiOiIuLi4ifQ=='
                      }
                    }
                  }
                }
              }
            },
            400: errorResponses()[400]
          }
        }
      },
      '/crypto/decrypt': {
        post: {
          tags: ['Crypto'],
          summary: 'Decrypt an encrypted envelope',
          description: 'UAT/development only. Accepts a { data: "..." } encrypted envelope and returns the decrypted JSON payload for inspection.',
          security: [],
          requestBody: {
            required: true,
            content: {
              'application/json': {
                schema: { $ref: '#/components/schemas/CryptoEncryptedRequest' },
                examples: {
                  default: {
                    value: { data: 'eyJpdiI6Ii4uLiIsInRhZyI6Ii4uLiIsImNpcGhlcnRleHQiOiIuLi4ifQ==' }
                  }
                }
              }
            }
          },
          responses: {
            200: {
              description: 'OK',
              content: {
                'application/json': {
                  schema: { $ref: '#/components/schemas/ApiSuccess' },
                  examples: {
                    default: {
                      value: {
                        status: true,
                        message: 'Operation successful',
                        data: {
                          customerId: 'cus_123',
                          amountKobo: 50000,
                          reference: 'crypto-demo-1'
                        },
                        meta: {
                          correlationId: '550e8400-e29b-41d4-a716-446655440000',
                          timestamp: '2026-05-01T00:00:00.000Z'
                        }
                      }
                    }
                  }
                }
              }
            },
            400: errorResponses()[400]
          }
        }
      },
      '/customers/individual': {
        post: {
          tags: ['Customers'],
          summary: 'Create an individual customer',
          description: 'Creates an individual customer profile. Requires JWT and Idempotency-Key. Unknown fields are rejected.',
          security: [{ bearerAuth: [] }],
          requestBody: {
            required: true,
            content: {
              'application/json': {
                schema: { $ref: '#/components/schemas/CustomerIndividualRequest' },
                examples: {
                  default: {
                    value: {
                      firstName: 'Ada',
                      lastName: 'Lovelace',
                      email: 'ada@example.com',
                      phone: '+2348012345678',
                      dateOfBirth: '1990-01-01'
                    }
                  }
                }
              }
            }
          },
          responses: {
            201: successResponse('Created'),
            ...errorResponses()
          }
        }
      },
      '/customers/business': {
        post: {
          tags: ['Customers'],
          summary: 'Create a business customer',
          description: 'Creates a business customer profile. Requires JWT and Idempotency-Key.',
          security: [{ bearerAuth: [] }],
          requestBody: {
            required: true,
            content: {
              'application/json': {
                schema: { $ref: '#/components/schemas/CustomerBusinessRequest' },
                examples: {
                  default: {
                    value: {
                      businessName: 'Example Ventures Ltd',
                      rcNumber: 'RC123456',
                      email: 'ops@example.com',
                      phone: '+2348012345678',
                      contactName: 'Ada Lovelace'
                    }
                  }
                }
              }
            }
          },
          responses: {
            201: successResponse('Created'),
            ...errorResponses()
          }
        }
      },
      '/kyc/verify': {
        post: {
          tags: ['KYC'],
          summary: 'Verify a customer KYC profile',
          description: 'Submits KYC data for a customer. Requires JWT and Idempotency-Key.',
          security: [{ bearerAuth: [] }],
          requestBody: {
            required: true,
            content: {
              'application/json': {
                schema: { $ref: '#/components/schemas/KycVerifyRequest' },
                examples: {
                  default: {
                    value: {
                      customerId: 'cus_123',
                      kycData: {
                        bvn: '12345678901',
                        nin: '10987654321',
                        dateOfBirth: '1990-01-01',
                        documentNumber: 'ID-12345'
                      }
                    }
                  }
                }
              }
            }
          },
          responses: {
            200: successResponse('Verified'),
            ...errorResponses()
          }
        }
      },
      '/accounts/deposit': {
        post: {
          tags: ['Accounts'],
          summary: 'Create a deposit account',
          description: 'Creates a deposit account for an existing customer. Requires JWT and Idempotency-Key.',
          security: [{ bearerAuth: [] }],
          requestBody: {
            required: true,
            content: {
              'application/json': {
                schema: { $ref: '#/components/schemas/DepositAccountRequest' },
                examples: {
                  default: { value: { customerId: 'cus_123' } }
                }
              }
            }
          },
          responses: {
            201: successResponse('Created'),
            ...errorResponses()
          }
        }
      },
      '/banks': {
        get: {
          tags: ['Transfers'],
          summary: 'List banks',
          description: 'Returns the list of supported banks. JWT required.',
          security: [{ bearerAuth: [] }],
          responses: {
            200: successResponse('OK'),
            401: errorResponses()[401],
            503: errorResponses()[503]
          }
        }
      },
      '/transfers/verify-account': {
        post: {
          tags: ['Transfers'],
          summary: 'Verify a destination account',
          description: 'Checks that a destination account exists and matches the bank code. JWT required.',
          security: [{ bearerAuth: [] }],
          requestBody: {
            required: true,
            content: {
              'application/json': {
                schema: {
                  type: 'object',
                  additionalProperties: false,
                  required: ['bankCode', 'accountNumber'],
                  properties: {
                    bankCode: { type: 'string', pattern: '^\\d{3}$' },
                    accountNumber: { type: 'string', pattern: '^\\d{10}$' }
                  }
                },
                examples: {
                  default: { value: { bankCode: '044', accountNumber: '1234567890' } }
                }
              }
            }
          },
          responses: {
            200: successResponse('Verified'),
            ...errorResponses()
          }
        }
      },
      '/counterparties': {
        post: {
          tags: ['Transfers'],
          summary: 'Create a counterparty',
          description: 'Creates a counterparty after blacklist validation. Requires JWT and Idempotency-Key.',
          security: [{ bearerAuth: [] }],
          requestBody: {
            required: true,
            content: {
              'application/json': {
                schema: { $ref: '#/components/schemas/CounterpartyRequest' },
                examples: {
                  default: {
                    value: {
                      bankCode: '044',
                      accountNumber: '1234567890',
                      name: 'Example Recipient'
                    }
                  }
                }
              }
            }
          },
          responses: {
            201: successResponse('Created'),
            ...errorResponses()
          }
        }
      },
      '/transfers/nip': {
        post: {
          tags: ['Transfers'],
          summary: 'Initiate NIP transfer',
          description: 'Initiates an external NIP transfer. Requires JWT and Idempotency-Key.',
          security: [{ bearerAuth: [] }],
          requestBody: {
            required: true,
            content: {
              'application/json': {
                schema: { $ref: '#/components/schemas/NipTransferRequest' },
                examples: {
                  default: {
                    value: {
                      bankCode: '044',
                      accountNumber: '1234567890',
                      amountKobo: 50000,
                      reference: 'nip-123e4567-e89b-12d3-a456-426614174000',
                      description: 'Vendor payout'
                    }
                  }
                }
              }
            }
          },
          responses: {
            201: successResponse('Created'),
            ...errorResponses()
          }
        }
      },
      '/transfers/book': {
        post: {
          tags: ['Transfers'],
          summary: 'Initiate book transfer',
          description: 'Initiates an internal book transfer. Requires JWT and Idempotency-Key.',
          security: [{ bearerAuth: [] }],
          requestBody: {
            required: true,
            content: {
              'application/json': {
                schema: { $ref: '#/components/schemas/BookTransferRequest' },
                examples: {
                  default: {
                    value: {
                      fromAccountId: 'acc_from',
                      toAccountId: 'acc_to',
                      amountKobo: 50000,
                      reference: 'book-123e4567-e89b-12d3-a456-426614174000',
                      description: 'Internal settlement'
                    }
                  }
                }
              }
            }
          },
          responses: {
            201: successResponse('Created'),
            ...errorResponses()
          }
        }
      },
      '/transfers/bulk': {
        post: {
          tags: ['Transfers'],
          summary: 'Initiate bulk transfer',
          description: 'Initiates a bulk transfer with up to 5 sub-transfers. Requires JWT and Idempotency-Key.',
          security: [{ bearerAuth: [] }],
          requestBody: {
            required: true,
            content: {
              'application/json': {
                schema: { $ref: '#/components/schemas/BulkTransferRequest' },
                examples: {
                  default: {
                    value: {
                      reference: 'bulk-123e4567-e89b-12d3-a456-426614174000',
                      items: [
                        {
                          bankCode: '044',
                          accountNumber: '1234567890',
                          amountKobo: 10000,
                          reference: 'bulk-item-1'
                        }
                      ]
                    }
                  }
                }
              }
            }
          },
          responses: {
            201: successResponse('Created'),
            ...errorResponses()
          }
        }
      },
      '/transfers/approve': {
        post: {
          tags: ['Transfers'],
          summary: 'Approve a transfer',
          description: 'Approves a pending transfer. Initiator cannot approve their own transfer.',
          security: [{ bearerAuth: [] }],
          requestBody: {
            required: true,
            content: {
              'application/json': {
                schema: { $ref: '#/components/schemas/TransferActionRequest' },
                examples: { default: { value: { transferId: 'trf_123', notes: 'Approved by operator' } } }
              }
            }
          },
          responses: {
            200: successResponse('Approved'),
            ...errorResponses()
          }
        }
      },
      '/transfers/reject': {
        post: {
          tags: ['Transfers'],
          summary: 'Reject a transfer',
          description: 'Rejects a pending transfer and moves it to failed state.',
          security: [{ bearerAuth: [] }],
          requestBody: {
            required: true,
            content: {
              'application/json': {
                schema: { $ref: '#/components/schemas/TransferActionRequest' },
                examples: { default: { value: { transferId: 'trf_123', notes: 'Failed compliance check' } } }
              }
            }
          },
          responses: {
            200: successResponse('Rejected'),
            ...errorResponses()
          }
        }
      },
      '/transfers/{id}': {
        get: {
          tags: ['Transfers'],
          summary: 'Get a transfer status',
          parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }],
          security: [{ bearerAuth: [] }],
          responses: {
            200: successResponse('OK'),
            401: errorResponses()[401],
            404: errorResponses()[404]
          }
        }
      },
      '/transfers/{id}/verify': {
        get: {
          tags: ['Transfers'],
          summary: 'Verify a transfer status',
          parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }],
          security: [{ bearerAuth: [] }],
          responses: {
            200: successResponse('OK'),
            401: errorResponses()[401],
            404: errorResponses()[404]
          }
        }
      },
      '/bills/billers': {
        get: {
          tags: ['Bills'],
          summary: 'List billers',
          description: 'Returns available billers. JWT required.',
          security: [{ bearerAuth: [] }],
          responses: {
            200: successResponse('OK'),
            401: errorResponses()[401]
          }
        }
      },
      '/bills/billers/{id}/products': {
        get: {
          tags: ['Bills'],
          summary: 'List biller products',
          parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }],
          security: [{ bearerAuth: [] }],
          responses: {
            200: successResponse('OK'),
            401: errorResponses()[401],
            404: errorResponses()[404]
          }
        }
      },
      '/bills/pay': {
        post: {
          tags: ['Bills'],
          summary: 'Initiate bill payment',
          description: 'Pays a biller product. Requires JWT and Idempotency-Key.',
          security: [{ bearerAuth: [] }],
          requestBody: {
            required: true,
            content: {
              'application/json': {
                schema: { $ref: '#/components/schemas/BillPaymentRequest' },
                examples: {
                  default: {
                    value: {
                      billerId: 'biller_electricity',
                      productId: 'prepaid',
                      customerId: 'cus_123',
                      amountKobo: 25000,
                      reference: 'bill-123e4567-e89b-12d3-a456-426614174000'
                    }
                  }
                }
              }
            }
          },
          responses: {
            201: successResponse('Created'),
            ...errorResponses()
          }
        }
      },
      '/blacklist': {
        post: {
          tags: ['Transfers'],
          summary: 'Add a blacklist entry',
          description: 'Adds a destination account to the blacklist. Requires ADMIN role and Idempotency-Key.',
          security: [{ bearerAuth: [] }],
          requestBody: {
            required: true,
            content: {
              'application/json': {
                schema: { $ref: '#/components/schemas/BlacklistRequest' },
                examples: {
                  default: {
                    value: {
                      bankCode: '044',
                      accountNumber: '1234567890',
                      reason: 'Fraud alert'
                    }
                  }
                }
              }
            }
          },
          responses: {
            201: successResponse('Created'),
            ...errorResponses()
          }
        }
      },
      '/webhooks/anchor': {
        post: {
          tags: ['Webhooks'],
          summary: 'Receive Anchor webhooks',
          description: 'Anchor webhook receiver. Requires allowlisted source IP and X-Anchor-Signature header.',
          security: [],
          requestBody: {
            required: true,
            content: {
              'application/json': {
                schema: {
                  type: 'object',
                  additionalProperties: true,
                  required: ['eventId', 'type'],
                  properties: {
                    eventId: { type: 'string' },
                    type: { type: 'string' }
                  }
                },
                examples: {
                  default: {
                    value: { eventId: 'evt_123', type: 'transfer.successful' }
                  }
                }
              }
            }
          },
          responses: {
            200: successResponse('Accepted'),
            400: errorResponses()[400],
            401: errorResponses()[401],
            403: errorResponses()[403],
            429: errorResponses()[429]
          }
        }
      }
    }
  };
}

export function swaggerHtml() {
  return `<!doctype html>
  <html>
    <head>
      <meta charset="utf-8" />
      <title>Banking Backend Swagger</title>
      <link rel="stylesheet" href="https://unpkg.com/swagger-ui-dist@5/swagger-ui.css" />
    </head>
    <body>
      <div id="swagger-ui"></div>
      <script src="https://unpkg.com/swagger-ui-dist@5/swagger-ui-bundle.js"></script>
      <script>
        window.onload = () => {
          SwaggerUIBundle({ url: '/openapi.json?cache=' + Date.now(), dom_id: '#swagger-ui' });
        };
      </script>
    </body>
  </html>`;
}
