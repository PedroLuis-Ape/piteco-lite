/**
 * A full-screen study session: the card games, and the rules of a list (Estudo avançado and Sequência para
 * memorizar). They bring their own exit and controls, so the global tab bar and side menu step aside, as they do for
 * the games; on a phone the tab bar otherwise covered the buttons at the bottom of these screens.
 *
 * React Router accepts the trailing slash; layout must recognize it too.
 */
export function isActiveStudyPath(pathname: string): boolean {
  return /\/(?:study|mixed-study)\/?$/.test(pathname) || /\/list\/[^/]+\/(?:itens|sequencia)\/?$/.test(pathname);
}
