import { getOrganizationById } from '@cio/db/queries/organization';

import { Hono } from '@api/utils/hono';
import { publicApiAuthMiddleware } from '@api/middlewares/public-api-auth';
import { automationKeyScopesMiddleware } from '@api/middlewares/automation-key-scopes';
import { handleError } from '@api/utils/errors';
import { describeRoute } from 'hono-openapi';

/**
 * The organization the API key belongs to. An integration that keeps one key per organization (the HR platform, one
 * per client company) learns from here which organization it is talking to: its id and its site name, to send people
 * straight into that organization (`/org/<siteName>`) instead of whichever one comes first in their list.
 */
export const v1OrganizationRouter = new Hono().get(
  '/',
  publicApiAuthMiddleware,
  automationKeyScopesMiddleware(['public_api:*']),
  describeRoute({
    description: 'The organization the API key belongs to',
    tags: ['Public API Organization'],
    responses: {
      200: {
        description: 'Organization returned successfully',
        content: {
          'application/json': {
            schema: {
              type: 'object' as const,
              properties: {
                success: { type: 'boolean' as const },
                // { id, name, siteName (string or null), parentOrganizationId (string or null) }
                data: { type: 'object' as const }
              },
              required: ['success', 'data']
            }
          }
        }
      },
      401: { description: 'Unauthorized' },
      403: { description: 'Forbidden' },
      404: { description: 'Organization not found' }
    }
  }),
  async (c) => {
    try {
      const org = await getOrganizationById(c.get('orgId')!);
      if (!org) return c.json({ success: false, error: 'Organization not found' }, 404);

      return c.json(
        {
          success: true,
          data: {
            id: org.id,
            name: org.name,
            siteName: org.siteName ?? null,
            parentOrganizationId: org.parentOrganizationId ?? null
          }
        },
        200
      );
    } catch (error) {
      return handleError(c, error, 'Failed to get organization');
    }
  }
);
