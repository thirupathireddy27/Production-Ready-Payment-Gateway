const crypto = require('crypto');

/**
 * Generates an HMAC-SHA256 signature for a given payload and secret.
 * @param {string} payload - The JSON string payload.
 * @param {string} secret - The webhook secret.
 * @returns {string} The hex-encoded signature.
 */
function generateSignature(payload, secret) {
    return crypto
        .createHmac('sha256', secret)
        .update(payload)
        .digest('hex');
}

module.exports = { generateSignature };
