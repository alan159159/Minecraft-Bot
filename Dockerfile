FROM node:18-alpine

WORKDIR /app

# Install curl for healthcheck
RUN apk add --no-cache curl

# Copy package files
COPY package*.json ./

# Install dependencies
RUN npm install

# Copy source code
COPY src/ ./src/
COPY web/ ./web/

# Create data and logs directories
RUN mkdir -p /app/data /app/logs

# Expose web interface port
EXPOSE 3000

# Start the bot
CMD ["node", "src/bot.js"]