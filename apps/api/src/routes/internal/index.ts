import { Hono } from '@api/utils/hono';
import { internalAccountRouter } from './account';
import { internalAnalyticsRouter } from './analytics';
import { internalComplianceRouter } from './compliance';
import { internalRrhhRouter } from './rrhh';

export const internalRouter = new Hono()
  .route('/compliance', internalComplianceRouter)
  .route('/rrhh', internalRrhhRouter)
  .route('/analytics', internalAnalyticsRouter)
  .route('/account', internalAccountRouter);
