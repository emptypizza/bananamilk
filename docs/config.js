(() => {
  "use strict";

  const here = new URL(".", document.currentScript.src);
  const unlockEndpoint = "https://notebook-entry-bananamilk.ourleeds.chatgpt.site/unlock";
  const validSeed = (value) => typeof value === "string" && /^[\w-]{43}$/.test(value);
  const decode = (value) => Uint8Array.from(atob(value), (c) => c.charCodeAt(0));

  function clearLegacyFragment() {
    if (new URLSearchParams(location.hash.slice(1)).has("invite")) {
      history.replaceState(null, "", location.pathname + location.search);
    }
  }

  clearLegacyFragment();
  window.addEventListener("hashchange", clearLegacyFragment);
  try {
    sessionStorage.removeItem("notebook-invitation:" + here.pathname);
  } catch {
    // Storage can be unavailable in private browsing.
  }

  // Older Pages HTML restricted requests to the same origin.
  if (document.getElementById("trust-option")) {
    const fresh = new URL(location.href);
    if (!fresh.searchParams.has("page-version")) {
      fresh.searchParams.set("page-version", "2");
      location.replace(fresh.href);
    }
  }

  async function fetchJson(path, options) {
    const response = await fetch(path, {
      cache: "no-store", credentials: "omit", redirect: "error", referrerPolicy: "no-referrer", ...options,
    });
    if (!response.ok) {
      throw Object.assign(new Error("Request failed"), {status: response.status});
    }
    return response.json();
  }

  async function decrypt(envelope, seed, pin) {
    if (envelope.version !== 1 || envelope.iterations !== 600000) throw new Error("Unsupported notebook format");
    const material = await crypto.subtle.importKey("raw", new TextEncoder().encode(seed + ":" + pin), "PBKDF2", false, ["deriveKey"]);
    const key = await crypto.subtle.deriveKey(
      {name: "PBKDF2", salt: decode(envelope.salt), iterations: envelope.iterations, hash: "SHA-256"},
      material, {name: "AES-GCM", length: 256}, false, ["decrypt"]
    );
    const bytes = await crypto.subtle.decrypt({name: "AES-GCM", iv: decode(envelope.iv)}, key, decode(envelope.data));
    return JSON.parse(new TextDecoder().decode(bytes));
  }

  window.openNotebook = async (pin, signal) => {
    const {seed} = await fetchJson(unlockEndpoint, {
      method: "POST", headers: {"Content-Type": "text/plain;charset=UTF-8", Accept: "application/json"},
      body: pin, signal,
    });
    if (!validSeed(seed)) throw new Error("Invalid unlock response");
    const envelope = await fetchJson(new URL("notebook.enc.json", here), {signal});
    const notebook = await decrypt(envelope, seed, pin);
    signal.throwIfAborted();
    return notebook;
  };
})();
