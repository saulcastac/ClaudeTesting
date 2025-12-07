import { PrismaClient, BookingStatus, BookingSource } from '@prisma/client';
import { CalendarService } from './calendar.service';
import { PlaytomicService } from './playtomic.service';
import { Logger } from '../utils/logger';
import { courts } from '../config';
import { startOfDay, endOfDay, parseISO } from 'date-fns';

const prisma = new PrismaClient();

export class SyncService {
  private calendarService: CalendarService;
  private playtomicService: PlaytomicService;
  private logger = new Logger('SyncService');

  constructor() {
    this.calendarService = new CalendarService();
    this.playtomicService = new PlaytomicService();
  }

  async initialize() {
    await this.playtomicService.initialize();
  }

  async syncCalendarToPlaytomic(date: Date): Promise<void> {
    const syncLog = await prisma.syncLog.create({
      data: {
        syncType: 'calendar_to_playtomic',
        status: 'running',
      },
    });

    try {
      this.logger.info('Starting Calendar -> Playtomic sync', { date });

      const startDate = startOfDay(date);
      const endDate = endOfDay(date);

      // Get all events from Google Calendar
      const calendarEvents = await this.calendarService.getAllEvents(startDate, endDate);

      // Get all bookings from Playtomic
      const playtomicBookings = await this.playtomicService.getAllBookings(date);
      const playtomicEventIds = new Set(playtomicBookings.map(b => b.id));

      let synced = 0;
      const errors: string[] = [];

      for (const event of calendarEvents) {
        try {
          if (!event.start?.dateTime || !event.end?.dateTime) {
            continue;
          }

          // Check if event already exists in our database
          const existingBooking = await prisma.booking.findFirst({
            where: {
              googleEventId: event.id!,
            },
            include: {
              court: true,
            },
          });

          // If booking exists in DB but not in Playtomic, create it
          if (existingBooking && !existingBooking.playtomicEventId) {
            const court = courts.find(c => c.number === existingBooking.court.number);
            if (!court) continue;

            const user = await prisma.user.findUnique({
              where: { id: existingBooking.userId },
            });

            if (!user) continue;

            const playtomicEventId = await this.playtomicService.createBooking(
              court.number,
              new Date(event.start.dateTime),
              existingBooking.duration,
              existingBooking.playerName || user.name || 'Cliente',
              user.phoneNumber
            );

            if (playtomicEventId) {
              await prisma.booking.update({
                where: { id: existingBooking.id },
                data: {
                  playtomicEventId,
                  status: BookingStatus.CONFIRMED,
                },
              });
              synced++;
            }
          }
        } catch (error: any) {
          errors.push(`Event ${event.id}: ${error.message}`);
          this.logger.error('Error syncing event to Playtomic', error);
        }
      }

      await prisma.syncLog.update({
        where: { id: syncLog.id },
        data: {
          status: errors.length > 0 ? 'error' : 'success',
          itemsSynced: synced,
          errors: errors.length > 0 ? errors.join('\n') : null,
          completedAt: new Date(),
        },
      });

      this.logger.info('Calendar -> Playtomic sync completed', { synced, errors: errors.length });
    } catch (error) {
      this.logger.error('Error in Calendar -> Playtomic sync', error);
      await prisma.syncLog.update({
        where: { id: syncLog.id },
        data: {
          status: 'error',
          errors: error instanceof Error ? error.message : 'Unknown error',
          completedAt: new Date(),
        },
      });
    }
  }

  async syncPlaytomicToCalendar(date: Date): Promise<void> {
    const syncLog = await prisma.syncLog.create({
      data: {
        syncType: 'playtomic_to_calendar',
        status: 'running',
      },
    });

    try {
      this.logger.info('Starting Playtomic -> Calendar sync', { date });

      // Get all bookings from Playtomic
      const playtomicBookings = await this.playtomicService.getAllBookings(date);

      let synced = 0;
      const errors: string[] = [];

      for (const playtomicBooking of playtomicBookings) {
        try {
          if (!playtomicBooking.id || !playtomicBooking.startTime) {
            continue;
          }

          // Check if booking already exists in our database
          const existingBooking = await prisma.booking.findFirst({
            where: {
              playtomicEventId: playtomicBooking.id,
            },
          });

          // If booking exists in Playtomic but not in our system, create it
          if (!existingBooking) {
            const court = courts.find(c => c.number === parseInt(playtomicBooking.courtNumber));
            if (!court) continue;

            const startTime = parseISO(playtomicBooking.startTime);
            const endTime = parseISO(playtomicBooking.endTime);
            const duration = Math.round((endTime.getTime() - startTime.getTime()) / 60000);

            // Create in Google Calendar
            const googleEventId = await this.calendarService.createEvent(
              court.id,
              startTime,
              duration,
              `${playtomicBooking.playerName} - Desde Playtomic`,
              `Reserva importada desde Playtomic\nID: ${playtomicBooking.id}`
            );

            // Create or get user
            let user = await prisma.user.findFirst({
              where: {
                name: playtomicBooking.playerName,
              },
            });

            if (!user) {
              user = await prisma.user.create({
                data: {
                  phoneNumber: `playtomic_${playtomicBooking.id}`,
                  name: playtomicBooking.playerName,
                },
              });
            }

            // Get court from DB
            const dbCourt = await prisma.court.findFirst({
              where: { number: court.number },
            });

            if (!dbCourt) continue;

            // Create in database
            await prisma.booking.create({
              data: {
                userId: user.id,
                courtId: dbCourt.id,
                startTime,
                endTime,
                duration,
                status: BookingStatus.CONFIRMED,
                source: BookingSource.PLAYTOMIC,
                googleEventId,
                playtomicEventId: playtomicBooking.id,
                playerName: playtomicBooking.playerName,
              },
            });

            synced++;
          }
        } catch (error: any) {
          errors.push(`Playtomic booking ${playtomicBooking.id}: ${error.message}`);
          this.logger.error('Error syncing Playtomic booking to Calendar', error);
        }
      }

      await prisma.syncLog.update({
        where: { id: syncLog.id },
        data: {
          status: errors.length > 0 ? 'error' : 'success',
          itemsSynced: synced,
          errors: errors.length > 0 ? errors.join('\n') : null,
          completedAt: new Date(),
        },
      });

      this.logger.info('Playtomic -> Calendar sync completed', { synced, errors: errors.length });
    } catch (error) {
      this.logger.error('Error in Playtomic -> Calendar sync', error);
      await prisma.syncLog.update({
        where: { id: syncLog.id },
        data: {
          status: 'error',
          errors: error instanceof Error ? error.message : 'Unknown error',
          completedAt: new Date(),
        },
      });
    }
  }

  async fullSync(date: Date): Promise<void> {
    this.logger.info('Starting full bidirectional sync', { date });
    await this.syncPlaytomicToCalendar(date);
    await this.syncCalendarToPlaytomic(date);
    this.logger.info('Full sync completed');
  }

  async cleanup() {
    await this.playtomicService.close();
  }
}
