import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, SchemaTypes, Types } from 'mongoose';
import { OUTCOMES, Outcome, TASK_TYPES, TaskType } from '../common/constants';

@Schema({ timestamps: true })
export class Task {
  /** Linked to a deal (quote, lead…) or only to a company (e.g. a contract or a custom task). */
  @Prop({ type: SchemaTypes.ObjectId, ref: 'Deal', default: null }) deal: Types.ObjectId | null;
  @Prop({ type: SchemaTypes.ObjectId, ref: 'Company', default: null }) company: Types.ObjectId | null;
  @Prop({ type: SchemaTypes.ObjectId, ref: 'Contract', default: null }) contract: Types.ObjectId | null;
  @Prop({ type: String, enum: TASK_TYPES, default: 'custom' }) type: TaskType;
  /** Shown to users, so in Dutch (e.g. "Klant opvolgen"). */
  @Prop({ required: true }) description: string;
  @Prop({ type: Date, required: true }) dueDate: Date;
  @Prop({ default: false }) completed: boolean;
  @Prop({ type: Date, default: null }) completedAt: Date | null;
  /** What the follow-up resulted in (filled in when completing). */
  @Prop({ type: String, enum: [...OUTCOMES, 'superseded', null], default: null }) outcome: Outcome | 'superseded' | null;
  @Prop({ type: String, default: '' }) note: string;
  @Prop({ type: SchemaTypes.ObjectId, ref: 'User', default: null }) assignee: Types.ObjectId | null;
}
export type TaskDocument = HydratedDocument<Task>;
export const TaskSchema = SchemaFactory.createForClass(Task);
TaskSchema.index({ assignee: 1, completed: 1, dueDate: 1 });
TaskSchema.index({ deal: 1, completed: 1 });
