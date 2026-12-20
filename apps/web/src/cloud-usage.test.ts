import { expect, it } from "vitest";
import { storageMeter, formatSize, sidebarScope } from "./cloud-usage";
import type { CloudUsage } from "@organify/sync";

const example: CloudUsage = {
  personal: { bytes: 2e6, operations: 87 },
  spaces: [
    { membershipId: "mine", owned: true, bytes: 6e6, operations: 4 },
    { membershipId: "guest", owned: false, bytes: 20e6, operations: 41 },
  ],
  projectBytes: null,
  projectMB: null,
  accountMB: 10,
  region: null,
};
it("suma Personal y los espacios propios, sin contar invitaciones", () => {
  expect(storageMeter(example)).toMatchObject({
    project: false,
    bytes: 8e6,
    limit: 10e6,
    percent: 80,
    level: "warning",
  });
  expect(formatSize(8e6)).toBe("8 MB");
  expect(formatSize(451)).toBe("451 B");
});
it("usa el total real del proyecto para administración, incluso si es cero", () => {
  expect(
    storageMeter({ ...example, projectBytes: 0, projectMB: 100 }),
  ).toMatchObject({ project: true, percent: 0, level: "normal" });
  for (const percent of [95, 100, 150])
    expect(
      storageMeter({ ...example, projectBytes: percent * 1e6, projectMB: 100 }),
    ).toMatchObject({ percent, level: "critical" });
});
it("no inventa porcentajes ni mezcla cuotas", () => {
  expect(storageMeter({ ...example, projectBytes: 80e6 })).toMatchObject({
    percent: null,
    limit: null,
  });
  expect(storageMeter({ ...example, accountMB: null })).toMatchObject({
    bytes: 8e6,
    percent: null,
    limit: null,
  });
});

it("muestra la cuenta si es la única con cuota y permite alternar sin mezclar los consumos", () => {
  const admin = { ...example, projectBytes: 96_390_000, accountMB: 50 };
  expect(sidebarScope(admin)).toBe("account");
  expect(storageMeter(admin, sidebarScope(admin))).toMatchObject({
    project: false,
    bytes: 8e6,
    limit: 50e6,
    remaining: 42e6,
    percent: 16,
  });
  expect(sidebarScope(admin, "project")).toBe("project");
  expect(storageMeter(admin, "project")).toMatchObject({
    project: true,
    bytes: 96_390_000,
    limit: null,
    remaining: null,
    percent: null,
  });
  const withLimit = { ...admin, projectMB: 500 };
  expect(sidebarScope(withLimit)).toBe("project");
  expect(sidebarScope(withLimit, "account")).toBe("account");
  expect(storageMeter(withLimit, "project").remaining).toBe(403_610_000);
});

it("descarta la vista global sin permisos y evita mostrar espacio negativo", () => {
  expect(sidebarScope(example, "project")).toBe("account");
  expect(storageMeter(example, "project")).toMatchObject({
    project: false,
    remaining: 2e6,
  });
  expect(storageMeter({ ...example, accountMB: 5 }, "account")).toMatchObject({
    remaining: 0,
    percent: 160,
  });
  expect(
    storageMeter(
      { ...example, projectBytes: 1e6, projectMB: 500, accountMB: null },
      "account",
    ).remaining,
  ).toBeNull();
});
