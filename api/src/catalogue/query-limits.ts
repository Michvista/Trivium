import type { ApolloServerPlugin } from '@apollo/server';
import {
  type FragmentDefinitionNode,
  getNamedType,
  type GraphQLCompositeType,
  GraphQLError,
  type GraphQLField,
  type GraphQLSchema,
  isCompositeType,
  isInterfaceType,
  isListType,
  isObjectType,
  Kind,
  type OperationDefinitionNode,
  getNullableType,
  type SelectionSetNode,
} from 'graphql';

export const MAX_DEPTH = 6;
export const MAX_COST = 1_500;
/** For lists that don't take `first`, such as cuisines. */
const ASSUMED_LIST = 10;

interface Input {
  schema: GraphQLSchema;
  operation: OperationDefinitionNode;
  fragments: Record<string, FragmentDefinitionNode>;
  variables: Record<string, unknown>;
}

/**
 * Every field costs 1, and everything inside a list costs that times the page
 * size. Aliases count each time, which is how one request turns into a hundred.
 */
export function measure({ schema, operation, fragments, variables }: Input): { depth: number; cost: number } {
  let steps = 0;

  function walk(set: SelectionSetNode, parent: GraphQLCompositeType, inherited: number) {
    let depth = 0;
    let cost = 0;
    for (const selection of set.selections) {
      // Fragments that spread each other can grow without end. Stop reading early.
      if (++steps > 2_000) throw tooBig('This query has too many fields.');
      if (selection.kind === Kind.FIELD) {
        const name = selection.name.value;
        const field: GraphQLField<unknown, unknown> | undefined =
          isObjectType(parent) || isInterfaceType(parent) ? parent.getFields()[name] : undefined;
        const type = field && getNamedType(field.type);
        const first = selection.arguments?.find((argument) => argument.name.value === 'first')?.value;
        const fallback = field?.args.find((argument) => argument.name === 'first')?.defaultValue as number | undefined;
        const asked =
          first?.kind === Kind.INT
            ? Number(first.value)
            : first?.kind === Kind.VARIABLE
              ? Number(variables[first.name.value] ?? fallback)
              : fallback;
        const isList = field ? isListType(getNullableType(field.type)) : false;
        // `products(first: 20) { items { … } }`: the size is on the page, the list is one level down.
        const size = asked !== undefined ? Math.max(1, asked) : isList ? (inherited > 1 ? inherited : ASSUMED_LIST) : 1;
        const passesDown = asked !== undefined && !isList;

        cost += 1;
        depth = Math.max(depth, 1);
        if (selection.selectionSet && type && isCompositeType(type)) {
          const inner = walk(selection.selectionSet, type, passesDown ? size : 1);
          cost += passesDown ? inner.cost : inner.cost * size;
          depth = Math.max(depth, 1 + inner.depth);
        }
      } else {
        const fragment = selection.kind === Kind.FRAGMENT_SPREAD ? fragments[selection.name.value]! : selection;
        const type = fragment.typeCondition ? schema.getType(fragment.typeCondition.name.value) : parent;
        const inner = walk(fragment.selectionSet, type as GraphQLCompositeType, inherited);
        cost += inner.cost;
        depth = Math.max(depth, inner.depth);
      }
    }
    return { depth, cost };
  }

  const root = schema.getRootType(operation.operation);
  return root ? walk(operation.selectionSet, root, 1) : { depth: 0, cost: 0 };
}

const tooBig = (message: string) => new GraphQLError(message, { extensions: { code: 'QUERY_TOO_BIG', http: { status: 400 } } });

/** Refuses a query before any resolver runs. */
export const queryLimits: ApolloServerPlugin = {
  async requestDidStart() {
    return {
      async didResolveOperation({ schema, document, operation, request }) {
        if (!operation) return;
        // Introspection reads the schema, not the database, and is deep by nature.
        const selections = operation.selectionSet.selections;
        if (selections.every((s) => s.kind === Kind.FIELD && s.name.value.startsWith('__'))) return;

        const fragments = Object.fromEntries(
          document.definitions.flatMap((node) => (node.kind === Kind.FRAGMENT_DEFINITION ? [[node.name.value, node]] : [])),
        );
        const { depth, cost } = measure({ schema, operation, fragments, variables: request.variables ?? {} });
        if (depth > MAX_DEPTH) throw tooBig(`This query is ${depth} levels deep. The limit is ${MAX_DEPTH}.`);
        if (cost > MAX_COST) throw tooBig(`This query costs ${cost}. The limit is ${MAX_COST}. Ask for fewer items or fields.`);
      },
    };
  },
};
