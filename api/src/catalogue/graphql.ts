import { ApolloDriver, type ApolloDriverConfig } from '@nestjs/apollo';
import { GraphQLModule } from '@nestjs/graphql';
import DataLoader from 'dataloader';
import type { DynamicModule } from '@nestjs/common';
import { Catalogue } from './catalogue.js';
import { CatalogueModule } from './catalogue.module.js';
import { queryLimits } from './query-limits.js';
import type { GraphContext } from './resolvers.js';

export const graphqlModule = (): DynamicModule =>
  GraphQLModule.forRootAsync<ApolloDriverConfig>({
    driver: ApolloDriver,
    imports: [CatalogueModule],
    inject: [Catalogue],
    useFactory: (catalogue: Catalogue): Omit<ApolloDriverConfig, 'driver'> => ({
      path: '/api/graphql',
      autoSchemaFile: true,
      sortSchema: true,
      introspection: true, // the catalogue is public, and so is its shape
      playground: false,
      includeStacktraceInErrorResponses: false,
      plugins: [queryLimits],
      context: (): GraphContext => ({
        creators: new DataLoader(async (ids) => {
          const byId = new Map((await catalogue.creators(ids)).map((creator) => [creator.id, creator]));
          return ids.map((id) => byId.get(id) ?? new Error(`No creator ${id}`));
        }),
      }),
      formatError: (formatted, error) => {
        const safe = ['BAD_USER_INPUT', 'QUERY_TOO_BIG', 'GRAPHQL_VALIDATION_FAILED', 'GRAPHQL_PARSE_FAILED'];
        if (safe.includes(String(formatted.extensions?.code))) return formatted;
        console.error('GraphQL error', error);
        return { message: 'Something went wrong on our side.', extensions: { code: 'INTERNAL' } };
      },
    }),
  });
