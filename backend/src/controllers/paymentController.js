const db = require('../config/db');
const { generateId } = require('../utils/helpers');
const { validateVPA, validateLuhn, getCardNetwork, validateExpiry } = require('../utils/validation');
const { paymentQueue, refundQueue } = require('../config/queue');

// Helper to save idempotency response
const saveIdempotencyResponse = async (key, merchantId, statusCode, body) => {
    if (!key) return;
    try {
        const responseObj = { status_code: statusCode, body: body };
        // expires_at = created_at + 24 hours
        // DB default created_at is NOW. We need to set expires_at.
        const expiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000);

        await db.query(
            `INSERT INTO idempotency_keys (key, merchant_id, response, expires_at)
             VALUES ($1, $2, $3, $4)
             ON CONFLICT (key, merchant_id) DO NOTHING`,
            [key, merchantId, responseObj, expiresAt]
        );
    } catch (e) {
        console.error('Failed to save idempotency key:', e);
    }
};

const createPayment = async (req, res) => {
    const { order_id, method, vpa, card } = req.body;
    const merchantId = req.merchant.id;

    // 1. Validate Order
    let order;
    try {
        const result = await db.query('SELECT * FROM orders WHERE id = $1', [order_id]);
        if (result.rows.length === 0) {
            return res.status(404).json({ error: { code: 'NOT_FOUND_ERROR', description: 'Order not found' } });
        }
        order = result.rows[0];
        if (order.merchant_id !== merchantId) {
            return res.status(404).json({ error: { code: 'NOT_FOUND_ERROR', description: 'Order not found' } });
        }
    } catch (err) {
        return res.status(500).json({ error: { code: 'SERVER_ERROR', description: err.message } });
    }

    // 2. Validate Payment Method
    let paymentDetails = {};
    if (method === 'upi') {
        if (!vpa || !validateVPA(vpa)) {
            return res.status(400).json({ error: { code: 'INVALID_VPA', description: 'Invalid VPA format' } });
        }
        paymentDetails.vpa = vpa;
    } else if (method === 'card') {
        if (!card || !card.number || !card.expiry_month || !card.expiry_year || !card.cvv || !card.holder_name) {
            return res.status(400).json({ error: { code: 'BAD_REQUEST_ERROR', description: 'Missing card details' } });
        }

        if (!validateLuhn(card.number)) {
            return res.status(400).json({ error: { code: 'INVALID_CARD', description: 'Card validation failed' } });
        }

        if (!validateExpiry(card.expiry_month, card.expiry_year)) {
            return res.status(400).json({ error: { code: 'EXPIRED_CARD', description: 'Card expired' } });
        }

        paymentDetails.card_network = getCardNetwork(card.number);
        paymentDetails.card_last4 = card.number.slice(-4);
    } else {
        return res.status(400).json({ error: { code: 'BAD_REQUEST_ERROR', description: 'Invalid payment method' } });
    }

    // 3. Create Payment Record (Pending)
    const paymentId = generateId('pay_');
    const amount = order.amount;
    const currency = order.currency;

    try {
        const query = `
      INSERT INTO payments 
      (id, order_id, merchant_id, amount, currency, method, status, vpa, card_network, card_last4, captured)
      VALUES ($1, $2, $3, $4, $5, $6, 'pending', $7, $8, $9, false)
      RETURNING *
    `;
        const values = [
            paymentId, order_id, merchantId, amount, currency, method,
            paymentDetails.vpa || null,
            paymentDetails.card_network || null,
            paymentDetails.card_last4 || null
        ];

        const result = await db.query(query, values);
        const payment = result.rows[0];

        // 4. Enqueue Job
        await paymentQueue.add('processPayment', { paymentId: payment.id });

        // 5. Response
        const responseBody = {
            ...payment,
            created_at: new Date(payment.created_at).toISOString(),
            updated_at: new Date(payment.updated_at).toISOString()
        };

        if (req.idempotencyKey) {
            await saveIdempotencyResponse(req.idempotencyKey, merchantId, 201, responseBody);
        }

        res.status(201).json(responseBody);

    } catch (error) {
        console.error('Payment Error:', error);
        res.status(500).json({ error: { code: 'SERVER_ERROR', description: error.message } });
    }
};

const capturePayment = async (req, res) => {
    const { id } = req.params;
    const { amount } = req.body;
    const merchantId = req.merchant.id;

    try {
        const result = await db.query('SELECT * FROM payments WHERE id = $1 AND merchant_id = $2', [id, merchantId]);
        if (result.rows.length === 0) {
            return res.status(404).json({ error: { code: 'NOT_FOUND_ERROR', description: 'Payment not found' } });
        }
        const payment = result.rows[0];

        // "Payment status must be 'success'" (logic from Refund, but implies Capture also needs Success?)
        // Usually capture is done after Authorized (manual flow), but here we just toggle 'captured'.
        // Requirement: "Update captured field to true... Error if not in capturable state"
        // Implicitly 'capturable state' means 'success' and 'catured' is false.

        if (payment.status !== 'success' || payment.captured) {
            return res.status(400).json({
                error: {
                    code: 'BAD_REQUEST_ERROR',
                    description: 'Payment not in capturable state'
                }
            });
        }

        if (amount && amount !== payment.amount) {
            // Optional: Validate amount matches? Or partial capture? Prompt doesn't specify.
            // Usually full capture.
        }

        const updateRes = await db.query(
            `UPDATE payments SET captured = true, updated_at = CURRENT_TIMESTAMP WHERE id = $1 RETURNING *`,
            [id]
        );
        const updated = updateRes.rows[0];

        res.status(200).json({
            ...updated,
            created_at: new Date(updated.created_at).toISOString(),
            updated_at: new Date(updated.updated_at).toISOString()
        });

    } catch (e) {
        res.status(500).json({ error: { code: 'SERVER_ERROR', description: e.message } });
    }
};

const createRefund = async (req, res) => {
    const { id } = req.params; // payment_id
    const { amount, reason } = req.body;
    const merchantId = req.merchant.id;

    if (!amount) {
        return res.status(400).json({ error: { code: 'BAD_REQUEST_ERROR', description: 'Amount is required' } });
    }

    try {
        // 1. Fetch Payment
        const payRes = await db.query('SELECT * FROM payments WHERE id = $1 AND merchant_id = $2', [id, merchantId]);
        if (payRes.rows.length === 0) {
            return res.status(404).json({ error: { code: 'NOT_FOUND_ERROR', description: 'Payment not found' } });
        }
        const payment = payRes.rows[0];

        // 2. Verify Status
        if (payment.status !== 'success') {
            return res.status(400).json({ error: { code: 'BAD_REQUEST_ERROR', description: 'Payment not in refundable state' } });
        }

        // 3. Calc existing refunds
        const refundsRes = await db.query(
            `SELECT SUM(amount) as total FROM refunds WHERE payment_id = $1 AND status IN ('pending', 'processed')`,
            [id]
        );
        const totalRefunded = parseInt(refundsRes.rows[0].total || '0', 10);

        if (amount + totalRefunded > payment.amount) {
            return res.status(400).json({
                error: {
                    code: 'BAD_REQUEST_ERROR',
                    description: 'Refund amount exceeds available amount'
                }
            });
        }

        // 4. Create Refund
        const refundId = generateId('rfnd_');
        const insertRes = await db.query(
            `INSERT INTO refunds (id, payment_id, merchant_id, amount, reason, status)
             VALUES ($1, $2, $3, $4, $5, 'pending')
             RETURNING *`,
            [refundId, id, merchantId, amount, reason || null]
        );
        const refund = insertRes.rows[0];

        // 5. Enqueue Job
        await refundQueue.add('processRefund', { refundId: refund.id });

        res.status(201).json({
            ...refund,
            created_at: new Date(refund.created_at).toISOString()
        });

    } catch (e) {
        res.status(500).json({ error: { code: 'SERVER_ERROR', description: e.message } });
    }
};

const getRefund = async (req, res) => {
    const { id } = req.params; // refund_id
    const merchantId = req.merchant.id;

    try {
        const result = await db.query('SELECT * FROM refunds WHERE id = $1 AND merchant_id = $2', [id, merchantId]);
        if (result.rows.length === 0) {
            return res.status(404).json({ error: { code: 'NOT_FOUND_ERROR', description: 'Refund not found' } });
        }
        const refund = result.rows[0];
        res.status(200).json({
            ...refund,
            created_at: new Date(refund.created_at).toISOString(),
            processed_at: refund.processed_at ? new Date(refund.processed_at).toISOString() : null
        });
    } catch (e) {
        res.status(500).json({ error: { code: 'SERVER_ERROR', description: e.message } });
    }
};


// Existing Getters
const getPayment = async (req, res) => {
    const { id } = req.params;
    try {
        const result = await db.query('SELECT * FROM payments WHERE id = $1', [id]);
        if (result.rows.length === 0) {
            return res.status(404).json({ error: { code: 'NOT_FOUND_ERROR', description: 'Payment not found' } });
        }
        const payment = result.rows[0];
        res.status(200).json({
            ...payment,
            created_at: new Date(payment.created_at).toISOString(),
            updated_at: new Date(payment.updated_at).toISOString()
        });
    } catch (e) {
        res.status(500).json({ error: e.message });
    }
};

const getTransactions = async (req, res) => {
    try {
        const result = await db.query('SELECT * FROM payments ORDER BY created_at DESC LIMIT 100');
        res.status(200).json(result.rows);
    } catch (e) {
        res.status(500).json({ error: e.message });
    }
};

const getStats = async (req, res) => {
    try {
        const totalRes = await db.query('SELECT COUNT(*) FROM payments');
        const count = parseInt(totalRes.rows[0].count, 10);

        const successRes = await db.query("SELECT COUNT(*) as count, SUM(amount) as total FROM payments WHERE status = 'success'");
        const successCount = parseInt(successRes.rows[0].count, 10);
        const totalAmount = parseInt(successRes.rows[0].total || 0, 10);

        const successRate = count > 0 ? Math.round((successCount / count) * 100) : 0;

        res.status(200).json({
            count,
            totalAmount,
            successRate
        });
    } catch (e) {
        res.status(500).json({ error: e.message });
    }
};

const createPublicPayment = async (req, res) => {
    const { order_id } = req.body;
    try {
        const result = await db.query('SELECT merchant_id FROM orders WHERE id = $1', [order_id]);
        if (result.rows.length === 0) {
            return res.status(404).json({ error: { code: 'NOT_FOUND_ERROR', description: 'Order not found' } });
        }
        req.merchant = { id: result.rows[0].merchant_id };
        return createPayment(req, res);
    } catch (e) {
        return res.status(500).json({ error: e.message });
    }
};

module.exports = {
    createPayment,
    getPayment,
    getTransactions,
    getStats,
    createPublicPayment,
    capturePayment,
    createRefund,
    getRefund
};
