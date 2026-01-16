const db = require('../config/db');
const { webhookQueue, paymentQueue, refundQueue } = require('../config/queue');

const listWebhooks = async (req, res) => {
    const merchantId = req.merchant.id;
    const limit = parseInt(req.query.limit) || 10;
    const offset = parseInt(req.query.offset) || 0;

    try {
        const result = await db.query(
            `SELECT * FROM webhook_logs WHERE merchant_id = $1 ORDER BY created_at DESC LIMIT $2 OFFSET $3`,
            [merchantId, limit, offset]
        );

        const countRes = await db.query(
            `SELECT COUNT(*) FROM webhook_logs WHERE merchant_id = $1`,
            [merchantId]
        );
        const total = parseInt(countRes.rows[0].count);

        res.status(200).json({
            data: result.rows.map(row => ({
                ...row,
                created_at: new Date(row.created_at).toISOString(),
                last_attempt_at: row.last_attempt_at ? new Date(row.last_attempt_at).toISOString() : null
            })),
            total,
            limit,
            offset
        });
    } catch (e) {
        res.status(500).json({ error: e.message });
    }
};

const retryWebhook = async (req, res) => {
    const { id } = req.params; // webhook_log_id
    const merchantId = req.merchant.id;

    try {
        const result = await db.query(
            `SELECT * FROM webhook_logs WHERE id = $1 AND merchant_id = $2`,
            [id, merchantId]
        );
        if (result.rows.length === 0) {
            return res.status(404).json({ error: { code: 'NOT_FOUND_ERROR', description: 'Webhook log not found' } });
        }
        const log = result.rows[0];

        // Reset log
        await db.query(
            `UPDATE webhook_logs 
             SET status = 'pending', attempts = 0, next_retry_at = NULL 
             WHERE id = $1`,
            [id]
        );

        // Enqueue Job
        const data = typeof log.payload === 'string' ? JSON.parse(log.payload) : log.payload;

        await webhookQueue.add('deliverWebhook', {
            merchantId: merchantId,
            event: log.event,
            data: data,
            existingLogId: id
        });

        res.status(200).json({
            id: id,
            status: 'pending',
            message: 'Webhook retry scheduled'
        });

    } catch (e) {
        res.status(500).json({ error: e.message });
    }
};

const getJobStatus = async (req, res) => {
    // No auth required
    try {
        const pCounts = await paymentQueue.getJobCounts();
        const wCounts = await webhookQueue.getJobCounts();
        const rCounts = await refundQueue.getJobCounts();

        const pending =
            (pCounts.waiting + pCounts.delayed) +
            (wCounts.waiting + wCounts.delayed) +
            (rCounts.waiting + rCounts.delayed);

        const processing = pCounts.active + wCounts.active + rCounts.active;
        const completed = pCounts.completed + wCounts.completed + rCounts.completed;
        const failed = pCounts.failed + wCounts.failed + rCounts.failed;

        res.status(200).json({
            pending,
            processing,
            completed,
            failed,
            worker_status: "running"
        });

    } catch (e) {
        res.status(500).json({ error: e.message });
    }
};

module.exports = { listWebhooks, retryWebhook, getJobStatus };
