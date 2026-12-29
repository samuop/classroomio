import dayjs from 'dayjs';
import relativeTime from 'dayjs/plugin/relativeTime';
import utc from 'dayjs/plugin/utc';
import timezone from 'dayjs/plugin/timezone';
import 'dayjs/locale/es';
import { IDIOMA } from '@cio/utils/constants';

dayjs.extend(relativeTime);
dayjs.extend(utc);
dayjs.extend(timezone);

/**
 * Todo se GUARDA en UTC y se MUESTRA en hora argentina.
 *
 * Fijo, no la zona del navegador: la fecha de un vencimiento o de una
 * inscripción es un hecho de la operación, no del lugar desde donde se mira.
 * Un administrador viajando —o un render del servidor, que corre en UTC— vería
 * el día anterior en cualquier cosa de la madrugada, y no hay forma de notarlo
 * en la pantalla.
 */
export const DISPLAY_TIMEZONE = 'America/Argentina/Buenos_Aires';

// Para todo dayjs: sin esto cae en inglés. Ver `IDIOMA`.
dayjs.locale(IDIOMA);

/** «hace un día», con el `fromNow()` de dayjs. */
export const calDateDiff = (date: string | number | Date): string => {
  return dayjs(date).fromNow();
};

/**
 * Fecha para mostrar: "17 de ago de 2026", en hora argentina.
 *
 * Devuelve cadena vacía para lo vacío o inválido en lugar de "Invalid Date",
 * que es lo que aparece cuando una fila no tiene fecha y nadie lo previó.
 */
export const formatDisplayDate = (date: string | number | Date | null | undefined): string => {
  if (!date) return '';

  const parsed = dayjs(date);
  if (!parsed.isValid()) return '';

  return parsed.tz(DISPLAY_TIMEZONE).format('D [de] MMM [de] YYYY');
};

/**
 * Un instante que el servidor manda sin zona, leído como UTC.
 *
 * Las columnas `timestamp` sin zona —la del historial de versiones, por
 * ejemplo— llegan como "2026-09-29 18:51:23.123456", sin «Z» ni
 * desplazamiento. `new Date` toma ese texto como hora LOCAL: en Argentina el
 * instante quedaba 3 horas corrido y la lista mostraba la hora UTC como si
 * fuera la de acá.
 */
export const instanteDelServidor = (valor: string | number | Date): Date => {
  if (typeof valor !== 'string') return new Date(valor);

  const texto = valor.trim();
  if (/(?:Z|[+-]\d{2}:?\d{2})$/i.test(texto)) return new Date(texto);

  // Milisegundos y no microsegundos: más de tres decimales no es ISO.
  return new Date(`${texto.replace(' ', 'T').replace(/(\.\d{3})\d+$/, '$1')}Z`);
};

/** «martes 29 de diciembre»: el día de hoy, en el saludo. */
export const formatLongDay = (date: string | number | Date): string =>
  dayjs(date).tz(DISPLAY_TIMEZONE).format('dddd D [de] MMMM');

/** Igual que `formatDisplayDate`, con la hora: donde el momento del día importa. */
export const formatDisplayDateTime = (date: string | number | Date | null | undefined): string => {
  if (!date) return '';

  const parsed = dayjs(date);
  if (!parsed.isValid()) return '';

  return parsed.tz(DISPLAY_TIMEZONE).format('D [de] MMM [de] YYYY, HH:mm');
};

/**
 * La hora de un mensaje del chat, como en un chat del celular: «15:49» si es de
 * hoy, «ayer 15:49», y con la fecha si es de antes («10 dic 15:49»; con el año,
 * si es de otro). En hora argentina, como todo lo que se muestra.
 *
 * `ayer` arma el texto de ayer en el idioma de la interfaz. Vacío si `at` no es
 * una fecha.
 */
export const formatChatMessageTime = (
  at: string | number | Date | null | undefined,
  ayer: (hora: string) => string,
  ahora: Date = new Date()
): string => {
  if (!at) return '';

  const parsed = dayjs(at);
  if (!parsed.isValid()) return '';

  const local = parsed.tz(DISPLAY_TIMEZONE);
  const hoy = dayjs(ahora).tz(DISPLAY_TIMEZONE);
  const hora = local.format('HH:mm');
  // Se compara el día ya pasado a hora argentina: `isSame` con zona compara en la del sistema.
  const dia = (fecha: dayjs.Dayjs) => fecha.format('YYYY-MM-DD');

  if (dia(local) === dia(hoy)) return hora;
  if (dia(local) === dia(hoy.subtract(1, 'day'))) return ayer(hora);

  // Sin el punto que algunos idiomas le ponen al mes corto («dic.»): al lado de la hora sobra.
  const fecha = local.format(local.year() === hoy.year() ? 'D MMM' : 'D MMM YYYY').replace('.', '');

  return `${fecha} ${hora}`;
};

/** La fecha entera de un mensaje, para el lector de pantalla y al pasar el mouse. */
export const formatChatMessageFullDate = (at: string | number | Date | null | undefined): string => {
  if (!at) return '';

  const parsed = dayjs(at);
  if (!parsed.isValid()) return '';

  return parsed.tz(DISPLAY_TIMEZONE).format('dddd D [de] MMMM [de] YYYY, HH:mm');
};

export const getGreeting = () => {
  const date = new Date();
  const hours = date.getHours();
  return hours < 12
    ? 'dashboard.morning_heading'
    : hours < 18
      ? 'dashboard.afternoon_heading'
      : 'dashboard.evening_heading';
};
