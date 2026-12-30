// Check the provider of this sign-in. Linked accounts may list Google
// even when the current credential was issued by another provider.
export function isGoogleSignIn(provider: unknown): provider is "google.com" {
  return provider === "google.com";
}
