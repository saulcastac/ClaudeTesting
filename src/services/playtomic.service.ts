import puppeteer, { Browser, Page } from 'puppeteer';
import { config } from '../config';
import { Logger } from '../utils/logger';
import { PlaytomicSlot } from '../types';
import { format } from 'date-fns';

export class PlaytomicService {
  private browser: Browser | null = null;
  private page: Page | null = null;
  private isLoggedIn = false;
  private logger = new Logger('PlaytomicService');

  async initialize() {
    try {
      this.browser = await puppeteer.launch({
        headless: true,
        args: [
          '--no-sandbox',
          '--disable-setuid-sandbox',
          '--disable-dev-shm-usage',
          '--disable-accelerated-2d-canvas',
          '--disable-gpu',
        ],
      });

      this.page = await this.browser.newPage();
      await this.page.setViewport({ width: 1920, height: 1080 });

      this.logger.info('Puppeteer initialized');
    } catch (error) {
      this.logger.error('Error initializing Puppeteer', error);
      throw error;
    }
  }

  async login() {
    if (!this.page) {
      await this.initialize();
    }

    try {
      this.logger.info('Logging in to Playtomic Manager');

      await this.page!.goto('https://playtomic.io/manager/login', {
        waitUntil: 'networkidle2',
      });

      // Wait for login form
      await this.page!.waitForSelector('input[type="email"]');

      // Fill login form
      await this.page!.type('input[type="email"]', config.playtomic.email);
      await this.page!.type('input[type="password"]', config.playtomic.password);

      // Click login button
      await Promise.all([
        this.page!.click('button[type="submit"]'),
        this.page!.waitForNavigation({ waitUntil: 'networkidle2' }),
      ]);

      // Verify login success
      const url = this.page!.url();
      if (url.includes('/manager/dashboard') || url.includes('/manager/bookings')) {
        this.isLoggedIn = true;
        this.logger.info('Successfully logged in to Playtomic Manager');
      } else {
        throw new Error('Login failed - unexpected redirect');
      }
    } catch (error) {
      this.logger.error('Error logging in to Playtomic', error);
      throw error;
    }
  }

  async ensureLoggedIn() {
    if (!this.isLoggedIn) {
      await this.login();
    }
  }

  async getAvailableSlots(date: Date, courtNumber?: number): Promise<PlaytomicSlot[]> {
    try {
      await this.ensureLoggedIn();

      const dateStr = format(date, 'yyyy-MM-dd');
      const url = `https://playtomic.io/manager/bookings?club_id=${config.playtomic.clubId}&date=${dateStr}`;

      await this.page!.goto(url, { waitUntil: 'networkidle2' });

      // Wait for slots to load
      await this.page!.waitForSelector('.slot', { timeout: 5000 }).catch(() => {
        this.logger.warn('No slots found on page');
      });

      // Extract available slots
      const slots = await this.page!.evaluate((courtNum) => {
        const slotElements = document.querySelectorAll('.slot.available');
        const results: any[] = [];

        slotElements.forEach((slot) => {
          const courtId = slot.getAttribute('data-court-id');
          const startTime = slot.getAttribute('data-start-time');
          const endTime = slot.getAttribute('data-end-time');
          const price = parseFloat(slot.getAttribute('data-price') || '0');
          const court = parseInt(slot.getAttribute('data-court-number') || '0');

          if (courtNum && court !== courtNum) {
            return;
          }

          if (courtId && startTime && endTime) {
            results.push({
              courtId,
              startTime,
              endTime,
              price,
              available: true,
            });
          }
        });

        return results;
      }, courtNumber);

      this.logger.info(`Found ${slots.length} available slots`);
      return slots;
    } catch (error) {
      this.logger.error('Error getting available slots from Playtomic', error);
      return [];
    }
  }

  async createBooking(
    courtNumber: number,
    startTime: Date,
    duration: number,
    playerName: string,
    playerPhone: string
  ): Promise<string | null> {
    try {
      await this.ensureLoggedIn();

      const dateStr = format(startTime, 'yyyy-MM-dd');
      const timeStr = format(startTime, 'HH:mm');

      this.logger.info('Creating booking in Playtomic', { courtNumber, startTime: timeStr, playerName });

      // Navigate to bookings page
      const url = `https://playtomic.io/manager/bookings?club_id=${config.playtomic.clubId}&date=${dateStr}`;
      await this.page!.goto(url, { waitUntil: 'networkidle2' });

      // Click on the specific slot
      const slotSelector = `.slot[data-court-number="${courtNumber}"][data-start-time*="${timeStr}"]`;
      await this.page!.waitForSelector(slotSelector, { timeout: 5000 });
      await this.page!.click(slotSelector);

      // Wait for booking form
      await this.page!.waitForSelector('.booking-form', { timeout: 5000 });

      // Fill booking form
      await this.page!.type('input[name="player_name"]', playerName);
      await this.page!.type('input[name="player_phone"]', playerPhone);

      // Select duration if needed
      if (duration !== 60) {
        await this.page!.select('select[name="duration"]', duration.toString());
      }

      // Submit booking
      await Promise.all([
        this.page!.click('button.submit-booking'),
        this.page!.waitForNavigation({ waitUntil: 'networkidle2' }),
      ]);

      // Get booking ID from response
      const bookingId = await this.page!.evaluate(() => {
        const successMsg = document.querySelector('.booking-success');
        return successMsg?.getAttribute('data-booking-id') || null;
      });

      if (bookingId) {
        this.logger.info('Booking created successfully', { bookingId });
      } else {
        this.logger.warn('Booking created but ID not found');
      }

      return bookingId;
    } catch (error) {
      this.logger.error('Error creating booking in Playtomic', error);
      throw error;
    }
  }

  async cancelBooking(bookingId: string): Promise<boolean> {
    try {
      await this.ensureLoggedIn();

      this.logger.info('Cancelling booking in Playtomic', { bookingId });

      // Navigate to booking details
      const url = `https://playtomic.io/manager/bookings/${bookingId}`;
      await this.page!.goto(url, { waitUntil: 'networkidle2' });

      // Click cancel button
      await this.page!.waitForSelector('button.cancel-booking');
      await this.page!.click('button.cancel-booking');

      // Confirm cancellation
      await this.page!.waitForSelector('button.confirm-cancel');
      await Promise.all([
        this.page!.click('button.confirm-cancel'),
        this.page!.waitForNavigation({ waitUntil: 'networkidle2' }),
      ]);

      // Verify cancellation
      const cancelled = await this.page!.evaluate(() => {
        return document.querySelector('.cancellation-success') !== null;
      });

      if (cancelled) {
        this.logger.info('Booking cancelled successfully');
      }

      return cancelled;
    } catch (error) {
      this.logger.error('Error cancelling booking in Playtomic', error);
      return false;
    }
  }

  async getAllBookings(date: Date): Promise<any[]> {
    try {
      await this.ensureLoggedIn();

      const dateStr = format(date, 'yyyy-MM-dd');
      const url = `https://playtomic.io/manager/bookings?club_id=${config.playtomic.clubId}&date=${dateStr}`;

      await this.page!.goto(url, { waitUntil: 'networkidle2' });

      // Extract all bookings
      const bookings = await this.page!.evaluate(() => {
        const bookingElements = document.querySelectorAll('.booking-item');
        const results: any[] = [];

        bookingElements.forEach((booking) => {
          results.push({
            id: booking.getAttribute('data-booking-id'),
            courtNumber: booking.getAttribute('data-court-number'),
            startTime: booking.getAttribute('data-start-time'),
            endTime: booking.getAttribute('data-end-time'),
            playerName: booking.querySelector('.player-name')?.textContent || '',
            status: booking.getAttribute('data-status'),
          });
        });

        return results;
      });

      this.logger.info(`Found ${bookings.length} bookings in Playtomic`);
      return bookings;
    } catch (error) {
      this.logger.error('Error getting bookings from Playtomic', error);
      return [];
    }
  }

  async close() {
    if (this.browser) {
      await this.browser.close();
      this.browser = null;
      this.page = null;
      this.isLoggedIn = false;
      this.logger.info('Browser closed');
    }
  }
}
