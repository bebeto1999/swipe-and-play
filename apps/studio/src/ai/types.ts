import type { Rule, SettingDef } from '@sap/mminer/core/schema';

export interface SceneSummary {
  name: string;
  about?: string;
  mode: '3d' | '2d';
  objects: Array<{ name: string; kind: string; tags: string[]; about?: string; builtins: string[]; scripts: string[]; physics?: string }>;
  variables: Array<{ name: string; type: string; value: number | string | boolean }>;
  rules: string[];
}

export interface BehaviourRequest {
  words: string;
  object: { id: string; name: string; kind: string; tags: string[]; about?: string; physics?: string; behaviours: Array<{ kind: 'builtin' | 'script'; ref: string; name: string; settings: Record<string, number | string | boolean> }> };
  scene: SceneSummary;
  scenes: string[];
  screens: string[];
  /** Previous attempt when retrying after an error or a rewrite. */
  previous?: { source: string; error?: string; words?: string };
}

export interface BehaviourResponse {
  name: string;
  steps: string[];
  settings: SettingDef[];
  source: string;
  notes: string[];
  from: 'claude' | 'offline';
  /** Built-ins the object needs for this script (e.g. mover). The studio attaches them. */
  needsBuiltins?: string[];
  understood?: boolean;
}

export interface RulesRequest {
  words: string;
  scene: SceneSummary;
  scenes: string[];
  screens: string[];
}

export interface RulesResponse {
  rules: Rule[];
  steps: string[];
  notes: string[];
  from: 'claude' | 'offline';
}

export interface AiHealth { ok: boolean; mode: 'claude' | 'offline'; model?: string; }
