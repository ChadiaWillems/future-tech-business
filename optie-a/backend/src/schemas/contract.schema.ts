import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, SchemaTypes, Types } from 'mongoose';

/** A maintenance contract that has to be renewed every year. */
@Schema({ timestamps: true })
export class Contract {
  @Prop({ type: SchemaTypes.ObjectId, ref: 'Company', required: true }) company: Types.ObjectId;
  /** The salesperson who gets the reminder (follows the owner of the company). */
  @Prop({ type: SchemaTypes.ObjectId, ref: 'User', default: null }) owner: Types.ObjectId | null;
  @Prop({ required: true, trim: true }) description: string;
  /** annual amount excl. VAT */
  @Prop({ default: 0, min: 0 }) annualAmount: number;
  @Prop({ type: Date, required: true }) startDate: Date;
  @Prop({ type: Date, required: true }) endDate: Date;
  @Prop({ type: String, enum: ['active', 'cancelled'], default: 'active' }) status: 'active' | 'cancelled';
  /** The deal the contract came from (if any). */
  @Prop({ type: SchemaTypes.ObjectId, ref: 'Deal', default: null }) deal: Types.ObjectId | null;
}
export type ContractDocument = HydratedDocument<Contract>;
export const ContractSchema = SchemaFactory.createForClass(Contract);
ContractSchema.index({ status: 1, endDate: 1 });
ContractSchema.index({ company: 1 });
