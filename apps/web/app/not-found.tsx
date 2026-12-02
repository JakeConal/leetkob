import { LiveNotFound } from "../components/live/live-status";

import "./live/live.css";
import "./live/practice.css";

export default function NotFoundPage() {
  return (
    <div className="live-workspace practice-tools">
      <LiveNotFound />
    </div>
  );
}
