import { Injectable, Logger, OnApplicationBootstrap } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import * as bcrypt from 'bcrypt';
import { existsSync, readFileSync } from 'fs';
import { Model } from 'mongoose';
import { join } from 'path';
import { addDays, Role } from './common/constants';
import { ImportService, ImportType } from './import/import.service';
import { Company } from './schemas/company.schema';
import { Contract } from './schemas/contract.schema';
import { User } from './schemas/user.schema';
import { TasksService } from './tasks/tasks.module';

export const DEMO_PASSWORD = 'zitwerk123';

export const DEMO_USERS: { name: string; email: string; role: Role }[] = [
  { name: 'Directie Zitwerk', email: 'directie@zitwerk.be', role: 'management' },
  // Nadia manages the system herself: users, products and the import.
  { name: 'Nadia', email: 'nadia@zitwerk.be', role: 'admin' },
  // The account managers from the CSVs, so the import can link every company and deal to an owner.
  { name: 'Jonas Peeters', email: 'jonas@zitwerk.be', role: 'sales' },
  { name: 'Kevin Jacobs', email: 'kevin@zitwerk.be', role: 'sales' },
  { name: 'Lien Claes', email: 'lien@zitwerk.be', role: 'sales' },
  { name: 'Ines Willems', email: 'ines@zitwerk.be', role: 'sales' },
  { name: 'Bart Wouters', email: 'bart@zitwerk.be', role: 'sales' },
  { name: 'Sofie Maes', email: 'sofie@zitwerk.be', role: 'sales' },
];

/** In this order: contacts and quotes refer to companies. */
const DATA_FILES: [ImportType, string][] = [
  ['products', 'zitwerk-producten.csv'],
  ['companies', 'zitwerk-bedrijven.csv'],
  ['contacts', 'zitwerk-contactpersonen.csv'],
  ['quotes', 'zitwerk-offertes.csv'],
];

/** The data/ folder in the root of the repository (works from src/ and from dist/). */
export const DATA_DIR = process.env.DATA_DIR ?? join(__dirname, '..', '..', 'data');

/**
 * Test users and the CSVs from data/.
 * When the API starts on an empty database (no users), this happens automatically,
 * so `npm run start` gives you a filled app right away.
 */
@Injectable()
export class DemoDataService implements OnApplicationBootstrap {
  private readonly logger = new Logger('Demo data');

  constructor(
    @InjectModel(User.name) private readonly users: Model<User>,
    @InjectModel(Company.name) private readonly companies: Model<Company>,
    @InjectModel(Contract.name) private readonly contracts: Model<Contract>,
    private readonly importer: ImportService,
    private readonly tasks: TasksService,
  ) {}

  async onApplicationBootstrap() {
    if (process.env.ZITWERK_SEED === '1') return; // npm run seed handles it itself
    if ((await this.users.estimatedDocumentCount()) > 0) return;
    this.logger.log('Empty database: loading test users and data/ ...');
    await this.createUsers();
    for (const line of await this.importData()) this.logger.log(line);
  }

  async createUsers() {
    const hash = await bcrypt.hash(DEMO_PASSWORD, 10);
    await this.users.insertMany(DEMO_USERS.map((u) => ({ ...u, password: hash })));
  }

  /** Imports the 4 CSVs and returns the summary of each file. */
  async importData(): Promise<string[]> {
    const lines: string[] = [];
    for (const [type, fileName] of DATA_FILES) {
      const path = join(DATA_DIR, fileName);
      if (!existsSync(path)) {
        lines.push(`${fileName} not found in ${DATA_DIR}, skipped`);
        continue;
      }
      const report = await this.importer.import(type, fileName, readFileSync(path));
      lines.push(report.summary);
    }
    lines.push(await this.createExampleContracts());
    const check = await this.tasks.runDailyCheck();
    lines.push(`Daily check: ${check.contractTasks} contract reminders, ${check.staleDeals} reminders for stalled deals, ${check.overdue} overdue follow-ups.`);
    return lines;
  }

  /**
   * The CSVs contain no running maintenance contracts. To be able to show the renewal reminder,
   * we add a few with an end date relative to today. This is example data.
   */
  private async createExampleContracts(): Promise<string> {
    const examples = [
      { company: 'Vrije Basisschool De Regenboog', description: 'Onderhoud zit-sta bureaus (40 werkplekken)', annualAmount: 1680, daysUntilEnd: 25 },
      { company: 'Delta Logistiek NV', description: 'Onderhoud bureaustoelen magazijnkantoor', annualAmount: 2520, daysUntilEnd: 50 },
      { company: 'Hogeschool Noordzee', description: 'Onderhoudscontract leslokalen', annualAmount: 4200, daysUntilEnd: 12 },
      { company: 'Gemeente Zuidlede', description: 'Onderhoud vergaderzalen gemeentehuis', annualAmount: 3360, daysUntilEnd: 140 },
    ];
    let count = 0;
    for (const example of examples) {
      const company = await this.companies.findOne({ name: example.company }).lean();
      if (!company) continue;
      const end = addDays(new Date(), example.daysUntilEnd);
      await this.contracts.create({
        company: company._id, owner: company.owner, description: example.description, annualAmount: example.annualAmount,
        startDate: addDays(end, -365), endDate: end,
      });
      count++;
    }
    return `${count} example contracts created (the CSVs contain no running contracts).`;
  }
}
