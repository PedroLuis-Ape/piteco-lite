/**
 * Asks the person to confirm. Always use this instead of window.confirm: on Windows the dialog plugin replaces
 * window.confirm with an async function, and the Promise it returns counts as "yes" in an `if`, so the question was
 * never shown and every destructive action went ahead.
 */
export async function confirmAction(message: string): Promise<boolean> {
  const answer: unknown = window.confirm(message);
  return (await answer) === true;
}
