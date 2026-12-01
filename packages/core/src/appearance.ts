export interface Appearance {
  description?: string;
  coverImage?: string;
  coverFrame?: CoverFrame;
}

export type CoverFrame = {
  fit: "cover" | "contain";
  zoom: number;
  x: number;
  y: number;
};

export function isCoverFrame(value: unknown): value is CoverFrame {
  if (!value || typeof value !== "object") return false;
  const frame = value as Record<string, unknown>;
  return (
    (frame.fit === "cover" || frame.fit === "contain") &&
    typeof frame.zoom === "number" &&
    Number.isFinite(frame.zoom) &&
    frame.zoom >= 1 &&
    frame.zoom <= 3 &&
    typeof frame.x === "number" &&
    Number.isFinite(frame.x) &&
    frame.x >= 0 &&
    frame.x <= 100 &&
    typeof frame.y === "number" &&
    Number.isFinite(frame.y) &&
    frame.y >= 0 &&
    frame.y <= 100
  );
}

export function appearanceChanges(
  value: Appearance,
  initial: Appearance,
): Appearance {
  return {
    ...(value.description !== initial.description
      ? { description: value.description }
      : {}),
    ...(value.coverImage !== initial.coverImage
      ? { coverImage: value.coverImage }
      : {}),
    ...(JSON.stringify(value.coverFrame) !== JSON.stringify(initial.coverFrame)
      ? { coverFrame: value.coverFrame }
      : {}),
  };
}

export const coverPresets = [
  "workspace",
  "project",
  "mountains",
  "sea",
  "forest",
] as const;

export function isCoverImage(value: unknown): value is string {
  if (typeof value !== "string" || value.length > 2048) return false;
  if (coverPresets.some((preset) => value === `preset:${preset}`)) return true;
  try {
    const url = new URL(value);
    return (
      (url.protocol === "https:" || url.protocol === "http:") &&
      !url.username &&
      !url.password
    );
  } catch {
    return false;
  }
}

export function cleanAppearance(changes: Appearance): Appearance {
  const result: Appearance = {};
  if ("description" in changes) {
    if (
      changes.description !== undefined &&
      (typeof changes.description !== "string" ||
        changes.description.length > 2000)
    )
      throw new Error("La descripción admite hasta 2000 caracteres.");
    result.description = changes.description?.trim();
  }
  if ("coverImage" in changes) {
    if (changes.coverImage !== undefined && !isCoverImage(changes.coverImage))
      throw new Error(
        "Elige una imagen preestablecida o una URL de imagen HTTP o HTTPS válida.",
      );
    result.coverImage = changes.coverImage;
  }
  if ("coverFrame" in changes) {
    if (changes.coverFrame !== undefined && !isCoverFrame(changes.coverFrame))
      throw new Error("Elige un encuadre válido para la imagen.");
    const frame = changes.coverFrame;
    result.coverFrame = frame
      ? { fit: frame.fit, zoom: frame.zoom, x: frame.x, y: frame.y }
      : undefined;
  }
  return result;
}
