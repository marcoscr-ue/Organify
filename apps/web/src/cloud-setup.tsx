import { useState } from "react";
import { Button } from "@/components/ui/button";
import syncSQL from "../../../supabase/migrations/202611150001_sync.sql?raw";
import protocolSQL from "../../../supabase/migrations/202611160001_sync_protocol.sql?raw";
import workspacesSQL from "../../../supabase/migrations/202611250001_shared_workspaces.sql?raw";
import usageSQL from "../../../supabase/migrations/202612130001_cloud_usage.sql?raw";
import quotasSQL from "../../../supabase/migrations/202612130002_cloud_quotas.sql?raw";
import saveSQL from "../../../supabase/migrations/202612130003_cloud_settings_save.sql?raw";
import limitSQL from "../../../supabase/migrations/202612130004_cloud_limit.sql?raw";

const quotaUpgradeSQL = [quotasSQL, saveSQL, limitSQL].join("\n\n");
const cloudSQL = [usageSQL, quotaUpgradeSQL].join("\n\n");
const setupSQL = [syncSQL, protocolSQL, workspacesSQL, cloudSQL].join("\n\n");

export function UpgradeQuotas() {
  return (
    <div className="grid gap-2 rounded-xl bg-panel p-3">
      <h4 className="font-semibold">Activa las cuotas personalizadas</h4>
      <p>
        Ya tienes estadísticas. Ejecuta el script de cuotas en el editor SQL de
        Supabase y pulsa Actualizar. El límite global pasará a ser real. Se
        conservará el importe actual o se aplicarán 500 MB si estaba vacío.
      </p>
      <CopySQL label="Copiar migración de cuotas" sql={quotaUpgradeSQL} />
    </div>
  );
}

export function CloudLimitUpgrade() {
  return <CopySQL label="Copiar migración del límite global" sql={limitSQL} />;
}

function CopySQL({ label, sql }: { label: string; sql: string }) {
  const [state, setState] = useState<"copied" | "manual">();
  return (
    <div className="grid min-w-0 gap-2">
      <button
        className="justify-self-start text-left font-semibold text-accent-ink hover:underline"
        type="button"
        onClick={async () => {
          try {
            await navigator.clipboard.writeText(sql);
            setState("copied");
          } catch {
            setState("manual");
          }
        }}
      >
        {label}
      </button>
      {state === "copied" && (
        <span role="status" className="text-xs text-success">
          SQL copiado. Ejecútalo en el editor SQL de tu proyecto.
        </span>
      )}
      {state === "manual" && (
        <textarea
          className="field min-w-0"
          aria-label={label}
          readOnly
          onFocus={(e) => e.target.select()}
          value={sql}
        />
      )}
    </div>
  );
}

export function CloudSetup({
  projectUrl,
  signedIn,
  onAccount,
}: {
  projectUrl?: string;
  signedIn: boolean;
  onAccount: () => void;
}) {
  const [path, setPath] = useState<"existing" | "new">("existing");
  return (
    <div className="grid gap-4">
      <div className="rounded-xl bg-panel p-4">
        <h4 className="font-semibold">
          {projectUrl ? "Continúa con tu cuenta" : "Conecta tu propio Supabase"}
        </h4>
        <p className="mt-1 text-muted">
          {projectUrl ??
            "Sincroniza tus dispositivos y comparte espacios con cifrado de extremo a extremo. También puedes seguir trabajando solo en este dispositivo."}
        </p>
      </div>
      {!projectUrl && (
        <>
          <div className="flex flex-wrap gap-1">
            <button
              type="button"
              className="nav-link"
              aria-pressed={path === "existing"}
              onClick={() => setPath("existing")}
            >
              Tengo un proyecto o invitación
            </button>
            <button
              type="button"
              className="nav-link"
              aria-pressed={path === "new"}
              onClick={() => setPath("new")}
            >
              Crear un proyecto
            </button>
          </div>
          {path === "new" ? (
            <div className="grid gap-2">
              <h4 className="font-semibold">1. Prepara Supabase</h4>
              <p>
                En supabase.com, crea un proyecto vacío. Abre SQL Editor y
                ejecuta el siguiente script una sola vez. Incluye la
                sincronización, los espacios compartidos y las estadísticas.
              </p>
              <CopySQL
                label="Copiar SQL para un proyecto nuevo"
                sql={setupSQL}
              />
              <p>
                En Authentication → Users, crea una cuenta con correo confirmado
                para cada persona.
              </p>
            </div>
          ) : (
            <p>
              Usa un proyecto preparado para Organify. Si te han invitado, pide
              a quien lo administra la URL, la clave pública y una cuenta en ese
              mismo proyecto. Una vez dentro, abre Añadir espacio → Aceptar
              invitación.
            </p>
          )}
          <div>
            <h4 className="font-semibold">
              {path === "new" ? "2. " : ""}Vincula el proyecto
            </h4>
            <p className="mt-1 text-muted">
              En Cuenta, introduce la URL del proyecto y la clave pública de
              Supabase (publishable o anon). Nunca uses una clave secreta.
            </p>
          </div>
        </>
      )}
      <div>
        <h4 className="font-semibold">
          {!projectUrl && path === "new" ? "3. " : ""}
          {signedIn
            ? "Desbloquea tus datos"
            : "Inicia sesión y activa el cifrado"}
        </h4>
        <p className="mt-1 text-muted">
          En el primer dispositivo, marca la opción de configuración inicial.
          Elige una frase distinta de tu contraseña y guarda la clave de
          recuperación en un lugar seguro. En los demás dispositivos usa esa
          frase o clave.
        </p>
        <p className="mt-2 text-muted">
          Al conectar tu primera cuenta, los datos locales de Personal se
          sincronizarán con ella.
        </p>
      </div>
      <Button
        type="button"
        className="h-auto min-h-9 justify-self-start"
        onClick={onAccount}
      >
        {!projectUrl
          ? "Configurar Supabase"
          : signedIn
            ? "Desbloquear cuenta"
            : "Iniciar sesión"}
      </Button>
    </div>
  );
}

export function CloudSQLHelp({
  missing,
  userId,
}: {
  missing: boolean;
  userId: string;
}) {
  if (missing)
    return (
      <div className="grid gap-2 rounded-xl bg-panel p-3">
        <p>
          Falta la migración de estadísticas de la versión 0.22.0. La
          sincronización puede continuar.
        </p>
        <p>
          Si administras el proyecto, aplica primero las migraciones anteriores,
          incluida la de espacios compartidos. Después ejecuta este SQL una sola
          vez.
        </p>
        <CopySQL label="Copiar migración de estadísticas" sql={cloudSQL} />
      </div>
    );
  if (!/^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i.test(userId)) return null;
  return (
    <details>
      <summary className="font-semibold text-accent-ink">
        ¿Administras este proyecto?
      </summary>
      <p className="my-2">
        Para ver el uso global y ajustar las cuotas, ejecuta este SQL en el
        editor de tu proyecto. Concede permisos de administración de
        almacenamiento a tu cuenta actual. Después pulsa Actualizar.
      </p>
      <CopySQL
        label="Copiar SQL para habilitar la administración"
        sql={`insert into public.organify_cloud_admins (user_id) values ('${userId}') on conflict do nothing;`}
      />
    </details>
  );
}
