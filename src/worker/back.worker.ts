/** Places the atoms away from the page, so nothing freezes while a large system is worked on. */
import { backDesk } from "./back";
import type { BackRequest, BackResponse } from "./protocol";

const desk = backDesk();

self.onmessage = (event: MessageEvent<BackRequest>) => desk(event.data, (message: BackResponse) => (self as unknown as Worker).postMessage(message));
