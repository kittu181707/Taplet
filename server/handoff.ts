import { canReceive, needsCopy, type Transfer } from "@/lib/handoff";
import { isTemporary, inputLabel, type Asset } from "@/lib/studio";
import {
  maxSteps,
  plannedFollowUps,
  type Quote,
  type Selection,
} from "@/lib/workspace";
import type { Transport } from "./engine";
import { Problem } from "./contracts";
import { studioTicket } from "./studio";

// Resolve lineage against the owner's completed journal record. No model or
// upstream discovery request receives the previous output or the entered data.
export async function handoffTicket(
  parent: Pick<Quote, "id" | "source" | "step" | "remaining" | "followUps">,
  asset: Asset | undefined,
  transfer: Transfer,
  selection: Selection,
  goal: string,
  budget: number,
  send: Transport,
) {
  if (!selection.studio || !asset)
    throw new Problem("Select an available output and destination.");
  if (parent.step >= maxSteps)
    throw new Problem("This task has reached the step limit.");
  const { section, field, index } = transfer;
  const input = selection.input[section];
  if (!input || !Object.hasOwn(input, field))
    throw new Problem("Connect an output to the selected input.");
  const value = input[field];
  const source = Array.isArray(value) && value.length === 1 ? value[0] : value;
  if (typeof source !== "string" || !source.trim())
    throw new Problem("Choose one nonempty output.");
  const text = asset.kind === "text";
  const copied = !text && isTemporary(source) && source !== asset.url;
  if (!text && !copied) {
    if (source !== asset.url || needsCopy(asset))
      throw new Problem("Transfer this file again from its original result.");
    if (asset.expires && Date.parse(asset.expires) <= Date.now())
      throw new Problem(
        "The original link expired. Refresh the result before continuing.",
      );
  }
  const ticket = await studioTicket(goal, selection, budget, send);
  const target = ticket.studio?.fields.find(
    (f) => f.section === section && f.key === field,
  );
  if (
    !target ||
    !canReceive(asset, target) ||
    Boolean(target.many) !== Array.isArray(value)
  )
    throw new Problem("The selected tool cannot accept this output.");
  const label =
    text && source !== asset.text
      ? "Edited text"
      : copied
        ? "Uploaded " + asset.kind + " copy"
        : asset.kind;
  ticket.step = parent.step + 1;
  ticket.origin = {
    parent: parent.id,
    row: String(index),
    title: parent.source,
    bindings: [{ from: label + " · " + (index + 1), to: inputLabel(target) }],
  };
  // Reuse the saved path only if the user kept the saved next operation.
  return parent.followUps?.length && goal.trim() === parent.remaining?.trim()
    ? { ...ticket, ...plannedFollowUps(ticket.step, parent.followUps) }
    : ticket;
}
