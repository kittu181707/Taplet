// Regenerate only when changing starter prompts. Never runs on page load.
import { writeFile } from "node:fs/promises";
import { z } from "zod";
import { starters } from "../lib/starters";
import { iconSchema, objects } from "../lib/dock-icon";
import { model } from "../server/engine";
import { designPrompt } from "../server/icon-design";

async function generate() {
  const icons = await model(
    `Design seven independent icons for the given OpenUI starter tasks. Return a JSON object keyed by the seven supplied subject names, each value is an icon object. ${designPrompt}
Use the supplied subject for each entry, shape free so each has a recognizable silhouette, and use each finish and motion only once. Each icon should look like it came from a different illustrator. Use different color families, with strong contrast on black. Base is the primary surface and accent is the contrasting secondary surface. Match natural colors for sun and clouds (gold base, sky accent).`,
    starters.map(({ icon, goal }) => ({ subject: icon, goal })),
    z.record(z.enum(objects), iconSchema),
  );
  for (const subject of objects)
    if (icons[subject].subject !== subject)
      throw Error("Unmatched subject: " + subject);
  await writeFile(
    "lib/starter-icons.json",
    JSON.stringify(icons, null, 2) + "\n",
  );
}
generate().catch((error) => {
  console.error(error.message);
  if (error.until)
    console.error("Retry after", new Date(error.until).toISOString());
  process.exitCode = 1;
});
