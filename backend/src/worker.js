require('dotenv').config();
const { Worker } = require('bullmq');
const { redisOptions, PAYMENT_QUEUE_NAME, WEBHOOK_QUEUE_NAME, REFUND_QUEUE_NAME } = require('./config/queue');
const processPaymentJob = require('./jobs/ProcessPaymentJob');
const deliverWebhookJob = require('./jobs/DeliverWebhookJob');
const processRefundJob = require('./jobs/ProcessRefundJob');

console.log('Starting Worker Service...');

const paymentWorker = new Worker(PAYMENT_QUEUE_NAME, processPaymentJob, { connection: redisOptions.connection, concurrency: 5 });
const webhookWorker = new Worker(WEBHOOK_QUEUE_NAME, deliverWebhookJob, { connection: redisOptions.connection, concurrency: 10 });
const refundWorker = new Worker(REFUND_QUEUE_NAME, processRefundJob, { connection: redisOptions.connection, concurrency: 5 });

paymentWorker.on('completed', (job) => {
    console.log(`Payment Job ${job.id} completed`);
});
paymentWorker.on('failed', (job, err) => {
    console.error(`Payment Job ${job.id} failed:`, err);
});

webhookWorker.on('completed', (job) => {
    console.log(`Webhook Job ${job.id} completed`);
});
webhookWorker.on('failed', (job, err) => {
    console.error(`Webhook Job ${job.id} failed:`, err);
});

refundWorker.on('completed', (job) => {
    console.log(`Refund Job ${job.id} completed`);
});
refundWorker.on('failed', (job, err) => {
    console.error(`Refund Job ${job.id} failed:`, err);
});

console.log('Workers started successfully.');
