import { mkdirSync, writeFileSync, rmSync } from "node:fs";
import { join } from "node:path";
const dir = join(process.cwd(), ".burn-runs");
const flag = join(dir, "paid-paused");
switch (process.argv[2]) {
  case "pause":
    mkdirSync(dir, { recursive: true });
    writeFileSync(flag, "Paused");
    console.log("New paid requests paused. Runs already submitted can finish.");
    break;
  case "resume":
    rmSync(flag, { force: true });
    console.log("Paid requests enabled with per-step approval.");
    break;
  default:
    throw Error("Use pause or resume.");
}
