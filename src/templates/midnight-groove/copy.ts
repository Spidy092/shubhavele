// The active language is chosen at build time. Hosts can override individual labels.
const en = {
  playOpening: 'Play opening', replay: 'Replay opening',
  skipMain: 'Skip to content', skip: 'Skip to details', share: 'Share demo link', copied: 'Demo link copied.',
  copy: 'Copy the link', music: 'Play music', pause: 'Pause music', audioError: 'Music is unavailable.',
  filmError: 'Video unavailable. Read the description below.', transcript: 'Video description',
  calendar: 'Add to calendar', back: 'Back to the record', collection: 'Browse more invitations',
  demo: 'Fictional invitation', edit: 'Personalise this demo', guest: 'Guest name', host: 'Host',
  title: 'Event title', message: 'Invitation message', venue: 'Venue', date: 'Doors open', artist: 'Artist',
  preview: 'View invitation', reset: 'Reset demo', privacy: 'Edits stay on this page. Sharing sends the original demo.',
  invalid: 'Check the fields. Doors must open before the first set.', welcome: 'For', city: 'City',
  day: 'day', hour: 'hour', minute: 'minute', days: 'days', hours: 'hours', minutes: 'minutes', until: 'Until doors open', now: 'See you on the dance floor!',
  ended: 'Thanks for dancing with us.', details: 'When & where', further: 'See the programme',
};
const kn: typeof en = {
  playOpening: 'ಆರಂಭವನ್ನು ನೋಡಿ', replay: 'ಮತ್ತೆ ನೋಡಿ',
  skipMain: 'ವಿಷಯಕ್ಕೆ ಹೋಗಿ', skip: 'ವಿವರಗಳಿಗೆ ಹೋಗಿ', share: 'ಮಾದರಿ ಲಿಂಕ್ ಹಂಚಿಕೊಳ್ಳಿ', copied: 'ಲಿಂಕ್ ನಕಲಿಸಲಾಗಿದೆ.',
  copy: 'ಲಿಂಕ್ ನಕಲಿಸಿ', music: 'ಸಂಗೀತ ಕೇಳಿ', pause: 'ಸಂಗೀತ ನಿಲ್ಲಿಸಿ', audioError: 'ಸಂಗೀತ ಲಭ್ಯವಿಲ್ಲ.',
  filmError: 'ವೀಡಿಯೊ ಲಭ್ಯವಿಲ್ಲ. ಕೆಳಗಿನ ವಿವರಣೆ ಓದಿ.', transcript: 'ವೀಡಿಯೊ ವಿವರಣೆ',
  calendar: 'ಕ್ಯಾಲೆಂಡರ್‌ಗೆ ಸೇರಿಸಿ', back: 'ಆರಂಭಕ್ಕೆ ಹಿಂತಿರುಗಿ', collection: 'ಇನ್ನಷ್ಟು ಆಮಂತ್ರಣಗಳು',
  demo: 'ಮಾದರಿ ಆಮಂತ್ರಣ', edit: 'ಮಾದರಿಯನ್ನು ಬದಲಿಸಿ', guest: 'ಅತಿಥಿಯ ಹೆಸರು', host: 'ಆಯೋಜಕರು',
  title: 'ಕಾರ್ಯಕ್ರಮದ ಹೆಸರು', message: 'ಆಮಂತ್ರಣ ಸಂದೇಶ', venue: 'ಸ್ಥಳ', date: 'ಆರಂಭದ ಸಮಯ', artist: 'ಕಲಾವಿದರು',
  preview: 'ಆಮಂತ್ರಣ ನೋಡಿ', reset: 'ಮರುಹೊಂದಿಸಿ', privacy: 'ಬದಲಾವಣೆಗಳು ಈ ಪುಟಕ್ಕೆ ಮಾತ್ರ. ಮೂಲ ಮಾದರಿಯನ್ನು ಹಂಚಿಕೊಳ್ಳಲಾಗುತ್ತದೆ.',
  invalid: 'ವಿವರಗಳನ್ನು ಪರಿಶೀಲಿಸಿ. ಸಂಗೀತಕ್ಕೂ ಮುನ್ನ ಪ್ರವೇಶ ಆರಂಭವಾಗಬೇಕು.', welcome: 'ಆತ್ಮೀಯ', city: 'ನಗರ',
  day: 'ದಿನ', hour: 'ಗಂಟೆ', minute: 'ನಿಮಿಷ', days: 'ದಿನ', hours: 'ಗಂಟೆ', minutes: 'ನಿಮಿಷ', until: 'ಪ್ರವೇಶ ಆರಂಭಕ್ಕೆ', now: 'ಬನ್ನಿ, ಜೊತೆಯಾಗಿ ಕುಣಿಯೋಣ!',
  ended: 'ನಮ್ಮೊಂದಿಗೆ ಸಂಭ್ರಮಿಸಿದ್ದಕ್ಕೆ ಧನ್ಯವಾದಗಳು.', details: 'ಸಮಯ ಮತ್ತು ಸ್ಥಳ', further: 'ಕಾರ್ಯಕ್ರಮ ನೋಡಿ',
};
export const copy = { en, kn };
export type Copy = typeof en;
