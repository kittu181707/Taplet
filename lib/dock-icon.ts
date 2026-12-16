import { z } from "zod";

export const objects = [
  "books",
  "discussion",
  "weather",
  "watchlist",
  "compare",
  "tutorial",
  "podcasts",
] as const;
const color = z.string().regex(/^#[a-fA-F0-9]{6}$/);
export const iconSchema = z
  .object({
    subject: z.union([
      z.enum(objects),
      z.string().regex(/^[A-Z0-9]$/),
      z.string().regex(/^\p{Extended_Pictographic}\uFE0F?$/u),
    ]),
    base: color,
    accent: color,
    finish: z.enum([
      "glass",
      "paper",
      "neon",
      "candy",
      "satin",
      "chrome",
      "ceramic",
    ]),
    shape: z.enum(["free", "seal", "ticket", "gem", "disc", "stack"]),
    motion: z.enum(["swing", "pulse", "float", "flip", "pop", "rock", "spin"]),
  })
  .strict();
export type IconDesign = z.infer<typeof iconSchema>;

// Only validated identifiers and colors can enter this OpenUI component.
export function iconProgram(design: unknown) {
  const { subject, base, accent, finish, shape, motion } =
    iconSchema.parse(design);
  return (
    "root = DockIcon(" +
    [subject, base, accent, finish, shape, motion]
      .map((value) => JSON.stringify(value))
      .join(", ") +
    ")"
  );
}

export function resolveIcon(title: string, design: unknown): IconDesign {
  return design && iconSchema.safeParse(design).success
    ? (design as IconDesign)
    : offlineIcon(title);
}

// No new network dependency when the gateway is unavailable or a saved app
// predates icons. The same title always receives the same OpenUI program.
export function offlineIcon(title: string): IconDesign {
  let hash = 0;
  for (const c of title) hash = (Math.imul(hash, 31) + c.charCodeAt(0)) >>> 0;
  const choices = iconSchema.shape;
  const frames = choices.shape.options.filter((shape) => shape !== "free");
  const pick = <T>(values: readonly T[], shift: number) =>
    values[(hash >>> shift) % values.length];
  const swatches = [
    "#2874cf",
    "#007c6d",
    "#9765df",
    "#d95149",
    "#c44084",
    "#b67429",
  ];
  return {
    subject: title.toUpperCase().match(/[A-Z0-9]/)?.[0] ?? "✨",
    base: pick(swatches, 0),
    accent: pick(["#ffdf92", "#efbeff", "#9dfcf1", "#cfdeff"], 4),
    finish: pick(choices.finish.options, 1),
    motion: pick(choices.motion.options, 3),
    shape: pick(frames, 2),
  };
}
