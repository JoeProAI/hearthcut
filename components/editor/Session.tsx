import { useState, useEffect } from "react";
export function Session() {
  const [state, set] = useState({ enabled: false, signedIn: false });
  useEffect(() => {
    fetch("/api/session")
      .then((r) => r.json())
      .then(set)
      .catch(() => {});
  }, []);
  if (!state.enabled) return null;
  return (
    <button
      className="btn btn-ghost"
      onClick={async () => {
        const send = async (data: object) =>
          (
            await (
              await fetch("/api/session", {
                method: "POST",
                headers: { "content-type": "application/json" },
                body: JSON.stringify(data),
              })
            ).json()
          ).ok;
        if (state.signedIn) {
          await send({ logout: true });
          location.reload();
          return;
        }
        const email = prompt("Email for your studio sign in code");
        if (!email) return;
        if (!(await send({ email }))) return alert("Could not send code.");
        const code = prompt("Enter the code from your email");
        if (code && (await send({ email, code }))) {
          set({ ...state, signedIn: true });
          window.dispatchEvent(new Event("studio-auth"));
        } else alert("Could not verify code.");
      }}
    >
      {state.signedIn ? "Sign out" : "Sign in"}
    </button>
  );
}
