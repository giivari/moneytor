export interface SpotlightRect {
  top: number;
  left: number;
  width: number;
  height: number;
}

export type CalloutPlacement =
  | "below"
  | "above"
  | "right"
  | "left"
  | "mobile-top"
  | "mobile-bottom";

export interface CalloutPosition {
  placement: CalloutPlacement;
  top?: number;
  left?: number;
}

/**
 * Computes an accurate viewport-clamped spotlight rectangle around a target element
 * without arbitrary max-height truncation or vertical offset shifts.
 */
export function computeSpotlightRect(
  rect: { top: number; left: number; width: number; height: number },
  viewport: { width: number; height: number },
  padding = 6,
): SpotlightRect | null {
  if (rect.width <= 0 || rect.height <= 0 || viewport.width <= 0 || viewport.height <= 0) {
    return null;
  }
  const margin = 6;
  const rawTop = rect.top - padding;
  const rawLeft = rect.left - padding;
  const rawRight = rect.left + rect.width + padding;
  const rawBottom = rect.top + rect.height + padding;

  const top = Math.max(margin, rawTop);
  const left = Math.max(margin, rawLeft);
  const right = Math.min(viewport.width - margin, rawRight);
  const bottom = Math.min(viewport.height - margin, rawBottom);

  const width = Math.round(right - left);
  const height = Math.round(bottom - top);
  if (width < 16 || height < 16) return null;

  return {
    top: Math.round(top),
    left: Math.round(left),
    width,
    height,
  };
}

/**
 * Chooses a callout card position (below, above, right, left, or mobile dock)
 * using the actual rendered card dimensions so the dialog avoids overlapping the spotlight.
 */
export function computeCalloutPosition(
  spotlight: SpotlightRect,
  card: { width: number; height: number },
  viewport: { width: number; height: number },
  gap = 14,
): CalloutPosition {
  const vw = viewport.width;
  const vh = viewport.height;

  if (vw <= 767) {
    const spotlightCenterY = spotlight.top + spotlight.height / 2;
    return { placement: spotlightCenterY > vh * 0.48 ? "mobile-top" : "mobile-bottom" };
  }

  const edge = 16;
  const cardWidth = Math.min(Math.max(card.width, 280), Math.max(280, vw - edge * 2));
  const cardHeight = Math.min(Math.max(card.height, 140), Math.max(140, vh - edge * 2));

  const clampTop = (value: number) => Math.round(Math.max(edge, Math.min(vh - cardHeight - edge, value)));
  const clampLeft = (value: number) => Math.round(Math.max(edge, Math.min(vw - cardWidth - edge, value)));

  const centeredLeft = clampLeft(spotlight.left + spotlight.width / 2 - cardWidth / 2);
  const centeredTop = clampTop(spotlight.top + spotlight.height / 2 - cardHeight / 2);

  const spaceBelow = vh - edge - (spotlight.top + spotlight.height + gap);
  const spaceAbove = spotlight.top - gap - edge;
  const spaceRight = vw - edge - (spotlight.left + spotlight.width + gap);
  const spaceLeft = spotlight.left - gap - edge;

  if (spaceBelow >= cardHeight) {
    return {
      placement: "below",
      top: Math.round(spotlight.top + spotlight.height + gap),
      left: centeredLeft,
    };
  }
  if (spaceAbove >= cardHeight) {
    return {
      placement: "above",
      top: Math.round(spotlight.top - gap - cardHeight),
      left: centeredLeft,
    };
  }
  if (spaceRight >= cardWidth) {
    return {
      placement: "right",
      top: centeredTop,
      left: Math.round(spotlight.left + spotlight.width + gap),
    };
  }
  if (spaceLeft >= cardWidth) {
    return {
      placement: "left",
      top: centeredTop,
      left: Math.round(spotlight.left - gap - cardWidth),
    };
  }

  // Fallback for very large spotlight boxes: place on the side with largest remaining space, clamped inside viewport.
  const ranked: { side: "below" | "above" | "right" | "left"; score: number }[] = [
    { side: "right", score: spaceRight },
    { side: "below", score: spaceBelow },
    { side: "left", score: spaceLeft },
    { side: "above", score: spaceAbove },
  ];
  ranked.sort((a, b) => b.score - a.score);

  const best = ranked[0]!.side;
  if (best === "right") {
    return {
      placement: "right",
      top: centeredTop,
      left: clampLeft(spotlight.left + spotlight.width + gap),
    };
  }
  if (best === "left") {
    return {
      placement: "left",
      top: centeredTop,
      left: clampLeft(spotlight.left - gap - cardWidth),
    };
  }
  if (best === "above") {
    return {
      placement: "above",
      top: clampTop(spotlight.top - gap - cardHeight),
      left: centeredLeft,
    };
  }
  return {
    placement: "below",
    top: clampTop(spotlight.top + spotlight.height + gap),
    left: centeredLeft,
  };
}
