/**
 * Messages between the studio and the sandboxed play-test iframe. Also the shape of the log.
 */
import type { Project, QualityTier, SettingDef } from '../core/schema';

export type LogKind = 'rule' | 'script' | 'error' | 'info' | 'test';
export interface LogEntry { at: number; kind: LogKind; text: string; object?: string; }

export interface BootOptions {
  /** Scene to start in (default project.start). */
  sceneId?: string;
  /** Blob or data URLs for imported assets, by asset id. */
  blobs?: Record<string, string>;
  /**
   * The game's songs as data URLs, by song id: only a downloaded file brings them, so it plays with no connection.
   * Apart from `blobs`, whose keys are the creator's asset ids: a file of theirs can never stand in for a song.
   */
  songs?: Record<string, string>;
  quality?: QualityTier;
  slowMotion?: number;
  showColliders?: boolean;
  /** Running inside the studio: tap-to-edit, logs to the parent. */
  studio?: boolean;
  /** Show the "Made with mMiner" splash before the first scene. */
  splash?: boolean;
  /** Draco decoder URLs, when a model needs them. */
  draco?: { jsUrl: string; wasmUrl: string };
  /** Skip rendering and run the simulation headlessly (tests). */
  headless?: boolean;
  /** Pixels at the top kept free for the studio's own bar (play test). */
  insetTop?: number;
  /**
   * Built for a game feed: 'swipeandplay' (sap-sdk.js on the page) waits held for the feed's start, keeps
   * the vertical swipe for the feed and reports score and game over. Missing: the game starts by itself.
   */
  target?: 'swipeandplay';
  /** The screens' stylesheet comes as a file (game.css): no <style> element is added. */
  cssFile?: boolean;
  /** Variables set before the first scene loads (a feed's preview start). */
  vars?: Record<string, number | string | boolean>;
}

export type ToRuntime =
  | { type: 'load'; project: Project; options: BootOptions }
  | { type: 'pause' } | { type: 'resume' } | { type: 'stop' }
  | { type: 'slowMotion'; factor: number }
  | { type: 'colliders'; on: boolean }
  | { type: 'quality'; tier: QualityTier }
  | { type: 'setting'; objectId: string; behaviourId: string; key: string; value: number | string | boolean }
  /** `fresh`: as a new run ("Play from the start"), so the music begins anew too. */
  | { type: 'goToScene'; sceneId: string; fresh?: boolean }
  | { type: 'edit'; on: boolean }
  /** "Record my play" (the preview editor): start or stop recording the play test (play-frame/play.ts answers). */
  | { type: 'record'; on: boolean; maxMs?: number };

/** Why a recording of the play test did not start or did not finish. */
export type RecordProblem = 'unsupported' | 'no-game' | 'tainted' | 'failed';

export type FromRuntime =
  | { type: 'ready' }
  | { type: 'loaded'; sceneId: string }
  | { type: 'log'; entry: LogEntry }
  | { type: 'fps'; fps: number; tier: QualityTier }
  | { type: 'vars'; vars: Record<string, number | string | boolean> }
  | { type: 'tapObject'; objectId: string }
  | { type: 'scene'; sceneId: string }
  | { type: 'error'; message: string }
  | { type: 'exposed'; scriptId: string; settings: SettingDef[] }
  | { type: 'recording'; on: boolean; problem?: RecordProblem }
  /** A finished recording of the play test (src/play/record-play.ts). */
  | { type: 'take'; blob: Blob; mime: string; ms: number; width: number; height: number; sound: boolean };

export const RUNTIME_VERSION = '0.1.0';
