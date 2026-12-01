import {
  isCoverImage,
  isCoverFrame,
  type Appearance,
  type Replica,
} from "@organify/core";

// Reserved item, retained by older protocol 1 clients without becoming a task.
export const workspaceProfileId = "workspace/profile";
export const workspaceProfileKey = `item:${workspaceProfileId}`;

export function readAppearance(state?: Replica, prefix = ""): Appearance {
  const description = state?.fields[`${prefix}description`]?.value;
  const coverImage = state?.fields[`${prefix}coverImage`]?.value;
  const coverFrame = state?.fields[`${prefix}coverFrame`]?.value;
  return {
    description: typeof description === "string" ? description : undefined,
    coverImage: isCoverImage(coverImage) ? coverImage : undefined,
    coverFrame: isCoverFrame(coverFrame) ? coverFrame : undefined,
  };
}
