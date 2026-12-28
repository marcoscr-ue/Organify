# Organify Packages en Cloudflare Pages

El repositorio contiene el código y las traducciones. Pages publica únicamente los archivos generados en `catalog/dist`. El cliente descarga el índice al abrir el globo y el JSON al instalar o actualizar un idioma. Estos archivos son públicos. No añadas claves de Supabase, credenciales ni datos de usuarios al catálogo ni a las variables de Pages.

## 1. Preparar GitHub

Desde la raíz del repositorio ejecuta `node catalog/build.mjs` y `corepack pnpm test`. Comprueba que [el directorio catalog en main](https://github.com/marcoscr-ue/Organify/tree/main/catalog) ya contiene `build.mjs`, `_headers` y `languages/v1/es.json` antes de elegir esa rama en Pages. El primer despliegue necesita que esos cambios estén en GitHub. Integra la rama de trabajo por el flujo habitual de revisión. No hace falta publicar una versión de la app para que Pages pueda leer el catálogo.

## 2. Vincular Cloudflare y GitHub

1. Entra en [Cloudflare](https://dash.cloudflare.com/). En **Workers & Pages**, elige **Create application**. Abajo, sigue **Get started** o **Continue to Pages** y elige **Import an existing Git repository**.
2. Elige **GitHub**. Autoriza la aplicación **Cloudflare Workers & Pages** con tu cuenta. Instálala en **marcoscr-ue** y limita el acceso mediante **Only select repositories** a **Organify**. Si ya estaba instalada, revisa [las instalaciones de GitHub](https://github.com/settings/installations) y añade el repositorio a su configuración.
3. Selecciona **marcoscr-ue/Organify** y pulsa **Begin setup**. Configura los campos de la tabla y pulsa **Save and Deploy**.

| Campo                  | Valor                                  |
| ---------------------- | -------------------------------------- |
| Project name           | `organify-packages` si está disponible |
| Production branch      | `main`                                 |
| Framework preset       | `None`                                 |
| Root directory         | `catalog`                              |
| Build command          | `node build.mjs`                       |
| Build output directory | `dist`                                 |

La ruta de salida se interpreta desde el directorio raíz elegido. El generador usa solo Node.js. El proyecto de Pages no necesita un dominio propio, tokens de despliegue en GitHub ni acceso a Supabase.

4. En **Settings → Build → Build watch paths** sustituye el patrón de inclusión global por `catalog/*` para evitar despliegues al editar otras partes del monorepositorio. Deja vacías las exclusiones. En **Branch control** puedes desactivar las vistas previas si solo quieres desplegar producción.
5. Abre la dirección estable del proyecto. Debe mostrar **Organify Packages**. El enlace **Language catalog v1** debe mostrar el índice JSON con `es`, su revisión, número de bytes y SHA-256. No uses la dirección temporal de una compilación concreta.

Referencias de Cloudflare sobre [integración Git](https://developers.cloudflare.com/pages/get-started/git-integration/), [permisos de GitHub](https://developers.cloudflare.com/pages/configuration/git-integration/github-integration/), [filtros por ruta](https://developers.cloudflare.com/pages/configuration/build-watch-paths/) y [cabeceras](https://developers.cloudflare.com/pages/configuration/headers/).

## 3. Conectar PWA, Windows y Android

1. En [las variables de Actions de Organify](https://github.com/marcoscr-ue/Organify/settings/variables/actions) elige **New repository variable**. También se llega desde **Settings → Secrets and variables → Actions → Variables**.
2. Pon `VITE_LANGUAGE_CATALOG` como nombre y la URL estable seguida de `/languages/v1/` como valor. Si obtuviste el nombre propuesto, será `https://organify-packages.pages.dev/languages/v1/`. Sustituye el dominio si es diferente. No añadas `index.json`. Es una [variable pública de compilación](https://docs.github.com/en/actions/how-tos/write-workflows/choose-what-workflows-do/use-variables).
3. Guarda y ejecuta **Actions → Comprobar catálogo de Cloudflare → Run workflow** en `main` tras finalizar el despliegue. El flujo comprueba HTTPS, CORS, tipo de contenido, revisión, bytes e integridad frente al mismo código que generó el catálogo.
4. Compila los tres clientes usando los flujos habituales de publicación una vez configurada la variable. Un binario ya construido conserva su URL anterior. Con el dominio estable, las revisiones posteriores de las traducciones se publican al integrar los cambios del catálogo en `main`.

## 4. Comprobar desde PowerShell

Desde la misma revisión desplegada, sustituye el dominio de ejemplo por el asignado.

```powershell
$env:VITE_LANGUAGE_CATALOG = "https://organify-packages.pages.dev/languages/v1/"
node catalog/build.mjs
node catalog/check.mjs
corepack pnpm dev
```

La variable de esta sesión también se puede definir en `apps/web/.env.local` para desarrollo. En una instalación nueva en inglés abre el globo y comprueba la petición a `index.json`. Instala Español, comprueba la petición a `es.json` y vuelve a abrir la app. Para verificar el arranque offline usa una compilación de producción con el service worker activo. Consulta [Idiomas](IDIOMAS.md) para probar la migración.

Si el índice devuelve HTML o 404, comprueba la rama, la raíz, el directorio de salida y la URL. Si falta CORS, comprueba que Pages recibió `_headers` en la raíz de la salida y que no hay una pantalla de autenticación delante de los JSON. Si el hash difiere, compara el commit desplegado con el usado por el comprobador y espera a que concluya la publicación.
