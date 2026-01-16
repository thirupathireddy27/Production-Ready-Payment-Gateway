const { Queue, Worker } = require('bullmq');
const IORedis = require('ioredis');

const redisOptions = {
    connection: {
        host: process.env.REDIS_HOST || 'redis',
        port: process.env.REDIS_PORT || 6379,
    }
};

const PAYMENT_QUEUE_NAME = 'payment-queue';
const WEBHOOK_QUEUE_NAME = 'webhook-queue';
const REFUND_QUEUE_NAME = 'refund-queue';

// Create Queues
const paymentQueue = new Queue(PAYMENT_QUEUE_NAME, redisOptions);
const webhookQueue = new Queue(WEBHOOK_QUEUE_NAME, redisOptions);
const refundQueue = new Queue(REFUND_QUEUE_NAME, redisOptions);

module.exports = {
    paymentQueue,
    webhookQueue,
    refundQueue,
    redisOptions,
    PAYMENT_QUEUE_NAME,
    WEBHOOK_QUEUE_NAME,
    REFUND_QUEUE_NAME
};
