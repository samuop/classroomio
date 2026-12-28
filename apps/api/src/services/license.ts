import { env } from '@api/config/env';
import { LICENSE_FEATURE, type LicenseFeatureId } from '@cio/utils/license';

/**
 * Las funciones que el proyecto original reserva para su plan Enterprise (SSO,
 * token-auth…): en multiempresa están todas; con `PUBLIC_IS_SELFHOSTED=true`,
 * ninguna.
 *
 * Se decide acá, con la configuración propia. No hay clave de licencia ni se
 * consulta a un servidor de afuera.
 */
export function getLicensedFeatures(): LicenseFeatureId[] {
  return env.PUBLIC_IS_SELFHOSTED === 'true' ? [] : Object.values(LICENSE_FEATURE);
}

export function isFeatureLicensed(feature: LicenseFeatureId | string): boolean {
  return getLicensedFeatures().some((licensed) => licensed === feature);
}
