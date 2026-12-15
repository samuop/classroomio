/**
 * Why a sign-in from the HR platform (the RRHH_HANDOFF_* bridge) ended on the login page instead of inside.
 *
 * The HR platform sends `?entrada=<reason>` when it could not sign the person in directly, and the expired-code
 * redirect of the bridge sends `?entrada=vencida`. Only these known reasons show a message: nothing from the URL is
 * ever printed, so the parameter cannot be used to put text on the login page.
 */
const RRHH_ENTRY_NOTICES: Record<string, string> = {
  vencida: 'login.rrhh_entry.expired',
  'sin-cuenta': 'login.rrhh_entry.no_account',
  'no-habilitada': 'login.rrhh_entry.not_allowed',
  'correo-sin-confirmar': 'login.rrhh_entry.email_unconfirmed',
  'no-disponible': 'login.rrhh_entry.unavailable'
};

/** The translation key of the notice for that `entrada` value, or null for anything else. */
export function rrhhEntryNotice(entrada: string | null): string | null {
  return entrada !== null && Object.hasOwn(RRHH_ENTRY_NOTICES, entrada) ? RRHH_ENTRY_NOTICES[entrada] : null;
}
