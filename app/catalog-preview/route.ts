import { monid } from "@/server/engine";
import { browseCatalog } from "@/server/studio";

// Only the public display fields are shared. Search and quotes remain uncached.
export const dynamic = "force-static";
export const revalidate = 300;

export async function GET() {
  return Response.json(await browseCatalog(monid));
}
