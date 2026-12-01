import { Fragment, createElement } from "react";
import { useLocation } from "react-router-dom";
import { RecommendedTeacherSpotlight } from "@/components/RecommendedTeacherSpotlight.tsx";
import { TeacherFoldersShelf } from "@/components/TeacherFoldersShelf";
import { isPersonalEdition } from "@/local/personalEdition";

export function PersonalRecommendations() {
  const { pathname } = useLocation();
  // Teacher subscriptions and the public teacher directory belong to the multi-account web
  // product; the Windows personal edition neither shows them nor queries them.
  if (isPersonalEdition()) return null;
  const showFolders = pathname === "/dashboard" || pathname === "/folders";

  return createElement(
    Fragment,
    null,
    showFolders ? createElement(TeacherFoldersShelf) : null,
    createElement(RecommendedTeacherSpotlight, { privateArea: true }),
  );
}
