# Auditoría del CRM — diciembre 2026

Qué se revisó, qué se corrigió y qué queda pendiente. Fecha de corte: 8 de diciembre de 2026.

## Corregido
- **Notas de citas que se borraban:** el modal de detalle no cargaba las notas guardadas y al guardar las vaciaba.
- **Formulario de nueva cita:** conservaba datos de la cita anterior; ahora empieza limpio.
- **Sesión que expiraba a la hora:** ahora se renueva sola (`/api/auth/refresh`, cookie `bunker_refresh`).
- **Webhook de TikTok abierto:** exige secreto (`TIKTOK_WEBHOOK_SECRET`) y ya no asigna leads a una cuenta ajena.
- **Bandeja sin sesión:** el middleware ahora la protege.
- **Errores internos al navegador:** 35 respuestas devolvían el texto crudo del error (tablas, columnas); ahora pasan por `publicErrorMessage`.
- **Cabeceras HTTP de seguridad:** HSTS, nosniff, X-Frame-Options (salvo `/citas`), Referrer-Policy, Permissions-Policy.
- **Optimizador de imágenes apagado:** Next 14 tiene fallos graves (RCE y DoS) sin parche en esa versión.
- **Contraseña mínima de usuarios creados desde el CRM:** de 6 a 8 caracteres.
- **Aislamiento por marca:** bandeja, conexiones y cambio de marca ya no muestran datos de otra marca.
- **Instagram:** duplicados de mensajes por webhook + sincronización; diagnóstico por marca en Conexiones.
- **Permisos de vendedor:** solo ve lo operativo; empresa, pipeline y campañas son del dueño/manager (menú, páginas y API).

## Pendiente (requiere decisión o trabajo planeado)
1. **Next.js 14 → 15.5.x o superior.** `pnpm audit --prod` marca 3 críticas, 11 altas y 14 moderadas, todas de `next` (y `postcss`), sin parche en la línea 14. Es una migración mayor (React 19, `cookies()` y `params` asíncronos). Hacerla con una copia de pruebas, no en producción. Mitigado mientras tanto: optimizador de imágenes apagado.
2. **Instagram:** el acceso avanzado de `instagram_manage_messages` en Meta (revisión de la app).
3. **Rol de dueño/manager:** hoy ningún usuario de cliente lo tiene.
4. **Cuentas de Instagram sin marca:** 43 de 47 (decisión pendiente).
5. **Usuario "Meta App Reviewer" (ADMIN):** cambiar contraseña o desactivar tras la revisión de Meta.
6. **Cuentas publicitarias de Meta en estado "error":** Bunker Creative Agency y Gomez Western Wear Dallas.
7. **Leads sin marca:** 2.468 (de páginas de Facebook aún sin asignar).
8. **Citas dobles:** el CRM permite dos citas a la misma hora para el mismo vendedor; falta decidir si es error o es normal.
9. **~65 usos de `any`** en TypeScript (deuda heredada): se corrigen por archivo al tocarlos.
