"use client";
import { useState, useEffect, useRef, useCallback } from "react";
import { UserRound, X } from "lucide-react";
import type { FirebaseOptions } from "firebase/app";

async function browserAuth(config: FirebaseOptions) {
  const [app, sdk] = await Promise.all([import("firebase/app"), import("firebase/auth")]);
  const instance = app.getApps().find((a) => a.name === "studio") ?? app.initializeApp(config, "studio");
  const client = sdk.getAuth(instance);
  await sdk.setPersistence(client, sdk.inMemoryPersistence);
  return { client, sdk };
}
export function Session() {
  const [state, set] = useState<{ firebase?: FirebaseOptions; google?: boolean; openCrew?: boolean; signedIn: boolean }>({ signedIn: false });
  const [email, address] = useState(""),
    [password, secret] = useState(""),
    [create, signup] = useState(false),
    [busy, wait] = useState(false),
    [message, say] = useState("");
  const dialog = useRef<HTMLDialogElement>(null);
  const login = useRef<ReturnType<typeof browserAuth> | null>(null);
  const open = useCallback(() => {
    if (state.firebase && !state.signedIn) login.current = browserAuth(state.firebase);
    dialog.current?.showModal();
  }, [state]);
  useEffect(() => {
    fetch("/api/session", { cache: "no-store" })
      .then((r) => r.json())
      .then(set)
      .catch(() => {});
  }, []);
  useEffect(() => {
    function show() {
      if (!state.signedIn) open();
    }
    window.addEventListener("studio-sign-in", show);
    return () => window.removeEventListener("studio-sign-in", show);
  }, [state, open]);
  if (!state.firebase) return null;
  async function submit(kind: "google" | "email" | "reset") {
    if (busy) return;
    wait(true);
    say("");
    try {
      let token = "";
      if (!state.signedIn) {
        const { client, sdk } = await (login.current ?? browserAuth(state.firebase!));
        if (kind === "reset") {
          if (!email.trim()) {
            say("Enter your email first.");
            return;
          }
          await sdk.sendPasswordResetEmail(client, email.trim());
          say("Check your inbox for a password reset link.");
          return;
        }
        try {
          const { user } =
            kind === "google"
              ? await sdk.signInWithPopup(client, new sdk.GoogleAuthProvider())
              : create
                ? await sdk.createUserWithEmailAndPassword(client, email.trim(), password)
                : await sdk.signInWithEmailAndPassword(client, email.trim(), password);
          if (!user.emailVerified) {
            await sdk.sendEmailVerification(user);
            signup(false);
            secret("");
            say("Open the verification link in your email, then sign in here.");
            return;
          }
          token = await user.getIdToken();
        } finally {
          await sdk.signOut(client);
        }
      }
      const res = await fetch("/api/session", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(state.signedIn ? { logout: true } : { idToken: token }),
      });
      const result = await res.json();
      if (!res.ok || !result.ok) {
        say(result.error || "Sign in failed.");
        return;
      }
      // Mobile privacy settings can discard the session cookie after a successful POST.
      secret("");
      const check = await fetch("/api/session", { cache: "no-store", credentials: "same-origin" });
      const confirmed = check.ok && (await check.json());
      if (confirmed?.signedIn !== !state.signedIn) {
        say(state.signedIn ? "Sign out could not be confirmed. Try again." :
          "Studio could not save your sign in. Open this page in Safari or Chrome and allow cookies.");
        return;
      }
      set(confirmed);
      address("");
      secret("");
      signup(false);
      window.dispatchEvent(new CustomEvent("studio-auth", { detail: { logout: state.signedIn } }));
      dialog.current?.close();
    } catch (error) {
      const code = (error as { code?: string })?.code;
      if (kind === "google") {
        if (code === "auth/popup-closed-by-user" || code === "auth/cancelled-popup-request") return;
        say(code === "auth/unauthorized-domain" ? "Google sign in is unavailable on this domain. Use email instead." :
          "Google sign in could not open. Try Safari or Chrome, or use email below.");
        return;
      }
      say(
        create
          ? "Check your email and password, or sign in if you already have an account."
          : "Could not complete sign in. Check your details or try again.",
      );
    } finally {
      wait(false);
    }
  }
  return (
    <>
      <button className="account" aria-label={state.signedIn ? "Sign out" : "Sign in"} onClick={open}>
        <UserRound size={16} />
        <span>{state.signedIn ? "Sign out" : "Sign in"}</span>
      </button>
      <dialog
        ref={dialog}
        className="access studioLogin"
        aria-labelledby="accountTitle"
        onClose={() => {
          secret("");
          say("");
        }}
      >
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void submit("email");
          }}
        >
          <button type="button" aria-label="Close" onClick={() => dialog.current?.close()}>
            <X size={16} />
          </button>
          <h2 id="accountTitle">
            {state.signedIn ? "Sign out of Studio?" : create ? "Create your account" : "Sign in to Studio"}
          </h2>
          {state.signedIn ? (
            <p>Your current edit stays in this tab.</p>
          ) : (
            <>
              <p>{state.openCrew ? "Verify your email to claim one Muse Video 2 shot and one Muse Image 2 image while the launch budget lasts. No card needed." : "Sign in to access your Studio account. Browser editing is free without an account."}</p>
              {state.google && <button type="button" disabled={busy} onClick={() => void submit("google")}>
                Continue with Google
              </button>}
              <input
                type="email"
                aria-label="Email address"
                placeholder="Email address"
                required
                autoComplete="email"
                value={email}
                onChange={(e) => address(e.target.value)}
              />
              <input
                type="password"
                aria-label="Password"
                placeholder="Password"
                required
                minLength={create ? 8 : undefined}
                autoComplete={create ? "new-password" : "current-password"}
                value={password}
                onChange={(e) => secret(e.target.value)}
              />
            </>
          )}
          {message && <p role="status">{message}</p>}
          <button className="primary" disabled={busy}>
            {busy
              ? "Please wait…"
              : state.signedIn
                ? "Sign out"
                : create
                  ? "Create account"
                  : "Sign in with email"}
          </button>
          {!state.signedIn && (
            <>
              <button
                disabled={busy}
                type="button"
                onClick={() => {
                  signup(!create);
                  say("");
                  secret("");
                }}
              >
                {create ? "Already registered? Sign in" : "New here? Create an account"}
              </button>
              {!create && (
                <button type="button" disabled={busy} onClick={() => void submit("reset")}>
                  Forgot password?
                </button>
              )}
            </>
          )}
        </form>
      </dialog>
    </>
  );
}
