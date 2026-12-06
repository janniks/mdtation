/** The social card, 1200x630, as plain inline-styled JSX so next/og and the live /og page render the same tree: the hero headline over a real TUI frame bleeding off the bottom edge. Font name and image sources differ per host. */
export function Card({ sans, logo, shot }: { sans: string; logo: string; shot: string }) {
  return (
    <div
      style={{
        position: "relative",
        width: "100%",
        height: "100%",
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        overflow: "hidden",
        background: "#fbfaf7",
        color: "#2a2823",
        fontFamily: sans,
      }}
    >
      <div
        style={{
          position: "absolute",
          left: 0,
          top: 0,
          width: "100%",
          height: "100%",
          background:
            "radial-gradient(75% 70% at 50% 100%, rgba(120,150,110,0.2), rgba(251,250,247,0))",
        }}
      />
      <div
        style={{
          display: "flex",
          alignItems: "center",
          gap: 12,
          flexShrink: 0,
          marginTop: 40,
          fontSize: 26,
          fontWeight: 600,
          letterSpacing: "-0.02em",
        }}
      >
        <img src={logo} width={34} height={34} alt="" />
        mdtation
      </div>
      <div
        style={{
          flexShrink: 0,
          marginTop: 22,
          fontSize: 62,
          fontWeight: 600,
          letterSpacing: "-0.035em",
          lineHeight: 1.08,
        }}
      >
        Comment on the plan, not the chat
      </div>
      <div
        style={{
          flexShrink: 0,
          marginTop: 12,
          fontSize: 22,
          color: "#6b675e",
          letterSpacing: "-0.01em",
        }}
      >
        Read agent-written markdown in your terminal, annotate inline, and ship the notes straight
        back.
      </div>
      <div
        style={{
          display: "flex",
          flexShrink: 0,
          marginTop: 48,
          borderRadius: 18,
          overflow: "hidden",
          boxShadow:
            "0 0 0 1px rgba(20,22,28,0.08), 0 8px 16px -4px rgba(20,22,28,0.08), 0 28px 56px -12px rgba(20,22,28,0.16), 0 60px 120px -30px rgba(20,22,28,0.2)",
        }}
      >
        <img src={shot} width={920} height={437} alt="" />
      </div>
    </div>
  );
}
