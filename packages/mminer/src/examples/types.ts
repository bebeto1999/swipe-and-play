import type { Project } from '../core/schema';

/** The gallery sections, in the order the Examples screen lists them. */
export type ExampleSection =
  | 'puzzle' | 'merge' | 'arcade' | 'runner' | 'racing' | 'action' | 'sports'
  | 'sim' | 'strategy' | 'word' | 'board' | 'classic' | 'collection';

export const SECTIONS: Array<{ id: ExampleSection; label: string; emoji: string; about: string }> = [
  { id: 'puzzle', label: 'Puzzle', emoji: '🧩', about: 'Blocks, match-3, numbers and brain teasers' },
  { id: 'merge', label: 'Merge & sort', emoji: '🔀', about: 'Merge, sort, triple-match and jams' },
  { id: 'arcade', label: 'Arcade', emoji: '⚡', about: 'Quick one-touch games and .io battles' },
  { id: 'runner', label: 'Runner & platformer', emoji: '🏃', about: 'Run, jump, swing and dodge' },
  { id: 'racing', label: 'Racing & driving', emoji: '🏎️', about: 'Cars, bikes, hills and traffic' },
  { id: 'action', label: 'Action & shooter', emoji: '💥', about: 'Shoot, survive and battle' },
  { id: 'sports', label: 'Sports', emoji: '⚽', about: 'Ball games, pool, golf and more' },
  { id: 'sim', label: 'Simulation & idle', emoji: '🍕', about: 'Shops, farms, mines and cooking' },
  { id: 'strategy', label: 'Strategy', emoji: '🏰', about: 'Tower defence, cards and armies' },
  { id: 'word', label: 'Word & brain', emoji: '🔤', about: 'Words, trivia, sudoku and quick thinking' },
  { id: 'board', label: 'Board & card', emoji: '🃏', about: 'Solitaire, Ludo, chess and cards' },
  { id: 'classic', label: 'Classic handheld', emoji: '🕹️', about: 'Simple, fast, one-screen games' },
  { id: 'collection', label: 'Collections', emoji: '📚', about: 'Many mini-games in one' },
];

export interface Example {
  id: string; name: string; blurb: string; mode: '3d' | '2d'; color: string; make(): Project;
  /** Where the gallery lists it: a full game with levels, a mini-game collection, or both. */
  category?: Array<'game' | 'collection' | 'showcase'>;
  /** The gallery section (see SECTIONS). Without one it is listed under Arcade. */
  section?: ExampleSection;
  /** Picture on the gallery card (public path, e.g. examples/thumbs/<id>.webp), made by scripts/capture-thumbs. */
  image?: string;
  /** Short genre label on the card ("Racing", "Rhythm", "Puzzle"). */
  genre?: string;
}
