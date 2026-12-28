export const metadata = { title: "Privacy policy" };
export default function Privacy() {
  return (
    <>
      <h1>Privacy policy</h1>
      <p>[Company name] (“we”) runs this app. This page says what we collect, why, who processes it for us, and your choices.</p>
      <h2>What we collect</h2>
      <ul>
        <li>Account: your name, email address and time zone. If you sign in with Google, we receive your name and email from Google.</li>
        <li>Work you and your team add: projects, work items, comments, and a history of changes.</li>
        <li>Billing: the team’s plan and seat count. Card details go straight to Stripe; we never see or store them.</li>
        <li>Technical: logs needed to run and secure the service (IP address, browser, errors), kept for up to 30 days.</li>
      </ul>
      <h2>Why</h2>
      <p>To provide the service, keep it secure, send the emails you’ve asked for (sign-in links, invites, notifications), and bill paid teams. We don’t sell personal data and don’t use it for advertising.</p>
      <h2>Processors we use</h2>
      <ul>
        <li>Supabase: database and sign-in. Region: [region].</li>
        <li>Vercel: hosting and scheduled jobs.</li>
        <li>Stripe: payments and invoices.</li>
        <li>Resend: sending email.</li>
        <li>Google: only if you choose “Continue with Google”.</li>
        <li>Sentry: error reports, so we can fix crashes. We turn off collection of user details, cookies, headers, request bodies and query strings.</li>
        <li>Plausible: counts page visits without cookies and without identifying you.</li>
      </ul>
      <h2>Your choices</h2>
      <ul>
        <li>Turn off notification emails in Account settings or with the link in any email.</li>
        <li>Delete your account in Account settings. Teams where you’re the only member are deleted with all their work.</li>
        <li>Ask for a copy of your data or a correction: [contact email].</li>
      </ul>
      <h2>Cookies</h2>
      <p>Only the ones needed to keep you signed in and secure. No advertising or tracking cookies.</p>
      <h2>Retention</h2>
      <p>Deleted work items are removed for good after 30 days. Database backups are kept for [7] days.</p>
      <p>Last updated: [date].</p>
    </>
  );
}
