import http from 'http';
import { env } from './config/env';
import { connectDB } from './config/db';
import { createApp } from './app';
import { createSocketServer } from './socket';

// Without these, an unhandled error anywhere in the app crashes the
// process with no trace of why — the host's process manager restarts it,
// but the actual cause is lost. Logging here at least makes the next
// restart's root cause visible instead of a silent, unexplained downtime.
process.on('uncaughtException', (err) => {
  console.error('💥 Uncaught exception:', err);
  process.exit(1);
});

process.on('unhandledRejection', (reason) => {
  console.error('💥 Unhandled promise rejection:', reason);
  process.exit(1);
});

const bootstrap = async (): Promise<void> => {
  const app = createApp();
  const httpServer = http.createServer(app);
  createSocketServer(httpServer);

  // Start listening immediately so Hostinger's 3-second listen() check passes,
  // then connect to MongoDB in parallel. Requests that arrive before the DB is
  // ready will get a 503 from the error handler rather than a hung connection.
  httpServer.listen(env.PORT, '0.0.0.0', () => {
    console.log(`🚀 Server running on port ${env.PORT}`);
    console.log(`📘 Swagger docs at http://localhost:${env.PORT}/api-docs`);
  });

  await connectDB();
};

bootstrap().catch((err) => {
  console.error('❌ Failed to start server:', err);
  process.exit(1);
});
