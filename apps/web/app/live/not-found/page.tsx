import { NotFoundRecovery } from "../../../components/live/live-status";
import styles from "../../../components/live/not-found-recovery.module.css";

export default function LiveNotFoundPage() {
  return <NotFoundRecovery scope="workspace" styles={styles} />;
}
