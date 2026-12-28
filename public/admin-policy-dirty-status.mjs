// Display only; unknown presentation state preserves current feedback.
export function adminPolicyFeedbackAfterEdit(message, flags) {
  if (flags?.edited !== true || flags?.busy !== false || flags?.recoveryLocked !== false) return message;
  const savedMessage = typeof message === 'string' && /^Saved revision [0-9]+\.$/.exec(message)?.[0] === message;
  return savedMessage ? 'Unsaved changes.' : message;
}
