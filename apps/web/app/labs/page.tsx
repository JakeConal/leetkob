import { HomeIntro } from "../../components/home-intro";
import { LabBrowser } from "../../components/lab-browser";
import styles from "./lab-routes.module.css";

export default function LabsPage() {
  return (
    <div className={styles["catalogRoute"]}>
      <HomeIntro />
      <LabBrowser />
    </div>
  );
}
