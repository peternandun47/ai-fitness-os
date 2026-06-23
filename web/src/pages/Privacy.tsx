export default function PrivacyPage() {
  const updated = 'June 21, 2025';

  return (
    <div className="legal-page ui-page ui-page-utility">
      <p className="ui-eyebrow">Legal</p>
      <h1 className="ui-title">Privacy Policy</h1>
      <p className="legal-updated">Last updated: {updated}</p>

      <section className="legal-section">
        <h2>Overview</h2>
        <p>
          Fitness OS (&ldquo;we&rdquo;, &ldquo;our&rdquo;, &ldquo;the app&rdquo;) is a fitness and nutrition
          decision tool. This policy explains what we collect, why we collect it, and how you can control your data.
        </p>
        <p>
          Fitness OS provides wellness and training guidance only. It is not medical advice, diagnosis, or treatment.
        </p>
      </section>

      <section className="legal-section">
        <h2>Information we collect</h2>
        <ul>
          <li><strong>Account & profile:</strong> name, sex, birth date, height, weight, goals, injuries you enter, and calorie/protein targets.</li>
          <li><strong>Logs you create:</strong> meals, workouts, soreness, body weight, and chat messages with the coach.</li>
          <li><strong>Wearable data (with your consent):</strong> if you connect WHOOP or another device, we may receive sleep, recovery, strain, heart rate, HRV, workouts, steps, and body measurements as permitted by that provider&apos;s OAuth scopes.</li>
          <li><strong>Technical data:</strong> a session identifier stored in your browser to associate requests with your account during development; server logs may include timestamps and error details.</li>
        </ul>
      </section>

      <section className="legal-section">
        <h2>WHOOP integration</h2>
        <p>
          If you choose to connect WHOOP, you will be redirected to WHOOP&apos;s authorization page. We receive
          an access token (and refresh token) stored <strong>encrypted on our server</strong>, not in your browser.
          We use WHOOP data to personalize recovery bands, training recommendations, and setup targets.
        </p>
        <p>
          You can disconnect WHOOP at any time in Settings. Disconnecting revokes our access at WHOOP and deletes
          stored tokens on our side. WHOOP&apos;s own privacy policy governs data held by WHOOP.
        </p>
      </section>

      <section className="legal-section">
        <h2>Strava integration</h2>
        <p>
          If you choose to connect Strava, you will be redirected to Strava&apos;s authorization page. We receive
          an access token (and refresh token) stored <strong>encrypted on our server</strong>. We import activities
          (type, duration, calories, training load) and profile weight to inform training context and setup targets.
        </p>
        <p>
          You can disconnect Strava at any time in Settings. Disconnecting revokes our access at Strava and deletes
          stored tokens on our side. Strava&apos;s own privacy policy governs data held by Strava.
        </p>
      </section>

      <section className="legal-section">
        <h2>How we use your data</h2>
        <ul>
          <li>Calculate macros, training volume, fatigue, and recovery recommendations.</li>
          <li>Power the coach chat with structured context from your ledger (not raw guesses).</li>
          <li>Generate weekly reviews and target adjustments from your logged history.</li>
          <li>Improve reliability of the service (e.g. error logging).</li>
        </ul>
        <p>We do not sell your personal or health data.</p>
      </section>

      <section className="legal-section">
        <h2>AI processing</h2>
        <p>
          Coach responses may be generated with a language model using a structured context packet built from your
          ledger. Objective numbers (calories, protein, volume, recovery scores) are computed deterministically;
          the model explains and coaches. It does not invent your macro totals. If enabled, parsing and coach
          text may be processed by a third-party AI provider.
        </p>
      </section>

      <section className="legal-section">
        <h2>Storage & security</h2>
        <p>
          Data is stored in a PostgreSQL database associated with your account. Wearable OAuth tokens are encrypted
          at rest. Access is scoped per user. In production you should use HTTPS for all traffic.
        </p>
      </section>

      <section className="legal-section">
        <h2>Retention & deletion</h2>
        <p>
          We retain data while your account exists. You may use <strong>Settings → Start fresh account</strong> to
          begin a new session. For full deletion requests, contact us (see below).
        </p>
      </section>

      <section className="legal-section">
        <h2>Your choices</h2>
        <ul>
          <li>Enter data manually instead of connecting a wearable.</li>
          <li>Disconnect WHOOP, Strava, or other integrations in Settings.</li>
          <li>Adjust targets and profile in Settings or onboarding.</li>
        </ul>
      </section>

      <section className="legal-section">
        <h2>Children</h2>
        <p>Fitness OS is not intended for users under 16.</p>
      </section>

      <section className="legal-section">
        <h2>Changes</h2>
        <p>We may update this policy. The &ldquo;Last updated&rdquo; date at the top will change when we do.</p>
      </section>

      <section className="legal-section">
        <h2>Contact</h2>
        <p>
          Questions about this policy or your data:{' '}
          <a href="mailto:privacy@example.com">privacy@example.com</a>
          {' '}(replace with your real contact before production).
        </p>
      </section>

      <p className="legal-back">
        <a href="/">← Back to app</a>
      </p>
    </div>
  );
}
