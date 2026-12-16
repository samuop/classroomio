import { Hono } from '@api/utils/hono';
import { publicApiCors } from '@api/middlewares/cors';
import { v1AudienceRouter } from './audience';
import { v1CoursesRouter } from './courses';
import { v1OrganizationRouter } from './organization';
import { v1ProgramsRouter } from './programs';

export const v1Router = new Hono()
  .use('*', publicApiCors)
  .route('/audience', v1AudienceRouter)
  .route('/courses', v1CoursesRouter)
  .route('/organization', v1OrganizationRouter)
  .route('/programs', v1ProgramsRouter);
