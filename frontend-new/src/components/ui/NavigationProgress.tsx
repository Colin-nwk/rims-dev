import { useEffect } from "react";
import { useLocation } from "react-router-dom";
import { finishNavigation, usePendingNavigation } from "@/routes/navigationProgress";

/**
 * Thin bar at the top of the screen while the next page is loading. The router only reports
 * the new location once that page is on screen, which is when the bar is removed.
 */
export default function NavigationProgress() {
  const pending = usePendingNavigation();
  const location = useLocation();

  useEffect(() => {
    finishNavigation();
  }, [location.key]);

  if (!pending) return null;

  return (
    <div
      className="nav-progress fixed inset-x-0 top-0 z-[100] h-1 overflow-hidden bg-gold-400/20"
      role="progressbar"
      aria-label="Loading page"
    >
      <div className="nav-progress-bar h-full w-1/3 bg-gold-400" />
    </div>
  );
}
