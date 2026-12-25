import { resolveLocale } from "../../../workers/shared/locales.mjs";
// English baseline and translation drafts, in launch locale order.
export const messages = {
  title: ["Guestbook", "ಅತಿಥಿ ಪುಸ್ತಕ", "अतिथि पुस्तिका"],
  intro: [
    "Share your wishes. Only messages approved by the host will appear here.",
    "ನಿಮ್ಮ ಶುಭಾಶಯಗಳನ್ನು ಬರೆಯಿರಿ. ಆತಿಥೇಯರು ಅನುಮೋದಿಸಿದ ಸಂದೇಶಗಳು ಮಾತ್ರ ಇಲ್ಲಿ ಕಾಣಿಸುತ್ತವೆ.",
    "अपनी शुभकामनाएँ लिखें। यहाँ केवल मेज़बान द्वारा स्वीकृत संदेश दिखेंगे।",
  ],
  label: ["Your message", "ನಿಮ್ಮ ಸಂದೇಶ", "आपका संदेश"],
  send: ["Send wishes", "ಶುಭಾಶಯ ಕಳುಹಿಸಿ", "शुभकामनाएँ भेजें"],
  received: [
    "Message received for review.",
    "ಪರಿಶೀಲನೆಗಾಗಿ ಸಂದೇಶ ಸ್ವೀಕರಿಸಲಾಗಿದೆ.",
    "संदेश समीक्षा के लिए मिला।",
  ],
  invalid: [
    "Enter a message within the limit and confirm consent.",
    "ಮಿತಿಯೊಳಗೆ ಸಂದೇಶ ಬರೆದು ಒಪ್ಪಿಗೆ ನೀಡಿ.",
    "सीमा के भीतर संदेश लिखें और सहमति दें।",
  ],
  pending: ["Pending", "ಬಾಕಿ", "लंबित"],
  approved: ["Approved", "ಅನುಮೋದಿತ", "स्वीकृत"],
  rejected: ["Rejected", "ತಿರಸ್ಕೃತ", "अस्वीकृत"],
  removed: ["Removed", "ತೆಗೆದಿದೆ", "हटाया गया"],
  deleted: ["Deleted", "ಅಳಿಸಲಾಗಿದೆ", "मिटाया गया"],
  history: ["History", "ಇತಿಹಾಸ", "इतिहास"],
  approve: ["Approve", "ಅನುಮೋದಿಸಿ", "स्वीकारें"],
  reject: ["Reject", "ತಿರಸ್ಕರಿಸಿ", "अस्वीकारें"],
  remove: ["Remove", "ತೆಗೆದುಹಾಕಿ", "हटाएँ"],
  delete: ["Delete", "ಅಳಿಸಿ", "मिटाएँ"],
  confirm: [
    "This clears the message text. Continue?",
    "ಸಂದೇಶ ಅಳಿಸಲಾಗುತ್ತದೆ. ಮುಂದುವರಿಯಬೇಕೇ?",
    "संदेश मिट जाएगा। जारी रखें?",
  ],
  enable: ["Enable", "ಸಕ್ರಿಯಗೊಳಿಸಿ", "चालू करें"],
  disable: ["Disable", "ನಿಷ್ಕ್ರಿಯಗೊಳಿಸಿ", "बंद करें"],
  hide: [
    "Hide all messages and stop submissions?",
    "ಎಲ್ಲಾ ಸಂದೇಶಗಳನ್ನು ಮರೆಮಾಡಿ ಹೊಸ ಸಂದೇಶಗಳನ್ನು ನಿಲ್ಲಿಸಬೇಕೇ?",
    "सभी संदेश छिपाकर नए संदेश रोकें?",
  ],
  off: ["Guestbook is off", "ಅತಿಥಿ ಪುಸ್ತಕ ನಿಷ್ಕ್ರಿಯವಾಗಿದೆ", "अतिथि पुस्तिका बंद है"],
  on: ["Guestbook is on", "ಅತಿಥಿ ಪುಸ್ತಕ ಸಕ್ರಿಯವಾಗಿದೆ", "अतिथि पुस्तिका चालू है"],
  unavailable: [
    "Guestbook unavailable",
    "ಅತಿಥಿ ಪುಸ್ತಕ ಲಭ್ಯವಿಲ್ಲ",
    "अतिथि पुस्तिका उपलब्ध नहीं है",
  ],
  empty: ["No messages yet", "ಇನ್ನೂ ಸಂದೇಶಗಳಿಲ್ಲ", "अभी कोई संदेश नहीं है"],
  loading: ["Loading…", "ಲೋಡ್ ಆಗುತ್ತಿದೆ…", "लोड हो रहा है…"],
  saving: ["Saving…", "ಉಳಿಸಲಾಗುತ್ತಿದೆ…", "सहेज रहे हैं…"],
  error: [
    "Could not confirm. Please retry.",
    "ದೃಢೀಕರಿಸಲು ಸಾಧ್ಯವಾಗಲಿಲ್ಲ. ಮತ್ತೆ ಪ್ರಯತ್ನಿಸಿ.",
    "पुष्टि नहीं हो सकी। फिर कोशिश करें।",
  ],
  retry: ["Retry", "ಮತ್ತೆ ಪ್ರಯತ್ನಿಸಿ", "फिर कोशिश करें"],
  refresh: ["Refresh", "ನವೀಕರಿಸಿ", "रीफ़्रेश करें"],
  next: ["Next page", "ಮುಂದಿನ ಪುಟ", "अगला पृष्ठ"],
  first: ["First page", "ಮೊದಲ ಪುಟ", "पहला पृष्ठ"],
  saved: ["Saved", "ಉಳಿಸಲಾಗಿದೆ", "सहेजा गया"],
  stale: [
    "Changed since opening. Review again.",
    "ಬದಲಾವಣೆ ಆಗಿದೆ. ಮತ್ತೆ ಪರಿಶೀಲಿಸಿ.",
    "बदलाव हुआ है। फिर जाँचें।",
  ],
  wishes: ["Wishes", "ಶುಭಾಶಯಗಳು", "शुभकामनाएँ"],
};
export function copy(requested, reviewed = {}) {
  const { locale } = resolveLocale(requested);
  const pack = reviewed[locale];
  const usable =
    locale !== "en" &&
    typeof pack?.reviewRef === "string" &&
    pack.reviewRef.trim() &&
    Object.keys(messages).every(
      (k) => typeof pack.text?.[k] === "string" && pack.text[k].trim(),
    );
  return {
    lang: usable ? locale : "en",
    text: Object.fromEntries(
      Object.entries(messages).map(([k, v]) => [
        k,
        usable ? pack.text[k] : v[0],
      ]),
    ),
  };
}
