import { PrismaClient } from '@prisma/client';
import { courts } from '../config';
import { Logger } from '../utils/logger';

const prisma = new PrismaClient();
const logger = new Logger('SeedDB');

async function main() {
  try {
    logger.info('Seeding database...');

    // Create courts
    for (const court of courts) {
      await prisma.court.upsert({
        where: { number: court.number },
        update: {
          name: court.name,
          calendarId: court.calendarId,
          isActive: true,
        },
        create: {
          name: court.name,
          number: court.number,
          calendarId: court.calendarId,
          isActive: true,
        },
      });

      logger.info(`Court ${court.name} created/updated`);
    }

    logger.info('Database seeded successfully');
  } catch (error) {
    logger.error('Error seeding database', error);
    process.exit(1);
  } finally {
    await prisma.$disconnect();
  }
}

main();
