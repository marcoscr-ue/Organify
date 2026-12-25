# Memoria de Organify en Windows

Auditoría local del 23 de diciembre de 2026.

**Parche aplicado a la interfaz compartida de la versión 0.23.2 en desarrollo.** Con 1.000 tareas y la decoración animada, la mediana en Inicio bajó de 427,5 a 186,0 MiB. Durante la navegación intensiva todavía se registró un pico de 978,5 MiB. La mayor variación se produjo en el renderizador de WebView2. El proceso nativo de Organify se mantuvo alrededor de 4–5 MiB.

No apareció una acumulación progresiva de nodos ni de escuchas de eventos tras la recolección. Sí quedó RAM privada por encima del arranque. La opción con mayor ahorro en las pruebas fue limitar las filas y tarjetas montadas. Ese cambio sigue siendo experimental.

## Inicio en reposo

Cuatro instancias de producción en paralelo, cada una con su propio perfil de 1.000 tareas. Sin depurador ni recolección de basura forzada. La tabla muestra RAM privada residente en MiB. La mediana y el intervalo corresponden a las 11 lecturas entre los segundos 62 y 105 de cada ejecución.

| Interfaz en Windows                          | Mediana | Mínimo y máximo |
| -------------------------------------------- | ------: | --------------: |
| 0.23.0                                       |   191,0 |     188,8–198,8 |
| 0.23.2 en desarrollo, decoración animada     |   427,5 |     423,8–433,3 |
| 0.23.2 con **Reducir movimiento**            |   203,7 |     203,5–212,0 |
| 0.23.2 con el parche y la decoración animada |   186,0 |     185,5–189,8 |

En esta prueba, el parche ahorró **241,5 MiB (56 %)** frente a la misma versión animada. La diferencia se observó en una ejecución por variante. La decoración no estaba en la 0.23.0 instalada.

El volumen de datos ya influía en la 0.23.0. En arranques separados, a los 14 segundos, Inicio usó **114 MiB sin tareas, 121 con 100 y 177 con 1.000**. Es una lectura por tamaño.

## Qué cambia el parche

1. [WorkspaceApp](../apps/web/src/app.tsx) usaba `layout === "list"` también en Inicio, Rutinas y Eventos. El atributo `hidden` ocultaba el panel pero React seguía creando las filas. El parche monta la lista solo con `section === "tasks"`, incluido Hoy. En Inicio los elementos HTML y SVG bajaron de 41.476 a 3.810.
2. [Dropdown](../apps/web/src/components/ui/dropdown.tsx) crea las acciones de cada tarea al abrir su menú. En Todas se mantuvieron las 1.000 filas, los elementos bajaron de 39.005 a 16.005 y la memoria de JavaScript pasó de 29,8 a 13,4 MiB.

Para comparar las vistas con menos influencia de la memoria pendiente de liberar, automaticé la navegación y pedí una recolección de basura de JavaScript antes de cada lectura. Estas medianas de tres arranques por variante, en MiB, se comparan entre sí dentro de esta segunda prueba.

| Interfaz en Windows  | Inicio | Todas | Vuelta a Inicio |
| -------------------- | -----: | ----: | --------------: |
| 0.19.0               |  173,6 | 226,6 |           201,7 |
| 0.23.0               |  178,3 | 237,4 |           211,4 |
| 0.23.2 en desarrollo |  204,1 | 257,8 |           235,4 |
| 0.23.2 con el parche |  143,4 | 207,8 |           182,7 |

En Windows se comprobó la navegación, la captura rápida, el marcado de tareas, la apertura y el cierre de menús, Escape y la recuperación del foco. Tras aplicar el parche pasaron TypeScript, ESLint, la compilación web y las 232 pruebas del repositorio, incluidas [dos pruebas del menú](../apps/web/src/components/ui/dropdown.test.tsx). Se mantuvieron los formatos de almacenamiento y sincronización.

## Investigación de los picos de 800 MiB

En la primera auditoría, 32 vueltas por Todas → Tablero → Calendario → Inicio alcanzaron 861 MiB en la 0.23.0 y 808 MiB en la 0.23.2 con el parche. Los picos ya se producían antes de introducir la decoración navideña.

### Navegación sin forzar la recolección

Se repitió el recorrido en la 0.23.2 parcheada con 1.000 tareas. Después de montar cada vista se esperaron 125 ms. Se midió la RAM privada del árbol de procesos desde Windows cada 205–235 ms de mediana, según la ejecución. El pico es el máximo muestreado. La última columna corresponde a una recolección solicitada desde las herramientas de diagnóstico **después** del minuto de reposo en Inicio. Todas las cifras están en MiB.

| Movimiento | Interfaz        | Vueltas |  Pico | Fin del recorrido | Reposo 60 s | Tras recolección |
| ---------- | --------------- | ------: | ----: | ----------------: | ----------: | ---------------: |
| Animado    | Completa        |     160 | 978,5 |             903,7 |       779,9 |            285,9 |
| Animado    | Límite simulado |     160 | 284,7 |             274,3 |       175,7 |            167,9 |
| Reducido   | Completa        |      64 | 528,7 |             523,4 |       237,4 |            228,6 |
| Reducido   | Límite simulado |      64 | 263,0 |             263,0 |       164,4 |            163,2 |

El límite de prueba mantuvo las 1.000 tareas cargadas y dibujó como máximo 60 filas de la lista, 20 tarjetas por columna y 12 tareas por módulo de Inicio. Se comprobó el número de filas y tarjetas en cada cambio de vista. La simulación omite el resto de elementos en pantalla y solo sirve para estimar el ahorro. Una versión utilizable necesita paginación o desplazamiento virtual. No se ha incorporado ese límite a la aplicación.

En el pico de 978,5 MiB, el renderizador de WebView2 ocupaba **875,6 MiB**, el proceso de GPU 53,6 y Rust 4,3. Ocurrió a los 12,3 segundos. En las vueltas 16, 64, 96 y 160 se registraron 963,2, 913,2, 897,4 y 903,7 MiB. A los 5 segundos de reposo, el contador de nodos ya había bajado de 125.792 a 5.545. Al minuto, JavaScript usaba 11,5 MiB y el renderizador aún ocupaba 691,8. La recolección liberó 494 MiB del total. Esa diferencia no se puede atribuir íntegramente a objetos de JavaScript.

El ritmo importa. Con 1,5 segundos de espera por vista y 12 vueltas animadas, el pico fue de 502,3 MiB. Tras 30 segundos de reposo quedaban 389,3 y tras la recolección, 180,2. Cada fila de la tabla y esta prueba corresponden a una ejecución. El momento en que WebView2 libera memoria y la carga del equipo varían. Conviene comparar cada simulación con la ejecución completa del mismo número de vueltas.

### Búsqueda de objetos retenidos

En otra sesión animada de 160 vueltas se solicitó la recolección entre tandas, sin tomar capturas del montón. La RAM privada tras la recolección pasó de 215,9 MiB en la vuelta 16 a 266,8 en la 64. Después se estabilizó en **277,2, 279,6 y 273,2 MiB** en las vueltas 96, 128 y 160. En esos tres puntos se contaron 5.545 nodos y 687 escuchas de eventos.

Para aislar las vistas se desactivó el movimiento y se volvió a Inicio en cada vuelta. Se compararon [capturas de memoria de JavaScript y DOM](https://developer.chrome.com/docs/devtools/memory-problems/heap-snapshots#comparison) después de solicitar dos recolecciones en la vuelta 4 y en la última. Las lecturas de RAM se hicieron antes de cada captura. Obtener una captura altera el uso de memoria, por lo que se excluyeron los picos de estas sesiones.

| Vista visitada desde Inicio          | Vueltas | JS en MiB, vuelta 4 → final | Nodos en ambas | Escuchas en ambas | RAM privada en MiB, vuelta 4 → final |
| ------------------------------------ | ------: | --------------------------: | -------------: | ----------------: | -----------------------------------: |
| Todas                                |      96 |                   9,2 → 9,5 |          5.544 |               685 |                        168,9 → 265,5 |
| Tablero                              |      96 |                   8,6 → 9,2 |          5.544 |               685 |                        166,4 → 261,4 |
| Calendario sin fechas                |      96 |                   8,9 → 9,7 |          5.544 |               685 |                        155,0 → 214,2 |
| Calendario con 1.000 tareas fechadas |      48 |                   9,2 → 9,9 |          5.728 |               708 |                        171,9 → 250,4 |
| Abrir y cerrar el editor sin editar  |      96 |                  9,5 → 10,5 |          5.544 |               685 |                        152,6 → 180,3 |

Las diez capturas tenían cero nodos marcados como desconectados. El tamaño de los objetos registrados creció entre 478 y 1.153 KiB por prueba. La mayor parte correspondió a código compilado. El número de funciones retenidas se mantuvo estable o descendió.

**Diagnóstico.** El patrón observado encaja con la creación y retirada de muchos elementos y con memoria que WebView2 tarda en devolver. No hay evidencia de una fuga sostenida de objetos JavaScript o nodos en estos recorridos. Sigue sin explicarse toda la RAM residual del renderizador. Las capturas no cubren todas sus asignaciones nativas. Para investigar una posible fuga lenta habría que medir durante horas el mismo recorrido con pausas, comparar los mínimos tras el reposo y perfilar las asignaciones nativas si esos mínimos siguen subiendo. Forzar recolecciones formó parte de la investigación y queda fuera del código de la aplicación.

## Opciones para bajar más el consumo

1. **Reducir el número de tareas que se dibujan.** Con el movimiento reducido, la mediana de tres arranques por variante, con recolección antes de cada lectura, bajó de 199,7 a 131,7 MiB en Todas y de 194,7 a 134,2 MiB en Tablero. En Inicio bajó de 134,1 a 124,8. Una primera opción es paginar por columna y ofrecer «Ver todas» en Inicio. El desplazamiento virtual mantiene la navegación continua y exige comprobar alturas variables, foco, teclado, arrastre y selección múltiple. Búsqueda y filtros deben seguir recorriendo el conjunto completo.
2. **Reducir movimiento.** En la 0.23.2 se puede activar en Ajustes → General. Tras 48 vueltas animadas y 15 segundos en Inicio, al activar la opción la RAM pasó de 574,6 a 233,1 MiB en otros 15 segundos y a 234,9 al minuto, sin solicitar recolección. En pruebas independientes de 32 vueltas, animar solo la cabecera dejó 466,2 MiB tras 30 segundos y animar solo la guirnalda dejó 224,3. Conviene probar una cabecera estática al perder visibilidad. El efecto observado en reposo varía entre sesiones.
3. **Cargar módulos al abrirlos.** Se ensayó la carga diferida de tablero, calendario, editor y análisis de fechas. El archivo principal pasó de 2.570 a 1.771 kB minificado. La mediana en Inicio bajó de 134,1 a 129,3 MiB. El tablero pasó de 194,7 a 207,3 MiB. Tiene menor prioridad para reducir RAM y puede retrasar la primera apertura.

### Otros costes observados

**Ventanas y bandeja.** En la 0.23.0, abrir dos tareas en ventanas independientes elevó la RAM de 180 a 261 MiB. Cerrarlas la devolvió a 183 MiB. Abrir aparte el tablero añadió 114 MiB. [Minimizar a la bandeja](../apps/desktop/src-tauri/src/main.rs) mantuvo las 1.000 filas montadas. Conviene evitar actualizaciones visuales en segundo plano conservando los [recordatorios](../apps/web/src/reminders.ts) y la sincronización.

**Desbloqueo.** Una [creación de clave](../packages/crypto/src/index.ts) local con frase ficticia elevó el proceso de renderizado de 48 a 113 MiB. Repetirla lo mantuvo cerca de 113 MiB. Coincide con los 64 MiB configurados para Argon2id. El [desbloqueo recordado](../apps/web/src/sync-connection.ts) sigue otra ruta. Conservar los parámetros criptográficos.

## Repetir la medición en la instalación habitual

Con Organify abierto, ejecutar desde la raíz en PowerShell para registrar unos diez minutos. Si hay varias instancias, añadir `-ProcessId` con el PID elegido.

```powershell
.\apps\desktop\measure-memory.ps1 -Samples 120 -IntervalSeconds 5 |
  Export-Csv -UseCulture -Encoding UTF8 -Path "$env:TEMP\organify-ram.csv"
```

Anotar las horas de cada cambio de vista. Volver a Inicio, abrir y cerrar una ventana independiente y dejar Organify en la bandeja varios minutos. Comparar la misma vista y el mismo número de ventanas tras el reposo.

[El script](../apps/desktop/measure-memory.ps1) solo consulta contadores de Windows. `PrivateRamMiB` suma la RAM privada de Organify y sus procesos WebView2. Excluye páginas compartidas y otras aplicaciones. `PrivateCommitMiB` mide memoria privada comprometida y puede superar la RAM residente. Son lecturas distintas y no se suman. Véase la [guía de rendimiento de WebView2](https://learn.microsoft.com/en-us/microsoft-edge/webview2/concepts/performance).

## Alcance

Windows 11, WebView2 159.0.4402.78, ventana de 1.200 × 800 sin foco y fuera del área de trabajo. Se compiló el mismo código Rust en modo de producción con las interfaces de las etiquetas `v0.19.0` y `v0.23.0`, la copia local 0.23.2 y las variantes de prueba. Se usaron perfiles aislados y, para los recorridos automatizados, el protocolo de depuración de WebView2. Se descartaron los recorridos interrumpidos por tiempos de espera y se repitieron las pruebas afectadas.

Las tareas sintéticas tenían título y alternaban entre pendiente, en curso y hecha, sin notas, proyectos ni etiquetas. La única prueba con fechas distribuyó los vencimientos entre los días 1 y 28 del mes visible. No se midieron cuentas reales, red, espacios compartidos, compactación, Android ni la PWA.
