// For local API tests only. Browser scenarios use the emulator's account picker.
export async function demoGoogleAccount(email) {
  if (
    process.env.VERCEL ||
    (process.env.FIREBASE_PROJECT_ID && process.env.FIREBASE_PROJECT_ID !== "demo-woori") ||
    !/^[a-z0-9._-]+@example\.test$/i.test(email)
  )
    throw Error("Use the local Firebase emulator and a disposable account.");
  const response = await fetch(
    "http://127.0.0.1:9099/identitytoolkit.googleapis.com/v1/accounts:signInWithIdp?key=demo-key",
    {
      method: "POST",
      redirect: "error",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        requestUri: "http://127.0.0.1",
        postBody: new URLSearchParams({
          providerId: "google.com",
          id_token: JSON.stringify({ sub: email, email, email_verified: true }),
        }).toString(),
        returnSecureToken: true,
      }),
    },
  );
  if (!response.ok) throw new Error("Demo Google sign-in failed (" + response.status + ")");
  const account = await response.json();
  const payload = JSON.parse(Buffer.from(account.idToken.split(".")[1], "base64url"));
  if (
    payload.aud !== "demo-woori" ||
    payload.firebase?.sign_in_provider !== "google.com" ||
    account.email !== email
  )
    throw Error("Unexpected emulator account");
  return account;
}
