import { createSignal } from "solid-js";

export type Ui = typeof import("@/ui");

const [ui, setUi] = createSignal<Ui | null>(null);
let pending: Promise<Ui> | null = null;

export { ui };
export function loadUi(): Promise<Ui> {
  return (pending ??= import("@/ui").then(
    (m) => {
      setUi(() => m);
      return m;
    },
    (e) => {
      pending = null;
      throw e;
    },
  ));
}

const send = (kind: "success" | "error" | null, message: string) => {
  loadUi().then(
    (m) => (kind ? m.toast[kind] : m.toast)(message),
    () => {},
  );
};
export const toast = Object.assign((message: string) => send(null, message), {
  success: (message: string) => send("success", message),
  error: (message: string) => send("error", message),
});
