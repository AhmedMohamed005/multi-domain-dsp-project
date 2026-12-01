/** Load the three parts of the page. */
import { initSignals } from "./signals.js";
import { initAudio } from "./audio.js";
import { initImages } from "./images.js";

const initialHash = location.hash;
const loaded = Promise.all([initSignals(), initAudio(), initImages()]);

// A bookmarked part can move while the content above it loads.
if (["#signals", "#audio", "#images"].includes(initialHash)) {
  loaded.then(() => {
    if (location.hash === initialHash) document.getElementById(initialHash.slice(1)).scrollIntoView();
  });
}
