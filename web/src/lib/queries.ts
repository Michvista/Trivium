const CARD = 'id title coverUrl price { amount currency } creator { id displayName }';
const PAGE_INFO = 'pageInfo { hasNextPage endCursor }';

export const PRODUCTS = `query($filter: ProductFilter, $sort: ProductSort, $after: String) {
  products(filter: $filter, sort: $sort, first: 24, after: $after) { items { ${CARD} category } ${PAGE_INFO} }
}`;
export const PACKS = `query($filter: RecipeFilter, $sort: ProductSort, $after: String) {
  recipePacks(filter: $filter, sort: $sort, first: 24, after: $after) { items { ${CARD} cuisine recipeCount } ${PAGE_INFO} }
}`;
export const SEARCH = `query($query: String!) {
  search(query: $query, first: 40) {
    ... on ProductType { ${CARD} category }
    ... on RecipePackType { ${CARD} cuisine recipeCount }
  }
}`;
export const HOME = `{
  products(first: 10) { items { ${CARD} category } }
  recipePacks(first: 4) { items { ${CARD} cuisine recipeCount } }
}`;
export const CUISINE_COUNTS = '{ cuisines { name packs } }';
export const PRODUCT = `query($id: ID!) {
  product(id: $id) { ${CARD} category description region tags }
  recipePack(id: $id) { cuisine mealTypes diets recipeCount sample { title serves minutes ingredients steps } }
}`;
export const CREATOR = `query($id: ID!) {
  creator(id: $id) { id displayName bio }
  products(filter: { creatorId: $id }, first: 48) { items { ${CARD} category } }
}`;
