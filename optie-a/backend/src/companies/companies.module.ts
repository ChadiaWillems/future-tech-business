import {
  BadRequestException, Body, ConflictException, Controller, Get, Injectable, Module, NotFoundException, Param, Patch, Post, Query,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { IsBoolean, IsMongoId, IsNotEmpty, IsOptional, IsString } from 'class-validator';
import { Model, Types } from 'mongoose';
import { ActivitiesService } from '../activities/activities.module';
import { assertOwner, AuthUser, CurrentUser, ownerFilter, Roles, seesAll } from '../common/auth-user';
import { OPEN_STAGES } from '../common/constants';
import { ObjectIdPipe } from '../common/object-id.pipe';
import { Company } from '../schemas/company.schema';
import { Contact } from '../schemas/contact.schema';
import { Contract } from '../schemas/contract.schema';
import { Deal } from '../schemas/deal.schema';
import { Quote } from '../schemas/quote.schema';
import { Task } from '../schemas/task.schema';
import { User } from '../schemas/user.schema';
import { findDuplicate, normalizeVat } from './duplicates';

export class CreateCompanyDto {
  @IsString() @IsNotEmpty({ message: 'Naam is verplicht' }) name: string;
  @IsOptional() @IsString() vatNumber?: string;
  @IsOptional() @IsString() city?: string;
  @IsOptional() @IsString() type?: string;
  @IsOptional() @IsString() sector?: string;
  /** Only management/admin can choose another owner. */
  @IsOptional() @IsMongoId() owner?: string;
  /** Add it anyway, even though it looks like a duplicate. */
  @IsOptional() @IsBoolean() force?: boolean;
}

export class OwnerDto {
  @IsMongoId({ message: 'Kies een verkoper' }) owner: string;
}

const escapeRegex = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

@Injectable()
export class CompaniesService {
  constructor(
    @InjectModel(Company.name) private readonly companies: Model<Company>,
    @InjectModel(Contact.name) private readonly contacts: Model<Contact>,
    @InjectModel(Deal.name) private readonly deals: Model<Deal>,
    @InjectModel(Quote.name) private readonly quotes: Model<Quote>,
    @InjectModel(Task.name) private readonly tasks: Model<Task>,
    @InjectModel(Contract.name) private readonly contracts: Model<Contract>,
    @InjectModel(User.name) private readonly users: Model<User>,
    private readonly activities: ActivitiesService,
  ) {}

  async list(user: AuthUser, search?: string) {
    const filter: Record<string, unknown> = { ...ownerFilter(user) };
    if (search?.trim()) {
      const re = new RegExp(escapeRegex(search.trim()), 'i');
      filter.$or = [{ name: re }, { city: re }, { vatNumber: re }, { aliases: re }];
    }
    const companies = await this.companies.find(filter).sort({ name: 1 }).populate('owner', 'name').lean();
    const ids = companies.map((c) => c._id);
    const [contactCounts, dealCounts] = await Promise.all([
      this.contacts.aggregate([{ $match: { company: { $in: ids } } }, { $group: { _id: '$company', n: { $sum: 1 } } }]),
      this.deals.aggregate([
        { $match: { company: { $in: ids }, ...ownerFilter(user) } },
        { $group: { _id: '$company', n: { $sum: 1 } } },
      ]),
    ]);
    const toMap = (rows: { _id: Types.ObjectId; n: number }[]) => new Map(rows.map((r) => [String(r._id), r.n]));
    const contactsById = toMap(contactCounts);
    const dealsById = toMap(dealCounts);
    return companies.map((c) => ({
      ...c,
      contactCount: contactsById.get(String(c._id)) ?? 0,
      dealCount: dealsById.get(String(c._id)) ?? 0,
    }));
  }

  async detail(user: AuthUser, id: string) {
    const company = await this.companies.findById(id).populate('owner', 'name').lean();
    if (!company) throw new NotFoundException('Bedrijf niet gevonden');
    assertOwner(user, company.owner, 'Bedrijf');
    const [contacts, deals] = await Promise.all([
      this.contacts.find({ company: company._id }).sort({ lastName: 1, firstName: 1 }).lean(),
      this.deals
        .find({ company: company._id, ...ownerFilter(user) })
        .sort({ createdAt: -1 })
        .populate('owner', 'name')
        .populate('contact', 'firstName lastName')
        .lean(),
    ]);
    const [quotes, contracts] = await Promise.all([
      this.quotes.find({ deal: { $in: deals.map((d) => d._id) } }).sort({ deal: 1, version: -1 }).populate('deal', 'title').lean(),
      this.contracts.find({ company: company._id }).sort({ status: 1, endDate: 1 }).lean(),
    ]);
    return { ...company, contacts, deals, quotes, contracts };
  }

  /** Existing companies that look like this one (VAT or name + city), across all owners. */
  async findDuplicate(data: { name: string; city?: string | null; vatNumber?: string | null }) {
    const vat = normalizeVat(data.vatNumber);
    const or: Record<string, unknown>[] = [{ city: new RegExp(`^${escapeRegex((data.city ?? '').trim())}$`, 'i') }];
    if (vat) or.push({ vatNumber: vat });
    const candidates = await this.companies.find({ $or: or }).populate('owner', 'name').lean();
    return findDuplicate(data, candidates);
  }

  async create(user: AuthUser, dto: CreateCompanyDto) {
    if (!dto.force) {
      const match = await this.findDuplicate(dto);
      if (match) {
        const c = match.company as unknown as { _id: Types.ObjectId; name: string; city: string; owner?: { _id?: unknown; name?: string } };
        const explanation = match.reason === 'vat' ? 'heeft hetzelfde btw-nummer' : 'heeft dezelfde naam in dezelfde gemeente';
        throw new ConflictException({
          message: `Dit bedrijf bestaat al: ${c.name} (${c.city}) ${explanation}.`,
          // A salesperson gets no link to a colleague's company (they could not open it anyway).
          visible: seesAll(user) || String(c.owner?._id ?? '') === user.id,
          duplicate: { _id: c._id, name: c.name, city: c.city, owner: c.owner?.name ?? null, reason: match.reason, explanation },
        });
      }
    }
    const owner = seesAll(user) && dto.owner ? dto.owner : user.id;
    return this.companies.create({
      name: dto.name.trim(),
      vatNumber: normalizeVat(dto.vatNumber),
      city: dto.city?.trim() ?? '',
      type: dto.type ?? '',
      sector: dto.sector ?? '',
      source: 'manual',
      owner: new Types.ObjectId(owner),
    });
  }

  /**
   * Management/admin: gives a customer to another salesperson. The open deals, open tasks
   * and contracts of this company move along, so nothing is left behind with someone who left.
   */
  async setOwner(user: AuthUser, id: string, ownerId: string) {
    const company = await this.companies.findById(id);
    if (!company) throw new NotFoundException('Bedrijf niet gevonden');
    const newOwner = await this.users.findById(ownerId).lean();
    if (!newOwner || newOwner.active === false) throw new BadRequestException('Kies een actieve verkoper.');
    const oldOwner = company.owner ? await this.users.findById(company.owner).lean() : null;
    company.owner = newOwner._id;
    await company.save();
    const openDeals = await this.deals.find({ company: company._id, stage: { $in: OPEN_STAGES } }, { _id: 1 }).lean();
    const dealIds = openDeals.map((d) => d._id);
    await Promise.all([
      this.deals.updateMany({ _id: { $in: dealIds } }, { $set: { owner: newOwner._id } }),
      this.tasks.updateMany({ completed: false, $or: [{ deal: { $in: dealIds } }, { company: company._id }] }, { $set: { assignee: newOwner._id } }),
      this.contracts.updateMany({ company: company._id }, { $set: { owner: newOwner._id } }),
    ]);
    await this.activities.log({
      company: company._id,
      type: 'transfer',
      text: `Klant overgedragen van ${oldOwner?.name ?? 'niemand'} aan ${newOwner.name}`,
      author: user.id,
    });
    return this.companies.findById(company._id).populate('owner', 'name').lean();
  }
}

@Controller('companies')
export class CompaniesController {
  constructor(private readonly service: CompaniesService) {}

  @Get()
  list(@CurrentUser() user: AuthUser, @Query('search') search?: string) {
    return this.service.list(user, search);
  }

  @Get(':id')
  detail(@CurrentUser() user: AuthUser, @Param('id', ObjectIdPipe) id: string) {
    return this.service.detail(user, id);
  }

  /** Responds 409 with the existing company when it looks like a duplicate (unless force = true). */
  @Post()
  create(@CurrentUser() user: AuthUser, @Body() dto: CreateCompanyDto) {
    return this.service.create(user, dto);
  }

  @Patch(':id/owner')
  @Roles('management', 'admin')
  setOwner(@CurrentUser() user: AuthUser, @Param('id', ObjectIdPipe) id: string, @Body() dto: OwnerDto) {
    return this.service.setOwner(user, id, dto.owner);
  }
}

@Module({ controllers: [CompaniesController], providers: [CompaniesService], exports: [CompaniesService] })
export class CompaniesModule {}
