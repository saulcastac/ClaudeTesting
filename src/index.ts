import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import morgan from 'morgan';
import cron from 'node-cron';
import { config, validateConfig } from './config';
import { Logger } from './utils/logger';
import { handleTwilioWebhook } from './controllers/webhook.controller';
import {
  authenticate,
  getFlaggedConversations,
  getAllConversations,
  getConversationDetails,
  sendMessageToUser,
  resolveConversation,
  getBookings,
  getStats,
} from './controllers/manager.controller';
import { SyncService } from './services/sync.service';
import { BookingService } from './services/booking.service';

const logger = new Logger('Server');

async function main() {
  try {
    // Validate configuration
    validateConfig();
    logger.info('Configuration validated');

    // Initialize Express app
    const app = express();

    // Middleware
    app.use(helmet());
    app.use(cors());
    app.use(express.json());
    app.use(express.urlencoded({ extended: true }));
    app.use(morgan('combined'));

    // Health check
    app.get('/health', (req, res) => {
      res.json({ status: 'ok', timestamp: new Date().toISOString() });
    });

    // Twilio webhook
    app.post('/webhook/whatsapp', handleTwilioWebhook);

    // Manager API routes (authenticated)
    app.get('/api/conversations/flagged', authenticate, getFlaggedConversations);
    app.get('/api/conversations', authenticate, getAllConversations);
    app.get('/api/conversations/:conversationId', authenticate, getConversationDetails);
    app.post('/api/conversations/:conversationId/message', authenticate, sendMessageToUser);
    app.post('/api/conversations/:conversationId/resolve', authenticate, resolveConversation);
    app.get('/api/bookings', authenticate, getBookings);
    app.get('/api/stats', authenticate, getStats);

    // Initialize services
    const syncService = new SyncService();
    await syncService.initialize();
    logger.info('Sync service initialized');

    const bookingService = new BookingService();
    await bookingService.initialize();
    logger.info('Booking service initialized');

    // Schedule sync jobs
    cron.schedule(config.syncSchedule, async () => {
      try {
        logger.info('Starting scheduled sync');
        const today = new Date();
        await syncService.fullSync(today);
        logger.info('Scheduled sync completed');
      } catch (error) {
        logger.error('Error in scheduled sync', error);
      }
    });

    logger.info(`Sync scheduled: ${config.syncSchedule}`);

    // Start server
    app.listen(config.port, () => {
      logger.info(`Server listening on port ${config.port}`);
      logger.info(`Environment: ${config.nodeEnv}`);
      logger.info(`Webhook URL: http://localhost:${config.port}/webhook/whatsapp`);
      logger.info(`Manager API: http://localhost:${config.port}/api`);
    });

    // Graceful shutdown
    process.on('SIGINT', async () => {
      logger.info('Shutting down gracefully...');
      await syncService.cleanup();
      await bookingService.cleanup();
      process.exit(0);
    });

    process.on('SIGTERM', async () => {
      logger.info('Shutting down gracefully...');
      await syncService.cleanup();
      await bookingService.cleanup();
      process.exit(0);
    });
  } catch (error) {
    logger.error('Error starting server', error);
    process.exit(1);
  }
}

main();
