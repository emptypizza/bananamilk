(() => {
  "use strict";

  const here = new URL(".", document.currentScript.src);
  const storageKey = "notebook-invitation:" + here.pathname;
  const validSeed = (value) => typeof value === "string" && /^[\w-]{43}$/.test(value);
  const decode = (value) => Uint8Array.from(atob(value), (c) => c.charCodeAt(0));
  const remember = document.getElementById("remember");
  const trustOption = document.getElementById("trust-option");
  let invite = null;

  function storedInvite() {
    try {
      const value = sessionStorage.getItem(storageKey);
      return validSeed(value) ? value : null;
    } catch {
      return null;
    }
  }

  function savePreference(enabled) {
    try {
      if (enabled && invite) sessionStorage.setItem(storageKey, invite);
      else sessionStorage.removeItem(storageKey);
    } catch {
      // Storage can be unavailable in private browsing.
    }
    remember.defaultChecked = Boolean(invite && storedInvite() === invite);
    remember.checked = remember.defaultChecked;
  }

  function takeInvitation() {
    const params = new URLSearchParams(location.hash.slice(1));
    if (!params.has("invite")) return false;
    const value = params.get("invite");
    history.replaceState(null, "", location.pathname + location.search);
    invite = validSeed(value) ? value : null;
    savePreference(Boolean(invite && storedInvite() === invite));
    trustOption.hidden = !invite;
    return true;
  }

  invite = storedInvite();
  remember.defaultChecked = Boolean(invite);
  trustOption.hidden = !invite;
  takeInvitation();
  remember.addEventListener("change", () => {
    if (!remember.checked) savePreference(false);
  });
  window.addEventListener("hashchange", () => {
    if (takeInvitation()) window.dispatchEvent(new Event("notebookinvitechange"));
  });
  window.hasNotebookInvite = () => Boolean(invite);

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
    if (!invite) throw Object.assign(new Error("Invitation required"), { status: 428 });
    const seed = invite;
    const envelope = await fetchJson(new URL("notebook.enc.json", here), {signal});
    let notebook;
    try {
      notebook = await decrypt(envelope, seed, pin);
    } catch (error) {
      if (error.name === "OperationError") {
        throw Object.assign(new Error("Unlock failed"), { status: 401 });
      }
      throw error;
    }
    signal.throwIfAborted();
    if (seed !== invite) throw new DOMException("Invitation changed", "AbortError");
    savePreference(remember.checked);
    return notebook;
  };
})();
