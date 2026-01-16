const path = require('path');

module.exports = {
    entry: './src/sdk/PaymentGateway.js',
    output: {
        path: path.resolve(__dirname, '../checkout-page/public'), // Output directly to checkout public
        filename: 'checkout.js',
        library: {
            name: 'PaymentGateway',
            type: 'umd',
            export: 'default' // Expose local default export as the global library
        },
        globalObject: 'this'
    },
    mode: 'production'
};
