"use client";

import { STAGES } from "@/lib/models";
import { useRef, useState } from "react";
import type { EditorController } from "./use-editor";

const descriptions = {
  "ltx-2.5": "Generate video",
  "comfy-v2v": "Apply visual effects",
  rife: "Smooth motion to 60 fps",
  "square-frame": "Fill the sides with a blurred copy of your shot",
  "beat-sync": "Flash on detected beats",
  upscale: "Increase resolution",
  "loudnorm-mix": "Add sound effects and balance levels",
};

export function NodeRail({ api }: { api: EditorController }) {
  const [dragIndex, setDragIndex] = useState<number | null>(null);
  const dragged = useRef(false);
  return (
    <div className="rail" data-testid="stage-rail" aria-label="Render steps">
      <div className="tl-gutter tone-volt">Steps</div>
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
                title={descriptions[stage.id]}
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
                <span className="chip-kind">{stage.enabled ? "On" : "Off"}</span>
              </button>
            </li>
          );
        })}
      </ol>
    </div>
  );
}
