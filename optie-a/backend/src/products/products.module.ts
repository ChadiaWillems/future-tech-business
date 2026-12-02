import { Body, ConflictException, Controller, Get, Module, NotFoundException, Param, Patch, Post } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { IsNotEmpty, IsNumber, IsOptional, IsString, Min } from 'class-validator';
import { Model } from 'mongoose';
import { Roles } from '../common/auth-user';
import { round2 } from '../common/constants';
import { ObjectIdPipe } from '../common/object-id.pipe';
import { Product } from '../schemas/product.schema';

class CreateProductDto {
  @IsString() @IsNotEmpty({ message: 'Geef een artikelnummer' }) sku: string;
  @IsString() @IsNotEmpty({ message: 'Geef een omschrijving' }) name: string;
  @IsNumber({}, { message: 'Geef een prijs' }) @Min(0, { message: 'Een prijs kan niet negatief zijn' }) price: number;
}

class UpdateProductDto {
  @IsOptional() @IsString() @IsNotEmpty({ message: 'Geef een omschrijving' }) name?: string;
  @IsOptional() @IsNumber({}, { message: 'Geef een prijs' }) @Min(0, { message: 'Een prijs kan niet negatief zijn' }) price?: number;
}

/** The product catalogue: everyone can see it, only the admin changes it. */
@Controller('products')
export class ProductsController {
  constructor(@InjectModel(Product.name) private readonly products: Model<Product>) {}

  @Get()
  list() {
    return this.products.find().sort({ sku: 1 }).lean();
  }

  @Post()
  @Roles('admin')
  async create(@Body() dto: CreateProductDto) {
    const sku = dto.sku.trim().toUpperCase();
    if (await this.products.exists({ sku })) throw new ConflictException(`Artikelnummer ${sku} bestaat al.`);
    return this.products.create({ sku, name: dto.name.trim(), price: round2(dto.price) });
  }

  /** A price change applies to new quotes; existing quotes keep their price. */
  @Patch(':id')
  @Roles('admin')
  async update(@Param('id', ObjectIdPipe) id: string, @Body() dto: UpdateProductDto) {
    const product = await this.products.findById(id);
    if (!product) throw new NotFoundException('Product niet gevonden');
    if (dto.name) product.name = dto.name.trim();
    if (dto.price !== undefined) product.price = round2(dto.price);
    return product.save();
  }
}

@Module({ controllers: [ProductsController] })
export class ProductsModule {}
