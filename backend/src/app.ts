import express, { Express } from 'express';
import cors from 'cors';
import helmet from 'helmet';
import rateLimit from 'express-rate-limit';
import swaggerUi from 'swagger-ui-express';
import { env } from './config/env';
import { swaggerSpec } from './config/swagger';
import { errorHandler, notFoundHandler } from './middleware/errorHandler';
import { authRouter } from './auth/auth.routes';
import { userRouter } from './users/user.routes';
import { settingsRouter } from './settings/settings.routes';
import { urlRouter } from './urls/url.routes';
import { signalRouter } from './signals/signal.routes';
import { adminRouter } from './admin/admin.routes';
import { betRouter } from './bets/bet.routes';
import { managerRouter } from './manager/manager.routes';

export const createApp = (): Express => {
  const app = express();

  // Hostinger (and most shared-hosting Node setups) front the app with their
  // own reverse proxy, which sets X-Forwarded-For. Without this, express
  // doesn't trust that header and express-rate-limit can't tell real client
  // IPs apart — every request would key off the proxy's IP, so one heavy
  // user could trip the rate limiter for everyone.
  app.set('trust proxy', 1);

  app.use(helmet());
  app.use(cors({ origin: env.CORS_ORIGIN, credentials: true }));
  app.use(express.json());

  const globalLimiter = rateLimit({ windowMs: 15 * 60 * 1000, max: 1000 });
  app.use('/api', globalLimiter);

  app.use('/api-docs', swaggerUi.serve, swaggerUi.setup(swaggerSpec));

  app.get('/health', (_req, res) => {
    res.json({ status: 'OK', timestamp: new Date().toISOString() });
  });

  app.use('/api/auth', authRouter);
  app.use('/api', userRouter);
  app.use('/api', settingsRouter);
  app.use('/api', urlRouter);
  app.use('/api', signalRouter);
  app.use('/api', adminRouter);
  app.use('/api', betRouter);
  app.use('/api', managerRouter);

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
};
