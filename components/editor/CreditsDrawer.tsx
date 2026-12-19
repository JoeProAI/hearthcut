"use client";

import { creditPriceUsd } from "@/lib/billing";
import { formatUsd } from "@/lib/format";
import type { EditorController } from "./use-editor";

export function CreditsDrawer({ api }: { api: EditorController }) {
  if (!api.creditsOpen) return null;
  const view = api.creditView;
  const freeLeft = view?.starterCredits ?? 0;
  const credits = view?.credits ?? 0;
  const entitlements = view?.entitlements;
  const packs = view?.packs ?? [];
  const price = creditPriceUsd(api.quote.credits);
  return (
    <aside className="credits-drawer" role="dialog" aria-label="Credits and packs">
      <header className="panel-title">
        <span>CREDITS & PACKS</span>
        <button type="button" className="btn btn-ghost" onClick={() => api.setCreditsOpen(false)}>
          CLOSE
        </button>
      </header>
      <p className="credits-kicker">
        {view?.stripe
          ? "STRIPE CHECKOUT"
          : view?.simulated
            ? "TEST BAY · NO CHARGE"
            : view
              ? "CHECKOUT DISABLED"
              : "SIGN IN TO SEE YOUR BALANCE"}
      </p>
      <div className="credits-compare">
        <div>
          <strong>FREE LAUNCH CREW</strong>
          <span>
            Browser editing, GIF and DollarGIF export, and Muse BYOK use zero studio credits. Your selected provider bills your own key.
          </span>
          <span>
            {view
              ? freeLeft + " starter credits left. " + credits + " paid credits."
              : "Sign in for 10 starter credits."}{" "}
            The free offer covers five 720p shots, or two 720p shots, two smooths and one upscale.
          </span>
        </div>
        <div>
          <strong>PAID CREDITS</strong>
          <span>One-time packs. No subscription.</span>
          <span>Keep working when free capacity runs out. Choose paid credits per shot.</span>
        </div>
      </div>
      <p className="bin-note">
        Whole reel estimate · {api.quote.credits} CR · {api.quote.label} · {formatUsd(price)} at the starter rate.{" "}
        {api.quote.note}
      </p>
      <div className="pack-list">
        {packs.map((pack) => (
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
            <small>{pack.detail}</small>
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
