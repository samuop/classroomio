/**
 * Lo que contesta el servidor, en español.
 *
 * ── Por qué acá ──────────────────────────────────────────────────────────────
 *
 * La API y la librería de ingreso escriben sus errores en inglés: unos 600 textos
 * distintos en mil lugares. Traducirlos allá sería perseguirlos uno por uno, y el
 * próximo volvería a salir en inglés. El panel los recibe por un solo lugar
 * (`BaseApi`), así que se resuelve ahí:
 *
 *  1. lo que una persona puede provocar y tiene arreglo, con su texto propio;
 *  2. el resto, por familia («Failed to update …» → no se guardaron los cambios);
 *  3. lo que no se reconoce, con un mensaje general. NUNCA se muestra en inglés.
 *
 * El original queda en la consola y en la auditoría, que es donde sirve.
 *
 * `mensaje-en-espanol.test.ts` lee el código de la API y comprueba que ningún
 * mensaje llegue en inglés.
 */

const SIN_CUPO_DE_IA = 'Se terminó el cupo de inteligencia artificial de este mes.';
const GENERAL = 'No se pudo completar. Probá de nuevo en unos minutos.';
const SIN_CONEXION = 'No pudimos conectarnos. Revisá tu conexión y probá de nuevo.';
const SIN_PERMISO = 'No tenés permiso para hacer esto.';
const SESION_VENCIDA = 'Tu sesión venció. Volvé a ingresar.';
const MUCHOS_INTENTOS = 'Hiciste muchos intentos seguidos. Esperá un minuto y probá de nuevo.';
const DATO_INVALIDO = 'Falta un dato o alguno no es válido. Revisá lo que cargaste.';
const YA_NO_ESTA = 'No lo encontramos. Puede que lo hayan eliminado: recargá la página.';

/** Los códigos de la librería de ingreso (Better Auth) y algunos propios. */
const POR_CODIGO: Record<string, string> = {
  INVALID_EMAIL_OR_PASSWORD: 'El correo o la contraseña no son correctos.',
  INVALID_EMAIL: 'El correo no es válido.',
  INVALID_PASSWORD: 'La contraseña no es correcta.',
  PASSWORD_TOO_SHORT: 'La contraseña es muy corta.',
  PASSWORD_TOO_LONG: 'La contraseña es muy larga.',
  USER_ALREADY_EXISTS: 'Ya hay una cuenta con ese correo.',
  USER_ALREADY_EXISTS_USE_ANOTHER_EMAIL: 'Ya hay una cuenta con ese correo.',
  USER_NOT_FOUND: 'No hay ninguna cuenta con ese correo.',
  INVALID_TOKEN: 'El enlace ya no sirve. Pedí uno nuevo.',
  TOKEN_EXPIRED: 'El enlace venció. Pedí uno nuevo.',
  EMAIL_NOT_VERIFIED: 'Falta verificar tu correo. Buscá el mensaje que te mandamos.',
  EMAIL_ALREADY_VERIFIED: 'Tu correo ya está verificado.',
  EMAIL_CAN_NOT_BE_UPDATED: 'El correo no se puede cambiar.',
  SESSION_EXPIRED: SESION_VENCIDA,
  SESSION_NOT_FRESH: 'Por seguridad, volvé a ingresar antes de hacer este cambio.',
  BANNED_USER: 'Tu cuenta está suspendida. Escribile a quien la administra.',
  INVITE_REQUIRED: 'Para crear una cuenta necesitás una invitación.',
  TOKEN_LIMIT_REACHED: SIN_CUPO_DE_IA,
  AI_CREDITS_EXHAUSTED: SIN_CUPO_DE_IA,
  POOL_EXHAUSTED: 'El asistente está en pausa. Probá más tarde.',
  AI_TUTOR_DISABLED: 'El asistente está apagado en esta empresa.',
  AI_NOT_CONFIGURED: 'El asistente todavía no está configurado en esta empresa.',
  AI_PROVIDER_NOT_CONFIGURED: 'El asistente todavía no está configurado en esta empresa.',
  NOT_COURSE_TEAM_MEMBER: 'Esto sólo lo puede hacer el equipo del curso.',
  LESSON_CONTENT_EMPTY: 'Esta lección todavía no tiene contenido.',
  UNSUPPORTED_FILE_TYPE: 'Ese tipo de archivo no se puede usar.',
  COURSE_GO_LIVE_BLOCKED: 'Al curso le falta algo para publicarse. Revisá la lista de lo que falta y probá de nuevo.'
};

/** Los que tienen un arreglo concreto, o los que un alumno puede ver. */
const EXACTOS: Record<string, string> = {
  // Ingreso
  'Invalid email or password': POR_CODIGO.INVALID_EMAIL_OR_PASSWORD,
  'Invalid password': POR_CODIGO.INVALID_PASSWORD,
  'Invalid token': POR_CODIGO.INVALID_TOKEN,
  'Signup is disabled for this organization':
    'El registro está cerrado. Pedile una invitación a quien administra la empresa.',
  'This organization requires an invitation to join': 'Para sumarte necesitás una invitación.',
  'This organization requires an invitation to sign up': POR_CODIGO.INVITE_REQUIRED,
  'Username already exists': 'Ese nombre de usuario ya está en uso.',

  // Invitaciones
  'This invite has been revoked': 'Esta invitación fue anulada. Pedí una nueva.',
  'This invite has expired': 'Esta invitación venció. Pedí una nueva.',
  'This invite link has expired': 'Esta invitación venció. Pedí una nueva.',
  'This invite has reached its usage limit': 'Esta invitación ya se usó todas las veces que se podía.',
  'This invite was already used. Please try another link.': 'Esta invitación ya se usó. Pedí una nueva.',
  'This invite is for a different email address': 'Esta invitación es para otro correo.',
  'This invite is restricted to a different email address': 'Esta invitación es para otro correo.',
  'This invite is linked to another account': 'Esta invitación es de otra cuenta.',
  'This invite is restricted to specific email domains': 'Esta invitación sólo sirve para correos de la empresa.',
  'This invite is not valid for student enrollment': 'Esta invitación no sirve para inscribirse como alumno.',
  'Invalid invite link': 'El enlace de la invitación no es válido.',
  'Invalid invite': 'La invitación no es válida.',
  'Invite is no longer available': 'Esta invitación ya no está disponible.',
  'Invite not found': 'No encontramos esa invitación.',
  'Invitation not found': 'No encontramos esa invitación.',
  'No invite was revoked': 'No había ninguna invitación para anular.',
  'Revoke the pending invitation before removing it': 'Anulá la invitación pendiente antes de quitarla.',
  'Invite expiry must be in the future': 'El vencimiento tiene que ser una fecha futura.',
  'Invalid invite expiry date': 'La fecha de vencimiento no es válida.',
  'Invite max uses must be between 1 and 1000': 'La cantidad de usos tiene que estar entre 1 y 1000.',
  'One or more allowed domains are invalid': 'Alguno de los dominios permitidos no es válido.',
  'Suspicious invite activity detected': MUCHOS_INTENTOS,
  'No valid emails provided': 'Ninguno de los correos es válido.',
  'Member has already joined': 'Esa persona ya se sumó.',
  'An audience member with this email already exists': 'Ya hay una persona con ese correo.',
  'Only pending audience members can be updated through this endpoint':
    'Sólo se puede cambiar a quien todavía no se sumó.',

  // Cursos y alumnos
  'This course is not accepting new students': 'Este curso no acepta alumnos nuevos.',
  'This course is not available for enrollment': 'Este curso no está disponible para inscribirse.',
  'This course is currently unavailable for enrollment.': 'Este curso no está disponible para inscribirse.',
  'Paid courses require an invite or payment': 'Para entrar a este curso hace falta una invitación o el pago.',
  'This content is locked': 'Este contenido todavía no está habilitado.',
  'This exercise allows only one submission': 'Este ejercicio se entrega una sola vez, y ya lo entregaste.',
  'This lesson was changed since you opened it': 'Alguien cambió esta lección mientras la editabas.',
  'Certificate download is not enabled for this course': 'Este curso no entrega certificado.',
  'Course completion requirements not met': 'Todavía te falta completar el curso para tener el certificado.',
  'User is not a member of this course': 'No estás inscripto en este curso.',
  'You must be a member of this course to perform this action': 'No estás inscripto en este curso.',
  'You can only view your own learner record': 'Sólo podés ver tu propio avance.',
  'You do not have permission to view this learner': SIN_PERMISO,
  'Slug is already in use in this course': 'Esa dirección ya se usa en este curso.',
  'Slug must be lowercase letters, numbers, and single dashes':
    'La dirección sólo puede tener minúsculas, números y guiones.',
  'Compliance courses require a certificate deadline before learners can be enrolled':
    'Antes de sumar alumnos, poné la fecha límite del certificado.',
  'Compliance course deadline is invalid': 'La fecha límite del curso no es válida.',
  'Course is not a compliance course': 'Este curso no es de cumplimiento obligatorio.',
  'Learner not found in this course': 'Esa persona no está en el curso.',
  'One or more learners were not found in this course': 'Alguna de esas personas no está en el curso.',
  'Course is already in this program': 'El curso ya está en este programa.',
  'Course not found in program': 'El curso no está en este programa.',
  'You are not a member of this program': 'No sos parte de este programa.',
  'You must be a member of this program to perform this action': 'No sos parte de este programa.',
  'User is not a member of this program': 'No sos parte de este programa.',
  'Public courses only support auto-gradable question types':
    'Un curso público sólo admite preguntas que se corrigen solas.',
  'No teacher found for this course': 'Este curso no tiene docente asignado.',
  'Only an admin of the destination organization can copy a course into it':
    'Para copiar un curso a otra empresa tenés que administrarla.',
  'One or more tags are invalid': 'Alguna de las etiquetas no es válida.',
  'Published drafts cannot be edited': 'Ese borrador ya se publicó y no se puede editar.',

  // Ejercicios: al guardarlos y al entregarlos
  'Options must have at least 2 items for RADIO/CHECKBOX questions': 'La pregunta necesita al menos dos opciones.',
  'Please mark an option as the correct answer': 'Marcá cuál es la respuesta correcta.',
  'True/False questions need both True and False options': 'La pregunta necesita las opciones Verdadero y Falso.',
  'Numeric questions need the correct answer in settings.correctValue, as a number':
    'Cargá la respuesta correcta, en números.',
  'Numeric questions take no options: the answer goes in settings.correctValue':
    'Una pregunta numérica no lleva opciones: cargá sólo la respuesta.',
  'Word bank questions need at least one ___ blank in the template':
    'El texto necesita al menos un espacio en blanco (___).',
  'Provide a correct answer for each blank': 'Cargá la respuesta de cada espacio en blanco.',
  'Set a correct star value from 1 up to the maximum number of stars':
    'Elegí cuántas estrellas es la respuesta correcta.',
  'Set a recording duration greater than 0 seconds': 'La duración de la grabación tiene que ser mayor que cero.',
  'Section title is required': 'La sección necesita un título.',
  'All active questions must be assigned to an exercise section':
    'Todas las preguntas tienen que estar en una sección.',
  'Recording is too short': 'La grabación es muy corta.',
  'Recording exceeds the configured duration': 'La grabación pasa la duración permitida.',
  'Video recording is unavailable': 'La grabación no está disponible.',

  // Archivos
  'Asset is still in use': 'Ese archivo todavía se usa en una lección.',
  'Invalid file type. Only JPEG, PNG, GIF, and WebP files are allowed.':
    'Sólo se pueden subir imágenes JPG, PNG, GIF o WebP.',
  'Invalid file extension. Only .jpg, .jpeg, .png, .gif, and .webp files are allowed.':
    'Sólo se pueden subir imágenes JPG, PNG, GIF o WebP.',
  'SVG files are not allowed for security reasons.': 'Por seguridad no se pueden subir archivos SVG.',
  'File type not allowed': 'Ese tipo de archivo no se puede subir.',
  'Transcription not configured': 'La transcripción no está disponible.',

  // Empresa
  'Only organization admins can perform this action': 'Sólo quien administra la empresa puede hacer esto.',
  'Only organization admins can update course tags': 'Sólo quien administra la empresa puede hacer esto.',
  'Organization name cannot start or end with a hyphen': 'El nombre no puede empezar ni terminar con un guion.',
  'Workspace name cannot start or end with a hyphen': 'El nombre no puede empezar ni terminar con un guion.',
  'Site name cannot start or end with a hyphen': 'La dirección no puede empezar ni terminar con un guion.',
  'Sitename already exists.': 'Esa dirección ya está en uso.',
  'Cannot delete the primary workspace': 'La empresa principal no se puede eliminar.',
  'The primary workspace always shows its own brand': 'La empresa principal siempre se muestra con su marca.',
  'Workspace is read-only while account is over plan limits':
    'La empresa está en sólo lectura porque la cuenta pasó los límites del plan.',
  'Monthly automation credits exhausted for this organization':
    'Se terminaron los créditos de automatización de este mes.',
  'That email cannot be customised': 'Ese correo no se puede editar.',
  'That email cannot be turned off': 'Ese correo no se puede apagar.',
  'Only custom subdomains are supported. Use a subdomain like courses.yourwebsite.com.':
    'Tiene que ser un subdominio, por ejemplo cursos.tuempresa.com.',
  'This organization has no custom domain to refresh': 'La empresa no tiene un dominio propio.',
  'This organization has no custom domain to remove': 'La empresa no tiene un dominio propio.',
  'At least one course or program must be selected': 'Elegí al menos un curso o un programa.',
  'At least one course is required': 'Elegí al menos un curso.',
  'At least one member must be provided': 'Elegí al menos una persona.',
  'Compliance settings are required for COMPLIANCE courses': 'Completá la configuración de cumplimiento del curso.',
  'Compliance settings are required when changing a course to COMPLIANCE':
    'Completá la configuración de cumplimiento del curso.',
  'Password is too weak': 'La contraseña es muy débil.',
  file_too_large: 'El archivo es demasiado pesado.',
  image_too_large: 'La imagen es demasiado pesada.',
  unsupported_file_type: 'Ese tipo de archivo no se puede usar.',
  unsupported_image_type: 'Ese tipo de imagen no se puede usar.',
  document_upload_requires_upgrade: 'Tu plan no permite subir documentos.'
};

/** Los que llevan un dato adentro: el dato se conserva. */
const CON_DATO: ReadonlyArray<[RegExp, (m: RegExpMatchArray) => string]> = [
  [/^Site name '(.+)' already exists$/, (m) => `La dirección «${m[1]}» ya está en uso.`],
  [/^(\S+@\S+) is already a member of this program$/, (m) => `${m[1]} ya está en este programa.`],
  [/^Invalid (?:recipient )?emails found: (.+)$/s, (m) => `Estos correos no son válidos: ${m[1]}`],
  [
    /^These emails belong to organization staff, not students: (.+)$/s,
    (m) => `Estos correos son del equipo, no de alumnos: ${m[1]}`
  ],
  [/^Workspace limit reached \((\d+)/, (m) => `Llegaste al límite de ${m[1]} empresas.`],
  [/^Correct answer for blank (\d+) is required$/, (m) => `Falta la respuesta del espacio en blanco ${m[1]}.`],
  [/^Recording duration cannot exceed (\d+) seconds$/, (m) => `La grabación no puede pasar los ${m[1]} segundos.`],
  [
    /^Remove or replace these non-auto-gradable questions before converting to Public: (.+)$/s,
    (m) => `Antes de hacer público el curso, quitá o cambiá estas preguntas, que no se corrigen solas: ${m[1]}`
  ],
  [/^Your plan allows up to (\d+) active MCP keys?$/, (m) => `Tu plan permite hasta ${m[1]} claves activas.`],
  [/^No user found with email '(.+?)'/, (m) => `No hay ninguna cuenta con el correo ${m[1]}.`],
  [/^Unsupported chat model: (.+)$/, (m) => `Ese modelo de IA no se puede usar: ${m[1]}`]
];

/** Por familia, en orden: el primero que coincide manda. */
const FAMILIAS: ReadonlyArray<[RegExp, string]> = [
  // Lo que contesta el proveedor de IA cuando no da abasto.
  [/overloaded|high demand/i, 'El asistente está con mucha demanda. Probá de nuevo en unos minutos.'],
  [/too many|rate limit/i, MUCHOS_INTENTOS],
  [/network|^failed to fetch$|load failed|timeout|timed out|aborted|request timeout/i, SIN_CONEXION],
  [/^unauthorized|authentication|session (expired|not)/i, SESION_VENCIDA],
  [
    /permission|^only |not a member|must be an? [\w ]*member|not authorized|not enrolled|(do|does) not have access|forbidden|not allowed|managed from the primary/i,
    SIN_PERMISO
  ],
  [/already (exists|in use|used|configured|in this|linked)/i, 'Ya existe uno igual.'],
  [/already running/i, 'Ya hay uno en marcha. Esperá a que termine.'],
  [/not found|does not belong|no longer|do(es)? not exist|does not match/i, YA_NO_ESTA],
  [
    /^failed to (create|add|assign|attach|import|enroll|publish|clone)/i,
    'No se pudo crear. Probá de nuevo en unos minutos.'
  ],
  [
    /^failed to (update|save|reorder|reset|set|waive|extend|promote|mark)/i,
    'No se pudieron guardar los cambios. Probá de nuevo en unos minutos.'
  ],
  [/^failed to (delete|remove|detach|revoke|cancel|archive)/i, 'No se pudo eliminar. Probá de nuevo en unos minutos.'],
  [
    /^failed to (fetch|get|load|list|search|resolve|verify|evaluate|render)/i,
    'No se pudo cargar la información. Recargá la página.'
  ],
  [/^failed to (submit|send|upload|invite|resend|export|generate|start)/i, GENERAL],
  [/plan\b.*(required|upgrade)|requires? .*plan/i, 'Tu plan no incluye esta función.'],
  [
    /^too (small|big)|\bexpected|^no .*(provided|to update)|required|missing|invalid|must (be|have|include|contain|provide)|provide |cannot be/i,
    DATO_INVALIDO
  ]
];

const EN_ESPANOL =
  /[áéíóúñ¿¡«»]|\b(el|la|los|las|de|del|que|una?|para|con|por|se|ya|tu|su|está|hay|sólo|esa?|esta?|más|podés|tenés|probá)\b/gi;
const EN_INGLES =
  /\b(the|is|are|was|to|of|and|or|not|this|that|with|from|your|you|failed|found|invalid|must|cannot|be|has|have|been|only|an|for|error|required|already|unknown|bad|request|server|internal|service|gateway|unavailable)\b/gi;

/** Ya está en español (la API también manda textos propios, y hay claves de `es.json`). */
function yaSirve(mensaje: string): boolean {
  if (/^[\w-]+(\.[\w-]+)+$/.test(mensaje)) return true;

  const espanol = mensaje.match(EN_ESPANOL)?.length ?? 0;

  return espanol > 0 && espanol >= (mensaje.match(EN_INGLES)?.length ?? 0);
}

/** El mensaje como se le puede mostrar a una persona: siempre en español. */
export function mensajeEnEspanol(mensaje: unknown, codigo?: string | null): string {
  const texto = typeof mensaje === 'string' ? mensaje.trim() : '';

  // Lo que la API ya escribió en español dice más que el texto de su código.
  if (texto && yaSirve(texto)) return texto;
  if (codigo && POR_CODIGO[codigo]) return POR_CODIGO[codigo];
  if (!texto) return GENERAL;
  if (EXACTOS[texto]) return EXACTOS[texto];

  for (const [patron, armar] of CON_DATO) {
    const coincide = texto.match(patron);
    if (coincide) return armar(coincide);
  }

  console.warn('Error del servidor:', texto, codigo ?? '');

  return FAMILIAS.find(([patron]) => patron.test(texto))?.[1] ?? GENERAL;
}

/** El cuerpo de un error de la API, con sus textos en español. Lo que no es texto (un `ZodError`) no se toca. */
export function errorEnEspanol<T>(cuerpo: T): T {
  if (typeof cuerpo === 'string') return mensajeEnEspanol(cuerpo) as T;
  if (typeof cuerpo !== 'object' || cuerpo === null) return cuerpo;

  const { error, message, code } = cuerpo as { error?: unknown; message?: unknown; code?: unknown };
  const codigo = typeof code === 'string' ? code : null;

  return {
    ...cuerpo,
    ...(typeof error === 'string' ? { error: mensajeEnEspanol(error, codigo) } : {}),
    ...(typeof message === 'string' ? { message: mensajeEnEspanol(message, codigo) } : {})
  };
}
