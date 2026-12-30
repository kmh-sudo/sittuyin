export type Side = "red" | "black";

export type PieceType =
  | "king"
  | "general"
  | "elephant"
  | "horse"
  | "chariot"
  | "pawn";

export interface Piece {
  id: string;
  side: Side;
  type: PieceType;
}

export type BoardState = (Piece | null)[][];

export interface Coord {
  row: number;
  col: number;
}

export interface MoveRecord {
  from: Coord;
  to: Coord;
  piece: Piece;
  captured?: Piece;
  notation: string;
}

export const PIECE_INFO: Record<
  PieceType,
  {
    myanmar: string;
    english: string;
    symbol: string;
    short: string;
    moveHint: string;
  }
> = {
  king: {
    myanmar: "မင်းကြီး",
    english: "Min-gyi (King)",
    symbol: "♔",
    short: "မင်း",
    moveHint: "1 step in any direction",
  },
  general: {
    myanmar: "စစ်ကဲ",
    english: "Sit-ke (General)",
    symbol: "♕",
    short: "စစ်",
    moveHint: "1 step diagonally",
  },
  elephant: {
    myanmar: "ဆင်",
    english: "Sin (Elephant)",
    symbol: "♗",
    short: "ဆင်",
    moveHint: "1 step forward or diagonally",
  },
  horse: {
    myanmar: "မြင်း",
    english: "Myin (Horse)",
    symbol: "♘",
    short: "မြင်း",
    moveHint: "L-shape jump (2×1)",
  },
  chariot: {
    myanmar: "ရထား",
    english: "Yah-hta (Chariot)",
    symbol: "♖",
    short: "ရထား",
    moveHint: "Any distance orthogonally",
  },
  pawn: {
    myanmar: "နယ်",
    english: "Ne (Pawn)",
    symbol: "♙",
    short: "နယ်",
    moveHint: "1 step forward; captures diagonally forward",
  },
};

const FILES = ["a", "b", "c", "d", "e", "f", "g", "h"];

export function toSquareName(row: number, col: number): string {
  return `${FILES[col]}${8 - row}`;
}

export function createInitialBoard(): BoardState {
  const board: BoardState = Array.from({ length: 8 }, () =>
    Array<Piece | null>(8).fill(null)
  );

  let idCounter = 1;
  const place = (row: number, col: number, side: Side, type: PieceType) => {
    board[row][col] = { id: `${side}-${type}-${idCounter++}`, side, type };
  };

  // Black (top, rows 0-3)
  place(0, 0, "black", "chariot");
  place(0, 7, "black", "chariot");
  place(1, 1, "black", "horse");
  place(1, 2, "black", "elephant");
  place(1, 3, "black", "king");
  place(1, 4, "black", "general");
  place(1, 5, "black", "elephant");
  place(1, 6, "black", "horse");

  // Traditional Sittuyin staggered pawn formation for Black
  for (let c = 0; c < 4; c++) place(2, c, "black", "pawn");
  for (let c = 4; c < 8; c++) place(3, c, "black", "pawn");

  // Red (bottom, rows 4-7)
  place(7, 0, "red", "chariot");
  place(7, 7, "red", "chariot");
  place(6, 1, "red", "horse");
  place(6, 2, "red", "elephant");
  place(6, 3, "red", "general");
  place(6, 4, "red", "king");
  place(6, 5, "red", "elephant");
  place(6, 6, "red", "horse");

  // Traditional Sittuyin staggered pawn formation for Red
  for (let c = 0; c < 4; c++) place(4, c, "red", "pawn");
  for (let c = 4; c < 8; c++) place(5, c, "red", "pawn");

  return board;
}

export const SPECIAL_PIECE_POOL: PieceType[] = [
  "king",
  "general",
  "elephant",
  "elephant",
  "horse",
  "horse",
  "chariot",
  "chariot",
];

export function createPawnOnlyBoard(): BoardState {
  const board: BoardState = Array.from({ length: 8 }, () =>
    Array<Piece | null>(8).fill(null)
  );

  let idCounter = 1;
  const place = (row: number, col: number, side: Side, type: PieceType) => {
    board[row][col] = { id: `${side}-${type}-${idCounter++}`, side, type };
  };

  for (let c = 0; c < 4; c++) place(2, c, "black", "pawn");
  for (let c = 4; c < 8; c++) place(3, c, "black", "pawn");

  for (let c = 0; c < 4; c++) place(4, c, "red", "pawn");
  for (let c = 4; c < 8; c++) place(5, c, "red", "pawn");

  return board;
}

export function canPlaceSpecialPiece(
  board: BoardState,
  side: Side,
  row: number,
  col: number
): boolean {
  if (board[row][col] !== null) return false;
  return side === "red" ? row >= 4 && row <= 7 : row >= 0 && row <= 3;
}

export function autoPlaceRemainingPieces(
  board: BoardState,
  side: Side,
  remainingTypes: PieceType[]
): BoardState {
  const nextBoard = board.map((r) => [...r]);
  const available: Coord[] = [];
  const startRow = side === "red" ? 4 : 0;
  const endRow = side === "red" ? 7 : 3;

  for (let r = startRow; r <= endRow; r++) {
    for (let c = 0; c < 8; c++) {
      if (nextBoard[r][c] === null) {
        available.push({ row: r, col: c });
      }
    }
  }

  let idx = 0;
  for (const type of remainingTypes) {
    if (idx >= available.length) break;
    const { row, col } = available[idx++];
    nextBoard[row][col] = {
      id: `${side}-${type}-auto-${row}-${col}-${Date.now()}`,
      side,
      type,
    };
  }

  return nextBoard;
}

function inBounds(r: number, c: number): boolean {
  return r >= 0 && r < 8 && c >= 0 && c < 8;
}

export function getValidMoves(board: BoardState, from: Coord): Coord[] {
  const piece = board[from.row][from.col];
  if (!piece) return [];

  const moves: Coord[] = [];
  const { side, type } = piece;
  const forward = side === "red" ? -1 : 1;

  const tryAdd = (r: number, c: number) => {
    if (!inBounds(r, c)) return;
    const target = board[r][c];
    if (!target || target.side !== side) {
      moves.push({ row: r, col: c });
    }
  };

  switch (type) {
    case "king": {
      for (let dr = -1; dr <= 1; dr++) {
        for (let dc = -1; dc <= 1; dc++) {
          if (dr === 0 && dc === 0) continue;
          tryAdd(from.row + dr, from.col + dc);
        }
      }
      break;
    }

    case "general": {
      const dirs = [
        [-1, -1],
        [-1, 1],
        [1, -1],
        [1, 1],
      ];
      for (const [dr, dc] of dirs) {
        tryAdd(from.row + dr, from.col + dc);
      }
      break;
    }

    case "elephant": {
      const dirs = [
        [forward, 0],
        [-1, -1],
        [-1, 1],
        [1, -1],
        [1, 1],
      ];
      for (const [dr, dc] of dirs) {
        tryAdd(from.row + dr, from.col + dc);
      }
      break;
    }

    case "horse": {
      const jumps = [
        [-2, -1],
        [-2, 1],
        [-1, -2],
        [-1, 2],
        [1, -2],
        [1, 2],
        [2, -1],
        [2, 1],
      ];
      for (const [dr, dc] of jumps) {
        tryAdd(from.row + dr, from.col + dc);
      }
      break;
    }

    case "chariot": {
      const dirs = [
        [-1, 0],
        [1, 0],
        [0, -1],
        [0, 1],
      ];
      for (const [dr, dc] of dirs) {
        let r = from.row + dr;
        let c = from.col + dc;
        while (inBounds(r, c)) {
          const target = board[r][c];
          if (!target) {
            moves.push({ row: r, col: c });
          } else {
            if (target.side !== side) {
              moves.push({ row: r, col: c });
            }
            break;
          }
          r += dr;
          c += dc;
        }
      }
      break;
    }

    case "pawn": {
      const nr = from.row + forward;
      if (inBounds(nr, from.col) && !board[nr][from.col]) {
        moves.push({ row: nr, col: from.col });
      }
      for (const dc of [-1, 1]) {
        const nc = from.col + dc;
        if (inBounds(nr, nc)) {
          const target = board[nr][nc];
          if (target && target.side !== side) {
            moves.push({ row: nr, col: nc });
          }
        }
      }
      break;
    }
  }

  return moves;
}

export type AIDifficulty = "easy" | "medium" | "hard";

const PIECE_VALUES: Record<PieceType, number> = {
  king: 1000,
  chariot: 50,
  horse: 32,
  elephant: 25,
  general: 20,
  pawn: 10,
};

export function getAllMoves(
  board: BoardState,
  side: Side
): { from: Coord; to: Coord }[] {
  const all: { from: Coord; to: Coord }[] = [];
  for (let r = 0; r < 8; r++) {
    for (let c = 0; c < 8; c++) {
      const piece = board[r][c];
      if (piece && piece.side === side) {
        const moves = getValidMoves(board, { row: r, col: c });
        for (const to of moves) {
          all.push({ from: { row: r, col: c }, to });
        }
      }
    }
  }
  return all;
}

function evaluateBoard(board: BoardState, side: Side): number {
  let score = 0;
  for (let r = 0; r < 8; r++) {
    for (let c = 0; c < 8; c++) {
      const p = board[r][c];
      if (!p) continue;
      const centerBonus = (3.5 - Math.abs(3.5 - r)) + (3.5 - Math.abs(3.5 - c));
      const val = PIECE_VALUES[p.type] + centerBonus * 0.4;
      score += p.side === side ? val : -val;
    }
  }
  return score;
}

export function chooseAIMove(
  board: BoardState,
  side: Side,
  difficulty: AIDifficulty
): { from: Coord; to: Coord } | null {
  const moves = getAllMoves(board, side);
  if (moves.length === 0) return null;

  if (difficulty === "easy") {
    return moves[Math.floor(Math.random() * moves.length)];
  }

  if (difficulty === "medium") {
    const scored = moves.map((m) => {
      const target = board[m.to.row][m.to.col];
      const captureScore = target ? PIECE_VALUES[target.type] * 2 : 0;
      const centerBonus =
        3.5 - Math.abs(3.5 - m.to.row) + (3.5 - Math.abs(3.5 - m.to.col));
      return { move: m, score: captureScore + centerBonus + Math.random() * 2 };
    });
    scored.sort((a, b) => b.score - a.score);
    return scored[0].move;
  }

  // Hard: 2-ply minimax (our move -> opponent's best reply)
  const opponent: Side = side === "red" ? "black" : "red";
  let bestMove = moves[0];
  let bestScore = -Infinity;

  for (const m of moves) {
    const nextBoard = board.map((r) => [...r]);
    nextBoard[m.to.row][m.to.col] = nextBoard[m.from.row][m.from.col];
    nextBoard[m.from.row][m.from.col] = null;

    const oppMoves = getAllMoves(nextBoard, opponent);
    let worstReplyScore = Infinity;

    if (oppMoves.length === 0) {
      worstReplyScore = evaluateBoard(nextBoard, side);
    } else {
      for (const om of oppMoves) {
        const afterOpp = nextBoard.map((r) => [...r]);
        afterOpp[om.to.row][om.to.col] = afterOpp[om.from.row][om.from.col];
        afterOpp[om.from.row][om.from.col] = null;
        const s = evaluateBoard(afterOpp, side);
        if (s < worstReplyScore) {
          worstReplyScore = s;
        }
      }
    }

    if (worstReplyScore > bestScore) {
      bestScore = worstReplyScore;
      bestMove = m;
    }
  }

  return bestMove;
}

export interface PromotionRulesConfig {
  enabled: boolean;
  requireCapturedGeneral: boolean;
  immediatePromotion: boolean;
}

export const DEFAULT_PROMOTION_CONFIG: PromotionRulesConfig = {
  enabled: true,
  requireCapturedGeneral: true,
  immediatePromotion: true,
};

export function isPromotionSquare(side: Side, row: number, col: number): boolean {
  const onDiagonal = row === col || row + col === 7;
  if (!onDiagonal) return false;
  return side === "red" ? row <= 3 : row >= 4;
}

export function hasGeneralOnBoard(board: BoardState, side: Side): boolean {
  for (let r = 0; r < 8; r++) {
    for (let c = 0; c < 8; c++) {
      const p = board[r][c];
      if (p && p.side === side && p.type === "general") {
        return true;
      }
    }
  }
  return false;
}

export function canPromotePawn(
  board: BoardState,
  side: Side,
  row: number,
  col: number,
  config: PromotionRulesConfig
): boolean {
  if (!config.enabled) return false;
  if (!isPromotionSquare(side, row, col)) return false;
  if (config.requireCapturedGeneral && hasGeneralOnBoard(board, side)) {
    return false;
  }
  return true;
}
