import {
  Body, Controller, Get, Injectable, Module, NotFoundException, Param, Patch, Post, Query,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { IsBoolean, IsEmail, IsMongoId, IsNotEmpty, IsOptional, IsString, ValidateIf } from 'class-validator';
import { Model, Types } from 'mongoose';
import { assertOwner, AuthUser, CurrentUser, seesAll } from '../common/auth-user';
import { ObjectIdPipe } from '../common/object-id.pipe';
import { Company } from '../schemas/company.schema';
import { Contact, mailingStatusFor } from '../schemas/contact.schema';
import { Deal } from '../schemas/deal.schema';

export class CreateContactDto {
  @IsMongoId({ message: 'Kies een bedrijf' }) company: string;
  @IsString() @IsNotEmpty({ message: 'Voornaam is verplicht' }) firstName: string;
  @IsOptional() @IsString() lastName?: string;
  @IsOptional() @IsString() jobTitle?: string;
  @IsOptional() @ValidateIf((_, v) => v !== '' && v !== null) @IsEmail({}, { message: 'Ongeldig e-mailadres' }) email?: string;
  @IsOptional() @IsString() phone?: string;
  /** true = yes, false = no, null/omitted = unknown */
  @IsOptional() @ValidateIf((_, v) => v !== null) @IsBoolean() consent?: boolean | null;
  @IsOptional() @IsString() consentSource?: string;
}

export class ConsentDto {
  @IsBoolean() given: boolean;
  @IsOptional() @IsString() source?: string;
}

/** Shown in the GDPR export and the consent tooltip, so in Dutch. */
const SOURCE_SALESPERSON = 'doorgegeven aan verkoper';

const escapeRegex = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

@Injectable()
export class ContactsService {
  constructor(
    @InjectModel(Contact.name) private readonly contacts: Model<Contact>,
    @InjectModel(Company.name) private readonly companies: Model<Company>,
    @InjectModel(Deal.name) private readonly deals: Model<Deal>,
  ) {}

  /** A salesperson only sees contacts of their own companies. */
  private async visibleCompanyIds(user: AuthUser): Promise<Types.ObjectId[] | null> {
    if (seesAll(user)) return null;
    const companies = await this.companies.find({ owner: new Types.ObjectId(user.id) }, { _id: 1 }).lean();
    return companies.map((c) => c._id);
  }

  async list(user: AuthUser, company?: string, search?: string) {
    const filter: Record<string, unknown> = {};
    const ids = await this.visibleCompanyIds(user);
    if (ids) filter.company = { $in: ids };
    if (company) {
      if (ids && !ids.some((i) => String(i) === company)) return [];
      filter.company = new Types.ObjectId(company);
    }
    if (search?.trim()) {
      const re = new RegExp(escapeRegex(search.trim()), 'i');
      filter.$or = [{ firstName: re }, { lastName: re }, { email: re }];
    }
    return this.contacts.find(filter).sort({ lastName: 1, firstName: 1 }).populate('company', 'name').lean();
  }

  private async findVisible(user: AuthUser, id: string) {
    const contact = await this.contacts.findById(id);
    if (!contact) throw new NotFoundException('Contactpersoon niet gevonden');
    const company = await this.companies.findById(contact.company).lean();
    assertOwner(user, company?.owner, 'Contactpersoon');
    return { contact, company };
  }

  async create(user: AuthUser, dto: CreateContactDto) {
    const company = await this.companies.findById(dto.company).lean();
    if (!company) throw new NotFoundException('Bedrijf niet gevonden');
    assertOwner(user, company.owner, 'Bedrijf');
    const email = dto.email?.trim() || null;
    const given = dto.consent ?? null;
    return this.contacts.create({
      company: company._id,
      firstName: dto.firstName,
      lastName: dto.lastName ?? '',
      jobTitle: dto.jobTitle ?? '',
      email,
      phone: dto.phone?.trim() || null,
      consent: { given, date: given === null ? null : new Date(), source: dto.consentSource ?? (given === null ? '' : SOURCE_SALESPERSON) },
      mailingStatus: mailingStatusFor(email, given),
      emailMissing: !email,
    });
  }

  async setConsent(user: AuthUser, id: string, dto: ConsentDto) {
    const { contact } = await this.findVisible(user, id);
    contact.consent = { given: dto.given, date: new Date(), source: dto.source ?? SOURCE_SALESPERSON };
    contact.mailingStatus = mailingStatusFor(contact.email, dto.given);
    return contact.save();
  }

  /**
   * GDPR right of access: all data we keep about this person.
   * The keys are in Dutch on purpose: this file is handed to the person themselves.
   */
  async export(user: AuthUser, id: string) {
    const { contact, company } = await this.findVisible(user, id);
    const deals = await this.deals.find({ contact: contact._id }, { title: 1, stage: 1, value: 1 }).lean();
    const c = contact.toObject();
    return {
      exportDatum: new Date(),
      verwerkingsverantwoordelijke: 'Zitwerk',
      persoonsgegevens: {
        voornaam: c.firstName,
        naam: c.lastName,
        functie: c.jobTitle,
        email: c.email,
        telefoon: c.phone,
        bedrijf: company?.name ?? null,
      },
      toestemmingMailing: { gegeven: c.consent?.given ?? null, datum: c.consent?.date ?? null, bron: c.consent?.source ?? '' },
      mailing: c.mailingStatus === 'mailing' ? 'ja' : 'nee',
      verkoopkansen: deals.map((d) => ({ titel: d.title, fase: d.stage, waarde: d.value })),
      aangemaaktOp: (c as unknown as { createdAt?: Date }).createdAt,
    };
  }

  /** GDPR right to erasure: wipes the personal data; the record stays (deals refer to it). */
  async anonymize(user: AuthUser, id: string) {
    const { contact } = await this.findVisible(user, id);
    contact.set({
      firstName: 'Geanonimiseerd',
      lastName: '',
      jobTitle: '',
      email: null,
      phone: null,
      consent: { given: false, date: new Date(), source: 'verwijderingsverzoek' },
      mailingStatus: 'no-mailing',
      emailMissing: true,
      anonymized: true,
      anonymizedAt: new Date(),
    });
    return contact.save();
  }
}

@Controller('contacts')
export class ContactsController {
  constructor(private readonly service: ContactsService) {}

  @Get()
  list(@CurrentUser() user: AuthUser, @Query('company') company?: string, @Query('search') search?: string) {
    if (company) new ObjectIdPipe().transform(company);
    return this.service.list(user, company, search);
  }

  @Post()
  create(@CurrentUser() user: AuthUser, @Body() dto: CreateContactDto) {
    return this.service.create(user, dto);
  }

  @Patch(':id/consent')
  setConsent(@CurrentUser() user: AuthUser, @Param('id', ObjectIdPipe) id: string, @Body() dto: ConsentDto) {
    return this.service.setConsent(user, id, dto);
  }

  @Get(':id/export')
  export(@CurrentUser() user: AuthUser, @Param('id', ObjectIdPipe) id: string) {
    return this.service.export(user, id);
  }

  @Post(':id/anonymize')
  anonymize(@CurrentUser() user: AuthUser, @Param('id', ObjectIdPipe) id: string) {
    return this.service.anonymize(user, id);
  }
}

@Module({ controllers: [ContactsController], providers: [ContactsService] })
export class ContactsModule {}
