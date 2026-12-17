import { IsOptional, IsString, IsInt, Min, IsBoolean, IsNumber, IsIn } from 'class-validator';

export class CatalogQueryDto {
  @IsOptional() @IsString()
  q?: string;

  @IsOptional() @IsString()
  categoryId?: string;

  @IsOptional() @IsString()
  shopId?: string;

  @IsOptional() @IsString()
  neighborhood?: string;

  @IsOptional() @IsString()
  region?: string;

  @IsOptional() @IsString()
  shopCategoryId?: string;

  @IsOptional() @IsNumber() @Min(0)
  minPrice?: number;

  @IsOptional() @IsNumber() @Min(0)
  maxPrice?: number;

  @IsOptional() @IsIn(['recommended', 'newest', 'name', 'price_asc', 'price_desc'])
  sort?: 'recommended' | 'newest' | 'name' | 'price_asc' | 'price_desc';

  @IsOptional() @IsInt() @Min(1)
  page?: number = 1;

  @IsOptional() @IsInt() @Min(1)
  pageSize?: number = 20;

  @IsOptional() @IsBoolean()
  inStockOnly?: boolean = false;
}
