const db = require('../config/db');
const { generateSignature } = require('../utils/signature');
// using built-in fetch
// Assuming Node env. I'll stick to fetch.

const WEBHOOK_RETRY_INTERVALS_TEST = process.env.WEBHOOK_RETRY_INTERVALS_TEST === 'true';

const RETRY_SCHEDULE = WEBHOOK_RETRY_INTERVALS_TEST
    ? [0, 5, 10, 15, 20] // seconds
    : [0, 60, 300, 1800, 7200]; // seconds (Immediate, 1m, 5m, 30m, 2h)

async function deliverWebhookJob(job) {
    // job.data contains: merchantId, event, data, (internal: attempt)
    // Actually, BullMQ handles retries, but the requirements specify custom db-driven logic.
    // "Enqueue a webhook delivery job... If delivery failed... Calculate next_retry_at... Keep status as 'pending"
    // Ideally, we persist the Job ID or manage "attempts" in postgres.

    // We can pass the 'logId' if it's a retry, or create a new log if it's the first attempt.
    // BUT the requirement says: "Log webhook attempt in webhook_logs table... Record attempt number"

    // Let's assume the job payload has sufficient info to create/fetch the log.
    // If we want FULL control as per spec (DB based scheduling), we might need to separate "create log" and "delivery".
    // Or we just do it all here.

    const { merchantId, event, data, existingLogId } = job.data;

    console.log(`Delivering webhook for merchant ${merchantId}, event: ${event}`);

    // 1. Fetch Merchant
    const merchantRes = await db.query('SELECT webhook_url, webhook_secret FROM merchants WHERE id = $1', [merchantId]);
    if (merchantRes.rows.length === 0) return;
    const merchant = merchantRes.rows[0];

    if (!merchant.webhook_url) {
        console.log('No webhook URL configured. Skipping.');
        return;
    }

    // 2. Create or Fetch Log
    let logId = existingLogId;
    let attempts = 0;

    if (!logId) {
        // create new log
        const insertRes = await db.query(
            `INSERT INTO webhook_logs (merchant_id, event, payload, status, attempts) 
             VALUES ($1, $2, $3, 'pending', 0) RETURNING id`,
            [merchantId, event, JSON.stringify(data)]
        );
        logId = insertRes.rows[0].id;
    } else {
        // fetch existing attempts
        const logRes = await db.query('SELECT attempts FROM webhook_logs WHERE id = $1', [logId]);
        if (logRes.rows.length > 0) {
            attempts = logRes.rows[0].attempts;
        }
    }

    attempts++;

    // 3. Prepare Payload & Signature
    // spec: payload: { event, timestamp, data }
    const payloadObj = {
        event: event,
        timestamp: Math.floor(Date.now() / 1000),
        data: data
    };

    // NOTE: The SPEC says the signature must use the JSON string representation of the payload.
    // AND the input `data` in this job might already be the { payment: ... }. 
    // Wait, the spec says: webhook payload format: { "event": ..., "data": ... }
    // My ProcessPaymentJob passes `data: { payment: ... }`.
    // So the final payload to merchant is `payloadObj`.

    const payloadString = JSON.stringify(payloadObj);
    const signature = generateSignature(payloadString, merchant.webhook_secret);

    let status = 'pending';
    let responseCode = null;
    let responseBody = null;
    let nextRetryAt = null;

    try {
        console.log(`Sending webhook to ${merchant.webhook_url} (Attempt ${attempts})`);

        // 4. Send Request
        const response = await fetch(merchant.webhook_url, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'X-Webhook-Signature': signature
            },
            body: payloadString,
            timeout: 5000,
            signal: AbortSignal.timeout(5000) // Node 18+
        });

        responseCode = response.status;
        responseBody = await response.text();

        if (response.ok) {
            status = 'success';
        } else {
            status = 'pending'; // retry needed
        }

    } catch (e) {
        console.error('Webhook delivery failed:', e.message);
        status = 'pending';
        responseBody = e.message;
        responseCode = 0; // Network error or timeout
    }

    // 5. Handle Retry Logic
    if (status !== 'success') {
        if (attempts >= 5) {
            status = 'failed';
        } else {
            // Schedule next retry
            const delaySeconds = RETRY_SCHEDULE[attempts]; // attempts is 1, get index 1 (60). Correct.

            const nextRetryDate = new Date(Date.now() + delaySeconds * 1000);
            nextRetryAt = nextRetryDate.toISOString();

            // Add job to queue with delay
            // We need to re-enqueue.
            // CIRCULAR DEPENDENCY WARNING: 'job' contains the queue?
            // Or we require queue again.
            // We'll update DB first.

            // We can use job.queue.add(...) if available or require the queue.
            // To avoid circular require issues, we might need to handle this carefully or just require queue inside.
            const { webhookQueue } = require('../config/queue');
            await webhookQueue.add('deliverWebhook', {
                merchantId,
                event,
                data,
                existingLogId: logId
            }, { delay: delaySeconds * 1000 });
        }
    }

    // 6. Update Log
    await db.query(
        `UPDATE webhook_logs 
         SET status = $1, attempts = $2, last_attempt_at = CURRENT_TIMESTAMP, 
             next_retry_at = $3, response_code = $4, response_body = $5
         WHERE id = $6`,
        [status, attempts, nextRetryAt, responseCode, responseBody ? responseBody.substring(0, 1000) : null, logId]
    );
}

module.exports = deliverWebhookJob;
