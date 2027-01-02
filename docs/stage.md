# Stage

Un ambiente de pruebas en AWS, solo con datos inventados. Producción se crea después, en otra cuenta o con otros recursos, con estos mismos archivos.

Vive en una cuenta de AWS aparte, creada el 29 de diciembre de 2026. Dirección: https://stage.radarepp.com. Cada recurso nuevo se crea solo cuando Gerardo lo pide.

## Qué hay

Todo en Virginia (`us-east-1`), en Lightsail:

| Recurso                            | Detalle                                                                   | Al mes                 |
| ---------------------------------- | ------------------------------------------------------------------------- | ---------------------- |
| Servidor `radarepp-stage`          | Ubuntu 24.04, 2 GB                                                        | $12                    |
| Dirección fija `radarepp-stage-ip` | Unida al servidor                                                         | $0                     |
| Base `radarepp-stage-db`           | PostgreSQL 16, 1 GB, sin acceso público                                   | $15                    |
| Archivos `radarepp-stage-files`    | Privados, 100 GB, abiertos solo al servidor                               | $3                     |
| Copias del servidor                | 7 días, estimado                                                          | $2                     |
| Zona `stage.radarepp.com`          | En Route 53. La cuenta del dominio solo apunta hacia ella                 | $0.50                  |
| Correo                             | Amazon SES, con un usuario que solo puede enviar desde esa dirección      | centavos               |
| Alerta de gasto                    | Avisa al acercarse a $60                                                  | $0                     |
| Certificado de las cuentas         | Un usuario de AWS que solo escribe el registro que renueva el certificado | $0                     |
| Permiso `radarepp-stage-publish`   | Para que GitHub publique                                                  | $0                     |
| Usuario `radarepp-stage-faces`     | Solo compara caras, y solo desde el servidor                              | $0.001 por comparación |
| **Total**                          |                                                                           | **unos $32.50**        |

En Lightsail un nombre no se repite, aunque sea otro tipo de recurso.

## Lo que hace Gerardo

Antes de producción, si la cara se compara con Amazon, hay que activar la [exclusión de los servicios de IA](estacion.md#amazon).

Para repetirlo en producción:

1. Crear una cuenta de AWS solo para RadarEPP y encender el segundo paso en el usuario principal.
2. Crear un usuario para el trabajo diario, con segundo paso y los permisos `AdministratorAccess` y `SignInLocalDevelopmentAccess`.
3. Entrar desde la terminal con ese usuario. Abre el navegador, y el acceso [vence en 12 horas como máximo](https://docs.aws.amazon.com/cli/latest/userguide/cli-configure-sign-in.html):

   ```bash
   aws login --profile radarepp --region us-east-1
   ```

4. Decir qué dominio se usa y agregar los registros que hagan falta donde esté comprado.

Nadie pasa contraseñas ni claves por chat.

## Orden para crearlo

1. Alerta de gasto en $60.
2. Base, con `radarepp` como nombre de la base y `radarepp_owner` como dueño.
3. Servidor con dirección fija. En la entrada, solo los puertos 80 y 443; el 22 se abre unos minutos al publicar. Una sola vez hay que abrirlo con el alias `lightsail-connect`, hasta que `get-instance-access-details` muestre `hostKeys`. Sin eso, publicar se niega a conectarse, porque no puede confirmar que el servidor es el correcto.
4. Archivos privados, unidos al servidor. Como el sistema corre en contenedores, el servidor necesita `http-put-response-hop-limit` en 2 para leerlos sin claves.
5. Correo: verificar el dominio y pedir que AWS quite el límite inicial.
6. Dentro del servidor, correr una vez `infra/server/setup.sh` y llenar `/opt/radarepp/.env` a partir de `infra/server/env.example`.
7. Permiso de GitHub. AWS confía solo en este repositorio y en el ambiente `stage`:

   ```
   repo:gSoto23@15147780/radarepp@1515955197:environment:stage
   ```

   Puede pedir la entrada al servidor `radarepp-stage` y abrir o cerrar su puerto 22. Nada más.

8. En GitHub, crear el ambiente `stage` y las variables `STAGE_DOMAIN`, `AWS_ROLE` e `INSTANCE`. No son secretas.

## Las direcciones de las cuentas

Cada cuenta entra por `stage.radarepp.com/nombre-de-la-cuenta`. Una cuenta nueva no agrega nada en AWS.

## Publicar

En GitHub: Actions, «Publicar en stage», Run workflow. Solo publica `main`, y solo si esa versión pasó todas las revisiones.

La primera vez que se crea un paquete de imágenes, GitHub puede rechazarlo con «denied». Repetir el trabajo que falló lo resuelve.

Si la versión nueva no responde en 90 segundos, vuelve sola la anterior. La base no vuelve: cada migración tiene que servir también con la versión anterior.

## Primer ingreso

En el servidor, como root:

```bash
cd /opt/radarepp/current && source common.sh
```

```bash
compose run --rm prepare node dist/db/prepare.js --administrator correo@ejemplo.test --name "Nombre Completo"
```

Para agregar las dos plantas inventadas, con una contraseña que se escribe en el momento:

```bash
read -rs SEED_PASSWORD && export SEED_PASSWORD && compose run --rm -e SEED_PASSWORD prepare node dist/db/prepare.js --seed
```

## Vigilancia

| Qué                                     | Cada cuánto             | Cómo avisa                                          |
| --------------------------------------- | ----------------------- | --------------------------------------------------- |
| El sistema responde, visto desde afuera | 20 minutos, aproximados | Correo de GitHub                                    |
| Errores y disco lleno                   | 15 minutos              | Correo a `ALERT_EMAIL`, con la cantidad y sin datos |
| Falló la copia de respaldo              | Cada noche              | Correo a `ALERT_EMAIL`                              |
| Una estación dejó de responder          | 5 minutos               | Correo a cada súper administrador                   |

El súper administrador ve lo mismo en **Configuración, Estado del sistema**:

- Si responden la base de datos, los archivos y el correo, cuánto disco queda y cómo salió la última copia externa. Se revisa al abrir la pantalla y cada minuto.
- Los errores del servidor. El mismo error repetido es una sola línea con cuántas veces pasó, la última vez y la versión. Al marcarlo como resuelto se va, y vuelve solo si pasa de nuevo. Se borran a los 90 días de no repetirse.
- Se guarda qué falló y dónde, nunca de quién: las consultas van sin sus valores y las direcciones como `/api/people/:id`. De lo que escriben las librerías se quitan correos, identificadores, números largos y textos entre comillas. Las tablas están en el esquema `system`, que solo lee `radarepp_admin`.
- Si la base no responde, los errores esperan en la memoria del servidor hasta 200 distintos. Los registros del servidor siempre los tienen todos.

La primera se puede arrancar a mano: `gh workflow run uptime.yml`. GitHub puede atrasarla, y la apaga si el repositorio pasa 60 días sin actividad.

## Copia de respaldo

Lightsail guarda 7 días de la base. La copia externa, en otra cuenta de AWS, no hace falta mientras los datos sean inventados: con `COPY_BUCKET` vacío no se hace.

**Antes del primer dato real** hay que encenderla:

- Un espacio privado en la otra cuenta, con versiones, que borre a los 35 días lo que está en `database/` y las versiones viejas de `files/`.
- Una clave que solo pueda listar, guardar y borrar ahí, sin borrar versiones.
- Un par de llaves para cifrar. `copy.pem` va en `/opt/radarepp`; `copy.key` se guarda fuera de AWS. **Sin `copy.key`, la copia de la base no se puede abrir.**

  ```bash
  openssl req -x509 -newkey rsa:4096 -days 3650 -subj /CN=radarepp-copy -keyout copy.key -out copy.pem
  ```

Para abrir y restaurar una copia:

```bash
openssl cms -decrypt -binary -inform DER -in FECHA.dump.cms -inkey copy.key -out dump
```

```bash
pg_restore --dbname "$BASE_NUEVA" --exit-on-error dump
```

## Ensayo

`npm run rehearsal` publica en esta computadora igual que en el servidor, con una base cifrada cuyo dueño no es superusuario, como en AWS. Revisa el arranque, una versión rota, la copia restaurada y las alertas. Al final detiene sus contenedores y no borra nada. GitHub lo corre en cada cambio.

## Cambiar una clave

| Clave                        | Qué pasa al cambiarla                                                                                                                                                                 |
| ---------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `AUTH_SECRET`                | Todo el mundo tiene que entrar otra vez, y deja de servir lo que se guardó cifrado con ella, como el segundo paso, y cada persona crea su PIN de nuevo. **No la cambiés sin un plan** |
| Claves de la base            | Se cambian en la base y en el `.env` del servidor a la vez, y se reinicia la API                                                                                                      |
| Clave de Amazon para la cara | Se crea la nueva, se pone en el servidor, se prueba y se borra la vieja                                                                                                               |

## Si algo sale mal

1. **La versión nueva falla:** vuelve sola la anterior. Para volver a mano, se corre la publicación con la versión de antes.
2. **La base se llenó de pedidos:** quien no alcanza turno recibe un 503 y prueba otra vez. Los celulares de portería no pierden nada. Si pasa seguido, hay que crecer.
3. **Se filtró una clave o un dato:** cambiar la clave, guardar los registros, anotar la hora y a quién afecta, y avisarle a Gerardo ese mismo día. El procedimiento legal completo todavía no está escrito.
