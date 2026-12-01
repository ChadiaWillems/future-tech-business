import {
  BadRequestException, Body, ConflictException, Controller, Get, Injectable, Module, NotFoundException, Param, Patch, Post,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Type } from 'class-transformer';
import {
  ArrayMinSize, IsArray, IsInt, IsMongoId, IsNotEmpty, IsNumber, IsOptional, IsString, Min, ValidateIf, ValidateNested,
} from 'class-validator';
import { Model, Types } from 'mongoose';
import { ActivitiesService } from '../activities/activities.module';
import { AuthUser, CurrentUser } from '../common/auth-user';
import { formatEuro, isOpen, round2, STAGE_LABEL } from '../common/constants';
import { ObjectIdPipe } from '../common/object-id.pipe';
import { DealsModule, DealsService } from '../deals/deals.module';
import { DealDocument } from '../schemas/deal.schema';
import { Product } from '../schemas/product.schema';
import { Quote, QuoteLine } from '../schemas/quote.schema';
import { TasksModule, TasksService } from '../tasks/tasks.module';

/**
 * A quote line is either a product from the catalogue, or a fixed price with a description
 * (e.g. the total amount of a quote that existed before there were product lines).
 */
export class LineDto {
  @IsOptional() @IsMongoId() product?: string;
  @ValidateIf((l: LineDto) => !l.product)
  @IsString() @IsNotEmpty({ message: 'Geef elke regel een omschrijving' })
  description?: string;
  @IsInt({ message: 'Aantal moet een geheel getal zijn' }) @Min(1, { message: 'Aantal moet minstens 1 zijn' }) quantity: number;
  /** Optional for a product (different price), required for a fixed-price line. */
  @ValidateIf((l: LineDto) => !l.product || l.unitPrice !== undefined)
  @IsNumber({}, { message: 'Geef elke regel een prijs' }) @Min(0, { message: 'Een prijs kan niet negatief zijn' })
  unitPrice?: number;
}

export class QuoteDto {
  @IsArray()
  @ArrayMinSize(1, { message: 'Voeg minstens één regel toe' })
  @ValidateNested({ each: true })
  @Type(() => LineDto)
  lines: LineDto[];
  /**
   * The version number the user was working from (0 = no version yet).
   * If there is a newer version by now, someone else worked on this quote at the same time.
   */
  @IsOptional() @IsInt() @Min(0) baseVersion?: number;
}

const linesKey = (lines: Pick<QuoteLine, 'product' | 'description' | 'quantity' | 'unitPrice'>[]) =>
  JSON.stringify(lines.map((l) => [l.product ? String(l.product) : l.description, l.quantity, l.unitPrice]));

@Injectable()
export class QuotesService {
  constructor(
    @InjectModel(Quote.name) private readonly quotes: Model<Quote>,
    @InjectModel(Product.name) private readonly products: Model<Product>,
    private readonly deals: DealsService,
    private readonly tasks: TasksService,
    private readonly activities: ActivitiesService,
  ) {}

  /** Fills in the lines from the catalogue and calculates the total in the backend. */
  private async buildLines(input: LineDto[]): Promise<{ lines: QuoteLine[]; total: number }> {
    const ids = [...new Set(input.map((l) => l.product).filter(Boolean))];
    const products = await this.products.find({ _id: { $in: ids } }).lean();
    const byId = new Map(products.map((p) => [String(p._id), p]));
    const lines = input.map((l) => {
      if (!l.product) {
        return { product: null, sku: '', description: l.description!.trim(), quantity: l.quantity, unitPrice: round2(l.unitPrice!) };
      }
      const p = byId.get(l.product);
      if (!p) throw new BadRequestException('Een van de gekozen producten bestaat niet meer. Vernieuw de pagina.');
      return { product: p._id, sku: p.sku, description: p.name, quantity: l.quantity, unitPrice: round2(l.unitPrice ?? p.price) };
    });
    const total = round2(lines.reduce((sum, l) => sum + l.quantity * l.unitPrice, 0));
    return { lines, total };
  }

  private latest(deal: Types.ObjectId) {
    return this.quotes.findOne({ deal }).sort({ version: -1 });
  }

  private async findVisible(user: AuthUser, id: string) {
    const quote = await this.quotes.findById(id);
    if (!quote) throw new NotFoundException('Offerte niet gevonden');
    const deal = await this.deals.findVisible(user, String(quote.deal)); // checks the owner
    return { quote, deal };
  }

  async forDeal(user: AuthUser, dealId: string) {
    await this.deals.findVisible(user, dealId);
    return this.quotes.find({ deal: dealId }).sort({ version: -1 }).lean();
  }

  async detail(user: AuthUser, id: string) {
    const { quote } = await this.findVisible(user, id);
    return quote;
  }

  /** Saves a new version: never an identical copy, and never over a colleague's work. */
  private async saveVersion(deal: DealDocument, dto: QuoteDto) {
    if (!isOpen(deal.stage)) {
      throw new BadRequestException(`Deze verkoopkans is ${STAGE_LABEL[deal.stage].toLowerCase()}; er kunnen geen nieuwe versies meer bij.`);
    }
    const previous = await this.latest(deal._id);
    const current = previous?.version ?? 0;
    if (dto.baseVersion !== undefined && dto.baseVersion !== current) {
      throw new ConflictException(`Iemand anders heeft intussen versie ${current} opgeslagen. Vernieuw de offerte om verder te werken.`);
    }
    const { lines, total } = await this.buildLines(dto.lines);
    if (previous && linesKey(previous.lines) === linesKey(lines)) {
      throw new BadRequestException(`Er is niets gewijzigd ten opzichte van versie ${current}.`);
    }
    let created;
    try {
      created = await this.quotes.create({ deal: deal._id, version: current + 1, lines, total });
    } catch (e) {
      if ((e as { code?: number }).code === 11000) {
        throw new ConflictException('Iemand anders heeft net een versie opgeslagen. Vernieuw de offerte om verder te werken.');
      }
      throw e;
    }
    // Older drafts are out of date.
    await this.quotes.updateMany({ deal: deal._id, status: 'draft', _id: { $ne: created._id } }, { $set: { status: 'superseded' } });
    return created;
  }

  /** POST /deals/:id/quotes: the first quote (or the next version if there already is one). */
  async create(user: AuthUser, dealId: string, dto: QuoteDto) {
    return this.saveVersion(await this.deals.findVisible(user, dealId), dto);
  }

  /** POST /quotes/:id/versions: a new document with version +1; the old version is kept. */
  async newVersion(user: AuthUser, id: string, dto: QuoteDto) {
    const { deal } = await this.findVisible(user, id);
    return this.saveVersion(deal, dto);
  }

  /**
   * PATCH /quotes/:id/send: status "sent" and a task "Klant opvolgen" in 14 days.
   * A previously sent version becomes "superseded" and its follow-up task is closed: one quote, one reminder.
   * The deal's value becomes the quote total; a deal in "lead" or "visit" moves to "quote".
   */
  async send(user: AuthUser, id: string) {
    const { quote, deal } = await this.findVisible(user, id);
    if (!isOpen(deal.stage)) throw new BadRequestException(`Deze verkoopkans is ${STAGE_LABEL[deal.stage].toLowerCase()}.`);
    const latest = await this.latest(deal._id);
    if (latest && String(latest._id) !== String(quote._id)) {
      throw new BadRequestException(`Enkel de nieuwste versie (v${latest.version}) kan verstuurd worden.`);
    }
    if (quote.status !== 'draft') throw new BadRequestException('Deze versie is al verstuurd.');

    await this.quotes.updateMany({ deal: deal._id, status: 'sent' }, { $set: { status: 'superseded' } });
    quote.status = 'sent';
    quote.sentAt = new Date();
    await quote.save();

    const previousStage = deal.stage;
    deal.value = quote.total;
    if (deal.stage === 'lead' || deal.stage === 'visit') {
      deal.stage = 'quote';
      deal.stageChangedAt = new Date();
    }
    await deal.save();

    await this.deals.closeTasks(deal._id, ['quote', 'lead', 'stale'], 'superseded');
    const task = await this.tasks.createFollowUp(deal, quote.sentAt);
    await this.activities.log({
      company: deal.company,
      deal: deal._id,
      type: 'quote',
      text: `Offerte versie ${quote.version} verstuurd (${formatEuro(quote.total)} excl. btw)${previousStage !== deal.stage ? ' · fase → Offerte' : ''}`,
      author: user.id,
    });
    return { quote, deal, task };
  }
}

@Controller()
export class QuotesController {
  constructor(private readonly service: QuotesService) {}

  @Get('deals/:id/quotes')
  forDeal(@CurrentUser() user: AuthUser, @Param('id', ObjectIdPipe) id: string) {
    return this.service.forDeal(user, id);
  }

  @Post('deals/:id/quotes')
  create(@CurrentUser() user: AuthUser, @Param('id', ObjectIdPipe) id: string, @Body() dto: QuoteDto) {
    return this.service.create(user, id, dto);
  }

  @Get('quotes/:id')
  detail(@CurrentUser() user: AuthUser, @Param('id', ObjectIdPipe) id: string) {
    return this.service.detail(user, id);
  }

  @Post('quotes/:id/versions')
  newVersion(@CurrentUser() user: AuthUser, @Param('id', ObjectIdPipe) id: string, @Body() dto: QuoteDto) {
    return this.service.newVersion(user, id, dto);
  }

  @Patch('quotes/:id/send')
  send(@CurrentUser() user: AuthUser, @Param('id', ObjectIdPipe) id: string) {
    return this.service.send(user, id);
  }
}

@Module({ imports: [DealsModule, TasksModule], controllers: [QuotesController], providers: [QuotesService] })
export class QuotesModule {}
