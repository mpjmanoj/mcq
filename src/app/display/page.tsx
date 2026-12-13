"use client";

import { useEffect, useState, useRef, useCallback } from "react";
import Image from "next/image";
import { QRCodeSVG } from "qrcode.react";
import confetti from "canvas-confetti";
import {
  Trophy,
  Users,
  Radio,
  Volume2,
  VolumeX,
  Sparkles,
  Award,
  Crown,
  Medal,
  CheckCircle2,
  Timer,
  ChevronRight,
} from "lucide-react";
import { getApiBaseUrl, getWsUrl } from "@/lib/api";
import CrabQueue from "@/components/CrabQueue";
import { sounds } from "@/lib/sound";

interface ParticipantItem {
  id: string;
  name: string;
  mobile: string;
}

interface LeaderboardItem {
  rank: number;
  id: string;
  name: string;
  mobile: string;
  score: number;
  questions_answered: number;
  total_questions: number;
  completed: boolean;
  total_time_seconds: number;
  formatted_time: string;
}

interface ActivityItem {
  name: string;
  question: number;
  score: number;
  completed: boolean;
  timestamp: string;
}

export default function MainDisplayPage() {
  const [status, setStatus] = useState<"WAITING" | "LIVE" | "COMPLETED">("WAITING");
  const [totalQuestions, setTotalQuestions] = useState<number>(59);
  const [participants, setParticipants] = useState<ParticipantItem[]>([]);
  const [leaderboard, setLeaderboard] = useState<LeaderboardItem[]>([]);
  const [recentActivity, setRecentActivity] = useState<ActivityItem[]>([]);
  const [newJoiner, setNewJoiner] = useState<string | null>(null);
  const [countdown, setCountdown] = useState<number | null>(null);
  const [joinUrl, setJoinUrl] = useState<string>("");
  const [soundActive, setSoundActive] = useState<boolean>(true);
  const [wsConnected, setWsConnected] = useState<boolean>(false);
  const [podiumStep, setPodiumStep] = useState<number>(0); // 0 = hidden, 1 = 3rd, 2 = 2nd, 3 = 1st
  const wsRef = useRef<WebSocket | null>(null);

  // Set join URL dynamically based on host
  useEffect(() => {
    if (typeof window !== "undefined") {
      const host = window.location.host;
      const protocol = window.location.protocol;
      setJoinUrl(`${protocol}//${host}/join`);
      setSoundActive(sounds.isSoundEnabled());
    }
  }, []);

  const triggerConfetti = useCallback(() => {
    confetti({
      particleCount: 150,
      spread: 90,
      origin: { y: 0.6 },
      colors: ["#ff9a66", "#ff7a3d", "#ff5400", "#ffe8dc"],
    });
  }, []);

  // Fetch state via REST
  const refreshState = useCallback(async () => {
    try {
      const api = getApiBaseUrl();
      const resSession = await fetch(`${api}/api/quiz/session`);
      if (resSession.ok) {
        const sess = await resSession.json();
        setStatus(sess.status);
        // Without the WebSocket (Vercel), reveal the podium as soon as polling sees the quiz ended,
        // and hide it again when a new quiz starts.
        if (sess.status === "COMPLETED") {
          setPodiumStep((step) => {
            if (step === 0) {
              setTimeout(() => setPodiumStep((x) => Math.max(x, 2)), 1200);
              setTimeout(() => setPodiumStep(3), 2400);
              return 1;
            }
            return step;
          });
        } else {
          setPodiumStep(0);
        }
        if (sess.total_questions) {
          setTotalQuestions(sess.total_questions);
        }
      }

      if (status === "WAITING") {
        const resPart = await fetch(`${api}/api/participants`);
        if (resPart.ok) {
          const data = await resPart.json();
          setParticipants(data.participants || []);
        }
      } else {
        const resLb = await fetch(`${api}/api/quiz/leaderboard`);
        if (resLb.ok) {
          const data = await resLb.json();
          setLeaderboard(data.leaderboard || []);
          if (data.total_questions) {
            setTotalQuestions(data.total_questions);
          }
        }
      }
    } catch {
      // Background retry
    }
  }, [status]);

  // WebSocket lifecycle
  useEffect(() => {
    let active = true;

    const connectWs = () => {
      try {
        const url = getWsUrl("display");
        const ws = new WebSocket(url);
        wsRef.current = ws;

        ws.onopen = () => {
          if (!active) return;
          setWsConnected(true);
        };

        ws.onmessage = (event) => {
          if (!active) return;
          try {
            const msg = JSON.parse(event.data);
            if (msg.event === "initial_state") {
              setStatus(msg.data.status);
              if (msg.data.total_questions) {
                setTotalQuestions(msg.data.total_questions);
              }
              if (msg.data.participants) {
                setParticipants(msg.data.participants);
              }
              if (msg.data.leaderboard) {
                setLeaderboard(msg.data.leaderboard);
              }
            } else if (msg.event === "participant_joined") {
              setParticipants(msg.data.participants || []);
              setNewJoiner(msg.data.name);
              sounds.playJoin();
              setTimeout(() => setNewJoiner(null), 4000);
            } else if (msg.event === "participant_removed") {
              setParticipants(msg.data.participants || []);
            } else if (msg.event === "quiz_started") {
              // Trigger 3-2-1 Countdown
              setCountdown(3);
              sounds.playCountdown(false);
              setTimeout(() => {
                setCountdown(2);
                sounds.playCountdown(false);
              }, 1000);
              setTimeout(() => {
                setCountdown(1);
                sounds.playCountdown(false);
              }, 2000);
              setTimeout(() => {
                setCountdown(0);
                sounds.playCountdown(true);
                setStatus("LIVE");
                setTimeout(() => setCountdown(null), 1000);
              }, 3000);
            } else if (msg.event === "leaderboard_updated") {
              setLeaderboard(msg.data.leaderboard || []);
              if (msg.data.last_activity) {
                const act = {
                  ...msg.data.last_activity,
                  timestamp: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: "2-digit" }),
                };
                setRecentActivity((prev) => [act, ...prev.slice(0, 7)]);
              }
            } else if (msg.event === "participant_completed") {
              refreshState();
            } else if (msg.event === "quiz_completed") {
              setStatus("COMPLETED");
              setLeaderboard(msg.data.leaderboard || []);
              triggerConfetti();
              sounds.playVictory();
              // Step through podium reveal
              setPodiumStep(1);
              setTimeout(() => setPodiumStep(2), 1500);
              setTimeout(() => {
                setPodiumStep(3);
                triggerConfetti();
              }, 3000);
            } else if (msg.event === "quiz_reset") {
              setStatus("WAITING");
              setParticipants([]);
              setLeaderboard([]);
              setRecentActivity([]);
              setPodiumStep(0);
            }
          } catch {}
        };

        ws.onclose = () => {
          if (!active) return;
          setWsConnected(false);
          setTimeout(connectWs, 3000);
        };
      } catch {
        setTimeout(connectWs, 3000);
      }
    };

    connectWs();
    refreshState();

    // Fast 1200ms polling for smooth stadium leaderboard updates
    const interval = setInterval(refreshState, 1200);

    return () => {
      active = false;
      if (wsRef.current) wsRef.current.close();
      clearInterval(interval);
    };
  }, [refreshState, triggerConfetti]);

  const toggleAudio = () => {
    const next = sounds.toggleSound();
    setSoundActive(next);
  };

  const top1 = leaderboard[0];
  const top2 = leaderboard[1];
  const top3 = leaderboard[2];

  return (
    <div className="relative min-h-screen bg-[#f9e2e1] text-[#111111] flex flex-col justify-between p-6 lg:p-10 select-none overflow-hidden font-sans">
      {/* Background coastal glow */}
      <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_top,_rgba(255,255,255,0.5)_0%,_transparent_70%)] pointer-events-none" />

      {/* Countdown Overlay */}
      {countdown !== null && (
        <div className="fixed inset-0 z-50 bg-[#f9e2e1]/95 backdrop-blur-xl flex flex-col items-center justify-center animate-in fade-in duration-300">
          <div className="text-[#a8461f] text-sm tracking-[0.3em] font-mono uppercase mb-4 font-bold animate-pulse">
            🦀 CRAB SHACK • TOURNAMENT ARENA ENGAGING
          </div>
          <div className="text-[12rem] md:text-[18rem] font-black text-[#111111] scale-105 transition-transform duration-300">
            {countdown === 0 ? "GO!" : countdown}
          </div>
          <p className="text-xl text-[#5f5450] tracking-wider font-semibold mt-2">
            {countdown === 0 ? "MATCH HAS COMMENCED!" : "PREPARE FOR QUESTION 01"}
          </p>
        </div>
      )}

      {/* Header Banner */}
      <header className="relative z-10 flex items-center justify-between border-b border-[#ecd6cc]/70 pb-5">
        <div className="flex items-center gap-4">
          <div className="relative h-12 w-12 shrink-0 overflow-hidden rounded-2xl border border-[#ecd6cc] bg-white shadow-sm flex items-center justify-center">
            <Image src="/logo.png" alt="Crab Shack" width={42} height={42} className="object-contain p-1" priority />
          </div>
          <div>
            <div className="flex items-center gap-2.5">
              <span className="text-[11px] font-semibold uppercase tracking-[0.25em] px-2.5 py-0.5 rounded-full bg-[#f9e2e1] text-[#a8461f] border border-[#ecd6cc]">
                CRAB SHACK • AQUACULTURE
              </span>
              <div className="flex items-center gap-1.5 text-xs text-[#a8461f] font-mono font-semibold">
                <span className={`inline-block h-2 w-2 rounded-full ${wsConnected ? "bg-emerald-500 animate-pulse" : "bg-emerald-500"}`} />
                <span>ARENA SYNC</span>
              </div>
            </div>
            <h1 className="text-2xl lg:text-3xl font-black tracking-tight text-[#111111] mt-1">
              MUD CRAB FARMING QUIZ COMPETITION
            </h1>
          </div>
        </div>

        <div className="flex items-center gap-3">
          {/* Status Badge */}
          <div
            className={`px-4 py-1.5 rounded-xl border font-mono text-sm tracking-wider uppercase font-bold flex items-center gap-2 shadow-sm ${
              status === "LIVE"
                ? "bg-red-50 border-red-300 text-red-700 shadow-[0_0_20px_rgba(239,68,68,0.2)]"
                : status === "COMPLETED"
                ? "bg-emerald-50 border-emerald-300 text-emerald-800"
                : "bg-[#f9e2e1] border-[#ecd6cc] text-[#333333]"
            }`}
          >
            <Radio className={`h-4 w-4 ${status === "LIVE" ? "animate-spin text-red-600" : ""}`} />
            {status === "WAITING" ? "LOBBY OPEN" : status === "LIVE" ? "ARENA LIVE" : "FINISHED"}
          </div>

          {/* Sound Toggle */}
          <button
            onClick={toggleAudio}
            className="p-2.5 rounded-xl border border-[#ecd6cc] bg-[#f9e2e1] hover:bg-[#f3d2cf] text-[#333333] transition-colors cursor-pointer"
            title={soundActive ? "Mute Audio" : "Unmute Audio"}
          >
            {soundActive ? <Volume2 className="h-5 w-5" /> : <VolumeX className="h-5 w-5 text-[#5f5450]" />}
          </button>
        </div>
      </header>

      {/* Main Content Areas */}
      <main className="relative z-10 flex-1 my-6 flex flex-col justify-center">
        {/* ================= STAGE 1: WAITING LOBBY ================= */}
        {status === "WAITING" && (
          <div className="relative w-full max-w-7xl mx-auto overflow-hidden rounded-[28px] grid grid-cols-1 lg:grid-cols-[1.15fr_1fr] min-h-[600px] shadow-[0_30px_60px_-24px_rgba(120,30,0,0.35)]">
            {/* Left: title and joined players */}
            <div className="relative z-10 bg-[#fdf8f5] p-8 sm:p-12 pb-44 flex flex-col gap-6">
              <span className="text-2xl font-light tracking-wide text-[#ff5400]">crab shack</span>
              <h2 className="text-[clamp(4.5rem,10vw,9.5rem)] text-[#111111]">
                Scan
                <br />
                to <span className="text-[#ff5400]">play</span>
              </h2>
              <p className="font-[family-name:var(--font-round)] font-extrabold text-xl sm:text-2xl text-[#111111] leading-tight max-w-[22ch]">
                Mud crab fattening and RAS quiz. {totalQuestions} questions.
              </p>

              {newJoiner && (
                <div className="self-start inline-flex items-center gap-2 rounded-full bg-[#111111] text-white px-4 py-2 text-sm font-medium animate-in slide-in-from-top-3 duration-300">
                  <Sparkles className="h-4 w-4 text-[#ff5400]" />
                  {newJoiner} just joined
                </div>
              )}

              {participants.length === 0 ? (
                <p className="text-base text-[#5f5450] max-w-sm">
                  No one has joined yet. Scan the QR code with your phone camera to join.
                </p>
              ) : (
                <div className="flex flex-wrap gap-2 max-h-[180px] overflow-hidden">
                  {participants.slice(0, 18).map((p) => (
                    <span
                      key={p.id}
                      className="rounded-full bg-white px-4 py-1.5 text-sm font-medium text-[#111111] border border-[#ecd6cc] animate-in zoom-in-95 duration-200"
                    >
                      {p.name}
                    </span>
                  ))}
                  {participants.length > 18 && (
                    <span className="rounded-full bg-[#111111] px-4 py-1.5 text-sm font-medium text-white">
                      +{participants.length - 18} more
                    </span>
                  )}
                </div>
              )}
            </div>

            {/* Right: QR on orange */}
            <div className="relative z-10 bg-[#ff5400] p-8 sm:p-12 pb-44 flex flex-col items-center gap-5 text-white">
              <div className="rounded-[28px] bg-white p-6 shadow-lg">
                {joinUrl ? (
                  <QRCodeSVG value={joinUrl} size={260} level="H" includeMargin={false} fgColor="#111111" />
                ) : (
                  <div className="w-[260px] h-[260px] bg-[#f9e2e1] animate-pulse rounded-2xl" />
                )}
              </div>
              <p className="text-xl font-medium flex items-baseline gap-3">
                Players joined
                <span className="font-[family-name:var(--font-round)] font-black text-5xl leading-none">{participants.length}</span>
              </p>
              {joinUrl && <p className="text-sm text-white/85 break-all text-center max-w-xs">{joinUrl}</p>}
            </div>

            {/* Crabs walk along the bottom and grow big under the QR, like the Crab Shack intro */}
            <CrabQueue peak={73} crabWidth="clamp(90px, 11vw, 150px)" height="190px" className="!absolute inset-x-0 bottom-0 z-20" />
          </div>
        )}

        {/* ================= STAGE 2: LIVE COMPETITION MATCH ================= */}
        {status === "LIVE" && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 max-w-7xl mx-auto w-full h-[600px]">
            {/* Left: Live Leaderboard (8 cols) */}
            <div className="lg:col-span-8 flex flex-col h-full rounded-2xl crab-card border border-[#ecd6cc] p-6 shadow-xl">
              <div className="flex items-center justify-between border-b border-[#ecd6cc]/60 pb-4 mb-4">
                <div className="flex items-center gap-3">
                  <Trophy className="h-6 w-6 text-[#ff5400] animate-pulse" />
                  <h2 className="text-xl font-black text-[#111111] tracking-tight">
                    REAL-TIME LEADERBOARD
                  </h2>
                </div>
                <div className="text-xs font-mono text-[#a8461f] font-semibold">
                  Ranking: Score (High) • Response Time (Fast)
                </div>
              </div>

              <div className="flex-1 overflow-y-auto pr-2">
                <table className="w-full text-left text-sm font-mono">
                  <thead>
                    <tr className="border-b border-[#ecd6cc]/60 text-[11px] uppercase text-[#a8461f] font-bold">
                      <th className="py-2.5 px-3">Rank</th>
                      <th className="py-2.5 px-3">Competitor</th>
                      <th className="py-2.5 px-3 text-center">Score</th>
                      <th className="py-2.5 px-3 text-center">Progress</th>
                      <th className="py-2.5 px-3 text-right">Time</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#ecd6cc]/40">
                    {leaderboard.map((p) => {
                      return (
                        <tr
                          key={p.id}
                          className={`transition-colors ${
                            p.rank === 1
                              ? "bg-orange-100/50 text-[#111111] font-bold"
                              : p.rank === 2
                              ? "bg-slate-100/60 text-[#111111]"
                              : p.rank === 3
                              ? "bg-orange-100/40 text-[#111111]"
                              : "hover:bg-[#f9e2e1]/30"
                          }`}
                        >
                          <td className="py-3.5 px-3 font-black text-base flex items-center gap-2 text-[#ff5400]">
                            {p.rank === 1 ? "🥇 #1" : p.rank === 2 ? "🥈 #2" : p.rank === 3 ? "🥉 #3" : `#${p.rank}`}
                          </td>
                          <td className="py-3.5 px-3 font-sans font-bold text-[#111111] text-base">
                            {p.name}
                          </td>
                          <td className="py-3.5 px-3 text-center font-bold text-[#111111] text-lg">
                            {p.score}
                          </td>
                          <td className="py-3.5 px-3 text-center text-xs">
                            <span
                              className={`px-2 py-0.5 rounded-full ${
                                p.completed || p.questions_answered >= totalQuestions
                                  ? "bg-emerald-100 text-emerald-800 border border-emerald-300 font-bold"
                                  : "bg-[#f9e2e1] text-[#a8461f] border border-[#ecd6cc]"
                              }`}
                            >
                              {p.completed || p.questions_answered >= totalQuestions ? `DONE (${totalQuestions}/${totalQuestions})` : `${p.questions_answered}/${totalQuestions}`}
                            </span>
                          </td>
                          <td className="py-3.5 px-3 text-right text-[#5f5450] text-xs">
                            {p.formatted_time}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>

            {/* Right: Live Activity Ticker & Info (4 cols) */}
            <div className="lg:col-span-4 flex flex-col h-full rounded-2xl crab-card border border-[#ecd6cc] p-6 shadow-xl">
              <div className="flex items-center gap-2.5 border-b border-[#ecd6cc]/60 pb-4 mb-4">
                <Radio className="h-5 w-5 text-[#ff5400] animate-pulse" />
                <h3 className="text-base font-bold text-[#111111] tracking-tight">LIVE ACTIVITY FEED</h3>
              </div>

              <div className="flex-1 overflow-y-auto space-y-3 pr-1">
                {recentActivity.length === 0 ? (
                  <div className="h-full flex flex-col items-center justify-center text-center text-[#a8461f] text-xs font-mono">
                    <Timer className="h-8 w-8 text-[#ff5400]/60 mb-2 animate-spin" />
                    Waiting for answers to stream in...
                  </div>
                ) : (
                  recentActivity.map((act, i) => (
                    <div
                      key={i}
                      className="p-3 rounded-xl bg-white border border-[#ecd6cc] flex items-center justify-between text-xs font-mono animate-in slide-in-from-top-2 shadow-sm"
                    >
                      <div>
                        <div className="font-bold text-[#111111]">{act.name}</div>
                        <div className="text-[11px] text-[#a8461f]">Question {act.question} submitted</div>
                      </div>
                      <div className="text-right">
                        <div className="text-[#111111] font-bold">{act.score} pts</div>
                        <div className="text-[10px] text-[#8a7470]">{act.timestamp}</div>
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>
        )}

        {/* ================= STAGE 3: OLYMPIC PODIUM RESULTS ================= */}
        {status === "COMPLETED" && (
          <div className="max-w-6xl mx-auto w-full space-y-8 animate-in zoom-in duration-500">
            <div className="text-center">
              <div className="inline-flex items-center gap-2 px-4 py-1 rounded-full bg-[#f9e2e1] border border-[#ecd6cc] text-[#a8461f] font-mono text-xs uppercase font-bold tracking-widest mb-3">
                <Sparkles className="h-4 w-4 text-[#ff5400]" /> CHAMPIONSHIP CEREMONY
              </div>
              <h2 className="text-4xl md:text-5xl font-black text-[#111111] tracking-tight">
                MUD CRAB FARMING CHAMPIONS
              </h2>
              <p className="text-sm text-[#5f5450] mt-1">
                Middle Andaman Aquaculture Knowledge Competition Winners
              </p>
            </div>

            {/* Olympic 3D Podium Grid */}
            <div className="grid grid-cols-1 md:grid-cols-3 gap-6 items-end pt-8">
              {/* 2nd Place Silver */}
              <div
                className={`order-2 md:order-1 crab-card rounded-2xl p-6 border-[#ecd6cc] text-center flex flex-col items-center justify-between shadow-xl transition-all duration-700 ${
                  podiumStep >= 2 ? "opacity-100 translate-y-0" : "opacity-0 translate-y-12"
                }`}
              >
                <div className="h-16 w-16 rounded-full bg-[#f9e2e1] border-2 border-slate-400 flex items-center justify-center text-slate-700 mb-4 shadow-md">
                  <Medal className="h-8 w-8 text-slate-700" />
                </div>
                <div className="text-xs font-mono uppercase text-slate-700 font-bold">2ND PLACE • SILVER</div>
                <div className="text-2xl font-black text-[#111111] mt-1">{top2 ? top2.name : "—"}</div>
                <div className="mt-4 pt-3 border-t border-[#ecd6cc]/50 w-full flex items-center justify-between text-xs font-mono">
                  <span className="text-[#5f5450]">Score: <strong className="text-[#111111] text-sm">{top2 ? top2.score : 0}/{totalQuestions}</strong></span>
                  <span className="text-[#5f5450]">Time: <strong className="text-[#111111] text-sm">{top2 ? top2.formatted_time : "—"}</strong></span>
                </div>
              </div>

              {/* 1st Place Gold Champion */}
              <div
                className={`order-1 md:order-2 crab-card rounded-3xl p-8 border-2 border-[#ff5400] text-center flex flex-col items-center justify-between shadow-2xl scale-105 transition-all duration-700 bg-white ${
                  podiumStep >= 3 ? "opacity-100 translate-y-0" : "opacity-0 translate-y-12"
                }`}
              >
                <div className="h-20 w-20 rounded-full bg-gradient-to-tr from-orange-500 via-orange-400 to-orange-500 border-2 border-orange-200 flex items-center justify-center text-slate-950 mb-4 shadow-2xl animate-bounce">
                  <Crown className="h-10 w-10 text-slate-950 fill-current" />
                </div>
                <div className="text-xs font-mono uppercase text-[#a8461f] font-black tracking-widest">
                  👑 1ST PLACE CHAMPION • GOLD
                </div>
                <div className="text-3xl md:text-4xl font-black text-[#111111] mt-1">{top1 ? top1.name : "—"}</div>
                <div className="mt-5 pt-4 border-t border-[#ecd6cc] w-full flex items-center justify-between text-sm font-mono">
                  <span className="text-[#333333]">Score: <strong className="text-[#111111] text-lg">{top1 ? top1.score : 0}/{totalQuestions}</strong></span>
                  <span className="text-[#333333]">Time: <strong className="text-[#111111] text-lg">{top1 ? top1.formatted_time : "—"}</strong></span>
                </div>
              </div>

              {/* 3rd Place Bronze */}
              <div
                className={`order-3 md:order-3 crab-card rounded-2xl p-6 border-[#ecd6cc] text-center flex flex-col items-center justify-between shadow-xl transition-all duration-700 ${
                  podiumStep >= 1 ? "opacity-100 translate-y-0" : "opacity-0 translate-y-12"
                }`}
              >
                <div className="h-16 w-16 rounded-full bg-[#f9e2e1] border-2 border-[#ff5400] flex items-center justify-center text-[#ff5400] mb-4 shadow-md">
                  <Award className="h-8 w-8 text-[#ff5400]" />
                </div>
                <div className="text-xs font-mono uppercase text-[#ff5400] font-bold">3RD PLACE • BRONZE</div>
                <div className="text-2xl font-black text-[#111111] mt-1">{top3 ? top3.name : "—"}</div>
                <div className="mt-4 pt-3 border-t border-[#ecd6cc]/50 w-full flex items-center justify-between text-xs font-mono">
                  <span className="text-[#5f5450]">Score: <strong className="text-[#111111] text-sm">{top3 ? top3.score : 0}/{totalQuestions}</strong></span>
                  <span className="text-[#5f5450]">Time: <strong className="text-[#111111] text-sm">{top3 ? top3.formatted_time : "—"}</strong></span>
                </div>
              </div>
            </div>
          </div>
        )}
      </main>

      {/* Footer System Status Bar */}
      <footer className="border-t border-[#ecd6cc]/60 pt-3 flex items-center justify-between text-[11px] font-mono text-[#a8461f]">
        <span>🦀 CRAB SHACK • MUD CRAB AQUACULTURE COMPETITION • MIDDLE ANDAMAN</span>
        <span>TOURNAMENT ENGINE VERCEL READY</span>
      </footer>
    </div>
  );
}
