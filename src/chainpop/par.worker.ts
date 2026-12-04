// Works out the day's par (the best line of three taps) off the main thread: up to a second or so.
import { bestLine, makeBoard } from './sim';

self.onmessage = (e: MessageEvent<string>) => {
  self.postMessage(bestLine(makeBoard(e.data)));
};
