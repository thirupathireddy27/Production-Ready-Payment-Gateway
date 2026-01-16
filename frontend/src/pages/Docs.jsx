import React from 'react';
import { Link } from 'react-router-dom';

const Docs = () => {
    return (
        <div className="container" data-test-id="api-docs">
            <header style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '2rem' }}>
                <h1>Integration Guide</h1>
                <nav>
                    <Link to="/dashboard" style={{ color: 'white', marginRight: '1rem' }}>Dashboard</Link>
                    <Link to="/dashboard/webhooks" style={{ color: 'white' }}>Webhooks</Link>
                </nav>
            </header>

            <div className="card" style={{ marginBottom: '2rem' }}>
                <section data-test-id="section-create-order" style={{ marginBottom: '2rem' }}>
                    <h3>1. Create Order</h3>
                    <p>Create an order from your backend to get an order ID.</p>
                    <pre data-test-id="code-snippet-create-order" style={{ background: '#111', padding: '1rem', borderRadius: '4px', overflowX: 'auto' }}>
                        {`curl -X POST http://localhost:8000/api/v1/orders \\
  -H "X-Api-Key: key_test_abc123" \\
  -H "X-Api-Secret: secret_test_xyz789" \\
  -H "Content-Type: application/json" \\
  -d '{
    "amount": 50000,
    "currency": "INR",
    "receipt": "receipt_123"
  }'`}
                    </pre>
                </section>

                <section data-test-id="section-sdk-integration" style={{ marginBottom: '2rem' }}>
                    <h3>2. SDK Integration</h3>
                    <p>Embed the checkout widget on your frontend.</p>
                    <pre data-test-id="code-snippet-sdk" style={{ background: '#111', padding: '1rem', borderRadius: '4px', overflowX: 'auto' }}>
                        {`<script src="http://localhost:3001/checkout.js"></script>
<script>
const checkout = new PaymentGateway({
  key: 'key_test_abc123',
  orderId: 'order_xyz',
  onSuccess: (response) => {
    console.log('Payment ID:', response.paymentId);
  }
});
checkout.open();
</script>`}
                    </pre>
                </section>

                <section data-test-id="section-webhook-verification">
                    <h3>3. Verify Webhook Signature</h3>
                    <p>Securely verify webhooks using HMAC-SHA256.</p>
                    <pre data-test-id="code-snippet-webhook" style={{ background: '#111', padding: '1rem', borderRadius: '4px', overflowX: 'auto' }}>
                        {`const crypto = require('crypto');

function verifyWebhook(payload, signature, secret) {
  const expectedSignature = crypto
    .createHmac('sha256', secret)
    .update(JSON.stringify(payload))
    .digest('hex');
  
  return signature === expectedSignature;
}`}
                    </pre>
                </section>
            </div>
        </div>
    );
};

export default Docs;
