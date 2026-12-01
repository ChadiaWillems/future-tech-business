import {
  BadRequestException, Body, Controller, Get, Injectable, Module, NotFoundException, Param, Patch, Post, Query,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { IsDateString, IsMongoId, IsNotEmpty, IsNumber, IsOptional, IsString, Min } from 'class-validator';
import { Model, Types } from 'mongoose';
import { ActivitiesService } from '../activities/activities.module';
import { assertOwner, AuthUser, CurrentUser, ownerFilter } from '../common/auth-user';
import { addDays, CONTRACT_NOTICE_DAYS, formatDate, formatEuro } from '../common/constants';
import { ObjectIdPipe } from '../common/object-id.pipe';
import { Company } from '../schemas/company.schema';
import { Contract } from '../schemas/contract.schema';
import { Task } from '../schemas/task.schema';

export class CreateContractDto {
  @IsMongoId({ message: 'Kies een bedrijf' }) company: string;
  @IsString() @IsNotEmpty({ message: 'Geef een omschrijving' }) description: string;
  @IsNumber({}, { message: 'Geef het jaarbedrag' }) @Min(0) annualAmount: number;
  @IsDateString({}, { message: 'Kies een startdatum' }) startDate: string;
  @IsDateString({}, { message: 'Kies een einddatum' }) endDate: string;
}

export class RenewDto {
  /** Omitted: one year after the current end date. */
  @IsOptional() @IsDateString({}, { message: 'Kies een geldige datum' }) newEndDate?: string;
}

@Injectable()
export class ContractsService {
  constructor(
    @InjectModel(Contract.name) private readonly contracts: Model<Contract>,
    @InjectModel(Company.name) private readonly companies: Model<Company>,
    @InjectModel(Task.name) private readonly tasks: Model<Task>,
    private readonly activities: ActivitiesService,
  ) {}

  /** ?company=<id> for one customer, ?expiringSoon=true for contracts that end within 60 days. */
  list(user: AuthUser, options: { company?: string; expiringSoon?: boolean }) {
    const filter: Record<string, unknown> = { ...ownerFilter(user) };
    if (options.company) filter.company = new Types.ObjectId(options.company);
    if (options.expiringSoon) Object.assign(filter, { status: 'active', endDate: { $lte: addDays(new Date(), CONTRACT_NOTICE_DAYS) } });
    return this.contracts.find(filter).sort({ status: 1, endDate: 1 }).populate('company', 'name').populate('owner', 'name').lean();
  }

  private async findVisible(user: AuthUser, id: string) {
    const contract = await this.contracts.findById(id);
    if (!contract) throw new NotFoundException('Contract niet gevonden');
    assertOwner(user, contract.owner, 'Contract');
    return contract;
  }

  async create(user: AuthUser, dto: CreateContractDto) {
    const company = await this.companies.findById(dto.company).lean();
    if (!company) throw new NotFoundException('Bedrijf niet gevonden');
    assertOwner(user, company.owner, 'Bedrijf');
    const start = new Date(dto.startDate);
    const end = new Date(dto.endDate);
    if (end <= start) throw new BadRequestException('De einddatum moet na de startdatum liggen.');
    const contract = await this.contracts.create({
      company: company._id,
      owner: company.owner,
      description: dto.description.trim(),
      annualAmount: dto.annualAmount,
      startDate: start,
      endDate: end,
    });
    await this.activities.log({
      company: company._id,
      type: 'contract',
      text: `Onderhoudscontract "${contract.description}" toegevoegd (${formatEuro(contract.annualAmount)} per jaar, tot ${formatDate(end)})`,
      author: user.id,
    });
    return contract;
  }

  private closeReminders(contract: Types.ObjectId, note: string) {
    return this.tasks.updateMany(
      { contract, completed: false },
      { $set: { completed: true, completedAt: new Date(), outcome: 'other', note } },
    );
  }

  async renew(user: AuthUser, id: string, dto: RenewDto) {
    const contract = await this.findVisible(user, id);
    const newEnd = dto.newEndDate ? new Date(dto.newEndDate) : addDays(contract.endDate, 365);
    if (newEnd <= contract.endDate) throw new BadRequestException('De nieuwe einddatum moet na de huidige liggen.');
    contract.endDate = newEnd;
    contract.status = 'active';
    await contract.save();
    await this.closeReminders(contract._id, 'Contract verlengd');
    await this.activities.log({
      company: contract.company,
      type: 'contract',
      text: `Onderhoudscontract "${contract.description}" verlengd tot ${formatDate(newEnd)}`,
      author: user.id,
    });
    return contract;
  }

  async cancel(user: AuthUser, id: string) {
    const contract = await this.findVisible(user, id);
    contract.status = 'cancelled';
    await contract.save();
    await this.closeReminders(contract._id, 'Contract opgezegd');
    await this.activities.log({ company: contract.company, type: 'contract', text: `Onderhoudscontract "${contract.description}" opgezegd`, author: user.id });
    return contract;
  }
}

@Controller('contracts')
export class ContractsController {
  constructor(private readonly service: ContractsService) {}

  @Get()
  list(@CurrentUser() user: AuthUser, @Query('company') company?: string, @Query('expiringSoon') expiringSoon?: string) {
    if (company) new ObjectIdPipe().transform(company);
    return this.service.list(user, { company, expiringSoon: expiringSoon === 'true' });
  }

  @Post()
  create(@CurrentUser() user: AuthUser, @Body() dto: CreateContractDto) {
    return this.service.create(user, dto);
  }

  @Patch(':id/renew')
  renew(@CurrentUser() user: AuthUser, @Param('id', ObjectIdPipe) id: string, @Body() dto: RenewDto) {
    return this.service.renew(user, id, dto);
  }

  @Patch(':id/cancel')
  cancel(@CurrentUser() user: AuthUser, @Param('id', ObjectIdPipe) id: string) {
    return this.service.cancel(user, id);
  }
}

@Module({ controllers: [ContractsController], providers: [ContractsService] })
export class ContractsModule {}
