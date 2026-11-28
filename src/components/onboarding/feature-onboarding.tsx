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
import { resolveFeatureTour } from "./tours";
import { findVisibleTarget, readSeenTours, writeSeenTours, type SpotlightRect } from "./storage";

export function FeatureOnboarding() {
  const pathname = usePathname();
  const tour = useMemo(() => resolveFeatureTour(pathname), [pathname]);
  const titleId = useId();
  const descId = useId();
  const [open, setOpen] = useState(false);
  const [stepIndex, setStepIndex] = useState(0);
  const [spotlight, setSpotlight] = useState<SpotlightRect | null>(null);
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

  const updateSpotlight = useCallback(
    (shouldScroll: boolean) => {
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
      if (
        shouldScroll &&
        (initialRect.top < 72 || initialRect.bottom > viewportH - 96)
      ) {
        try {
          el.scrollIntoView({ behavior: "smooth", block: "center", inline: "nearest" });
        } catch {
          // Ignore scrollIntoView errors in older environments
        }
      }
      const measure = () => {
        const rect = el.getBoundingClientRect();
        const pad = 6;
        const minTop = rect.top >= 48 ? 64 : 6;
        const clampedTop = Math.max(minTop, rect.top - pad);
        const clampedLeft = Math.max(8, rect.left - pad);
        const maxWidth = Math.min(rect.width + pad * 2, window.innerWidth - clampedLeft - 8);
        const maxHeight = Math.min(Math.min(rect.height + pad * 2, 220), window.innerHeight - clampedTop - 80);
        setSpotlight({
          top: Math.round(clampedTop),
          left: Math.round(clampedLeft),
          width: Math.round(Math.max(24, maxWidth)),
          height: Math.round(Math.max(24, maxHeight)),
        });
      };
      measure();
      const settleTimer = window.setTimeout(measure, 320);
      return () => window.clearTimeout(settleTimer);
    },
    [open, currentStep],
  );

  useEffect(() => {
    if (!open) return;
    const cleanup = updateSpotlight(true);
    const onLayoutChange = () => updateSpotlight(false);
    window.addEventListener("resize", onLayoutChange, { passive: true });
    window.addEventListener("scroll", onLayoutChange, { passive: true });
    return () => {
      cleanup?.();
      window.removeEventListener("resize", onLayoutChange);
      window.removeEventListener("scroll", onLayoutChange);
    };
  }, [open, stepIndex, updateSpotlight]);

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

  // Compute callout popover placement relative to spotlight when available
  const popoverStyle = (() => {
    if (typeof window === "undefined" || !spotlight) return undefined;
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    if (vw <= 767) {
      // At the mobile breakpoint (same as the stylesheet), dock the callout cleanly above the bottom navigation or near top
      const targetInLowerHalf = spotlight.top > vh * 0.48;
      return targetInLowerHalf
        ? ({ top: "16px", bottom: "auto" } as React.CSSProperties)
        : ({ bottom: "calc(var(--mobile-dock-height, 70px) + 26px)", top: "auto" } as React.CSSProperties);
    }
    const cardWidth = Math.min(410, vw - 32);
    const spaceBelow = vh - (spotlight.top + spotlight.height);
    const placeBelow = spaceBelow >= 250 || spotlight.top < 220;
    const top = placeBelow
      ? Math.min(vh - 260, spotlight.top + spotlight.height + 14)
      : Math.max(16, spotlight.top - 248);
    const preferredLeft = spotlight.left + spotlight.width / 2 - cardWidth / 2;
    const left = Math.max(16, Math.min(vw - cardWidth - 16, preferredLeft));
    return {
      top: `${Math.round(top)}px`,
      left: `${Math.round(left)}px`,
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
              <span className="onboarding-spotlight-badge">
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
