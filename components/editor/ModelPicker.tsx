"use client";

import { modelsByRole } from "@/lib/models";
import type { ModelRole } from "@/lib/models";
import type { EditorController } from "./use-editor";

const ROLES: { role: Exclude<ModelRole, "ic-lora">; label: string }[] = [
  { role: "generator", label: "GENERATOR" },
  { role: "vfx", label: "VFX" },
  { role: "interp", label: "INTERP" },
  { role: "upscale", label: "UPSCALE" },
  { role: "matte", label: "MATTE" },
  { role: "foley", label: "FOLEY" },
];

export function ModelPicker({ api }: { api: EditorController }) {
  const ltx = api.modelPicks.generator === "ltx-2.5" || api.modelPicks.upscale === "ltx-ic-2x" || api.modelPicks.icLoras.length > 0;
  return (
    <section className="model-stack" aria-label="Commercial model stack">
      <header className="panel-title">
        <span>MODEL STACK</span>
        <span>DEC 2026</span>
      </header>
      {ltx ? (
        <p className="gated-note">
          Lightricks/LTX-2.5 and its IC-LoRAs are gated. Accept the LTX-2.x Community License on each Hugging Face card before a sandbox can download the weights. HearthCut is a general editor, not an LTX product.
        </p>
      ) : null}
      {ROLES.map(({ role, label }) => (
        <fieldset key={role} className="model-role">
          <legend>{label}</legend>
          {modelsByRole(role).map((model) => {
            const selected = api.modelPicks[role] === model.id;
            return (
              <label key={model.id} className={`model-option ${selected ? "is-selected" : ""} ${model.gated ? "is-gated" : ""}`}>
                <input
                  type="radio"
                  name={`model-${role}`}
                  checked={selected}
                  onChange={() => api.setModelPick(role, model.id)}
                />
                <span>
                  <strong>
                    {model.name}
                    {model.gated ? " · GATED" : ""}
                  </strong>
                  <em>{model.hfId}</em>
                  <small>
                    {model.license} · {model.vramNotes}
                  </small>
                </span>
              </label>
            );
          })}
        </fieldset>
      ))}
      <fieldset className="model-role" disabled={api.modelPicks.generator !== "ltx-2.5"}>
        <legend>LTX IC-LORA</legend>
        {modelsByRole("ic-lora").map((model) => (
          <label key={model.id} className={`model-option ${api.modelPicks.icLoras.includes(model.id) ? "is-selected" : ""} is-gated`}>
            <input
              type="checkbox"
              checked={api.modelPicks.icLoras.includes(model.id)}
              onChange={() => api.toggleIcLora(model.id)}
            />
            <span>
              <strong>{model.name} · GATED</strong>
              <em>{model.hfId}</em>
              <small>{model.license}</small>
            </span>
          </label>
        ))}
      </fieldset>
      {api.modelPicks.foley === "hunyuan-foley" ? (
        <p className="bin-note">HunyuanVideo-Foley is allowed in the US. EU, UK, and South Korea are not.</p>
      ) : null}
    </section>
  );
}
