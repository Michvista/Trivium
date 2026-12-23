import { defineEnvVars } from '@sveltejs/kit/env';

export const variables = defineEnvVars({
  API_URL: {
    description: 'Where the API is, as seen from this server.',
    schema: (value) => new URL(value || 'http://localhost:4000').origin,
  },
});
