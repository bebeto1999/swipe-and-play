/**
 * Examples in the "board" section of the gallery (see SECTIONS in ../types.ts). Each game lives in
 * src/examples/board/<id>.ts; add it here and it shows up on the Examples screen.
 */
import type { Example } from '../types';
import { patienceProject } from '../board/patience';
import { ludoRaceProject } from '../board/ludorace';
import { colourCardsProject } from '../board/colourcards';
import { mahjongMatchProject } from '../board/mahjongmatch';
import { chessClubProject } from '../board/chessclub';

export const BOARD_EXAMPLES: Example[] = [
  { id: 'patience', section: 'board', name: 'Patience', blurb: '2D Klondike solitaire on green baize: drag or tap cards, draw 1 or draw 3, undo and hints, auto-finish and a bouncing card cascade; every deal can be won.', mode: '2d', color: '#17714A', make: patienceProject, category: ['game'], genre: 'Solitaire' },
  { id: 'ludorace', section: 'board', name: 'Ludo Race', blurb: '3D Ludo against three bots: roll the tumbling die, leave the yard on a 6, capture rivals, hide on star squares and race every pawn home over six tables.', mode: '3d', color: '#C8553D', make: ludoRaceProject, category: ['game'], genre: 'Board game' },
  { id: 'colourcards', section: 'board', name: 'Colour Cards', blurb: '2D shedding card game against three bots: match colour or symbol, skip, reverse, +2 and wilds, tap LAST CARD! in time, score rounds over five tables.', mode: '2d', color: '#F0544F', make: colourCardsProject, category: ['game'], genre: 'Card game' },
  { id: 'mahjongmatch', section: 'board', name: 'Mahjong Match', blurb: '2D tile matching: pick free twins off layered mounds of pips, bamboo, numerals, winds, gems and flowers over twelve always-solvable layouts, with hints, shuffle and undo.', mode: '2d', color: '#2FA57A', make: mahjongMatchProject, category: ['game'], genre: 'Mahjong' },
  { id: 'chessclub', section: 'board', name: 'Chess Club', blurb: '3D chess with full rules against five club rivals, from a blundering beginner to a deep-thinking master; tap to see legal moves, undo, hints and a move list.', mode: '3d', color: '#8A5A2B', make: chessClubProject, category: ['game'], genre: 'Chess' },
];
