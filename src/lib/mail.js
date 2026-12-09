import config from "../config.js";

// Email, through Resend's API (resend.com) — plain HTTPS, no library.
// `mailTransport.send` is swappable, so tests can see what would be sent.
//
// Without RESEND_API_KEY nothing is sent: in development the email is
// printed to the log instead (a reset code, say, so you can still try the
// flow); in production only that it wasn't sent — a code in a log would be
// a way into an account.
export const mailTransport = {
  send: async ({ to, subject, text }) => {
    if (!config.resendApiKey) {
      if (config.isProduction) {
        console.warn(`[mail] not sent (no RESEND_API_KEY): "${subject}"`);
      } else {
        console.log(`[mail] not sent (no RESEND_API_KEY) — to ${to}: ${subject}\n${text}`);
      }
      return;
    }
    const response = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${config.resendApiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ from: config.mailFrom, to: [to], subject, text }),
    });
    if (!response.ok) throw new Error(`Email not sent (${response.status})`);
  },
};

export const sendMail = (message) => mailTransport.send(message);
