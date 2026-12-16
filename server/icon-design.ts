import { objects } from "@/lib/dock-icon";

export const designPrompt = `Also design the app's unique OpenUI dock icon in the "icon" field as a JSON object:
{"subject":"...","base":"#RRGGBB","accent":"#RRGGBB","finish":"...","shape":"...","motion":"..."}.
Represent the user's specific topic with ONE simple pictographic emoji (no sequences or flags), or one of these illustrated objects if directly applicable: ${objects.join(", ")}. Choose vivid contrasting six-digit hex colors relevant to the task. Finish: glass, paper, neon, candy, satin, chrome, ceramic. Shape: free (standalone object), seal, ticket, gem, disc, stack. Motion: swing, pulse, float, flip, pop, rock, spin. No markup, code or URLs.`;
