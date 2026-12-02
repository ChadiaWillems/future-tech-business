import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, SchemaTypes, Types } from 'mongoose';
import { QUOTE_STATUSES, QuoteStatus } from '../common/constants';

@Schema({ _id: false })
export class QuoteLine {
  /** null for a fixed-price line (e.g. the total amount of a quote that existed before the app) */
  @Prop({ type: SchemaTypes.ObjectId, ref: 'Product', default: null }) product: Types.ObjectId | null;
  @Prop({ default: '' }) sku: string;
  @Prop({ required: true }) description: string;
  @Prop({ required: true, min: 1 }) quantity: number;
  /** Unit price excl. VAT at the time of the quote (kept when the catalogue changes). */
  @Prop({ required: true, min: 0 }) unitPrice: number;
}
const QuoteLineSchema = SchemaFactory.createForClass(QuoteLine);

/** Every version of a quote is a separate document; old versions are kept. */
@Schema({ timestamps: true })
export class Quote {
  @Prop({ type: SchemaTypes.ObjectId, ref: 'Deal', required: true }) deal: Types.ObjectId;
  @Prop({ required: true, min: 1 }) version: number;
  @Prop({ type: [QuoteLineSchema], default: [] }) lines: QuoteLine[];
  @Prop({ required: true, min: 0 }) total: number;
  @Prop({ type: String, enum: QUOTE_STATUSES, default: 'draft' }) status: QuoteStatus;
  @Prop({ type: Date, default: null }) sentAt: Date | null;
  @Prop({ default: false }) imported: boolean;
}
export type QuoteDocument = HydratedDocument<Quote>;
export const QuoteSchema = SchemaFactory.createForClass(Quote);
QuoteSchema.index({ deal: 1, version: 1 }, { unique: true });
