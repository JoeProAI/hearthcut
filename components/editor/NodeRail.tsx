"use client";

import { STAGES } from "@/lib/models";
import { useRef, useState } from "react";
import type { EditorController } from "./use-editor";

export function NodeRail({ api }: { api: EditorController }) {
  const [dragIndex, setDragIndex] = useState<number | null>(null);
  const dragged = useRef(false);
  return (
    <div className="rail" data-testid="stage-rail" aria-label="GPU pipeline rail">
      <div className="tl-gutter tone-volt">GPU</div>
      <ol className="rail-list">
        {api.stages.map((stage, index) => {
          const record = STAGES.find((item) => item.id === stage.id);
          if (!record) return null;
          return (
            <li key={stage.id}>
              <button
                type="button"
                className={`chip ${stage.enabled ? "is-enabled" : ""} ${dragIndex === index ? "is-dragging" : ""}`}
                aria-pressed={stage.enabled}
                title={record.summary}
                draggable
                onDragStart={() => {
                  dragged.current = true;
                  setDragIndex(index);
                }}
                onDragOver={(event) => event.preventDefault()}
                onDrop={() => {
                  if (dragIndex !== null) api.reorderStages(dragIndex, index);
                  setDragIndex(null);
                }}
                onDragEnd={() => setDragIndex(null)}
                onClick={() => {
                  if (dragged.current) {
                    dragged.current = false;
                    return;
                  }
                  api.toggleStage(stage.id);
                }}
              >
                <span className="chip-index">{String(index + 1).padStart(2, "0")}</span>
                <span className="chip-label">{record.chip}</span>
                <span className="chip-kind">{record.kind === "comfy" ? "COMFY" : "FFMPEG"}</span>
              </button>
            </li>
          );
        })}
      </ol>
    </div>
  );
}
