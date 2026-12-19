import { useState, useEffect, useRef } from "react";
import { UserRound, X } from "lucide-react";
export function Session() {
  const [state, set] = useState({ enabled: false, signedIn: false });
  const [email, address] = useState(""),
    [code, token] = useState(""),
    [sent, step] = useState(false),
    [busy, wait] = useState(false),
    [error, say] = useState("");
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    fetch("/api/session")
      .then((r) => r.json())
      .then(set)
      .catch(() => {});
  }, []);
  useEffect(() => {
    const open = () => {
      if (!state.signedIn) dialog.current?.showModal();
    };
    window.addEventListener("studio-sign-in", open);
    return () => window.removeEventListener("studio-sign-in", open);
  }, [state.signedIn]);
  if (!state.enabled) return null;
  async function submit() {
    wait(true);
    say("");
    try {
      const response = await fetch("/api/session", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(state.signedIn ? { logout: true } : sent ? { email, code } : { email }),
      });
      if (!response.ok || !(await response.json()).ok) throw Error();
      if (!sent && !state.signedIn) {
        step(true);
        return;
      }
      set({ ...state, signedIn: !state.signedIn });
      step(false);
      address("");
      token("");
      window.dispatchEvent(new CustomEvent("studio-auth", { detail: { logout: state.signedIn } }));
      dialog.current?.close();
    } catch {
      say(sent ? "Check the code or request another." : "Could not reach your account. Please try again.");
    } finally {
      wait(false);
    }
  }
  return (
    <>
      <button
        className="account"
        aria-label={state.signedIn ? "Sign out" : "Sign in"}
        onClick={() => dialog.current?.showModal()}
      >
        <UserRound />
        <span>{state.signedIn ? "Sign out" : "Sign in"}</span>
      </button>
      <dialog
        ref={dialog}
        className="access"
        onClose={() => {
          token("");
          say("");
        }}
      >
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void submit();
          }}
        >
          <button type="button" aria-label="Close" onClick={() => dialog.current?.close()}>
            <X />
          </button>
          <h2>{state.signedIn ? "Sign out of Studio?" : sent ? "Check your inbox" : "Free Launch Crew"}</h2>
          {state.signedIn ? (
            <p>Your current edit stays in this tab.</p>
          ) : sent ? (
            <>
              <p>Enter the code sent to {email}.</p>
              <input
                aria-label="Email code"
                value={code}
                onChange={(e) => token(e.target.value.trim())}
                inputMode="numeric"
                autoComplete="one-time-code"
                required
              />
              <button
                type="button"
                onClick={() => {
                  step(false);
                  token("");
                  say("");
                }}
              >
                Change email
              </button>
            </>
          ) : (
            <>
              <p>Sign in with email for 10 starter credits. No card required.</p>
              <input
                placeholder="Email address"
                type="email"
                aria-label="Email address"
                autoComplete="email"
                required
                value={email}
                onChange={(e) => address(e.target.value)}
              />
            </>
          )}
          {error && <p role="alert">{error}</p>}
          <button className="primary" disabled={busy}>
            {busy ? "Please wait" : state.signedIn ? "Sign out" : sent ? "Sign in" : "Send code"}
          </button>
        </form>
      </dialog>
    </>
  );
}
