import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, SchemaTypes, Types } from 'mongoose';

@Schema({ _id: false })
export class Consent {
  /** true = yes, false = no, null = unknown (not filled in) */
  @Prop({ type: Boolean, default: null }) given: boolean | null;
  @Prop({ type: Date, default: null }) date: Date | null;
  @Prop({ default: '' }) source: string;
}
const ConsentSchema = SchemaFactory.createForClass(Consent);

export const MAILING_STATUSES = ['mailing', 'no-mailing'] as const;
export type MailingStatus = (typeof MAILING_STATUSES)[number];

@Schema({ timestamps: true })
export class Contact {
  @Prop({ type: SchemaTypes.ObjectId, ref: 'Company', required: true }) company: Types.ObjectId;
  @Prop({ required: true, trim: true }) firstName: string;
  @Prop({ trim: true, default: '' }) lastName: string;
  @Prop({ default: '' }) jobTitle: string;
  @Prop({ type: String, lowercase: true, trim: true, default: null }) email: string | null;
  @Prop({ type: String, default: null }) phone: string | null;
  @Prop({ type: ConsentSchema, default: () => ({}) }) consent: Consent;
  /** Derived: only 'mailing' with an e-mail address and an explicit yes. */
  @Prop({ type: String, enum: MAILING_STATUSES, default: 'no-mailing' }) mailingStatus: MailingStatus;
  @Prop({ default: false }) emailMissing: boolean;
  @Prop({ default: false }) anonymized: boolean;
  @Prop({ type: Date, default: null }) anonymizedAt: Date | null;
  @Prop({ type: String, default: null }) externalId: string | null;
}
export type ContactDocument = HydratedDocument<Contact>;
export const ContactSchema = SchemaFactory.createForClass(Contact);
ContactSchema.index({ company: 1 });

export function mailingStatusFor(email: string | null | undefined, given: boolean | null | undefined): MailingStatus {
  return email && given === true ? 'mailing' : 'no-mailing';
}
