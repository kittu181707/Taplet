import type { Result, Quote, VersionRef } from "./workspace";

export type Receipt = {
  source: string;
  input: Quote["input"];
  count: number;
  cost: number | null;
  fetchedAt: number;
};
export type Summary = VersionRef & {
  icon?: Quote["icon"];
  savedAt: number;
  receipts: Receipt[];
};
export type Opened = {
  ref: VersionRef;
  goal: string;
  index: number;
  steps: { quote: Quote; task: string; result: Result }[];
};
