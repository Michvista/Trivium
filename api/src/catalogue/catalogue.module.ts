import { Module } from '@nestjs/common';
import { Catalogue } from './catalogue.js';
import { CatalogueResolver, ListingResolver } from './resolvers.js';

@Module({ providers: [Catalogue, CatalogueResolver, ListingResolver], exports: [Catalogue] })
export class CatalogueModule {}
