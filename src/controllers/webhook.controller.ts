import { Request, Response } from 'express';
import { ConversationHandler } from '../utils/conversation.handler';
import { Logger } from '../utils/logger';

const logger = new Logger('WebhookController');
const conversationHandler = new ConversationHandler();

export async function handleTwilioWebhook(req: Request, res: Response): Promise<void> {
  try {
    const { From, Body, MessageSid } = req.body;

    if (!From || !Body) {
      logger.warn('Invalid webhook payload', req.body);
      res.status(400).send('Invalid payload');
      return;
    }

    logger.info('Received webhook', { from: From, body: Body });

    // Process message asynchronously
    conversationHandler.handleIncomingMessage(From, Body, MessageSid).catch(error => {
      logger.error('Error processing message in background', error);
    });

    // Respond immediately to Twilio
    res.status(200).send('OK');
  } catch (error) {
    logger.error('Error in webhook controller', error);
    res.status(500).send('Internal server error');
  }
}
