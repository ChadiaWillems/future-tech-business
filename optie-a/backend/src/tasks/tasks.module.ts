import {
  BadRequestException, Body, ConflictException, Controller, Get, Injectable, Logger, Module, NotFoundException,
  OnApplicationBootstrap, Param, Patch, Post, Query,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Cron, CronExpression } from '@nestjs/schedule';
import { IsDateString, IsIn, IsMongoId, IsNotEmpty, IsOptional, IsString, ValidateIf } from 'class-validator';
import { Model, Types } from 'mongoose';
import { ActivitiesService } from '../activities/activities.module';
import { assertOwner, AuthUser, CurrentUser, ownerFilter, seesAll } from '../common/auth-user';
import {
  addDays, CONTRACT_DESCRIPTION, CONTRACT_NOTICE_DAYS, FOLLOW_UP_DAYS, FOLLOW_UP_DESCRIPTION, formatDate, isOpen, OPEN_STAGES,
  Outcome, OUTCOME_LABEL, OUTCOMES, STALE_DAYS, STALE_DESCRIPTION, startOfToday,
} from '../common/constants';
import { ObjectIdPipe } from '../common/object-id.pipe';
import { DealsModule, DealsService } from '../deals/deals.module';
import { Company } from '../schemas/company.schema';
import { Contract } from '../schemas/contract.schema';
import { Deal } from '../schemas/deal.schema';
import { Task } from '../schemas/task.schema';

export class CompleteTaskDto {
  @IsIn(OUTCOMES, { message: 'Kies wat de opvolging opleverde.' }) outcome: Outcome;
  @ValidateIf((d: CompleteTaskDto) => d.outcome === 'reached' || d.outcome === 'other')
  @IsString() @IsNotEmpty({ message: 'Noteer kort wat er besproken is.' })
  note?: string;
  /** Date of the next follow-up (YYYY-MM-DD). Required as long as the deal is open. */
  @IsOptional() @IsDateString({}, { message: 'Kies een geldige datum.' }) nextFollowUp?: string;
}

export class CreateTaskDto {
  @IsString() @IsNotEmpty({ message: 'Beschrijf de taak.' }) description: string;
  @IsDateString({}, { message: 'Kies een vervaldatum.' }) dueDate: string;
  @IsOptional() @IsMongoId() deal?: string;
  @IsOptional() @IsMongoId() company?: string;
  /** Only management/admin can assign a task to someone else. */
  @IsOptional() @IsMongoId() assignee?: string;
}

/** "Overdue" = not completed and the due date lies before today. A task due today is still on time. */
export const overdueFilter = (now = new Date()) => ({ completed: false, dueDate: { $lt: startOfToday(now) } });

/** YYYY-MM-DD → that day at noon (so the date does not shift because of time zones). */
const atNoon = (iso: string) => {
  const d = new Date(iso);
  d.setHours(12, 0, 0, 0);
  return d;
};

@Injectable()
export class TasksService {
  private readonly logger = new Logger('Daily check');
  private chain: Promise<unknown> = Promise.resolve();

  constructor(
    @InjectModel(Task.name) private readonly tasks: Model<Task>,
    @InjectModel(Deal.name) private readonly deals: Model<Deal>,
    @InjectModel(Company.name) private readonly companies: Model<Company>,
    @InjectModel(Contract.name) private readonly contracts: Model<Contract>,
    private readonly dealsService: DealsService,
    private readonly activities: ActivitiesService,
  ) {}

  /** The task "Klant opvolgen", 14 days after a quote was sent. */
  createFollowUp(deal: { _id: Types.ObjectId; company: Types.ObjectId; owner: Types.ObjectId | null }, from = new Date()) {
    return this.tasks.create({
      deal: deal._id,
      company: deal.company,
      type: 'quote',
      description: FOLLOW_UP_DESCRIPTION,
      dueDate: addDays(from, FOLLOW_UP_DAYS),
      assignee: deal.owner,
    });
  }

  list(user: AuthUser, options: { overdue?: boolean; status?: string; deal?: string; company?: string }) {
    const filter: Record<string, unknown> = { ...ownerFilter(user, 'assignee') };
    if (options.overdue) Object.assign(filter, overdueFilter());
    else if (options.status === 'completed') filter.completed = true;
    else if (options.status !== 'all') filter.completed = false;
    if (options.deal) filter.deal = new Types.ObjectId(options.deal);
    if (options.company) filter.company = new Types.ObjectId(options.company);
    return this.tasks
      .find(filter)
      .sort(options.status === 'completed' ? { completedAt: -1 } : { dueDate: 1 })
      .limit(500)
      .populate({ path: 'deal', select: 'title stage company', populate: { path: 'company', select: 'name' } })
      .populate('company', 'name')
      .populate('assignee', 'name')
      .lean();
  }

  private async findVisible(user: AuthUser, id: string) {
    const task = await this.tasks.findById(id);
    if (!task) throw new NotFoundException('Taak niet gevonden');
    assertOwner(user, task.assignee, 'Taak');
    return task;
  }

  /** A custom task, e.g. "bezoek inplannen" or "terugbellen vrijdag". */
  async create(user: AuthUser, dto: CreateTaskDto) {
    let company: Types.ObjectId | null = null;
    let deal: Types.ObjectId | null = null;
    let owner: Types.ObjectId | null = null;
    if (dto.deal) {
      const d = await this.dealsService.findVisible(user, dto.deal);
      deal = d._id;
      company = d.company;
      owner = d.owner;
    } else if (dto.company) {
      const c = await this.companies.findById(dto.company).lean();
      if (!c) throw new NotFoundException('Bedrijf niet gevonden');
      assertOwner(user, c.owner, 'Bedrijf');
      company = c._id;
      owner = c.owner;
    }
    const dueDate = atNoon(dto.dueDate);
    if (dueDate < startOfToday()) throw new BadRequestException('De vervaldatum ligt in het verleden.');
    const assignee = seesAll(user) ? new Types.ObjectId(dto.assignee ?? String(owner ?? user.id)) : new Types.ObjectId(user.id);
    const task = await this.tasks.create({ deal, company, type: 'custom', description: dto.description.trim(), dueDate, assignee });
    await this.activities.log({ company, deal, type: 'task', text: `Taak gepland: ${task.description} (${formatDate(dueDate)})`, author: user.id });
    return task;
  }

  /**
   * Completes a follow-up. The salesperson records what it resulted in. As long as the deal is open,
   * they must plan a next follow-up, or indicate that the customer decided (won/lost).
   * So a reminder cannot be "silenced" without anything having happened.
   */
  async complete(user: AuthUser, id: string, dto: CompleteTaskDto) {
    const task = await this.findVisible(user, id);
    if (task.completed) throw new ConflictException('Deze taak werd intussen al afgerond. De lijst wordt vernieuwd.');
    const deal = task.deal ? await this.deals.findById(task.deal) : null;
    const decided = dto.outcome === 'won' || dto.outcome === 'lost';
    if (decided && !deal) throw new BadRequestException('Deze taak hoort niet bij een verkoopkans.');
    if (deal && isOpen(deal.stage) && !decided && !dto.nextFollowUp) {
      throw new BadRequestException('Plan een volgende opvolging, of duid aan dat de klant beslist heeft.');
    }
    const next = dto.nextFollowUp ? atNoon(dto.nextFollowUp) : null;
    if (next && next < startOfToday()) throw new BadRequestException('De volgende opvolging ligt in het verleden.');

    if (decided && deal) {
      // The stage change closes all open tasks (this one too) and sets the quote to won/lost.
      await this.dealsService.setStage(user, String(deal._id), dto.outcome as 'won' | 'lost');
    }
    task.completed = true;
    task.completedAt = new Date();
    task.outcome = dto.outcome;
    task.note = dto.note?.trim() ?? '';
    await task.save();

    let nextTask = null;
    if (next && !decided) {
      nextTask = await this.tasks.create({
        deal: task.deal,
        company: task.company ?? deal?.company ?? null,
        contract: task.contract,
        type: task.type,
        description: task.description,
        dueDate: next,
        assignee: task.assignee,
      });
    }
    const parts = [`${task.description}: ${OUTCOME_LABEL[dto.outcome]}`];
    if (task.note) parts.push(`"${task.note}"`);
    if (next && !decided) parts.push(`volgende opvolging ${formatDate(next)}`);
    await this.activities.log({ company: task.company ?? deal?.company, deal: task.deal, type: 'task', text: parts.join(' · '), author: user.id });
    return { task, nextTask };
  }

  /** Completed by accident? Open it again. */
  async reopen(user: AuthUser, id: string) {
    const task = await this.findVisible(user, id);
    if (!task.completed) return task;
    if (task.deal) {
      const deal = await this.deals.findById(task.deal).lean();
      if (deal && !isOpen(deal.stage)) throw new BadRequestException('Deze verkoopkans is afgesloten. Heropen eerst de verkoopkans.');
    }
    task.completed = false;
    task.completedAt = null;
    task.outcome = null;
    return task.save();
  }

  /** One at a time: the check at startup and the one after loading test data must not overlap. */
  runDailyCheck() {
    const run = this.chain.then(() => this.dailyCheck());
    this.chain = run.catch(() => undefined);
    return run;
  }

  /**
   * The daily check:
   * 1. maintenance contracts ending within 60 days get a task "Onderhoudscontract verlengen";
   * 2. open deals that have not moved for 14 days and have no open task get a task;
   * 3. the number of overdue follow-ups is logged.
   * Sending reminders by e-mail is listed in the README under "Nog niet af".
   */
  private async dailyCheck() {
    const now = new Date();
    const today = startOfToday(now);

    let contractTasks = 0;
    const ending = await this.contracts.find({ status: 'active', endDate: { $lte: addDays(now, CONTRACT_NOTICE_DAYS) } }).lean();
    for (const c of ending) {
      if (await this.tasks.exists({ contract: c._id, completed: false })) continue;
      const thirtyDaysBeforeEnd = addDays(c.endDate, -30);
      await this.tasks.create({
        contract: c._id,
        company: c.company,
        type: 'contract',
        description: `${CONTRACT_DESCRIPTION}: ${c.description}`,
        dueDate: thirtyDaysBeforeEnd > today ? thirtyDaysBeforeEnd : now,
        assignee: c.owner,
      });
      contractTasks++;
    }

    let staleDeals = 0;
    const stale = await this.deals.find({ stage: { $in: OPEN_STAGES }, stageChangedAt: { $lt: addDays(now, -STALE_DAYS) } }).lean();
    for (const d of stale) {
      if (await this.tasks.exists({ deal: d._id, completed: false })) continue;
      await this.tasks.create({ deal: d._id, company: d.company, type: 'stale', description: STALE_DESCRIPTION, dueDate: now, assignee: d.owner });
      staleDeals++;
    }

    const overdue = await this.tasks.countDocuments(overdueFilter(now));
    this.logger.log(`${contractTasks} contract reminder(s) and ${staleDeals} reminder(s) for stalled deals created; ${overdue} overdue follow-up(s).`);
    return { contractTasks, staleDeals, overdue };
  }
}

/** Every day at 7 am (and once at startup). */
@Injectable()
export class TasksScheduler implements OnApplicationBootstrap {
  constructor(private readonly tasks: TasksService) {}

  onApplicationBootstrap() {
    if (process.env.ZITWERK_SEED === '1') return;
    void this.check();
  }

  @Cron(CronExpression.EVERY_DAY_AT_7AM, { name: 'daily-check', timeZone: 'Europe/Brussels' })
  async check() {
    try {
      await this.tasks.runDailyCheck();
    } catch (e) {
      new Logger('Daily check').error(`Failed: ${(e as Error).message}`);
    }
  }
}

@Controller('tasks')
export class TasksController {
  constructor(private readonly service: TasksService) {}

  /** GET /tasks?overdue=true  |  ?status=open|completed|all  |  ?deal=<id>  |  ?company=<id> */
  @Get()
  list(
    @CurrentUser() user: AuthUser,
    @Query('overdue') overdue?: string,
    @Query('status') status?: string,
    @Query('deal') deal?: string,
    @Query('company') company?: string,
  ) {
    if (deal) new ObjectIdPipe().transform(deal);
    if (company) new ObjectIdPipe().transform(company);
    return this.service.list(user, { overdue: overdue === 'true', status, deal, company });
  }

  @Post()
  create(@CurrentUser() user: AuthUser, @Body() dto: CreateTaskDto) {
    return this.service.create(user, dto);
  }

  @Patch(':id/complete')
  complete(@CurrentUser() user: AuthUser, @Param('id', ObjectIdPipe) id: string, @Body() dto: CompleteTaskDto) {
    return this.service.complete(user, id, dto);
  }

  @Patch(':id/reopen')
  reopen(@CurrentUser() user: AuthUser, @Param('id', ObjectIdPipe) id: string) {
    return this.service.reopen(user, id);
  }
}

@Module({
  imports: [DealsModule],
  controllers: [TasksController],
  providers: [TasksService, TasksScheduler],
  exports: [TasksService],
})
export class TasksModule {}
