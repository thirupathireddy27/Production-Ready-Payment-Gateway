# Production-Ready Payment Gateway

## Overview
A scalable payment gateway supporting asynchronous payment processing, webhook delivery with retries, and an embeddable JS SDK.

## Features
- **Async Processing**: Uses Redis + BullMQ for handling high-throughput payment processing.
- **Webhooks**: Reliable event delivery with exponential backoff (1m, 5m, 30m, 2h) and HMAC signatures.
- **Idempotency**: Prevents duplicate transactions using `Idempotency-Key` header.
- **SDK**: Embeddable JavaScript widget for seamless checkout integration.
- **Dashboard**: Monitor transactions, configure webhooks, and retry failed deliveries.

## Tech Stack
- **Backend**: Node.js, Express, PostgreSQL, Redis, BullMQ
- **Frontend**: React, Vite
- **Infrastructure**: Docker Compose

## Setup Instructions

1. **Prerequisites**
   - Docker & Docker Compose
   - Node.js (for local development)

2. **Start Services**
   ```bash
   docker-compose up -d --build
   ```

3. **Access Endpoints**
   - API: `http://localhost:8000`
   - Dashboard: `http://localhost:3000`
   - Checkout Page: `http://localhost:3001`
   - SDK: `http://localhost:3001/checkout.js`

## API Documentation

### Create Payment
`POST /api/v1/payments`
- Headers: `X-Api-Key`, `X-Api-Secret`, `Idempotency-Key` (Optional)
- Body: `order_id`, `method`, `vpa` OR `card`
- Response: `201 Created` (Status: `pending`)

### Capture Payment
`POST /api/v1/payments/:id/capture`
- Body: `amount` (Optional)

### Create Refund
`POST /api/v1/payments/:id/refunds`
- Body: `amount`, `reason`

### Webhooks
- `GET /api/v1/webhooks`: List logs
- `POST /api/v1/webhooks/:id/retry`: Retry delivery

### Job Status
- `GET /api/v1/test/jobs/status`: View queue metrics

## Webhook Integration

### Signature Verification
Verify `X-Webhook-Signature` header using HMAC-SHA256 with your Webhook Secret.
```javascript
const signature = crypto.createHmac('sha256', secret).update(JSON.stringify(payload)).digest('hex');
```

## SDK Integration

```html
<script src="http://localhost:3001/checkout.js"></script>
<script>
  const gateway = new PaymentGateway({
    key: 'pk_test_...',
    orderId: 'order_123',
    onSuccess: (data) => console.log(data),
    onFailure: (err) => console.error(err)
  });
  gateway.open();
</script>
```

## Testing
- Use `TEST_MODE=true` in `docker-compose.yml` to simulate predictable outcomes.
- Use `WEBHOOK_RETRY_INTERVALS_TEST=true` to speed up retry cycle testing.
