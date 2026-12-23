"use client";

import { cashMultiple, creditPriceUsd } from "@/lib/billing";
import { formatHms, formatHourlyRange, formatUsd, formatUsdRange } from "@/lib/format";
import { GPU_CLASSES, STAGES } from "@/lib/models";
import { TEMPLATES } from "@/lib/templates";
import { Copy, Download } from "lucide-react";
import { useState } from "react";

import { ModelPicker } from "./ModelPicker";
import type { EditorController } from "./use-editor";

const TABS = [
  ["script", "FFMPEG"],
  ["comfy", "COMFY"],
  ["manifest", "WORKER"],
] as const;

export function Inspector({ api, adjust, music }: { music:()=>void; api: EditorController; adjust: boolean }) {
  const [tab, setTab] = useState<(typeof TABS)[number][0]>("script");
  const [copied, setCopied] = useState("");
  const selected = api.selection;
  const lane=selected?.track==="audio"?api.audioClips:api.videoClips;
  const position=lane.findIndex(c=>c.id===selected?.clip.id);
  const source=selected?api.assetFor(selected.clip.assetId):undefined;
  const text =
    api.job == null
      ? ""
      : tab === "script"
        ? api.job.plan.ffmpegScript
        : tab === "comfy"
          ? JSON.stringify(api.job.plan.comfy, null, 2)
          : JSON.stringify(
              {
                sandbox: api.job.plan.sandbox,
                guardrails: api.job.plan.guardrails,
                estimate: api.job.plan.estimate,
                inputs: api.job.plan.inputs,
                commands: api.job.plan.sandboxCommands,
              },
              null,
              2,
            );

  async function copyText() {
    if (!text) return;
    await navigator.clipboard.writeText(text);
    setCopied(tab);
    window.setTimeout(() => setCopied(""), 1200);
  }

  function downloadText() {
    if (!text || !api.job) return;
    const extension = tab === "script" ? "sh" : "json";
    const blob = new Blob([text], { type: "text/plain" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `hearthcut-${api.job.id}.${extension}`;
    link.click();
    URL.revokeObjectURL(url);
  }

  return (
    <aside className="inspector" aria-label="Grade and GPU meter">
      {!adjust && (
        <>
          <section className="meter" data-testid="gpu-meter">
            <header className="panel-title">
              <span>RENDER ESTIMATE</span>
              <span className="meter-tools">
                <button
                  type="button"
                  className={`owner-toggle ${api.ownerOpen ? "is-on" : ""}`}
                  onClick={() => api.setOwnerOpen(!api.ownerOpen)}
                >
                  OWNER
                </button>
                <span className={`registry registry-${api.registry}`}>
                  {api.registry === "live"
                    ? "REGISTRY LIVE"
                    : api.registry === "offline"
                      ? "REGISTRY LOCAL"
                      : "REGISTRY"}
                </span>
              </span>
            </header>
            {api.ownerOpen ? <OwnerMath api={api} /> : null}
            <p className="meter-cost" data-testid="cost-readout">
              {formatUsdRange(api.estimate.costUsdLow, api.estimate.costUsd)}
            </p>
            <p className="meter-sub">
              {formatHms(api.estimate.runtimeSec)} · {api.estimate.peakVramGb} GB RESIDENT · CAP{" "}
              {formatUsd(api.activeCap)}
            </p>
            <div className="gpu-plates">
              {GPU_CLASSES.map((gpu) => (
                <div key={gpu.id} className={`gpu-plate ${api.estimate.gpuId === gpu.id ? "is-active" : ""}`}>
                  <strong>{gpu.label}</strong>
                  <span>{gpu.vramGb} GB</span>
                  <em>{formatHourlyRange(gpu.usdPerHourLow, gpu.usdPerHourHigh)}</em>
                </div>
              ))}
            </div>
            {api.estimate.blockers.length > 0 ? (
              <ul className="blockers">
                {api.estimate.blockers.map((blocker) => (
                  <li key={blocker.code}>{blocker.message}</li>
                ))}
              </ul>
            ) : (
              <p className="meter-ok">Estimate sits inside the spot window and the credit cap.</p>
            )}
            <label className="field">
              <span>CREDIT CAP USD</span>
              <input
                type="number"
                min={0.01}
                max={api.creditCapUsd}
                step={0.25}
                value={api.activeCap}
                onChange={(event) => {
                  const next = Number(event.target.value);
                  if (!Number.isFinite(next)) return;
                  api.setCapOverride(Math.min(api.creditCapUsd, Math.max(0.01, next)));
                }}
              />
            </label>
            <p className="bin-note">
              {api.daytonaConfigured
                ? "Studio manages GPU access."
                : "Preview only. Estimates cost no credits."}
            </p>
          </section>

          <ModelPicker api={api} />
        </>
      )}
      {adjust && (
        <>
          <section>
            <header className="panel-title">
              <span>{selected?.track==="audio"?"Edit audio":"Edit video"}</span>
            </header>
            {selected ? (
              <div className="grade">
                <strong className="segmentTitle">{source?.name} · {(selected.clip.outPoint-selected.clip.inPoint).toFixed(2)}s</strong>
                <button className="btn btn-cyan" onClick={music}>{selected.track==="audio"?"Compose replacement music":"Make music for this video"}</button>
                <Slider label={selected.track==="audio"?"Music volume":"Original sound"} min={0} max={1.5} step={.01} value={selected.clip.volume} onChange={api.setVolume}/>
                <Slider label="Trim start (s)" min={0} max={Math.max(0,selected.clip.outPoint-.25)} step={.01} value={selected.clip.inPoint} onChange={v=>api.trim(selected.clip.id,"in",v)}/>
                <Slider label="Trim end (s)" min={selected.clip.inPoint+.25} max={source?.duration??selected.clip.outPoint} step={.01} value={selected.clip.outPoint} onChange={v=>api.trim(selected.clip.id,"out",v)}/>
                <button className="btn btn-ghost" onClick={()=>{if(api.playing)api.pause();else{api.seek(lane[position]?.start??0);api.togglePlay()}}}>{api.playing?"Pause":"Play from this clip"}</button>
                <div className="nudge-row">
                  <button
                    type="button"
                    className="btn btn-ghost"
                    onClick={() => api.nudge(-1)}
                    disabled={position<=0}
                  >
                    Move earlier
                  </button>
                  <button
                    type="button"
                    className="btn btn-ghost"
                    onClick={() => api.nudge(1)}
                    disabled={position>=lane.length-1}
                  >
                    Move later
                  </button>
                </div>
                {selected.track === "video" ? (
                  <>
                    <Slider
                      label="CONTRAST"
                      min={0.5}
                      max={2}
                      step={0.01}
                      value={selected.clip.grade.contrast}
                      onChange={(value) => api.setGrade({ contrast: value })}
                    />
                    <Slider
                      label="SATURATION"
                      min={0}
                      max={2}
                      step={0.01}
                      value={selected.clip.grade.saturation}
                      onChange={(value) => api.setGrade({ saturation: value })}
                    />
                    <Slider
                      label="SHARPEN"
                      min={0}
                      max={1}
                      step={0.01}
                      value={selected.clip.grade.sharpen}
                      onChange={(value) => api.setGrade({ sharpen: value })}
                    />
                  </>
                ) : null}
              </div>
            ) : (
              <p className="bin-empty">Tap a film or audio segment to trim, mix or reorder it.</p>
            )}
            <label className="field">
              <span>Reel caption</span>
              <input
                value={api.captionText}
                maxLength={120}
                onChange={(event) => api.setCaptionText(event.target.value)}
              />
            </label>
            <div className="check-row">
              <Check label="SAFE GUIDES" checked={api.guides} onChange={api.setGuides} />
              <Check label="CONTACT SHEET" checked={api.contactSheet} onChange={api.setContactSheet} />
              <Check label="COVER FRAME" checked={api.coverFrame} onChange={api.setCoverFrame} />
            </div>
          </section>
          <section>
            <header className="panel-title">
              <span>TEMPLATES</span>
            </header>
            <div className="template-list">
              {TEMPLATES.map((template) => (
                <button
                  key={template.id}
                  type="button"
                  className="template"
                  onClick={() => api.applyTemplate(template.id)}
                  disabled={api.videoClips.length === 0}
                >
                  <strong>{template.name}</strong>
                  <span>{template.summary}</span>
                </button>
              ))}
            </div>
          </section>

        </>
      )}
      {!adjust && (
        <section className="slate">
          <header className="panel-title">
            <span>JOB SLATE</span>
            <span>{api.job ? api.job.status.toUpperCase() : "EMPTY"}</span>
          </header>
          <div className="tabbar" role="tablist">
            {TABS.map(([id, label]) => (
              <button
                key={id}
                type="button"
                role="tab"
                aria-selected={tab === id}
                className={`tab ${tab === id ? "is-on" : ""}`}
                onClick={() => setTab(id)}
              >
                {label}
              </button>
            ))}
          </div>
          {api.job ? (
            <>
              <div className="slate-actions">
                <button type="button" className="btn btn-ghost" onClick={() => void copyText()}>
                  <Copy size={15} strokeWidth={1.75} />
                  {copied === tab ? "COPIED" : "COPY"}
                </button>
                <button type="button" className="btn btn-ghost" onClick={downloadText}>
                  <Download size={15} strokeWidth={1.75} />
                  DOWNLOAD
                </button>
              </div>
              <pre className="code-well" data-testid="job-script">
                {text}
              </pre>
              {api.job.error || api.jobError ? (
                <p className="banner banner-error">{api.job.error || api.jobError}</p>
              ) : null}
            </>
          ) : (
            <p className="bin-empty">
              Dry run writes the filtergraph, the Comfy prompt, and the sandbox manifest. Nothing is billed.
            </p>
          )}
          <p className="bin-note">
            Enabled stages:{" "}
            {api.stages
              .filter((stage) => stage.enabled)
              .map((stage) => STAGES.find((item) => item.id === stage.id)?.chip)
              .filter(Boolean)
              .join(" · ") || "none"}
          </p>
        </section>
      )}
    </aside>
  );
}

function Slider({
  label,
  min,
  max,
  step,
  value,
  onChange,
}: {
  label: string;
  min: number;
  max: number;
  step: number;
  value: number;
  onChange: (value: number) => void;
}) {
  return (
    <label className="slider">
      <span>
        {label}
        <em>{value.toFixed(2)}</em>
      </span>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(event) => onChange(Number(event.target.value))}
      />
    </label>
  );
}

function formatMultiple(value: number | null): string {
  if (value === null || !Number.isFinite(value)) return "—";
  return `${value.toFixed(1)}×`;
}

function OwnerMath({ api }: { api: EditorController }) {
  const freeNow = api.quote.freeEligible && (api.creditView?.starterCredits ?? 0) >= api.quote.credits;
  const revenue = freeNow ? 0 : creditPriceUsd(api.quote.credits);
  const lowReturn = cashMultiple(revenue, api.estimate.costUsd);
  const highReturn = cashMultiple(revenue, api.estimate.costUsdLow);
  return (
    <dl className="owner-math">
      <div>
        <dt>SPOT</dt>
        <dd>{formatUsdRange(api.estimate.costUsdLow, api.estimate.costUsd)}</dd>
      </div>
      <div>
        <dt>CREW PRICE</dt>
        <dd>{freeNow ? "FREE CREW · $0" : `${api.quote.credits} CR · ${formatUsd(revenue)}`}</dd>
      </div>
      <div>
        <dt>RETURN</dt>
        <dd>{freeNow ? "Spot cost, no revenue" : `${formatMultiple(lowReturn)}–${formatMultiple(highReturn)}`}</dd>
      </div>
      <p>
        Starter rate is $9 / 50 credits. Catalog spot for this band is {formatUsd(api.quote.spotLowUsd)}–
        {formatUsd(api.quote.spotHighUsd)}.
      </p>
    </dl>
  );
}

function Check({ label, checked, onChange }: { label: string; checked: boolean; onChange: (value: boolean) => void }) {
  return (
    <label className="check">
      <input type="checkbox" checked={checked} onChange={(event) => onChange(event.target.checked)} />
      <span>{label}</span>
    </label>
  );
}
