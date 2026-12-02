import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument } from 'mongoose';
import { ROLES, Role } from '../common/constants';

@Schema({ timestamps: true })
export class User {
  @Prop({ required: true }) name: string;
  @Prop({ required: true, unique: true, lowercase: true, trim: true }) email: string;
  /** bcrypt hash, never the password itself; not selected by default */
  @Prop({ required: true, select: false }) password: string;
  @Prop({ type: String, required: true, enum: ROLES }) role: Role;
  /** Deactivated users can no longer log in; their data is kept. */
  @Prop({ default: true }) active: boolean;
}
export type UserDocument = HydratedDocument<User>;
export const UserSchema = SchemaFactory.createForClass(User);
