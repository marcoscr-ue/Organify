# Configurar tu propio Supabase para Organify

Organify funciona sin conexión y guarda los datos en tu dispositivo. Si quieres sincronizar tareas entre varios dispositivos o colaborar en espacios compartidos, puedes conectar tu propio proyecto gratuito de [Supabase](https://supabase.com/). Todo el contenido viaja cifrado de extremo a extremo (E2EE): Supabase solo almacena bytes cifrados.

## 1. Crear el proyecto en Supabase

1. Crea una cuenta o inicia sesión en [supabase.com](https://supabase.com/).
2. Pulsa **New project**, elige un nombre (por ejemplo, `organify`), una contraseña fuerte para la base de datos y una región cercana.
3. Espera uno o dos minutos a que el proyecto esté listo.

## 2. Preparar la base de datos (un solo SQL)

Para un proyecto **nuevo y vacío**, no hace falta ejecutar las migraciones una a una. Tienes dos formas de obtener el mismo script unificado:

- **Desde Organify:** abre **Inicio → Configurar mi nube → Crear un proyecto** y pulsa **Copiar SQL para un proyecto nuevo**.
- **Desde el repositorio:** abre [supabase/setup.sql](../supabase/setup.sql) y copia todo su contenido.

Después:

1. En el panel de Supabase, entra en **SQL Editor**.
2. Crea una consulta nueva (**New query**), pega el SQL completo y pulsa **Run**.

El script incluye en orden todas las migraciones necesarias: sincronización, protocolo, espacios compartidos, estadísticas, cuotas, límite global, desglose, compactación, registro de dispositivos, versiones y traslados entre espacios.

> **Importante:** usa el script unificado **solo en proyectos vacíos**. Si ya tienes un proyecto de Organify funcionando y quieres actualizarlo, ejecuta únicamente las migraciones nuevas que te falten en [supabase/migrations/](../supabase/migrations/) o usa los botones de actualización dentro de **Ajustes → Nube y sincronización**.

## 3. Crear tu usuario (y los de tus invitados)

1. En Supabase, entra en **Authentication → Users**.
2. Pulsa **Add user → Create new user**.
3. Introduce el correo electrónico y una contraseña segura, marca **Auto Confirm User** y guarda.
4. Repite el paso para cualquier otra persona que vaya a usar este proyecto.

*(Esta contraseña sirve solo para iniciar sesión en Supabase; más adelante Organify te pedirá una **frase de cifrado distinta**.)*

## 4. Conectar Organify a tu proyecto

1. En Supabase, copia dos datos desde **Project Settings → API** (o **Connect**):
   - La **Project URL** (`https://xxxxxxxx.supabase.co`).
   - La clave **pública** (`sb_publishable_…` o `anon`). **Nunca** uses la clave `sb_secret_…` ni `service_role`.
2. Abre Organify, ve a **Cuenta → Configurar Supabase**, pega la URL y la clave pública y guarda.
3. Inicia sesión con el correo y la contraseña que creaste en el paso 3.
4. En tu **primer dispositivo**, marca la opción de configuración inicial, elige una **frase de cifrado** distinta de tu contraseña de Supabase y **guarda la clave de recuperación** en un lugar seguro. Si pierdes ambas, nadie podrá recuperar tus datos cifrados.
5. En los demás dispositivos, introduce la misma URL, clave pública y cuenta, y desbloquea con esa frase o clave de recuperación.

### (Opcional) Convertirse en administrador de almacenamiento

Si quieres ver el uso global de la base de datos y gestionar cuotas:

1. Dentro de Organify, abre **Ajustes → Nube y sincronización → Cuotas → ¿Administras este proyecto?**.
2. Copia el comando SQL que aparece (inserta tu `user_id` en `public.organify_cloud_admins`) y ejecútalo una vez en **SQL Editor**.
3. Pulsa **Actualizar** en Organify.

## 5. (Opcional) Avisos push en la PWA y limpieza de `pg_cron`

Los avisos push en la web instalada (Android, escritorio e iOS) requieren configuración adicional (`202611240001_push_reminders.sql`, la Edge Function `organify-push` y el script [supabase/push-schedule.sql](../supabase/push-schedule.sql)). Los pasos con CLI están en [DEVNOTES.md](DEVNOTES.md).

### Evitar que el almacenamiento crezca cada día

`organify-push-reminders` se ejecuta **cada minuto** (1.440 veces al día) mediante `pg_cron`. Por defecto, `pg_cron` guarda una fila por cada ejecución en `cron.job_run_details` y **no la borra nunca**, lo que puede llegar a ocupar más de 100 MB en pocas semanas.

[supabase/push-schedule.sql](../supabase/push-schedule.sql) ya incluye un segundo trabajo diario que borra los registros antiguos. Si ya habías configurado los avisos push antes de añadirlo, ejecuta esto una vez en **SQL Editor**:

```sql
select cron.schedule(
  'cleanup-cron-job-run-details',
  '0 3 * * *',
  $$delete from cron.job_run_details where end_time < now() - interval '1 day';$$
);
```

Para comprobar los crons activos:

```sql
select jobid, jobname, schedule, active
from cron.job
order by jobid;
```

Si `cron.job_run_details` ya ha crecido mucho y quieres liberar el espacio al instante, ejecuta en **SQL Editor**:

```sql
truncate table cron.job_run_details;
```

*(Si prefieres conservar las últimas 24 horas, ejecuta primero `delete from cron.job_run_details where end_time < now() - interval '1 day';` y, **en una ejecución aparte** —porque `VACUUM` no admite transacciones—, ejecuta `vacuum full cron.job_run_details;`.)*

## 6. Mantenimiento útil

- **Compactación del historial:** en **Ajustes → Nube y sincronización → Historial**, puedes analizar el almacenamiento y liberar versiones antiguas o notas Yjs repetidas, o activar la compactación semanal. Ten en cuenta que el borrado lógico de tareas conserva su historial cifrado; puedes leer el detalle técnico en [PROYECTO.md](PROYECTO.md) y [DEVNOTES.md](DEVNOTES.md).
- **Ver qué tabla ocupa más espacio:**

```sql
select
  n.nspname as schema,
  c.relname as tabla,
  pg_size_pretty(pg_total_relation_size(c.oid)) as tamano_total
from pg_class c
join pg_namespace n on n.oid = c.relnamespace
where c.relkind = 'r'
  and n.nspname in ('public', 'cron', 'net', 'auth', 'realtime', 'storage')
order by pg_total_relation_size(c.oid) desc
limit 20;
```
