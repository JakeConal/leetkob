import { NotFoundRecovery } from "../components/live/live-status";
import styles from "../components/live/not-found-recovery.module.css";

export default function NotFoundPage() {
  return <NotFoundRecovery scope="site" styles={styles} />;
}
