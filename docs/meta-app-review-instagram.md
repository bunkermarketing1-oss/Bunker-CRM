# Revisión de la app de Meta: acceso avanzado de Instagram

Objetivo: que cualquier persona que escriba a la cuenta de Instagram de un cliente aparezca en la Bandeja del CRM.
Hoy la app está en **acceso estándar**: Meta solo entrega mensajes de personas con rol en la app (confirmado: la cuenta
con rol llegó y las demás no). El acceso avanzado se pide en developers.facebook.com → tu app → **Revisión de la app**.

## Qué pedir (acceso avanzado)
- `instagram_manage_messages` (el que resuelve el problema)
- `instagram_basic`
- `pages_messaging`
- `pages_show_list`, `pages_manage_metadata`, `pages_read_engagement` (si piden justificarlos)

Antes de enviar: la **verificación del negocio** del portafolio (Información del negocio → Centro de seguridad) debe
estar completa; sin ella Meta rechaza el acceso avanzado. Política de privacidad, términos y eliminación de datos ya
están publicados en bunkervip.com.

## Texto de justificación (copiar y pegar, en inglés)
Bunker CRM is a customer-service and sales inbox used by Bunker Creative Agency and its client businesses. Each
business connects its Instagram professional account and Facebook Page through Facebook Login. The app uses
`instagram_manage_messages` to receive the direct messages that customers send to the business's Instagram account and
to let the business's team reply from the inbox, within the 24-hour messaging window. Messages are only displayed to
the team members of the business that owns the account; data of one business is never shown to another.
`instagram_basic` is used to show the account's name and the customer's username and profile picture next to each
conversation. Without these permissions customers' messages would not reach the business team and customers would
go unanswered.

## Guion del video (2–3 minutos, con voz o subtítulos en inglés)
1. Mostrar el inicio de sesión en bunkervip.com y entrar a una marca.
2. **Conexiones → Vincular canal → Meta**: aceptar los permisos en la ventana de Facebook (que se vea el permiso de mensajes de Instagram).
3. Desde otro teléfono, con una cuenta de Instagram cualquiera, enviar un mensaje a la cuenta conectada.
4. Mostrar el mensaje apareciendo en **Bandeja de Entrada → Instagram Direct**.
5. Responder desde el CRM y mostrar la respuesta llegando al teléfono.
6. Mostrar la página de eliminación de datos (bunkervip.com/eliminacion-de-datos).

## Instrucciones para el revisor
Usar el usuario "Meta App Reviewer" que ya existe en el CRM y entrar a la marca Bunker Creative Agency. Importante:
ese usuario tiene rol ADMIN (acceso completo): cambiarle la contraseña después de la revisión, o desactivarlo.
