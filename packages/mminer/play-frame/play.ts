/**
 * The studio's play test. The runtime waits for a `load` message from the page that framed this one
 * (or, full screen, the studio tab that opened it), then runs the game: see src/runtime/standalone.ts.
 * Served by Swipe & Play's game origin at /studio-play/, in a sandboxed iframe (allow-scripts only),
 * the one place where a studio game's code runs.
 */
import './frame.css';
import '../src/runtime/standalone';
