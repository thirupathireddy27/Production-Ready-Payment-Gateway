const db = require('../config/db');
const { webhookQueue } = require('../config/queue');

const TEST_MODE = process.env.TEST_MODE === 'true';
const TEST_PROCESSING_DELAY = parseInt(process.env.TEST_PROCESSING_DELAY || '1000');
const TEST_PAYMENT_SUCCESS = process.env.TEST_PAYMENT_SUCCESS !== 'false'; // Default to true if not specified

async function processPaymentJob(job) {
    const { paymentId } = job.data;
    console.log(`Processing payment: ${paymentId}`);

    try {
        // 1. Fetch Payment
        const paymentRes = await db.query('SELECT * FROM payments WHERE id = $1', [paymentId]);
        if (paymentRes.rows.length === 0) {
            console.error(`Payment not found: ${paymentId}`);
            return;
        }
        const payment = paymentRes.rows[0];

        // 2. Simulate Delay
        let delay = 0;
        if (TEST_MODE) {
            delay = TEST_PROCESSING_DELAY;
        } else {
            // Random 5-10 seconds
            delay = Math.floor(Math.random() * (10000 - 5000 + 1) + 5000);
        }
        await new Promise(resolve => setTimeout(resolve, delay));

        // 3. Determine Outcome
        let isSuccess = false;
        if (TEST_MODE) {
            isSuccess = TEST_PAYMENT_SUCCESS;
        } else {
            const successRate = payment.method === 'upi' ? 0.90 : 0.95;
            isSuccess = Math.random() < successRate;
        }

        // 4. Update Status and Enqueue Webhook
        const targetStatus = isSuccess ? 'success' : 'failed';
        let errorCode = null;
        let errorDesc = null;

        if (!isSuccess) {
            errorCode = 'PAYMENT_FAILED';
            errorDesc = 'Payment processing failed due to bank declination'; // Simulation
        }

        const updateRes = await db.query(
            `UPDATE payments 
             SET status = $1, error_code = $2, error_description = $3, updated_at = CURRENT_TIMESTAMP 
             WHERE id = $4 
             RETURNING *`,
            [targetStatus, errorCode, errorDesc, paymentId]
        );
        const updatedPayment = updateRes.rows[0];

        // 5. Enqueue Webhook
        const eventType = isSuccess ? 'payment.success' : 'payment.failed';
        await webhookQueue.add('deliverWebhook', {
            merchantId: updatedPayment.merchant_id,
            event: eventType,
            data: {
                payment: updatedPayment
            }
        });

        console.log(`Payment ${paymentId} processed: ${targetStatus}`);

    } catch (error) {
        console.error(`Error processing payment ${paymentId}:`, error);
        throw error;
    }
}

module.exports = processPaymentJob;
