import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, SchemaTypes, Types } from 'mongoose';
import { STAGES, Stage } from '../common/constants';

/** A deal is a lead on the kanban board ("verkoopkans" in the app). */
@Schema({ timestamps: true })
export class Deal {
  @Prop({ type: SchemaTypes.ObjectId, ref: 'Company', required: true }) company: Types.ObjectId;
  @Prop({ type: SchemaTypes.ObjectId, ref: 'Contact', default: null }) contact: Types.ObjectId | null;
  @Prop({ required: true, trim: true }) title: string;
  @Prop({ type: String, required: true, enum: STAGES, default: 'lead' }) stage: Stage;
  /** value excl. VAT */
  @Prop({ default: 0, min: 0 }) value: number;
  @Prop({ type: SchemaTypes.ObjectId, ref: 'User', default: null }) owner: Types.ObjectId | null;
  @Prop({ type: Date, default: Date.now }) stageChangedAt: Date;
  @Prop({ type: String, default: null }) externalId: string | null;
}
export type DealDocument = HydratedDocument<Deal>;
export const DealSchema = SchemaFactory.createForClass(Deal);
DealSchema.index({ owner: 1, stage: 1 });
DealSchema.index({ company: 1 });
