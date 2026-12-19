"use client";

import { CREDIT_PACKS } from "@/lib/billing";

import type { EditorController } from "./use-editor";

export function CreditsDrawer({ api }: { api: EditorController }) {
  if (!api.creditsOpen) return null;
  const view = api.creditView;
  const freeLeft = view?.starterCredits ?? 0;
  const credits = view?.credits ?? 0;
  const entitlements = view?.entitlements;
  const packs = view?.packs ?? CREDIT_PACKS;

  return (
    <aside className="credits-drawer" role="dialog" aria-label="Credits and packs">
      <header className="panel-title">
        <span>CREDITS & PACKS</span>
        <button type="button" className="btn btn-ghost" onClick={() => api.setCreditsOpen(false)}>
          CLOSE
        </button>
      </header>
      <p className="credits-kicker">
        {view?.owner
          ? "OWNER ACCESS · 0 CREDITS"
          : view
            ? freeLeft + " STARTER · " + credits + " PAID"
            : "START FREE · NO KEY REQUIRED"}
      </p>
      <div className="price-guide">
        <div>
          <strong>Free on this device</strong>
          <span>Six Takes, timeline editing, GIF, MP4 and WebM exports. No sign in.</span>
        </div>
        <div>
          <strong>10 starter credits at sign in</strong>
          <span>
            Smooth for 1, edit a 720p shot for 2 or upscale for 4. Try two edits, two smooths and one upscale.
          </span>
        </div>
        <div>
          <strong>{view?.owner ? "Covered by Studio" : "Paid Studio credits"}</strong>
          <span>
            {view?.owner
              ? "Your verified account can use Studio generation and GPU shots without spending your balance."
              : "Muse video costs 1 per output or input second. Images cost 1 per group of up to 5. Paid credits also cover extra shot edits."}
          </span>
        </div>
        <div>
          <strong>Optional personal key</strong>
          <span>
            Choose Meta or OpenRouter instead. Your provider bills you directly. Studio charges 0 credits.
          </span>
        </div>
        <a className="guide-link" href="/docs/credits" target="_blank" rel="noreferrer">
          See examples and limits ↗
        </a>
      </div>
      {!view?.owner && (
        <p className="bin-note">
          One time packs · No subscription.{" "}
          {!view?.stripe && !view?.simulated ? "Purchases unavailable in this session." : ""}
        </p>
      )}
      <div className="pack-list">
        {!view?.owner &&
          packs.map((pack) => (
            <button
              key={pack.id}
              type="button"
              className="pack-card"
              onClick={() => void api.buyPack(pack.id)}
              disabled={api.busy !== null || (!view?.stripe && !view?.simulated)}
            >
              <strong>{pack.name}</strong>
              <em>${pack.priceUsd}</em>
              <span>
                {pack.credits} CR · {Math.floor(pack.credits / 2)} standard 720p shots
              </span>
              <small>{Math.floor(pack.credits / 5)} five second Muse videos without video references</small>
            </button>
          ))}
      </div>
      {api.testCheckout ? (
        <div className="test-checkout">
          <strong>TEST CHECKOUT</strong>
          <span>
            {api.testCheckout.packName} · ${api.testCheckout.priceUsd} · {api.testCheckout.credits} CR
          </span>
          <button
            type="button"
            className="btn btn-rec"
            onClick={() => void api.confirmTestPack()}
            disabled={api.busy !== null || (!view?.stripe && !view?.simulated)}
          >
            CONFIRM TEST PAYMENT
          </button>
        </div>
      ) : null}
      <div className="unlocks">
        <span>BAY UNLOCKS</span>
        <label className="model-option">
          <input
            type="checkbox"
            checked={api.delivery === "2160"}
            disabled={!entitlements?.fourK}
            onChange={(event) => api.setDelivery(event.target.checked ? "2160" : "1080")}
          />
          <span>
            <strong>4K CLOUD DELIVERY</strong>
            <small>{entitlements?.fourK ? "Pack unlocked." : "Needs any credit pack."}</small>
          </span>
        </label>
        <label className="model-option">
          <input
            type="checkbox"
            checked={api.batchJob}
            disabled={!entitlements?.batchQueue}
            onChange={(event) => api.setBatchJob(event.target.checked)}
          />
          <span>
            <strong>BATCH QUEUE</strong>
            <small>
              {entitlements?.priority
                ? "Priority queue."
                : entitlements?.batchQueue
                  ? "Studio queue."
                  : "Needs a Studio or Batch pack."}
            </small>
          </span>
        </label>
        <label className="field">
          <span>CUSTOM COMFY JSON</span>
          <textarea
            value={api.comfyImport}
            disabled={!entitlements?.comfyImport}
            onChange={(event) => api.setComfyImport(event.target.value)}
            placeholder={entitlements?.comfyImport ? "Paste a ComfyUI prompt" : "Batch pack unlocks import"}
            rows={4}
          />
        </label>
      </div>
      {view && view.ledger.length > 0 ? (
        <ul className="ledger">
          {view.ledger.slice(0, 6).map((entry) => (
            <li key={entry.id}>
              <span>{entry.note}</span>
              <em>{entry.credits > 0 ? `+${entry.credits}` : entry.credits}</em>
            </li>
          ))}
        </ul>
      ) : null}
    </aside>
  );
}
