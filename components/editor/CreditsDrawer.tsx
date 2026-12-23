"use client";

import { useEffect, useRef } from "react";
import { ArrowLeft, ArrowUpRight, Check, X } from "lucide-react";
import { CREDIT_PACKS } from "@/lib/billing";

import type { EditorController } from "./use-editor";

export function CreditsDrawer({ api }: { api: EditorController }) {
  const modal = useRef<HTMLDialogElement>(null);
  const outside = useRef(false);
  const { creditsOpen, setCreditsOpen } = api;

  useEffect(() => {
    const dialog = modal.current;
    if (!creditsOpen || !dialog) return;
    const previous = document.documentElement.style.overflow;
    dialog.showModal();
    document.documentElement.style.overflow = "hidden";
    return () => {
      document.documentElement.style.overflow = previous;
      dialog.close();
    };
  }, [creditsOpen]);

  if (!creditsOpen) return null;
  const view = api.creditView;
  const freeLeft = view?.starterCredits ?? 0;
  const credits = view?.credits ?? 0;
  const entitlements = view?.entitlements;
  const packs = view?.packs ?? CREDIT_PACKS;

  return (
    <dialog
      ref={modal}
      className="credit-sheet"
      closedby="any"
      aria-labelledby="credit-heading"
      onClose={(event) => {
        // A development remount can deliver a queued close after reopening.
        if (!event.currentTarget.open) setCreditsOpen(false);
      }}
      // Touch browsers can retarget a tap just outside the sheet to a nearby
      // control. Check the original pointer coordinates before click dispatch.
      onPointerDownCapture={(event) => {
        const box = event.currentTarget.getBoundingClientRect();
        const { clientX: x, clientY: y } = event;
        outside.current = x < box.left || x > box.right || y < box.top || y > box.bottom;
      }}
      onPointerCancel={() => {
        outside.current = false;
      }}
      onClickCapture={(event) => {
        if (outside.current && event.detail !== 0) {
          event.preventDefault();
          event.stopPropagation();
          event.currentTarget.close();
        }
        outside.current = false;
      }}
    >
      <header>
        <h2 id="credit-heading">Credits and packs</h2>
        <button type="button" aria-label="Close credits" onClick={() => modal.current?.close()}>
          Close <X size={18} aria-hidden="true" />
        </button>
      </header>
      <div className="credit-scroll" tabIndex={0} role="region" aria-label="Credit details">
        <section className="credit-balance">
          <strong>
            {view?.owner
              ? "Owner access"
              : view
                ? (view.allowance?.images ?? 0)+" images · "+(view.allowance?.videos ?? 0)+" videos left"
                : "Start for free"}
          </strong>
          <p>
            {view?.owner
              ? "Eligible renders use the team allowance, so you keep your credits."
              : view
                ? "Browser editing is free. Separate balance: "+freeLeft+" edit credits and "+credits+" paid credits."
                : "Verify once for 10 images and 2 videos when Studio generation is available."}
          </p>
        </section>
        <div className="credit-lines">
          <section>
            <h3>
              <Check size={16} />
              Free without signing in
            </h3>
            <p>Trim clips, add captions and save videos, GIFs or covers for free.</p>
          </section>
          {!view?.owner && (
            <section>
              <h3>Separate shot edits</h3>
              <p>When available, smoothing costs 1 credit, a 720p shot costs 2 and upscaling costs 4.</p>
            </section>
          )}
          <section>
            <h3>Using your own key</h3>
            <p>Meta or OpenRouter bills you directly. Studio takes no credits.</p>
          </section>
          {!view?.owner && (
            <section>
              <h3>Paid Studio credits</h3>
              <p>
                Hosted Muse costs 1 credit per second of input and output video or per group of up to 5
                images.
              </p>
            </section>
          )}
          <a href="/#plans" rel="noreferrer" target="_blank">Compare plans <ArrowUpRight size={16}/></a><br/>
          <a href="/docs/credits" target="_blank" rel="noreferrer">
            See examples and limits <ArrowUpRight size={16} aria-hidden="true" />
          </a>
        </div>
        {!view?.owner && (view?.stripe || view?.simulated) && (
          <p className="bin-note">One time packs · No subscription</p>
        )}
        <div className="pack-list">
          {!view?.owner &&
            (view?.stripe || view?.simulated) &&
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
        <details className="credit-options">
          <summary>Advanced render settings</summary>
          <div className="unlocks">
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
              <span>Custom render settings</span>
              <textarea
                value={api.comfyImport}
                disabled={!entitlements?.comfyImport}
                onChange={(event) => api.setComfyImport(event.target.value)}
                placeholder={
                  entitlements?.comfyImport ? "Paste your workflow JSON" : "Batch pack unlocks import"
                }
                rows={4}
              />
            </label>
          </div>
        </details>
        {view && view.ledger.length > 0 ? (
          <section>
            <h3>Recent activity</h3>
            <ul className="ledger">
              {view.ledger.slice(0, 6).map((entry) => (
                <li key={entry.id}>
                  <span>{entry.note}</span>
                  <em>{entry.credits > 0 ? `+${entry.credits}` : entry.credits}</em>
                </li>
              ))}
            </ul>
          </section>
        ) : null}
      </div>
      <footer>
        <button type="button" onClick={() => modal.current?.close()}>
          <ArrowLeft size={18} aria-hidden="true" /> Back to editor
        </button>
      </footer>
    </dialog>
  );
}
