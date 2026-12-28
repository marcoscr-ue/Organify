import { msg } from "./i18n";
import { useState } from "react";
import {
  coverPresets,
  isCoverImage,
  type Appearance,
  type CoverFrame,
} from "@organify/core";

const presetNames = {
  workspace: msg("Space"),
  project: msg("Project"),
  mountains: msg("Mountains"),
  sea: msg("Sea"),
  forest: msg("Forest"),
};

export function coverSource(
  image: string | undefined,
  fallback: "workspace" | "project",
) {
  if (!isCoverImage(image)) image = `preset:${fallback}`;
  if (image === "preset:workspace") return "/workspace-cover.png";
  if (image === "preset:project") return "/project-cover.png";
  return image.startsWith("preset:") ? `/covers/${image.slice(7)}.svg` : image;
}

export function CoverImage({
  image,
  fallback,
  frame,
}: {
  image?: string;
  fallback: "workspace" | "project";
  frame?: CoverFrame;
}) {
  const source = coverSource(image, fallback);
  const [failed, setFailed] = useState<string>();
  return (
    <img
      src={failed === source ? coverSource(undefined, fallback) : source}
      alt=""
      loading="lazy"
      referrerPolicy="no-referrer"
      style={{
        objectFit: frame?.fit ?? "cover",
        objectPosition: `${frame?.x ?? 50}% ${frame?.y ?? 50}%`,
        transform: `scale(${frame?.zoom ?? 1})`,
        transformOrigin: `${frame?.x ?? 50}% ${frame?.y ?? 50}%`,
      }}
      onError={() => setFailed(source)}
    />
  );
}

export function AppearanceFields({
  value,
  onChange,
  disabled,
  fallback,
}: {
  value: Appearance;
  onChange: (value: Appearance) => void;
  disabled: boolean;
  fallback: "workspace" | "project";
}) {
  const [custom, setCustom] = useState(
    Boolean(value.coverImage && !value.coverImage.startsWith("preset:")),
  );
  const frame = value.coverFrame ?? { fit: "cover", zoom: 1, x: 50, y: 50 };
  function setImage(coverImage?: string) {
    onChange({ ...value, coverImage, coverFrame: undefined });
  }
  return (
    <>
      <label className="grid gap-1 text-sm">
        {msg("Description")}
        <textarea
          className="field min-w-0 resize-y"
          rows={3}
          maxLength={2000}
          value={value.description ?? ""}
          disabled={disabled}
          onChange={(event) =>
            onChange({ ...value, description: event.target.value })
          }
        />
      </label>
      <fieldset className="grid min-w-0 gap-3" disabled={disabled}>
        <legend className="mb-2 text-sm font-medium">
          {msg("Cover image")}
        </legend>
        <div className="flex gap-2">
          <button
            type="button"
            className="nav-link"
            aria-pressed={!custom}
            onClick={() => {
              if (!custom) return;
              setCustom(false);
              setImage(undefined);
            }}
          >
            {msg("Presets")}
          </button>
          <button
            type="button"
            className="nav-link"
            aria-pressed={custom}
            onClick={() => {
              if (custom) return;
              setCustom(true);
              setImage("");
            }}
          >
            {msg("Image URL")}
          </button>
        </div>
        {custom ? (
          <label className="grid gap-1 text-sm">
            {msg("Image URL")}
            <input
              type="url"
              required
              maxLength={2048}
              className="field min-w-0"
              placeholder="https://ejemplo.com/imagen.jpg"
              value={value.coverImage ?? ""}
              onChange={(event) => setImage(event.target.value.trim())}
            />
            <span className="text-xs text-muted">
              {msg(
                "The image loads from this address and requires a connection.",
              )}
            </span>
          </label>
        ) : (
          <div className="grid grid-cols-3 gap-2">
            {coverPresets.map((preset) => (
              <button
                key={preset}
                type="button"
                className="overflow-hidden rounded-lg border border-line p-1 text-xs aria-pressed:border-primary aria-pressed:bg-tint"
                aria-pressed={
                  (value.coverImage ?? `preset:${fallback}`) ===
                  `preset:${preset}`
                }
                onClick={() => setImage(`preset:${preset}`)}
              >
                <span className="mb-1 block aspect-video overflow-hidden rounded [&_img]:size-full [&_img]:object-cover">
                  <CoverImage image={`preset:${preset}`} fallback={fallback} />
                </span>
                {presetNames[preset]}
              </button>
            ))}
          </div>
        )}
        <div
          className="dashboard-cover rounded-lg bg-panel [&_img]:size-full [&_img]:object-cover"
          aria-label={msg("Image preview")}
        >
          <CoverImage
            image={value.coverImage}
            fallback={fallback}
            frame={value.coverFrame}
          />
        </div>
        <label className="grid gap-1 text-sm">
          {msg("Image fit")}
          <select
            className="field min-w-0"
            value={frame.fit}
            onChange={(event) =>
              onChange({
                ...value,
                coverFrame: {
                  ...frame,
                  fit: event.target.value === "contain" ? "contain" : "cover",
                },
              })
            }
          >
            <option value="cover">{msg("Fill cover")}</option>
            <option value="contain">{msg("Show full image")}</option>
          </select>
        </label>
        {(
          [
            {
              field: "zoom",
              label: "Zoom",
              min: 100,
              max: 300,
              value: Math.round(frame.zoom * 100),
            },
            {
              field: "x",
              label: msg("Horizontal position"),
              min: 0,
              max: 100,
              value: frame.x,
            },
            {
              field: "y",
              label: msg("Vertical position"),
              min: 0,
              max: 100,
              value: frame.y,
            },
          ] as const
        ).map(({ field, label, min, max, value: current }) => (
          <label key={field} className="grid gap-1 text-sm">
            <span className="flex justify-between gap-2">
              {label}
              <span aria-hidden="true">{current} %</span>
            </span>
            <input
              type="range"
              min={min}
              max={max}
              step={1}
              value={current}
              aria-label={label}
              aria-valuetext={`${current} %`}
              className="w-full accent-primary"
              onChange={(event) =>
                onChange({
                  ...value,
                  coverFrame: {
                    ...frame,
                    [field]:
                      Number(event.target.value) / (field === "zoom" ? 100 : 1),
                  },
                })
              }
            />
          </label>
        ))}
        <button
          type="button"
          className="nav-link justify-self-start text-sm"
          onClick={() => onChange({ ...value, coverFrame: undefined })}
        >
          {msg("Reset framing")}
        </button>
        <button
          type="button"
          className="nav-link justify-self-start text-sm"
          onClick={() => {
            setCustom(false);
            setImage(undefined);
          }}
        >
          {msg("Reset image")}
        </button>
      </fieldset>
    </>
  );
}
