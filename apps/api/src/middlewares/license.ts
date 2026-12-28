import type { Context, Next } from 'hono';

import type { LicenseFeatureId } from '@cio/utils/license';
import { isFeatureLicensed } from '@api/services/license';

/**
 * Middleware that returns 403 if the given feature is not available on this
 * installation (SSO, token-auth, etc.). See `services/license.ts`.
 */
export function requireLicense(feature: LicenseFeatureId | string) {
  return async (c: Context, next: Next) => {
    if (!isFeatureLicensed(feature)) {
      return c.json(
        {
          success: false,
          error: 'FEATURE_REQUIRES_LICENSE',
          message: `This feature is not available on this installation.`
        },
        403
      );
    }

    await next();
  };
}
