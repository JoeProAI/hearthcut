"use client";

import { useId, useState } from "react";
import { Maximize2, Minimize2 } from "lucide-react";
import { directionError, SHOT_DIRECTION_LIMIT } from "@/lib/shot-direction";

export function DirectionField({ value, onChange, label, placeholder, disabled, ltx, example }: {
  value: string;
  onChange: (value: string) => void;
  label: string;
  placeholder: string;
  disabled?: boolean;
  ltx?: boolean;
  example?: string;
}) {
  const id = useId();
  const [expanded, expand] = useState(false);
  const [touched, touch] = useState(false);
  const error = (value.length || touched) ? directionError(value) : "";
  const Icon = expanded ? Minimize2 : Maximize2;
  return (
    <div className="directionField">
      <div className="directionTools">
        <label htmlFor={id}>{label}</label>
        {example && <button type="button" onClick={() => onChange(example)}>Use example</button>}
        <button type="button" aria-controls={id} aria-expanded={expanded} onClick={() => expand(!expanded)}>
          <Icon size={14} />{expanded ? "Collapse" : "Expand"}
        </button>
      </div>
      <textarea id={id} rows={expanded ? 16 : 5} value={value} disabled={disabled}
        aria-invalid={!!error} aria-describedby={id + "-note"}
        placeholder={placeholder} onChange={event => { touch(true); onChange(event.target.value); }} />
      <div id={id + "-note"} className="directionNote">
        <span>{ltx && "LTX also checks a 1,023-token limit."}</span>
        <span>{value.length.toLocaleString("en-US")} / {SHOT_DIRECTION_LIMIT.toLocaleString("en-US")}</span>
        {error && <span role="alert">{error}</span>}
      </div>
    </div>
  );
}
