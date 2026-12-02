/**
 * npm run seed         Empties the database, creates the test users and imports the 4 CSVs from data/.
 * npm run seed:empty   Empties the database and only creates the test users. Useful to show the import
 *                      in the demo: you then upload the CSVs yourself on the import screen.
 *
 * The quotes CSV contains sent quotes whose last follow-up was long ago,
 * so right after the import there are overdue follow-ups (bell icon + dashboard).
 */
import { NestFactory } from '@nestjs/core';
import { getConnectionToken, getModelToken } from '@nestjs/mongoose';
import { Connection, Model } from 'mongoose';
import { AppModule } from './app.module';
import { DEMO_PASSWORD, DEMO_USERS, DemoDataService } from './demo-data';
import { User } from './schemas/user.schema';

async function seed() {
  process.env.ZITWERK_SEED = '1';
  const empty = process.argv.includes('--empty');
  const app = await NestFactory.createApplicationContext(AppModule, { logger: ['error', 'warn'] });
  const connection = app.get<Connection>(getConnectionToken());
  const demo = app.get(DemoDataService);

  console.log(`Emptying database "${connection.name}"...`);
  await connection.dropDatabase();
  await app.get<Model<User>>(getModelToken(User.name)).syncIndexes();

  await demo.createUsers();
  console.log(`${DEMO_USERS.length} users created (password: ${DEMO_PASSWORD})`);
  console.log('  sales:      jonas@zitwerk.be');
  console.log('  management: directie@zitwerk.be');
  console.log('  admin:      nadia@zitwerk.be');

  if (empty) {
    console.log('No data imported: upload the CSV files on the import screen.');
  } else {
    for (const line of await demo.importData()) console.log(`  ${line}`);
  }
  await app.close();
}

seed().catch((e) => {
  console.error(e);
  process.exit(1);
});
