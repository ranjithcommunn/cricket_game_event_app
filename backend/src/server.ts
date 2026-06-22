import http from 'http';
import { env } from './config/env';
import { connectDB } from './config/db';
import { createApp } from './app';
import { createSocketServer } from './socket';

const bootstrap = async (): Promise<void> => {
  await connectDB();

  const app = createApp();
  const httpServer = http.createServer(app);
  createSocketServer(httpServer);

  httpServer.listen(env.PORT, '0.0.0.0', () => {
    console.log(`🚀 Server running on port ${env.PORT}`);
    console.log(`📘 Swagger docs at http://localhost:${env.PORT}/api-docs`);
  });
};

bootstrap().catch((err) => {
  console.error('❌ Failed to start server:', err);
  process.exit(1);
});
