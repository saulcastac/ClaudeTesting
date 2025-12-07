import { PrismaClient, BookingStatus, BookingSource } from '@prisma/client';
import { CalendarService } from './calendar.service';
import { PlaytomicService } from './playtomic.service';
import { Logger } from '../utils/logger';
import { BookingRequest, BookingResult } from '../types';
import { courts } from '../config';

const prisma = new PrismaClient();

export class BookingService {
  private calendarService: CalendarService;
  private playtomicService: PlaytomicService;
  private logger = new Logger('BookingService');

  constructor() {
    this.calendarService = new CalendarService();
    this.playtomicService = new PlaytomicService();
  }

  async initialize() {
    await this.playtomicService.initialize();
  }

  async createBooking(request: BookingRequest): Promise<BookingResult> {
    try {
      this.logger.info('Creating booking', request);

      // 1. Check availability in Google Calendar
      const isAvailable = await this.calendarService.checkAvailability(
        request.courtId,
        request.startTime,
        request.duration
      );

      if (!isAvailable) {
        return {
          success: false,
          error: 'El horario seleccionado no está disponible',
        };
      }

      // 2. Get court info
      const court = courts.find(c => c.id === request.courtId);
      if (!court) {
        return {
          success: false,
          error: 'Cancha no encontrada',
        };
      }

      // 3. Create event in Google Calendar
      const eventSummary = request.playerName || 'Reserva de pádel';
      const eventDescription = `Reserva desde WhatsApp\nUsuario: ${request.userId}\n${request.notes || ''}`;

      const googleEventId = await this.calendarService.createEvent(
        request.courtId,
        request.startTime,
        request.duration,
        eventSummary,
        eventDescription
      );

      // 4. Create booking in database
      const dbCourt = await prisma.court.findFirst({
        where: { number: court.number },
      });

      if (!dbCourt) {
        throw new Error('Court not found in database');
      }

      const booking = await prisma.booking.create({
        data: {
          userId: request.userId,
          courtId: dbCourt.id,
          startTime: request.startTime,
          endTime: new Date(request.startTime.getTime() + request.duration * 60000),
          duration: request.duration,
          status: BookingStatus.PENDING,
          source: BookingSource.WHATSAPP,
          googleEventId,
          playerName: request.playerName,
          playerEmail: request.playerEmail,
          notes: request.notes,
        },
      });

      // 5. Create booking in Playtomic (background task, don't wait)
      this.createPlaytomicBooking(booking.id, court.number, request).catch(error => {
        this.logger.error('Error creating Playtomic booking (async)', error);
      });

      this.logger.info('Booking created successfully', { bookingId: booking.id });

      return {
        success: true,
        bookingId: booking.id,
        googleEventId,
      };
    } catch (error) {
      this.logger.error('Error creating booking', error);
      return {
        success: false,
        error: 'Error al crear la reserva. Por favor intenta de nuevo.',
      };
    }
  }

  private async createPlaytomicBooking(
    bookingId: string,
    courtNumber: number,
    request: BookingRequest
  ): Promise<void> {
    try {
      // Get user phone for Playtomic
      const user = await prisma.user.findUnique({
        where: { id: request.userId },
      });

      if (!user) {
        throw new Error('User not found');
      }

      const playtomicEventId = await this.playtomicService.createBooking(
        courtNumber,
        request.startTime,
        request.duration,
        request.playerName || user.name || 'Cliente',
        user.phoneNumber
      );

      if (playtomicEventId) {
        await prisma.booking.update({
          where: { id: bookingId },
          data: {
            playtomicEventId,
            status: BookingStatus.CONFIRMED,
          },
        });

        this.logger.info('Playtomic booking created', { bookingId, playtomicEventId });
      }
    } catch (error) {
      this.logger.error('Error creating Playtomic booking', error);

      // Update booking status to indicate Playtomic sync failed
      await prisma.booking.update({
        where: { id: bookingId },
        data: {
          notes: `${request.notes || ''}\n[SYNC ERROR] Playtomic sync failed`,
        },
      });
    }
  }

  async cancelBooking(bookingId: string, userId: string): Promise<BookingResult> {
    try {
      this.logger.info('Cancelling booking', { bookingId, userId });

      // 1. Get booking
      const booking = await prisma.booking.findFirst({
        where: {
          id: bookingId,
          userId: userId,
          status: { not: BookingStatus.CANCELLED },
        },
        include: {
          court: true,
        },
      });

      if (!booking) {
        return {
          success: false,
          error: 'Reserva no encontrada o ya fue cancelada',
        };
      }

      // 2. Delete from Google Calendar
      if (booking.googleEventId) {
        const court = courts.find(c => c.number === booking.court.number);
        if (court) {
          await this.calendarService.deleteEvent(court.id, booking.googleEventId);
        }
      }

      // 3. Cancel in Playtomic (background)
      if (booking.playtomicEventId) {
        this.playtomicService.cancelBooking(booking.playtomicEventId).catch(error => {
          this.logger.error('Error cancelling Playtomic booking (async)', error);
        });
      }

      // 4. Update database
      await prisma.booking.update({
        where: { id: bookingId },
        data: {
          status: BookingStatus.CANCELLED,
        },
      });

      this.logger.info('Booking cancelled successfully', { bookingId });

      return {
        success: true,
        bookingId,
      };
    } catch (error) {
      this.logger.error('Error cancelling booking', error);
      return {
        success: false,
        error: 'Error al cancelar la reserva. Por favor intenta de nuevo.',
      };
    }
  }

  async getUserBookings(userId: string, includeCompleted: boolean = false) {
    const whereClause: any = { userId };

    if (!includeCompleted) {
      whereClause.status = {
        notIn: [BookingStatus.CANCELLED, BookingStatus.COMPLETED],
      };
      whereClause.startTime = {
        gte: new Date(),
      };
    }

    return prisma.booking.findMany({
      where: whereClause,
      include: {
        court: true,
      },
      orderBy: {
        startTime: 'asc',
      },
    });
  }

  async getBookingById(bookingId: string) {
    return prisma.booking.findUnique({
      where: { id: bookingId },
      include: {
        user: true,
        court: true,
      },
    });
  }

  async cleanup() {
    await this.playtomicService.close();
  }
}
