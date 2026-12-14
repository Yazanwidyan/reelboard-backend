import config from "../config.js";

// The privacy policy, terms of use and support page (routes/web.js serves
// them at /privacy, /terms and /support — the links the app stores and the
// app itself need). Plain words, and true to what the app and this server
// actually keep: when that changes, change these.
//   [heading, [paragraph | { list: [item] } | { links: [[label, path]] }]]
// UPDATED is the date shown on the privacy policy and the terms.

export const UPDATED = "December 7, 2026";

const contact = () =>
  config.supportEmail
    ? `email ${config.supportEmail}`
    : "use Settings → Help in the app";

export const privacySections = () => [
  [
    "What this covers",
    [
      "This policy explains what ReelBoard (the app, and the server it talks to) collects, why, who else sees it, and how you can delete it.",
    ],
  ],
  [
    "What you give us",
    [
      {
        list: [
          "Your account: your email address, your display name, your @handle, and a password if you signed up with email (stored only as a secure hash). If you sign in with Apple or Google, we get the identifier and email they share with us.",
          "Your profile, if you add them: a photo, a short bio and a cover film.",
          "Your films: what you've watched and when, the tier you gave each one, your watchlist, the lists you make, the order of your S tier, and the quick notes you tap about a film (like \"the twist\" or \"too slow\").",
          "Your choices in the app: films you skip or turn down, tonight's pick, your recent searches, your language and theme.",
          "Friends: the people you add, friend requests, people you block, and anything you report.",
        ],
      },
    ],
  ],
  [
    "What we record as you use it",
    [
      {
        list: [
          "A few simple events, so we know whether the app works — for example that onboarding was finished, a pick for tonight was taken, or the next-morning question was answered. At most one of each per person per day.",
          "Before you sign in, the same few events are counted with a random number the app makes for your phone. It isn't linked to you or your phone's identity.",
          "For each pick for tonight you take: why it was suggested, how it scored, and what came of it — so we can make the picks better.",
          "If you allow notifications, your phone's push token, and the notifications we've sent you.",
          "If crash reporting is turned on, technical details of a crash (device model, OS version, what the app was doing). It doesn't include your films or messages.",
        ],
      },
    ],
  ],
  [
    "How we use it",
    [
      "To run the app: keep your library in sync across phones, work out your taste and tonight's pick, show your friends what you've shared with them, and send the notifications you allowed. To keep it safe: act on reports and keep blocked people apart. To improve it: the events and pick results above, looked at in total.",
      "We don't sell your data, we don't show ads, and we don't track you across other apps or websites.",
    ],
  ],
  [
    "What others can see",
    [
      "Your friends can see your profile, your films and tiers, and your activity. Other people can find you by your @handle and see your name and photo. If you create a share link (for your profile, a list, a film or a collection), anyone with the link can see that page until you take it back. Everything else stays private to you.",
    ],
  ],
  [
    "Who else handles it",
    [
      {
        list: [
          "TMDB (The Movie Database) supplies film information and images. Your phone loads posters from TMDB's servers, which see your IP address as any website would.",
          "Expo's push service delivers notifications to your phone.",
          "Apple and Google, if you sign in with them.",
          "Our hosting provider, which runs the server and stores the database.",
          "Sentry, if crash reporting is turned on, receives crash reports.",
        ],
      },
      "Each only gets what it needs to do that job.",
    ],
  ],
  [
    "Keeping and deleting it",
    [
      "We keep your data while you have an account. You can delete your account at any time in the app (Settings → Account → Delete account): your account, profile, films, lists, friends and notifications are deleted from the server straight away, and from our backups within 7 days. Simple usage counts that no longer point to you may remain.",
    ],
  ],
  [
    "Children",
    ["ReelBoard isn't meant for children under 13, and we don't knowingly collect data from them."],
  ],
  [
    "Changes and questions",
    [
      `If this policy changes in a way that matters, we'll say so in the app. For any question or request about your data, ${contact()}.`,
    ],
  ],
];

export const termsSections = () => [
  [
    "Using ReelBoard",
    [
      "By creating an account or using ReelBoard you agree to these terms and to our privacy policy. You need to be at least 13. Keep your sign-in details to yourself — you're responsible for what happens on your account.",
    ],
  ],
  [
    "What you post",
    [
      "Your profile, lists, bio and anything else you add stay yours. You give us permission to store and show them in the app, to you and to the people you share them with.",
      {
        list: [
          "No hateful, harassing, threatening, sexual or violent content, and nothing illegal.",
          "Don't pretend to be someone else, spam, or try to get around a block.",
          "Don't break the app, scrape it, or try to get at other people's data.",
        ],
      },
    ],
  ],
  [
    "Zero tolerance for abuse",
    [
      "There is no place on ReelBoard for objectionable content or abusive behaviour. You can report any profile or list from the app, and block anyone — they won't see you, and you won't see them. We review reports within 24 hours: we remove content that breaks these terms and suspend or remove the accounts that posted it.",
    ],
  ],
  [
    "Film information",
    [
      "Film data and images come from TMDB. This product uses the TMDB API but is not endorsed or certified by TMDB. Picks and matches are suggestions, not promises — your taste is yours.",
    ],
  ],
  [
    "The service",
    [
      "We work to keep ReelBoard running and your data safe, but it's provided as it is, without guarantees, and it may change. To the extent the law allows, we aren't liable for indirect losses from using it.",
      "You can stop using ReelBoard and delete your account at any time. We may suspend or close an account that breaks these terms.",
    ],
  ],
  [
    "Changes and contact",
    [
      `We may update these terms; if a change matters, we'll tell you in the app, and using ReelBoard after that means you accept it. Questions: ${contact()}.`,
    ],
  ],
];

// Google Play wants a page where anyone can ask for their account to be
// deleted, without the app.
export const deleteAccountSections = () => [
  [
    "In the app",
    [
      "Open ReelBoard, go to Settings → Account → Delete account, and confirm. Your account is deleted straight away.",
    ],
  ],
  [
    "Without the app",
    [
      config.supportEmail
        ? `Email ${config.supportEmail} from the address you signed up with, and ask for your account to be deleted. We'll delete it within 7 days and reply to confirm.`
        : "Contact us through the support page, from the address you signed up with, and ask for your account to be deleted. We'll delete it within 7 days and confirm.",
    ],
  ],
  [
    "What's deleted",
    [
      "Your account, profile, films, tiers, watchlist, lists, friends, requests, notifications and share links — from the server straight away, and from our backups within 7 days. Simple usage counts that no longer point to you may remain.",
    ],
  ],
];

export const supportSections = () => [
  [
    "Get in touch",
    [
      config.supportEmail
        ? `Email ${config.supportEmail} — we usually answer within a day or two.`
        : "Use Settings → Help in the app to reach us.",
    ],
  ],
  [
    "Common questions",
    [
      {
        list: [
          "Adding friends: Profile → Add friends, then type their @handle — or send them an invite.",
          "Tiers: S is an all-time favourite, F is a film you hated. Tier what you watch and tonight's pick gets sharper.",
          "Reporting or blocking someone: open their profile and tap ⋯.",
          "Deleting your account: Settings → Account → Delete account. Everything is deleted from our server straight away. Without the app: see /delete-account.",
          "Notifications: turn them on or off in Settings, or in your phone's settings.",
        ],
      },
    ],
  ],
  [
    "Legal",
    [{ links: [["Privacy policy", "/privacy"], ["Terms of use", "/terms"], ["Delete your account", "/delete-account"]] }],
  ],
];
