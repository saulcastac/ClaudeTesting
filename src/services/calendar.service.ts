import { google, calendar_v3 } from 'googleapis';
import { OAuth2Client } from 'google-auth-library';
import { config, courts } from '../config';
import { Logger } from '../utils/logger';
import { AvailabilitySlot } from '../types';
import { addMinutes, format, parseISO } from 'date-fns';
import { toZonedTime } from 'date-fns-tz';

export class CalendarService {
  private calendar: calendar_v3.Calendar;
  private auth: OAuth2Client;
  private logger = new Logger('CalendarService');

  constructor() {
    this.auth = new google.auth.OAuth2(
      config.google.clientId,
      config.google.clientSecret,
      config.google.redirectUri
    );

    this.auth.setCredentials({
      refresh_token: config.google.refreshToken,
    });

    this.calendar = google.calendar({ version: 'v3', auth: this.auth });
  }

  async checkAvailability(
    courtId: string,
    startTime: Date,
    duration: number
  ): Promise<boolean> {
    try {
      const court = courts.find(c => c.id === courtId);
      if (!court) {
        throw new Error(`Court ${courtId} not found`);
      }

      const endTime = addMinutes(startTime, duration);

      const response = await this.calendar.events.list({
        calendarId: court.calendarId,
        timeMin: startTime.toISOString(),
        timeMax: endTime.toISOString(),
        singleEvents: true,
        orderBy: 'startTime',
      });

      const events = response.data.items || [];
      return events.length === 0;
    } catch (error) {
      this.logger.error('Error checking availability', error);
      throw error;
    }
  }

  async getAvailableSlots(
    date: Date,
    duration: number = config.business.defaultBookingDuration
  ): Promise<AvailabilitySlot[]> {
    try {
      const startOfDay = new Date(date);
      startOfDay.setHours(config.business.startHour, 0, 0, 0);

      const endOfDay = new Date(date);
      endOfDay.setHours(config.business.endHour, 0, 0, 0);

      const slots: AvailabilitySlot[] = [];

      for (const court of courts) {
        const response = await this.calendar.events.list({
          calendarId: court.calendarId,
          timeMin: startOfDay.toISOString(),
          timeMax: endOfDay.toISOString(),
          singleEvents: true,
          orderBy: 'startTime',
        });

        const bookedSlots = response.data.items || [];
        const bookedTimes = new Set(
          bookedSlots.map(event => event.start?.dateTime || '')
        );

        let currentTime = new Date(startOfDay);
        while (currentTime < endOfDay) {
          const slotEnd = addMinutes(currentTime, duration);

          if (slotEnd <= endOfDay) {
            const isBooked = bookedTimes.has(currentTime.toISOString());

            slots.push({
              courtId: court.id,
              courtName: court.name,
              startTime: new Date(currentTime),
              endTime: slotEnd,
              available: !isBooked,
            });
          }

          currentTime = addMinutes(currentTime, duration);
        }
      }

      return slots.filter(slot => slot.available);
    } catch (error) {
      this.logger.error('Error getting available slots', error);
      throw error;
    }
  }

  async createEvent(
    courtId: string,
    startTime: Date,
    duration: number,
    summary: string,
    description?: string
  ): Promise<string> {
    try {
      const court = courts.find(c => c.id === courtId);
      if (!court) {
        throw new Error(`Court ${courtId} not found`);
      }

      const endTime = addMinutes(startTime, duration);

      const event: calendar_v3.Schema$Event = {
        summary: `${summary} - ${court.name}`,
        description: description || '',
        start: {
          dateTime: startTime.toISOString(),
          timeZone: config.business.timezone,
        },
        end: {
          dateTime: endTime.toISOString(),
          timeZone: config.business.timezone,
        },
        colorId: '2', // Green color for confirmed bookings
      };

      const response = await this.calendar.events.insert({
        calendarId: court.calendarId,
        requestBody: event,
      });

      this.logger.info('Event created', { eventId: response.data.id, court: court.name });
      return response.data.id!;
    } catch (error) {
      this.logger.error('Error creating event', error);
      throw error;
    }
  }

  async updateEvent(
    courtId: string,
    eventId: string,
    updates: Partial<calendar_v3.Schema$Event>
  ): Promise<void> {
    try {
      const court = courts.find(c => c.id === courtId);
      if (!court) {
        throw new Error(`Court ${courtId} not found`);
      }

      await this.calendar.events.patch({
        calendarId: court.calendarId,
        eventId: eventId,
        requestBody: updates,
      });

      this.logger.info('Event updated', { eventId, court: court.name });
    } catch (error) {
      this.logger.error('Error updating event', error);
      throw error;
    }
  }

  async deleteEvent(courtId: string, eventId: string): Promise<void> {
    try {
      const court = courts.find(c => c.id === courtId);
      if (!court) {
        throw new Error(`Court ${courtId} not found`);
      }

      await this.calendar.events.delete({
        calendarId: court.calendarId,
        eventId: eventId,
      });

      this.logger.info('Event deleted', { eventId, court: court.name });
    } catch (error) {
      this.logger.error('Error deleting event', error);
      throw error;
    }
  }

  async getAllEvents(startDate: Date, endDate: Date): Promise<calendar_v3.Schema$Event[]> {
    try {
      const allEvents: calendar_v3.Schema$Event[] = [];

      for (const court of courts) {
        const response = await this.calendar.events.list({
          calendarId: court.calendarId,
          timeMin: startDate.toISOString(),
          timeMax: endDate.toISOString(),
          singleEvents: true,
          orderBy: 'startTime',
        });

        const events = (response.data.items || []).map(event => ({
          ...event,
          extendedProperties: {
            ...event.extendedProperties,
            private: {
              ...event.extendedProperties?.private,
              courtId: court.id,
              courtName: court.name,
            },
          },
        }));

        allEvents.push(...events);
      }

      return allEvents;
    } catch (error) {
      this.logger.error('Error getting all events', error);
      throw error;
    }
  }
}
