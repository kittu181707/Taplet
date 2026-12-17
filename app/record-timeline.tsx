"use client";

import { Clock3, RotateCcw } from "lucide-react";
import { useState, type CSSProperties, type ReactNode } from "react";
import type { Field } from "@/lib/layout";
import {
  recordTimeline,
  recordTimeLabel,
  recordWindowLabel,
  type TimedRecord,
} from "@/lib/record-timeline";
import type { Row } from "@/lib/workspace";
import styles from "./record-timeline.module.css";

export function RecordTimeline({
  rows,
  field,
  renderRow,
}: {
  rows: Row[];
  field: Field;
  renderRow: (item: TimedRecord & { label: string }) => ReactNode;
}) {
  const model = recordTimeline(rows, field);
  const { windows, total, missing } = model;
  const [picked, setPicked] = useState<{ start: number; end: number } | null>(
    null,
  );
  const selected = windows.find(
    (window) =>
      window.start === picked?.start &&
      window.end === picked.end &&
      window.items.length > 0,
  );
  const displayed = selected
    ? [selected]
    : windows.filter((window) => window.items.length > 0);
  const tallest = Math.max(1, ...windows.map(({ items }) => items.length));
  const first = windows[0];
  const last = windows[windows.length - 1];
  if (!total)
    return <p className="empty">No timestamps in the visible records.</p>;

  return (
    <div className={styles.timeline}>
      <div className={styles.panel}>
        <div className={styles.head}>
          <div>
            <small>{model.isOffset ? "From start" : "Chronology · UTC"}</small>
            <h4>{field.label}</h4>
          </div>
          <span className={styles.count}>
            <Clock3 size={14} aria-hidden="true" /> {total} timed
          </span>
        </div>
        {windows.length > 1 && (
          <>
            <div
              className={styles.plot}
              role="group"
              aria-label="Filter timeline by time window"
              style={{ "--record-windows": windows.length } as CSSProperties}
            >
              {windows.map((window) => {
                const count = window.items.length;
                const label = recordWindowLabel(window, model);
                return (
                  <button
                    type="button"
                    key={window.start}
                    disabled={!count}
                    title={
                      label +
                      " · " +
                      count +
                      (count === 1 ? " record" : " records")
                    }
                    aria-label={
                      label +
                      " · " +
                      count +
                      (count === 1 ? " record" : " records")
                    }
                    aria-pressed={selected?.start === window.start}
                    onClick={() =>
                      setPicked(
                        selected?.start === window.start
                          ? null
                          : { start: window.start, end: window.end },
                      )
                    }
                    className={styles.bin}
                  >
                    <span className={styles.track} aria-hidden="true">
                      <span
                        style={
                          {
                            "--record-density": count / tallest,
                          } as CSSProperties
                        }
                      />
                    </span>
                    <span className={styles.binCount} aria-hidden="true">
                      {count || "–"}
                    </span>
                  </button>
                );
              })}
            </div>
            <div className={styles.axis} aria-hidden="true">
              <span>{recordTimeLabel(first.start, model, true)}</span>
              <span>
                {recordTimeLabel(
                  last.end - (model.dateOnly ? 1 : 0),
                  model,
                  true,
                )}
              </span>
            </div>
          </>
        )}
        <div className={styles.range}>
          <small aria-live="polite">
            {selected
              ? selected.items.length + " of " + total + " timed records"
              : windows.length > 1
                ? "Choose a bar to inspect that interval."
                : "Records share one time interval."}
          </small>
          {windows.length > 1 && (
            <button
              type="button"
              aria-pressed={!selected}
              onClick={() => setPicked(null)}
            >
              <RotateCcw size={13} aria-hidden="true" /> All timed records
            </button>
          )}
        </div>
      </div>
      {displayed.map((window) => (
        <section key={window.start} className={styles.events}>
          <div className={styles.sectionHead}>
            <h5>{recordWindowLabel(window, model, true)}</h5>
            <small>
              {window.items.length}{" "}
              {window.items.length === 1 ? "record" : "records"}
            </small>
          </div>
          {window.items.map((item) =>
            renderRow({
              ...item,
              label: recordTimeLabel(item.time, model),
            }),
          )}
        </section>
      ))}
      {missing > 0 && (
        <p className={styles.note}>
          {missing} {missing === 1 ? "record has" : "records have"} no timestamp
          here. The shortlist is unchanged.
        </p>
      )}
    </div>
  );
}
