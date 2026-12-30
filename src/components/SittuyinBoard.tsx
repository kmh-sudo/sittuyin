"use client";

import { useState, useMemo, useEffect, useCallback } from "react";
import {
  AIDifficulty,
  BoardState,
  Coord,
  DEFAULT_PROMOTION_CONFIG,
  MoveRecord,
  PIECE_INFO,
  Piece,
  PieceType,
  PromotionRulesConfig,
  SPECIAL_PIECE_POOL,
  Side,
  autoPlaceRemainingPieces,
  canPlaceSpecialPiece,
  canPromotePawn,
  chooseAIMove,
  createPawnOnlyBoard,
  getAllMoves,
  getValidMoves,
  toSquareName,
} from "../lib/sittuyin";

type GamePhase = "setup-red" | "setup-black" | "playing";
type GameMode = "pvp" | "tutorial";
type GameResult = {
  status: "win" | "loss" | "draw";
  winner?: Side;
  reason: string;
} | null;

const FILES = ["a", "b", "c", "d", "e", "f", "g", "h"];

export default function SittuyinBoard() {
  const [mode, setMode] = useState<GameMode>("pvp");
  const [opponent, setOpponent] = useState<"human" | "ai">("human");
  const [aiLevel, setAiLevel] = useState<AIDifficulty>("medium");
  const [board, setBoard] = useState<BoardState>(() => createPawnOnlyBoard());
  const [phase, setPhase] = useState<GamePhase>("setup-red");
  const [timeLeft, setTimeLeft] = useState<number>(15);
  const [showRules, setShowRules] = useState<boolean>(false);
  const [redPool, setRedPool] = useState<PieceType[]>(() => [...SPECIAL_PIECE_POOL]);
  const [blackPool, setBlackPool] = useState<PieceType[]>(() => [...SPECIAL_PIECE_POOL]);
  const [selectedPoolIndex, setSelectedPoolIndex] = useState<number>(0);

  const [turn, setTurn] = useState<Side>("red");
  const [selected, setSelected] = useState<Coord | null>(null);
  const [flipped, setFlipped] = useState(false);
  const [showCoords, setShowCoords] = useState(true);
  const [capturedByRed, setCapturedByRed] = useState<Piece[]>([]);
  const [capturedByBlack, setCapturedByBlack] = useState<Piece[]>([]);
  const [history, setHistory] = useState<MoveRecord[]>([]);
  const [gameResult, setGameResult] = useState<GameResult>(null);
  const [promotionConfig, setPromotionConfig] = useState<PromotionRulesConfig>(
    DEFAULT_PROMOTION_CONFIG
  );
  const [pendingPromotion, setPendingPromotion] = useState<Coord | null>(null);

  const checkGameOver = useCallback(
    (
      nextBoard: BoardState,
      movingSide: Side,
      capturedPiece: Piece | null
    ): GameResult => {
      if (capturedPiece?.type === "king") {
        const isPlayerLoss = opponent === "ai" && movingSide === "black";
        return {
          status: isPlayerLoss ? "loss" : "win",
          winner: movingSide,
          reason: `${
            movingSide === "red" ? "Red (အနီ)" : "Black (အနက်)"
          } captured the opponent's King (မင်းကြီး).`,
        };
      }

      const nextTurn: Side = movingSide === "red" ? "black" : "red";
      const remainingMoves = getAllMoves(nextBoard, nextTurn);
      if (remainingMoves.length === 0) {
        return {
          status: "draw",
          reason: `${
            nextTurn === "red" ? "Red (အနီ)" : "Black (အနက်)"
          } has no legal moves remaining.`,
        };
      }

      let pieceCount = 0;
      for (let r = 0; r < 8; r++) {
        for (let c = 0; c < 8; c++) {
          if (nextBoard[r][c]) pieceCount++;
        }
      }
      if (pieceCount <= 2) {
        return {
          status: "draw",
          reason: "Only Kings remain on the board (insufficient material).",
        };
      }

      return null;
    },
    [opponent]
  );

  const finishSetupTurn = useCallback(() => {
    if (phase === "setup-red") {
      if (redPool.length > 0) {
        setBoard((prev) => autoPlaceRemainingPieces(prev, "red", redPool));
        setRedPool([]);
      }
      setPhase("setup-black");
      setTimeLeft(15);
      setSelectedPoolIndex(0);
    } else if (phase === "setup-black") {
      if (blackPool.length > 0) {
        setBoard((prev) => autoPlaceRemainingPieces(prev, "black", blackPool));
        setBlackPool([]);
      }
      setPhase("playing");
      setTurn("red");
    }
  }, [phase, redPool, blackPool]);

  useEffect(() => {
    if (phase === "playing") return;

    if (timeLeft <= 0) {
      const timeout = setTimeout(() => finishSetupTurn(), 0);
      return () => clearTimeout(timeout);
    }

    const timer = setInterval(() => {
      setTimeLeft((prev) => Math.max(0, prev - 1));
    }, 1000);

    return () => clearInterval(timer);
  }, [phase, timeLeft, finishSetupTurn]);

  const validMoves = useMemo(() => {
    if (!selected) return [];
    return getValidMoves(board, selected);
  }, [board, selected]);

  const validMoveSet = useMemo(() => {
    return new Set(validMoves.map((m) => `${m.row},${m.col}`));
  }, [validMoves]);

  const lastMove = history[history.length - 1] ?? null;

  // Auto-place Black's pieces immediately when playing against AI
  useEffect(() => {
    if (opponent === "ai" && phase === "setup-black") {
      const timer = setTimeout(() => {
        finishSetupTurn();
      }, 250);
      return () => clearTimeout(timer);
    }
  }, [opponent, phase, finishSetupTurn]);

  // AI move execution on Black's turn
  useEffect(() => {
    if (
      opponent !== "ai" ||
      phase !== "playing" ||
      turn !== "black" ||
      gameResult
    ) {
      return;
    }

    const timer = setTimeout(() => {
      const aiMove = chooseAIMove(board, "black", aiLevel);
      if (!aiMove) return;

      const movingPiece = board[aiMove.from.row][aiMove.from.col];
      if (!movingPiece) return;
      const targetPiece = board[aiMove.to.row][aiMove.to.col];

      const nextBoard = board.map((r) => [...r]);
      const promoted =
        movingPiece.type === "pawn" &&
        canPromotePawn(
          nextBoard,
          "black",
          aiMove.to.row,
          aiMove.to.col,
          promotionConfig
        );
      nextBoard[aiMove.to.row][aiMove.to.col] = promoted
        ? { ...movingPiece, type: "general" }
        : movingPiece;
      nextBoard[aiMove.from.row][aiMove.from.col] = null;

      if (targetPiece) {
        setCapturedByBlack((prev) => [...prev, targetPiece]);
      }

      const notation = `${PIECE_INFO[movingPiece.type].short} ${toSquareName(
        aiMove.from.row,
        aiMove.from.col
      )}${targetPiece ? "×" : "→"}${toSquareName(aiMove.to.row, aiMove.to.col)}${
        promoted ? "=စစ်" : ""
      }`;

      setHistory((prev) => [
        ...prev,
        {
          from: aiMove.from,
          to: aiMove.to,
          piece: movingPiece,
          captured: targetPiece ?? undefined,
          notation,
        },
      ]);
      setBoard(nextBoard);
      const result = checkGameOver(nextBoard, "black", targetPiece);
      if (result) {
        setGameResult(result);
      } else {
        setTurn("red");
      }
      setSelected(null);
    }, 450);

    return () => clearTimeout(timer);
  }, [
    opponent,
    phase,
    turn,
    board,
    aiLevel,
    gameResult,
    checkGameOver,
    promotionConfig,
  ]);

  const handleSquareClick = (row: number, col: number) => {
    if (gameResult || pendingPromotion) return;
    if (opponent === "ai" && phase === "playing" && turn === "black") {
      return;
    }
    if (phase !== "playing") {
      const setupSide: Side = phase === "setup-red" ? "red" : "black";
      const pool = setupSide === "red" ? redPool : blackPool;
      const pieceType = pool[selectedPoolIndex];
      if (!pieceType) return;
      if (!canPlaceSpecialPiece(board, setupSide, row, col)) return;

      const nextBoard = board.map((r) => [...r]);
      nextBoard[row][col] = {
        id: `${setupSide}-${pieceType}-${row}-${col}-${pool.length}`,
        side: setupSide,
        type: pieceType,
      };
      setBoard(nextBoard);

      const nextPool = pool.filter((_, idx) => idx !== selectedPoolIndex);
      if (setupSide === "red") {
        setRedPool(nextPool);
      } else {
        setBlackPool(nextPool);
      }
      setSelectedPoolIndex(0);

      if (nextPool.length === 0) {
        if (setupSide === "red") {
          setPhase("setup-black");
          setTimeLeft(15);
        } else {
          setPhase("playing");
          setTurn("red");
        }
      }
      return;
    }

    const clickedPiece = board[row][col];

    if (selected) {
      const isSameSquare = selected.row === row && selected.col === col;
      if (isSameSquare) {
        setSelected(null);
        return;
      }

      if (validMoveSet.has(`${row},${col}`)) {
        const movingPiece = board[selected.row][selected.col]!;
        const targetPiece = board[row][col];

        const nextBoard = board.map((r) => [...r]);
        const canPromote =
          movingPiece.type === "pawn" &&
          canPromotePawn(nextBoard, turn, row, col, promotionConfig);
        const immediate = canPromote && promotionConfig.immediatePromotion;

        nextBoard[row][col] = immediate
          ? { ...movingPiece, type: "general" }
          : movingPiece;
        nextBoard[selected.row][selected.col] = null;

        if (targetPiece) {
          if (turn === "red") {
            setCapturedByRed((prev) => [...prev, targetPiece]);
          } else {
            setCapturedByBlack((prev) => [...prev, targetPiece]);
          }
        }

        const notation = `${PIECE_INFO[movingPiece.type].short} ${toSquareName(
          selected.row,
          selected.col
        )}${targetPiece ? "×" : "→"}${toSquareName(row, col)}${
          immediate ? "=စစ်" : ""
        }`;

        setHistory((prev) => [
          ...prev,
          {
            from: selected,
            to: { row, col },
            piece: movingPiece,
            captured: targetPiece ?? undefined,
            notation,
          },
        ]);
        setBoard(nextBoard);
        const result = checkGameOver(nextBoard, turn, targetPiece);
        if (result) {
          setGameResult(result);
        } else if (canPromote && !promotionConfig.immediatePromotion) {
          setPendingPromotion({ row, col });
        } else {
          setTurn((prev) => (prev === "red" ? "black" : "red"));
        }
        setSelected(null);
        return;
      }
    }

    if (clickedPiece && clickedPiece.side === turn) {
      setSelected({ row, col });
    } else {
      setSelected(null);
    }
  };

  const resetGame = () => {
    setBoard(createPawnOnlyBoard());
    setPhase("setup-red");
    setTimeLeft(15);
    setRedPool([...SPECIAL_PIECE_POOL]);
    setBlackPool([...SPECIAL_PIECE_POOL]);
    setSelectedPoolIndex(0);
    setTurn("red");
    setSelected(null);
    setCapturedByRed([]);
    setCapturedByBlack([]);
    setHistory([]);
    setGameResult(null);
    setPendingPromotion(null);
  };

  const resolvePromotion = (promote: boolean) => {
    if (!pendingPromotion) return;
    if (promote) {
      setBoard((prev) => {
        const next = prev.map((r) => [...r]);
        const p = next[pendingPromotion.row][pendingPromotion.col];
        if (p) {
          next[pendingPromotion.row][pendingPromotion.col] = {
            ...p,
            type: "general",
          };
        }
        return next;
      });
      setHistory((prev) => {
        if (prev.length === 0) return prev;
        const updated = [...prev];
        const last = updated[updated.length - 1];
        updated[updated.length - 1] = {
          ...last,
          notation: `${last.notation}=စစ်`,
        };
        return updated;
      });
    }
    setPendingPromotion(null);
    setTurn((prev) => (prev === "red" ? "black" : "red"));
  };

  const displayRows = flipped ? [7, 6, 5, 4, 3, 2, 1, 0] : [0, 1, 2, 3, 4, 5, 6, 7];
  const displayCols = flipped ? [7, 6, 5, 4, 3, 2, 1, 0] : [0, 1, 2, 3, 4, 5, 6, 7];

  return (
    <div className="min-h-screen bg-stone-950 text-stone-100 flex flex-col items-center justify-center p-4 sm:p-6">
      {/* Header */}
      <header className="w-full max-w-5xl flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 mb-6">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-amber-300">
            စစ်တုရင် • Myanmar Sittuyin
          </h1>
          <p className="text-sm text-stone-400">
            Traditional Burmese Chess Board
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded-lg bg-stone-900 border border-stone-700 p-0.5">
            <button
              type="button"
              onClick={() => setOpponent("human")}
              className={`px-3 py-1 rounded-md text-xs font-semibold transition cursor-pointer ${
                opponent === "human"
                  ? "bg-emerald-500 text-stone-950"
                  : "text-stone-300 hover:text-white"
              }`}
            >
              vs Player
            </button>
            <button
              type="button"
              onClick={() => {
                setOpponent("ai");
                setMode("pvp");
              }}
              className={`px-3 py-1 rounded-md text-xs font-semibold transition cursor-pointer ${
                opponent === "ai"
                  ? "bg-emerald-500 text-stone-950"
                  : "text-stone-300 hover:text-white"
              }`}
            >
              vs AI
            </button>
          </div>
          {opponent === "human" ? (
            <div className="inline-flex rounded-lg bg-stone-900 border border-stone-700 p-0.5">
              <button
                type="button"
                onClick={() => setMode("pvp")}
                className={`px-3 py-1 rounded-md text-xs font-semibold transition cursor-pointer ${
                  mode === "pvp"
                    ? "bg-amber-500 text-stone-950"
                    : "text-stone-300 hover:text-white"
                }`}
              >
                PvP Mode
              </button>
              <button
                type="button"
                onClick={() => setMode("tutorial")}
                className={`px-3 py-1 rounded-md text-xs font-semibold transition cursor-pointer ${
                  mode === "tutorial"
                    ? "bg-amber-500 text-stone-950"
                    : "text-stone-300 hover:text-white"
                }`}
              >
                Tutorial Mode
              </button>
            </div>
          ) : (
            <select
              value={aiLevel}
              onChange={(e) => setAiLevel(e.target.value as AIDifficulty)}
              aria-label="AI Difficulty"
              className="px-2.5 py-1.5 rounded-lg bg-stone-800 border border-stone-700 text-xs font-semibold text-amber-200 cursor-pointer"
            >
              <option value="easy">AI: Easy</option>
              <option value="medium">AI: Medium</option>
              <option value="hard">AI: Hard</option>
            </select>
          )}
          <button
            onClick={() => setFlipped((f) => !f)}
            className="px-3 py-1.5 rounded-lg bg-stone-800 hover:bg-stone-700 border border-stone-700 text-sm font-medium transition cursor-pointer"
          >
            Flip Board
          </button>
          <button
            onClick={() => setShowCoords((c) => !c)}
            className="px-3 py-1.5 rounded-lg bg-stone-800 hover:bg-stone-700 border border-stone-700 text-sm font-medium transition cursor-pointer"
          >
            {showCoords ? "Hide Coords" : "Show Coords"}
          </button>
          <button
            onClick={() => setShowRules(true)}
            className="px-3 py-1.5 rounded-lg bg-stone-800 hover:bg-stone-700 border border-stone-700 text-sm font-medium text-amber-200 transition cursor-pointer"
          >
            Rules
          </button>
          <button
            onClick={resetGame}
            className="px-3.5 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-500 text-stone-950 text-sm font-semibold transition cursor-pointer"
          >
            New Game
          </button>
        </div>
      </header>

      {/* Game Over Alert Box (Congratulate / Loss / Draw) */}
      {gameResult && (
        <div
          role="alert"
          className={`w-full max-w-5xl mb-5 rounded-xl border px-4 py-3.5 shadow-lg flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 ${
            gameResult.status === "win"
              ? "border-emerald-500/60 bg-emerald-950/70 text-emerald-100"
              : gameResult.status === "loss"
              ? "border-red-500/60 bg-red-950/70 text-red-100"
              : "border-stone-500/60 bg-stone-800/90 text-stone-100"
          }`}
        >
          <div className="flex items-start gap-3">
            <span className="text-2xl leading-none">
              {gameResult.status === "win"
                ? "🎉"
                : gameResult.status === "loss"
                ? "😔"
                : "🤝"}
            </span>
            <div>
              <div className="font-bold text-base">
                {gameResult.status === "win"
                  ? `Congratulations! ${
                      gameResult.winner === "red"
                        ? "Red (အနီ)"
                        : "Black (အနက်)"
                    } Wins!`
                  : gameResult.status === "loss"
                  ? "You Lost! AI (အနက်) Wins!"
                  : "Game Draw!"}
              </div>
              <p className="text-xs sm:text-sm opacity-90">
                {gameResult.reason}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={resetGame}
            className="px-4 py-2 rounded-lg bg-amber-500 hover:bg-amber-400 text-stone-950 text-xs sm:text-sm font-bold transition cursor-pointer shrink-0"
          >
            Play Again
          </button>
        </div>
      )}

      {/* Tutorial Mode Alert Box */}
      {mode === "tutorial" && (
        <div
          role="alert"
          className="w-full max-w-5xl mb-5 rounded-xl border border-amber-500/50 bg-amber-950/60 px-4 py-3 text-sm text-amber-100 shadow-lg flex items-start gap-3"
        >
          <span className="text-lg leading-none mt-0.5">💡</span>
          <div>
            <div className="font-semibold text-amber-300 mb-0.5">
              Tutorial Guide
            </div>
            {phase !== "playing" ? (
              <p className="text-amber-100/90">
                <span className="font-semibold">
                  {phase === "setup-red" ? "Red (အနီ)" : "Black (အနက်)"} Setup:
                </span>{" "}
                Select a special piece from the tray and click any green-marked
                square on your half of the board before the 15s timer ends. Your
                opponent&apos;s special pieces stay hidden until the game starts.
              </p>
            ) : selected && board[selected.row][selected.col] ? (
              <p className="text-amber-100/90">
                <span className="font-semibold">
                  {PIECE_INFO[board[selected.row][selected.col]!.type].myanmar} (
                  {PIECE_INFO[board[selected.row][selected.col]!.type].english}):
                </span>{" "}
                {PIECE_INFO[board[selected.row][selected.col]!.type].moveHint}.
                Click any highlighted square to move.
              </p>
            ) : (
              <p className="text-amber-100/90">
                It&apos;s{" "}
                <span className="font-semibold">
                  {turn === "red" ? "Red (အနီ)" : "Black (အနက်)"}
                </span>
                &apos;s turn. Click any of your pieces on the board to see its
                valid moves.
              </p>
            )}
          </div>
        </div>
      )}

      {/* Main Layout */}
      <main className="w-full max-w-5xl grid grid-cols-1 lg:grid-cols-[1fr_320px] gap-6 items-start">
        {/* Board Container */}
        <div className="flex flex-col items-center">
          {/* Teakwood Frame */}
          <div className="relative p-3 sm:p-4 rounded-2xl bg-gradient-to-br from-amber-900 via-amber-950 to-stone-900 border-2 border-amber-800/70 shadow-2xl">
            <div className="relative w-[min(88vw,520px)] aspect-square rounded-lg overflow-hidden border-2 border-amber-900/90">
              {/* Traditional Sittuyin Diagonal Lines (X-lines) */}
              <svg
                viewBox="0 0 100 100"
                className="absolute inset-0 w-full h-full pointer-events-none z-10 opacity-35"
                preserveAspectRatio="none"
              >
                <line
                  x1="0"
                  y1="0"
                  x2="100"
                  y2="100"
                  stroke="#451a03"
                  strokeWidth="0.6"
                />
                <line
                  x1="100"
                  y1="0"
                  x2="0"
                  y2="100"
                  stroke="#451a03"
                  strokeWidth="0.6"
                />
              </svg>

              {/* 8x8 Grid */}
              <div className="grid grid-cols-8 grid-rows-8 w-full h-full">
                {displayRows.map((row) =>
                  displayCols.map((col) => {
                    const piece = board[row][col];
                    const isDark = (row + col) % 2 === 1;
                    const isSelected =
                      selected?.row === row && selected?.col === col;
                    const isValidTarget = validMoveSet.has(`${row},${col}`);
                    const isLastMove =
                      (lastMove?.from.row === row &&
                        lastMove?.from.col === col) ||
                      (lastMove?.to.row === row && lastMove?.to.col === col);
                    const isSetupTarget =
                      phase !== "playing" &&
                      canPlaceSpecialPiece(
                        board,
                        phase === "setup-red" ? "red" : "black",
                        row,
                        col
                      );

                    return (
                      <button
                        key={`${row}-${col}`}
                        type="button"
                        onClick={() => handleSquareClick(row, col)}
                        className={`relative flex items-center justify-center select-none transition-colors cursor-pointer ${
                          isDark ? "bg-[#c6975e]" : "bg-[#ebd0a6]"
                        } ${
                          isSelected
                            ? "ring-4 ring-inset ring-amber-400 z-20"
                            : ""
                        } ${
                          isLastMove && !isSelected
                            ? "after:absolute after:inset-0 after:bg-amber-400/25 after:pointer-events-none"
                            : ""
                        }`}
                        aria-label={`Square ${toSquareName(row, col)}`}
                      >
                        {/* Coordinates */}
                        {showCoords && col === displayCols[0] && (
                          <span
                            className={`absolute top-0.5 left-1 text-[10px] font-mono font-semibold leading-none pointer-events-none ${
                              isDark ? "text-amber-950/75" : "text-amber-900/65"
                            }`}
                          >
                            {8 - row}
                          </span>
                        )}
                        {showCoords && row === displayRows[7] && (
                          <span
                            className={`absolute bottom-0.5 right-1 text-[10px] font-mono font-semibold leading-none pointer-events-none ${
                              isDark ? "text-amber-950/75" : "text-amber-900/65"
                            }`}
                          >
                            {FILES[col]}
                          </span>
                        )}

                        {/* Valid Move Indicator */}
                        {isValidTarget && !piece && (
                          <span className="w-3.5 h-3.5 rounded-full bg-amber-950/40 ring-2 ring-amber-200/70 z-20 pointer-events-none" />
                        )}
                        {isSetupTarget && (
                          <span className="w-3 h-3 rounded-full bg-emerald-500/45 ring-2 ring-emerald-200/80 z-20 pointer-events-none" />
                        )}
                        {isValidTarget && piece && (
                          <span className="absolute inset-1 rounded-full border-4 border-red-500/80 z-30 pointer-events-none" />
                        )}

                        {/* Piece Token (hide opponent's special pieces during setup) */}
                        {piece &&
                          (phase === "playing" ||
                            piece.type === "pawn" ||
                            piece.side ===
                              (phase === "setup-red" ? "red" : "black")) && (
                          <div
                            className={`relative z-20 w-[80%] h-[80%] rounded-full flex flex-col items-center justify-center shadow-md border-2 transition-transform ${
                              isSelected ? "scale-105" : "hover:scale-105"
                            } ${
                              piece.side === "red"
                                ? "bg-gradient-to-b from-red-700 to-red-900 border-amber-300/80 text-amber-100"
                                : "bg-gradient-to-b from-stone-800 to-stone-950 border-amber-400/60 text-amber-200"
                            }`}
                            title={`${PIECE_INFO[piece.type].myanmar} — ${
                              PIECE_INFO[piece.type].english
                            }`}
                          >
                            <span className="text-lg sm:text-xl leading-none">
                              {PIECE_INFO[piece.type].symbol}
                            </span>
                            <span className="text-[9px] sm:text-[10px] font-semibold leading-tight mt-0.5">
                              {PIECE_INFO[piece.type].short}
                            </span>
                          </div>
                        )}
                      </button>
                    );
                  })
                )}
              </div>
            </div>
          </div>
        </div>

        {/* Side Panel */}
        <aside className="flex flex-col gap-4 bg-stone-900/80 border border-stone-800 rounded-2xl p-4">
          {/* Setup Phase: 10s Countdown & Special Pieces Tray */}
          {phase !== "playing" && (
            <div className="p-3 rounded-xl bg-amber-950/40 border border-amber-700/60 space-y-3">
              <div className="flex items-center justify-between">
                <div>
                  <div className="text-xs font-semibold uppercase tracking-wider text-amber-300">
                    Setup Phase
                  </div>
                  <div className="text-sm font-bold text-stone-100">
                    {phase === "setup-red"
                      ? "Red (အနီ) Place Special Pieces"
                      : "Black (အနက်) Place Special Pieces"}
                  </div>
                </div>
                <div
                  className={`px-3 py-1 rounded-lg font-mono text-lg font-bold ${
                    timeLeft <= 3
                      ? "bg-red-600 text-white animate-pulse"
                      : "bg-amber-500 text-stone-950"
                  }`}
                >
                  {timeLeft}s
                </div>
              </div>

              <div className="flex flex-wrap gap-1.5">
                {(phase === "setup-red" ? redPool : blackPool).map(
                  (type, idx) => (
                    <button
                      key={`${type}-${idx}`}
                      type="button"
                      onClick={() => setSelectedPoolIndex(idx)}
                      className={`px-2 py-1.5 rounded-lg text-xs font-medium border transition cursor-pointer flex items-center gap-1 ${
                        selectedPoolIndex === idx
                          ? "bg-amber-500 text-stone-950 border-amber-300 font-bold"
                          : "bg-stone-900 text-amber-200 border-stone-700 hover:bg-stone-800"
                      }`}
                    >
                      <span>{PIECE_INFO[type].symbol}</span>
                      <span>{PIECE_INFO[type].short}</span>
                    </button>
                  )
                )}
              </div>

              <button
                type="button"
                onClick={finishSetupTurn}
                className="w-full py-1.5 rounded-lg bg-stone-800 hover:bg-stone-700 border border-stone-700 text-xs font-medium text-stone-200 transition cursor-pointer"
              >
                Auto-Place Remaining & Continue
              </button>
            </div>
          )}

          {/* Turn Indicator */}
          <div className="flex items-center justify-between p-3 rounded-xl bg-stone-950 border border-stone-800">
            <span className="text-sm text-stone-400 font-medium">
              Current Turn
            </span>
            <div className="flex items-center gap-2">
              <span
                className={`w-3 h-3 rounded-full ${
                  turn === "red" ? "bg-red-500" : "bg-stone-300"
                }`}
              />
              <span className="font-semibold text-sm">
                {turn === "red" ? "Red (အနီ)" : "Black (အနက်)"}
              </span>
            </div>
          </div>

          {/* Pending Pawn Promotion Prompt */}
          {pendingPromotion && (
            <div className="p-3 rounded-xl bg-amber-950/60 border border-amber-500/60 space-y-2">
              <div className="text-xs font-semibold text-amber-300">
                Promote Pawn (နယ်) on စစ်ကဲမျဉ်း?
              </div>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => resolvePromotion(true)}
                  className="flex-1 py-1.5 rounded-lg bg-amber-500 hover:bg-amber-400 text-stone-950 text-xs font-bold cursor-pointer"
                >
                  Promote to စစ်ကဲ
                </button>
                <button
                  type="button"
                  onClick={() => resolvePromotion(false)}
                  className="flex-1 py-1.5 rounded-lg bg-stone-800 hover:bg-stone-700 text-stone-200 text-xs font-medium cursor-pointer"
                >
                  Keep Pawn
                </button>
              </div>
            </div>
          )}

          {/* House Rules (Promotion Config) */}
          <div className="p-3 rounded-xl bg-stone-950/70 border border-stone-800/80 space-y-2">
            <div className="text-xs font-semibold uppercase tracking-wider text-stone-400">
              House Rules (စစ်ကဲမျဉ်း)
            </div>
            <label className="flex items-center justify-between text-xs text-stone-300 cursor-pointer">
              <span>Enable Pawn Promotion</span>
              <input
                type="checkbox"
                checked={promotionConfig.enabled}
                onChange={(e) =>
                  setPromotionConfig((c) => ({
                    ...c,
                    enabled: e.target.checked,
                  }))
                }
                className="accent-amber-500 cursor-pointer"
              />
            </label>
            <label className="flex items-center justify-between text-xs text-stone-300 cursor-pointer">
              <span>Require General Captured</span>
              <input
                type="checkbox"
                checked={promotionConfig.requireCapturedGeneral}
                disabled={!promotionConfig.enabled}
                onChange={(e) =>
                  setPromotionConfig((c) => ({
                    ...c,
                    requireCapturedGeneral: e.target.checked,
                  }))
                }
                className="accent-amber-500 cursor-pointer disabled:opacity-40"
              />
            </label>
            <label className="flex items-center justify-between text-xs text-stone-300 cursor-pointer">
              <span>Immediate Promotion</span>
              <input
                type="checkbox"
                checked={promotionConfig.immediatePromotion}
                disabled={!promotionConfig.enabled}
                onChange={(e) =>
                  setPromotionConfig((c) => ({
                    ...c,
                    immediatePromotion: e.target.checked,
                  }))
                }
                className="accent-amber-500 cursor-pointer disabled:opacity-40"
              />
            </label>
          </div>

          {/* Captured Pieces */}
          <div className="space-y-2">
            <div className="p-2.5 rounded-xl bg-stone-950/70 border border-stone-800/80">
              <div className="text-xs text-stone-400 mb-1">
                Captured by Red
              </div>
              <div className="flex flex-wrap gap-1 min-h-6">
                {capturedByRed.length === 0 ? (
                  <span className="text-xs text-stone-600">None</span>
                ) : (
                  capturedByRed.map((p) => (
                    <span
                      key={p.id}
                      className="px-1.5 py-0.5 rounded bg-stone-800 text-amber-200 text-xs"
                      title={PIECE_INFO[p.type].english}
                    >
                      {PIECE_INFO[p.type].symbol} {PIECE_INFO[p.type].short}
                    </span>
                  ))
                )}
              </div>
            </div>

            <div className="p-2.5 rounded-xl bg-stone-950/70 border border-stone-800/80">
              <div className="text-xs text-stone-400 mb-1">
                Captured by Black
              </div>
              <div className="flex flex-wrap gap-1 min-h-6">
                {capturedByBlack.length === 0 ? (
                  <span className="text-xs text-stone-600">None</span>
                ) : (
                  capturedByBlack.map((p) => (
                    <span
                      key={p.id}
                      className="px-1.5 py-0.5 rounded bg-red-950/80 text-amber-100 text-xs border border-red-900/50"
                      title={PIECE_INFO[p.type].english}
                    >
                      {PIECE_INFO[p.type].symbol} {PIECE_INFO[p.type].short}
                    </span>
                  ))
                )}
              </div>
            </div>
          </div>

          {/* Move History */}
          <div>
            <div className="text-xs font-semibold uppercase tracking-wider text-stone-400 mb-2">
              Move History ({history.length})
            </div>
            <div className="h-36 overflow-y-auto rounded-xl bg-stone-950 border border-stone-800 p-2 space-y-1 text-xs font-mono">
              {history.length === 0 ? (
                <p className="text-stone-600 text-center py-4">
                  Select a Red piece to begin.
                </p>
              ) : (
                history.map((m, idx) => (
                  <div
                    key={idx}
                    className="flex items-center justify-between px-2 py-1 rounded bg-stone-900/70"
                  >
                    <span className="text-stone-500">{idx + 1}.</span>
                    <span
                      className={
                        m.piece.side === "red"
                          ? "text-red-400"
                          : "text-amber-200"
                      }
                    >
                      {m.notation}
                    </span>
                  </div>
                ))
              )}
            </div>
          </div>

          {/* Piece Legend */}
          <div>
            <div className="text-xs font-semibold uppercase tracking-wider text-stone-400 mb-2">
              Sittuyin Pieces
            </div>
            <div className="grid grid-cols-1 gap-1.5 text-xs">
              {Object.entries(PIECE_INFO).map(([key, info]) => (
                <div
                  key={key}
                  className="flex items-center justify-between px-2.5 py-1.5 rounded-lg bg-stone-950/70 border border-stone-800/70"
                >
                  <span className="font-medium text-amber-200">
                    {info.symbol} {info.myanmar}
                  </span>
                  <span className="text-stone-400 text-[11px]">
                    {info.moveHint}
                  </span>
                </div>
              ))}
            </div>
          </div>
        </aside>
      </main>
      {/* Sittuyin Rules Manual Modal */}
      {showRules && (
        <div
          className="fixed inset-0 z-50 bg-black/75 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setShowRules(false)}
        >
          <div
            className="w-full max-w-lg rounded-2xl bg-stone-900 border border-amber-700/60 p-5 shadow-2xl space-y-4 max-h-[85vh] overflow-y-auto"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-stone-800 pb-3">
              <h2 className="text-lg font-bold text-amber-300">
                စစ်တုရင် • Sittuyin Rules Manual
              </h2>
              <button
                type="button"
                onClick={() => setShowRules(false)}
                className="px-2.5 py-1 rounded-lg bg-stone-800 hover:bg-stone-700 text-xs text-stone-300 cursor-pointer"
              >
                Close
              </button>
            </div>

            <div className="space-y-3 text-xs sm:text-sm text-stone-300">
              <div>
                <h3 className="font-semibold text-amber-200 mb-1">
                  1. Setup Phase (15s Countdown)
                </h3>
                <p>
                  Pawns (နယ်) begin in the traditional staggered formation. Each
                  player has <strong>15 seconds</strong> to place their 8
                  special pieces on their own half of the board. Opponent
                  placements remain hidden until the game starts.
                </p>
              </div>

              <div>
                <h3 className="font-semibold text-amber-200 mb-1">
                  2. Piece Movements
                </h3>
                <ul className="space-y-1 list-disc list-inside text-stone-300">
                  {Object.entries(PIECE_INFO).map(([k, info]) => (
                    <li key={k}>
                      <span className="text-amber-200 font-medium">
                        {info.symbol} {info.myanmar} ({info.english}):
                      </span>{" "}
                      {info.moveHint}
                    </li>
                  ))}
                </ul>
              </div>

              <div>
                <h3 className="font-semibold text-amber-200 mb-1">
                  3. Objective
                </h3>
                <p>
                  Capture or checkmate the opponent&apos;s King (မင်းကြီး) to
                  win the match.
                </p>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
