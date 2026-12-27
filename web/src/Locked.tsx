/** Shown instead of the page to a browser that does not have the key. The language of the user is not known here. */
export const Locked = () => (
  <main className="locked">
    <h1>TraceCoach</h1>
    <p>Cette page est protégée. Ouvre-la depuis Claude Code avec :</p>
    <p lang="en">This page is protected. Open it from Claude Code with:</p>
    <pre>/coach:open</pre>
  </main>
);
