import { SyncService } from '../services/sync.service';
import { Logger } from '../utils/logger';

const logger = new Logger('SyncScript');

async function main() {
  try {
    const syncService = new SyncService();
    await syncService.initialize();

    logger.info('Starting manual sync');

    // Sync today
    const today = new Date();
    await syncService.fullSync(today);

    logger.info('Sync completed successfully');

    await syncService.cleanup();
    process.exit(0);
  } catch (error) {
    logger.error('Error in sync script', error);
    process.exit(1);
  }
}

main();
