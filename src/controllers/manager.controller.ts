import { Request, Response } from 'express';
import { PrismaClient, ConversationStatus } from '@prisma/client';
import { Logger } from '../utils/logger';
import { WhatsAppService } from '../services/whatsapp.service';
import { config } from '../config';

const prisma = new PrismaClient();
const logger = new Logger('ManagerController');
const whatsappService = new WhatsAppService();

// Simple authentication middleware
export function authenticate(req: Request, res: Response, next: Function): void {
  const authHeader = req.headers.authorization;

  if (!authHeader) {
    res.status(401).json({ error: 'No authorization header' });
    return;
  }

  const [username, password] = Buffer.from(authHeader.split(' ')[1], 'base64')
    .toString()
    .split(':');

  if (username === config.manager.username && password === config.manager.password) {
    next();
  } else {
    res.status(401).json({ error: 'Invalid credentials' });
  }
}

export async function getFlaggedConversations(req: Request, res: Response): Promise<void> {
  try {
    const conversations = await prisma.conversation.findMany({
      where: {
        status: ConversationStatus.NEEDS_HUMAN,
      },
      include: {
        user: true,
        messages: {
          orderBy: { createdAt: 'desc' },
          take: 10,
        },
      },
      orderBy: { lastMessageAt: 'desc' },
    });

    res.json(conversations);
  } catch (error) {
    logger.error('Error getting flagged conversations', error);
    res.status(500).json({ error: 'Internal server error' });
  }
}

export async function getAllConversations(req: Request, res: Response): Promise<void> {
  try {
    const { status, limit = 50, offset = 0 } = req.query;

    const where: any = {};
    if (status) {
      where.status = status;
    }

    const conversations = await prisma.conversation.findMany({
      where,
      include: {
        user: true,
        messages: {
          orderBy: { createdAt: 'desc' },
          take: 1,
        },
      },
      orderBy: { lastMessageAt: 'desc' },
      take: parseInt(limit as string),
      skip: parseInt(offset as string),
    });

    const total = await prisma.conversation.count({ where });

    res.json({
      conversations,
      total,
      limit: parseInt(limit as string),
      offset: parseInt(offset as string),
    });
  } catch (error) {
    logger.error('Error getting conversations', error);
    res.status(500).json({ error: 'Internal server error' });
  }
}

export async function getConversationDetails(req: Request, res: Response): Promise<void> {
  try {
    const { conversationId } = req.params;

    const conversation = await prisma.conversation.findUnique({
      where: { id: conversationId },
      include: {
        user: true,
        messages: {
          orderBy: { createdAt: 'asc' },
        },
      },
    });

    if (!conversation) {
      res.status(404).json({ error: 'Conversation not found' });
      return;
    }

    res.json(conversation);
  } catch (error) {
    logger.error('Error getting conversation details', error);
    res.status(500).json({ error: 'Internal server error' });
  }
}

export async function sendMessageToUser(req: Request, res: Response): Promise<void> {
  try {
    const { conversationId } = req.params;
    const { message } = req.body;

    if (!message) {
      res.status(400).json({ error: 'Message is required' });
      return;
    }

    const conversation = await prisma.conversation.findUnique({
      where: { id: conversationId },
      include: { user: true },
    });

    if (!conversation) {
      res.status(404).json({ error: 'Conversation not found' });
      return;
    }

    // Send message via WhatsApp
    const twilioSid = await whatsappService.sendMessage(
      `whatsapp:${conversation.user.phoneNumber}`,
      message
    );

    // Save message to database
    await prisma.message.create({
      data: {
        conversationId,
        direction: 'OUTBOUND',
        content: message,
        twilioSid,
      },
    });

    // Update conversation
    await prisma.conversation.update({
      where: { id: conversationId },
      data: { lastMessageAt: new Date() },
    });

    res.json({ success: true, twilioSid });
  } catch (error) {
    logger.error('Error sending message to user', error);
    res.status(500).json({ error: 'Internal server error' });
  }
}

export async function resolveConversation(req: Request, res: Response): Promise<void> {
  try {
    const { conversationId } = req.params;
    const { resolvedBy } = req.body;

    await prisma.conversation.update({
      where: { id: conversationId },
      data: {
        status: ConversationStatus.RESOLVED,
        resolvedAt: new Date(),
        resolvedBy: resolvedBy || 'manager',
      },
    });

    res.json({ success: true });
  } catch (error) {
    logger.error('Error resolving conversation', error);
    res.status(500).json({ error: 'Internal server error' });
  }
}

export async function getBookings(req: Request, res: Response): Promise<void> {
  try {
    const { startDate, endDate, courtId, status } = req.query;

    const where: any = {};

    if (startDate) {
      where.startTime = { gte: new Date(startDate as string) };
    }

    if (endDate) {
      where.endTime = { lte: new Date(endDate as string) };
    }

    if (courtId) {
      where.courtId = courtId;
    }

    if (status) {
      where.status = status;
    }

    const bookings = await prisma.booking.findMany({
      where,
      include: {
        user: true,
        court: true,
      },
      orderBy: { startTime: 'asc' },
    });

    res.json(bookings);
  } catch (error) {
    logger.error('Error getting bookings', error);
    res.status(500).json({ error: 'Internal server error' });
  }
}

export async function getStats(req: Request, res: Response): Promise<void> {
  try {
    const totalBookings = await prisma.booking.count();
    const activeBookings = await prisma.booking.count({
      where: {
        status: { notIn: ['CANCELLED', 'COMPLETED'] },
        startTime: { gte: new Date() },
      },
    });

    const flaggedConversations = await prisma.conversation.count({
      where: { status: ConversationStatus.NEEDS_HUMAN },
    });

    const totalUsers = await prisma.user.count();

    const recentSyncs = await prisma.syncLog.findMany({
      orderBy: { startedAt: 'desc' },
      take: 5,
    });

    res.json({
      totalBookings,
      activeBookings,
      flaggedConversations,
      totalUsers,
      recentSyncs,
    });
  } catch (error) {
    logger.error('Error getting stats', error);
    res.status(500).json({ error: 'Internal server error' });
  }
}
