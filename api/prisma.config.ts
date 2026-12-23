import { defineConfig } from 'prisma/config';

export default defineConfig({
  schema: 'prisma/schema.prisma',
  migrations: { path: 'prisma/migrations' },
  // `prisma generate` runs in builds where there is no database yet.
  datasource: { url: process.env.DATABASE_URL ?? 'postgresql://unset' },
});
