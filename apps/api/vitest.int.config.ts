import path from 'node:path';

import { defineConfig } from 'vitest/config';

import { INTEGRATION_TESTS, testAlias } from './vitest.shared';

/**
 * Tests de integración: los que necesitan un Postgres o un Redis de verdad.
 *
 * Se corren con `pnpm test:db` y NO entran en `pnpm test`, que tiene que seguir
 * pasando en una máquina sin Docker.
 *
 * Levantar los dos: `docker compose -f docker/docker-compose.yaml up -d postgres redis`
 * y `pnpm --filter @cio/db db:setup`. El `DATABASE_URL` sale de `apps/api/.env`,
 * que `@cio/db` carga solo con dotenv; Redis, de `REDIS_URL` o `localhost:6379`.
 */
export default defineConfig({
  resolve: {
    alias: {
      ...testAlias,
      // La API no depende de `postgres`: habla con la base a través de `@cio/db`.
      // Un test que necesita una conexión propia usa el mismo cliente que ese paquete.
      postgres: path.resolve(__dirname, '../../packages/db/node_modules/postgres')
    }
  },
  test: {
    globals: true,
    environment: 'node',
    include: [INTEGRATION_TESTS],
    // Una sola base compartida: en paralelo, dos archivos se pisarían las filas
    // y la purga de uno se llevaría lo que el otro estaba por leer.
    pool: 'forks',
    poolOptions: { forks: { singleFork: true } },
    testTimeout: 20000
  }
});
