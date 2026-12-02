import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, SchemaTypes, Types } from 'mongoose';

/** Manual types (written by a salesperson) and automatic ones (logged by the app). */
export const ACTIVITY_TYPES = ['note', 'call', 'visit', 'email', 'stage', 'quote', 'task', 'contract', 'transfer'] as const;
export type ActivityType = (typeof ACTIVITY_TYPES)[number];
export const MANUAL_ACTIVITY_TYPES: ActivityType[] = ['note', 'call', 'visit', 'email'];

/** One line in a customer's timeline: everything that was discussed or happened, in one place. */
@Schema({ timestamps: true })
export class Activity {
  @Prop({ type: SchemaTypes.ObjectId, ref: 'Company', required: true }) company: Types.ObjectId;
  @Prop({ type: SchemaTypes.ObjectId, ref: 'Deal', default: null }) deal: Types.ObjectId | null;
  @Prop({ type: String, enum: ACTIVITY_TYPES, required: true }) type: ActivityType;
  /** Shown to users, so in Dutch. */
  @Prop({ required: true }) text: string;
  @Prop({ type: SchemaTypes.ObjectId, ref: 'User', default: null }) author: Types.ObjectId | null;
  @Prop({ type: Date, default: Date.now }) date: Date;
}
export type ActivityDocument = HydratedDocument<Activity>;
export const ActivitySchema = SchemaFactory.createForClass(Activity);
ActivitySchema.index({ company: 1, date: -1 });
ActivitySchema.index({ deal: 1, date: -1 });
