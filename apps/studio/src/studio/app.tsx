import { useEffect } from 'preact/hooks';
import { route } from './router';
import { project, undo, redo } from './store';
import { TabBar, Toast } from './components/ui';
import { GamesScreen } from './screens/Games';
import { SceneScreen } from './screens/Scene';
import { InspectScreen } from './screens/Inspect';
import { DescribeScreen } from './screens/Describe';
import { PlayScreen } from './screens/Play';
import { LogicScreen } from './screens/Logic';
import { ObjectsScreen } from './screens/Objects';
import { AssetsScreen } from './screens/Assets';
import { FlowScreen } from './screens/Flow';
import { ExportScreen } from './screens/Export';
import { CodeScreen } from './screens/Code';
import { HelpScreen } from './screens/Help';
import { SettingsScreen } from './screens/Settings';
import { RuleScreen } from './screens/Rule';
import { VariablesScreen } from './screens/Variables';
import { PolishScreen } from './screens/Polish';
import { ScreenEditor } from './screens/ScreenEditor';
import { CreateWithAIScreen } from './screens/CreateWithAI';
import { PreviewEditorScreen } from './screens/PreviewEditor';
import { RemixScreen } from './screens/Remix';
import { aiHealth } from '@/ai/client';
import { restoreLastProject } from './session';
import { Coach } from './coach';
import { SavePrompt } from './leave';
import { ChangeSheet } from './change';

const WITH_TABS = new Set(['scene', 'objects', 'logic', 'assets', 'flow', 'inspect', 'rule', 'variables', 'screen', 'polish']);

export function App() {
  const r = route.value;
  const p = project.value;

  // A remix (opened from the app) settles the last game itself before it opens the copy (screens/Remix.tsx).
  useEffect(() => { void aiHealth(); if (route.peek().screen !== 'remix') void restoreLastProject(); }, []);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || (e.target as HTMLElement)?.isContentEditable) return;
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') { e.preventDefault(); if (e.shiftKey) redo(); else undo(); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  let body;
  if (!p && r.screen !== 'games' && r.screen !== 'help' && r.screen !== 'settings' && r.screen !== 'create' && r.screen !== 'remix') {
    body = <GamesScreen />;
  } else {
    switch (r.screen) {
      case 'games': body = <GamesScreen />; break;
      case 'scene': body = <SceneScreen />; break;
      case 'inspect': body = <InspectScreen id={r.id ?? ''} />; break;
      case 'describe': body = <DescribeScreen objectId={r.id ?? ''} scriptId={r.sub} />; break;
      case 'play': body = <PlayScreen />; break;
      case 'logic': body = <LogicScreen filter={r.id} />; break;
      case 'objects': body = <ObjectsScreen />; break;
      case 'assets': body = <AssetsScreen tab={r.id} />; break;
      case 'flow': body = <FlowScreen />; break;
      case 'export': body = <ExportScreen />; break;
      case 'code': body = <CodeScreen scriptId={r.id} />; break;
      case 'help': body = <HelpScreen topic={r.id} />; break;
      case 'settings': body = <SettingsScreen />; break;
      case 'rule': body = <RuleScreen ruleId={r.id} />; break;
      case 'variables': body = <VariablesScreen />; break;
      case 'polish': body = <PolishScreen />; break;
      case 'screen': body = <ScreenEditor screenId={r.id} />; break;
      case 'create': body = <CreateWithAIScreen />; break;
      case 'preview': body = <PreviewEditorScreen />; break;
      case 'remix': body = <RemixScreen gameId={r.id ?? ''} />; break;
      default: body = <GamesScreen />;
    }
  }
  const tabs = p && WITH_TABS.has(r.screen);
  return (
    <div class="mm-column">
      {body}
      {p && r.screen !== 'create' && r.screen !== 'remix' ? <Coach /> : null}
      {tabs ? <TabBar /> : null}
      <ChangeSheet />
      <SavePrompt />
      <Toast />
    </div>
  );
}
