import { Controller, Get, Injectable, Module } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { AuthUser, CurrentUser, ownerFilter, seesAll } from '../common/auth-user';
import { addDays, CONTRACT_NOTICE_DAYS, OPEN_STAGES, round2, STAGES, WIN_PROBABILITY } from '../common/constants';
import { Contract } from '../schemas/contract.schema';
import { Deal } from '../schemas/deal.schema';
import { Quote } from '../schemas/quote.schema';
import { Task } from '../schemas/task.schema';
import { overdueFilter } from '../tasks/tasks.module';

/** Mongo expression: the win probability of a deal's stage (for the weighted forecast). */
const probabilityExpr = { $switch: { branches: STAGES.map((s) => ({ case: { $eq: ['$stage', s] }, then: WIN_PROBABILITY[s] })), default: 0 } };

@Injectable()
export class DashboardService {
  constructor(
    @InjectModel(Deal.name) private readonly deals: Model<Deal>,
    @InjectModel(Quote.name) private readonly quotes: Model<Quote>,
    @InjectModel(Task.name) private readonly tasks: Model<Task>,
    @InjectModel(Contract.name) private readonly contracts: Model<Contract>,
  ) {}

  private overdue(user: AuthUser) {
    return this.tasks
      .find({ ...overdueFilter(), ...ownerFilter(user, 'assignee') })
      .sort({ dueDate: 1 })
      .populate({ path: 'deal', select: 'title stage company', populate: { path: 'company', select: 'name' } })
      .populate('company', 'name')
      .populate('assignee', 'name')
      .lean();
  }

  private contractsEndingSoon(user: AuthUser) {
    return this.contracts
      .find({ ...ownerFilter(user), status: 'active', endDate: { $lte: addDays(new Date(), CONTRACT_NOTICE_DAYS) } })
      .sort({ endDate: 1 })
      .populate('company', 'name')
      .populate('owner', 'name')
      .lean();
  }

  /** Per stage: count, total value and weighted value (value × win probability). */
  private async byStage(user: AuthUser) {
    const rows: { _id: string; count: number; value: number }[] = await this.deals.aggregate([
      { $match: ownerFilter(user) },
      { $group: { _id: '$stage', count: { $sum: 1 }, value: { $sum: '$value' } } },
    ]);
    return STAGES.map((stage) => {
      const row = rows.find((r) => r._id === stage);
      const value = row?.value ?? 0;
      return { stage, count: row?.count ?? 0, value, probability: WIN_PROBABILITY[stage], weighted: round2(value * WIN_PROBABILITY[stage]) };
    });
  }

  /** Forecast = sum of the open deals, weighted with the win probability of their stage. */
  private forecast(byStage: { stage: string; weighted: number }[]) {
    return round2(byStage.filter((s) => OPEN_STAGES.includes(s.stage as never)).reduce((sum, s) => sum + s.weighted, 0));
  }

  async sales(user: AuthUser) {
    const [openTasks, overdue, deals, byStage, contracts] = await Promise.all([
      this.tasks
        .find({ completed: false, ...ownerFilter(user, 'assignee') })
        .sort({ dueDate: 1 })
        .limit(10)
        .populate({ path: 'deal', select: 'title company', populate: { path: 'company', select: 'name' } })
        .populate('company', 'name')
        .lean(),
      this.overdue(user),
      this.deals.find({ ...ownerFilter(user), stage: { $in: OPEN_STAGES } }).sort({ value: -1 }).populate('company', 'name').lean(),
      this.byStage(user),
      this.contractsEndingSoon(user),
    ]);
    return {
      role: 'sales',
      openTasks,
      overdue,
      deals,
      byStage,
      contracts,
      openValue: deals.reduce((sum, d) => sum + d.value, 0),
      forecast: this.forecast(byStage),
    };
  }

  async management(user: AuthUser) {
    const [byStage, overdue, openQuotes, bySalesperson, contracts] = await Promise.all([
      this.byStage(user),
      this.overdue(user),
      // Open quotes: deals in an open stage with a sent (current) version.
      this.quotes.aggregate([
        { $match: { status: 'sent' } },
        { $sort: { version: -1 } },
        { $group: { _id: '$deal', total: { $first: '$total' } } },
        { $lookup: { from: 'deals', localField: '_id', foreignField: '_id', as: 'deal' } },
        { $unwind: '$deal' },
        { $match: { 'deal.stage': { $in: OPEN_STAGES } } },
        { $group: { _id: null, count: { $sum: 1 }, value: { $sum: '$total' } } },
      ]),
      this.deals.aggregate([
        {
          $group: {
            _id: '$owner',
            openValue: { $sum: { $cond: [{ $in: ['$stage', OPEN_STAGES] }, '$value', 0] } },
            forecast: { $sum: { $cond: [{ $in: ['$stage', OPEN_STAGES] }, { $multiply: ['$value', probabilityExpr] }, 0] } },
            wonValue: { $sum: { $cond: [{ $eq: ['$stage', 'won'] }, '$value', 0] } },
            openCount: { $sum: { $cond: [{ $in: ['$stage', OPEN_STAGES] }, 1, 0] } },
          },
        },
        { $lookup: { from: 'users', localField: '_id', foreignField: '_id', as: 'u' } },
        {
          $project: {
            _id: 1, openValue: 1, wonValue: 1, openCount: 1, forecast: { $round: ['$forecast', 0] },
            name: { $ifNull: [{ $first: '$u.name' }, 'Niet toegewezen'] },
          },
        },
        { $sort: { forecast: -1 } },
      ]),
      this.contractsEndingSoon(user),
    ]);
    return {
      role: 'management',
      byStage,
      forecast: this.forecast(byStage),
      openQuotes: { count: openQuotes[0]?.count ?? 0, value: openQuotes[0]?.value ?? 0 },
      overdue,
      bySalesperson,
      contracts,
    };
  }
}

@Controller('dashboard')
export class DashboardController {
  constructor(private readonly service: DashboardService) {}

  /** Management and admin get the overview of the whole company, a salesperson their own. */
  @Get()
  get(@CurrentUser() user: AuthUser) {
    return seesAll(user) ? this.service.management(user) : this.service.sales(user);
  }
}

@Module({ controllers: [DashboardController], providers: [DashboardService] })
export class DashboardModule {}
