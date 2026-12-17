const http = require('http');
const app = require('./app');
const env = require('./config/env');
const { connectDB, disconnectDB } = require('./config/db');
const { initSocketServer } = require('./sockets/socketServer');

let server;

async function startServer() {
  await connectDB(env.mongoUri);
  console.log('[Database] Connected to MongoDB');

  server = http.createServer(app);
  initSocketServer(server);

  server.listen(env.port, () => {
    console.log(`[Server] ${env.appName} API running on port ${env.port} (${env.nodeEnv})`);
  });
}

async function shutdown(signal) {
  console.log(`[Server] ${signal} received, shutting down gracefully...`);
  if (server) {
    await new Promise((resolve) => server.close(resolve));
  }
  await disconnectDB();
  process.exit(0);
}

process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));

startServer().catch((err) => {
  console.error('[Server] Startup error:', err.message);
  process.exit(1);
});
