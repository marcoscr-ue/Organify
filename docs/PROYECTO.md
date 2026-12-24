# Organify: app personal de tareas (Calendar + Trello + Notion)

> Documento de contexto para trabajar con una IA desde cero.

## 1. Objetivo

App personal para organizar tareas que mezcla:
- **Calendario** (items con fecha, arrastrar para reprogramar, recurrencias).
- **Tablero tipo Trello** (columnas por estado, drag & drop).
- **Notas tipo Notion** (cuerpo en bloques dentro de cada tarea).

Plataformas: **PC y móvil** como prioridad, **web** como puerta abierta (y de hecho es la base de todo).
Uso personal y colaboración en proyectos y tareas desde la v0.16.
Requisitos duros: **offline-first**, **sincronización entre dispositivos**, **cifrado de extremo a extremo (E2EE)**.

Perfil del desarrollador: conocimientos amplios de programación e informática. Se trabaja "vibecoding" con IA: pasos pequeños, verificables, con tests.

## 2. Decisiones de stack

| Capa | Elección | Notas |
|---|---|---|
| Lenguaje | **TypeScript** en todo | Monorepo con **pnpm** workspaces |
| UI | **React + Vite** | Tailwind + shadcn/ui (Radix) |
| Estado | **Zustand** + consultas reactivas sobre la BD local | |
| Almacenamiento local | **IndexedDB vía Dexie** (MVP) | Funciona igual en web, Tauri y Capacitor. Detrás de una interfaz de repositorio para poder cambiar a SQLite más adelante |
| Kanban / DnD | **dnd-kit** | |
| Calendario | **FullCalendar** (decidido) | Usar los plugins MIT (`daygrid`, `timegrid`, `list`, `interaction`); evitar los premium. Recurrencias con `rrule`. Encapsularlo detrás de un componente propio `<CalendarView>` por si algún día se sustituye |
| Captura rápida | **chrono-node** | "reunión con Ana mañana 10h" |
| Notas en bloques | **TipTap** (ProseMirror) + **Yjs** (decidido) | CRDT para texto largo. Usar la extensión open source de colaboración con Yjs, sin Tiptap Cloud (los updates de Yjs viajan cifrados por nuestro propio sync). Comprobar en la documentación qué extensiones son de pago antes de depender de ellas |
| Búsqueda | **MiniSearch / FlexSearch** local | Con E2EE la búsqueda es solo en cliente |
| Cripto | **libsodium** (`libsodium-wrappers-sumo`) | XChaCha20-Poly1305, Argon2id, X25519 |
| Backend de sync | **Supabase** (Auth + Postgres + Realtime) como *almacén tonto de datos cifrados* | Intercambiable vía `SyncAdapter` |
| Escritorio | **Tauri 2** | Fase tardía |
| Móvil | **Capacitor, solo Android** | Fase tardía. iOS descartado por ahora (la PWA cubre iPhone si algún día hiciera falta) |
| Web | **PWA** instalable | Es la app base |
| Tests | **Vitest** (unidad), **Playwright** (e2e) | |

Regla de oro: **primero funciona como web/PWA; Tauri y Capacitor son solo "envoltorios"**.

## 3. Arquitectura

```
┌──────────── Cliente (web / Tauri / Capacitor) ────────────┐
│ UI React                                                   │
│   └─ Repositorios (ItemRepo, ProjectRepo, DocRepo...)      │
│        └─ BD local (Dexie)  ◄── fuente de verdad de la UI  │
│        └─ Outbox de cambios pendientes                     │
│ SyncEngine ─ cifra/descifra ─ SyncAdapter (pull/push)      │
└──────────────────────────────┬─────────────────────────────┘
                               │ solo bytes cifrados
                      ┌────────▼────────┐
                      │ Supabase        │  Auth + tabla `changes`
                      └─────────────────┘
```

Principios:
1. La UI **solo lee y escribe en la BD local**. Nunca espera a la red.
2. El `SyncEngine` corre en segundo plano: empuja la outbox y trae cambios nuevos.
3. El servidor **no entiende los datos**: guarda un log de cambios cifrados. No puede filtrar, buscar ni validar contenido.
4. `SyncAdapter` es una interfaz (`push(changes)`, `pull(cursor)`, `subscribe(cb)`); el proveedor es sustituible.

## 4. Modelo de datos (local)

Todo es una entidad con **UUIDv7/ULID generado en cliente**.

```ts
type Id = string; // UUIDv7

interface Item {
  id: Id;
  title: string;
  status: string;            // 'todo' | 'doing' | 'done' | personalizado
  start?: string;            // ISO
  due?: string;              // ISO
  allDay?: boolean;
  recurrence?: string;       // RRULE
  priority?: 0 | 1 | 2 | 3;
  projectId?: Id;
  parentId?: Id;             // subtareas
  order: string;             // fractional indexing (LexoRank-like) para ordenar sin reescribir todo
  tagIds: Id[];
  props: Record<string, unknown>; // propiedades personalizadas (fase 5)
  docId?: Id;                // cuerpo en bloques (Yjs)
  deletedAt?: string;        // borrado lógico
}

interface Project { id: Id; name: string; color?: string; order: string; archived?: boolean; deletedAt?: string }
interface Tag     { id: Id; name: string; color?: string; deletedAt?: string }
interface View    { id: Id; name: string; type: 'list'|'board'|'calendar'; query: ViewQuery; deletedAt?: string }
interface Doc     { id: Id; yjsState: Uint8Array }   // contenido Notion-like
```

**Una sola fuente, varias vistas**: una tarea es un `Item`; calendario, tablero y lista son *consultas* distintas sobre los mismos items. Una `View` = filtro + orden + agrupación + tipo de render.

Convenciones:
- **Borrado lógico** siempre (`deletedAt`), nunca borrar físicamente (salvo compactación).
- **Orden** con *fractional indexing*, no con enteros.
- Fechas en ISO/UTC, con zona horaria del usuario solo para presentar.

## 5. Sincronización

### 5.1 Unidad de sincronización: la operación (op)
Cada modificación genera una op:

```ts
interface Op {
  id: Id;            // UUIDv7 de la op
  deviceId: string;
  hlc: string;       // Hybrid Logical Clock
  entity: 'item' | 'project' | 'tag' | 'view' | 'doc';
  entityId: Id;
  kind: 'set' | 'delete' | 'yjs-update';
  field?: string;    // para 'set': LWW por campo
  value?: unknown;
  yjsUpdate?: Uint8Array; // para docs
}
```

### 5.2 Resolución de conflictos
- **Propiedades de items/proyectos/etc.**: *last-write-wins por campo*, ordenando por **HLC** (no por reloj del dispositivo). Así cambiar el título en el PC y la fecha en el móvil no se pisa.
- **Notas (texto largo)**: **Yjs**. Las actualizaciones de Yjs viajan como ops cifradas.
- **Borrados**: op `delete` que pone `deletedAt`; gana si su HLC es mayor que el de cualquier edición posterior (decisión documentada en tests).

### 5.3 Servidor "tonto"
El historial personal usa la tabla `changes` en Postgres:

```sql
create table changes (
  seq        bigint generated always as identity primary key,
  user_id    uuid not null references auth.users(id),
  op_id      uuid not null unique,      -- idempotencia
  device_id  text not null,
  ciphertext bytea not null,            -- op cifrada
  created_at timestamptz not null default now()
);
alter table changes enable row level security;
-- RLS: user_id = auth.uid() para select/insert. Sin update ni delete.
```

- `pull(cursor)`: `select * from changes where seq > cursor order by seq`.
- `push`: insert idempotente por `op_id`.
- Realtime de Supabase solo para avisar "hay cambios nuevos".
- **Compactación manual y semanal opcional** desde la 0.23.0. Ver sección 5.5.
- Metadatos que el servidor sí ve: tamaño, momento y dispositivo de cada cambio. Se asume.
- Con los avisos push activados en un dispositivo, el servidor también ve su suscripción push y la hora de cada recordatorio, con un identificador aleatorio sin relación con la tarea. Es opcional y se asume.

Los espacios compartidos tienen sus propios registros de cambios. Supabase autoriza la subida y la descarga según la pertenencia al espacio. En el dispositivo, cada alta en un espacio usa una base local con su propio cursor y su propia cola de cambios.

Cada cuenta tiene su propia base Personal, su cursor y su cola local. Cuenta permite añadir otra cuenta en el proyecto configurado o volver a una conocida. La ventana principal cambia de base al desbloquear la cuenta elegida. Conserva la última base abierta para el trabajo sin conexión. La base original se conserva para la cuenta que ya tenía vinculada, o para la primera que conecte si el dispositivo solo se había usado en local.

Cada cuenta conserva también su propia sesión de Supabase. Cambiar desde el selector pausa la sincronización de la anterior y restaura la sesión de la elegida junto con su desbloqueo recordado. Recordar sesión y desbloqueo está activado inicialmente y puede desmarcarse en los formularios. Cerrar sesión retira la sesión y el desbloqueo de esa cuenta. Los tokens renovables de Supabase permiten conservar el acceso.

### 5.4 Estados a manejar
Offline prolongado, reintentos con backoff, ops duplicadas (idempotencia), orden de llegada distinto, dispositivo nuevo (descarga completa + descifrado), y reinstalación.

### 5.5 Compactación del historial cifrado

El propietario descarga por páginas el historial confirmado de Personal y de sus espacios. El cliente descifra y autentica las operaciones en memoria, sin incorporar su cola pendiente. Por entidad y campo conserva la operación ganadora según `compareOps` y la marca de borrado por separado. Una edición posterior de otro dispositivo puede volver a necesitar esos campos.

Cada documento combina sus actualizaciones mediante `Y.mergeUpdates` para preservar dependencias pendientes y borrados. Si reduce bytes, el cliente cifra y verifica una operación `doc:` de protocolo 1. El servidor la añade al final con cursor nuevo. Los clientes que ya habían visto parte del documento pueden volver a aplicarla.

Cada espacio se compacta en una transacción independiente con los bloqueos de subida. La RPC comprueba la identidad, la propiedad y la lista ordenada de secuencias activas hasta el cursor analizado. Si otro cliente modificó ese tramo se rechaza el plan. Las altas posteriores quedan fuera. El servidor confía en el cliente propietario para decidir qué versiones han quedado sustituidas porque no tiene acceso al contenido.

Los registros retirados se marcan `compacted` y se vacía su contenido cifrado. Se conserva la clave de idempotencia para que una subida repetida no los restaure. La cuota lógica disminuye de inmediato. PostgreSQL puede reutilizar páginas sin reducir la ocupación física y siguen ocupando espacio los metadatos e índices.

### 5.6 Dispositivos y purga de proyectos (0.23.0)

El registro identifica una instalación por base local de Personal o alta en un espacio. Incluso un dispositivo que solo descarga registra su identificador. La octava migración incorpora a los autores históricos con versión desconocida. El registro muestra la última versión comunicada por cada instalación. La activación y la ejecución requieren versiones estables desde la 0.23.0 en todas las instalaciones vinculadas y al menos una instalación por miembro. No se puede enumerar a lectores anteriores a la migración que nunca hayan escrito. Un cliente antiguo sin registro queda bloqueado para las subidas protegidas.

Cada instalación confirma el cursor aplicado en IndexedDB y si tiene la cola vacía. La purga exige la confirmación de las instalaciones vinculadas y al menos una por miembro actual. El propietario verifica localmente los proyectos borrados y sus tareas, documentos, rutinas, eventos y tableros. Los cambios posteriores que entren en conflicto bloquean el proyecto. El servidor comprueba de nuevo el plazo y la lista íntegra de secuencias bajo los bloqueos de subida. Como el contenido está cifrado, la decisión sobre qué operaciones corresponden a proyectos borrados depende del cliente propietario.

Cada purga incrementa la generación del espacio. Se conserva un comprobante cifrado de identificadores para detectar referencias antiguas. Antes de subir cambios de otra generación, se verifica la descarga completa y se reconstruye la réplica en una transacción de IndexedDB. Se vuelven a aplicar los cambios pendientes válidos. Si hay conflictos o se desvinculó el dispositivo, la sincronización se pausa hasta que el usuario revise su cola. Los conflictos aprobados se archivan con su contexto en los ajustes de la base local. Desvincular una instalación no revoca las credenciales de Supabase.

## 6. Cifrado E2EE

- **Clave maestra** aleatoria de 256 bits, generada en el primer dispositivo.
- La clave maestra se **envuelve** (cifra) con una clave derivada de la **contraseña/passphrase** del usuario mediante **Argon2id**; la versión envuelta puede guardarse en el servidor.
- **Clave de recuperación** (frase larga o QR) generada al registrarse, para poder recuperar la maestra si se olvida la passphrase. **Si se pierden ambas, los datos son irrecuperables.** Esto debe explicarse en la UI.
- Cifrado de ops: **XChaCha20-Poly1305** con nonce aleatorio. Los datos asociados incluyen la cuenta o el espacio compartido, la operación y el dispositivo.
- Auth de Supabase (email/contraseña o magic link) separada de la clave de cifrado: **la contraseña de login no debe ser la misma que deriva la clave**, o se deriva de forma independiente.
- Búsqueda y filtros **solo en cliente** (el servidor no ve nada).
- **Colaboración**. Cada espacio compartido tiene una clave aleatoria. Un código de un solo uso contiene el secreto que permite al invitado abrir esa clave. El servidor verifica una prueba derivada del código y el correo de la cuenta. Al aceptar, el invitado protege su copia de la clave con su clave de cuenta, lo que permite recuperarla en otros dispositivos.
- **Jerarquía**. Los proyectos pertenecen a un espacio. Las tareas, las rutinas y los eventos pueden vincularse a un proyecto del mismo espacio. Una serie de eventos comparte el vínculo de todos sus tramos. En un espacio compartido, el propietario gestiona el acceso y los miembros editan proyectos, tareas, rutinas y eventos. Los miembros de una rutina compartida trabajan sobre la misma checklist.
- Usa libsodium para las operaciones sincronizadas y las envolturas de cuenta. El desbloqueo recordado usa una clave no exportable de Web Crypto para proteger una copia local de la clave maestra por proyecto y cuenta. Tras autenticar al usuario se verifica que la envoltura de recuperación sigue siendo la misma antes de abrir la copia local.

## 7. UX / Diseño

**Escritorio**: sidebar (Hoy, Próximos, Proyectos, Vistas guardadas) · zona central con la vista activa · panel derecho con el detalle del item · **paleta de comandos Ctrl+K** · atajos de teclado.

**Móvil**: barra inferior (Hoy, Calendario, Boards, Buscar) · botón flotante de **captura rápida** · detalle como hoja inferior · board con columnas en scroll horizontal por swipe.

**Vistas**: Lista (Hoy / Próximos / Sin fecha / por proyecto), Board (agrupado por `status` u otra propiedad), Calendario (mes/semana/día, arrastrar para reprogramar).

**Principios**: responsive desde el día uno con un único sistema de componentes · tema claro/oscuro · la captura de una tarea debe ser instantánea (<2 interacciones).

## 8. Estructura del repositorio (propuesta)

```
/
├─ apps/
│  ├─ web/            # React + Vite (PWA)  ← aquí vive casi todo al inicio
│  ├─ desktop/        # Tauri (fase 4)
│  └─ mobile/         # Capacitor (fase 4)
├─ packages/
│  ├─ core/           # modelos, HLC, ops, merge LWW, lógica pura (sin UI ni red)
│  ├─ storage/        # repositorios + implementación Dexie
│  ├─ sync/           # SyncEngine + SyncAdapter + adaptador Supabase
│  ├─ crypto/         # libsodium: claves, cifrado, envoltura
│  └─ ui/             # componentes compartidos
├─ supabase/          # migraciones SQL, políticas RLS
├─ CLAUDE.md          # este documento resumido
└─ pnpm-workspace.yaml
```

`packages/core` debe ser **TypeScript puro y testeable** (sin DOM, sin red): es donde están los bugs difíciles (HLC, merge, recurrencias).

## 9. Plan por fases

**Fase 0 – Setup**: monorepo, TS estricto, ESLint/Prettier, Vitest, CI básica, Vite + Tailwind + shadcn.

**Fase 1 – MVP local (web)**: modelo `Item/Project`, repositorios sobre Dexie, vista Lista y Board con dnd-kit, detalle con notas simples, captura rápida con chrono-node, paleta de comandos. *Sin red todavía.*

**Fase 2 – Calendario**: vista mes/semana, arrastrar para reprogramar, recurrencias con `rrule`.

**Fase 3 – Núcleo de sync + cripto** (la fase delicada):
1. `core`: HLC + ops + merge LWW por campo, con tests exhaustivos (property-based si es posible).
2. `crypto`: clave maestra, Argon2id, cifrado de ops, recovery key.
3. `sync`: outbox, `SyncAdapter` en memoria (para tests con 2-3 "dispositivos" simulados).
4. Adaptador Supabase + auth + RLS.
5. Pruebas de caos: offline, ediciones concurrentes, duplicados, dispositivo nuevo.

**Fase 4 – Empaquetado**: PWA instalable → Tauri (PC) → Capacitor (solo Android). Notificaciones locales para recordatorios.

**Fase 5 – Notion-like**: editor de bloques completo (TipTap + Yjs cifrado), propiedades personalizadas, vistas guardadas.

**Fase 6 – Colaboración**. Espacios compartidos, claves por espacio e invitaciones en la v0.16.

## 10. Reglas de trabajo para la IA

- Trabaja en **pasos pequeños**; tras cada paso, indica cómo verificarlo (comando de test o qué mirar en la UI).
- **Tests primero o a la par** en `packages/core`, `crypto` y `sync`. No avanzar de fase con tests en rojo.
- **TypeScript estricto**, sin `any` salvo justificación comentada.
- La UI **nunca** habla directamente con la red ni con Dexie: siempre a través de repositorios.
- No mezclar lógica de sync con componentes React.
- Antes de añadir una dependencia, explicar por qué y comprobar que está mantenida y funciona en web + Tauri + Capacitor.
- No inventar APIs: ante una librería nueva o cambiante (Supabase, Tauri 2, Capacitor, TipTap, dnd-kit), **consultar su documentación actual** en lugar de fiarse de memoria.
- Usa las bibliotecas de cifrado previstas en la sección 6. Versiona los cambios de formato y prepara una migración cuando proceda.
- Preferir soluciones simples; señalar explícitamente cualquier decisión que cierre puertas (formato de ops, esquema del servidor, formato de claves).
- Mantener este documento actualizado cuando cambie una decisión (sección "Decisiones tomadas" más abajo).

## 11. Decisiones tomadas / pendientes

**Tomadas**
- Desde la 0.23.2, la decoración de Navidad se muestra cada año del 15 de diciembre al 13 de enero según la fecha local. Se puede desactivar por dispositivo en **Ajustes → General**. Las luces y el paisaje quedan fijos si se activa **Reducir movimiento** en Organify o en el sistema.
- En Android y en la web se muestran las notas al abrir una versión nueva tras actualizar. Windows mantiene el aviso del instalador. Con la decoración activa, la primera entrada de cada temporada muestra una felicitación en ese dispositivo. Si hay notas de lanzamiento pendientes, aparecen debajo de la felicitación en la misma ventana.
- Desde la 0.23.1, **Inicio** admite **Todos los espacios** y permite elegir el espacio de destino al crear un proyecto. **Hoy** tiene acceso propio y reúne los eventos que coinciden con el día local, las rutinas pendientes de su ciclo y las tareas de hoy. Las repeticiones de tareas se calculan para la vista y conservan el estado de su serie. El calendario conjunto oculta por defecto los nombres de espacios.
- En la 0.23.0, **Todos los espacios** combina las suscripciones de Personal y los espacios disponibles de la cuenta activa. La identidad de la tarea en pantalla incluye el espacio. Las escrituras vuelven al repositorio de origen. El tablero conjunto agrupa por estado y las columnas propias se gestionan al abrir un espacio. El indicador de sincronización refleja las incidencias de todos los espacios incluidos.
- Un traslado guarda una solicitud persistente en origen. Tras sincronizar ambos espacios se comprueban la revisión de la tarea, sus etiquetas, el proyecto y la pertenencia al destino. La RPC `organify_move_task` valida dispositivos, generaciones, cursores y cuotas bajo los bloqueos de ambos historiales y confirma los dos lotes cifrados en una transacción. Los clientes reciben el resultado por descarga normal. Repetir un traslado confirmado se reconoce por el identificador del borrado. El destino recibe un identificador nuevo, una nota reconstruida a partir del contenido visible y etiquetas vinculadas por nombre. Las referencias de columna se quitan.
- El borrado de traslado guarda la revisión de los campos y una instantánea del vector de estado y las eliminaciones de Yjs. Si llega una edición tardía se ofrece recuperarla en origen y se bloquea la purga del proyecto. Los cambios del tablero posteriores al borrado del proyecto también bloquean su purga.
- La captura rápida usa el título literal por defecto. La detección opcional de fechas, la visibilidad de etiquetas y las confirmaciones emergentes se configuran por dispositivo en **Ajustes → General**.
- La cuarta migración de nube de la 0.22.0 establece un límite global real de 500 MB por defecto y conserva los importes globales personalizados. Los administradores pueden cambiarlo por otro número entero positivo de MB. La elección entre avisos y límites reales se mantiene para cuentas y espacios.
- El desglose de la nube mide las tablas, índices y secuencias de Organify, incluidos los avisos push si están instalados. El resto de la base incluye servicios de Supabase y posibles datos ajenos a Organify. Al añadir tablas, actualiza la lista de relaciones de `organify_cloud_usage` mediante una migración.
- La barra lateral de la 0.22.0 permite alternar entre **Mi cuenta** y **Nube global** si se administra el proyecto. El panel muestra ambos consumos y el espacio restante cuando existe una cuota. Si solo la cuenta tiene cuota, se muestra primero su consumo. La selección se guarda por dispositivo y solo se usa cuando la cuenta tiene acceso a esas estadísticas.
- La segunda migración de nube de la 0.22.0 permite elegir avisos o bloqueo de subidas por proyecto, cuenta predeterminada, cuenta concreta, Personal o espacio compartido. Las excepciones de cuenta sustituyen a la cuota predeterminada. Se comprueba cada límite real aplicable, sin reservar capacidad. Los administradores pueden ver correos, identificadores, propietarios y consumos globales e individuales. El directorio solo se solicita al abrir la gestión de cuotas. El servidor nunca devuelve el nombre cifrado ni las claves en ese directorio. Un propietario puede configurar sus espacios dentro de su cuota salvo los protegidos por administración. El servidor serializa las subidas por propietario y comprueba solo operaciones nuevas. El rechazo de un lote mantiene la cola local y permite descargar otros cambios.
- La 0.22.0 añade **Ajustes → Nube y sincronización** y un acceso encima de la versión. El avatar conserva el estado de sincronización. Cada instalación puede conectarse a un proyecto propio con la guía de Inicio. El administrador de almacenamiento se designa desde SQL y ve el tamaño de la base PostgreSQL. Las demás cuentas ven los bytes del historial cifrado personal y de los espacios que poseen. Cada miembro puede consultar el historial de los espacios a los que pertenece. El cliente resuelve sus nombres. Las cuotas en MB se configuran manualmente en el proyecto. Desde la 0.23.0 se oculta la etiqueta de región y se conserva su valor al guardar cuotas para mantener la compatibilidad con las RPC existentes. La consulta opcional de estadísticas se ejecuta al desbloquear, cada cinco minutos con la app visible, al recuperar la conexión o al actualizar manualmente.
- La 0.21.0 permite personalizar las columnas del Tablero general y de cada proyecto. Cada columna corresponde a uno de los tres estados de tarea. Las etiquetas se comparten dentro del espacio y permiten filtrar en Tareas, Tablero y Calendario. En móvil se puede elegir entre columnas desplegables o una columna por pantalla.
- La 0.20.0 permite activar **Abrir el editor al crear** en Ajustes → General. La opción se guarda por dispositivo y viene desactivada. Al activarla, la captura rápida abre la edición de la tarea guardada y los formularios de alta abren la edición de la rutina o del evento guardado. Para un evento repetible, se abre la edición de toda la serie.
- La 0.20.0 añade **Ajustes → Importar y exportar**. El JSON de Organify contiene el estado de un espacio, de un proyecto con sus elementos o de una selección con sus proyectos vinculados. Conserva las notas en bloques, el historial de las rutinas y los tramos y excepciones de los eventos. Una exportación completa incluye el nombre y la apariencia del espacio como metadatos. El archivo se guarda en texto legible. La importación valida los datos, muestra un recuento y crea copias en un espacio existente en una transacción local. Los nuevos identificadores mantienen los vínculos entre las copias. Los espacios compartidos distribuyen el contenido importado a sus miembros mediante la sincronización habitual.
- En la 0.19.0, duplicar usa D y borrar usa C por defecto; E, R y N editan, renombran y crean tareas, rutinas o eventos. Los atajos actúan sobre el elemento bajo el cursor o con foco de teclado, incluidos eventos en agenda y calendario; E/R/C piden alcance en series repetibles. Duplicar se ofrece en los menús de los elementos y se retira de las vistas previas. Las preferencias anteriores con el borrado en D y sin la acción duplicar se adaptan al nuevo mapa, conservando el resto de asignaciones y evitando colisiones. El seguimiento del índice de versiones desplaza la cabecera de un grupo cerrado y conserva su estado, sin expandirlo automáticamente.
- En la 0.19.0, `S` abre o cierra la barra lateral, también con el menú móvil abierto, y puede reasignarse en Ajustes. El botón circular Volver arriba es opcional, se activa por dispositivo y respeta movimiento reducido. Las listas de tareas permiten marcar o desmarcar tareas con `M` bajo el cursor o desde su menú. Una etiqueta en cursiva «Marcada» aparece a la izquierda del selector de estado. La paleta permite borrarlas con confirmación; la selección conserva las tareas ocultas por filtros y se vacía al cambiar de espacio. Ordenar por fecha, nombre o estado (ascendente/descendente) es una preferencia del dispositivo, conserva el orden habitual como alternativa y deja las tareas sin fecha al final. El índice de versiones mantiene visible la versión que se está leyendo.
- En la 0.19.0, borrar un proyecto desde Inicio o el sidebar elimina lógicamente sus tareas, rutinas y series completas de eventos en una transacción, con confirmación. Las tareas se duplican con sus campos, estado, propiedades y notas en bloques, con identificador y orden nuevos; no copian recordatorios del dispositivo. Las rutinas duplican la programación vigente para el siguiente ciclo, empiezan hoy y no copian checks, pausas ni historial. Los eventos abren un formulario con una copia de la ocurrencia seleccionada; se puede añadir una repetición nueva y no se copian excepciones ni cortes de la serie original.
- En la 0.19.0, las descripciones en bloques de las tareas son borradores por defecto: Guardar confirma campos y actualizaciones Yjs en la misma transacción; Cancelar, cerrar o Escape descartan solo los cambios locales pendientes. Los cambios remotos siguen llegando al editor y se fusionan al guardar. El ajuste opcional **Guardar notas de tareas al vuelo** recupera el guardado inmediato solo para la descripción; su texto explica que Cancelar no revierte esas notas si está activado. La captura rápida crea sin abrir el editor, limpia el texto y conserva el foco para seguir añadiendo tareas.
- Las tarjetas de proyectos ofrecen un ajuste opcional para mostrar siempre el total de tareas y las pendientes en una última línea fija, conservando la descripción y su desplazamiento por separado. El botón **Reordenar proyectos**, a la izquierda de **Crear proyecto** en el sidebar, abre una ventana con arrastre y flechas de subir/bajar. El orden se guarda por espacio en este dispositivo y se aplica al sidebar y a las tarjetas de Inicio. Sustituye la selección de proyectos prioritarios en Ajustes; los proyectos seleccionados previamente se recuperan como prefijo del orden. Los proyectos nuevos se añaden al final y los que desaparecen se omiten, incluso mientras la ventana permanece abierta. Desde la 0.23.1 el mismo diálogo permite limitar los proyectos visibles por espacio y ocultar proyectos. En Todos los espacios permite también ordenar y ocultar espacios. Cada grupo se puede contraer desde su nombre en la barra lateral. El límite, los pliegues y la visibilidad no filtran el contenido de Inicio. El panel personal abre tareas y eventos en su espacio de origen. Incluye todas las tareas pendientes de hoy y en curso y las ocurrencias de los próximos 14 días. Las listas largas se desplazan dentro de su tarjeta. Desde Personalizar puedes elegir y ordenar los módulos por dispositivo con arrastre o flechas. Los módulos ocultos mantienen su posición al reactivarlos. También puedes activar Rutinas pendientes para consultar el ciclo actual de las rutinas diarias y semanales y marcar sus pasos. El módulo comparte con Hoy la selección de rutinas activas sin completar.
- En la 0.18.0, las tarjetas sitúan el menú de tres puntos junto al título, con **Personalizar** y, para espacios, **Marcar como activo** sin salir de Inicio. El check anterior se mantiene por defecto. En **Ajustes → General → Tarjetas de Inicio** se puede activar el desplazamiento automático de descripciones largas (pausa de tres segundos al principio y al final, solo mientras son visibles y respetando movimiento reducido) y ocultar las etiquetas de portada. Con portadas limpias solo se ve siempre el check morado activo; el check inactivo aparece al pasar el ratón o con foco de teclado, y el menú permite la misma acción en móvil. El sidebar puede priorizar proyectos por espacio y mantiene visible el proyecto abierto. Las preferencias son del dispositivo. El encuadre ofrece imagen completa o relleno, zoom y posición en ambos ejes: solo sincroniza los valores al guardar, sin almacenar imágenes en Supabase.
- En la 0.18.0, espacios (incluido Personal) y proyectos tienen descripción y portada editables desde **Personalizar** en sus tarjetas de Inicio. Los proyectos también ofrecen estos campos al crearlos y en **Personalizar** del sidebar. Hay cinco imágenes preestablecidas incluidas en la caché offline, o una URL HTTP/HTTPS externa con vista previa y portada predeterminada si falla la carga. La URL y la descripción viajan por el historial cifrado existente; las imágenes externas se descargan directamente desde su origen, sin enviar la cabecera Referer, y necesitan conexión. Todos los miembros de un espacio compartido pueden editar su descripción y portada, igual que los proyectos. Los campos se resuelven por separado con LWW y se reconstruyen desde las réplicas para conservar la compatibilidad con los clientes anteriores.
- En curso incluye las tareas con estado `doing` y las pendientes que estén dentro de su intervalo de inicio y duración estimada; excluye completadas y eliminadas. El color personalizado de un evento tiene prioridad sobre el del proyecto, que se hereda en el calendario cuando no hay color explícito. Son criterios de presentación, sin nuevas operaciones sincronizadas.
- En la 0.17.1, el sidebar agrupa las secciones generales bajo **Espacio de trabajo**: Tareas (solo lista), Rutinas, Eventos, Tablero y Calendario. Incluyen todos los proyectos y los elementos sin proyecto del espacio activo. Cada proyecto ofrece esas mismas cinco secciones, limitadas a su contenido. Cambiar de proyecto desde el sidebar conserva la sección y restablece los filtros de búsqueda y estado. Tablero organiza tareas por estado y Calendario reúne tareas y eventos; ambos permiten seguir creando y editando tareas. El ajuste de entrada ofrece estos destinos independientes y sustituye la presentación predeterminada de tareas; las preferencias anteriores de tablero/calendario se interpretan como el nuevo destino al entrar en tareas.
- En la 0.17.0, la aplicación principal arranca siempre en Inicio. El tick de cada tarjeta permite cambiar el espacio activo sin salir de Inicio; el resto de la tarjeta abre la vista predeterminada. Al cambiar desde el breadcrumb se conserva por defecto la sección, la bandeja y la presentación de tareas; se descarta el proyecto del espacio anterior y se abre la sección general equivalente. Esta conservación puede desactivarse para aplicar la vista de entrada y la presentación de tareas configuradas por dispositivo. Las tareas sin duración se representan como marcas puntuales en el calendario; las duraciones reales pueden cruzar medianoche.
- En la 0.10.0 Rutinas añade checklists diarias y semanales, accesibles también desde Hoy. La zona horaria de creación fija los límites de cada ciclo y las marcas se sincronizan por paso y ciclo. Los cambios de frecuencia o pasos y las pausas se aplican a partir del siguiente ciclo.
- En la 0.6.0 se retiraron de la interfaz las vistas guardadas y la edición de propiedades personalizadas. Se conservan los datos existentes y el protocolo de sincronización.
- Nombre: **Organify**. Scope de paquetes sugerido: `@organify/*` (core, storage, sync, crypto, ui).
- TypeScript + React + Vite, web/PWA primero, Tauri (PC) y Capacitor (solo Android) después.
- **FullCalendar** para el calendario (plugins MIT, detrás de `<CalendarView>`).
- **TipTap + Yjs** para las notas en bloques.
- **iOS nativo descartado** por ahora. iPhone y iPad usan la PWA añadida a la pantalla de inicio, que también recibe avisos push. La PWA instalada pide almacenamiento persistente con `navigator.storage.persist()`.
- Dexie (IndexedDB) como almacenamiento local inicial, detrás de repositorios.
- Sync por log de operaciones cifradas sobre Supabase (servidor tonto).
- LWW por campo con HLC + Yjs para notas.
- E2EE con libsodium, clave maestra + passphrase (Argon2id) + clave de recuperación.
- **Compactación del historial** compatible con el protocolo 1 (sección 5.5).
- **SQLite**: no se migra de entrada (criterios abajo).

**Cuándo migrar de Dexie a SQLite (revisar tras la Fase 4, con datos reales)**
Solo migrar si se cumple alguno de estos disparadores:
- Rendimiento: las vistas con decenas de miles de items se notan lentas pese a índices en Dexie.
- Consultas complejas (joins, agregaciones, vistas guardadas muy elaboradas) que se vuelven incómodas en IndexedDB.
- Se quiere búsqueda de texto completo (FTS5) en lugar de MiniSearch en memoria.
- Problemas de fiabilidad del almacenamiento en alguna plataforma. Al descartar iOS desaparece el riesgo principal (que el sistema borre IndexedDB); aun así, pedir almacenamiento persistente con `navigator.storage.persist()`, y recordar que el servidor conserva el log cifrado como copia.
Si llega el momento, el cambio queda confinado a `packages/storage` gracias a la interfaz de repositorio.

- **Avisos push en la PWA** (Android, escritorio e iOS 16.4+ instalada): opcionales por dispositivo. Una Edge Function de Supabase (`organify-push`), invocada por `pg_cron` cada minuto, envía Web Push con VAPID y cifrado aes128gcm implementados con Web Crypto, sin dependencias. El contenido es genérico: el servidor no conoce la tarea, solo la hora y un identificador aleatorio. Tauri y Capacitor siguen con avisos nativos.

**Pendientes**
- Ninguna decisión bloqueante para empezar.
