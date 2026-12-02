import {
  BadRequestException, Body, Controller, Get, Global, Injectable, Module, NotFoundException, Post, Query,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { IsIn, IsMongoId, IsNotEmpty, IsOptional, IsString } from 'class-validator';
import { Model, Types } from 'mongoose';
import { assertOwner, AuthUser, CurrentUser } from '../common/auth-user';
import { ObjectIdPipe } from '../common/object-id.pipe';
import { Activity, ActivityType, MANUAL_ACTIVITY_TYPES } from '../schemas/activity.schema';
import { Company } from '../schemas/company.schema';
import { Deal } from '../schemas/deal.schema';

export class NoteDto {
  @IsOptional() @IsMongoId() company?: string;
  @IsOptional() @IsMongoId() deal?: string;
  @IsIn(MANUAL_ACTIVITY_TYPES, { message: 'Kies wat voor contact het was.' }) type: ActivityType;
  @IsString() @IsNotEmpty({ message: 'Schrijf kort wat er besproken is.' }) text: string;
}

type Id = Types.ObjectId | string | null | undefined;
const toObjectId = (id: Id) => (id ? new Types.ObjectId(String(id)) : null);

/**
 * A customer's timeline: notes written by salespeople and what the app logs itself
 * (stage changes, sent quotes, completed follow-ups, contracts, transfers).
 */
@Injectable()
export class ActivitiesService {
  constructor(
    @InjectModel(Activity.name) private readonly activities: Model<Activity>,
    @InjectModel(Company.name) private readonly companies: Model<Company>,
    @InjectModel(Deal.name) private readonly deals: Model<Deal>,
  ) {}

  /** Adds a line to the timeline automatically. A failure here must never block the actual action. */
  async log(entry: { company: Id; deal?: Id; type: ActivityType; text: string; author?: Id }) {
    if (!entry.company) return;
    try {
      await this.activities.create({
        company: new Types.ObjectId(String(entry.company)),
        deal: toObjectId(entry.deal),
        type: entry.type,
        text: entry.text,
        author: toObjectId(entry.author),
      });
    } catch {
      /* the timeline is supplementary */
    }
  }

  private async resolveCompany(user: AuthUser, options: { company?: string; deal?: string }) {
    if (options.deal) {
      const deal = await this.deals.findById(options.deal).lean();
      if (!deal) throw new NotFoundException('Verkoopkans niet gevonden');
      assertOwner(user, deal.owner, 'Verkoopkans');
      return { company: deal.company, deal: deal._id };
    }
    if (!options.company) throw new BadRequestException('Kies een bedrijf of verkoopkans.');
    const company = await this.companies.findById(options.company).lean();
    if (!company) throw new NotFoundException('Bedrijf niet gevonden');
    assertOwner(user, company.owner, 'Bedrijf');
    return { company: company._id, deal: null };
  }

  async list(user: AuthUser, options: { company?: string; deal?: string }) {
    const { company, deal } = await this.resolveCompany(user, options);
    return this.activities
      .find(deal ? { deal: deal as Types.ObjectId } : { company })
      .sort({ date: -1 })
      .limit(200)
      .populate('author', 'name')
      .populate('deal', 'title')
      .lean();
  }

  async addNote(user: AuthUser, dto: NoteDto) {
    const { company, deal } = await this.resolveCompany(user, dto);
    const created = await this.activities.create({ company, deal, type: dto.type, text: dto.text.trim(), author: toObjectId(user.id) });
    return this.activities.findById(created._id).populate('author', 'name').populate('deal', 'title').lean();
  }
}

@Controller('activities')
export class ActivitiesController {
  constructor(private readonly service: ActivitiesService) {}

  /** GET /activities?company=<id>  or  ?deal=<id> */
  @Get()
  list(@CurrentUser() user: AuthUser, @Query('company') company?: string, @Query('deal') deal?: string) {
    if (company) new ObjectIdPipe().transform(company);
    if (deal) new ObjectIdPipe().transform(deal);
    return this.service.list(user, { company, deal });
  }

  /** Records a note, phone call, visit or e-mail. */
  @Post()
  addNote(@CurrentUser() user: AuthUser, @Body() dto: NoteDto) {
    return this.service.addNote(user, dto);
  }
}

@Global()
@Module({ controllers: [ActivitiesController], providers: [ActivitiesService], exports: [ActivitiesService] })
export class ActivitiesModule {}
