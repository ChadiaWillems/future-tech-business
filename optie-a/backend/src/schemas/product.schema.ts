import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument } from 'mongoose';

@Schema({ timestamps: true })
export class Product {
  /** article number, e.g. ZW-BU-100 */
  @Prop({ required: true, unique: true, trim: true }) sku: string;
  @Prop({ required: true }) name: string;
  /** price excl. VAT */
  @Prop({ required: true, min: 0 }) price: number;
}
export type ProductDocument = HydratedDocument<Product>;
export const ProductSchema = SchemaFactory.createForClass(Product);
