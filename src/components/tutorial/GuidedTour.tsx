"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import {
  ArrowLeft,
  ArrowRight,
  Check,
  HelpCircle,
  Sparkles,
  X,
} from "lucide-react";

export interface TourStep {
  id: string;
  title: string;
  description: string;
  tip?: string;
  /** CSS selector to spotlight. Omit for a centered intro/overview card. */
  targetSelector?: string;
}

interface TargetRect {
  top: number;
  left: number;
  width: number;
  height: number;
}

interface GuidedTourProps {
  storageKey: string;
  steps: TourStep[];
  /** Auto-start once on the user's first visit if not completed/skipped yet. */
  autoStart?: boolean;
  /** Optional class override for the top-bar `?` replay button. */
  triggerClassName?: string;
  /** Optional accessible label for the `?` replay button. */
  triggerTitle?: string;
}

function isTargetVisible(selector?: string): Element | null {
  if (!selector || typeof document === "undefined") return null;
  const el = document.querySelector(selector);
  if (!el) return null;
  const rect = el.getBoundingClientRect();
  if (rect.width < 4 || rect.height < 4) return null;
  return el;
}

export function GuidedTour({
  storageKey,
  steps,
  autoStart = true,
  triggerClassName,
  triggerTitle = "Play guided tour",
}: GuidedTourProps) {
  const [open, setOpen] = useState(false);
  const [stepIndex, setStepIndex] = useState(0);
  const [targetRect, setTargetRect] = useState<TargetRect | null>(null);
  const [viewport, setViewport] = useState({ width: 1280, height: 800 });

  // Filter to steps whose target is absent (overview) OR currently rendered in DOM
  const activeSteps = useMemo(() => {
    if (!open) return steps;
    const filtered = steps.filter(
      (s) => !s.targetSelector || Boolean(isTargetVisible(s.targetSelector))
    );
    return filtered.length > 0 ? filtered : steps;
  }, [open, steps]);

  const currentStep = activeSteps[Math.min(stepIndex, activeSteps.length - 1)];

  const markSeen = useCallback(() => {
    try {
      window.localStorage.setItem(storageKey, "done");
    } catch {
      // Ignore storage quota or private-mode restrictions
    }
  }, [storageKey]);

  const closeTour = useCallback(() => {
    setOpen(false);
    setTargetRect(null);
    markSeen();
  }, [markSeen]);

  const startTour = useCallback(() => {
    setViewport({
      width: Math.min(
        window.innerWidth,
        document.documentElement.clientWidth || window.innerWidth
      ),
      height: Math.min(
        window.innerHeight,
        document.documentElement.clientHeight || window.innerHeight
      ),
    });
    setStepIndex(0);
    setOpen(true);
  }, []);

  // Auto-open gently once on first visit
  useEffect(() => {
    if (!autoStart) return;
    let seen = true;
    try {
      seen = window.localStorage.getItem(storageKey) === "done";
    } catch {
      seen = true;
    }
    if (seen) return;

    const timer = window.setTimeout(() => {
      setStepIndex(0);
      setOpen(true);
    }, 450);
    return () => window.clearTimeout(timer);
  }, [autoStart, storageKey]);

  // Measure & track target element position dynamically
  useEffect(() => {
    if (!open || !currentStep) return;

    const updateMeasurement = () => {
      const vw = Math.min(
        window.innerWidth,
        document.documentElement.clientWidth || window.innerWidth
      );
      const vh = Math.min(
        window.innerHeight,
        document.documentElement.clientHeight || window.innerHeight
      );
      setViewport({ width: vw, height: vh });
      const el = isTargetVisible(currentStep.targetSelector);
      if (!el) {
        setTargetRect(null);
        return;
      }
      const r = el.getBoundingClientRect();
      const pad = 6;
      setTargetRect({
        top: Math.max(4, r.top - pad),
        left: Math.max(4, r.left - pad),
        width: Math.min(vw - 8, r.width + pad * 2),
        height: Math.min(vh - 8, r.height + pad * 2),
      });
    };

    const el = isTargetVisible(currentStep.targetSelector);
    if (el) {
      el.scrollIntoView({ behavior: "smooth", block: "nearest", inline: "nearest" });
    }

    const measureRaf = window.requestAnimationFrame(updateMeasurement);
    const settleTimer = window.setTimeout(updateMeasurement, 220);

    window.addEventListener("resize", updateMeasurement);
    window.addEventListener("scroll", updateMeasurement, true);
    return () => {
      window.cancelAnimationFrame(measureRaf);
      window.clearTimeout(settleTimer);
      window.removeEventListener("resize", updateMeasurement);
      window.removeEventListener("scroll", updateMeasurement, true);
    };
  }, [open, currentStep]);

  // Keyboard shortcuts: Esc skips, Left/Right navigate
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        closeTour();
      } else if (e.key === "ArrowRight") {
        e.preventDefault();
        if (stepIndex >= activeSteps.length - 1) {
          closeTour();
        } else {
          setStepIndex((i) => i + 1);
        }
      } else if (e.key === "ArrowLeft") {
        e.preventDefault();
        setStepIndex((i) => Math.max(0, i - 1));
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, stepIndex, activeSteps.length, closeTour]);

  const progressPct =
    activeSteps.length > 0
      ? Math.round(((Math.min(stepIndex, activeSteps.length - 1) + 1) / activeSteps.length) * 100)
      : 100;
  const isFirst = stepIndex === 0;
  const isLast = stepIndex >= activeSteps.length - 1;

  // Smart card placement keeping tooltip cleanly inside desktop & mobile viewports
  const cardStyle = useMemo<React.CSSProperties>(() => {
    const isMobile = viewport.width < 640;
    const cardW = isMobile ? Math.min(356, viewport.width - 24) : 368;

    if (!targetRect || isMobile) {
      if (isMobile && targetRect && targetRect.top > viewport.height * 0.52) {
        return {
          position: "fixed",
          left: 12,
          right: 12,
          top: 16,
          marginInline: "auto",
          width: "auto",
          maxWidth: 368,
        };
      }
      if (isMobile && targetRect) {
        return {
          position: "fixed",
          left: 12,
          right: 12,
          bottom: 16,
          marginInline: "auto",
          width: "auto",
          maxWidth: 368,
        };
      }
      return {
        position: "fixed",
        left: "50%",
        top: "50%",
        transform: "translate(-50%, -50%)",
        width: cardW,
        maxWidth: "calc(100vw - 24px)",
      };
    }

    const gap = 16;
    const estHeight = 230;
    const spaceBelow = viewport.height - (targetRect.top + targetRect.height);
    const spaceAbove = targetRect.top;
    const clampedLeft = Math.max(
      16,
      Math.min(
        viewport.width - cardW - 16,
        targetRect.left + targetRect.width / 2 - cardW / 2
      )
    );

    if (spaceBelow >= estHeight + gap || spaceBelow >= spaceAbove) {
      return {
        position: "fixed",
        top: Math.min(
          viewport.height - estHeight - 16,
          targetRect.top + targetRect.height + gap
        ),
        left: clampedLeft,
        width: cardW,
      };
    }

    return {
      position: "fixed",
      top: Math.max(16, targetRect.top - estHeight - gap),
      left: clampedLeft,
      width: cardW,
    };
  }, [targetRect, viewport]);

  const overlay =
    open && currentStep && typeof document !== "undefined"
      ? createPortal(
          <div
            className="fixed inset-0 z-[100]"
            role="dialog"
            aria-modal="true"
            aria-labelledby="kw-tour-title"
          >
            {/* Click-outside backdrop when centered (no spotlight) */}
            {!targetRect && (
              <div
                className="kw-tour-backdrop fixed inset-0 bg-slate-950/55 backdrop-blur-[1.5px]"
                onClick={closeTour}
              />
            )}

            {/* Animated Spotlight Cutout */}
            {targetRect && (
              <>
                <div
                  className="fixed inset-0"
                  onClick={closeTour}
                  aria-hidden="true"
                />
                <div
                  className="kw-tour-spotlight pointer-events-none fixed rounded-2xl"
                  style={{
                    top: targetRect.top,
                    left: targetRect.left,
                    width: targetRect.width,
                    height: targetRect.height,
                  }}
                />
              </>
            )}

            {/* Positioning wrapper so kw-tour-card transform animation never overrides centering */}
            <div style={cardStyle} className="z-[101]">
              <div
                key={currentStep.id}
                className="kw-tour-card overflow-hidden rounded-3xl border border-teal-200/80 bg-white shadow-2xl"
              >
              {/* Animated Top Progress Strip */}
              <div className="h-1.5 w-full bg-slate-100">
                <div
                  className="h-full bg-gradient-to-r from-teal-700 to-emerald-500 transition-all duration-300 ease-out"
                  style={{ width: `${progressPct}%` }}
                />
              </div>

              <div className="p-5">
                <div className="flex items-start justify-between gap-2">
                  <div className="inline-flex items-center gap-1.5 rounded-full bg-teal-50 px-2.5 py-1 text-[11px] font-bold text-teal-800 ring-1 ring-teal-200/80">
                    <Sparkles className="h-3 w-3" />
                    Step {Math.min(stepIndex, activeSteps.length - 1) + 1} of{" "}
                    {activeSteps.length}
                  </div>
                  <button
                    type="button"
                    onClick={closeTour}
                    aria-label="Skip tutorial"
                    className="rounded-full p-1 text-slate-400 transition hover:bg-slate-100 hover:text-slate-700"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>

                <h2
                  id="kw-tour-title"
                  className="mt-3 text-base font-bold leading-snug text-slate-900"
                >
                  {currentStep.title}
                </h2>
                <p className="mt-1.5 text-xs leading-relaxed text-slate-600 sm:text-[13px]">
                  {currentStep.description}
                </p>

                {currentStep.tip && (
                  <p className="mt-2.5 rounded-xl bg-amber-50 px-3 py-2 text-[11px] font-medium text-amber-900 ring-1 ring-amber-200/70">
                    Tip: {currentStep.tip}
                  </p>
                )}

                {/* Progress Dots */}
                <div className="mt-4 flex items-center justify-center gap-1.5">
                  {activeSteps.map((s, idx) => (
                    <button
                      key={s.id}
                      type="button"
                      onClick={() => setStepIndex(idx)}
                      aria-label={`Go to step ${idx + 1}: ${s.title}`}
                      className={`h-1.5 rounded-full transition-all duration-300 ${
                        idx === stepIndex
                          ? "w-6 bg-teal-700"
                          : idx < stepIndex
                            ? "w-2 bg-teal-300"
                            : "w-1.5 bg-slate-200 hover:bg-slate-300"
                      }`}
                    />
                  ))}
                </div>

                {/* Actions */}
                <div className="mt-4 flex items-center justify-between gap-2">
                  <button
                    type="button"
                    onClick={closeTour}
                    className="rounded-xl px-2.5 py-2 text-xs font-semibold text-slate-500 transition hover:bg-slate-100 hover:text-slate-800"
                  >
                    Skip tour
                  </button>

                  <div className="flex items-center gap-1.5">
                    {!isFirst && (
                      <button
                        type="button"
                        onClick={() => setStepIndex((i) => Math.max(0, i - 1))}
                        className="inline-flex items-center gap-1 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 transition hover:bg-slate-50"
                      >
                        <ArrowLeft className="h-3.5 w-3.5" />
                        Back
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        if (isLast) {
                          closeTour();
                        } else {
                          setStepIndex((i) => i + 1);
                        }
                      }}
                      className="inline-flex items-center gap-1 rounded-xl bg-teal-700 px-3.5 py-2 text-xs font-semibold text-white shadow-xs transition hover:bg-teal-800"
                    >
                      {isLast ? (
                        <>
                          <Check className="h-3.5 w-3.5" />
                          Got it
                        </>
                      ) : (
                        <>
                          Next
                          <ArrowRight className="h-3.5 w-3.5" />
                        </>
                      )}
                    </button>
                  </div>
                </div>
              </div>
            </div>
            </div>
          </div>,
          document.body
        )
      : null;

  return (
    <>
      <button
        type="button"
        data-tour="help-tour-btn"
        onClick={startTour}
        title={triggerTitle}
        aria-label={triggerTitle}
        className={
          triggerClassName ??
          "kw-help-btn inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-slate-200 bg-white text-slate-600 shadow-2xs hover:border-teal-300 hover:bg-teal-50 hover:text-teal-800"
        }
      >
        <HelpCircle className="h-4 w-4" />
      </button>
      {overlay}
    </>
  );
}
