import { PrismaClient, ConversationStatus, MessageDirection } from '@prisma/client';
import { WhatsAppService, MessageTemplate } from '../services/whatsapp.service';
import { BookingService } from '../services/booking.service';
import { CalendarService } from '../services/calendar.service';
import { Logger } from './logger';
import { ConversationState } from '../types';
import { format, parse, addDays, isBefore, isAfter, startOfDay } from 'date-fns';
import { es } from 'date-fns/locale';
import { courts, config } from '../config';

const prisma = new PrismaClient();

export class ConversationHandler {
  private whatsappService: WhatsAppService;
  private bookingService: BookingService;
  private calendarService: CalendarService;
  private logger = new Logger('ConversationHandler');

  constructor() {
    this.whatsappService = new WhatsAppService();
    this.bookingService = new BookingService();
    this.calendarService = new CalendarService();
  }

  async handleIncomingMessage(from: string, message: string, twilioSid: string): Promise<void> {
    try {
      this.logger.info('Handling incoming message', { from, message });

      // Get or create user
      const phoneNumber = this.whatsappService.formatPhoneNumber(from.replace('whatsapp:', ''));
      let user = await prisma.user.findUnique({ where: { phoneNumber } });

      if (!user) {
        user = await prisma.user.create({
          data: { phoneNumber },
        });
      }

      // Get or create conversation
      let conversation = await prisma.conversation.findFirst({
        where: {
          userId: user.id,
          status: { in: [ConversationStatus.ACTIVE, ConversationStatus.NEEDS_HUMAN] },
        },
        orderBy: { lastMessageAt: 'desc' },
      });

      if (!conversation) {
        conversation = await prisma.conversation.create({
          data: {
            userId: user.id,
            status: ConversationStatus.ACTIVE,
          },
        });
      }

      // Save incoming message
      await prisma.message.create({
        data: {
          conversationId: conversation.id,
          direction: MessageDirection.INBOUND,
          content: message,
          twilioSid,
        },
      });

      // Update conversation
      await prisma.conversation.update({
        where: { id: conversation.id },
        data: { lastMessageAt: new Date() },
      });

      // If conversation needs human, don't process automatically
      if (conversation.status === ConversationStatus.NEEDS_HUMAN) {
        this.logger.info('Conversation flagged for human intervention', { conversationId: conversation.id });
        return;
      }

      // Process message
      await this.processMessage(user.id, conversation.id, message, from);
    } catch (error) {
      this.logger.error('Error handling incoming message', error);
      await this.sendMessage(from, 'Lo siento, hubo un error. Por favor intenta de nuevo.');
    }
  }

  private async processMessage(
    userId: string,
    conversationId: string,
    message: string,
    phoneNumber: string
  ): Promise<void> {
    const lowerMessage = message.toLowerCase().trim();

    // Get conversation context
    const context = await this.getConversationContext(conversationId);

    // Check for keywords
    if (lowerMessage.includes('ayuda') || lowerMessage.includes('menu') || lowerMessage === 'hola') {
      await this.sendMenu(phoneNumber, userId);
      await this.updateConversationState(conversationId, ConversationState.MENU);
      return;
    }

    if (lowerMessage.includes('manager') || lowerMessage.includes('humano') || lowerMessage.includes('ayuda personal')) {
      await this.transferToHuman(conversationId, phoneNumber, 'Solicitado por el usuario');
      return;
    }

    // Handle based on current state or menu selection
    if (lowerMessage === '1' || lowerMessage.includes('disponibilidad')) {
      await this.handleAvailabilityRequest(conversationId, phoneNumber);
    } else if (lowerMessage === '2' || lowerMessage.includes('reservar') || lowerMessage.includes('reserva')) {
      await this.handleBookingRequest(conversationId, phoneNumber);
    } else if (lowerMessage === '3' || lowerMessage.includes('mis reservas') || lowerMessage.includes('ver reservas')) {
      await this.handleViewBookings(userId, phoneNumber);
    } else if (lowerMessage === '4' || lowerMessage.includes('cancelar')) {
      await this.handleCancelRequest(userId, conversationId, phoneNumber);
    } else if (lowerMessage === '5') {
      await this.transferToHuman(conversationId, phoneNumber, 'Solicitado por el usuario');
    } else {
      // Handle based on context state
      await this.handleContextualMessage(userId, conversationId, context, message, phoneNumber);
    }
  }

  private async handleAvailabilityRequest(conversationId: string, phoneNumber: string): Promise<void> {
    await this.updateConversationState(conversationId, ConversationState.CHECK_AVAILABILITY);
    await this.sendMessage(
      phoneNumber,
      '📅 ¿Para qué día quieres consultar la disponibilidad?\n\nPuedes escribir:\n- "hoy"\n- "mañana"\n- Una fecha (DD/MM/YYYY)'
    );
  }

  private async handleBookingRequest(conversationId: string, phoneNumber: string): Promise<void> {
    await this.updateConversationState(conversationId, ConversationState.SELECT_DATE);
    await this.sendMessage(
      phoneNumber,
      '📅 ¿Para qué día quieres reservar?\n\nPuedes escribir:\n- "hoy"\n- "mañana"\n- Una fecha (DD/MM/YYYY)'
    );
  }

  private async handleViewBookings(userId: string, phoneNumber: string): Promise<void> {
    const bookings = await this.bookingService.getUserBookings(userId);

    if (bookings.length === 0) {
      await this.sendMessage(phoneNumber, 'No tienes reservas activas.');
      return;
    }

    let message = '📋 Tus reservas:\n\n';
    bookings.forEach((booking, index) => {
      const dateStr = format(booking.startTime, "dd/MM/yyyy 'a las' HH:mm", { locale: es });
      message += `${index + 1}. ${booking.court.name}\n   ${dateStr}\n   Duración: ${booking.duration} min\n   ID: ${booking.id.substring(0, 8)}\n\n`;
    });

    await this.sendMessage(phoneNumber, message);
  }

  private async handleCancelRequest(userId: string, conversationId: string, phoneNumber: string): Promise<void> {
    const bookings = await this.bookingService.getUserBookings(userId);

    if (bookings.length === 0) {
      await this.sendMessage(phoneNumber, 'No tienes reservas activas para cancelar.');
      return;
    }

    let message = '❌ ¿Qué reserva quieres cancelar?\n\n';
    bookings.forEach((booking, index) => {
      const dateStr = format(booking.startTime, "dd/MM/yyyy 'a las' HH:mm", { locale: es });
      message += `${index + 1}. ${booking.court.name} - ${dateStr}\n`;
    });
    message += '\nResponde con el número de la reserva.';

    await this.sendMessage(phoneNumber, message);
    await this.updateConversationState(conversationId, ConversationState.CANCEL_BOOKING);
  }

  private async handleContextualMessage(
    userId: string,
    conversationId: string,
    context: any,
    message: string,
    phoneNumber: string
  ): Promise<void> {
    const state = context?.state || ConversationState.MENU;

    switch (state) {
      case ConversationState.CHECK_AVAILABILITY:
      case ConversationState.SELECT_DATE:
        await this.handleDateSelection(conversationId, message, phoneNumber, state);
        break;

      case ConversationState.SELECT_COURT:
        await this.handleCourtSelection(conversationId, message, phoneNumber, context);
        break;

      case ConversationState.SELECT_TIME:
        await this.handleTimeSelection(userId, conversationId, message, phoneNumber, context);
        break;

      case ConversationState.SELECT_DURATION:
        await this.handleDurationSelection(userId, conversationId, message, phoneNumber, context);
        break;

      case ConversationState.CANCEL_BOOKING:
        await this.handleBookingCancellation(userId, message, phoneNumber);
        break;

      default:
        await this.sendMenu(phoneNumber, userId);
    }
  }

  private async handleDateSelection(
    conversationId: string,
    message: string,
    phoneNumber: string,
    currentState: ConversationState
  ): Promise<void> {
    let date: Date;
    const lowerMessage = message.toLowerCase().trim();

    if (lowerMessage === 'hoy') {
      date = new Date();
    } else if (lowerMessage === 'mañana' || lowerMessage === 'mañana') {
      date = addDays(new Date(), 1);
    } else {
      try {
        date = parse(message, 'dd/MM/yyyy', new Date());
        if (isBefore(date, startOfDay(new Date()))) {
          await this.sendMessage(phoneNumber, 'No puedes seleccionar una fecha pasada. Intenta de nuevo.');
          return;
        }
      } catch (error) {
        await this.sendMessage(phoneNumber, 'Fecha inválida. Usa el formato DD/MM/YYYY o escribe "hoy" o "mañana".');
        return;
      }
    }

    // Get available slots
    const slots = await this.calendarService.getAvailableSlots(date);

    if (slots.length === 0) {
      await this.sendMessage(
        phoneNumber,
        `No hay slots disponibles para ${format(date, 'dd/MM/yyyy', { locale: es })}.\n\nIntenta con otra fecha.`
      );
      return;
    }

    // Group by court
    const slotsByCourt: Record<string, any[]> = {};
    slots.forEach(slot => {
      if (!slotsByCourt[slot.courtId]) {
        slotsByCourt[slot.courtId] = [];
      }
      slotsByCourt[slot.courtId].push(slot);
    });

    let response = `📅 Disponibilidad para ${format(date, 'dd/MM/yyyy', { locale: es })}:\n\n`;

    Object.entries(slotsByCourt).forEach(([courtId, courtSlots]) => {
      const court = courts.find(c => c.id === courtId);
      if (court) {
        response += `${court.name}:\n`;
        courtSlots.slice(0, 5).forEach(slot => {
          response += `  • ${format(slot.startTime, 'HH:mm')} - ${format(slot.endTime, 'HH:mm')}\n`;
        });
        response += '\n';
      }
    });

    if (currentState === ConversationState.CHECK_AVAILABILITY) {
      response += '¿Quieres hacer una reserva? Escribe "2" o "reservar".';
      await this.sendMessage(phoneNumber, response);
      await this.updateConversationState(conversationId, ConversationState.MENU);
    } else {
      response += 'Escribe el número de la cancha que prefieres (1-4):';
      await this.sendMessage(phoneNumber, response);
      await this.updateConversationState(conversationId, ConversationState.SELECT_COURT, { date: date.toISOString() });
    }
  }

  private async handleCourtSelection(
    conversationId: string,
    message: string,
    phoneNumber: string,
    context: any
  ): Promise<void> {
    const courtNumber = parseInt(message);

    if (!courtNumber || courtNumber < 1 || courtNumber > 4) {
      await this.sendMessage(phoneNumber, 'Cancha inválida. Escribe un número del 1 al 4.');
      return;
    }

    const court = courts.find(c => c.number === courtNumber);
    if (!court) {
      await this.sendMessage(phoneNumber, 'Cancha no encontrada. Intenta de nuevo.');
      return;
    }

    const date = new Date(context.data.date);
    const slots = await this.calendarService.getAvailableSlots(date);
    const courtSlots = slots.filter(s => s.courtId === court.id);

    if (courtSlots.length === 0) {
      await this.sendMessage(phoneNumber, `No hay horarios disponibles para ${court.name}. Elige otra cancha.`);
      return;
    }

    let response = `⏰ Horarios disponibles para ${court.name}:\n\n`;
    courtSlots.forEach((slot, index) => {
      response += `${index + 1}. ${format(slot.startTime, 'HH:mm')}\n`;
    });
    response += '\nEscribe el número del horario que prefieres:';

    await this.sendMessage(phoneNumber, response);
    await this.updateConversationState(conversationId, ConversationState.SELECT_TIME, {
      date: context.data.date,
      courtId: court.id,
      slots: courtSlots.map(s => s.startTime.toISOString()),
    });
  }

  private async handleTimeSelection(
    userId: string,
    conversationId: string,
    message: string,
    phoneNumber: string,
    context: any
  ): Promise<void> {
    const slotIndex = parseInt(message) - 1;
    const slots = context.data.slots || [];

    if (slotIndex < 0 || slotIndex >= slots.length) {
      await this.sendMessage(phoneNumber, 'Horario inválido. Intenta de nuevo.');
      return;
    }

    const selectedTime = new Date(slots[slotIndex]);

    await this.sendMessage(
      phoneNumber,
      `⏱️ ¿Cuánto tiempo necesitas?\n\n1. 60 minutos\n2. 90 minutos\n3. 120 minutos\n\nEscribe el número:`
    );

    await this.updateConversationState(conversationId, ConversationState.SELECT_DURATION, {
      date: context.data.date,
      courtId: context.data.courtId,
      startTime: selectedTime.toISOString(),
    });
  }

  private async handleDurationSelection(
    userId: string,
    conversationId: string,
    message: string,
    phoneNumber: string,
    context: any
  ): Promise<void> {
    const durationMap: Record<string, number> = {
      '1': 60,
      '2': 90,
      '3': 120,
    };

    const duration = durationMap[message.trim()];

    if (!duration) {
      await this.sendMessage(phoneNumber, 'Duración inválida. Escribe 1, 2 o 3.');
      return;
    }

    // Create booking
    const result = await this.bookingService.createBooking({
      userId,
      courtId: context.data.courtId,
      startTime: new Date(context.data.startTime),
      duration,
    });

    if (result.success) {
      const court = courts.find(c => c.id === context.data.courtId);
      const dateStr = format(new Date(context.data.startTime), "dd/MM/yyyy 'a las' HH:mm", { locale: es });

      await this.whatsappService.sendTemplateMessage(phoneNumber, MessageTemplate.BOOKING_CONFIRMATION, {
        court: court?.name || '',
        date: dateStr.split(' a las ')[0],
        time: dateStr.split(' a las ')[1],
        duration: duration.toString(),
        bookingId: result.bookingId || '',
      });
    } else {
      await this.whatsappService.sendTemplateMessage(phoneNumber, MessageTemplate.ERROR, {
        error: result.error || 'Error desconocido',
      });
    }

    await this.updateConversationState(conversationId, ConversationState.MENU);
  }

  private async handleBookingCancellation(userId: string, message: string, phoneNumber: string): Promise<void> {
    const bookingIndex = parseInt(message) - 1;
    const bookings = await this.bookingService.getUserBookings(userId);

    if (bookingIndex < 0 || bookingIndex >= bookings.length) {
      await this.sendMessage(phoneNumber, 'Reserva inválida. Intenta de nuevo.');
      return;
    }

    const booking = bookings[bookingIndex];
    const result = await this.bookingService.cancelBooking(booking.id, userId);

    if (result.success) {
      const dateStr = format(booking.startTime, "dd/MM/yyyy 'a las' HH:mm", { locale: es });
      await this.whatsappService.sendTemplateMessage(phoneNumber, MessageTemplate.CANCELLATION_CONFIRMATION, {
        court: booking.court.name,
        date: dateStr.split(' a las ')[0],
        time: dateStr.split(' a las ')[1],
      });
    } else {
      await this.whatsappService.sendTemplateMessage(phoneNumber, MessageTemplate.ERROR, {
        error: result.error || 'Error desconocido',
      });
    }
  }

  private async sendMenu(phoneNumber: string, userId: string): Promise<void> {
    const user = await prisma.user.findUnique({ where: { id: userId } });
    await this.whatsappService.sendTemplateMessage(phoneNumber, MessageTemplate.WELCOME, {
      name: user?.name || '',
    });
  }

  private async sendMessage(to: string, message: string): Promise<void> {
    await this.whatsappService.sendMessage(to, message);
  }

  private async transferToHuman(conversationId: string, phoneNumber: string, reason: string): Promise<void> {
    await prisma.conversation.update({
      where: { id: conversationId },
      data: {
        status: ConversationStatus.NEEDS_HUMAN,
        flagReason: reason,
      },
    });

    await this.whatsappService.sendTemplateMessage(phoneNumber, MessageTemplate.HUMAN_TRANSFER, {});
    this.logger.info('Conversation transferred to human', { conversationId, reason });
  }

  private async getConversationContext(conversationId: string): Promise<any> {
    const messages = await prisma.message.findMany({
      where: { conversationId },
      orderBy: { createdAt: 'desc' },
      take: 10,
    });

    // Simple context extraction - could be enhanced with more sophisticated state management
    return {
      state: ConversationState.MENU,
      data: {},
    };
  }

  private async updateConversationState(conversationId: string, state: ConversationState, data: any = {}): Promise<void> {
    // Store state in conversation notes or separate state table
    await prisma.conversation.update({
      where: { id: conversationId },
      data: {
        flagReason: JSON.stringify({ state, data }),
      },
    });
  }
}
