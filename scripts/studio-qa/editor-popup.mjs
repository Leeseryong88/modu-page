// The Auth emulator still loads a Google-hosted script to communicate with
// its own helper iframe. Substitute only that transport during this offline
// test. The real SDK, Firebase emulator iframe, provider picker and consent
// remain in the loop. No account, sign-in result or token is injected here.
export function demoTransport(app, auth) {
  const child = location.origin === auth && location.pathname === "/emulator/auth/iframe";
  if (!child && location.origin !== app) throw Error("Local emulator only");
  function channel(other, target) {
    const handlers = new Map();
    const callbacks = new Map();
    const queue = new Map();
    function accept({ event, payload, id }) {
      if (!handlers.has(event)) {
        queue.set(event, { event, payload, id });
        return;
      }
      const result = handlers.get(event)(payload);
      other.postMessage({ demoReply: id, result }, target);
    }
    window.addEventListener("message", (e) => {
      if (e.origin !== target || e.source !== other || !e.data) return;
      if (e.data.demoReply) {
        const request = callbacks.get(e.data.demoReply);
        if (!request) return;
        callbacks.delete(e.data.demoReply);
        try {
          request.callback([e.data.result]);
        } catch (error) {
          // The installed Auth SDK's _isIframeWebStorageSupported calls
          // cb(true) then unconditionally throws auth/internal-error in the
          // RPC callback. Limit this workaround to that specific ACK. Keep
          // login failures, malformed replies and page exceptions visible.
          if (
            request.event !== "webStorageSupport" ||
            e.data.result?.status !== "ACK" ||
            e.data.result.webStorageSupport !== true ||
            error.code !== "auth/internal-error"
          )
            throw error;
          console.debug("Local iframe received the Auth SDK storage ACK and trailing exception");
        }
      } else if (["webStorageSupport", "authEvent"].includes(e.data.event)) {
        accept(e.data);
      }
    });
    return {
      async restyle() {},
      async ping() {},
      register(event, handler) {
        handlers.set(event, handler);
        if (queue.has(event)) {
          accept(queue.get(event));
          queue.delete(event);
        }
      },
      send(event, payload, callback) {
        const id = crypto.randomUUID();
        callbacks.set(id, { event, callback });
        other.postMessage({ event, payload, id }, target);
      },
    };
  }
  const api = {
    getParentIframe: () => channel(window.parent, app),
    open: ({ url, where }, ready) => {
      const dest = new URL(url);
      if (dest.origin !== auth || dest.pathname !== "/emulator/auth/iframe") throw Error("Unexpected iframe");
      const iframe = document.createElement("iframe");
      iframe.hidden = true;
      iframe.src = url;
      where.append(iframe);
      const events = channel(iframe.contentWindow, auth);
      return new Promise((resolve) => {
        iframe.onload = () => resolve(ready(events));
      });
    },
  };
  window.gapi = {
    iframes: { getContext: () => api, Iframe: true },
    load: (_name, { callback }) => callback(),
  };
  if (child) window.gapi_onload();
  else if (document.currentScript) window[new URL(document.currentScript.src).searchParams.get("onload")]();
}

export async function mockIframeTransport(context, base) {
  if (!/^http:\/\/127\.0\.0\.1:\d+$/.test(base)) throw Error("Local only");
  await context.route("https://apis.google.com/js/api.js*", (route) =>
    route.fulfill({
      contentType: "application/javascript",
      body: "(" + demoTransport.toString() + ")(" + JSON.stringify(base) + ",'http://127.0.0.1:9099');",
    }),
  );
}
