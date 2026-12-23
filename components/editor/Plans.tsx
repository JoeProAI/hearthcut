"use client";
import Link from "next/link";
import { useState } from "react";
import { offers, estimateVideos, type Offer } from "@/lib/offers";

const order: Offer[] = ["free", "boost", "creator", "pro"];
const benefits = {
  free: "One saved style on this device. No card needed.",
  boost: "Finish a single project. No subscription.",
  creator: "Planned with 4K, batch export and unlimited saved styles.",
  pro: "Everything in Creator plus priority rendering.",
};
export function Plans({ ready, signedIn, sandbox }: { ready: boolean; signedIn: boolean; sandbox: boolean }) {
  const [count, setCount] = useState(1);
  const estimate = estimateVideos(count);
  const [message, say] = useState("");
  const [busy, wait] = useState(false);
  async function checkout(offer: Offer) {
    wait(true);
    try {
      const res = await fetch("/api/plan-checkout", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ offer }),
      });
      const data = await res.json();
      if (!res.ok || !data.url) throw Error(data.error || "Checkout unavailable");
      window.location.assign(data.url);
    } catch (e) {
      say(e instanceof Error ? e.message : "Try again later.");
      wait(false);
    }
  }
  return (
    <section id="plans" className="plans">
      <h2>What can I make for free?</h2>
      <p>
        Edit and export in your browser for free. No account needed. Verify your email for a one time
        allowance of 10 Studio images and 2 five second videos.
        {!ready && " Studio generation is currently unavailable."}
      </p>
      <div className="planGrid">
        {order.map((id) => {
          const plan = offers[id];
          return (
            <article key={id}>
              <strong>{plan.name}</strong>
              <div>
                <b>${plan.dollars}</b> {plan.monthly ? "/ month" : id === "free" ? "to start" : "once"}
              </div>
              <p>
                {plan.images} images <em>+</em> {plan.videos} videos
              </p>
              <small>{benefits[id]}</small>
              {id === "free" ? (
                <button
                  onClick={() =>
                    signedIn
                      ? document.getElementById("tools")?.scrollIntoView()
                      : window.dispatchEvent(new Event("studio-sign-in"))
                  }
                >
                  {signedIn ? "Browse free tools" : "Join free"}
                </button>
              ) : sandbox && signedIn ? (
                <button disabled={busy} onClick={() => checkout(id)}>
                  Test checkout
                </button>
              ) : (
                <span>Price preview</span>
              )}
            </article>
          );
        })}
      </div>
      {message && <p role="alert">{message}</p>}
      <div className="planner">
        <label htmlFor="projects">How many short videos do you need?</label>
        <input
          id="projects"
          type="range"
          min="1"
          max="100"
          value={count}
          onChange={(e) => setCount(+e.target.value)}
        />
        <output>
          {count} {count === 1 ? "video" : "videos"}
        </output>
        <p>
          {estimate.dollars
            ? "$" + estimate.dollars + " for " + estimate.label + " with your welcome allowance."
            : "Your welcome allowance covers this."}{" "}
          Estimate for a new account in its first month, assuming one generation per video.
        </p>
      </div>
      <small>
        {sandbox
          ? "Test checkout only."
          : "Paid plans are previews. No purchases or automatic renewals are active."}{" "}
        Monthly units expire at the end of the paid period.
      </small>
      <p>
        <strong>Premium generation is separate.</strong> Hosted Muse uses 1 paid credit per second of input
        and output video combined, or 1 per group of up to 5 images in a request. Your personal key uses zero
        Studio credits. Your provider may charge you.
      </p>
      <small>
        Shot edits have their own quotes. <Link href="/docs/credits">See pricing examples</Link>
      </small>
    </section>
  );
}
