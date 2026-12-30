import { useState } from "react";
import { Link } from "react-router";

import { ChannelCampaigns } from "@/components/earn/ChannelCampaigns";

export function meta() {
  return [
    { title: "Channel tasks · Mesobe Earn V2" },
    { name: "description", content: "Create and manage Telegram channel tasks" },
  ];
}

export default function CampaignsRoute() {
  const [message, setMessage] = useState("");

  return (
    <main className="mesobe-app">
      <div className="app-shell">
        <header className="top-bar">
          <div className="brand"><span className="brand-fruit">🪙</span><span>Channel tasks</span></div>
        </header>

        <div className="content tasks-content">
          <ChannelCampaigns onMessage={setMessage} />
          <Link to="/tasks" className="task-start">Back to tasks</Link>
        </div>
      </div>
      {message && <div className="toast" role="status"><span>{message}</span><button aria-label="Dismiss message" onClick={() => setMessage("")}>×</button></div>}
    </main>
  );
}
