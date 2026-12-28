/**
 * Feature identifiers the original project sells as Enterprise. Whether they are
 * on is decided by the API itself (apps/api/src/services/license.ts).
 */
export const LICENSE_FEATURE = {
  SSO: 'sso',
  TOKEN_AUTH: 'token-auth',
  CUSTOM_DOMAIN: 'custom-domain',
  CUSTOM_BRANDING: 'custom-branding'
} as const;

export type LicenseFeatureId = (typeof LICENSE_FEATURE)[keyof typeof LICENSE_FEATURE];

/** All known license feature IDs for validation */
export const LICENSE_FEATURE_IDS = Object.keys(LICENSE_FEATURE).map(
  (key) => LICENSE_FEATURE[key as keyof typeof LICENSE_FEATURE]
) as readonly LicenseFeatureId[];
