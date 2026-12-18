import { FileDown } from "lucide-react";
import type { Result } from "@/lib/workspace";
export function SourceDownload({ result }: { result: Result }) {
  if (!result.sourceJSON) return null;
  return (
    <button
      className="plain json"
      onClick={() => {
        const a = document.createElement("a");
        const url = URL.createObjectURL(
          new Blob([result.sourceJSON!], {
            type: "application/json",
          }),
        );
        a.href = url;
        a.download = "tool-result.json";
        a.click();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
      }}
    >
      <FileDown size={15} /> Download source JSON
    </button>
  );
}
