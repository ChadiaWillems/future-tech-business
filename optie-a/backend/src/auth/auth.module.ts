import {
  BadRequestException, Body, ConflictException, Controller, Get, Injectable, Module, NotFoundException, Param, Patch, Post,
  UnauthorizedException,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { JwtService } from '@nestjs/jwt';
import * as bcrypt from 'bcrypt';
import { IsBoolean, IsEmail, IsIn, IsMongoId, IsNotEmpty, IsOptional, IsString, MinLength } from 'class-validator';
import { Model, Types } from 'mongoose';
import { ActivitiesService } from '../activities/activities.module';
import { AuthUser, CurrentUser, Public, Roles } from '../common/auth-user';
import { OPEN_STAGES, Role, ROLES } from '../common/constants';
import { ObjectIdPipe } from '../common/object-id.pipe';
import { Company } from '../schemas/company.schema';
import { Contract } from '../schemas/contract.schema';
import { Deal } from '../schemas/deal.schema';
import { Task } from '../schemas/task.schema';
import { User } from '../schemas/user.schema';

class LoginDto {
  @IsEmail({}, { message: 'Geef een geldig e-mailadres' }) email: string;
  @IsString() @MinLength(1, { message: 'Geef je wachtwoord' }) password: string;
}

class CreateUserDto {
  @IsString() @IsNotEmpty({ message: 'Geef een naam' }) name: string;
  @IsEmail({}, { message: 'Geef een geldig e-mailadres' }) email: string;
  @IsIn(ROLES, { message: 'Kies een rol' }) role: Role;
  @IsString() @MinLength(8, { message: 'Het wachtwoord moet minstens 8 tekens hebben' }) password: string;
}

class UpdateUserDto {
  @IsOptional() @IsString() @IsNotEmpty({ message: 'Geef een naam' }) name?: string;
  @IsOptional() @IsIn(ROLES, { message: 'Kies een rol' }) role?: Role;
  @IsOptional() @IsBoolean() active?: boolean;
  @IsOptional() @IsString() @MinLength(8, { message: 'Het wachtwoord moet minstens 8 tekens hebben' }) password?: string;
}

class TransferDto {
  @IsMongoId({ message: 'Kies naar wie de klanten gaan' }) to: string;
}

@Injectable()
export class AuthService {
  constructor(
    @InjectModel(User.name) private readonly users: Model<User>,
    @InjectModel(Company.name) private readonly companies: Model<Company>,
    @InjectModel(Deal.name) private readonly deals: Model<Deal>,
    @InjectModel(Task.name) private readonly tasks: Model<Task>,
    @InjectModel(Contract.name) private readonly contracts: Model<Contract>,
    private readonly jwt: JwtService,
    private readonly activities: ActivitiesService,
  ) {}

  async login(email: string, password: string) {
    const user = await this.users.findOne({ email: email.toLowerCase().trim() }).select('+password');
    if (!user || !(await bcrypt.compare(password, user.password))) {
      throw new UnauthorizedException('E-mailadres of wachtwoord is fout');
    }
    if (user.active === false) throw new UnauthorizedException('Je account is uitgeschakeld. Vraag de beheerder om het weer te activeren.');
    const profile = { id: user.id, name: user.name, email: user.email, role: user.role };
    const access_token = await this.jwt.signAsync({ sub: user.id, name: user.name, email: user.email, role: user.role });
    return { access_token, user: profile };
  }

  list() {
    return this.users.find().sort({ active: -1, role: 1, name: 1 }).lean();
  }

  async create(dto: CreateUserDto) {
    const email = dto.email.toLowerCase().trim();
    if (await this.users.exists({ email })) throw new ConflictException('Er bestaat al een gebruiker met dit e-mailadres.');
    const user = await this.users.create({ name: dto.name.trim(), email, role: dto.role, password: await bcrypt.hash(dto.password, 10) });
    return this.users.findById(user._id).lean();
  }

  async update(me: AuthUser, id: string, dto: UpdateUserDto) {
    const user = await this.users.findById(id);
    if (!user) throw new NotFoundException('Gebruiker niet gevonden');
    if (id === me.id && (dto.active === false || (dto.role && dto.role !== 'admin'))) {
      throw new BadRequestException('Je kan jezelf niet uitschakelen of je eigen beheerdersrol afnemen.');
    }
    if (dto.name) user.name = dto.name.trim();
    if (dto.role) user.role = dto.role;
    if (dto.active !== undefined) user.active = dto.active;
    if (dto.password) user.password = await bcrypt.hash(dto.password, 10);
    await user.save();
    return this.users.findById(user._id).lean();
  }

  /**
   * Transfers all customers of a departing salesperson: companies, open deals,
   * open tasks and contracts. Closed deals stay with whoever won or lost them.
   */
  async transfer(me: AuthUser, fromId: string, toId: string) {
    if (fromId === toId) throw new BadRequestException('Kies een andere gebruiker.');
    const [from, to] = await Promise.all([this.users.findById(fromId).lean(), this.users.findById(toId).lean()]);
    if (!from) throw new NotFoundException('Gebruiker niet gevonden');
    if (!to || to.active === false) throw new BadRequestException('Kies een actieve gebruiker om de klanten over te nemen.');
    const fromOid = new Types.ObjectId(fromId);
    const toOid = new Types.ObjectId(toId);
    const companies = await this.companies.find({ owner: fromOid }, { _id: 1 }).lean();
    const [c, d, t, k] = await Promise.all([
      this.companies.updateMany({ owner: fromOid }, { $set: { owner: toOid } }),
      this.deals.updateMany({ owner: fromOid, stage: { $in: OPEN_STAGES } }, { $set: { owner: toOid } }),
      this.tasks.updateMany({ assignee: fromOid, completed: false }, { $set: { assignee: toOid } }),
      this.contracts.updateMany({ owner: fromOid }, { $set: { owner: toOid } }),
    ]);
    for (const company of companies) {
      await this.activities.log({ company: company._id, type: 'transfer', text: `Klant overgedragen van ${from.name} aan ${to.name}`, author: me.id });
    }
    return { companies: c.modifiedCount, deals: d.modifiedCount, tasks: t.modifiedCount, contracts: k.modifiedCount };
  }
}

@Controller()
export class AuthController {
  constructor(private readonly auth: AuthService) {}

  @Public()
  @Post('auth/login')
  login(@Body() dto: LoginDto) {
    return this.auth.login(dto.email, dto.password);
  }

  @Get('auth/me')
  me(@CurrentUser() user: AuthUser) {
    return user;
  }

  /** List of users, e.g. to pick a salesperson for a new deal or a transfer. */
  @Get('users')
  @Roles('management', 'admin')
  list() {
    return this.auth.list();
  }

  @Post('users')
  @Roles('admin')
  create(@Body() dto: CreateUserDto) {
    return this.auth.create(dto);
  }

  @Patch('users/:id')
  @Roles('admin')
  update(@CurrentUser() user: AuthUser, @Param('id', ObjectIdPipe) id: string, @Body() dto: UpdateUserDto) {
    return this.auth.update(user, id, dto);
  }

  @Post('users/:id/transfer')
  @Roles('management', 'admin')
  transfer(@CurrentUser() user: AuthUser, @Param('id', ObjectIdPipe) id: string, @Body() dto: TransferDto) {
    return this.auth.transfer(user, id, dto.to);
  }
}

@Module({ controllers: [AuthController], providers: [AuthService] })
export class AuthModule {}
