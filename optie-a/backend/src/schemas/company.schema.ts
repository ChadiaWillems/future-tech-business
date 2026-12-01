import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, SchemaTypes, Types } from 'mongoose';

@Schema({ timestamps: true })
export class Company {
  @Prop({ required: true, trim: true }) name: string;
  @Prop({ type: String, trim: true, default: null }) vatNumber: string | null;
  @Prop({ trim: true, default: '' }) city: string;
  @Prop({ type: SchemaTypes.ObjectId, ref: 'User', default: null }) owner: Types.ObjectId | null;
  @Prop({ default: '' }) type: string;
  @Prop({ default: '' }) sector: string;
  @Prop({ default: '' }) source: string;
  /** Ids from the CSV. A merged duplicate adds its id here as well. */
  @Prop({ type: [String], default: [] }) externalIds: string[];
  /** Names under which this company appeared as a duplicate in the import. */
  @Prop({ type: [String], default: [] }) aliases: string[];
}
export type CompanyDocument = HydratedDocument<Company>;
export const CompanySchema = SchemaFactory.createForClass(Company);
CompanySchema.index({ externalIds: 1 });
CompanySchema.index({ vatNumber: 1 });
