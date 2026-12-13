"use client";

import { useEffect, useRef } from "react";

const CRABS = ["q-goggles", "q-eating", "ill-crab-class", "q-cool", "q-fisher", "ill-crab-basket", "ill-crab-sign"];

type Props = {
  /** Where the crab grows biggest, as % of the strip width. */
  peak?: number;
  /** Crab width at normal size, any CSS length. */
  crabWidth?: string;
  height?: string;
  className?: string;
};

// Crabs walk in small from the left, grow big at `peak`, then walk off right (21s loop, like the Crab Shack intro).
export default function CrabQueue({ peak = 50, crabWidth = "90px", height = "120px", className = "" }: Props) {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const walkers = Array.from(el.querySelectorAll<HTMLElement>(".cq-walker"));
    const D = 21000;
    const t = (s: number, y = 0) => `translate(-50%, ${y}%) scale(${s})`;
    const anims: Animation[] = [];
    walkers.forEach((w, i) => {
      if (still) {
        w.style.left = `${8 + i * 14}%`;
        w.style.transform = t(0.5);
        return;
      }
      anims.push(
        w.animate(
          [
            { left: "-6%", transform: t(0.42), offset: 0, zIndex: 1 },
            { left: `${peak - 20}%`, transform: t(0.5), offset: 0.4, zIndex: 1, easing: "cubic-bezier(.45,0,.55,1)" },
            { left: `${peak}%`, transform: t(1.25, -6), offset: 0.47, zIndex: 5 },
            { left: `${peak}%`, transform: t(1.25, -6), offset: 0.53, zIndex: 5, easing: "cubic-bezier(.45,0,.55,1)" },
            { left: `${peak + 20}%`, transform: t(0.5), offset: 0.6, zIndex: 1 },
            { left: "106%", transform: t(0.42), offset: 1, zIndex: 1 },
          ],
          { duration: D, iterations: Infinity, delay: (-D * i) / walkers.length }
        )
      );
      const img = w.querySelector("img");
      if (img) {
        anims.push(
          img.animate([{ transform: "rotate(-3deg)" }, { transform: "rotate(3deg)" }], {
            duration: 320, iterations: Infinity, direction: "alternate", easing: "ease-in-out", delay: i * 50,
          })
        );
      }
    });
    return () => anims.forEach((a) => a.cancel());
  }, [peak]);

  return (
    <div ref={ref} className={`crab-queue ${className}`} style={{ height }} aria-hidden="true">
      {CRABS.map((name) => (
        <span key={name} className="cq-walker" style={{ width: crabWidth }}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={`/crabs/${name}.png`} alt="" />
        </span>
      ))}
    </div>
  );
}
