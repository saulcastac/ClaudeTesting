export interface CourtConfig {
  id: string;
  name: string;
  number: number;
  calendarId: string;
}

export interface AvailabilitySlot {
  courtId: string;
  courtName: string;
  startTime: Date;
  endTime: Date;
  available: boolean;
}

export interface BookingRequest {
  userId: string;
  courtId: string;
  startTime: Date;
  duration: number;
  playerName?: string;
  playerEmail?: string;
  notes?: string;
}

export interface BookingResult {
  success: boolean;
  bookingId?: string;
  error?: string;
  googleEventId?: string;
  playtomicEventId?: string;
}

export interface ConversationContext {
  conversationId: string;
  userId: string;
  state: ConversationState;
  data: Record<string, any>;
}

export enum ConversationState {
  GREETING = 'GREETING',
  MENU = 'MENU',
  CHECK_AVAILABILITY = 'CHECK_AVAILABILITY',
  SELECT_COURT = 'SELECT_COURT',
  SELECT_DATE = 'SELECT_DATE',
  SELECT_TIME = 'SELECT_TIME',
  SELECT_DURATION = 'SELECT_DURATION',
  CONFIRM_BOOKING = 'CONFIRM_BOOKING',
  CANCEL_BOOKING = 'CANCEL_BOOKING',
  VIEW_BOOKINGS = 'VIEW_BOOKINGS',
  NEEDS_HUMAN = 'NEEDS_HUMAN',
}

export interface PlaytomicCredentials {
  email: string;
  password: string;
  clubId: string;
}

export interface PlaytomicSlot {
  courtId: string;
  startTime: string;
  endTime: string;
  price: number;
  available: boolean;
}
