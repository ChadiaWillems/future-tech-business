import {
  BadRequestException, Body, ConflictException, Controller, Get, Injectable, Module, NotFoundException, Param, Patch, Post, Query,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { IsIn, IsMongoId, IsNotEmpty, IsNumber, IsOptional, IsString, Min } from 'class-validator';
import { Model, Types } from 'mongoose';
import { ActivitiesService } from '../activities/activities.module';
import { assertOwner, AuthUser, CurrentUser, ownerFilter, Roles, seesAll } from '../common/auth-user';
import {
  addDays, FOLLOW_UP_DESCRIPTION, formatDate, formatEuro, isOpen, LEAD_DAYS, LEAD_DESCRIPTION, Stage, STAGE_LABEL, STAGES, TaskType,
} from '../common/constants';
import { ObjectIdPipe } from '../common/object-id.pipe';
import { Company } from '../schemas/company.schema';
import { Contact } from '../schemas/contact.schema';
import { Contract } from '../schemas/contract.schema';
import { Deal, DealDocument } from '../schemas/deal.schema';
import { Quote } from '../schemas/quote.schema';
import { Task } from '../schemas/task.schema';
import { User } from '../schemas/user.schema';

export class CreateDealDto {
  @IsMongoId({ message: 'Kies een bedrijf' }) company: string;
  @IsOptional() @IsMongoId() contact?: string;
  @IsString() @IsNotEmpty({ message: 'Titel is verplicht' }) title: string;
  @IsOptional() @IsNumber({}, { message: 'Geef een geldige waarde' }) @Min(0) value?: number;
  /** Only management/admin can give a deal to another salesperson. */
  @IsOptional() @IsMongoId() owner?: string;
}

export class StageDto {
  @IsIn(STAGES, { message: 'Kies een geldige fase.' }) stage: Stage;
  /** The stage the user saw on screen. If the database differs, someone else moved the deal in the meantime. */
  @IsOptional() @IsIn(STAGES) previousStage?: Stage;
  /** Optional: why it was won or lost (goes into the timeline). */
  @IsOptional() @IsString() reason?: string;
}

export class OwnerDto {
  @IsMongoId({ message: 'Kies een verkoper' }) owner: string;
}

/** Recognizes a deal about a maintenance contract ("onderhoud" in Dutch). */
const isMaintenance = (text: string) => /onderhoud/i.test(text);
const MAINTENANCE_SKU = 'ZW-SV-800';

@Injectable()
export class DealsService {
  constructor(
    @InjectModel(Deal.name) private readonly deals: Model<Deal>,
    @InjectModel(Company.name) private readonly companies: Model<Company>,
    @InjectModel(Contact.name) private readonly contacts: Model<Contact>,
    @InjectModel(Quote.name) private readonly quotes: Model<Quote>,
    @InjectModel(Task.name) private readonly tasks: Model<Task>,
    @InjectModel(Contract.name) private readonly contracts: Model<Contract>,
    @InjectModel(User.name) private readonly users: Model<User>,
    private readonly activities: ActivitiesService,
  ) {}

  list(user: AuthUser, options: { stage?: string; company?: string }) {
    const filter: Record<string, unknown> = { ...ownerFilter(user) };
    if (options.stage) filter.stage = options.stage;
    if (options.company) filter.company = new Types.ObjectId(options.company);
    return this.deals
      .find(filter)
      .sort({ stageChangedAt: -1 })
      .populate('company', 'name city')
      .populate('contact', 'firstName lastName')
      .populate('owner', 'name')
      .lean();
  }

  async findVisible(user: AuthUser, id: string) {
    const deal = await this.deals.findById(id);
    if (!deal) throw new NotFoundException('Verkoopkans niet gevonden');
    assertOwner(user, deal.owner, 'Verkoopkans');
    return deal;
  }

  async detail(user: AuthUser, id: string) {
    await this.findVisible(user, id);
    const deal = await this.deals
      .findById(id)
      .populate('company', 'name city vatNumber')
      .populate('contact', 'firstName lastName email phone')
      .populate('owner', 'name')
      .lean();
    const [quotes, tasks] = await Promise.all([
      this.quotes.find({ deal: id }).sort({ version: -1 }).lean(),
      this.tasks.find({ deal: id }).sort({ completed: 1, dueDate: 1 }).populate('assignee', 'name').lean(),
    ]);
    return { ...deal, quotes, tasks };
  }

  /** Closes the open tasks of a deal (e.g. when won, or when a lead becomes a visit). */
  async closeTasks(dealId: Types.ObjectId, types: TaskType[] | 'all', outcome: string) {
    const filter: Record<string, unknown> = { deal: dealId, completed: false };
    if (types !== 'all') filter.type = { $in: types };
    await this.tasks.updateMany(filter, { $set: { completed: true, completedAt: new Date(), outcome } });
  }

  async create(user: AuthUser, dto: CreateDealDto) {
    const company = await this.companies.findById(dto.company).lean();
    if (!company) throw new NotFoundException('Bedrijf niet gevonden');
    assertOwner(user, company.owner, 'Bedrijf');
    if (dto.contact) {
      const contact = await this.contacts.findById(dto.contact).lean();
      if (!contact || String(contact.company) !== String(company._id)) {
        throw new BadRequestException('Deze contactpersoon hoort niet bij het gekozen bedrijf');
      }
    }
    const owner = seesAll(user) ? (dto.owner ?? company.owner ?? user.id) : user.id;
    const deal = await this.deals.create({
      company: company._id,
      contact: dto.contact ? new Types.ObjectId(dto.contact) : null,
      title: dto.title.trim(),
      value: dto.value ?? 0,
      stage: 'lead',
      owner: new Types.ObjectId(String(owner)),
    });
    // A new lead must not sit unnoticed in the "Lead" column.
    await this.tasks.create({
      deal: deal._id,
      company: company._id,
      type: 'lead',
      description: LEAD_DESCRIPTION,
      dueDate: addDays(new Date(), LEAD_DAYS),
      assignee: deal.owner,
    });
    await this.activities.log({ company: company._id, deal: deal._id, type: 'stage', text: `Nieuwe verkoopkans "${deal.title}"`, author: user.id });
    return this.deals.findById(deal._id).populate('company', 'name city').populate('owner', 'name').lean();
  }

  /**
   * Moving a card to another column. The rules:
   * - "won" is only possible once a quote has been sent.
   * - won/lost: the latest sent quote gets the same status and all open tasks are closed.
   * - Back out of won/lost (reopening): the quote goes back to "sent" and a new follow-up is planned.
   */
  async setStage(user: AuthUser, id: string, stage: Stage, previousStage?: Stage, reason?: string) {
    const deal = await this.findVisible(user, id);
    if (previousStage && deal.stage !== previousStage) {
      throw new ConflictException(
        `Deze verkoopkans staat intussen in "${STAGE_LABEL[deal.stage]}" (door iemand anders verplaatst). Het bord wordt vernieuwd.`,
      );
    }
    if (deal.stage === stage) return deal;
    const from = deal.stage;

    const latestQuote = await this.quotes
      .findOne({ deal: deal._id, status: { $in: ['sent', 'won', 'lost'] } })
      .sort({ version: -1 });
    if (stage === 'won' && !latestQuote) {
      throw new BadRequestException('Een verkoopkans is pas gewonnen na een verstuurde offerte. Maak en verstuur eerst een offerte.');
    }

    deal.stage = stage;
    deal.stageChangedAt = new Date();
    await deal.save();

    if (!isOpen(stage)) {
      if (latestQuote) {
        latestQuote.status = stage as 'won' | 'lost';
        await latestQuote.save();
      }
      await this.closeTasks(deal._id, 'all', stage);
      if (stage === 'won') await this.createContractForMaintenance(deal, latestQuote?.lines ?? []);
    } else if (!isOpen(from)) {
      // Reopening: nothing may still say "won" or "lost".
      if (latestQuote && latestQuote.status !== 'sent') {
        latestQuote.status = 'sent';
        await latestQuote.save();
      }
      await this.tasks.create({
        deal: deal._id,
        company: deal.company,
        type: latestQuote ? 'quote' : 'stale',
        description: FOLLOW_UP_DESCRIPTION,
        dueDate: addDays(new Date(), 7),
        assignee: deal.owner,
      });
    } else {
      // Between open stages: a lead that moves on has been contacted; any movement counts as a follow-up.
      if (from === 'lead') await this.closeTasks(deal._id, ['lead'], 'reached');
      await this.closeTasks(deal._id, ['stale'], 'reached');
    }

    const reopened = !isOpen(from) && isOpen(stage) ? ' (heropend)' : '';
    const note = reason?.trim() ? ` · ${stage === 'won' ? 'opmerking' : 'reden'}: ${reason.trim()}` : '';
    await this.activities.log({
      company: deal.company,
      deal: deal._id,
      type: 'stage',
      text: `"${deal.title}": ${STAGE_LABEL[from]} → ${STAGE_LABEL[stage]}${reopened}${note}`,
      author: user.id,
    });
    return deal;
  }

  /** A won deal about maintenance immediately becomes a contract, so the renewal is not forgotten. */
  private async createContractForMaintenance(deal: DealDocument, lines: { description: string; sku: string }[]) {
    const aboutMaintenance = isMaintenance(deal.title) || lines.some((l) => isMaintenance(l.description) || l.sku === MAINTENANCE_SKU);
    if (!aboutMaintenance || (await this.contracts.exists({ deal: deal._id }))) return;
    const start = new Date();
    const contract = await this.contracts.create({
      company: deal.company,
      owner: deal.owner,
      description: deal.title,
      annualAmount: deal.value,
      startDate: start,
      endDate: addDays(start, 365),
      deal: deal._id,
    });
    await this.activities.log({
      company: deal.company,
      deal: deal._id,
      type: 'contract',
      text: `Onderhoudscontract gestart (${formatEuro(contract.annualAmount)} per jaar), loopt tot ${formatDate(contract.endDate)}`,
    });
  }

  /** Management/admin: gives a deal to another salesperson (the open tasks move along). */
  async setOwner(user: AuthUser, id: string, ownerId: string) {
    const deal = await this.findVisible(user, id);
    const newOwner = await this.users.findById(ownerId).lean();
    if (!newOwner || newOwner.active === false) throw new BadRequestException('Kies een actieve verkoper.');
    const oldOwner = deal.owner ? await this.users.findById(deal.owner).lean() : null;
    deal.owner = newOwner._id;
    await deal.save();
    await this.tasks.updateMany({ deal: deal._id, completed: false }, { $set: { assignee: newOwner._id } });
    await this.activities.log({
      company: deal.company,
      deal: deal._id,
      type: 'transfer',
      text: `"${deal.title}" overgedragen van ${oldOwner?.name ?? 'niemand'} aan ${newOwner.name}`,
      author: user.id,
    });
    return this.deals.findById(deal._id).populate('owner', 'name').lean();
  }
}

@Controller('deals')
export class DealsController {
  constructor(private readonly service: DealsService) {}

  @Get()
  list(@CurrentUser() user: AuthUser, @Query('stage') stage?: string, @Query('company') company?: string) {
    if (company) new ObjectIdPipe().transform(company);
    return this.service.list(user, { stage, company });
  }

  @Get(':id')
  detail(@CurrentUser() user: AuthUser, @Param('id', ObjectIdPipe) id: string) {
    return this.service.detail(user, id);
  }

  @Post()
  create(@CurrentUser() user: AuthUser, @Body() dto: CreateDealDto) {
    return this.service.create(user, dto);
  }

  @Patch(':id/stage')
  setStage(@CurrentUser() user: AuthUser, @Param('id', ObjectIdPipe) id: string, @Body() dto: StageDto) {
    return this.service.setStage(user, id, dto.stage, dto.previousStage, dto.reason);
  }

  @Patch(':id/owner')
  @Roles('management', 'admin')
  setOwner(@CurrentUser() user: AuthUser, @Param('id', ObjectIdPipe) id: string, @Body() dto: OwnerDto) {
    return this.service.setOwner(user, id, dto.owner);
  }
}

@Module({ controllers: [DealsController], providers: [DealsService], exports: [DealsService] })
export class DealsModule {}
