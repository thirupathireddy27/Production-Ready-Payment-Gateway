const db = require('../config/db');
const { webhookQueue } = require('../config/queue');

async function processRefundJob(job) {
    const { refundId } = job.data;
    console.log(`Processing refund: ${refundId}`);

    try {
        // 1. Fetch Refund
        const refundRes = await db.query('SELECT * FROM refunds WHERE id = $1', [refundId]);
        if (refundRes.rows.length === 0) return;
        const refund = refundRes.rows[0];

        // 2. Fetch Payment & Verify
        const paymentRes = await db.query('SELECT * FROM payments WHERE id = $1', [refund.payment_id]);
        const payment = paymentRes.rows[0];

        // Already validated at creation time, but double check or just process.
        // Spec says: "Simulate refund processing delay: wait 3-5 seconds"

        const delay = Math.floor(Math.random() * (5000 - 3000 + 1) + 3000);
        await new Promise(resolve => setTimeout(resolve, delay));

        // 3. Update Status
        const updateRes = await db.query(
            `UPDATE refunds 
             SET status = 'processed', processed_at = CURRENT_TIMESTAMP 
             WHERE id = $1 
             RETURNING *`,
            [refundId]
        );
        const updatedRefund = updateRes.rows[0];

        // 4. Enqueue Webhook
        await webhookQueue.add('deliverWebhook', {
            merchantId: refund.merchant_id,
            event: 'refund.processed',
            data: {
                refund: updatedRefund,
                payment: payment // Maybe include payment info? spec says "Include refund data". Usually context is helpful.
            }
        });

        console.log(`Refund ${refundId} processed.`);

    } catch (err) {
        console.error(`Error processing refund ${refundId}:`, err);
        throw err;
    }
}

module.exports = processRefundJob;
