# RadarEPP: plan de desarrollo

28 dic 2026

**RadarEPP se construye completo como un solo sistema en TypeScript, en un servidor de Lightsail con base de datos administrada, por unos $47 al mes.** Lo puede mantener una sola persona. El diseño ya está definido en la [demostración](https://claude.ai/artifact/A5PfgATv23T9XpsLjK8PVf) y en las [propuestas Reflectivo](https://claude.ai/artifact/77dg6JCc7Di4w9vgcQDUki).

## Decisiones tomadas

| Tema | Decisión |
| --- | --- |
| Tecnología | TypeScript para todo; Python solo cuando se entrene el modelo propio de equipo |
| Base de datos | PostgreSQL administrado por Lightsail, plan de $30 |
| Portería | Funciona sin internet desde la primera versión |
| Alcance | Todo de una vez, con contratistas, cámara y expediente médico; los dos últimos esperan la aprobación legal |
| Inducción | Con un enlace en el celular del usuario o en el del administrador |
| Entrada del administrador | Contraseña, con segundo paso opcional, o cuenta de Google o Microsoft |
| Avisos | Correo y notificaciones en el celular |
| Cobro | Por mes o por año, según los usuarios activos y el tipo de revisión. El precio se negocia con cada cuenta y la factura es manual |
| Código | Repositorio [gSoto23/radarepp](https://github.com/gSoto23/radarepp) en GitHub |
| Mantenimiento | Una persona, con Claude |
| Personas | El administrador maneja empleados de planta y contratistas, cada uno con sus requisitos |

## Alcance por rol

La aplicación es para el administrador de salud ocupacional. Los demás roles le alimentan datos o usan un resultado, y nadie ve más de lo que necesita.

| Rol | Cómo entra | Qué hace |
| --- | --- | --- |
| Administrador de la plataforma | Contraseña y segundo paso | Activa empresas y planes, aprueba el módulo médico por empresa. No ve datos médicos |
| Administrador de cuenta | Contraseña, con segundo paso opcional, Google o Microsoft | Personal, inducción, entregas, pedido, módulos, guardas y reportes |
| Guarda | El celular se conecta una vez con un código QR; después, un PIN corto | Escanea y ve si pasa. Nunca ve datos médicos |
| Usuario | Enlace personal que vence, sin cuenta | Hace su inducción y consulta o corrige sus datos |
| Contratista | Enlace que vence, sin cuenta | Sube sus pólizas, su planilla y la lista de su gente. No ve nada de la planta |

### Funciones

- **Personal:** empleados de planta y contratistas, carga desde Excel, foto, puesto, tallas y carné para imprimir o ver en el celular.
- **Inducción:** lecciones y examen que edita el administrador, con vigencia. Cada resultado guarda la versión exacta que se contestó.
- **Equipo:** matriz por puesto, vida útil, entrega con firma, avisos de vencimiento y pedido para copiar o enviar.
- **Portería:** escaneo con la cámara o con lector USB, Pasa o No pasa con el motivo, bitácora de ingresos y aviso al administrador.
- **Módulos opcionales, apagados al inicio:** pólizas y planilla de la CCSS para contratistas, revisión con cámara y expediente médico básico.
- **Reportes:** quien entró, entregas firmadas e inducciones, en PDF y Excel.

### Fuera de esta versión

Pago en línea, WhatsApp, torniquetes, aplicaciones de tienda y conexión directa con el INS o la CCSS.

## Empleados de planta y contratistas

El administrador administra dos tipos de personas. Al empleado de planta se le revisa la persona; al contratista, la persona y también su empresa.

|  | Empleado de planta | Contratista |
| --- | --- | --- |
| Depende de | La planta | Su empresa contratista |
| Lo registra | El administrador | Su empresa por enlace, o el administrador |
| Inducción | Sí | Sí, puede ser una distinta |
| Equipo de protección | La planta lo entrega con firma | Lo trae su empresa y el administrador lo verifica |
| Pólizas | No se piden en la portería | Riesgos del trabajo y responsabilidad civil |
| CCSS | No se pide en la portería | Patrono al día y persona en la planilla |
| Autorización | Mientras trabaje en la planta | Por fechas y áreas |

### La empresa contratista

Tiene su propia ficha: razón social, cédula jurídica, contacto, documentos, personas y trabajos autorizados.

1. El administrador crea la empresa y elige qué requisitos le exige.
2. La empresa recibe un enlace y sube documentos y personas.
3. El administrador aprueba o devuelve cada documento con el motivo.
4. El sistema avisa a los dos antes de cada vencimiento.
5. Si vence un documento exigido, nadie de esa empresa pasa. El administrador recibe un solo aviso, no uno por persona.

Una persona puede cambiar de contratista o trabajar para dos. Por eso la relación se guarda con fechas, y su inducción y su historial no se pierden.

## Arquitectura

Es un solo sistema dividido en módulos, no varios servicios sueltos. Así hay una sola cosa que publicar, vigilar y respaldar.

*Diagram: Un solo servidor atiende a todos y guarda los datos aparte (Arquitectura de la primera versión)*

Celular del guarda · Lista del día y regla de · ingreso, sin internet\
Administrador · Celular o computadora · Misma aplicación web\
Usuario y contratista · Enlace personal que vence, · sin cuenta\
Servidor Lightsail, Docker · Caddy · HTTPS y web instalable · API en NestJS · Permisos, reglas y módulos · Tareas programadas · Cobros, avisos y PDF\
PostgreSQL · Administrado y privado · Respaldo de 7 días\
Archivos privados · Fotos, firmas y PDF\
Avisos · Correo y notificaciones\
Cámara, opcional · Amazon; luego, modelo propio

La regla que decide quién pasa se escribe una sola vez y corre igual en el celular del guarda y en el servidor.

### Tecnología

| Pieza | Elección | Por qué |
| --- | --- | --- |
| Lenguaje | TypeScript estricto en Node.js 26 | Versión de [soporte extendido](https://nodejs.org/en/about/previous-releases) más nueva |
| Aplicación web | React con Vite, instalable en el celular | Una sola aplicación para guarda, administrador y trabajador |
| Sin internet | Service worker e IndexedDB | Lista del día y cola de ingresos en el celular |
| Servidor | NestJS sobre Express | Estructura conocida y documentada |
| Validación | Zod, compartido entre web y servidor | Los datos se validan con la misma definición |
| Datos | Drizzle, con migraciones en SQL | Consultas con tipos y SQL que se puede leer |
| Acceso | Better Auth | Contraseña, segundo paso, Google y Microsoft sin programarlos a mano |
| Tareas | Un reloj dentro del servidor, para los cobros | Hay un solo servidor. Con dos habría que pasarlo a la base, para que no corra dos veces |
| Pruebas | Vitest y Playwright | Reglas, permisos y recorridos completos |

La [conexión de Better Auth con NestJS](https://better-auth.com/docs/integrations/nestjs) la mantiene la comunidad, no el fabricante. Se prueba en la primera fase, antes de depender de ella.

### Módulos

Cuentas y acceso, personal, contratistas, inducción, equipo y entregas, portería, pedidos, imágenes, cámara, médico, avisos y reportes. Cada módulo es dueño de sus tablas y los demás lo usan solo por su interfaz pública.

### Reglas de código

- No se agrega una capa, una librería o una opción hasta que una función la necesite.
- Los controladores no tienen reglas de negocio; los servicios sí. No hay repositorios genéricos ni clases base.
- Toda dependencia nueva se justifica en el cambio que la agrega.
- El código va en inglés. La interfaz y los mensajes, en español de Costa Rica.

## Datos

Todas las empresas comparten una base, y la propia base impide que una vea datos de otra. Cada fila lleva su empresa y PostgreSQL filtra con seguridad por fila, aunque el código tenga un error.

| Grupo | Qué guarda |
| --- | --- |
| Cuentas y acceso | Cuenta (la empresa cliente), dirección propia, plan, módulos activos, usuarios, celulares de guardas |
| Personal | Persona, tipo (planta o contratista), puesto, tallas, foto, carné |
| Inducción | Curso, versión, intento, respuestas, vigencia |
| Equipo | Catálogo, matriz por puesto, entrega, firma, vencimiento, pedido |
| Portería | Escaneo, resultado, motivos, celular y hora |
| Módulos | Ficha médica en tablas separadas; resultado de la cámara, sin la foto |
| Bitácora | **No se hace.** Decisión de Gerardo, del 1 de enero de 2027. Hubiera guardado quién vio o cambió qué y cuándo, también las entradas del súper administrador. Hoy cada entrega, aprobación y corrección guarda solo el nombre de quien la hizo |
| Contratistas | Empresa, requisitos exigidos, documentos con vencimiento y aprobación, personas asignadas por fechas |

Las entregas y los exámenes no se modifican. Si hay un error, se registra una corrección y queda el original.

## Regla de ingreso

Una persona pasa si tiene la inducción vigente y todo el equipo de su puesto sin vencer. Al contratista se le suma que su empresa tenga al día los documentos exigidos y que su autorización cubra la fecha. Lo médico nunca cambia el resultado de la portería.

### Sin internet

1. El celular descarga la lista del día con lo mínimo: nombre, foto pequeña, equipo del puesto y fechas.
2. El guarda escanea y la regla corre en el celular.
3. El ingreso queda en cola y se envía al volver la señal, sin duplicarse.
4. Si la lista tiene más de 24 horas, la pantalla lo advierte y pide confirmar con el administrador.
5. Si el celular se pierde, el administrador lo desconecta y la lista se borra en su próxima conexión.

El carné lleva un código al azar, no la cédula ni el nombre. Si se pierde, se anula y se imprime otro. Un código copiado se detecta comparando la foto en pantalla.

## Imágenes

Las imágenes no son un problema de espacio si se reducen en el celular antes de enviarlas. Una planta con 400 personas ocupa unos 60 MB en fotos, y la lista sin internet del guarda pesa unos 3 MB.

| Imagen | Medida y formato | Peso | Cuánto se guarda |
| --- | --- | --- | --- |
| Foto de registro | 800 × 1000, JPEG | Unos 150 KB | Mientras la persona esté activa |
| Foto pequeña para la portería | 192 × 192, WebP | 7 KB | Hasta que cambie la lista |
| Foto al ingresar, para la cámara | 1080 × 1440, JPEG | Unos 250 KB | No se guarda: se descarta al responder |
| Firma | 600 × 200, PNG | Unos 10 KB | Con la entrega |
| Documento de contratista | PDF o JPEG, máximo 10 MB | Unos 500 KB | El plazo legal |

El peso de la foto pequeña se midió con un retrato de prueba; los demás son estimados y se confirman en la fase 2.

### Cuánto crece

Con 20 plantas de 400 personas serían unos 5 GB el primer año, y el plan de $3 trae 100 GB. La cámara enviaría unos 52 GB al mes al servidor, que incluye 3 TB de tráfico.

### Reglas

- **Reducir en el celular.** Una foto original de varios megas nunca sale del teléfono.
- **JPEG para comparar caras.** Amazon [solo acepta JPEG y PNG](https://docs.aws.amazon.com/rekognition/latest/APIReference/API_CompareFaces.html), y el iPhone [no puede crear WebP desde el navegador](https://caniuse.com/mdn-api_htmlcanvaselement_toblob_type_parameter_webp).
- **Limpiar en el servidor.** Cada archivo se vuelve a crear, sin ubicación ni datos ocultos, y se rechaza lo que no sea imagen o PDF.
- **Bajar solo lo que cambió.** El celular del guarda no vuelve a descargar fotos que ya tiene.
- **Cuidar la memoria.** El servidor procesa pocas imágenes a la vez y pone las demás en cola.
- **Revisar la calidad al registrar.** Una sola cara, de frente, con buena luz y sin casco ni lentes oscuros. Sin eso, la cámara falla después.

## Seguridad

La guía de verificación es OWASP ASVS, nivel 2.

| Riesgo | Control |
| --- | --- |
| Una empresa ve datos de otra | Filtro en la base, usuario de la aplicación sin permiso para saltarlo y una prueba automática por cada tabla |
| Roban una contraseña | Segundo paso opcional, límite de intentos, sesiones que se pueden cerrar a distancia |
| Se pierde el celular del guarda | Lista mínima, PIN, desconexión a distancia, sin datos médicos |
| Se filtra un enlace de inducción | Vence, sirve para una persona y no muestra otros datos |
| Ven datos médicos sin permiso | Tablas aparte, cifrado por campo, confirmación de identidad y registro de cada consulta |
| Atacan el servidor | Solo HTTPS abierto; el acceso de administración se abre únicamente al publicar |
| Se filtra una clave | Ninguna en el repositorio, revisión automática y cambio programado |
| Entra una dependencia dañina | Versiones fijas, revisión automática y actualizaciones con pruebas |

Las fotos y firmas son privadas. No tienen dirección propia: salen solo por una ruta que revisa quién las pide.

## Cumplimiento en Costa Rica

La cuenta es la responsable de los datos y RadarEPP los trata por encargo. Eso exige un contrato por escrito. **Sin construir al 31 de diciembre de 2026:** el procedimiento de incidentes y el borrado por plazo. Hacen falta antes de la primera empresa con datos reales. Los plazos salen de la [Ley 8968](https://www.archivonacional.go.cr/web/normativa/ley8968.docx) y de su [reglamento con la reforma de 2016](https://www.archivonacional.go.cr/web/normativa/reglamento37554.docx); el abogado los debe confirmar.

| Obligación | Cómo la cumple el sistema |
| --- | --- |
| Seguir solo las instrucciones del cliente y borrar al terminar (art. 31) | Contrato, exportación completa y borrado con constancia |
| Responder solicitudes de las personas en 5 días hábiles (arts. 7 y 18 a 26) | Listo: solicitudes desde el perfil o en papel, con fecha límite, constancia y copia en PDF |
| Informar un incidente en 5 días hábiles desde que ocurrió, a las personas y a la PRODHAB (arts. 38 y 39) | Procedimiento escrito, lista de afectados y texto listo |
| No conservar datos más de 10 años desde que termina su uso, salvo las excepciones de la norma (art. 11) | Plazo por tipo de dato y borrado automático |
| Protocolo, inventario y análisis de riesgos (arts. 32 y 36) | Documentos en el repositorio, al día con cada versión |

### Solicitudes sobre los datos

- La persona la hace en su perfil. Lo que llega en papel lo registra el administrador, que confirma haber visto la cédula o la autorización. Sirve también para quien no está en la lista, como un contacto de emergencia.
- Los 5 días van de lunes a viernes, sin contar el primero. Los feriados no se descuentan: la fecha puede salir antes de lo que manda la ley, nunca después.
- Se puede pedir más información una sola vez. Con la respuesta empiezan otros 5 días. El sistema no cierra sola una solicitud sin contestar: lo decide el administrador.
- La copia trae todo lo guardado sobre la persona y nada de otras: no dice quién entregó, corrigió o dejó pasar, ni muestra el contacto de emergencia. No incluye el registro de avisos que ya se mandaron por correo, que repite ingresos que sí aparecen, ni un pedido para unirse sin terminar, que solo tiene el nombre y la cédula y se borra a los 3 días.
- La persona la descarga desde su perfil solo cuando la planta respondió que sí.
- Lo pedido no se puede cambiar ni borrar. Solo se completa y se responde.
- El aviso por correo a los administradores no dice quién la hizo.

### Accidentes de trabajo

Sección propia en el menú, con los días que lleva la planta sin accidentes.

| Obligación | Cómo la cumple el sistema |
| --- | --- |
| Avisar al INS en 8 días hábiles desde que ocurrió ([Código de Trabajo](https://www.tse.go.cr/pdf/normativa/codigodetrabajo.pdf), arts. 214 y 221) | Fecha límite en Hoy hasta que se anota el aviso. Los feriados no se descuentan: la fecha puede salir antes, nunca después |
| Los datos del aviso (art. 222) | PDF en el orden del [formulario del INS](https://www.grupoins.com/media/qsclb1pi/1000648-aviso-accidente-o-enfermedad-edit.pdf), versión 09/2025, con lo que falta marcado. No es el formulario ni se manda solo |
| Averiguar cómo pasó (art. 214) | Actos, condiciones, causas y acciones con responsable y fecha |

- La cuenta empieza de nuevo con cada persona lesionada en el trabajo, también de un contratista. No la cortan los accidentes de trayecto ni los incidentes sin lesión. Cuando es distinta, se muestra también la cuenta de los que dejaron a alguien sin trabajar. Es una decisión del producto: no encontramos una norma del país que la defina.
- Los días sin trabajar no cuentan el del accidente, como pide la [resolución de la OIT de 1998](https://webapps.ilo.org/public/spanish/bureau/stat/download/res/occinj.pdf).
- Salario, cuenta bancaria, dirección y otros datos que solo pide el INS no se guardan: van de la pantalla al PDF.
- El informe para jefaturas no trae cédula, testigos ni detalle de la lesión. El expediente completo sí.
- El aviso de un contratista le toca a su empresa.
- Un accidente no se borra. Si se registró por error, se anula con el motivo y deja de contar.
- Bodega no ve esta sección.
- No lleva enfermedades del trabajo: Gerardo decidió que solo sean accidentes e incidentes.
- **Falta:** las tasas de frecuencia y gravedad, que necesitan las horas trabajadas.
- **No recibe datos reales hasta que el abogado responda la pregunta sobre la lesión.**

### Marca de la cuenta en los PDF

- En Ajustes, el administrador pone el logo y un color. Salen arriba en todos los reportes y en el afiche. Sin logo sale el nombre de la empresa.
- RadarEPP va solo en el pie, pequeño y gris. Decidido por Gerardo el 31 de diciembre de 2026: sin marca de agua.
- El logo se vuelve a dibujar sobre blanco, que es como se imprime. Uno blanco se rechaza porque no se vería.
- Los Excel no llevan logo.

### Cierre de cuenta

1. El cliente avisa por escrito que se va.
2. Un administrador de la cuenta, o el de la plataforma, descarga la copia en Ajustes, Copia de todos los datos, y se la entrega al cliente.
3. El administrador de la plataforma apaga la cuenta. Nadie más entra, y no se borra nada.
4. **Falta:** borrar con constancia. Espera los plazos del abogado.

| Tema | Decisión | Por qué |
| --- | --- | --- |
| Formato | Un ZIP con una hoja de Excel por tema, y aparte las firmas, fotos, documentos, videos y audios | Se abre sin RadarEPP |
| Qué trae | Todas las tablas de la cuenta. Una prueba falla si una tabla nueva no está en la copia ni dice por qué | Que nada quede afuera sin que se note |
| Qué no trae | PIN, contraseñas, enlaces y la lista de avisos ya mandados | Son llaves o datos internos |
| Quién | Los administradores con acceso a todo. Bodega no. Queda escrito quién la descargó y cuándo | Es la descarga con más datos personales del sistema |
| Dependencia | `yazl` 3.3.1 | Con videos la copia puede pasar de 4 GB, y `fflate`, que ya estaba, no escribe archivos ZIP de ese tamaño |

### Expediente médico

Se construye en la primera versión, con doble candado: el administrador lo habilita por empresa y el administrador lo enciende. **No recibe datos reales hasta que el abogado apruebe por escrito el permiso, el contrato y quién puede ver la ficha.** Guarda solo aptitud, restricciones, vencimiento del examen y contacto de emergencia.

### Preguntas para el abogado

- [ ] ¿Bastan la cédula y el PIN del perfil para comprobar la identidad de quien hace una solicitud (art. 15)? El PIN se crea y se cambia con solo la cédula.
- [ ] ¿Cuánto se guarda cada tipo de dato, y qué puede negarse a borrar la planta (arts. 11 y 26)?
- [ ] ¿Hay que inscribir la base ante PRODHAB, y quién la inscribe: el cliente o RadarEPP?
- [ ] ¿Basta el permiso escrito para la ficha médica, o debe manejarla un profesional de salud?
- [ ] ¿Qué valor tiene la firma hecha con el dedo en la entrega de equipo?
- [ ] ¿Guardar los datos en Estados Unidos exige una cláusula o un permiso adicional?
- [ ] ¿Con qué base y con qué resguardo puede la planta guardar la lesión de un accidente de trabajo, y por cuánto tiempo?
- [ ] ¿Qué condiciones tendría confirmar la cara del trabajador con la cámara?

## Servidores y costos

Todo queda en Virginia, Estados Unidos: Lightsail [no tiene región en México ni en Centroamérica](https://docs.aws.amazon.com/en_us/lightsail/latest/userguide/understanding-regions-and-availability-zones-in-amazon-lightsail.html).

| Recurso | Plan | Al mes |
| --- | --- | --- |
| Servidor | 2 GB de memoria, 2 procesadores, 60 GB | $12 |
| PostgreSQL administrado | 2 GB, 80 GB, cifrado. Stage usa el de $15: ver `docs/stage.md` | $30 |
| Archivos | 100 GB | $3 |
| Copias del servidor | Unos 40 GB, estimado | $2 |
| **Total** |  | **$47** |

Precios de [Lightsail](https://aws.amazon.com/lightsail/pricing/). No incluye el correo, que al volumen de los pilotos debería costar centavos, ni el plan de GitHub.

La cámara se cobra aparte: unos $2 por cada mil ingresos revisados, según los [ejemplos de precio de Amazon](https://aws.amazon.com/rekognition/pricing/). Una planta con 300 ingresos al día, 26 días al mes, costaría unos $16. El modelo propio de equipo sumaría un servidor de $24.

Lightsail ofrece hasta [PostgreSQL 16](https://docs.aws.amazon.com/lightsail/latest/userguide/amazon-lightsail-choosing-a-database.html) según su documentación; la versión exacta se confirma al crear la base.

### Probar sin un segundo servidor

Cada cambio corre completo en GitHub, con su propia base temporal, antes de publicarse. Para un cambio grande se crea un servidor temporal con datos inventados y se elimina al terminar.

### Respaldos

- **Base:** restauración a cualquier momento de los [últimos 7 días](https://docs.aws.amazon.com/en_us/lightsail/latest/userguide/amazon-lightsail-faq-databases.html).
- **Copia externa:** una por día, en otra cuenta de AWS, guardada 35 días. La base va cifrada con una clave nuestra; las fotos, firmas y documentos van con el cifrado propio de Amazon. Protege si se borra la base o se pierde la cuenta.
- **Prueba:** cada tres meses se restaura una copia y se anota cuánto tardó. La meta es volver en 2 horas.

Un solo servidor puede caer. La portería sigue trabajando con la lista guardada mientras se recupera.

### Cuándo crecer

| Señal | Cambio | Costo mensual |
| --- | --- | --- |
| Memoria sobre 75% una semana | Servidor de 4 GB | +$12 |
| Primer cliente que paga | Base con alta disponibilidad | +$30 |
| Un cliente exige disponibilidad por contrato | Segundo servidor y balanceador | +$30 a $42 |
| Más de lo que Lightsail da | Los mismos contenedores pasan a ECS y RDS | Se cotiza |

El servidor no guarda nada propio: sesiones, archivos y tareas viven fuera. Para sumar otro falta pasar a la base tres cosas que hoy viven en la memoria: el límite de caras por minuto, el de PIN equivocados por dirección y el reloj de los cobros.

## Repositorio

Un repositorio, `gSoto23/radarepp`, con todo lo necesario para levantar el sistema desde cero.

```
apps/web        aplicación instalable
apps/api        servidor y tareas programadas
packages/rules  regla de ingreso, sin dependencias
packages/schema definiciones de datos compartidas
infra           Docker, Caddy y recursos de AWS
docs            decisiones, seguridad, legal y operación
CLAUDE.md       reglas de trabajo para Claude
```

### Cada cambio

1. Se trabaja en una rama corta y se abre una solicitud de cambio.
2. GitHub revisa formato, tipos, pruebas, permisos entre empresas, claves expuestas y dependencias.
3. Si algo falla, no se publica.
4. Al aprobarlo, se crea la imagen y se publica con un clic.
5. Si la nueva versión no responde, vuelve sola la anterior.

Para publicar no se guarda una clave permanente: GitHub pide a AWS [un acceso temporal al servidor](https://docs.aws.amazon.com/lightsail/2016-11-28/api-reference/API_GetInstanceAccessDetails.md). El servidor lee los archivos privados [sin claves guardadas](https://docs.aws.amazon.com/lightsail/latest/userguide/amazon-lightsail-configuring-bucket-resource-access.html).

El repositorio es público por decisión de Gerardo, así que bloquear la rama principal no cuesta nada. **Todavía no está bloqueada.**

### Pruebas obligatorias

- Regla de ingreso: todas las combinaciones, con el mismo juego de casos en celular y servidor.
- Permisos: cada rol intenta entrar donde no debe.
- Recorrido completo: no pasa, inducción, entrega con firma, pasa.
- Portería sin internet y con sincronización repetida.

### Mantenimiento

| Frecuencia | Tarea |
| --- | --- |
| Continuo | Aviso al correo si el sistema cae, hay errores o falla un respaldo |
| Semanal | Revisar y aceptar actualizaciones que ya pasaron las pruebas |
| Mensual | Parches del servidor y revisión de costos |
| Trimestral | Restaurar un respaldo, cambiar claves y revisar accesos |

## Fases

**Al 30 de diciembre de 2026:** aprobadas de la 1 a la 6 y el perfil del usuario, publicadas en stage. La 7 es un prototipo de mesa. La 8 y la 9 no han empezado.

Se construye todo sin pausas entre fases, y cada una termina con algo que se puede usar y comprobar.

1. **Base.** Repositorio, pruebas automáticas, base de datos y acceso con segundo paso, todo en Docker. *Lista cuando* el sistema levanta completo con un comando, las pruebas corren en GitHub y una empresa no puede leer datos de otra.
2. **Personal y equipo.** Empleados de planta, foto de registro, carga desde Excel, puestos, carné, entrega con firma y vencimientos. *Lista cuando* se carga una planta inventada de 400 personas y se firma una entrega en el celular.
3. **Contratistas.** Ficha de la empresa, requisitos, documentos con aprobación, personas y enlace para la empresa. *Lista cuando* una póliza vencida detiene a toda su gente, y renovarla la habilita.
4. **Inducción.** Editor de lecciones y examen, enlace personal y vigencia. *Lista cuando* una persona la completa sola en su celular.
5. **Portería.** Escaneo, regla de ingreso, modo sin internet, celulares conectados y avisos. *Lista cuando* funciona en modo avión y sincroniza sin duplicar.
6. **Pedidos y reportes.** Reposición, pedido, PDF, Excel y panel del administrador. *Lista cuando* un administrador saca el historial de una persona o de un contratista sin ayuda.
   **Perfil del usuario**, antes de la fase 7. Se entra con la cédula y un PIN. Va por partes: la cédula como identificador; la entrada, los términos, el carné y la foto; pedir reemplazo de equipo; más cursos y cómo se asignan. *Lista cuando* una persona, sola en su celular, ve su carné, hace un curso y pide un reemplazo.
7. **Cámara.** Confirmar la cara y revisar casco y guantes, con voluntarios que firmen permiso. *Lista cuando* responde en menos de 3 segundos y se conoce su porcentaje de error.
8. **Expediente médico.** Ficha básica, bloqueada hasta la aprobación legal. *Lista cuando* se enciende y se apaga sin afectar la portería.
9. **Revisión y pilotos.** Prueba de seguridad, restauración de un respaldo, documentos legales y prueba con un guarda real, a dos metros y bajo el sol. *Lista cuando* entra la primera empresa con datos reales.

AWS se crea para el primer despliegue, y conviene hacerlo al cerrar la fase 5: la cámara del celular y el modo sin internet solo se comprueban bien en teléfonos reales y con HTTPS. El abogado trabaja en paralelo desde la fase 1.

## Riesgos

| Riesgo | Qué se hace |
| --- | --- |
| Construir todo sin una empresa que lo haya pedido | Mostrar la demostración a diez administradores mientras se programa. Si para el 29 de enero no hay pilotos, se revisa el alcance antes de la fase 7 |
| Datos médicos | Doble candado y aprobación escrita del abogado |
| Una sola persona mantiene todo | Pocas piezas, todo automatizado y guía de operación en el repositorio |
| Un error deja pasar a quien no debe | Regla única con todos los casos probados; el sistema informa y el guarda decide |
| Un solo servidor | Portería sin internet, copias externas y plan de crecimiento |
| La cámara se equivoca con una persona | El administrador elige si avisa o detiene, y el guarda siempre puede dejar pasar con su nombre |

## Cámara: el plus de venta

> Es la idea inicial. La reemplazan la «Fase 7: prototipo de la estación», más abajo, y `docs/estacion.md`.

Con una sola foto en la entrada, la cámara confirma que la persona es la del carné y revisa que lleve su equipo. Se vende como módulo aparte.

1. El guarda escanea el carné y corre la regla de ingreso de siempre.
2. Si pasa, toma una foto de cuerpo entero a unos dos metros.
3. El celular la reduce y la envía. El servidor compara la cara con la foto de registro y revisa el equipo del puesto.
4. La pantalla muestra Pasa, Revisar o Falta equipo. El guarda decide.
5. La foto se descarta. Queda el resultado, la hora y quién decidió.

### Qué puede revisar

| Revisión | Cómo | Desde |
| --- | --- | --- |
| Cara | Amazon la compara solo con la foto de esa persona | Fase 7 |
| Casco y guantes | Amazon [detecta cabeza y manos cubiertas](https://docs.aws.amazon.com/rekognition/latest/APIReference/API_DetectProtectiveEquipment.html), no que sean los correctos | Fase 7 |
| Chaleco, lentes y zapatos | Modelo propio en Python, entrenado con fotos autorizadas | Después de los pilotos |
| Tapones | No se distinguen bien en una foto | Los mira el guarda |

### Por qué así

- **Confirmar en vez de buscar.** El carné dice quién es, y la cámara compara una cara con una foto. Buscar entre todas se equivoca más y obliga a guardar un índice de caras.
- **Exigencia inicial de 95%.** Es el valor que usa Amazon en su [ejemplo de verificación de identidad](https://docs.aws.amazon.com/ai/responsible-ai/rekognition-face-matching/overview.html). Se ajusta con pruebas reales, con casco y lentes puestos.
- **Sin internet no hay cámara.** La portería sigue con el carné y el guarda compara la foto.
- **Las fotos no entrenan a Amazon.** Hay que activar la opción de exclusión en la cuenta de AWS antes de producción. En el prototipo se prueba sin ella, solo con quien esté de acuerdo.
- **Licencias revisadas.** Los modelos de caras de InsightFace [no permiten uso comercial sin licencia](https://raw.githubusercontent.com/deepinsight/insightface/HEAD/README.md). Para el equipo, algunas versiones de RF-DETR [sí lo permiten](https://roboflow.com/blog/apache-2-rf-detr-vs-agpl).
- **Legal.** PRODHAB trató los datos biométricos como sensibles en la [resolución 029-2026](https://iapp.org/news/a/datos-biom-tricos-y-autodeterminaci-n-informativa-en-la-resoluci-n-n-029-2026-rf-de-la-prodhab), según el análisis publicado. Con trabajadores reales entra solo con aprobación del abogado, permiso escrito y el carné como alternativa sin castigo.

## Para arrancar

El plan está aprobado, y el dominio, el abogado y el repositorio ya están. Falta esto:

- [ ] Abrir la sesión de código sobre el repositorio y pegar la instrucción de abajo
- [ ] Enviar al abogado las preguntas de la sección de cumplimiento
- [ ] Antes del primer despliegue: cuenta de AWS exclusiva, con segundo paso y alerta de gasto en $60

### Primera instrucción para la sesión de código

```
Desarrollá RadarEPP en este repositorio, según el plan aprobado:
https://claude.ai/artifact/25E3FCUJWbDPTKn4sPHUjk
Referencia de diseño y de flujos (HTML):
https://claude.ai/artifact/A5PfgATv23T9XpsLjK8PVf
Si no podés abrir los enlaces, pedime los archivos antes de escribir código.

Empezá por la fase 1:
1. CLAUDE.md, docs/plan.md con el plan completo y las decisiones técnicas.
2. Estructura del repositorio, Docker local y pruebas en GitHub Actions.
3. Base con seguridad por fila y prueba de separación entre empresas.
4. Acceso con contraseña, segundo paso, Google y Microsoft. Probá primero
   Better Auth con NestJS; si no sirve, proponeme otra opción.

Reglas:
- TypeScript estricto. Sin código, capas ni dependencias que la fase no pida.
- Código en inglés; interfaz en español de Costa Rica con vos, estilo La señal
  moderna, primero para celular.
- Ninguna clave en el repositorio. Solo datos inventados.
- Ramas cortas con solicitudes de cambio. No creés nada en AWS todavía.
- No usés logos ni material de terceros, ni digás que un curso está avalado.
- No mezclés este proyecto con ningún otro.

Terminá la fase cuando las pruebas pasen y se cumpla su condición de salida.
Mostrame el resultado y esperá mi aprobación para seguir con la fase 2.
```

## Decisiones técnicas

Se agregan al plan conforme se construye. El texto de arriba es la copia del plan aprobado el 28 de diciembre de 2026.

### Fase 1

| Tema | Decisión | Por qué |
| --- | --- | --- |
| Paquetes | npm workspaces | Ya viene con Node; no hace falta otra herramienta |
| TypeScript | 6.0 | `typescript-eslint` todavía no acepta la versión 7 |
| PostgreSQL | 16 en local y en GitHub | Es la versión más nueva que Lightsail documenta |
| Roles de la base | Dueño, solo para migraciones; `radarepp_app`, para datos de empresas; `radarepp_auth`, para acceso | La API no puede saltarse la seguridad por fila aunque el código tenga un error |
| Empresa activa | `set_config('app.company_id', …, true)` dentro de una transacción | Se borra sola al terminar y no pasa a la siguiente consulta de la misma conexión |
| Claves locales | `npm run up` las genera al azar en `.env` | Ninguna queda en el repositorio, que es público |
| Conexión de Better Auth con NestJS | El conector oficial de Better Auth para Node, sin el paquete de la comunidad | Se probaron los dos y funcionan. El oficial son dos líneas; el otro depende de partes internas de NestJS y trae permisos que aquí se resuelven distinto |
| Segundo paso | Opcional por decisión de Gerardo, el 28 de diciembre de 2026. A quien lo enciende, el servidor se lo exige en cada consulta | Tener el segundo paso encendido en la cuenta no prueba que esa sesión lo haya usado |
| Diseño | Reflectivo, elegido por Gerardo el 28 de diciembre de 2026 en las [propuestas](https://claude.ai/artifact/77dg6JCc7Di4w9vgcQDUki). Reemplaza el aspecto de La señal moderna y conserva sus cuatro señales | La señalética sigue, con una paleta y un dibujo propios |
| Entrada y Hoy | Elegidas por Gerardo el 28 de diciembre de 2026: la entrada explica qué hace el sistema, y Hoy y Personal usan líneas finas en vez de recuadros | Faltaba información al entrar, y los recuadros redondeados cansaban |
| Contraseña olvidada | Un enlace al correo, que sirve una hora y una vez. Al usarlo se cierran las demás sesiones y el segundo paso se sigue pidiendo | La respuesta es la misma si el correo no existe, y la base guarda solo la huella del enlace |
| Correo | SMTP, con Mailpit en local. No entrega nada: los mensajes se leen en http://localhost:54331 | El servicio de AWS también habla SMTP, así que al publicar solo cambia la dirección |
| Nombre | RadarEPP, elegido por Gerardo el 29 de diciembre de 2026. El repositorio, los paquetes, los contenedores, la base y sus roles se llaman igual | Antes de publicar por primera vez, cambiarlos no cuesta nada |
| Logo | Los anillos de un radar y el haz que encuentra algo, con «EPP» sobre un trozo de cinta reflectiva. Elegido por Gerardo el 29 de diciembre de 2026 | Usa los colores de Reflectivo y se dibuja en `Logo.tsx`, sin agregar otra letra |
| Cuentas de Google y Microsoft | Se unen a una persona registrada solo con correo verificado por el proveedor | Una organización de Microsoft puede escribir un correo ajeno en una cuenta suya |
| Empresa del administrador | Una por persona, en `managers` | Es lo que pide el plan; si un cliente necesita más, se cambia la llave de la tabla |
| Tipo de administrador | `safety` hace todo; `warehouse` solo entrega equipo y maneja pedidos. Bodega no ve el contacto de emergencia, el código del carné, los cursos ni el historial de cada persona | Una ruta nueva queda cerrada para bodega hasta que alguien la abra |
| Dirección de cada cuenta | El dominio y el nombre: `radarepp.com/planta-ejemplo`, elegido por Gerardo el 29 de diciembre de 2026. La sesión y los enlaces solo sirven en la de su cuenta | Es más fácil de recordar que un subdominio y no pide nada nuevo en AWS. Se suma a la seguridad por fila |
| Súper administrador | Crea las cuentas y entra a todas, siempre con segundo paso. Decidido por Gerardo el 29 de diciembre de 2026 | Da soporte y controla el servicio. La política de privacidad lo dice |
| `packages/rules` | Se creó en la fase 5 | La usan la portería, la web y el servidor |

Dependencia agregada después: `nodemailer` manda el correo por SMTP.

### Fase 2

| Tema | Decisión | Por qué |
| --- | --- | --- |
| Archivos privados | Se leen solo por una ruta que revisa sesión y empresa; no hay enlaces directos | Es más estricto que el enlace de pocos minutos del plan: un enlace copiado no abre nada |
| Almacenamiento local | versitygw, que habla el mismo idioma que los archivos de Lightsail | El código es el mismo en local y en AWS; solo cambia la dirección |
| Entregas | La aplicación puede agregarlas, no cambiarlas ni borrarlas | La regla está en los permisos de la base. Un error se registra como corrección y la entrega deja de contar |
| Entrega repetida | El celular elige el identificador | Si se pierde la respuesta y se envía otra vez, queda una sola |
| Referencias entre tablas | Llevan siempre la empresa | PostgreSQL no aplica la seguridad por fila al revisar referencias |
| Persona | Se identifica con su cédula o DIMEX, única en cada planta. Vale igual para planta y contratistas | La persona la usa para entrar a su perfil. Al recargar el Excel o volver con otra empresa, conserva su historial |
| Excel | Se lee en el navegador y se envían solo las filas | El archivo original nunca sale de la computadora |
| Persona que se va | Sale de la lista, se borra la foto y se anula el carné; sus entregas se conservan | La foto se guarda solo mientras la persona esté activa |
| Vencimiento | Fecha de entrega más la vida útil de ese día | Cambiar la vida útil no altera lo que ya se firmó |
| Calidad de la foto | La pantalla dice cómo tomarla; todavía no se revisa sola | Detectar la cara necesita la cámara de la fase 7 |

Dependencias nuevas: `@aws-sdk/client-s3` guarda los archivos; `sharp` vuelve a crear cada imagen; `react-router` da una dirección a cada pantalla y hace funcionar el botón de volver; `read-excel-file` lee el Excel.

La firma pesa unos 3 KB, menos que los 10 KB estimados. El peso de las fotos falta confirmarlo con fotos reales: las de prueba son de ruido.

### Fase 3

| Tema | Decisión | Por qué |
| --- | --- | --- |
| Requisitos | Se eligen por empresa contratista y empiezan apagados | Es lo que pide el plan: pólizas y CCSS son opcionales |
| Documento vigente | Cuenta el aprobado que vence más tarde, hasta el final de su último día | Una renovación pendiente no habilita a nadie, y una devuelta no quita la que está vigente |
| Fecha de vencimiento | La escribe la empresa y la confirma el administrador al aprobar | Quien aprueba es quien leyó el documento |
| Estado de cada persona | Se calcula al consultarlo; no se guarda | Un vencimiento detiene a todos sin que nadie tenga que correr nada |
| Enlace de la empresa | Dura 30 días, uno por empresa; crear otro apaga el anterior. Solo se guarda su huella | Si alguien ve la base, no obtiene un enlace que sirva |
| Secreto del enlace | Va después del `#` y viaja en un encabezado | No queda en los registros del servidor ni en el historial de otros sitios |
| Qué ve la empresa | Sus documentos, los motivos de devolución y su gente. Las áreas y la planta, no | Es lo que dice el plan sobre su acceso |
| Lista de la empresa | Cédula, nombre y trabajo. La persona existe en la planta cuando el administrador la autoriza | Nadie de afuera agrega personas a la planta por su cuenta |
| Cambio de empresa | Es la misma persona con otra autorización | Conserva carné e historial. Si trabaja para dos, pasa con una que esté al día |
| Planilla | El administrador marca quiénes aparecen | El sistema no lee el PDF. A quien se autoriza después se le puede marcar en la misma planilla |
| Equipo del contratista | El administrador lo verifica hasta una fecha, sin firma | Lo trae su empresa. La base sigue exigiendo firma en las entregas de la planta |
| PDF de afuera | Solo se descarga, nunca se abre dentro del sistema | Un PDF ajeno puede traer contenido activo. Las fotos se vuelven a crear, como en la fase 2 |
| Documentos revisados | La aplicación no puede borrarlos | Quedan con quién los revisó y el motivo |
| Avisos | Se ven en pantalla desde 30 días antes, para los dos | El correo depende de AWS, que todavía no se crea |

Sin dependencias nuevas.

### Fase 4

| Tema | Decisión | Por qué |
| --- | --- | --- |
| Curso | Cada publicación es una versión completa que no se cambia ni se borra. No hay borradores | Cada examen queda unido a lo que la persona leyó y contestó |
| Contratistas | Hacen la inducción de la planta hasta que tengan la suya | Funciona sin escribir dos cursos |
| Cambios al curso | Quien ya pasó conserva su fecha | Corregir una palabra no debe dejar a toda la planta afuera |
| Vigencia | La define el curso en días. Cuenta la fecha más larga entre los exámenes ganados y no anulados | Renovar antes de tiempo no acorta nada |
| Calificación | La hace el servidor. El celular nunca recibe las respuestas correctas, y al fallar solo ve qué repasar | El examen no se puede copiar del enlace |
| Intentos | Hasta 10 por persona por día | Repasar es normal; llenar la base con un enlace no |
| Enlace | Uno por persona, 7 días. Crear otro apaga el anterior, y deja de servir si la persona se va | Si se filtra, dura poco y muestra a una sola persona |
| Celular del administrador | Abre un enlace de esa persona y al pasar vuelve a su expediente | El mismo recorrido, sin otra pantalla |
| Error en un examen | Se anula con motivo y el original queda | Igual que las entregas firmadas |
| Corregir sus datos | La persona ve su nombre y su puesto, y avisa al administrador si hay un error | Nadie cambia su expediente sin revisión |

### Fase 5

| Tema | Decisión | Por qué |
| --- | --- | --- |
| Regla de ingreso | Un solo código en `packages/rules`, sin dependencias. Lo usan la portería, la pantalla Hoy y el servidor, y las mismas combinaciones se prueban en el servidor y en el navegador | El celular decide sin internet y no puede decir otra cosa que el sistema |
| Puesto sin equipo elegido | No pasa, y la pantalla dice la razón | Un puesto sin configurar no debe abrir la puerta |
| Conectar un celular | El administrador crea un código QR de 15 minutos que sirve una vez. El celular lo cambia por una clave propia, y el servidor guarda solo su huella | El guarda no necesita cuenta, y una foto del código no sirve después |
| PIN | De 4 números, lo elige el guarda y no sale del celular. Se pide al abrir y tras media hora sin uso; cinco errores obligan a esperar un minuto | Es un bloqueo de pantalla: no cifra los datos. Contra un celular perdido protegen la lista mínima y la desconexión |
| Lista | Nombre, puesto o empresa, foto pequeña, fechas y la huella del carné. Sin cédula ni código | Con el celular no se puede fabricar un carné |
| Fechas en vez de una respuesta | El celular recibe los vencimientos y decide con la fecha del momento | Lo que vence a medianoche deja de pasar aunque no haya señal |
| Lista de más de 24 horas | Nadie pasa solo: el guarda llama al administrador y anota la respuesta | La planta sigue trabajando, y queda dicho quién decidió |
| Ingresos | Se guardan en el celular antes de mostrarse, con un número único. Se borran del celular cuando el servidor los confirma, y el servidor ignora los repetidos | Una respuesta perdida no pierde ni duplica nada |
| Celular desconectado | Borra todo en su próxima conexión, incluso lo que no había enviado | Es lo seguro si se perdió. La pantalla lo advierte antes |
| Avisos | Un correo por persona por día cuando no pasa, o uno por empresa si la detiene un documento | Un aviso que se repite se deja de leer |
| Avisos en el celular y de vencimientos | Quedan para el primer despliegue | Necesitan HTTPS y un correo real para comprobarse |
| Lector de códigos | `qr` 0.7.2, sin dependencias. En 144 imágenes inventadas leyó 136 en 91 ms; `jsqr` leyó 133 en 769 ms | Lee más, gasta menos batería y tiene mantenimiento |
| Abrir sin internet | Un service worker propio de pocas líneas, solo para `/porteria`, y nunca guarda respuestas del servidor | No hace falta otra dependencia, y las demás pantallas no quedan con versiones viejas |

### Fase 6

| Tema | Decisión | Por qué |
| --- | --- | --- |
| Qué hay que pedir | Lo que le falta o se le vence a cada persona de planta en el plazo elegido: hoy, 30, 60 o 90 días. La cantidad se puede cambiar antes de pedir | Sale de los mismos vencimientos que ya decide la portería. Los contratistas traen su equipo |
| No pedir dos veces | El pedido recuerda para quién era cada cosa. Esa persona vuelve a la lista cuando recibe el equipo y se le vence, o si el pedido no se hizo | Evita compras repetidas sin llevar inventario, que no está en el alcance |
| Tallas | Cinco por persona: ropa, pantalón, calzado, guantes y respirador. Se piden solo las del equipo de su puesto, y las llena el administrador, el Excel o la persona en su perfil | Cada equipo se pide con su propia talla. A quien le falta sale por nombre y no se suma al pedido |
| Tipos de equipo | 24 con su icono, más «Otro». La lista la tiene que confirmar salud ocupacional | Elegir el tipo ya dice si va por talla y cuál usa |
| Enviar el pedido | El administrador lo copia, lo comparte o lo manda desde su correo | El sistema no necesita guardar proveedores ni escribirles en nombre de la planta |
| Historial | Una persona, una empresa contratista o todos entre dos fechas. También de quien ya no viene | El historial se pide justamente cuando alguien ya no está |
| Límite | 5000 líneas por reporte; con más, pide elegir menos días | El más grande, con firmas, se dibuja en menos de un segundo |
| PDF | `pdfkit` 0.21.0, con las firmas adentro. Si una firma no se puede leer, el reporte lo dice y lo demás sale | Un archivo dañado no debe esconder el resto del historial |
| Excel | Escrito a mano con `fflate` 0.8.4, sin dependencias. Las fechas son fechas y lo que alguien escribió nunca corre como fórmula | Las opciones que lo hacen completas traen de ocho a decenas de paquetes para unas hojas sencillas |
| Administrador | Crea y apaga cuentas, invita y quita administradores. Necesita siempre el segundo paso, y el primero se nombra desde el servidor | Es la única cuenta que alcanza a todos los clientes |
| Datos de los clientes | El panel usa el rol `radarepp_admin`, que no puede leer personas, entregas ni ingresos, ni las contraseñas. De los usuarios solo recibe cuántos son | Un error en el panel no expone los datos de una planta |
| Cuenta apagada | Sus administradores no entran y no se borra nada. La portería sigue | Un problema de cobro no debe dejar una planta sin control de ingreso |
| Plan | Lo reemplazan los cobros | El precio se negocia por cuenta |
| Aprobar módulos por empresa | La cámara llega con la fase 7 y el módulo médico con la fase 8 | Todavía no existe nada que aprobar |

### Perfil del usuario

| Tema | Decisión | Por qué |
| --- | --- | --- |
| Entrada | Una cosa a la vez: la cédula y después un PIN de 4 números. El celular recuerda la cédula, y al volver pide solo el PIN | Pedido por Gerardo. El PIN es de cada cédula: dos personas pueden escoger los mismos números sin confundirse |
| Primera vez | La persona escanea el afiche y escribe su cédula. Si está en la lista, crea su PIN y entra. Si no está, pone su nombre y su celular muestra un código de 4 números; el administrador lo compara, escoge el puesto y aprueba, y el PIN se crea en ese mismo celular. El enlace personal sigue funcionando | Decidido por Gerardo el 31 de diciembre de 2026: solo se aprueba a quien no está en la lista |
| PIN olvidado | La persona escribe otra vez su cédula y crea uno nuevo, sin aprobación. El anterior deja de servir y se cierran los demás celulares | Decidido por Gerardo el 31 de diciembre de 2026 |
| Pedidos para unirse | Vencen a los 3 días, y se borran al usarse o la siguiente vez que alguien los consulta. Hasta 300 a la vez por cuenta y 100 cada 15 minutos por red | La ruta es pública: nadie debe poder llenar la lista de otro |
| Foto y contacto de emergencia | Se piden la primera vez. La foto se puede dejar para después, y todo se cambia en “Actualizar mis datos” | El perfil diario queda solo con carné, cursos y equipo |
| Otros cursos | Aparte de la inducción. Se asignan por puesto, desde el curso o desde el puesto, y también a una sola persona | El puesto ya decide el equipo, y siempre hay excepciones |
| Curso obligatorio | Lo marca el administrador en cada curso. Sin él no se pasa en la portería; si no es obligatorio, solo queda pendiente. La inducción siempre es obligatoria | No todo curso debe dejar a alguien afuera |
| Curso sin publicar | No se le pide a nadie | Nadie debe quedar afuera por algo que no puede hacer |
| Biblioteca de cursos | Cursos terminados, con dibujos propios, voz y examen. El administrador solo escoge quién los hace: un puesto o toda la planta. Hay [diez cursos interactivos](capacitaciones.md), en borrador hasta la revisión profesional. Decidido por Gerardo el 30 de diciembre de 2026 | Reemplaza las capacitaciones que se abrían en el editor. El editor queda para lo propio de cada planta |
| Quitar un curso | Deja de pedirse, y sus exámenes quedan en el historial | Los exámenes son constancia |
| Permiso | La persona acepta los términos y condiciones, y queda guardada la versión y la fecha. El texto lo aprueba el abogado | Gerardo confirmó que ya tiene la autorización legal |
| Enlace | Sirve una vez, para crear el PIN. Uno nuevo cambia el PIN y saca a los celulares que tenía | Quien encuentre un enlace viejo no puede entrar |
| Clave del PIN | El PIN se guarda mezclado con `AUTH_SECRET`. Si esa clave cambia, cada persona crea su PIN de nuevo | Con solo la base robada no se pueden adivinar |
| Intentos | Cinco PIN equivocados y hay que crear uno nuevo. El celular que ya estaba adentro sigue. Desde una misma red, cada 15 minutos: 20 fallos, 100 cédulas consultadas y 100 PIN creados | Cuatro números se adivinan si nadie cuenta |
| Celular | Recuerda a la persona 90 días. Prestado por el administrador, la olvida al volver al expediente | No hay que escribir el PIN cada día |
| Afiche | Una hoja carta en PDF, con el código que lleva al perfil de esa planta, para pegarla en la pared. Pedido por Gerardo el 30 de diciembre de 2026 | Lo dibuja el servidor, así sale igual en cualquier computadora. A quien no está en la lista lo aprueba el administrador |
| Contacto de emergencia | Nombre y teléfono. Lo pide el perfil la primera vez, y también lo escribe el administrador o viene en el Excel. Se borra cuando la persona se va | Es un dato de otra persona: lo ve solo el administrador |
| Foto | La sube la persona y la aprueba el administrador antes de que la vea el guarda | Una foto cambiada dejaría entrar a otro con ese carné |
| Reemplazo de equipo | La persona lo pide para algo que ya recibió y dice por qué: gastado, dañado, perdido o no le queda. El administrador lo entrega, lo pide o dice que no | Lo que nunca se entregó ya sale en la lista del administrador |
| Dónde se ve | En Hoy y en Pedidos. Cuenta como algo que hace falta hoy, y se cierra solo con la entrega firmada | El administrador no lleva otra lista |
| Reemplazo y portería | Pedirlo no cambia quién pasa. La portería sigue con las fechas | Nadie debería quedar afuera por avisar que algo se dañó |
| Cédula | No se imprime en el carné ni llega al celular del guarda. Se guarda sin guiones | El guarda no la necesita |

Dependencias nuevas del servidor, las dos para el afiche: `@fontsource/familjen-grotesk` 5.3.1 es la letra de RadarEPP en un archivo que el PDF acepta (la 6 ya no lo trae), y `uqr` 0.1.3 dibuja el código, igual que en la web.

### Pie de página y textos legales

| Tema | Decisión | Por qué |
| --- | --- | --- |
| Pie | Una línea discreta con el radar del logo, términos, privacidad y dos íconos propios para WhatsApp y correo. Va en todas las páginas, menos en la portería y durante un curso | Quien decide un ingreso o hace un examen no debe distraerse |
| Textos | `/terminos` y `/privacidad`, públicos y marcados como borrador hasta que el abogado los apruebe | Se revisan en su lugar sin que parezcan definitivos |
| Quién responde | La planta por los datos de su gente. GSOTO DE COSTA RICA SA los trata por encargo, y responde por las cuentas de los administradores | Es el reparto del reglamento de la Ley 8968, arts. 29 a 31 |
| Reforma | El proyecto 25.826 pediría avisar una filtración en 72 horas. En diciembre de 2026 no es ley | Hay que seguirlo: hoy son cinco días hábiles |

### Stage

Pasos y recursos: [stage.md](stage.md).

| Tema | Decisión | Por qué |
| --- | --- | --- |
| Ambiente | Primero solo stage, con datos inventados. Producción se crea después | Alcanza para probar teléfonos reales con HTTPS |
| Base | Lightsail de 1 GB, $15 | Se pasa a la de $30 antes de los datos reales |
| Publicar | A mano desde GitHub, sin claves guardadas. El puerto 22 se abre solo para esa máquina y unos minutos | Un cambio aprobado no sale sin querer |
| Volver atrás | Cada versión tiene su carpeta. Si la nueva no responde, sigue la anterior | La base no vuelve, así que cada migración sirve con las dos versiones |
| Copia externa | Cifrada con una llave que no está en AWS. Se enciende antes del primer dato real | Quien entre al servidor puede cifrar, pero no abrir copias viejas |
| Ensayo | La publicación completa corre en GitHub en cada cambio | Encontró que el servidor se caía si la base cortaba una conexión |

### Fase 7: prototipo de la estación

Cambia la sección «Cámara: el plus de venta». Los detalles están en `docs/estacion.md`.

| Tema | Decisión | Por qué |
| --- | --- | --- |
| Estación RADAR | Un puesto fijo en la entrada, con lector, pantalla y cámara. Concepto de Gerardo, del 29 de diciembre de 2026 | La persona se revisa sola y alguien del equipo atiende las excepciones |
| Si falta equipo | El administrador elige para cada uno: no revisar, avisar o no dejar pasar. Empieza en avisar. Decidido por Gerardo | Reemplaza «nunca rechaza sola». El guarda siempre puede dejar pasar, y queda su nombre |
| Cara | Opcional en Ajustes y apagada al principio. Además, cada persona la acepta en su perfil | Decidido por Gerardo. El permiso queda escrito aparte de los términos |
| Equipo | Lo ve un modelo en la estación misma, sin mandar la imagen | Funciona sin internet. Reemplaza «sin internet no hay cámara» |
| Fotos para entrenar | Donde el modelo dudó o se equivocó, con la cara, solo si la planta lo enciende y la persona aceptó los términos. Solo quien administra RadarEPP las marca y las descarga. Se borran a los 180 días, plazo provisional | Decisión de Gerardo, del 31 de diciembre de 2026. Las condiciones están en `docs/modelo-equipo.md` |
| Sin guarda en la estación | Lo opcional que falta da un aviso. Lo obligatorio detiene, y una persona del equipo lo revisa una sola vez. Con el celular revisa el encargado de seguridad | Decisión de Gerardo, del 31 de diciembre de 2026. A la bodega no le llegan alertas |
| Amazon | Compara solo la cara, y solo si el cliente la quiere. Decidido por Gerardo. La exclusión de IA se activa antes de producción | Con tres personas acertó las cuatro pruebas. El modelo propio de caras se quitó |
| Dos fotos seguidas | El equipo que se ve en una sola no cuenta. Para la cara basta una, porque Amazon exige 95 y cada una cuesta | Una foto equivocada dejaría pasar a alguien sin su equipo |
| Términos | Dicen que la imagen puede ir a Amazon. Decidido por Gerardo. El permiso de la cara sigue aparte, para que sea opcional | Aceptar los términos es obligatorio para abrir el perfil |
| Sin conexión en el lugar | Wifi de un celular que comparta datos | Idea de Gerardo. La lista se renueva sola cuando hay señal |
| Programa de la estación | `apps/station`, un programa que corre solo en esa computadora y no se publica en el servidor | El navegador muestra las pantallas; el reconocimiento va más rápido fuera de él |
| Seguimiento | Cada estación y celular dice cada minuto cómo está. El súper administrador los ve todos en Estaciones y recibe un correo si una estación se detiene en horas de uso | Las horas salen de los ingresos de esa estación, así nadie tiene que configurarlas |
| Errores y estado | El súper administrador ve en Configuración si responde lo que el sistema necesita, y los errores del servidor agrupados y sin datos de personas | Se guardan en la misma base. Un servicio aparte recibiría datos del sistema y cuesta más |
| Seguimiento de cada cuenta | El súper administrador ve el último ingreso de un administrador, las revisiones de la semana, los pasos que faltan de la puesta en marcha y las notas del equipo. Catorce días sin uso sale en Cuentas | La base responde con cantidades y fechas, nunca con personas. Las notas están en el esquema `administration`, que solo lee `radarepp_admin` |
| Inicio | Lo primero que ve el súper administrador: qué falla, qué está por cobrar, qué estaciones tienen problemas y qué cuentas hay que atender, con todas sus razones. Cuentas queda solo con la lista | Usa lo que el servidor ya respondía. `inicio` no puede ser la dirección de una cuenta |
| Accesos del equipo | El súper administrador invita a soporte o a cobros. Soporte sigue cuentas, estaciones, errores y notas. Cobros anota facturas y pagos. Ninguno entra a una cuenta, ve fotos, cambia precios ni da accesos, y los dos usan segundo paso | Una ruta nueva del portal es solo del súper administrador hasta que diga a quién más se abre, y una prueba recorre todas. El súper administrador se sigue nombrando solo desde el servidor |
| Logs de cada cuenta | Un botón en la página de la cuenta muestra los errores del servidor que le pasaron, en una lista con filtro por estado y por texto. Lo ven el súper administrador y soporte | Guarda solo a cuál cuenta, cuántas veces y cuándo, por 90 días. No dice quién entró ni qué cambió: la bitácora sigue sin hacerse |

Dependencias nuevas: `onnxruntime-node` corre los modelos en el procesador de la estación, y `@aws-sdk/client-rekognition` le pregunta a Amazon desde el servidor.

### Escala

`npm run load` llena una base aparte con 200 cuentas y 100.000 personas inventadas, una de ellas con 5.000, y 800 celulares de portería. Usa la memoria de stage. Al final borra lo que creó.

| Tema | Decisión | Por qué |
| --- | --- | --- |
| Escaneo | Cada celular o estación decide con su lista guardada y manda el ingreso después | Nadie espera al servidor para pasar, aunque escaneen muchos a la vez |
| Ingreso repetido | El celular le pone el número. Mandarlo varias veces lo guarda una | Con mala señal la respuesta se pierde y hay que mandarlo otra vez |
| Mucha gente a la vez | La base atiende 10 a la vez por cada tipo de acceso y el resto espera. A los 10 segundos se rechaza | El celular conserva el ingreso y lo vuelve a mandar |
| Listas | El servidor busca, filtra y manda 50 a la vez | Usuarios de una planta de 5.000 pesaba 3 MB y ahora 33 KB |
| Fotos en el navegador | Las del personal y el logo se quedan 7 días, solo para la sesión que las vio. Su dirección cambia cuando cambia la foto. Firmas y documentos no se quedan | Una lista de 50 personas bajaba unos 450 KB cada vez. Si otra persona entra en la misma computadora, se piden otra vez |
| Archivos del sistema | Se quedan un año, porque su nombre cambia con el contenido. La página pregunta siempre si hay versión nueva | Solo se baja lo que cambió |
| Partes del sistema | Portería, perfil, contratista, administrador y plataforma se bajan por aparte | Nadie espera por pantallas que no usa |
| Índices | Toda tabla que se lee por empresa tiene uno que empieza por ella. Una prueba lo exige | La base recorría lo de todas las cuentas para leer una |

Medido el 30 de diciembre de 2026 en esta computadora. Los tiempos sirven para comparar, no para prometer: el servidor de Lightsail es otro procesador.

| Prueba | Con 2 procesadores | Con medio procesador |
| --- | --- | --- |
| Escaneos con 200 a la vez | 1.470 por segundo | 598 por segundo |
| Lo mismo, mientras se renuevan listas y se usan pantallas | 441 por segundo | 127 por segundo |
| 800 escaneos a la vez, la mitad en menos de | 0,5 s | 1,1 s |
| Listas de portería de 500 personas | 69 por segundo | 26 por segundo |
| Escaneos guardados | 38.800 de 38.800 | 38.800 de 38.800 |

En stage, el 31 de diciembre de 2026, 800 escaneos a la vez se guardaron sin una falla. Los resultados y cómo repetir la prueba están en [carga.md](carga.md).

Con 800 celulares, renovar la lista cada dos minutos pide unas 7 por segundo. Es lo que primero va a pedir un servidor más grande.
