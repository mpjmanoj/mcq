"use client";

import { useEffect, useState, useRef, useCallback } from "react";
import Image from "next/image";
import {
  ArrowUpRight,
  ShieldCheck,
  CheckCircle,
  CheckCircle2,
  XCircle,
  AlertCircle,
  Clock,
  Send,
  Sparkles,
  Trophy,
  Wifi,
  WifiOff,
  Volume2,
  VolumeX,
  RotateCcw,
  ChevronLeft,
  ChevronRight,
  Filter,
  Check,
  X,
} from "lucide-react";
import { getApiBaseUrl, getWsUrl } from "@/lib/api";
import CrabQueue from "@/components/CrabQueue";
import { sounds } from "@/lib/sound";

interface QuestionData {
  question_number: number;
  total_questions: number;
  question_text: string;
  option_a: string;
  option_b: string;
  option_c: string;
  option_d: string;
}

interface QuestionResult {
  question_number: number;
  question_text: string;
  option_a: string;
  option_b: string;
  option_c: string;
  option_d: string;
  selected_option: string | null;
  correct_option: string;
  is_correct: boolean;
  explanation: string;
}

interface IndividualResults {
  participant_id: string;
  name: string;
  mobile: string;
  status: string;
  score: number;
  total_questions: number;
  correct_count: number;
  wrong_count: number;
  percentage: number;
  formatted_time: string;
  questions: QuestionResult[];
}

export default function ParticipantPage() {
  // Participant State
  const [participantId, setParticipantId] = useState<string>("");
  const [participantName, setParticipantName] = useState<string>("");
  const [participantMobile, setParticipantMobile] = useState<string>("");

  // UI / Registration form state
  const [nameInput, setNameInput] = useState<string>("");
  const [mobileInput, setMobileInput] = useState<string>("");
  const [formError, setFormError] = useState<string>("");
  const [isSubmittingJoin, setIsSubmittingJoin] = useState<boolean>(false);

  // Competition flow state
  // "REGISTER" | "WAITING" | "COUNTDOWN" | "PLAYING" | "COMPLETED" | "RESULTS"
  const [flowState, setFlowState] = useState<string>("REGISTER");
  const [countdown, setCountdown] = useState<number | null>(null);
  const [totalParticipantsJoined, setTotalParticipantsJoined] = useState<number>(1);
  const [totalQuestions, setTotalQuestions] = useState<number>(59);

  // Question & Answering State
  const [currentQuestionNumber, setCurrentQuestionNumber] = useState<number>(1);
  const [currentQuestion, setCurrentQuestion] = useState<QuestionData | null>(null);
  const [selectedOption, setSelectedOption] = useState<string | null>(null);
  const [isSubmittingAnswer, setIsSubmittingAnswer] = useState<boolean>(false);
  const [isAnswerLocked, setIsAnswerLocked] = useState<boolean>(false);
  const [feedbackNotice, setFeedbackNotice] = useState<string>("");

  // Final Results
  const [finalScore, setFinalScore] = useState<number | null>(null);
  const [finalRank, setFinalRank] = useState<number | null>(null);
  const [answersMap, setAnswersMap] = useState<Record<number, string>>({});
  const [individualResults, setIndividualResults] = useState<IndividualResults | null>(null);
  const [resultsFilter, setResultsFilter] = useState<"all" | "correct" | "wrong">("all");
  const [isLoadingResults, setIsLoadingResults] = useState<boolean>(false);
  const [winners, setWinners] = useState<{ id: string; name: string; score: number; formatted_time?: string }[]>([]);

  // Connection & Audio
  const [wsConnected, setWsConnected] = useState<boolean>(false);
  const [soundActive, setSoundActive] = useState<boolean>(true);
  const wsRef = useRef<WebSocket | null>(null);

  // Load stored participant session from localStorage on mount
  useEffect(() => {
    if (typeof window !== "undefined") {
      setSoundActive(sounds.isSoundEnabled());
      const storedId = localStorage.getItem("crab_quiz_pid");
      const storedName = localStorage.getItem("crab_quiz_name");
      const storedMobile = localStorage.getItem("crab_quiz_mobile");

      if (storedId) {
        setParticipantId(storedId);
        if (storedName) setParticipantName(storedName);
        if (storedMobile) setParticipantMobile(storedMobile);
        // Verify with backend
        checkParticipantStatus(storedId);
      }
    }
  }, []);

  const fetchAnswersMap = async (pId: string): Promise<Record<number, string>> => {
    try {
      const api = getApiBaseUrl();
      const res = await fetch(`${api}/api/participants/${pId}/answers`);
      if (res.ok) {
        const data = await res.json();
        if (data.answers) {
          setAnswersMap(data.answers);
          return data.answers;
        }
      }
    } catch {}
    return {};
  };

  const fetchIndividualResults = async (pId: string) => {
    setIsLoadingResults(true);
    try {
      const api = getApiBaseUrl();
      const [res, resAns] = await Promise.all([
        fetch(`${api}/api/participants/${pId}/results`),
        fetch(`${api}/api/participants/${pId}/answers`),
      ]);
      if (res.ok) {
        const data: IndividualResults = await res.json();
        // The results API can miss answers once the questions table passes 1000 rows,
        // so fill in from the player's own answer list and recount.
        const picked: Record<number, string> = resAns.ok ? (await resAns.json()).answers || {} : {};
        if (Array.isArray(data.questions)) {
          data.questions = data.questions.map((q) => {
            const sel = q.selected_option || picked[q.question_number] || null;
            return { ...q, selected_option: sel, is_correct: !!sel && sel === q.correct_option };
          });
          data.correct_count = data.questions.filter((q) => q.is_correct).length;
          data.wrong_count = data.questions.filter((q) => q.selected_option && !q.is_correct).length;
          data.percentage = data.questions.length ? Math.round((data.correct_count / data.questions.length) * 100) : 0;
        }
        setIndividualResults(data);
        if (data.score !== undefined) setFinalScore(data.score);
        if (data.total_questions) setTotalQuestions(data.total_questions);
      }
    } catch {} finally {
      setIsLoadingResults(false);
    }
  };

  // Fetch participant status & restore question
  const checkParticipantStatus = useCallback(async (pId: string) => {
    try {
      const api = getApiBaseUrl();
      const res = await fetch(`${api}/api/participants/${pId}`);
      if (res.ok) {
        const data = await res.json();
        setParticipantName(data.name);
        setParticipantMobile(data.mobile);

        if (data.total_questions) setTotalQuestions(data.total_questions);
        if (data.quiz_status === "WAITING") {
          setFlowState("WAITING");
        } else if (data.quiz_status === "LIVE") {
          const totalQ = data.total_questions || 59;
          if (data.status === "COMPLETED" || (data.questions_answered >= totalQ)) {
            setFlowState("COMPLETED");
            setFinalScore(data.score);
            fetchIndividualResults(pId);
          } else {
            setFlowState("PLAYING");
            setCurrentQuestionNumber(data.next_question);
            const map = await fetchAnswersMap(pId);
            loadQuestion(data.next_question, map);
          }
        } else if (data.quiz_status === "COMPLETED") {
          setFlowState("RESULTS");
          setFinalScore(data.score);
          fetchFinalStanding(pId);
          fetchIndividualResults(pId);
        }
      } else {
        // If participant not found in backend (e.g. after reset or new session)
        localStorage.removeItem("crab_quiz_pid");
        setParticipantId("");
        setFlowState("REGISTER");
      }
    } catch {
      // Offline fallback
    }
  }, []);

  const loadQuestion = async (qNum: number, currentMap?: Record<number, string>) => {
    try {
      const api = getApiBaseUrl();
      const res = await fetch(`${api}/api/quiz/questions/${qNum}`);
      if (res.ok) {
        const data = await res.json();
        setCurrentQuestion(data);
        if (data.total_questions) setTotalQuestions(data.total_questions);
        const map = currentMap || answersMap;
        const prevAnswer = map[qNum] || null;
        setSelectedOption(prevAnswer);
        setIsAnswerLocked(false);
        setFeedbackNotice(prevAnswer ? `Your current choice: Option ${prevAnswer}` : "");
      }
    } catch {}
  };

  const handleGoBack = () => {
    if (currentQuestionNumber > 1) {
      const prevQ = currentQuestionNumber - 1;
      setCurrentQuestionNumber(prevQ);
      loadQuestion(prevQ);
      sounds.playSelect();
    }
  };

  const handleGoNext = () => {
    if (currentQuestionNumber < totalQuestions) {
      const nextQ = currentQuestionNumber + 1;
      setCurrentQuestionNumber(nextQ);
      loadQuestion(nextQ);
      sounds.playSelect();
    }
  };

  const fetchFinalStanding = async (pId: string) => {
    try {
      const api = getApiBaseUrl();
      const res = await fetch(`${api}/api/quiz/leaderboard`);
      if (res.ok) {
        const data = await res.json();
        const me = data.leaderboard.find((p: { id: string }) => p.id === pId);
        if (me) {
          setFinalRank(me.rank);
          setFinalScore(me.score);
        }
      }
    } catch {}
  };

  // WebSocket Connection
  useEffect(() => {
    if (!participantId) return;

    let active = true;

    const connectWs = () => {
      try {
        const url = getWsUrl("participant", participantId);
        const ws = new WebSocket(url);
        wsRef.current = ws;

        ws.onopen = () => {
          if (!active) return;
          setWsConnected(true);
        };

        ws.onmessage = (e) => {
          if (!active) return;
          try {
            const msg = JSON.parse(e.data);
            if (msg.event === "quiz_started") {
              // 3-2-1 Countdown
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
                setFlowState("PLAYING");
                setCurrentQuestionNumber(1);
                loadQuestion(1);
                setTimeout(() => setCountdown(null), 800);
              }, 3000);
            } else if (msg.event === "participant_joined") {
              if (msg.data.count) setTotalParticipantsJoined(msg.data.count);
            } else if (msg.event === "quiz_completed") {
              setFlowState("RESULTS");
              fetchFinalStanding(participantId);
              sounds.playVictory();
            } else if (msg.event === "quiz_reset") {
              // Reset to new tournament session
              localStorage.removeItem("crab_quiz_pid");
              setParticipantId("");
              setFlowState("REGISTER");
              setCurrentQuestion(null);
              setFinalScore(null);
              setFinalRank(null);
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

    // Check waiting state periodically
    const pollInterval = setInterval(() => {
      if (flowState === "WAITING" || flowState === "COMPLETED") {
        checkParticipantStatus(participantId);
      }
    }, 3000);

    return () => {
      active = false;
      if (wsRef.current) wsRef.current.close();
      clearInterval(pollInterval);
    };
  }, [participantId, flowState, checkParticipantStatus]);

  // Without the Python WebSocket server (Vercel / LAN), poll so the phone follows the host:
  // quiz ended -> show results and winners; new quiz started -> back to the join form.
  useEffect(() => {
    if (!participantId || (flowState !== "PLAYING" && flowState !== "RESULTS")) return;
    const t = setInterval(async () => {
      try {
        const res = await fetch(`${getApiBaseUrl()}/api/participants/${participantId}`);
        if (res.status === 404) {
          localStorage.removeItem("crab_quiz_pid");
          setParticipantId("");
          setFlowState("REGISTER");
          setCurrentQuestion(null);
          setFinalScore(null);
          setFinalRank(null);
          setIndividualResults(null);
          setAnswersMap({});
          setWinners([]);
          return;
        }
        if (!res.ok) return;
        const d = await res.json();
        if (flowState === "PLAYING" && d.quiz_status === "COMPLETED") {
          setFlowState("RESULTS");
          fetchFinalStanding(participantId);
          fetchIndividualResults(participantId);
          sounds.playVictory();
        }
      } catch {}
    }, 2000);
    return () => clearInterval(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [participantId, flowState]);

  // Waiting room: keep the joined count live (the WebSocket that used to push it isn't on Vercel).
  useEffect(() => {
    if (flowState !== "WAITING") return;
    let alive = true;
    const load = async () => {
      try {
        const res = await fetch(`${getApiBaseUrl()}/api/participants`);
        if (res.ok && alive) {
          const list = (await res.json()).participants || [];
          setTotalParticipantsJoined(Math.max(1, list.length));
        }
      } catch {}
    };
    load();
    const t = setInterval(load, 3000);
    return () => {
      alive = false;
      clearInterval(t);
    };
  }, [flowState]);

  // Winners (top 3) once the host ends the quiz.
  useEffect(() => {
    if (flowState !== "RESULTS") return;
    let alive = true;
    const load = async () => {
      try {
        const res = await fetch(`${getApiBaseUrl()}/api/quiz/leaderboard`);
        if (res.ok && alive) setWinners(((await res.json()).leaderboard || []).slice(0, 3));
      } catch {}
    };
    load();
    const t = setInterval(load, 5000);
    return () => {
      alive = false;
      clearInterval(t);
    };
  }, [flowState]);

  // Handle Join Registration
  const handleJoin = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError("");

    const name = nameInput.trim();
    const cleanMobile = mobileInput.replace(/\D/g, "");

    if (name.length < 2) {
      setFormError("Please enter your full name (minimum 2 characters).");
      return;
    }
    if (cleanMobile.length < 10) {
      setFormError("Please enter a valid 10-digit mobile number.");
      return;
    }

    setIsSubmittingJoin(true);
    try {
      const api = getApiBaseUrl();
      const res = await fetch(`${api}/api/participants/join`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name, mobile_number: cleanMobile }),
      });

      const data = await res.json();

      if (!res.ok) {
        setFormError(data.detail || "Registration failed. Please try again.");
        setIsSubmittingJoin(false);
        return;
      }

      // Success
      setParticipantId(data.participant_id);
      setParticipantName(data.name);
      setParticipantMobile(data.mobile);
      localStorage.setItem("crab_quiz_pid", data.participant_id);
      localStorage.setItem("crab_quiz_name", data.name);
      localStorage.setItem("crab_quiz_mobile", cleanMobile);

      sounds.playJoin();

      if (data.quiz_status === "WAITING") {
        setFlowState("WAITING");
      } else if (data.quiz_status === "LIVE") {
        setFlowState("PLAYING");
        const nextQ = data.questions_answered + 1;
        setCurrentQuestionNumber(nextQ);
        loadQuestion(nextQ);
      } else {
        setFlowState("RESULTS");
      }
    } catch {
      setFormError("Network error. Unable to reach tournament server.");
    } finally {
      setIsSubmittingJoin(false);
    }
  };

  // Handle Option Select
  const handleSelectOption = (opt: string) => {
    if (isAnswerLocked) return;
    setSelectedOption(opt);
    sounds.playSelect();
  };

  // Handle Answer Submit
  const handleSubmitAnswer = async () => {
    if (!selectedOption || isSubmittingAnswer) return;

    setIsSubmittingAnswer(true);
    sounds.playSubmit();

    try {
      const api = getApiBaseUrl();
      const res = await fetch(`${api}/api/quiz/answer`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          participant_id: participantId,
          question_number: currentQuestionNumber,
          selected_option: selectedOption,
        }),
      });

      const data = await res.json();

      if (res.ok) {
        setIsAnswerLocked(true);
        const updatedMap = { ...answersMap, [currentQuestionNumber]: selectedOption };
        setAnswersMap(updatedMap);
        setFeedbackNotice(`✓ Question ${currentQuestionNumber} answer recorded!`);

        const isLastQuestion = currentQuestionNumber >= totalQuestions;
        if (data.completed || isLastQuestion) {
          setTimeout(() => {
            setFlowState("COMPLETED");
            setFinalScore(data.score);
            fetchIndividualResults(participantId);
          }, 600);
        } else if (data.next_question) {
          setTimeout(() => {
            setCurrentQuestionNumber(data.next_question);
            loadQuestion(data.next_question, updatedMap);
          }, 400);
        }
      } else {
        setFeedbackNotice(data.detail || "Error submitting answer.");
      }
    } catch {
      setFeedbackNotice("Submission failed. Please tap again.");
    } finally {
      setIsSubmittingAnswer(false);
    }
  };

  const handleResetForNewSession = () => {
    localStorage.removeItem("crab_quiz_pid");
    setParticipantId("");
    setFlowState("REGISTER");
    setCurrentQuestion(null);
    setFinalScore(null);
    setFinalRank(null);
  };

  const toggleSound = () => {
    const next = sounds.toggleSound();
    setSoundActive(next);
  };

  const firstName = participantName.trim().split(/\s+/)[0] || participantName;
  const barBg =
    flowState === "REGISTER" ? "bg-[#f9e2e1]" : flowState === "COMPLETED" || flowState === "RESULTS" ? "bg-[#111111]" : "bg-[#fdf8f5]";
  const statusLabel =
    flowState === "REGISTER" ? "Quiz open" : flowState === "WAITING" ? "Connected" : flowState === "PLAYING" ? "Live" : "Finished";
  const arrow = (
    <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-[#ff5400] transition-transform duration-300 group-hover:rotate-45">
      <ArrowUpRight className="h-4 w-4 text-white" strokeWidth={2.4} />
    </span>
  );
  const pillBtn =
    "group flex min-h-[52px] w-full items-center justify-between gap-3 rounded-full bg-[#111111] py-1.5 pl-6 pr-1.5 text-[15px] font-medium text-white transition-colors hover:bg-[#333333] active:scale-[0.99] disabled:pointer-events-none disabled:opacity-40 cursor-pointer";

  return (
    <div className="relative mx-auto flex min-h-screen w-full max-w-md flex-col bg-[#fdf8f5] text-[#333333] select-none">
      {/* Countdown */}
      {countdown !== null && (
        <div className="fixed inset-0 z-50 flex flex-col items-center justify-center bg-[#ff5400] p-6 text-center text-white animate-in fade-in">
          <p className="text-base font-medium">{countdown === 0 ? "The quiz has started" : "Get ready for question 1"}</p>
          <div className="font-[family-name:var(--font-poster)] text-[11rem] leading-none">{countdown === 0 ? "GO" : countdown}</div>
        </div>
      )}

      {/* Top bar */}
      <header className={`relative z-10 flex items-center justify-between px-5 pt-5 pb-3 ${barBg}`}>
        <span className="text-[1.6rem] font-light tracking-wide text-[#ff5400]">crab shack</span>
        <div className="flex items-center gap-2">
          <button
            onClick={toggleSound}
            className="grid h-9 w-9 place-items-center rounded-full bg-white text-[#111111] cursor-pointer"
            title={soundActive ? "Mute sound" : "Turn sound on"}
            aria-label={soundActive ? "Mute sound" : "Turn sound on"}
          >
            {soundActive ? <Volume2 className="h-4 w-4" /> : <VolumeX className="h-4 w-4" />}
          </button>
          <span className="inline-flex items-center gap-2 rounded-full bg-white px-3.5 py-1.5 text-sm font-medium text-[#111111]">
            <i className={`h-2 w-2 rounded-full ${wsConnected || flowState !== "WAITING" ? "bg-[#ff5400]" : "bg-[#ff5400]/40"}`} />
            {statusLabel}
          </span>
        </div>
      </header>

      <main className="relative z-10 flex flex-1 flex-col">
        {/* ================= 1. JOIN ================= */}
        {flowState === "REGISTER" && (
          <>
            <section className="relative bg-[#f9e2e1] px-5 pt-2">
              <h2 className="text-[4.2rem] text-[#111111]">
                Crab
                <br />
                farming
                <br />
                <span className="text-[#ff5400]">quiz</span>
              </h2>
              <p className="mt-3 max-w-[30ch] text-[17px] leading-snug text-[#333333]">
                {totalQuestions} questions on mud crab fattening and RAS. Take your time, you can go back.
              </p>
              <CrabQueue peak={50} crabWidth="84px" height="150px" className="mt-2 w-full" />
            </section>

            <form onSubmit={handleJoin} className="flex flex-1 flex-col gap-4 px-5 pt-6 pb-8">
              <div>
                <label htmlFor="cs-name" className="mb-2 ml-4 block text-[15px] font-medium text-[#111111]">Your name</label>
                <input
                  id="cs-name"
                  type="text"
                  value={nameInput}
                  onChange={(e) => setNameInput(e.target.value)}
                  placeholder="e.g. Rahul Sharma"
                  disabled={isSubmittingJoin}
                  className="min-h-[56px] w-full border-[1.5px] border-[#ecd6cc] bg-white px-6 text-[17px] text-[#111111] placeholder-[#5f5450]/50 focus:border-[#ff5400] focus:outline-none"
                  required
                />
              </div>
              <div>
                <label htmlFor="cs-phone" className="mb-2 ml-4 block text-[15px] font-medium text-[#111111]">Phone number</label>
                <input
                  id="cs-phone"
                  type="tel"
                  inputMode="numeric"
                  value={mobileInput}
                  onChange={(e) => setMobileInput(e.target.value)}
                  placeholder="10-digit number"
                  maxLength={10}
                  disabled={isSubmittingJoin}
                  className="min-h-[56px] w-full border-[1.5px] border-[#ecd6cc] bg-white px-6 text-[17px] text-[#111111] placeholder-[#5f5450]/50 focus:border-[#ff5400] focus:outline-none"
                  required
                />
              </div>

              {formError && (
                <div className="flex items-center gap-2 rounded-3xl bg-[#fbe1dc] px-5 py-3 text-sm text-[#c4321b]" role="alert">
                  <AlertCircle className="h-4 w-4 shrink-0" />
                  <span>{formError}</span>
                </div>
              )}

              <button type="submit" disabled={isSubmittingJoin} className={`${pillBtn} mt-2`}>
                <span>{isSubmittingJoin ? "Joining…" : "Join the quiz"}</span>
                {arrow}
              </button>
              <p className="text-center text-sm text-[#7a6a62]">We use your phone number only to show your score.</p>
            </form>
          </>
        )}

        {/* ================= 2. WAITING ROOM ================= */}
        {flowState === "WAITING" && (
          <section className="relative flex flex-1 flex-col items-center justify-center overflow-hidden bg-[#ff5400] px-6 py-12 text-center text-white">
            <div className="cs-ring pointer-events-none absolute h-[420px] w-[420px] rounded-full border-[20px] border-white/15" aria-hidden="true" />
            <h2 className="relative text-[clamp(4.5rem,22vw,6.5rem)] text-white">
              You&apos;re
              <br />
              in, {firstName}
            </h2>
            <p className="relative mt-5 max-w-[24ch] text-[19px] leading-snug">
              The quiz starts when the host presses start. Keep this screen open.
            </p>
            <div className="relative mt-8 rounded-[28px] bg-white px-8 py-5 text-[#111111]">
              <b className="block font-[family-name:var(--font-round)] text-5xl font-black leading-none">{totalParticipantsJoined}</b>
              <span className="text-[15px]">{totalParticipantsJoined === 1 ? "player" : "players"} joined so far</span>
            </div>
            <p className="relative mt-6 text-sm text-white/85">Phone: {participantMobile}</p>
          </section>
        )}

        {/* ================= 3. QUESTION ================= */}
        {flowState === "PLAYING" && currentQuestion && (
          <section className="flex flex-1 flex-col px-5 pb-6 animate-in fade-in duration-200">
            <div className="flex items-center gap-3 text-[15px] font-medium text-[#111111]">
              <span className="shrink-0">
                {currentQuestionNumber} of {totalQuestions}
              </span>
              <div className="h-2 flex-1 overflow-hidden rounded-full bg-[#f8eee8]">
                <div
                  className="h-full rounded-full bg-[#ff5400] transition-all duration-300"
                  style={{ width: `${(currentQuestionNumber / totalQuestions) * 100}%` }}
                />
              </div>
              {currentQuestionNumber < totalQuestions && (
                <button onClick={handleGoNext} className="shrink-0 text-sm text-[#5f5450] underline underline-offset-4 cursor-pointer">
                  Skip
                </button>
              )}
            </div>

            {/* Jump to any question: filled = answered */}
            <div className="mt-3 flex gap-1.5 overflow-x-auto pb-1 scrollbar-none">
              {Array.from({ length: totalQuestions }, (_, i) => i + 1).map((num) => {
                const isCurrent = num === currentQuestionNumber;
                const isAnswered = !!answersMap[num];
                return (
                  <button
                    key={num}
                    onClick={() => {
                      setCurrentQuestionNumber(num);
                      loadQuestion(num);
                      sounds.playSelect();
                    }}
                    className={`h-8 w-8 shrink-0 text-xs font-medium cursor-pointer transition-colors ${
                      isCurrent
                        ? "bg-[#ff5400] text-white"
                        : isAnswered
                        ? "bg-[#111111] text-white"
                        : "bg-white text-[#111111] border border-[#ecd6cc]"
                    }`}
                    aria-label={`Question ${num}${isAnswered ? ", answered" : ""}`}
                  >
                    {num}
                  </button>
                );
              })}
            </div>

            <h3 className="mt-5 mb-5 text-[1.75rem] leading-[1.15] text-[#111111]">{currentQuestion.question_text}</h3>

            <div className="grid gap-2.5" role="radiogroup" aria-label="Answers">
              {[
                { key: "A", text: currentQuestion.option_a },
                { key: "B", text: currentQuestion.option_b },
                { key: "C", text: currentQuestion.option_c },
                { key: "D", text: currentQuestion.option_d },
              ].map((opt) => {
                const isSelected = selectedOption === opt.key;
                return (
                  <button
                    key={opt.key}
                    role="radio"
                    aria-checked={isSelected}
                    onClick={() => handleSelectOption(opt.key)}
                    disabled={isAnswerLocked || isSubmittingAnswer}
                    className={`flex min-h-[60px] w-full items-center gap-4 border-[1.5px] py-2 pl-2 pr-5 text-left text-[16px] transition-colors cursor-pointer disabled:cursor-not-allowed ${
                      isSelected
                        ? "border-[#111111] bg-[#111111] text-white"
                        : "border-[#ecd6cc] bg-white text-[#111111] hover:border-[#111111]"
                    }`}
                  >
                    <b
                      className={`grid h-11 w-11 shrink-0 place-items-center rounded-full font-[family-name:var(--font-round)] font-extrabold ${
                        isSelected ? "bg-[#ff5400] text-white" : "bg-[#f9e2e1] text-[#111111]"
                      }`}
                    >
                      {opt.key}
                    </b>
                    <span>{opt.text}</span>
                  </button>
                );
              })}
            </div>

            {feedbackNotice && (
              <p className="mt-4 rounded-3xl bg-[#f9e2e1] px-5 py-3 text-center text-sm font-medium text-[#111111]" role="status">
                {feedbackNotice}
              </p>
            )}

            <div className="mt-auto flex gap-2 pt-6">
              {currentQuestionNumber > 1 && (
                <button
                  onClick={handleGoBack}
                  className="min-h-[52px] shrink-0 border-[1.5px] border-[#111111] bg-transparent px-6 text-[15px] font-medium text-[#111111] cursor-pointer"
                >
                  Back
                </button>
              )}
              <button onClick={handleSubmitAnswer} disabled={!selectedOption || isSubmittingAnswer} className={pillBtn}>
                <span>
                  {isSubmittingAnswer
                    ? "Saving…"
                    : currentQuestionNumber >= totalQuestions
                    ? "Save and finish"
                    : answersMap[currentQuestionNumber] && answersMap[currentQuestionNumber] === selectedOption
                    ? "Next question"
                    : answersMap[currentQuestionNumber]
                    ? "Update answer"
                    : "Save answer"}
                </span>
                {arrow}
              </button>
            </div>
          </section>
        )}

        {/* ================= 4. RESULTS ================= */}
        {(flowState === "COMPLETED" || flowState === "RESULTS") && (
          <section className="flex flex-1 flex-col animate-in fade-in duration-300">
            <div className="bg-[#111111] px-5 pb-7 text-white">
              <div className="flex items-end gap-3">
                <span className="font-[family-name:var(--font-poster)] text-[8rem] leading-[0.85] text-[#ff5400]">
                  {individualResults?.score ?? finalScore ?? 0}
                </span>
                <div className="pb-2 text-[15px]">
                  <b className="block font-[family-name:var(--font-round)] text-2xl font-extrabold">out of {totalQuestions}</b>
                  {flowState === "RESULTS" && finalRank ? <>You placed {finalRank}{ordinal(finalRank)}</> : <>Well done, {firstName}</>}
                </div>
              </div>
              <p className="mt-3 text-sm text-white/70">
                Time taken: {individualResults?.formatted_time || "recorded"}
                {individualResults ? ` · ${individualResults.percentage}% correct` : ""}
              </p>
            </div>

            {flowState === "RESULTS" && winners.length > 0 && (
              <div className="mx-5 mt-5 overflow-hidden rounded-[28px] bg-[#ff5400] p-5 text-white">
                <p className="text-[15px] font-medium">Winners</p>
                <ol className="mt-3 grid gap-2">
                  {winners.map((w, i) => (
                    <li
                      key={w.id}
                      className={`flex items-center gap-3 rounded-full py-1.5 pl-1.5 pr-5 ${i === 0 ? "bg-white text-[#111111]" : "bg-white/15"}`}
                    >
                      <b
                        className={`grid h-10 w-10 shrink-0 place-items-center rounded-full font-[family-name:var(--font-round)] font-extrabold ${
                          i === 0 ? "bg-[#ff5400] text-white" : "bg-white text-[#111111]"
                        }`}
                      >
                        {i + 1}
                      </b>
                      <span className={`flex-1 truncate ${i === 0 ? "font-[family-name:var(--font-round)] text-xl font-extrabold" : "text-[16px] font-medium"}`}>
                        {w.name}
                        {w.id === participantId ? " (you)" : ""}
                      </span>
                      <span className="shrink-0 font-[family-name:var(--font-round)] font-extrabold">{w.score}</span>
                    </li>
                  ))}
                </ol>
              </div>
            )}

            <div className="flex gap-2 px-5 pt-5 pb-2">
              {(
                [
                  ["all", `All ${individualResults?.questions.length ?? totalQuestions}`],
                  ["correct", `Correct ${individualResults?.correct_count ?? 0}`],
                  ["wrong", `Wrong ${individualResults?.wrong_count ?? 0}`],
                ] as const
              ).map(([key, label]) => (
                <button
                  key={key}
                  onClick={() => setResultsFilter(key)}
                  className={`px-4 py-2 text-sm font-medium cursor-pointer ${
                    resultsFilter === key ? "bg-[#111111] text-white" : "bg-white text-[#111111]"
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>

            <div className="grid gap-2.5 px-5 py-3">
              {isLoadingResults ? (
                <p className="py-8 text-center text-sm text-[#5f5450]">Loading your answers…</p>
              ) : (
                (individualResults?.questions || [])
                  .filter((q) => (resultsFilter === "correct" ? q.is_correct : resultsFilter === "wrong" ? !!q.selected_option && !q.is_correct : true))
                  .map((q) => {
                    const text = (k: string | null) =>
                      k === "A" ? q.option_a : k === "B" ? q.option_b : k === "C" ? q.option_c : k === "D" ? q.option_d : "";
                    return (
                      <div key={q.question_number} className="rounded-[24px] bg-white px-5 py-4">
                        <p className="text-[15px] font-medium leading-snug text-[#111111]">
                          {q.question_number}. {q.question_text}
                        </p>
                        <div className="mt-3 flex flex-wrap gap-1.5">
                          {q.selected_option ? (
                            <span
                              className={`rounded-full px-3 py-1 text-[13px] font-medium ${
                                q.is_correct ? "bg-[#dff3e6] text-[#1f8a4c]" : "bg-[#fbe1dc] text-[#c4321b]"
                              }`}
                            >
                              You: {text(q.selected_option)}
                            </span>
                          ) : (
                            <span className="rounded-full bg-[#fbe1dc] px-3 py-1 text-[13px] font-medium text-[#c4321b]">Not answered</span>
                          )}
                          {!q.is_correct && (
                            <span className="rounded-full bg-[#dff3e6] px-3 py-1 text-[13px] font-medium text-[#1f8a4c]">
                              Answer: {text(q.correct_option)}
                            </span>
                          )}
                        </div>
                        {q.explanation && <p className="mt-3 text-[13px] leading-relaxed text-[#5f5450]">{q.explanation}</p>}
                      </div>
                    );
                  })
              )}
            </div>

            <div className="mt-auto px-5 pt-2 pb-8">
              <button onClick={handleResetForNewSession} className={pillBtn}>
                <span>Join the next round</span>
                {arrow}
              </button>
            </div>
          </section>
        )}
      </main>
    </div>
  );
}

function ordinal(n: number) {
  const s = ["th", "st", "nd", "rd"];
  const v = n % 100;
  return s[(v - 20) % 10] || s[v] || s[0];
}
