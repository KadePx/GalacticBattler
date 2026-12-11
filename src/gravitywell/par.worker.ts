// Builds the day's well and works out its par off the main thread: up to two seconds or so.
import { makeDict, puzzle } from './sim';

self.onmessage = (e: MessageEvent<{ day: string; words: string }>) => {
  self.postMessage(puzzle(e.data.day, makeDict(e.data.words)));
};
