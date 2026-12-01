import { Global, Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { Activity, ActivitySchema } from './activity.schema';
import { Company, CompanySchema } from './company.schema';
import { Contact, ContactSchema } from './contact.schema';
import { Contract, ContractSchema } from './contract.schema';
import { Deal, DealSchema } from './deal.schema';
import { Product, ProductSchema } from './product.schema';
import { Quote, QuoteSchema } from './quote.schema';
import { Task, TaskSchema } from './task.schema';
import { User, UserSchema } from './user.schema';

const models = MongooseModule.forFeature([
  { name: User.name, schema: UserSchema },
  { name: Company.name, schema: CompanySchema },
  { name: Contact.name, schema: ContactSchema },
  { name: Deal.name, schema: DealSchema },
  { name: Product.name, schema: ProductSchema },
  { name: Quote.name, schema: QuoteSchema },
  { name: Task.name, schema: TaskSchema },
  { name: Contract.name, schema: ContractSchema },
  { name: Activity.name, schema: ActivitySchema },
]);

/** Registers all Mongoose models once, so every module can inject them. */
@Global()
@Module({ imports: [models], exports: [models] })
export class ModelsModule {}
