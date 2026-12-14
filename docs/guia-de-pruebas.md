# Guía para probar olú

Recorrido por todo el sistema, en local, sin enviar nada real. Cada paso dice
qué hacer y qué debería pasar. Marca ✅ o anota lo que no te cuadre.

**Antes de empezar**

- olú corriendo en <http://localhost:3000> (en el navegador del panel de
  Claude o en el tuyo).
- Usuarios de prueba: los de la tabla *Usuarios de la semilla* del README,
  todos con la misma clave. Para ver lo que ve cada rol, conviene tener una
  ventana normal y otra de incógnito con usuarios distintos.
- Si algo queda muy desordenado, se puede volver a los datos iniciales con
  `npx prisma migrate reset` (borra todo lo local y carga la semilla otra vez).

---

## 1. Entrar y cuenta

| # | Haz esto | Debería pasar |
|---|---|---|
| 1.1 | Entra con el usuario de Gerencia | Llegas a Inicio de una de tus empresas |
| 1.2 | Cambia de empresa con el selector de la barra izquierda | Cambian el nombre, el menú y todos los datos |
| 1.3 | Sal y entra con una clave mala 9 veces | Al noveno intento: "Demasiados intentos…" |
| 1.4 | "¿Olvidaste tu contraseña?" con tu correo | Dice que te envió un enlace; en local el correo aparece en la consola del servidor |
| 1.5 | Abre ese enlace y pon una clave nueva dos veces | "Listo"; la sesión que tenías abierta en otra ventana se cierra |
| 1.6 | Vuelve a abrir el mismo enlace | "El enlace ya no sirve" |

## 2. Inicio

| # | Haz esto | Debería pasar |
|---|---|---|
| 2.1 | Mira Inicio como Gerencia | Contactos, oportunidades abiertas, tus tareas, pronóstico y ganado del mes de toda la empresa |
| 2.2 | Entra como un asesor | Los números son solo de lo suyo |

## 3. Contactos

| # | Haz esto | Debería pasar |
|---|---|---|
| 3.1 | Crea un contacto con nombre, correo, teléfono, etiquetas y origen | Aparece en la lista y abre su ficha |
| 3.2 | Llena los campos personalizados de la ficha | Se guardan; los marcados como sensibles solo los ve quien tiene el permiso |
| 3.3 | Busca por nombre, correo, teléfono o etiqueta | Lo encuentra |
| 3.4 | En la ficha: deja una nota, una llamada y una tarea | Aparecen en el historial; la tarea también en Tareas |
| 3.5 | Entra como un asesor | Solo ve sus contactos; el coach ve los de su equipo |
| 3.6 | Borra un contacto (como Gerencia) | Desaparece; un asesor no tiene el botón |
| 3.7 | *Importar*: sube un CSV de Excel con nombre, correo, teléfono y una fila con correo malo; pon una etiqueta para todos | *Revisar* cuenta nuevos, completados y filas con problemas; al importar aparecen con la etiqueta |
| 3.8 | Importa otra vez el mismo archivo | No se duplica nadie: salen como "se completan" |
| 3.9 | En *Importaciones anteriores*, pulsa *Deshacer* | Pide confirmar y borra los que creó |
| 3.10 | Abre *Filtrar*, elige una etiqueta y un responsable; guarda como lista "Para todo el equipo" | Aparece como pestaña; otro usuario también la ve |
| 3.11 | Marca varios contactos y usa *Agregar etiqueta* / *Cambiar responsable*; prueba *Elegir los N* | Se aplica a todos; el asesor no ve la opción *Eliminar* |
| 3.12 | *Exportar* con un filtro activo y ábrelo en Excel | Acentos bien, columnas separadas, solo los del filtro |
| 3.13 | Crea dos contactos con el mismo correo y entra a *Duplicados* | Aparecen juntos; al fusionar queda uno con el historial de ambos |
| 3.14 | En una campaña, elige una *Lista guardada* | "¿A quiénes llega?" cuenta los de la lista |

## 4. Oportunidades (embudo)

| # | Haz esto | Debería pasar |
|---|---|---|
| 4.1 | Abre Oportunidades | Tablero por etapas con el valor de cada columna |
| 4.2 | Crea una oportunidad para un contacto, con producto y valor | Aparece en la primera etapa |
| 4.3 | Arrástrala a otra etapa | Se mueve y cambian los totales |
| 4.4 | Llévala a "ganada" y otra a "perdida" | Salen del tablero abierto; la ganada suma en "Ganado este mes" |
| 4.5 | Cambia de embudo (si hay más de uno) | Tablero con sus propias etapas |

## 5. Conversaciones (bandeja unificada)

| # | Haz esto | Debería pasar |
|---|---|---|
| 5.1 | Configuración → Canales → Canal de prueba → "Simular un mensaje entrante" con un teléfono nuevo | Se crea el contacto, llega a Conversaciones sin leer y el menú muestra el número |
| 5.2 | Ábrela y responde | Tu respuesta queda en el hilo como enviada |
| 5.3 | Simula otro mensaje del mismo teléfono | Sigue en la misma conversación |
| 5.4 | Cierra la conversación | Sale de la bandeja abierta; se reabre si el cliente vuelve a escribir |
| 5.5 | En la ficha de un contacto, sección Conversaciones → "Escribir por" | Abre una conversación nueva con ese contacto |
| 5.6 | Configuración → Canales → Agregar canal → Facebook Messenger (o Instagram) con el id, el token de la página y el App Secret | Si el token no sirve, dice que Meta no lo aceptó; si sirve, muestra la URL del webhook y el token de verificación |
| 5.7 | Pega esos datos en Meta, suscribe la página a `messages` y escríbele a la página desde otra cuenta | Llega a Conversaciones con el nombre de quien escribe e ícono M (o IG) |
| 5.8 | Respóndele desde olú | Le llega en Messenger / Instagram; tu mensaje pasa a *Entregado* o *Leído* |
| 5.9 | Abre una conversación de Messenger de hace más de 24 h | Dice que Meta ya no deja responder (o «solo respuestas del equipo» si marcaste Human Agent) |
| 5.10 | Nueva campaña | Los canales de Messenger e Instagram no aparecen |

WhatsApp y correo reales necesitan una cuenta conectada (ver README →
*Conectar canales*).

## 6. Agenda y tareas

| # | Haz esto | Debería pasar |
|---|---|---|
| 6.1 | Agenda → agenda una cita para un contacto | Aparece en el día; el menú cuenta las citas de hoy |
| 6.2 | Muévela de hora | Cambia en la agenda |
| 6.3 | Tareas → marca una como hecha | Sale de pendientes; las vencidas se ven en rojo |

## 7. Captura: formularios, reservas y páginas

Estas direcciones son públicas: ábrelas en una ventana de incógnito.

| # | Haz esto | Debería pasar |
|---|---|---|
| 7.1 | <http://localhost:3000/f/financial-freedom/cotizacion-web> y llénalo | "Gracias"; en el CRM aparece el contacto con origen "Formulario: Cotización web" |
| 7.2 | Llena el formulario otra vez con el mismo correo | No duplica el contacto: actualiza el existente |
| 7.3 | <http://localhost:3000/r/financial-freedom/asesoria-inicial> y reserva | Solo ofrece horas libres; la cita aparece en la Agenda del asesor |
| 7.4 | <http://localhost:3000/p/financial-freedom/seguro-de-vida> | La página con su formulario |
| 7.5 | Captura → crea tu propio formulario y copia el código para incrustarlo | Te da el enlace y el `<iframe>` |
| 7.6 | Captura → Encuestas → *Nueva encuesta*; ponle nombre y crea el ejemplo | Queda con 4 preguntas y su enlace `/e/…` |
| 7.7 | En el editor, haz que la opción 1 de la pregunta 2 salte a la pregunta 1 | No hay cómo: solo ofrece preguntas más adelante o terminar |
| 7.8 | Abre el enlace y responde *Este mes* y *Más de $5.000*, salta las demás y deja tus datos | Muestra *¡Estás listo!*; el contacto se crea con la etiqueta *prospecto-caliente* y las respuestas en su historial |
| 7.9 | Vuelve a responder con *Solo estoy averiguando* y el mismo correo | No pregunta el presupuesto; muestra *Gracias por contarnos* y no se crea otro contacto |
| 7.10 | *Ver resultados* | 2 respuestas, puntaje promedio, reparto por opción, promedio y NPS de la escala |
| 7.11 | Automatización *Alguien responde una encuesta* desde 40 puntos que deje una nota; responde con 45 y con 0 | Solo la de 45 deja la nota |

## 7b. Agenda con Google Calendar y Outlook

En desarrollo arranca con `CALENDARIO_SIMULADO=1` (no habla con Google ni con Microsoft: todos los días hay algo ocupado de 12:00 a 13:00 hora de Ecuador). Con las apps de OAuth reales, usa tu propia cuenta.

| # | Haz esto | Debería pasar |
|---|---|---|
| 7b.1 | Agenda → *Mi calendario (Google / Outlook)* → *Conectar Google Calendar* | Vuelve con *Listo: Google Calendar (…) quedó conectado* y muestra la cuenta |
| 7b.2 | Captura → un calendario de reservas donde atiendas tú | Junto a tu nombre dice *· Google Calendar* |
| 7b.3 | Abre su enlace de reserva en incógnito | No ofrece las horas que tienes ocupadas en tu calendario (en simulado, las 12:00) |
| 7b.4 | Reserva una hora | La cita aparece en tu Google Calendar con el nombre del cliente y el enlace a la ficha |
| 7b.5 | En Agenda, *Mover* la cita | Cambia de hora allá también |
| 7b.6 | *Cancelar* la cita | Desaparece de tu calendario |
| 7b.7 | Quita la casilla *Lo que tengo ocupado allá…* y guarda | La reserva vuelve a ofrecer esas horas |
| 7b.8 | *Desconectar* | Pide confirmación; las citas ya copiadas se quedan allá |
| 7b.9 | En la cuenta de Google, quita el permiso a olú y reserva otra cita | *Mi calendario* dice *Hay que volver a conectar*; la reserva funciona igual |

## 8. Automatizaciones

| # | Haz esto | Debería pasar |
|---|---|---|
| 8.1 | Abre "Bienvenida al primer mensaje" (activa) | Ves sus pasos y los contactos que pasaron por ella |
| 8.2 | Simula un mensaje de un teléfono nuevo (paso 5.1) | Llega la respuesta automática en la conversación |
| 8.3 | Crea una desde una receta, actívala y provoca su disparador | Aparece una ejecución "En curso" o "Completada" |
| 8.4 | Una con "Esperar 1 minuto" | El paso siguiente corre solo después del minuto |
| 8.5 | Saca a un contacto de una ejecución en curso | Queda detenida |
| 8.6 | Crea una con disparador *Se le pone una etiqueta* ("prueba") y un paso *Si… / si no* "tiene correo": en *sí* agrega la etiqueta "con-correo"; en *si no*, "sin-correo" y *Terminar aquí*. Actívala y pon "prueba" en lote a un contacto con correo y a uno sin | Cada uno recibe su etiqueta; en la página se ve por qué rama fue |
| 8.7 | Crea un campo de contacto tipo fecha "Cumpleaños", pon la fecha de hoy a un contacto y una automatización *Llega una fecha del contacto* (el mismo día, hora pasada) | En 10 minutos como mucho arranca con ese contacto, una sola vez |
| 8.8 | *Una oportunidad lleva días en la misma etapa* con 1 día; deja una oportunidad quieta un día | Arranca con esa oportunidad (puede mover la oportunidad o crear una tarea) |
| 8.9 | *Llega un aviso de otra app*: guarda, activa, copia la dirección y desde Zapier/Make (o Postman) manda `{"nombre":"Ana","email":"ana@prueba.com"}` | Aparece Ana como contacto y la automatización corre; mandarlo otra vez no la duplica |
| 8.10 | Paso *Enviar a otra app* con una dirección de webhook.site o de Zapier | Llega el JSON del contacto con la cabecera X-Olu-Firma; una dirección como http://localhost no se acepta |

## 9. Campañas

| # | Haz esto | Debería pasar |
|---|---|---|
| 9.1 | Nueva campaña por el Canal de prueba, etiqueta "web", mensaje con `{{nombre}}` | Borrador; arriba dice "2 contactos" |
| 9.2 | Confirmar envío → Enviar ahora; espera y recarga | "Enviada", 2 de 2; en Conversaciones están los mensajes con el nombre de cada uno |
| 9.3 | Simula una respuesta de uno de ellos (paso 5.1) | La campaña cuenta 1 respuesta |
| 9.4 | Duplica, programa para mañana y "Detener envío" | Cancelada; nadie recibió nada |
| 9.5 | Campaña por WhatsApp con un nombre de plantilla inválido → Confirmar | Te dice qué está mal y no envía |
| 9.6 | Campañas → Correos con diseño → *Anuncio con botón*. Cambia colores, mira la vista en *Celular* y guarda sin poner el enlace del botón | Te dice "Bloque 3 (Botón): Falta el enlace del botón"; con el enlace, "Guardada" |
| 9.7 | *Enviarme una prueba* desde el diseño (necesita un canal de correo) | Te llega el correo con diseño y tu nombre en las variables |
| 9.8 | Campaña por correo con *Cómo se ve: Con diseño…*, sin texto ni asunto propios; confirma | Sale con el asunto del diseño; en la campaña enviada se ve el correo; el pie trae el enlace de baja |
| 9.9 | Automatización con *Enviar mensaje* por correo y un diseño; luego intenta eliminar ese diseño | El contacto recibe el correo con diseño; el diseño no se deja borrar y dice qué automatización lo usa |

## 9b. Reportes

| # | Haz esto | Debería pasar |
|---|---|---|
| 9b.1 | Abre *Reportes* como gerente y cambia entre 7 días, este mes y este año | Cambian números y gráficos; dice con qué fechas compara |
| 9b.2 | Gana una oportunidad y vuelve a *Reportes* (7 días) | Sube *Ganado*, la tasa de cierre y aparece el ciclo de venta; la persona responsable suma la venta en *Equipo* |
| 9b.3 | Entra como vendedor (alcance propio) | Solo ve sus números y su fila en *Equipo*; no ve campañas ni automatizaciones si no tiene esos permisos |
| 9b.4 | *Descargar CSV* y ábrelo en Excel | Se abre con acentos bien y una sección debajo de otra |

## 9c. Cotizaciones y cobros

| # | Haz esto | Debería pasar |
|---|---|---|
| 9c.1 | Configuración → Cobros → escribe datos de transferencia y guarda | Dice *Conectado* / *Visible en los cobros*. Una clave `pk_…` en Stripe da error |
| 9c.2 | Cotizaciones y cobros → Nueva cotización → elige un contacto, agrega un producto con IVA 15 % y una línea sin IVA | Subtotal, IVA y total cuadran al centavo |
| 9c.3 | Guarda y toca *Dejar lista para enviar*; abre el enlace en incógnito | El cliente ve la cotización sin iniciar sesión y puede aceptarla o rechazarla |
| 9c.4 | Acéptala | Queda *Aceptada*; en la ficha del contacto aparece en el historial |
| 9c.5 | *Crear cobro* → *Dejar listo para cobrar*; abre su enlace | Muestra lo que falta y los datos de transferencia |
| 9c.6 | Registra un pago menor al total, luego el resto | Pasa a *Pagado en parte* y luego *Pagado*; no deja registrar más de lo que falta |
| 9c.7 | Crea una automatización *Un cliente paga un cobro* con una nota y repite 9c.6 | La nota se crea solo al quedar pagado del todo |
| 9c.8 | Con una clave `sk_test_` de tu cuenta de Stripe: paga un cobro con la tarjeta 4242 4242 4242 4242 | Vuelve al enlace con *Recibimos tu pago* y el cobro queda pagado |
| 9c.9 | Reportes | Aparece *Cobrado* con lo pagado en el periodo |

## 9c-bis. Cobros recurrentes

| # | Haz esto | Debería pasar |
|---|---|---|
| 9cb.1 | Ficha de un contacto → *+ Cobro recurrente*; una línea de 40 con IVA 15 %, cada mes, primer cobro hoy, 12 cobros, canal de prueba | Guarda y muestra *Activo*, *el día N de cada mes*, *0 de 12 cobros* |
| 9cb.2 | Espera un minuto (o *Emitir el próximo ahora*) | Aparece CB-… *(1 de 12)* en *Cobros emitidos*; la conversación de prueba tiene el mensaje con el enlace; el próximo es el mes siguiente |
| 9cb.3 | Abre el enlace en incógnito | Dice *Cobro recurrente: el día N de cada mes* |
| 9cb.4 | Crea la automatización *Un cobro vence sin pagarse* con una tarea; espera a que venza el cobro (o pon *Días para pagar* en 0) | Al terminar el día llega el recordatorio por el canal, se crea la tarea y en la ficha aparece *Venció sin pagarse* |
| 9cb.5 | *Pausar* y luego *Reanudar* | En pausa no hay próximo; al reanudar salta los periodos que pasaron (no los cobra de golpe) |
| 9cb.6 | Con Stripe `sk_test_` y *Cobrar solo a la tarjeta*: paga el primero con 4242 4242 4242 4242 | El enlace avisa que la tarjeta queda guardada; el recurrente muestra *Visa •••• 4242*; el siguiente sale ya pagado |
| 9cb.7 | En el enlace del cliente, *Quitar mi tarjeta* | Desaparece la tarjeta; los próximos se mandan con enlace |
| 9cb.8 | *Cancelar el cobro recurrente* | Pide confirmación; no sale ninguno más |

## 9c-ter. Contratos con firma

| # | Haz esto | Debería pasar |
|---|---|---|
| 9ct.1 | Contratos → *Plantillas* → *Nueva plantilla*; ponle nombre y guarda el ejemplo | Aparece en la lista con *15 días* de plazo |
| 9ct.2 | Ficha de un contacto → *+ Contrato*; elige la plantilla y una oportunidad, *Crear borrador* | Abre el editor con el nombre y la fecha ya puestos; arriba avisa los datos de cotización que faltan |
| 9ct.3 | *Dejar listo para firmar* sin llenar esos datos | No deja: dice qué falta |
| 9ct.4 | Escribe los datos que faltaban, *Guardar y ver*, y *Dejar listo para firmar* | Pide confirmación; queda *Por firmar*, con fecha límite y el enlace |
| 9ct.5 | Abre el enlace en incógnito | Se ve el contrato; en *Seguimiento* dice que el cliente lo abrió (1 vez) |
| 9ct.6 | Toca *Firmar contrato* sin dibujar | Pide dibujar la firma |
| 9ct.7 | Dibuja con el dedo o el mouse, marca la casilla y firma | Dice *Firmaste el contrato*; abajo, la firma y el registro con fecha, IP y huella; en el equipo queda *Firmado*, en la ficha la línea de la firma y llega el correo al autor |
| 9ct.8 | Con una automatización *Un cliente firma un contrato* que mueva la oportunidad a ganada, firma otro | La oportunidad pasa a ganada |
| 9ct.9 | *Duplicar* → *Dejar listo* → en el enlace, *No quiero firmarlo* con un motivo | Queda *Rechazado* con el motivo; el enlace ya no deja firmar |
| 9ct.10 | En uno *Por firmar*, *Anular* | Pide confirmación; el enlace dice que se anuló |
| 9ct.11 | Desde una cotización enviada, *Hacer contrato* | El contrato sale con el total y el detalle de la cotización |

## 9c-quater. Reseñas

| # | Haz esto | Debería pasar |
|---|---|---|
| 9cq.1 | Reseñas → *Configuración*; pon `g.page/r/x` en el enlace y guarda | No deja: pide el enlace completo con https o el Place ID |
| 9cq.2 | Pon el enlace de reseñas de tu perfil de Google y guarda | Dice *Guardado.*; en Reseñas desaparece el aviso de que falta |
| 9cq.3 | Ficha de un contacto → *+ Pedir reseña*; elige *Solo crear el enlace* | Muestra el enlace; en la ficha aparece *Sin respuesta* |
| 9cq.4 | Vuelve a *Pedir reseña* al mismo contacto sin marcar nada | No deja: dice en cuántos días se puede; con *Pedir igual* sí |
| 9cq.5 | Abre el enlace en incógnito y toca 2 estrellas | Pregunta qué pasó y muestra, más pequeño, el enlace a Google |
| 9cq.6 | Escribe qué pasó y envía | Dice que el equipo se comunicará; en Tareas aparece *Atender a…* para hoy, asignada al responsable |
| 9cq.7 | En Reseñas → *Por atender*, *Marcar atendida* | Pasa a *Atendida por* tu nombre y el contador baja |
| 9cq.8 | Con otro enlace, toca 5 estrellas y *Publicar mi reseña en Google* | Abre tu perfil de Google; en Reseñas sube *Fueron a Google* |
| 9cq.9 | Crea la automatización desde la receta *Pedir reseña después de la cita* y agenda una cita con un canal de prueba | Tres horas después de la cita el contacto recibe el mensaje con su enlace |
| 9cq.10 | Automatización *Un cliente califica su experiencia* de 1 a 3 estrellas que cree una tarea al gerente; califica con 1 | Se crea la tarea; con 5 estrellas no |

## 9d. Asistente de IA

Necesita `ANTHROPIC_API_KEY` en el servidor (o `IA_SIMULADA=1` en desarrollo) y un plan con automatizaciones.

| # | Haz esto | Debería pasar |
|---|---|---|
| 9d.1 | Configuración → IA → escribe horarios y precios en *Lo que sabe*, la etiqueta `interesado: pregunta precios` y prueba «¿cuánto cuesta?» | Responde con lo escrito y dice *Pondría: interesado* |
| 9d.2 | Prueba «¿tienen financiamiento?» sin haberlo escrito | No inventa: dice que lo confirma con el equipo y *Pasaría la conversación al equipo* |
| 9d.3 | Enciéndela en *Solo sugiere*; en una conversación cuyo último mensaje es del cliente toca *Sugerir respuesta con IA* | La caja se llena; no se envía nada hasta que tocas Enviar |
| 9d.4 | Cámbiala a *Responde sola*; con un canal de prueba simula «hola, ¿precio?» | A los segundos aparece la respuesta marcada *Asistente de IA* y el contacto tiene la etiqueta |
| 9d.5 | Simula «quiero hablar con una persona» | Responde que alguien escribirá, la barra dice *IA en pausa* y corre la automatización *La IA pasa una conversación a una persona* |
| 9d.6 | Escribe tú en otra conversación donde responde la IA | Queda *IA en pausa: La tomó …*; ya no responde sola |
| 9d.7 | *Resumir en la ficha* | En la ficha del contacto aparece la nota *Resumen de la conversación (IA)* |
| 9d.8 | Configuración → IA | *Uso de este mes* cuenta lo anterior |

## 10. Productos, pólizas y comisiones (Financial Freedom)

| # | Haz esto | Debería pasar |
|---|---|---|
| 10.1 | Productos → abre uno y revisa su tabla de comisión por año | Porcentajes de los años 1 a 5 |
| 10.2 | Pólizas → Registrar póliza: elige cliente, producto, prima y fecha | El asesor se pone solo (el responsable del cliente); se calcula la comisión |
| 10.3 | Sube el PDF de una póliza | Se adjunta y se puede abrir |
| 10.4 | En una póliza → "Depósitos de la aseguradora" → Registrar depósito | En Comisiones y cartera sube lo depositado y baja lo pendiente |
| 10.5 | Entra como asesor | Ve sus pólizas, pero no las comisiones (no tiene ese permiso) |
| 10.6 | En una póliza → "Dar de baja" | Queda caída o anulada y deja de sumar cartera; "Volver a vigente" la recupera |

## 11. Configuración

| # | Haz esto | Debería pasar |
|---|---|---|
| 11.1 | Campos → agrega un campo a Contactos (lista, fecha, sensible…) | Aparece en la ficha de todos los contactos |
| 11.2 | Embudos → agrega una etapa y cambia su probabilidad | Se ve en el tablero y cambia el pronóstico |
| 11.3 | Roles → crea un rol con alcance "Solo lo suyo" y pocos permisos | — |
| 11.4 | Usuarios → agrega a alguien con ese rol y una clave inicial | Puede entrar con esa clave y solo ve lo que su rol permite |
| 11.5 | Módulos → apaga "Seguros" | Desaparecen Pólizas y Comisiones; al encenderlo vuelven con todo |

## 12. Venta de olú (planes, prueba y consola)

| # | Haz esto | Debería pasar |
|---|---|---|
| 12.1 | En incógnito: <http://localhost:3000/precios> → Pruébalo gratis | Creas una empresa nueva; entras con 14 días de prueba y el aviso de confirmar correo |
| 12.2 | En esa empresa, Plan y pago | Los 3 planes; pagar pide confirmar el correo (y Stripe configurado) |
| 12.3 | Con tu usuario: <http://localhost:3000/plataforma> | Lista de empresas; abre la nueva y pásala a Básico |
| 12.4 | En la empresa nueva | Automatizaciones, Campañas y Módulos dicen "no vienen en tu plan"; no deja invitar un 4.º usuario |
| 12.5 | En la consola, ponla "Suspendida" | La empresa solo puede ir a Plan y pago; sus formularios públicos dan 404 |
| 12.6 | Vuelve a ponerla en prueba o bórrala | — |

---

## Lo que tiene GoHighLevel y olú todavía no

olú ya cubre el corazón de GHL: contactos con campos propios, embudos,
bandeja unificada (WhatsApp y correo), calendarios de reserva, formularios y
páginas, automatizaciones, campañas, roles por empresa, multiempresa con
consola de plataforma y cobro por suscripción. Falta:

**Canales**
- SMS y llamadas (con Twilio u otro proveedor): marcar, grabar, buzón de voz.
- Mensajes de Google Business, y comentarios de Facebook e Instagram en la bandeja (hoy entran los mensajes directos).

**Constructores visuales**
- Sitios y embudos de venta con arrastrar y soltar (hoy las páginas son una plantilla simple).
- Correos con diseño: falta subir imágenes al propio olú (hoy van por dirección https) y bloques en columnas.
- Automatizaciones en un lienzo visual de arrastrar (hoy las ramas si / si no se arman como lista anidada).

**Ventas y cobros a clientes**
- Facturación electrónica (SRI u otros): olú no emite facturas tributarias, a propósito.
- Contratos con varios firmantes y firma de la empresa en el mismo documento (hoy firma solo el cliente).

**Marketing**
- Reseñas: leer y responder desde olú las reseñas publicadas en Google (requiere la API de Business Profile); hoy olú las pide y sigue las calificaciones.
- Planificador de redes sociales.

**Otros**
- Reportes a medida (elegir métricas y guardarlos) y envío programado por correo.
- Membresías y cursos.
- Marca blanca para agencias (dominio y logo propios por cliente) y "snapshots" para copiar una cuenta completa.
- App móvil.
- IA: generar contenido (correos, publicaciones), agentes de voz y asistentes por empresa con documentos subidos (hoy el conocimiento es texto escrito).
