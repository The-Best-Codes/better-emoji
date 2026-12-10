import { decodeMashups } from "./mashups";

addEventListener(
  "message",
  (event: MessageEvent<{ bytes: ArrayBuffer; count: number }>) => {
    const mashups = decodeMashups(
      new Uint8Array(event.data.bytes),
      event.data.count,
    );
    postMessage(mashups, {
      transfer: [mashups.cells.buffer, mashups.positions.buffer],
    });
  },
);
