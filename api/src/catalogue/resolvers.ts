import { Args, Context, ID, Int, Parent, Query, ResolveField, Resolver } from '@nestjs/graphql';
import type DataLoader from 'dataloader';
import type { Creator } from '../generated/client.js';
import { Catalogue } from './catalogue.js';
import {
  CreatorType,
  CuisineCount,
  Listing,
  ProductFilter,
  ProductPage,
  ProductSort,
  ProductType,
  RecipeFilter,
  RecipePackPage,
  RecipePackType,
  SearchResult,
} from './types.js';

/** Built fresh for every request, so nothing cached for one person reaches another. */
export interface GraphContext {
  creators: DataLoader<string, Creator>;
}

const First = () => Args('first', { type: () => Int, defaultValue: 20 });
const After = () => Args('after', { type: () => String, nullable: true });
const Sort = () => Args('sort', { type: () => ProductSort, defaultValue: ProductSort.NEWEST });

@Resolver(() => ProductType)
export class CatalogueResolver {
  constructor(private readonly catalogue: Catalogue) {}

  @Query(() => ProductType, { nullable: true })
  product(@Args('id', { type: () => ID }) id: string) {
    return this.catalogue.product(id);
  }

  @Query(() => ProductPage)
  products(
    @Args('filter', { nullable: true }) filter: ProductFilter,
    @Sort() sort: ProductSort,
    @First() first: number,
    @After() after?: string,
  ) {
    return this.catalogue.products(filter ?? {}, { sort, first, after });
  }

  @Query(() => RecipePackType, { nullable: true })
  recipePack(@Args('id', { type: () => ID }) id: string) {
    return this.catalogue.recipePack(id);
  }

  @Query(() => RecipePackPage)
  recipePacks(
    @Args('filter', { nullable: true }) filter: RecipeFilter,
    @Sort() sort: ProductSort,
    @First() first: number,
    @After() after?: string,
  ) {
    return this.catalogue.recipePacks(filter ?? {}, { sort, first, after });
  }

  @Query(() => [CuisineCount])
  cuisines() {
    return this.catalogue.cuisines();
  }

  @Query(() => [SearchResult], { description: 'Accents are optional: "efo" finds "ẹ̀fọ́".' })
  search(@Args('query') query: string, @First() first: number) {
    return this.catalogue.search(query, first);
  }

  @Query(() => CreatorType, { nullable: true })
  creator(@Args('id', { type: () => ID }) id: string) {
    return this.catalogue.creator(id);
  }
}

@Resolver(() => Listing)
export class ListingResolver {
  /** Asks for one creator. The loader turns a page full of these into one query. */
  @ResolveField(() => CreatorType)
  creator(@Parent() listing: Listing, @Context() { creators }: GraphContext) {
    return creators.load(listing.creatorId);
  }
}
