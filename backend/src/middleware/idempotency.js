const db = require('../config/db');

async function idempotency(req, res, next) {
    const key = req.headers['idempotency-key'];
    if (!key) {
        return next();
    }

    // Must be authenticated to check merchant_id scoping
    if (!req.merchant || !req.merchant.id) {
        // If this middleware is placed before auth, this won't work. 
        // We assume it's placed after auth.
        return next();
    }

    try {
        const result = await db.query(
            'SELECT * FROM idempotency_keys WHERE key = $1 AND merchant_id = $2',
            [key, req.merchant.id]
        );

        if (result.rows.length > 0) {
            const record = result.rows[0];
            const now = new Date();
            const expiresAt = new Date(record.expires_at);

            if (now < expiresAt) {
                // Return cached response
                return res.status(record.response.status_code || 200).json(record.response.body);
            } else {
                // Expired, delete and continue
                await db.query(
                    'DELETE FROM idempotency_keys WHERE key = $1 AND merchant_id = $2',
                    [key, req.merchant.id]
                );
            }
        }

        // Attach key to request for controller to use for saving
        req.idempotencyKey = key;

        // Intercept res.json / res.send to save response? 
        // Or just let controller handle saving. The Prompt says "If idempotency key was provided: Store the API response".
        // It's cleaner if the controller handles it explicitly, or we override res.json.
        // Overriding res.json is "magic" but cleaner for controller code.
        // Given complexity, I will just attach `req.idempotencyKey` and handle saving in `createPayment`.

        next();

    } catch (err) {
        console.error('Idempotency error:', err);
        next(); // Fail open or error? Fail open usually or 500.
    }
}

module.exports = idempotency;
