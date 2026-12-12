// Agentized rung quiz: settings Cole fills in before launch.
// Everything the page sends goes through these values. Leave an endpoint empty
// and the page still works, it just sends nothing (that's how the preview runs).
window.QUIZ_CONFIG = {
  // POST endpoint that receives the lead when someone enters name + email
  // (before they see their result). JSON body, see README "What gets sent".
  // Cole sets this up: Nitrosend or a Google Sheet, his choice. Steps for
  // both are in IMPLEMENTATION.md. Never point this straight at an email
  // tool's API with a secret key in the browser.
  leadEndpoint: "/api/quiz",

  // POST endpoint for the five fit questions. Can be the same URL as above;
  // branch on the payload's "type".
  qualifyEndpoint: "/api/quiz",

  // Booking page for qualified people (Calendly, Cal.com, Google booking page...).
  // The page adds name, email and the person's blocker as query parameters.
  bookingUrl: "https://www.agentized.com/contact#briefing",

  // Who counts as a fit (Mark's rule, Dec 10, 2026): revenue below $10M goes to
  // the book instead of the booking link, UNLESS the company is a funded
  // startup (they answer Yes to "Have you raised outside funding?").
  // The list below is the below-$10M revenue bands.
  notAFitRevenue: ["Under $5M", "$5M to $10M"],

  // Links used on the page.
  bookUrl: "https://www.agentized.com/book",
  privacyUrl: "/privacy", // add before launch; the email form links to it when set

  // Analytics: events go to window.dataLayer (Google Tag Manager / GA4) and to
  // Plausible if it's on the page. Turn off with false.
  analytics: true
};
