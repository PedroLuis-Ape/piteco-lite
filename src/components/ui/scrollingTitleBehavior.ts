/** Presentation rules shared by navigation labels and titles. */
export type MobileTitleBehavior = "wrap" | "truncate" | "marquee";
export type DesktopTitleBehavior = "wrap" | "truncate";
export type MobileTitleLines = 1 | 2;

export interface TitlePresentationInput {
  isMobile: boolean;
  mobileBehavior: MobileTitleBehavior;
  mobileLines: MobileTitleLines;
  desktopBehavior?: DesktopTitleBehavior;
  desktopLines?: MobileTitleLines;
  overflows: boolean;
  prefersReducedMotion: boolean;
  isHovered: boolean;
}

export interface TitlePresentation {
  animate: boolean;
  wrap: boolean;
  lines: MobileTitleLines;
  showFullTextTooltip: boolean;
}

export interface TitleOverflowMeasurement {
  scrollWidth: number;
  clientWidth: number;
  scrollHeight: number;
  clientHeight: number;
}

/** Detect both single-line clipping and text hidden by a mobile line clamp. */
export function hasTitleOverflow({
  scrollWidth,
  clientWidth,
  scrollHeight,
  clientHeight,
}: TitleOverflowMeasurement): boolean {
  return scrollWidth > clientWidth + 1 || scrollHeight > clientHeight + 1;
}

export function resolveTitlePresentation({
  isMobile,
  mobileBehavior,
  mobileLines,
  desktopBehavior = "truncate",
  desktopLines = 1,
  overflows,
  prefersReducedMotion,
  isHovered,
}: TitlePresentationInput): TitlePresentation {
  const wrap = isMobile ? mobileBehavior === "wrap" : desktopBehavior === "wrap";
  const lines = wrap ? (isMobile ? mobileLines : desktopLines) : 1;

  return {
    animate: overflows && !prefersReducedMotion && isHovered && !wrap,
    wrap,
    lines,
    showFullTextTooltip: overflows,
  };
}
