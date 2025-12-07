import dotenv from 'dotenv';
import { CourtConfig } from '../types';

dotenv.config();

export const config = {
  port: parseInt(process.env.PORT || '3000', 10),
  nodeEnv: process.env.NODE_ENV || 'development',

  // Database
  databaseUrl: process.env.DATABASE_URL!,

  // Twilio
  twilio: {
    accountSid: process.env.TWILIO_ACCOUNT_SID!,
    authToken: process.env.TWILIO_AUTH_TOKEN!,
    whatsappNumber: process.env.TWILIO_WHATSAPP_NUMBER!,
  },

  // Google Calendar
  google: {
    clientId: process.env.GOOGLE_CLIENT_ID!,
    clientSecret: process.env.GOOGLE_CLIENT_SECRET!,
    redirectUri: process.env.GOOGLE_REDIRECT_URI!,
    refreshToken: process.env.GOOGLE_REFRESH_TOKEN!,
  },

  // Playtomic
  playtomic: {
    email: process.env.PLAYTOMIC_EMAIL!,
    password: process.env.PLAYTOMIC_PASSWORD!,
    clubId: process.env.PLAYTOMIC_CLUB_ID!,
    apiUrl: process.env.PLAYTOMIC_API_URL || 'https://playtomic.io/api/v1',
  },

  // Business
  business: {
    timezone: process.env.TIMEZONE || 'America/Mexico_City',
    startHour: parseInt(process.env.BUSINESS_START_HOUR || '7', 10),
    endHour: parseInt(process.env.BUSINESS_END_HOUR || '21', 10),
    defaultBookingDuration: parseInt(process.env.DEFAULT_BOOKING_DURATION || '60', 10),
    maxBookingDuration: parseInt(process.env.MAX_BOOKING_DURATION || '120', 10),
  },

  // Manager
  manager: {
    username: process.env.MANAGER_USERNAME || 'admin',
    password: process.env.MANAGER_PASSWORD!,
  },

  // Sync
  syncSchedule: process.env.SYNC_SCHEDULE || '*/15 * * * *',
};

export const courts: CourtConfig[] = [
  {
    id: 'court-1',
    name: 'Cancha 1',
    number: 1,
    calendarId: process.env.CALENDAR_ID_CANCHA_1!,
  },
  {
    id: 'court-2',
    name: 'Cancha 2',
    number: 2,
    calendarId: process.env.CALENDAR_ID_CANCHA_2!,
  },
  {
    id: 'court-3',
    name: 'Cancha 3',
    number: 3,
    calendarId: process.env.CALENDAR_ID_CANCHA_3!,
  },
  {
    id: 'court-4',
    name: 'Cancha 4',
    number: 4,
    calendarId: process.env.CALENDAR_ID_CANCHA_4!,
  },
];

export function validateConfig() {
  const required = [
    'DATABASE_URL',
    'TWILIO_ACCOUNT_SID',
    'TWILIO_AUTH_TOKEN',
    'TWILIO_WHATSAPP_NUMBER',
    'GOOGLE_CLIENT_ID',
    'GOOGLE_CLIENT_SECRET',
    'GOOGLE_REFRESH_TOKEN',
    'CALENDAR_ID_CANCHA_1',
    'CALENDAR_ID_CANCHA_2',
    'CALENDAR_ID_CANCHA_3',
    'CALENDAR_ID_CANCHA_4',
    'PLAYTOMIC_EMAIL',
    'PLAYTOMIC_PASSWORD',
    'PLAYTOMIC_CLUB_ID',
    'MANAGER_PASSWORD',
  ];

  const missing = required.filter(key => !process.env[key]);

  if (missing.length > 0) {
    throw new Error(`Missing required environment variables: ${missing.join(', ')}`);
  }
}
