/** Clave del navegador donde se recuerda solo el correo (nunca la contraseña) para precargarlo en el login. */
export const REMEMBERED_EMAIL_KEY = "bunker:remembered-email";

/**
 * Marca (no es un secreto, el valor es solo "1") que dice "este navegador tiene una sesión que se puede renovar".
 * Existe porque el token de renovación es httpOnly y viaja solo a /api/auth: ni el middleware ni la página pueden
 * verlo, y necesitan saber si vale la pena intentar renovar antes de mandar al usuario a iniciar sesión.
 */
export const SESSION_MARKER_COOKIE_NAME = "bunker_session_alive";
export const SESSION_MARKER_MAX_AGE = 60 * 60 * 24 * 30; // igual que la cookie de renovación, en segundos
