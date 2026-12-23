import 'reflect-metadata';

process.env.NODE_ENV = 'test';
process.env.TEST_DATABASE_URL ??= 'postgresql://dev:dev@localhost:5432/trivium_test';
