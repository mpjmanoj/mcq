"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { QRCodeSVG } from "qrcode.react";
import confetti from "canvas-confetti";
import { ArrowUpRight, Check, Crown, Play, RotateCcw, Square, Volume2, VolumeX } from "lucide-react";
import { getApiBaseUrl } from "@/lib/api";
import { sounds } from "@/lib/sound";
import CrabQueue from "@/components/CrabQueue";

// One screen for the host: players and scores on the left, quiz controls, QR and answer key on the right.
// Uses the same API routes as /admin and /display; no backend changes.

type Status = "WAITING" | "LIVE" | "COMPLETED";

interface Player {
  rank?: number;
  id: string;
  name: string;
  mobile: string;
  score: number;
  questions_answered: number;
  total_questions?: number;
  completed?: boolean;
  formatted_time?: string;
}

interface Question {
  id: number;
  question_number: number;
  question_text: string;
  option_a: string;
  option_b: string;
  option_c: string;
  option_d: string;
  correct_option: string;
  explanation: string;
}

const STATUS_LABEL: Record<Status, string> = { WAITING: "Waiting for players", LIVE: "Quiz running", COMPLETED: "Quiz ended" };

export default function AdminPage() {
  const [status, setStatus] = useState<Status>("WAITING");
  const [participants, setParticipants] = useState<Player[]>([]);
  const [leaderboard, setLeaderboard] = useState<Player[]>([]);
  const [questions, setQuestions] = useState<Question[]>([]);
  const [joinUrl, setJoinUrl] = useState("");
  const [showAnswers, setShowAnswers] = useState(false);
  const [busy, setBusy] = useState(false);
  const [soundOn, setSoundOn] = useState(true);
  const lastStatus = useRef<Status | null>(null);

  const totalQuestions = questions.length || 59;

  const celebrate = useCallback(() => {
    confetti({ particleCount: 160, spread: 90, origin: { y: 0.5 }, colors: ["#ff5400", "#ff7a3d", "#ffffff", "#111111"] });
    sounds.playVictory();
  }, []);

  const refresh = useCallback(async () => {
    try {
      const api = getApiBaseUrl();
      const [rs, rp, rl] = await Promise.all([
        fetch(`${api}/api/quiz/session`),
        fetch(`${api}/api/participants`),
        fetch(`${api}/api/quiz/leaderboard?admin=true`),
      ]);
      if (rs.ok) {
        const s = await rs.json();
        const next = s.status as Status;
        if (lastStatus.current === "LIVE" && next === "COMPLETED") celebrate();
        lastStatus.current = next;
        setStatus(next);
      }
      if (rp.ok) setParticipants((await rp.json()).participants || []);
      if (rl.ok) setLeaderboard((await rl.json()).leaderboard || []);
    } catch {}
  }, [celebrate]);

  useEffect(() => {
    setJoinUrl(`${window.location.origin}/join`);
    setSoundOn(sounds.isSoundEnabled());
    (async () => {
      try {
        const res = await fetch(`${getApiBaseUrl()}/api/admin/questions`);
        if (res.ok) setQuestions((await res.json()) || []);
      } catch {}
    })();
    refresh();
    const t = setInterval(refresh, 1000);
    return () => clearInterval(t);
  }, [refresh]);

  const post = async (path: string) => {
    setBusy(true);
    try {
      const res = await fetch(`${getApiBaseUrl()}${path}`, { method: "POST" });
      return res.ok;
    } catch {
      return false;
    } finally {
      setBusy(false);
    }
  };

  const startQuiz = async () => {
    if (participants.length === 0 && !confirm("No one has joined yet. Start the quiz anyway?")) return;
    if (await post("/api/quiz/start")) {
      lastStatus.current = "LIVE";
      setStatus("LIVE");
      refresh();
    }
  };

  const endQuiz = async () => {
    if (!confirm("End the quiz now? Players can't answer after this, and the winner is picked from the current scores.")) return;
    if (await post("/api/quiz/end")) {
      lastStatus.current = "COMPLETED";
      setStatus("COMPLETED");
      celebrate();
      refresh();
    }
  };

  const newQuiz = async () => {
    if (!confirm("Start a new quiz? This clears the current players and scores from this screen.")) return;
    if (await post("/api/quiz/reset")) {
      lastStatus.current = "WAITING";
      setStatus("WAITING");
      refresh();
    }
  };

  // Jump to the answer key when it opens.
  useEffect(() => {
    if (showAnswers) document.getElementById("answer-key")?.scrollIntoView({ block: "start" });
  }, [showAnswers]);

  const toggleSound = () => setSoundOn(sounds.toggleSound());

  // Standings: leaderboard has scores; fall back to the joined list.
  const players: Player[] = leaderboard.length ? leaderboard : participants;
  const winner = status === "COMPLETED" ? leaderboard[0] : undefined;
  const others = players;

  const btn =
    "inline-flex min-h-[48px] items-center gap-3 rounded-full py-1 pl-5 pr-1 text-[15px] font-medium cursor-pointer disabled:opacity-50";
  const btnIcon = "grid h-10 w-10 place-items-center rounded-full";

  return (
    <div className="min-h-screen bg-[#f9e2e1] text-[#333333]">
      {/* Top bar: brand, status and quiz controls */}
      <header className="flex flex-wrap items-center justify-between gap-3 px-5 py-4 sm:px-8">
        <span className="text-[1.9rem] font-light tracking-wide text-[#ff5400]">crab shack</span>
        <div className="flex flex-wrap items-center gap-2">
          <span className="inline-flex min-h-[48px] items-center gap-2 rounded-full bg-white px-4 text-sm font-medium text-[#111111]">
            <i className={`h-2 w-2 rounded-full ${status === "LIVE" ? "bg-[#ff5400] animate-pulse" : status === "COMPLETED" ? "bg-[#111111]" : "bg-[#ff5400]/50"}`} />
            {STATUS_LABEL[status]}
          </span>
          {status === "WAITING" && (
            <button onClick={startQuiz} disabled={busy} className={`${btn} bg-[#111111] text-white`}>
              Start the quiz
              <span className={`${btnIcon} bg-[#ff5400]`}><Play className="h-4 w-4" /></span>
            </button>
          )}
          {status === "LIVE" && (
            <button onClick={endQuiz} disabled={busy} className={`${btn} bg-[#111111] text-white`}>
              End the quiz
              <span className={`${btnIcon} bg-[#ff5400]`}><Square className="h-4 w-4" /></span>
            </button>
          )}
          {status !== "WAITING" && (
            <button
              onClick={newQuiz}
              disabled={busy}
              className={`${btn} ${status === "COMPLETED" ? "bg-[#111111] text-white" : "bg-white text-[#111111]"}`}
            >
              Start a new quiz
              <span className={`${btnIcon} ${status === "COMPLETED" ? "bg-[#ff5400] text-white" : "bg-[#f9e2e1]"}`}><RotateCcw className="h-4 w-4" /></span>
            </button>
          )}
          <button
            onClick={toggleSound}
            className="grid h-12 w-12 place-items-center rounded-full bg-white text-[#111111] cursor-pointer"
            aria-label={soundOn ? "Mute sound" : "Turn sound on"}
          >
            {soundOn ? <Volume2 className="h-4 w-4" /> : <VolumeX className="h-4 w-4" />}
          </button>
        </div>
      </header>

      <main className="grid items-start gap-5 px-5 pb-8 sm:px-8 lg:grid-cols-[1fr_1.35fr]">
        {/* ============ WINNERS PODIUM: 1st, 2nd, 3rd after the quiz ends ============ */}
        {winner && (
          <section className="relative overflow-hidden rounded-[28px] bg-[#ff5400] px-5 pt-6 pb-40 text-white sm:px-8 lg:col-span-2">
            <div className="flex flex-wrap items-end justify-between gap-3">
              <h1 className="text-[clamp(3rem,6vw,5.5rem)] text-white">
                The <span className="text-[#111111]">winners</span>
              </h1>
              <p className="mb-2 flex items-center gap-2 text-[17px] font-medium">
                <Crown className="h-5 w-5" /> Picked by score, then fastest time
              </p>
            </div>
            <ol className="mt-6 grid items-end gap-3 md:grid-cols-3">
              {[1, 0, 2].map((idx) => {
                const p = leaderboard[idx];
                const place = idx + 1;
                const label = ["1st", "2nd", "3rd"][idx];
                if (!p) return <li key={idx} className="hidden md:block" aria-hidden="true" />;
                return (
                  <li
                    key={p.id}
                    className={`flex flex-col rounded-[28px] p-5 sm:p-6 ${
                      place === 1 ? "bg-white text-[#111111] md:order-2 md:min-h-[300px]" : place === 2 ? "bg-[#111111] text-white md:order-1 md:min-h-[240px]" : "bg-[#111111] text-white md:order-3 md:min-h-[200px]"
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <span className={`font-[family-name:var(--font-poster)] text-[4.5rem] leading-none ${place === 1 ? "text-[#ff5400]" : "text-white"}`}>
                        {label}
                      </span>
                      {place === 1 && <Crown className="h-10 w-10 text-[#ff5400]" />}
                    </div>
                    <p className={`mt-auto break-words pt-4 font-[family-name:var(--font-round)] font-extrabold leading-tight ${place === 1 ? "text-4xl" : "text-3xl"}`}>
                      {p.name}
                    </p>
                    <p className={`mt-1 text-[17px] ${place === 1 ? "text-[#5f5450]" : "text-white/75"}`}>
                      {p.score} out of {p.total_questions || totalQuestions}
                      {p.formatted_time && p.formatted_time !== "00:00" ? ` · ${p.formatted_time}` : ""}
                    </p>
                  </li>
                );
              })}
            </ol>
            <CrabQueue peak={50} crabWidth="100px" height="150px" className="!absolute inset-x-0 bottom-0" />
          </section>
        )}

        {/* ============ LEFT: QR code (hidden after the quiz ends), then answer key ============ */}
        <div className="flex flex-col gap-5">
          {winner ? null : (
            <section className="relative overflow-hidden rounded-[28px] bg-[#ff5400] px-6 pt-6 pb-40 text-white sm:px-8">
              <h1 className="text-[clamp(3rem,5.5vw,5rem)] text-white">
                Scan to <span className="text-[#111111]">play</span>
              </h1>
              <p className="mt-2 text-[17px] text-white/90">
                {status === "LIVE" ? "Late players can still scan to join." : "Point your phone camera at the code, then enter your name and phone number."}
              </p>
              <div className="mt-5 flex justify-center">
                <div className="rounded-[24px] bg-white p-5">
                  {joinUrl ? <QRCodeSVG value={joinUrl} size={240} level="H" fgColor="#111111" /> : <div className="h-[240px] w-[240px]" />}
                </div>
              </div>
              <p className="mt-3 break-all text-center text-sm text-white/90">{joinUrl}</p>
              <CrabQueue peak={50} crabWidth="96px" height="140px" className="!absolute inset-x-0 bottom-0" />
            </section>
          )}

          <section className="rounded-[28px] bg-white">
            <button
              onClick={() => setShowAnswers((v) => !v)}
              aria-expanded={showAnswers}
              className="flex w-full min-h-[64px] items-center justify-between gap-3 py-2 pl-6 pr-2 text-left text-[17px] font-medium text-[#111111] cursor-pointer"
            >
              {showAnswers ? "Hide quiz answers" : "Check quiz answers"}
              <span className={`grid h-11 w-11 place-items-center rounded-full bg-[#ff5400] text-white transition-transform ${showAnswers ? "rotate-90" : ""}`}>
                <ArrowUpRight className="h-4 w-4" strokeWidth={2.4} />
              </span>
            </button>

          </section>
        </div>

        {/* ============ RIGHT: players and scores ============ */}
        <section className="flex min-h-[70vh] flex-col overflow-hidden rounded-[28px] bg-[#fdf8f5]">
          <div className="flex items-end justify-between gap-4 px-6 pt-6 sm:px-8">
            <h2 className="text-[clamp(2.6rem,4.5vw,4rem)] text-[#111111]">
              {status === "WAITING" ? "Players" : status === "LIVE" ? "Live scores" : "Final scores"}
            </h2>
            <span className="mb-1 shrink-0 rounded-full bg-[#111111] px-4 py-1.5 text-sm font-medium text-white">
              {players.length} joined
            </span>
          </div>

          <div className="flex-1 px-4 py-5 sm:px-6">
            {players.length === 0 ? (
              <div className="grid h-full min-h-[300px] place-items-center rounded-[22px] border-2 border-dashed border-[#ecd6cc] px-6 text-center">
                <p className="max-w-[32ch] text-[17px] text-[#5f5450]">
                  No players yet. Names show up here as soon as people scan the QR code and join.
                </p>
              </div>
            ) : (
              <ol className="grid gap-2">
                {others.map((p, i) => {
                  const rank = p.rank ?? i + 1;
                  const total = p.total_questions || totalQuestions;
                  const pct = Math.min(100, Math.round(((p.questions_answered || 0) / total) * 100));
                  return (
                    <li key={p.id} className="flex items-center gap-4 rounded-[22px] bg-white px-4 py-3 animate-in fade-in duration-300">
                      <span
                        className={`grid h-10 w-10 shrink-0 place-items-center rounded-full font-[family-name:var(--font-round)] font-extrabold ${
                          rank <= 3 && status !== "WAITING" ? "bg-[#111111] text-white" : "bg-[#f9e2e1] text-[#111111]"
                        }`}
                      >
                        {rank}
                      </span>
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-[17px] font-medium text-[#111111]">{p.name}</p>
                        {status !== "WAITING" && (
                          <div className="mt-1.5 flex items-center gap-2 text-xs text-[#5f5450]">
                            <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-[#f8eee8]">
                              <div className="h-full rounded-full bg-[#ff5400] transition-all duration-500" style={{ width: `${pct}%` }} />
                            </div>
                            <span className="shrink-0">
                              {p.questions_answered || 0}/{total} answered
                            </span>
                          </div>
                        )}
                      </div>
                      {status !== "WAITING" && (
                        <div className="shrink-0 text-right">
                          <b className="block font-[family-name:var(--font-round)] text-2xl font-black leading-none text-[#111111]">{p.score}</b>
                          <span className="text-xs text-[#5f5450]">{p.formatted_time && p.formatted_time !== "—" ? p.formatted_time : "points"}</span>
                        </div>
                      )}
                    </li>
                  );
                })}
              </ol>
            )}
          </div>
        </section>
        {/* ============ ANSWER KEY: full width, big type ============ */}
        {showAnswers && (
          <section id="answer-key" className="scroll-mt-4 rounded-[28px] bg-[#fdf8f5] p-5 sm:p-8 lg:col-span-2">
            <div className="flex flex-wrap items-end justify-between gap-4">
              <div>
                <h2 className="text-[clamp(2.6rem,4.5vw,4rem)] text-[#111111]">
                  Quiz <span className="text-[#ff5400]">answers</span>
                </h2>
                <p className="mt-1 text-[17px] text-[#5f5450]">
                  Mud crab fattening and RAS. {questions.length} questions, right answer in black.
                </p>
              </div>
              <button
                onClick={() => setShowAnswers(false)}
                className="min-h-[48px] rounded-full border-[1.5px] border-[#111111] px-6 text-[15px] font-medium text-[#111111] cursor-pointer"
              >
                Hide answers
              </button>
            </div>

            <ol className="mt-6 grid gap-4">
              {questions.map((q) => (
                <li key={q.id} className="rounded-[28px] bg-white p-5 sm:p-7">
                  <div className="flex items-start gap-4">
                    <span className="grid h-12 w-12 shrink-0 place-items-center rounded-full bg-[#f9e2e1] font-[family-name:var(--font-round)] text-xl font-extrabold text-[#111111]">
                      {q.question_number}
                    </span>
                    <p className="flex-1 pt-1.5 font-[family-name:var(--font-round)] text-[clamp(1.25rem,2vw,1.6rem)] font-extrabold leading-snug text-[#111111]">
                      {q.question_text}
                    </p>
                    <span className="hidden shrink-0 rounded-full bg-[#111111] px-4 py-2 text-[15px] font-medium text-white sm:inline-block">
                      Answer: {q.correct_option}
                    </span>
                  </div>

                  <div className="mt-5 grid gap-3 md:grid-cols-2">
                    {(["A", "B", "C", "D"] as const).map((k) => {
                      const text = q[`option_${k.toLowerCase()}` as "option_a"];
                      const right = q.correct_option === k;
                      return (
                        <div
                          key={k}
                          className={`flex min-h-[64px] items-center gap-4 rounded-full border-[1.5px] py-2 pl-2 pr-6 text-[18px] ${
                            right ? "border-[#111111] bg-[#111111] text-white" : "border-[#ecd6cc] bg-white text-[#111111]"
                          }`}
                        >
                          <b
                            className={`grid h-12 w-12 shrink-0 place-items-center rounded-full font-[family-name:var(--font-round)] text-lg font-extrabold ${
                              right ? "bg-[#ff5400] text-white" : "bg-[#f9e2e1] text-[#111111]"
                            }`}
                          >
                            {k}
                          </b>
                          <span className="flex-1">{text}</span>
                          {right && <Check className="h-6 w-6 shrink-0 text-[#ff7a3d]" strokeWidth={3} aria-label="Right answer" />}
                        </div>
                      );
                    })}
                  </div>

                  {q.explanation && (
                    <p className="mt-4 rounded-[22px] bg-[#f9e2e1] px-6 py-4 text-[16px] leading-relaxed text-[#333333]">
                      <b className="font-semibold text-[#111111]">Why: </b>
                      {q.explanation}
                    </p>
                  )}
                </li>
              ))}
              {questions.length === 0 && <li className="p-4 text-[17px] text-[#5f5450]">Loading questions…</li>}
            </ol>
          </section>
        )}
      </main>
    </div>
  );
}
