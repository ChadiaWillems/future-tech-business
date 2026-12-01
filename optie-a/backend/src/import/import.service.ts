import { BadRequestException, Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { parse } from 'csv-parse/sync';
import { Model, Types } from 'mongoose';
import { findDuplicate, isValidVatFormat, nameTokens, normalizeVat } from '../companies/duplicates';
import {
  addDays, FOLLOW_UP_DAYS, FOLLOW_UP_DESCRIPTION, OPEN_STAGES, round2, Stage, startOfToday,
} from '../common/constants';
import { Company } from '../schemas/company.schema';
import { Contact, mailingStatusFor } from '../schemas/contact.schema';
import { Contract } from '../schemas/contract.schema';
import { Deal } from '../schemas/deal.schema';
import { Product } from '../schemas/product.schema';
import { Quote } from '../schemas/quote.schema';
import { Task } from '../schemas/task.schema';
import { User } from '../schemas/user.schema';

export const IMPORT_TYPES = ['companies', 'contacts', 'quotes', 'products'] as const;
export type ImportType = (typeof IMPORT_TYPES)[number];

/** Required columns per file. The CSV files of the case use Dutch column names. */
const REQUIRED_COLUMNS: Record<ImportType, string[]> = {
  companies: ['id', 'naam', 'gemeente', 'btw_nummer', 'account_manager'],
  contacts: ['id', 'bedrijf_id', 'voornaam', 'familienaam', 'email', 'toestemming_mailing'],
  quotes: ['id', 'bedrijf_id', 'omschrijving', 'bedrag_excl_btw', 'status', 'account_manager'],
  products: ['artikelnummer', 'omschrijving', 'prijs_excl_btw'],
};

/** Dutch name of each list, used in error messages. */
const LIST_NAME: Record<ImportType, string> = {
  companies: 'lijst met bedrijven',
  contacts: 'lijst met contactpersonen',
  quotes: 'lijst met offertes',
  products: 'productlijst',
};

/** The "status" column of the quotes CSV contains the (Dutch) stages of the case. */
const STAGE_FROM_CSV: Record<string, Stage> = {
  lead: 'lead',
  bezoek: 'visit',
  offerte: 'quote',
  onderhandeling: 'negotiation',
  gewonnen: 'won',
  verloren: 'lost',
};

export interface ImportMessage {
  /** line number in the CSV file (the header is line 1) */
  row: number;
  label: string;
  /** shown to the user, in Dutch */
  message: string;
  /** to group messages in the report */
  kind: string;
}

export interface ImportReport {
  type: ImportType;
  fileName: string;
  rows: number;
  created: number;
  updated: number;
  merged: number;
  skipped: number;
  counters: Record<string, number>;
  duplicates: ImportMessage[];
  warnings: ImportMessage[];
  errors: ImportMessage[];
  summary: string;
}

type Row = Record<string, string>;

class ReportBuilder {
  r: ImportReport;
  constructor(type: ImportType, fileName: string, rows: number) {
    this.r = {
      type, fileName, rows, created: 0, updated: 0, merged: 0, skipped: 0,
      counters: {}, duplicates: [], warnings: [], errors: [], summary: '',
    };
  }
  count(key: string) {
    this.r.counters[key] = (this.r.counters[key] ?? 0) + 1;
  }
  warn(row: number, label: string, kind: string, message: string) {
    this.r.warnings.push({ row, label, kind, message });
    this.count(kind);
  }
  duplicate(row: number, label: string, kind: string, message: string) {
    this.r.duplicates.push({ row, label, kind, message });
  }
  error(row: number, label: string, kind: string, message: string) {
    this.r.errors.push({ row, label, kind, message });
    this.r.skipped++;
  }
}

const isEmpty = (v: string | undefined) => !v || !v.trim();

function parseNumber(v: string | undefined): number | null {
  if (isEmpty(v)) return null;
  let s = v!.replace(/[€\s]/g, '');
  if (s.includes(',')) s = s.replace(/\./g, '').replace(',', '.');
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

/** Accepts YYYY-MM-DD and DD/MM/YYYY. */
function parseDate(v: string | undefined): Date | null {
  if (isEmpty(v)) return null;
  const s = v!.trim();
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s) ?? /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(s);
  if (!m) return null;
  const [y, month, d] = s.includes('/') ? [m[3], m[2], m[1]] : [m[1], m[2], m[3]];
  const date = new Date(Number(y), Number(month) - 1, Number(d), 12);
  return Number.isNaN(date.getTime()) ? null : date;
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

@Injectable()
export class ImportService {
  constructor(
    @InjectModel(User.name) private readonly users: Model<User>,
    @InjectModel(Company.name) private readonly companies: Model<Company>,
    @InjectModel(Contact.name) private readonly contacts: Model<Contact>,
    @InjectModel(Deal.name) private readonly deals: Model<Deal>,
    @InjectModel(Product.name) private readonly products: Model<Product>,
    @InjectModel(Quote.name) private readonly quotes: Model<Quote>,
    @InjectModel(Task.name) private readonly tasks: Model<Task>,
    @InjectModel(Contract.name) private readonly contracts: Model<Contract>,
  ) {}

  async import(type: ImportType, fileName: string, content: Buffer): Promise<ImportReport> {
    let rows: Row[];
    try {
      rows = parse(content, {
        columns: (header: string[]) => header.map((h) => h.trim().toLowerCase()),
        bom: true,
        skip_empty_lines: true,
        trim: true,
        relax_column_count: true,
      });
    } catch {
      throw new BadRequestException(`"${fileName}" kon niet gelezen worden. Sla de lijst in Excel op als CSV en probeer opnieuw.`);
    }
    if (!rows.length) throw new BadRequestException(`"${fileName}" is leeg.`);
    const missing = REQUIRED_COLUMNS[type].filter((c) => !(c in rows[0]));
    if (missing.length) {
      throw new BadRequestException(`"${fileName}" lijkt geen ${LIST_NAME[type]}. Controleer of je het juiste bestand koos.`);
    }
    const report = new ReportBuilder(type, fileName, rows.length);
    switch (type) {
      case 'companies': await this.importCompanies(rows, report); break;
      case 'contacts': await this.importContacts(rows, report); break;
      case 'quotes': await this.importQuotes(rows, report); break;
      case 'products': await this.importProducts(rows, report); break;
    }
    report.r.summary = this.summarize(report.r);
    return report.r;
  }

  private async usersByName(): Promise<Map<string, Types.ObjectId>> {
    const users = await this.users.find({}, { name: 1 }).lean();
    return new Map(users.map((u) => [u.name.trim().toLowerCase(), u._id]));
  }

  private async companiesByExternalId() {
    const companies = await this.companies.find().lean();
    const map = new Map<string, (typeof companies)[number]>();
    for (const c of companies) for (const ext of c.externalIds) map.set(ext, c);
    return map;
  }

  // ------------------------------------------------------------------ companies
  private async importCompanies(rows: Row[], report: ReportBuilder) {
    const users = await this.usersByName();
    const existing = await this.companies.find().lean();

    for (const [i, row] of rows.entries()) {
      const line = i + 2;
      const name = row.naam?.trim();
      if (!name) { report.error(line, `regel ${line}`, 'missing-name', 'Geen naam ingevuld, niet toegevoegd'); continue; }

      const rawVat = row.btw_nummer?.trim() || null;
      const vat = normalizeVat(rawVat);
      const city = row.gemeente?.trim() ?? '';

      const match = findDuplicate({ name, city, vatNumber: vat }, existing);
      if (match) {
        // Merge: the existing company remembers the CSV id and the alternative name,
        // so contacts and quotes of the duplicate end up with the right company.
        const target = match.company;
        const alreadyImported = target.externalIds.includes(row.id);
        const update: Record<string, unknown> = {};
        if (!alreadyImported) update.$addToSet = { externalIds: row.id, aliases: name };
        const fill: Record<string, unknown> = {};
        if (!target.vatNumber && vat) fill.vatNumber = vat;
        if (!target.sector && row.sector) fill.sector = row.sector;
        if (!target.type && row.type) fill.type = row.type;
        if (Object.keys(fill).length) update.$set = fill;
        if (Object.keys(update).length) {
          await this.companies.updateOne({ _id: target._id }, update);
          if (!alreadyImported) target.externalIds.push(row.id);
          Object.assign(target, fill);
        }
        if (alreadyImported) {
          report.duplicate(line, name, 'already-imported', 'Stond er al, niet opnieuw toegevoegd');
          report.r.skipped++;
        } else {
          report.duplicate(line, name, match.reason, `Zelfde bedrijf als "${target.name}" (${target.city}): samengevoegd`);
          report.r.merged++;
        }
        continue;
      }

      if (!vat) report.warn(line, name, 'missing-vat', 'Geen btw-nummer ingevuld');
      else if (!isValidVatFormat(vat)) report.warn(line, name, 'invalid-vat', `Btw-nummer "${rawVat}" lijkt niet juist`);

      let owner: Types.ObjectId | null = null;
      if (!isEmpty(row.account_manager)) {
        owner = users.get(row.account_manager.trim().toLowerCase()) ?? null;
        if (!owner) report.warn(line, name, 'unknown-salesperson', `Verkoper "${row.account_manager}" heeft nog geen account`);
      } else {
        report.warn(line, name, 'missing-salesperson', 'Geen verkoper ingevuld');
      }

      const created = await this.companies.create({
        name, vatNumber: vat, city, owner,
        type: row.type ?? '', sector: row.sector ?? '', source: row.bron ?? 'import',
        externalIds: [row.id],
      });
      existing.push(created.toObject());
      report.r.created++;
    }
  }

  // ------------------------------------------------------------------- contacts
  private async importContacts(rows: Row[], report: ReportBuilder) {
    const companyByExternalId = await this.companiesByExternalId();
    const existing = await this.contacts.find({}, { firstName: 1, lastName: 1, email: 1, company: 1, externalId: 1 }).lean();

    for (const [i, row] of rows.entries()) {
      const line = i + 2;
      const label = `${row.voornaam ?? ''} ${row.familienaam ?? ''}`.trim() || `id ${row.id}`;
      if (isEmpty(row.voornaam) && isEmpty(row.familienaam)) { report.error(line, label, 'missing-name', 'Geen naam ingevuld, niet toegevoegd'); continue; }

      const company = companyByExternalId.get(row.bedrijf_id?.trim());
      if (!company) {
        report.error(line, label, 'unknown-company', 'Het bedrijf van deze persoon is onbekend. Laad eerst de lijst met bedrijven in.');
        continue;
      }

      const email = row.email?.trim().toLowerCase() || null;
      const duplicate = existing.find(
        (c) =>
          (row.id && c.externalId === row.id) ||
          (email && c.email === email) ||
          (String(c.company) === String(company._id) &&
            c.firstName.toLowerCase() === (row.voornaam ?? '').trim().toLowerCase() &&
            c.lastName.toLowerCase() === (row.familienaam ?? '').trim().toLowerCase()),
      );
      if (duplicate) {
        const message = duplicate.externalId === row.id
          ? 'Stond er al, niet opnieuw toegevoegd'
          : email && duplicate.email === email
            ? 'Iemand met hetzelfde e-mailadres staat er al, niet opnieuw toegevoegd'
            : 'Staat er al bij dit bedrijf, niet opnieuw toegevoegd';
        report.duplicate(line, label, 'duplicate-contact', message);
        report.r.skipped++;
        continue;
      }

      if (company.externalIds[0] !== row.bedrijf_id.trim()) {
        report.warn(line, label, 'merged-company', `Toegevoegd bij "${company.name}" (dat bedrijf stond dubbel in de lijst)`);
      }
      if (!email) report.warn(line, label, 'missing-email', 'Geen e-mailadres ingevuld');
      else if (!EMAIL_RE.test(email)) report.warn(line, label, 'invalid-email', `E-mailadres "${email}" lijkt niet juist`);

      const raw = (row.toestemming_mailing ?? '').trim().toLowerCase();
      let given: boolean | null = null;
      if (['ja', 'j', 'yes', 'true', '1'].includes(raw)) given = true;
      else if (['nee', 'n', 'no', 'false', '0'].includes(raw)) given = false;
      if (given === null) report.warn(line, label, 'missing-consent', 'Toestemming niet ingevuld: krijgt geen mailings');

      const validEmail = email && EMAIL_RE.test(email) ? email : null;
      const created = await this.contacts.create({
        company: company._id,
        firstName: row.voornaam?.trim() || '-',
        lastName: row.familienaam?.trim() ?? '',
        jobTitle: row.functie?.trim() ?? '',
        email,
        phone: row.telefoon?.trim() || null,
        // The date of the original consent is not in the CSV: we record the source (shown to users, in Dutch).
        consent: { given, date: null, source: given === null ? '' : 'bestaande klantenlijst' },
        mailingStatus: mailingStatusFor(validEmail, given),
        emailMissing: !email,
        externalId: row.id ?? null,
      });
      existing.push(created.toObject());
      report.r.created++;
    }
  }

  // --------------------------------------------------------------------- quotes
  /**
   * Every row becomes a deal on the board (status = stage). From the stage "quote" on we also create
   * a quote (version 1), and for open quotes a follow-up task 14 days after the last follow-up.
   */
  private async importQuotes(rows: Row[], report: ReportBuilder) {
    const users = await this.usersByName();
    const companyByExternalId = await this.companiesByExternalId();
    const existingDeals = await this.deals.find({}, { externalId: 1, company: 1, title: 1, stage: 1 }).lean();
    const firstContact = new Map<string, Types.ObjectId>();
    for (const c of await this.contacts.find({}, { company: 1 }).sort({ _id: 1 }).lean()) {
      if (!firstContact.has(String(c.company))) firstContact.set(String(c.company), c._id);
    }
    const now = new Date();
    const titleKey = (company: unknown, title: string) => `${String(company)}|${nameTokens(title).join(' ')}`;
    const openRowByKey = new Map<string, number>();

    for (const [i, row] of rows.entries()) {
      const line = i + 2;
      const title = row.omschrijving?.trim() || 'Offerte zonder omschrijving';
      const label = title;

      if (existingDeals.some((d) => d.externalId && d.externalId === row.id)) {
        report.duplicate(line, label, 'already-imported', 'Stond er al, niet opnieuw toegevoegd');
        report.r.skipped++;
        continue;
      }
      const company = companyByExternalId.get(row.bedrijf_id?.trim());
      if (!company) {
        report.error(line, label, 'unknown-company', 'Het bedrijf van deze offerte is onbekend. Laad eerst de lijst met bedrijven in.');
        continue;
      }

      let stage = STAGE_FROM_CSV[(row.status ?? '').trim().toLowerCase()];
      if (!stage) {
        report.warn(line, label, 'unknown-stage', `Onbekende fase "${row.status}": in Lead gezet`);
        stage = 'lead';
      }
      let amount = parseNumber(row.bedrag_excl_btw);
      if (amount === null || amount < 0) {
        report.warn(line, label, 'invalid-amount', `Bedrag "${row.bedrag_excl_btw}" is niet leesbaar: op € 0 gezet`);
        amount = 0;
      }

      let owner = users.get((row.account_manager ?? '').trim().toLowerCase()) ?? null;
      if (!owner) {
        owner = company.owner ?? null;
        report.warn(line, label, 'unknown-salesperson', `Verkoper "${row.account_manager}" is onbekend: toegewezen aan de verkoper van het bedrijf`);
      }

      const open = OPEN_STAGES.includes(stage);
      const key = titleKey(company._id, title);
      if (open) {
        const previousRow = openRowByKey.get(key);
        const inDb = existingDeals.find((d) => OPEN_STAGES.includes(d.stage) && titleKey(d.company, d.title) === key);
        if (previousRow || inDb) {
          report.warn(line, label, 'possible-duplicate-deal',
            `Mogelijk dubbel: "${company.name}" heeft al een open verkoopkans "${title}"${previousRow ? ` (regel ${previousRow})` : ''}`);
        } else {
          openRowByKey.set(key, line);
        }
      }

      const quoteDate = parseDate(row.datum_offerte);
      const lastFollowUp = parseDate(row.laatste_opvolging);
      if (!isEmpty(row.datum_offerte) && !quoteDate) report.warn(line, label, 'invalid-date', `Datum "${row.datum_offerte}" is niet leesbaar`);

      const deal = await this.deals.create({
        company: company._id,
        contact: firstContact.get(String(company._id)) ?? null,
        title, stage, value: round2(amount), owner,
        stageChangedAt: quoteDate ?? now,
        externalId: row.id ?? null,
      });
      existingDeals.push(deal.toObject());
      report.r.created++;

      const hasQuote = stage === 'quote' || stage === 'negotiation' || stage === 'won' || stage === 'lost';
      if (!hasQuote) continue;
      if (!quoteDate) report.warn(line, label, 'missing-quote-date', 'Geen offertedatum ingevuld');
      await this.quotes.create({
        deal: deal._id,
        version: 1,
        lines: [{ product: null, sku: '', description: title, quantity: 1, unitPrice: round2(amount) }],
        total: round2(amount),
        status: stage === 'won' || stage === 'lost' ? stage : 'sent',
        sentAt: quoteDate,
        imported: true,
      });
      report.count('quotes');

      // A won maintenance contract runs for a year from the quote date: that way the renewal shows up.
      if (stage === 'won' && /onderhoud/i.test(title) && quoteDate) {
        await this.contracts.create({
          company: company._id, owner, description: title, annualAmount: round2(amount),
          startDate: quoteDate, endDate: addDays(quoteDate, 365), deal: deal._id,
        });
        report.count('contracts');
      }

      if (open && quoteDate) {
        if (!lastFollowUp) report.warn(line, label, 'never-followed-up', 'Offerte verstuurd, maar de klant werd nooit opgevolgd');
        const dueDate = addDays(lastFollowUp ?? quoteDate, FOLLOW_UP_DAYS);
        await this.tasks.create({ deal: deal._id, company: company._id, type: 'quote', description: FOLLOW_UP_DESCRIPTION, dueDate, assignee: owner });
        report.count('follow-ups');
        if (dueDate < startOfToday(now)) report.count('overdue');
      }
    }
  }

  // ------------------------------------------------------------------- products
  private async importProducts(rows: Row[], report: ReportBuilder) {
    const seen = new Map<string, number>();
    for (const [i, row] of rows.entries()) {
      const line = i + 2;
      const sku = row.artikelnummer?.trim().toUpperCase();
      const name = row.omschrijving?.trim();
      if (!sku || !name) { report.error(line, sku || `regel ${line}`, 'incomplete', 'Artikelnummer of omschrijving niet ingevuld'); continue; }
      const price = parseNumber(row.prijs_excl_btw);
      if (price === null || price < 0) { report.error(line, sku, 'invalid-price', `Prijs "${row.prijs_excl_btw}" is niet leesbaar`); continue; }
      if (seen.has(sku)) {
        report.duplicate(line, sku, 'duplicate-sku', `Staat al op regel ${seen.get(sku)}, niet opnieuw toegevoegd`);
        report.r.skipped++;
        continue;
      }
      seen.set(sku, line);

      const existing = await this.products.findOne({ sku });
      if (!existing) {
        await this.products.create({ sku, name, price: round2(price) });
        report.r.created++;
      } else if (existing.price !== round2(price) || existing.name !== name) {
        report.duplicate(line, sku, 'price-updated', `Prijs aangepast van € ${existing.price} naar € ${round2(price)}`);
        existing.set({ name, price: round2(price) });
        await existing.save();
        report.r.updated++;
      } else {
        report.duplicate(line, sku, 'unchanged', 'Stond er al, ongewijzigd');
        report.r.skipped++;
      }
    }
  }

  /** One readable sentence per file, in Dutch (shown in the report and in the seed output). */
  private summarize(r: ImportReport): string {
    const n = (key: string) => r.counters[key] ?? 0;
    const parts: string[] = [];
    switch (r.type) {
      case 'companies':
        parts.push(`${r.rows} bedrijven ingelezen`, `${r.created} nieuw`);
        if (r.duplicates.length) parts.push(`${r.duplicates.length} duplicaten gevonden`);
        if (n('missing-vat')) parts.push(`${n('missing-vat')} zonder btw-nummer`);
        break;
      case 'contacts':
        parts.push(`${r.rows} contactpersonen ingelezen`, `${r.created} nieuw`);
        if (r.duplicates.length) parts.push(`${r.duplicates.length} dubbel`);
        if (n('missing-email')) parts.push(`${n('missing-email')} contacten zonder e-mailadres`);
        if (n('missing-consent')) parts.push(`${n('missing-consent')} zonder toestemming (krijgen geen mailings)`);
        if (n('merged-company')) parts.push(`${n('merged-company')} hoorden bij een dubbel bedrijf`);
        break;
      case 'quotes': {
        parts.push(`${r.rows} offertes ingelezen`, `${r.created} nieuwe verkoopkansen`);
        if (n('follow-ups')) parts.push(`${n('follow-ups')} opvolgtaken aangemaakt, waarvan ${n('overdue')} te laat`);
        const alreadyThere = r.duplicates.filter((d) => d.kind === 'already-imported').length;
        if (alreadyThere) parts.push(`${alreadyThere} stonden er al`);
        if (n('contracts')) parts.push(`${n('contracts')} onderhoudscontract(en)`);
        if (n('possible-duplicate-deal')) parts.push(`${n('possible-duplicate-deal')} mogelijk dubbele verkoopkansen`);
        break;
      }
      case 'products': {
        parts.push(`${r.rows} producten ingelezen`, `${r.created} nieuw`);
        if (r.updated) parts.push(`${r.updated} prijzen aangepast`);
        const unchanged = r.duplicates.filter((d) => d.kind === 'unchanged').length;
        if (unchanged) parts.push(`${unchanged} ongewijzigd`);
        break;
      }
    }
    if (r.errors.length) parts.push(`${r.errors.length} regels niet toegevoegd`);
    return parts.join(', ') + '.';
  }
}
