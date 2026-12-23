import {
  createUnionType,
  Field,
  Float,
  ID,
  InputType,
  Int,
  InterfaceType,
  ObjectType,
  registerEnumType,
} from '@nestjs/graphql';
import { Category } from '../generated/client.js';

export enum ProductSort {
  NEWEST = 'NEWEST',
  PRICE_LOW = 'PRICE_LOW',
  PRICE_HIGH = 'PRICE_HIGH',
}
registerEnumType(Category, { name: 'Category' });
registerEnumType(ProductSort, { name: 'ProductSort' });

@ObjectType()
export class Price {
  @Field({ description: 'A decimal string, such as "5000.00". Never do float maths on it.' })
  amount!: string;
  @Field()
  currency!: string;
}

@ObjectType()
export class CreatorType {
  @Field(() => ID)
  id!: string;
  @Field()
  displayName!: string;
  @Field()
  bio!: string;
}

@InterfaceType({ description: 'Anything on sale.' })
export abstract class Listing {
  @Field(() => ID)
  id!: string;
  @Field()
  title!: string;
  @Field()
  description!: string;
  @Field(() => Price, { description: 'The web price, paid through Bachs.' })
  price!: Price;
  @Field(() => Int, { description: 'The Telegram price, paid in Stars.' })
  priceStars!: number;
  @Field(() => String, { nullable: true })
  region!: string | null;
  @Field(() => [String])
  tags!: string[];
  @Field()
  coverUrl!: string;
  @Field()
  createdAt!: Date;
  /** Not in the schema. The creator field loads from it. */
  creatorId!: string;
}

@ObjectType({ implements: () => [Listing] })
export class ProductType extends Listing {
  @Field(() => Category)
  category!: Category;
}

@ObjectType()
export class SampleRecipe {
  @Field()
  title!: string;
  @Field(() => Int)
  serves!: number;
  @Field(() => Int)
  minutes!: number;
  @Field(() => [String])
  ingredients!: string[];
  @Field(() => [String])
  steps!: string[];
}

@ObjectType({ implements: () => [Listing] })
export class RecipePackType extends Listing {
  @Field()
  cuisine!: string;
  @Field(() => [String])
  mealTypes!: string[];
  @Field(() => [String])
  diets!: string[];
  @Field(() => Int)
  recipeCount!: number;
  @Field(() => SampleRecipe, { description: 'One full recipe, free.' })
  sample!: SampleRecipe;
}

@ObjectType()
export class CuisineCount {
  @Field()
  name!: string;
  @Field(() => Int)
  packs!: number;
}

@ObjectType()
export class PageInfo {
  @Field()
  hasNextPage!: boolean;
  @Field(() => String, { nullable: true, description: 'Send this back as `after`.' })
  endCursor!: string | null;
}

@ObjectType()
export class ProductPage {
  @Field(() => [ProductType])
  items!: ProductType[];
  @Field(() => PageInfo)
  pageInfo!: PageInfo;
}

@ObjectType()
export class RecipePackPage {
  @Field(() => [RecipePackType])
  items!: RecipePackType[];
  @Field(() => PageInfo)
  pageInfo!: PageInfo;
}

@InputType()
export class ProductFilter {
  @Field(() => Category, { nullable: true })
  category?: Category | null;
  @Field(() => Float, { nullable: true, description: 'In whole naira.' })
  priceMin?: number | null;
  @Field(() => Float, { nullable: true, description: 'In whole naira.' })
  priceMax?: number | null;
  @Field(() => String, { nullable: true })
  region?: string | null;
  @Field(() => ID, { nullable: true })
  creatorId?: string | null;
}

@InputType()
export class RecipeFilter {
  @Field(() => String, { nullable: true })
  cuisine?: string | null;
  @Field(() => String, { nullable: true })
  mealType?: string | null;
  @Field(() => String, { nullable: true })
  diet?: string | null;
  @Field(() => Float, { nullable: true, description: 'In whole naira.' })
  priceMin?: number | null;
  @Field(() => Float, { nullable: true, description: 'In whole naira.' })
  priceMax?: number | null;
}

export const SearchResult = createUnionType({
  name: 'SearchResult',
  types: () => [ProductType, RecipePackType] as const,
  resolveType: (value: Listing) => ('cuisine' in value ? RecipePackType : ProductType),
});
