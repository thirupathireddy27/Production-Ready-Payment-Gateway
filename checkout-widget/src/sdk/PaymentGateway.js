class PaymentGateway {
    constructor(options) {
        if (!options.key || !options.orderId) {
            console.error('PaymentGateway: key and orderId are required');
            return;
        }

        this.options = options; // key, orderId, onSuccess, onFailure, onClose
        this.iframeUrl = `http://localhost:3001/checkout?order_id=${options.orderId}&embedded=true`;
        // In real prod, this would be computed or https.

        this.messageListener = this.handleMessage.bind(this);
    }

    open() {
        if (document.getElementById('payment-gateway-modal')) return;

        // Create Modal Overlay
        const modal = document.createElement('div');
        modal.id = 'payment-gateway-modal';
        modal.dataset.testId = 'payment-modal';
        modal.style.position = 'fixed';
        modal.style.top = '0';
        modal.style.left = '0';
        modal.style.width = '100%';
        modal.style.height = '100%';
        modal.style.backgroundColor = 'rgba(0,0,0,0.5)';
        modal.style.display = 'flex';
        modal.style.justifyContent = 'center';
        modal.style.alignItems = 'center';
        modal.style.zIndex = '9999';

        // Content
        const content = document.createElement('div');
        content.className = 'modal-content';
        content.style.backgroundColor = '#fff';
        content.style.borderRadius = '8px';
        content.style.overflow = 'hidden';
        content.style.width = '400px';
        content.style.height = '600px';
        content.style.position = 'relative';

        // Iframe
        const iframe = document.createElement('iframe');
        iframe.dataset.testId = 'payment-iframe';
        iframe.src = this.iframeUrl;
        iframe.style.width = '100%';
        iframe.style.height = '100%';
        iframe.style.border = 'none';

        // Close Button
        const closeBtn = document.createElement('button');
        closeBtn.dataset.testId = 'close-modal-button';
        closeBtn.className = 'close-button';
        closeBtn.innerText = '×';
        closeBtn.style.position = 'absolute';
        closeBtn.style.top = '10px';
        closeBtn.style.right = '10px';
        closeBtn.style.background = 'transparent';
        closeBtn.style.border = 'none';
        closeBtn.style.fontSize = '24px';
        closeBtn.style.cursor = 'pointer';

        closeBtn.onclick = () => this.close();

        content.appendChild(iframe);
        content.appendChild(closeBtn);
        modal.appendChild(content);
        document.body.appendChild(modal);

        // Listen for messages
        window.addEventListener('message', this.messageListener);
    }

    close() {
        const modal = document.getElementById('payment-gateway-modal');
        if (modal) {
            modal.remove();
        }
        window.removeEventListener('message', this.messageListener);
        if (this.options.onClose) {
            this.options.onClose();
        }
    }

    handleMessage(event) {
        // Security: In prod check event.origin
        // if (event.origin !== 'http://localhost:3001') return;

        const { type, data } = event.data;

        if (type === 'payment_success') {
            if (this.options.onSuccess) {
                this.options.onSuccess(data);
            }
            this.close();
        } else if (type === 'payment_failed') {
            if (this.options.onFailure) {
                this.options.onFailure(data);
            }
        } else if (type === 'close_modal') {
            this.close();
        }
    }
}

// Expose globally
window.PaymentGateway = PaymentGateway;
module.exports = PaymentGateway;
