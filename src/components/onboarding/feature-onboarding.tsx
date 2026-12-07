"use client";

import { useCallback, useEffect, useId, useMemo, useRef, useState } from "react";
import { usePathname } from "next/navigation";
import {
  ArrowCounterClockwise,
  ArrowLeft,
  ArrowRight,
  Check,
  Compass,
  Question,
  Sparkle,
  X,
} from "@phosphor-icons/react";
import { computeCalloutPosition, computeSpotlightRect, type SpotlightRect } from "./geometry";
import { findVisibleTarget, readSeenTours, writeSeenTours } from "./storage";
import { resolveFeatureTour } from "./tours";

const DEFAULT_CARD_SIZE = { width: 420, height: 320 };

export function FeatureOnboarding() {
  const pathname = usePathname();
  const tour = useMemo(() => resolveFeatureTour(pathname), [pathname]);
  const titleId = useId();
  const descId = useId();
  const [open, setOpen] = useState(false);
  const [stepIndex, setStepIndex] = useState(0);
  const [spotlight, setSpotlight] = useState<SpotlightRect | null>(null);
  const [cardSize, setCardSize] = useState(DEFAULT_CARD_SIZE);
  const [resetNotice, setResetNotice] = useState(false);
  const cardRef = useRef<HTMLElement>(null);

  // Auto-open on first visit to each feature route
  useEffect(() => {
    if (!tour) {
      setOpen(false);
      return;
    }
    setResetNotice(false);
    const seen = readSeenTours();
    if (!seen[tour.key]) {
      const timer = window.setTimeout(() => {
        setStepIndex(0);
        setOpen(true);
      }, 260);
      return () => window.clearTimeout(timer);
    } else {
      setOpen(false);
    }
  }, [tour]);

  const currentStep = tour?.steps[stepIndex] ?? tour?.steps[0] ?? null;

  // Measure rendered callout dimensions dynamically so placement adapts to step content length
  useEffect(() => {
    if (!open || !cardRef.current) return;
    const node = cardRef.current;
    const measureCard = () => {
      const rect = node.getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0) {
        setCardSize((prev) =>
          Math.abs(prev.width - rect.width) > 2 || Math.abs(prev.height - rect.height) > 2
            ? { width: rect.width, height: rect.height }
            : prev,
        );
      }
    };
    measureCard();
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(measureCard);
    observer.observe(node);
    return () => observer.disconnect();
  }, [open, stepIndex, resetNotice]);

  const measureTarget = useCallback(
    (el: HTMLElement | null) => {
      if (!open || !el) {
        setSpotlight(null);
        return;
      }
      const next = computeSpotlightRect(
        el.getBoundingClientRect(),
        { width: window.innerWidth, height: window.innerHeight },
        6,
      );
      setSpotlight(next);
    },
    [open],
  );

  useEffect(() => {
    if (!open || !currentStep) {
      setSpotlight(null);
      return;
    }

    const el = findVisibleTarget(currentStep.targetSelector);
    if (!el) {
      setSpotlight(null);
      return;
    }

    const initialRect = el.getBoundingClientRect();
    const viewportH = window.innerHeight;
    let rafId = 0;

    if (initialRect.top < 68 || initialRect.bottom > viewportH - 88) {
      try {
        el.scrollIntoView({ behavior: "smooth", block: "center", inline: "nearest" });
      } catch {
        // Ignore scrollIntoView errors in older environments
      }
      const started = performance.now();
      const trackSmoothScroll = () => {
        measureTarget(el);
        if (performance.now() - started < 480) {
          rafId = window.requestAnimationFrame(trackSmoothScroll);
        }
      };
      rafId = window.requestAnimationFrame(trackSmoothScroll);
    } else {
      measureTarget(el);
    }

    const onLayoutChange = () => measureTarget(el);
    window.addEventListener("resize", onLayoutChange, { passive: true });
    window.addEventListener("scroll", onLayoutChange, { capture: true, passive: true });

    let targetObserver: ResizeObserver | undefined;
    if (typeof ResizeObserver !== "undefined") {
      targetObserver = new ResizeObserver(onLayoutChange);
      targetObserver.observe(el);
    }

    return () => {
      if (rafId) window.cancelAnimationFrame(rafId);
      targetObserver?.disconnect();
      window.removeEventListener("resize", onLayoutChange);
      window.removeEventListener("scroll", onLayoutChange, { capture: true });
    };
  }, [open, stepIndex, currentStep, measureTarget]);

  const markCompleteAndClose = useCallback(() => {
    if (tour) {
      const seen = readSeenTours();
      seen[tour.key] = true;
      writeSeenTours(seen);
    }
    setOpen(false);
  }, [tour]);

  useEffect(() => {
    if (!open || !tour) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        markCompleteAndClose();
      } else if (event.key === "ArrowRight") {
        if (stepIndex < tour.steps.length - 1) {
          event.preventDefault();
          setStepIndex((i) => i + 1);
        }
      } else if (event.key === "ArrowLeft") {
        if (stepIndex > 0) {
          event.preventDefault();
          setStepIndex((i) => i - 1);
        }
      }
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [open, tour, stepIndex, markCompleteAndClose]);

  if (!tour) return null;

  const totalSteps = tour.steps.length;
  const isLastStep = stepIndex >= totalSteps - 1;

  // Compute callout popover placement relative to spotlight using live card dimensions
  const popoverStyle = (() => {
    if (typeof window === "undefined" || !spotlight) return undefined;
    const pos = computeCalloutPosition(spotlight, cardSize, {
      width: window.innerWidth,
      height: window.innerHeight,
    });
    if (pos.placement === "mobile-top") {
      return { top: "16px", bottom: "auto" } as React.CSSProperties;
    }
    if (pos.placement === "mobile-bottom") {
      return { bottom: "calc(var(--mobile-dock-height, 70px) + 26px)", top: "auto" } as React.CSSProperties;
    }
    return {
      top: `${pos.top}px`,
      left: `${pos.left}px`,
      transform: "none",
    } as React.CSSProperties;
  })();

  function replayCurrentTour() {
    setResetNotice(false);
    setStepIndex(0);
    setOpen(true);
  }

  function resetAllTours() {
    writeSeenTours({});
    setResetNotice(true);
    setStepIndex(0);
  }

  return (
    <>
      <button
        type="button"
        className="onboarding-help-trigger"
        onClick={replayCurrentTour}
        aria-label={`Panduan fitur ${tour.featureName}`}
        title={`Panduan fitur: ${tour.featureName}`}
      >
        <Question size={19} weight="bold" aria-hidden="true" />
      </button>

      {open && currentStep && (
        <div className="onboarding-layer" role="presentation">
          <div
            className="onboarding-backdrop"
            onClick={markCompleteAndClose}
            aria-hidden="true"
            style={
              spotlight
                ? {
                    clipPath: `polygon(0% 0%, 0% 100%, ${spotlight.left}px 100%, ${spotlight.left}px ${spotlight.top}px, ${spotlight.left + spotlight.width}px ${spotlight.top}px, ${spotlight.left + spotlight.width}px ${spotlight.top + spotlight.height}px, ${spotlight.left}px ${spotlight.top + spotlight.height}px, ${spotlight.left}px 100%, 100% 100%, 100% 0%)`,
                  }
                : undefined
            }
          />

          {spotlight && (
            <div
              className="onboarding-spotlight"
              style={{
                top: `${spotlight.top}px`,
                left: `${spotlight.left}px`,
                width: `${spotlight.width}px`,
                height: `${spotlight.height}px`,
              }}
              aria-hidden="true"
            >
              <span
                className="onboarding-spotlight-badge"
                data-inside={spotlight.top < 36 ? "true" : "false"}
              >
                <Compass size={13} weight="fill" /> Area yang dijelaskan
              </span>
            </div>
          )}

          <section
            ref={cardRef}
            className={`onboarding-callout${spotlight ? " onboarding-callout--anchored" : ""}`}
            style={popoverStyle}
            role="dialog"
            aria-modal="false"
            aria-labelledby={titleId}
            aria-describedby={descId}
          >
            <header className="onboarding-callout-header">
              <div className="onboarding-callout-meta">
                <span className="onboarding-badge">
                  <Sparkle size={13} weight="fill" aria-hidden="true" />
                  {currentStep.badge}
                </span>
                <span className="onboarding-step-counter">
                  {tour.featureName} · {stepIndex + 1}/{totalSteps}
                </span>
              </div>
              <button
                type="button"
                className="onboarding-close-btn"
                onClick={markCompleteAndClose}
                aria-label="Tutup panduan"
                title="Tutup panduan (Esc)"
              >
                <X size={17} weight="bold" />
              </button>
            </header>

            <div className="onboarding-callout-body" id={descId}>
              <h2 id={titleId} className="onboarding-callout-title">
                {currentStep.title}
              </h2>
              <p className="onboarding-callout-copy">{currentStep.description}</p>
              {currentStep.points && currentStep.points.length > 0 && (
                <ul className="onboarding-callout-points">
                  {currentStep.points.map((point) => (
                    <li key={point}>{point}</li>
                  ))}
                </ul>
              )}
              {currentStep.tip && (
                <p className="onboarding-callout-tip">{currentStep.tip}</p>
              )}
              {resetNotice && (
                <p className="onboarding-reset-confirm" role="status">
                  Seluruh panduan pertama kali berhasil diaktifkan ulang untuk semua halaman.
                </p>
              )}
            </div>

            <footer className="onboarding-callout-footer">
              <div className="onboarding-progress-dots" role="tablist" aria-label="Langkah panduan">
                {tour.steps.map((step, idx) => (
                  <button
                    key={step.title}
                    type="button"
                    role="tab"
                    aria-selected={idx === stepIndex}
                    aria-label={`Langkah ${idx + 1}: ${step.title}`}
                    className={`onboarding-dot${idx === stepIndex ? " active" : ""}`}
                    onClick={() => setStepIndex(idx)}
                  />
                ))}
              </div>

              <div className="onboarding-callout-actions">
                <button
                  type="button"
                  className="onboarding-skip-btn"
                  onClick={markCompleteAndClose}
                >
                  Lewati
                </button>
                <div className="onboarding-nav-btns">
                  {stepIndex > 0 && (
                    <button
                      type="button"
                      className="onboarding-prev-btn"
                      onClick={() => setStepIndex((i) => Math.max(0, i - 1))}
                    >
                      <ArrowLeft size={15} weight="bold" /> Sebelumnya
                    </button>
                  )}
                  {!isLastStep ? (
                    <button
                      type="button"
                      className="onboarding-next-btn"
                      onClick={() => setStepIndex((i) => Math.min(totalSteps - 1, i + 1))}
                    >
                      Lanjut <ArrowRight size={15} weight="bold" />
                    </button>
                  ) : (
                    <button
                      type="button"
                      className="onboarding-next-btn onboarding-done-btn"
                      onClick={markCompleteAndClose}
                    >
                      <Check size={15} weight="bold" /> Mengerti
                    </button>
                  )}
                </div>
              </div>

              <div className="onboarding-callout-subfooter">
                <button
                  type="button"
                  className="onboarding-reset-btn"
                  onClick={resetAllTours}
                >
                  <ArrowCounterClockwise size={13} /> Tampilkan ulang panduan di semua fitur
                </button>
              </div>
            </footer>
          </section>
        </div>
      )}
    </>
  );
}
