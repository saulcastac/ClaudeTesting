import twilio from 'twilio';
import { config } from '../config';
import { Logger } from '../utils/logger';

export class WhatsAppService {
  private client: twilio.Twilio;
  private logger = new Logger('WhatsAppService');

  constructor() {
    this.client = twilio(config.twilio.accountSid, config.twilio.authToken);
  }

  async sendMessage(to: string, message: string): Promise<string> {
    try {
      // Ensure the 'to' number is in WhatsApp format
      const toNumber = to.startsWith('whatsapp:') ? to : `whatsapp:${to}`;

      const response = await this.client.messages.create({
        body: message,
        from: config.twilio.whatsappNumber,
        to: toNumber,
      });

      this.logger.info('Message sent', { to: toNumber, sid: response.sid });
      return response.sid;
    } catch (error) {
      this.logger.error('Error sending message', error);
      throw error;
    }
  }

  async sendTemplateMessage(to: string, template: MessageTemplate, data: Record<string, string>): Promise<string> {
    const message = this.formatTemplate(template, data);
    return this.sendMessage(to, message);
  }

  private formatTemplate(template: MessageTemplate, data: Record<string, string>): string {
    switch (template) {
      case MessageTemplate.WELCOME:
        return `¡Hola ${data.name || 'amigo'}! 👋

Bienvenido al sistema de reservas de pádel.

Opciones disponibles:
1️⃣ Ver disponibilidad
2️⃣ Hacer una reserva
3️⃣ Ver mis reservas
4️⃣ Cancelar una reserva
5️⃣ Hablar con el manager

Responde con el número de la opción que deseas.`;

      case MessageTemplate.AVAILABILITY:
        return `📅 Disponibilidad para ${data.date}:

${data.slots}

Responde con el número de la cancha y horario que prefieres.`;

      case MessageTemplate.BOOKING_CONFIRMATION:
        return `✅ ¡Reserva confirmada!

📍 Cancha: ${data.court}
📅 Fecha: ${data.date}
⏰ Hora: ${data.time}
⏱️ Duración: ${data.duration} minutos

ID de reserva: ${data.bookingId}

¡Nos vemos en la cancha! 🎾`;

      case MessageTemplate.BOOKING_REMINDER:
        return `⏰ Recordatorio de reserva

Tu reserva es en ${data.timeUntil}:

📍 Cancha: ${data.court}
📅 Fecha: ${data.date}
⏰ Hora: ${data.time}

¡Nos vemos pronto! 🎾`;

      case MessageTemplate.CANCELLATION_CONFIRMATION:
        return `❌ Reserva cancelada

Tu reserva ha sido cancelada exitosamente:

📍 Cancha: ${data.court}
📅 Fecha: ${data.date}
⏰ Hora: ${data.time}

Esperamos verte pronto. ¡Hasta la próxima! 👋`;

      case MessageTemplate.ERROR:
        return `⚠️ Ups, algo salió mal

${data.error}

Por favor intenta de nuevo o escribe "ayuda" para ver las opciones.`;

      case MessageTemplate.HUMAN_TRANSFER:
        return `👤 Transferido al manager

Un miembro de nuestro equipo se pondrá en contacto contigo pronto.

Mientras tanto, puedes escribir tu consulta y la atenderemos lo antes posible.`;

      default:
        return data.message || '';
    }
  }

  formatPhoneNumber(phone: string): string {
    // Remove all non-digit characters
    let cleaned = phone.replace(/\D/g, '');

    // If the number doesn't start with country code, assume Mexico (+52)
    if (!cleaned.startsWith('52') && cleaned.length === 10) {
      cleaned = '52' + cleaned;
    }

    return `+${cleaned}`;
  }

  async sendMedia(to: string, mediaUrl: string, caption?: string): Promise<string> {
    try {
      const toNumber = to.startsWith('whatsapp:') ? to : `whatsapp:${to}`;

      const response = await this.client.messages.create({
        from: config.twilio.whatsappNumber,
        to: toNumber,
        mediaUrl: [mediaUrl],
        body: caption,
      });

      this.logger.info('Media message sent', { to: toNumber, sid: response.sid });
      return response.sid;
    } catch (error) {
      this.logger.error('Error sending media message', error);
      throw error;
    }
  }
}

export enum MessageTemplate {
  WELCOME = 'WELCOME',
  AVAILABILITY = 'AVAILABILITY',
  BOOKING_CONFIRMATION = 'BOOKING_CONFIRMATION',
  BOOKING_REMINDER = 'BOOKING_REMINDER',
  CANCELLATION_CONFIRMATION = 'CANCELLATION_CONFIRMATION',
  ERROR = 'ERROR',
  HUMAN_TRANSFER = 'HUMAN_TRANSFER',
}
