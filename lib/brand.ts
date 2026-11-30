// The product's identity, in one place. Changing the name is a one-line change here.
// Colours come from styles/tokens.json; emails can't use CSS variables, so they read the same file.
import tokens from "../styles/tokens.json";

export const BRAND = {
  name: "Plainsail",
  tagline: "Plan, track and ship without the drag.",
  description: "A fast, simple tracker for software teams: backlog, sprints and boards that open instantly and ask you to set up nothing first.",
} as const;

/** Token values for HTML email, where CSS variables don't work. */
export const EMAIL_COLORS = {
  page: tokens.color.surface, card: tokens.color.bg, text: tokens.color.text, muted: tokens.color["text-muted"],
  button: tokens.color.accent, onButton: tokens.color["on-accent"], link: tokens.color["text-accent"],
} as const;
