FROM node:18-alpine as builder
WORKDIR /app
COPY package*.json ./
RUN npm install
COPY . .
# Ensure we have the checkout-widget built and copied here? 
# The checkout-widget build output goes to checkout-page/public/checkout.js (via webpack config).
# If we run docker build here, we copy '.' which includes 'public/checkout.js' IF it exists on host.
# I already built it on host in Step 128 (npm run build in checkout-widget).
# So 'public/checkout.js' should exist on host.
RUN npm run build

FROM nginx:alpine
COPY --from=builder /app/dist /usr/share/nginx/html
# Also expose the checkout.js if it's in public? 
# Vite build puts public assets into dist root.
EXPOSE 80
CMD ["nginx", "-g", "daemon off;"]
