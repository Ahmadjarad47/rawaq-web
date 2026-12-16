/**
 * The honeypot of the public forms: a hidden `<input class="hp" name="website">` that people never see or fill. Its value is sent as `website`, and the
 * API refuses a request where it is not empty (a bot filled every field). Read from the page so a form only needs the hidden input; '' when there is
 * none or on the server.
 */
export const botTrap = (): string => {
  if (typeof document === 'undefined') return '';
  const el = document.querySelector<HTMLInputElement>('input.hp[name="website"]');
  return el?.value ?? '';
};
